const db = require('../db');
const audit = require('./audit');
const sms = require('./sms');
const email = require('./email');
const config = require('../config');
const clock = require('../utils/clock');
const { decrypt } = require('../utils/crypto');
const HttpError = require('../utils/httpError');

const OPEN_STATUSES = ['checkin_pending', 'awaiting_admin', 'awaiting_trustee', 'scheduled', 'dispatching'];
const CANCELLABLE_STATUSES = ['checkin_pending', 'awaiting_admin', 'awaiting_trustee', 'scheduled'];
// Runs the owner did not start themselves; any sign-in by the owner cancels them.
const AUTO_SOURCES = ['inactivity', 'trustee'];
const HOUR = 60 * 60 * 1000;

const addHours = (date, hours) => new Date(date.getTime() + hours * HOUR);

// `owner` is a users row or an activations row joined with the owner's fields.
// With checkIn, the text also offers a one-tap link and the reply-OK option.
async function alertOwner(owner, body, { checkIn = false } = {}) {
  const phone = decrypt(owner.phone_enc);
  const ownerId = owner.user_id || owner.id;
  let link = null;
  if (checkIn) link = await require('./checkins').createLink(ownerId).catch(() => null);
  if (phone) {
    try {
      await sms.send(phone, link ? `${body} If you are fine, reply OK or tap ${link}` : body);
    } catch (err) {
      console.error(`Failed to text user ${ownerId}:`, err.message);
    }
  }
  // Email is a second route in case the phone number has changed.
  if (owner.email && email.isLive()) {
    try {
      await email.send({ to: owner.email, subject: 'Legacy Planner: action may be needed',
        text: `${body.replace(/^Legacy Planner: /, '')}${link ? `\n\nIf you are fine, open this link to check in: ${link}` : ''}` });
    } catch (err) {
      console.error(`Failed to email user ${ownerId}:`, err.message);
    }
  }
}

async function recipientCount(userId, client = db) {
  const { rows } = await client.query(
    `SELECT count(*)::int AS n FROM template_recipients tr
       JOIN message_templates t ON t.id = tr.template_id
      WHERE t.user_id = $1`,
    [userId]
  );
  return rows[0].n;
}

async function insertActivation(client, fields) {
  try {
    const { rows } = await client.query(
      `INSERT INTO activations (user_id, source, status, check_in_deadline, dispatch_at, created_by, reported_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING *`,
      [fields.userId, fields.source, fields.status, fields.checkInDeadline || null,
        fields.dispatchAt || null, fields.createdBy || null, fields.reportedBy || null, fields.now]
    );
    return rows[0];
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'A notification run is already in progress');
    throw err;
  }
}

// Moves an activation from one status to another only if nobody else moved it first.
async function transition(client, id, fromStatuses, set) {
  const keys = Object.keys(set);
  const assignments = keys.map((k, i) => `${k} = $${i + 3}`).join(', ');
  const { rows } = await client.query(
    `UPDATE activations SET ${assignments}, updated_at = now()
      WHERE id = $1 AND status = ANY($2) RETURNING *`,
    [id, fromStatuses, ...keys.map((k) => set[k])]
  );
  return rows[0] || null;
}

async function triggerManual(user, ip) {
  const now = clock.now();
  if ((await recipientCount(user.id)) === 0) {
    throw new HttpError(422, 'Add at least one message with recipients before triggering');
  }
  const dispatchAt = addHours(now, user.dispatch_delay_hours);
  const activation = await db.withTransaction(async (client) => {
    const row = await insertActivation(client, {
      userId: user.id, source: 'manual', status: 'scheduled', dispatchAt, createdBy: user.id, now,
    });
    await audit.record({ userId: user.id, actorId: user.id, action: 'activation.triggered',
      details: { activationId: row.id, dispatchAt }, ip }, client);
    return row;
  });
  await alertOwner(user, `Legacy Planner: your messages are scheduled to send at ${dispatchAt.toISOString()}. `
    + 'Sign in and cancel if this was not you.');
  return activation;
}

async function cancel(activation, actor, reason, ip) {
  const row = await transition(db, activation.id, CANCELLABLE_STATUSES, {
    status: 'cancelled', cancelled_by: actor ? actor.id : null, cancel_reason: reason, completed_at: clock.now(),
  });
  if (!row) throw new HttpError(409, 'This run can no longer be cancelled');
  await audit.record({ userId: activation.user_id, actorId: actor ? actor.id : null,
    action: 'activation.cancelled', details: { activationId: activation.id, reason }, ip });
  return row;
}

