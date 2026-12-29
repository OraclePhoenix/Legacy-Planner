const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const audit = require('./audit');
const activations = require('./activations');
const clock = require('../utils/clock');
const { decrypt, lookupHash } = require('../utils/crypto');

const LINK_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const OK_REPLY = /^\s*(ok(ay)?|yes|y|fine|safe|here|alive|i'?m (ok(ay)?|fine|here|safe)|i am (ok(ay)?|fine|here|safe)|check ?in)[\s.!]*$/i;

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Anything that proves the owner is fine: resets the inactivity clock and
// stops any run they did not start themselves.
async function markAlive(user, via, ip = null) {
  await db.query('UPDATE users SET last_active_at = $2 WHERE id = $1', [user.id, clock.now()]);
  const cancelled = await activations.cancelInactivityRuns(user, `user_checked_in_by_${via}`, ip);
  await audit.record({ userId: user.id, actorId: user.id, action: 'user.checked_in', details: { via }, ip });
  return cancelled;
}

// A one-time link for a check-in text. The token sits after "#" so it never
// reaches server logs, and the page asks for a tap so link previews can't use it.
async function createLink(userId) {
  const token = crypto.randomBytes(18).toString('base64url');
  await db.query(
    'INSERT INTO checkin_links (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [hashToken(token), userId, new Date(clock.now().getTime() + LINK_DAYS * DAY)]
  );
  return `${config.frontendUrl}/check-in#${token}`;
}

async function useLink(token, ip) {
  if (typeof token !== 'string' || token.length < 10) return null;
  const { rows: [link] } = await db.query(
    `UPDATE checkin_links SET used_at = $2 WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
     RETURNING user_id`,
    [hashToken(token), clock.now()]
  );
  if (!link) return null;
  const { rows: [user] } = await db.query('SELECT * FROM users WHERE id = $1', [link.user_id]);
  const cancelled = await markAlive(user, 'link', ip);
  return { name: user.name, cancelled };
}

// Handles a text sent to the app's number. Returns the reply to send, or null.
async function handleIncomingText(from, body) {
  const { rows: users } = await db.query('SELECT * FROM users WHERE phone_hash = $1', [lookupHash(from)]);
  if (users.length === 0) return null;
  if (!OK_REPLY.test(body || '')) return 'Legacy Planner: reply OK to check in. To change anything else, sign in.';
  let cancelled = 0;
  for (const user of users) cancelled += await markAlive(user, 'text');
  return cancelled
    ? 'Legacy Planner: thanks, you are checked in. Your messages will not be sent.'
    : 'Legacy Planner: thanks, you are checked in.';
}

// Older accounts saved a phone number before lookup hashes existed.
async function backfillPhoneHashes() {
  const { rows } = await db.query('SELECT id, phone_enc FROM users WHERE phone_enc IS NOT NULL AND phone_hash IS NULL');
  for (const row of rows) {
    await db.query('UPDATE users SET phone_hash = $2 WHERE id = $1', [row.id, lookupHash(decrypt(row.phone_enc))]);
  }
  return rows.length;
}

module.exports = { markAlive, createLink, useLink, handleIncomingText, backfillPhoneHashes, OK_REPLY };