// Signing in or checking in proves the user is fine, so inactivity and trustee runs stop.
async function cancelInactivityRuns(user, reason, ip) {
  const { rows } = await db.query(
    `UPDATE activations SET status = 'cancelled', cancel_reason = $2, cancelled_by = $1,
            completed_at = now(), updated_at = now()
      WHERE user_id = $1 AND source = ANY($4) AND status = ANY($3) RETURNING id`,
    [user.id, reason, CANCELLABLE_STATUSES, AUTO_SOURCES]
  );
  for (const { id } of rows) {
    await audit.record({ userId: user.id, actorId: user.id, action: 'activation.cancelled',
      details: { activationId: id, reason }, ip });
  }
  return rows.length;
}

// Moves a run waiting on confirmation to scheduled. `kind` is 'admin' or 'trustee';
// the caller has already checked that the confirmer may act for this owner.
async function confirmRun(activationId, confirmer, kind, ip) {
  const { rows } = await db.query(
    'SELECT a.*, u.dispatch_delay_hours, u.phone_enc, u.email FROM activations a JOIN users u ON u.id = a.user_id WHERE a.id = $1',
    [activationId]
  );
  const activation = rows[0];
  if (!activation) throw new HttpError(404, 'Activation not found');
  if (activation.user_id === confirmer.id) throw new HttpError(403, 'You cannot confirm your own notification run');
  if (activation.reported_by && activation.reported_by === confirmer.id) {
    throw new HttpError(403, 'The person who reported this cannot also confirm it');
  }
  const dispatchAt = addHours(clock.now(), activation.dispatch_delay_hours);
  const row = await transition(db, activationId, [`awaiting_${kind}`], {
    status: 'scheduled', confirmed_by: confirmer.id, dispatch_at: dispatchAt,
  });
  if (!row) throw new HttpError(409, 'This run is not waiting for your confirmation');
  await audit.record({ userId: activation.user_id, actorId: confirmer.id, action: `activation.${kind}_confirmed`,
    details: { activationId, dispatchAt }, ip });
  const who = kind === 'admin' ? 'An administrator' : 'Your emergency contact';
  await alertOwner(activation, `Legacy Planner: ${who} confirmed your notification run. Messages send at ${dispatchAt.toISOString()} unless you check in.`, { checkIn: true });
  return row;
}

const confirmByAdmin = (activationId, admin, ip) => confirmRun(activationId, admin, 'admin', ip);

// A trusted contact says something has happened. This does not send anything:
// it starts the same check-in window an inactivity run would.
async function reportByTrustee(owner, trustee, ip) {
  const now = clock.now();
  if ((await recipientCount(owner.id)) === 0) {
    throw new HttpError(422, 'This person has no messages ready to send');
  }
  const deadline = addHours(now, owner.checkin_grace_hours);
  const row = await insertActivation(db, {
    userId: owner.id, source: 'trustee', status: 'checkin_pending', checkInDeadline: deadline,
    createdBy: trustee.id, reportedBy: trustee.id, now,
  });
  await audit.record({ userId: owner.id, actorId: trustee.id, action: 'activation.reported_by_trustee',
    details: { activationId: row.id, checkInDeadline: deadline }, ip });
  await alertOwner(owner, `Legacy Planner: ${trustee.name} reported that something has happened to you. `
    + `Your messages will be sent unless you check in before ${deadline.toISOString()}.`, { checkIn: true });
  return row;
}

async function startInactivityChecks(now) {
  const { rows: users } = await db.query(
    `SELECT u.* FROM users u
      WHERE u.inactivity_enabled
        AND u.last_active_at < $1::timestamptz - make_interval(days => u.inactivity_days)
        AND NOT EXISTS (SELECT 1 FROM activations a WHERE a.user_id = u.id AND a.status = ANY($2))
        AND NOT EXISTS (SELECT 1 FROM activations a WHERE a.user_id = u.id AND a.source = 'inactivity'
                          AND a.created_at > u.last_active_at)`,
    [now, OPEN_STATUSES]
  );
  let started = 0;
  for (const user of users) {
    if ((await recipientCount(user.id)) === 0) continue;
    const deadline = addHours(now, user.checkin_grace_hours);
    try {
      const row = await insertActivation(db, {
        userId: user.id, source: 'inactivity', status: 'checkin_pending', checkInDeadline: deadline, now,
      });
      await audit.record({ userId: user.id, action: 'activation.checkin_requested',
        details: { activationId: row.id, checkInDeadline: deadline } });
      await alertOwner(user, `Legacy Planner: we haven't seen you in ${user.inactivity_days} days. `
        + `Check in before ${deadline.toISOString()} or your prepared messages will be sent.`, { checkIn: true });
      started += 1;
    } catch (err) {
      if (err.status !== 409) throw err;
    }
  }
  return started;
}

async function cancelRunsForActiveUsers(now) {
  const { rows } = await db.query(
    `UPDATE activations a SET status = 'cancelled', cancel_reason = 'user_active',
            completed_at = $2, updated_at = now()
       FROM users u
      WHERE u.id = a.user_id AND a.source = ANY($3) AND a.status = ANY($1)
        AND u.last_active_at > a.created_at
      RETURNING a.id, a.user_id`,
    [CANCELLABLE_STATUSES, now, AUTO_SOURCES]
  );
  for (const row of rows) {
    await audit.record({ userId: row.user_id, action: 'activation.cancelled',
      details: { activationId: row.id, reason: 'user_active' } });
  }
  return rows.length;
}

async function escalateExpiredCheckins(now) {
  const { rows } = await db.query(
    `SELECT a.*, u.require_admin_confirmation, u.require_trustee_confirmation, u.dispatch_delay_hours, u.phone_enc, u.email
       FROM activations a JOIN users u ON u.id = a.user_id
      WHERE a.status = 'checkin_pending' AND a.check_in_deadline <= $1`,
    [now]
  );
  for (const activation of rows) {
    let set = { status: 'scheduled', dispatch_at: addHours(now, activation.dispatch_delay_hours) };
    if (activation.require_admin_confirmation) set = { status: 'awaiting_admin' };
    else if (activation.require_trustee_confirmation) set = { status: 'awaiting_trustee' };
    const row = await transition(db, activation.id, ['checkin_pending'], set);
    if (!row) continue;
    await audit.record({ userId: activation.user_id, action: `activation.${row.status}`,
      details: { activationId: row.id, dispatchAt: row.dispatch_at } });
    if (row.status === 'scheduled') {
      await alertOwner(activation, `Legacy Planner: final notice. Your messages send at ${row.dispatch_at.toISOString()} unless you check in.`, { checkIn: true });
    }
  }
  return rows.length;
}

// Each text gets a few tries before it counts as failed: now, then after
// these delays. A run stays "dispatching" until every text has an outcome.
const RETRY_DELAYS_MINUTES = [5, 30];
const MAX_ATTEMPTS = RETRY_DELAYS_MINUTES.length + 1;
// A text still marked "sending" this long means the server stopped mid-send.
// It is not retried, because it may already have gone out.
const STALE_SENDING_MINUTES = 10;
const MINUTE = 60 * 1000;

const renderBody = (bodyEnc, nameEnc) => {
  const name = decrypt(nameEnc);
  return decrypt(bodyEnc).replace(/\{\{\s*name\s*\}\}/gi, name);
};

// `message` is { channel, to, subject, text }.
async function attemptSend(delivery, message, now) {
  try {
    const { id, status } = message.channel === 'email'
      ? await email.send({ to: message.to, subject: message.subject, text: message.text })
      : await sms.send(message.to, message.text);
    await db.query(
      `UPDATE deliveries SET status = 'sent', provider_id = $2, provider_status = $3, error = NULL,
              last_attempt_at = $4, next_attempt_at = NULL, updated_at = now() WHERE id = $1`,
      [delivery.id, id, status || null, now]
    );
  } catch (err) {
    const final = delivery.attempts >= MAX_ATTEMPTS;
    await db.query(
      `UPDATE deliveries SET status = $2, error = $3, last_attempt_at = $4, next_attempt_at = $5, updated_at = now()
        WHERE id = $1`,
      [delivery.id, final ? 'failed' : 'retrying', String(err.message).slice(0, 500), now,
        final ? null : new Date(now.getTime() + RETRY_DELAYS_MINUTES[delivery.attempts - 1] * MINUTE)]
    );
  }
}

// Which channels a (message, contact) pair goes out on. If the chosen channel
// isn't available for this contact, the other one is used instead.
function channelsFor(templateChannel, contact) {
  const has = { sms: Boolean(contact.phone_enc), email: Boolean(contact.email_enc) };
  if (templateChannel === 'both') return ['sms', 'email'].filter((c) => has[c]);
  const other = templateChannel === 'sms' ? 'email' : 'sms';
  if (has[templateChannel]) return [templateChannel];
  return has[other] ? [other] : [];
}

function composeMessage(channel, m, ownerName) {
  const text = renderBody(m.body_enc, m.name_enc);
  if (channel === 'email') {
    return { channel, to: decrypt(m.email_enc), text,
      subject: decrypt(m.subject_enc) || `A message from ${ownerName}` };
  }
  return { channel, to: decrypt(m.phone_enc), text };
}

// Sends whatever this run still owes: first tries, due retries, and recovery
// after a crash. Each (message, contact, channel) row is claimed before
// sending, so two servers or two passes can never send the same thing twice.
async function deliver(activation, now) {
  const { rows: [owner] } = await db.query('SELECT name FROM users WHERE id = $1', [activation.user_id]);
  const { rows: pairs } = await db.query(
    `SELECT t.id AS template_id, t.body_enc, t.channel AS template_channel, t.subject_enc,
            c.id AS contact_id, c.name_enc, c.phone_enc, c.email_enc
       FROM message_templates t
       JOIN template_recipients tr ON tr.template_id = t.id
       JOIN contacts c ON c.id = tr.contact_id
      WHERE t.user_id = $1`,
    [activation.user_id]
  );
  const { rows: existing } = await db.query(
    'SELECT template_id, contact_id, channel FROM deliveries WHERE activation_id = $1', [activation.id]
  );
  const already = new Set(existing.map((d) => `${d.template_id}:${d.contact_id}:${d.channel}`));
  for (const m of pairs) {
    for (const channel of channelsFor(m.template_channel, m)) {
      if (already.has(`${m.template_id}:${m.contact_id}:${channel}`)) continue;
      const { rows: [delivery] } = await db.query(
        `INSERT INTO deliveries (activation_id, template_id, contact_id, channel, status, attempts, last_attempt_at)
         VALUES ($1, $2, $3, $4, 'sending', 1, $5) ON CONFLICT DO NOTHING RETURNING id, attempts`,
        [activation.id, m.template_id, m.contact_id, channel, now]
      );
      if (delivery) await attemptSend(delivery, composeMessage(channel, m, owner.name), now);
    }
  }

  const { rows: retries } = await db.query(
    `UPDATE deliveries SET status = 'sending', attempts = attempts + 1, last_attempt_at = $2, updated_at = now()
      WHERE activation_id = $1 AND status = 'retrying' AND next_attempt_at <= $2
      RETURNING id, attempts, template_id, contact_id, channel`,
    [activation.id, now]
  );
  for (const delivery of retries) {
    const { rows: [m] } = await db.query(
      `SELECT t.body_enc, t.subject_enc, c.name_enc, c.phone_enc, c.email_enc FROM message_templates t, contacts c
        WHERE t.id = $1 AND c.id = $2`,
      [delivery.template_id, delivery.contact_id]
    );
    const message = m && composeMessage(delivery.channel, m, owner.name);
    if (!message || !message.to) {
      await db.query(
        "UPDATE deliveries SET status = 'failed', error = 'Message or contact was deleted or changed', updated_at = now() WHERE id = $1",
        [delivery.id]
      );
      continue;
    }
    await attemptSend(delivery, message, now);
  }

  await db.query(
    `UPDATE deliveries SET status = 'failed', error = 'Outcome unknown: the server stopped while sending', updated_at = now()
      WHERE activation_id = $1 AND status = 'sending' AND last_attempt_at < $2`,
    [activation.id, new Date(now.getTime() - STALE_SENDING_MINUTES * MINUTE)]
  );

  const { rows: [counts] } = await db.query(
    `SELECT count(*) FILTER (WHERE status IN ('sent', 'delivered'))::int AS sent,
            count(*) FILTER (WHERE status IN ('failed', 'undelivered'))::int AS failed,
            count(*) FILTER (WHERE status IN ('sending', 'retrying'))::int AS pending
       FROM deliveries WHERE activation_id = $1`,
    [activation.id]
  );
  if (counts.pending > 0) return null;
  const finalStatus = counts.sent > 0 || counts.failed === 0 ? 'sent' : 'failed';
  const done = await transition(db, activation.id, ['dispatching'], { status: finalStatus, completed_at: now });
  if (done) {
    await audit.record({ userId: activation.user_id, action: `activation.${finalStatus}`,
      details: { activationId: activation.id, sent: counts.sent, failed: counts.failed } });
  }
  return done;
}

async function dispatchDue(now) {
  if (!config.notificationsEnabled) return 0;
  await db.query(
    "UPDATE activations SET status = 'dispatching', updated_at = now() WHERE status = 'scheduled' AND dispatch_at <= $1",
    [now]
  );
  const { rows } = await db.query("SELECT * FROM activations WHERE status = 'dispatching' ORDER BY dispatch_at");
  let finished = 0;
  for (const activation of rows) {
    if (await deliver(activation, now)) finished += 1;
  }
  return finished;
}

// One pass of the background job. Order matters: a user who came back is
// cleared before anything escalates or sends.
async function runSchedulerTick(now = clock.now()) {
  const cancelled = await cancelRunsForActiveUsers(now);
  const started = await startInactivityChecks(now);
  const escalated = await escalateExpiredCheckins(now);
  const dispatched = await dispatchDue(now);
  return { cancelled, started, escalated, dispatched };
}

module.exports = {
  OPEN_STATUSES,
  triggerManual,
  cancel,
  cancelInactivityRuns,
  confirmByAdmin,
  confirmRun,
  reportByTrustee,
  runSchedulerTick,
};
