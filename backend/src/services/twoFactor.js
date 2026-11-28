const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const audit = require('./audit');
const totp = require('../utils/totp');
const clock = require('../utils/clock');
const { encrypt, decrypt } = require('../utils/crypto');
const HttpError = require('../utils/httpError');

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const RECOVERY_CODE_COUNT = 10;

const hashRecovery = (userId, code) => crypto.createHmac('sha256', config.jwtSecret)
  .update(`${userId}:${code.replace(/[\s-]/g, '').toLowerCase()}`).digest('hex');

async function newRecoveryCodes(userId, client = db) {
  await client.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
  const codes = [];
  for (let i = 0; i < RECOVERY_CODE_COUNT; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex');
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
    await client.query('INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1, $2)', [userId, hashRecovery(userId, raw)]);
  }
  return codes;
}

// Checks an authenticator code or a recovery code for an account with
// two-step sign-in on. Repeated wrong codes lock it for a while.
async function checkCode(user, code, ip) {
  const now = clock.now();
  if (user.totp_locked_until && new Date(user.totp_locked_until) > now) {
    throw new HttpError(429, 'Too many wrong codes. Try again in a few minutes.');
  }
  const given = String(code || '').trim();
  let ok = false;
  let usedRecovery = false;
  const step = totp.verify(decrypt(user.totp_secret_enc), given, now);
  if (step !== null) {
    // Moving last_step forward atomically means each code works only once.
    const { rowCount } = await db.query(
      'UPDATE users SET totp_last_step = $2 WHERE id = $1 AND totp_last_step < $2', [user.id, step]
    );
    ok = rowCount === 1;
  } else if (/^[0-9a-f]{5}-?[0-9a-f]{5}$/i.test(given)) {
    const { rowCount } = await db.query(
      'UPDATE recovery_codes SET used_at = $3 WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL',
      [user.id, hashRecovery(user.id, given), now]
    );
    ok = rowCount === 1;
    usedRecovery = ok;
  }
  if (!ok) {
    const { rows: [u] } = await db.query(
      `UPDATE users SET totp_failures = totp_failures + 1,
              totp_locked_until = CASE WHEN totp_failures + 1 >= $2 THEN $3::timestamptz ELSE totp_locked_until END
        WHERE id = $1 RETURNING totp_failures`,
      [user.id, MAX_FAILURES, new Date(now.getTime() + LOCK_MINUTES * 60 * 1000)]
    );
    if (u.totp_failures >= MAX_FAILURES) await db.query('UPDATE users SET totp_failures = 0 WHERE id = $1', [user.id]);
    await audit.record({ userId: user.id, action: 'user.two_factor_rejected', ip });
    throw new HttpError(401, 'That code is not right. Check your authenticator app and try again.');
  }
  await db.query('UPDATE users SET totp_failures = 0, totp_locked_until = NULL WHERE id = $1', [user.id]);
  if (usedRecovery) {
    await audit.record({ userId: user.id, actorId: user.id, action: 'user.recovery_code_used', ip });
  }
  return { usedRecovery };
}

async function startSetup(user) {
  const secret = totp.generateSecret();
  await db.query('UPDATE users SET totp_pending_enc = $2 WHERE id = $1', [user.id, encrypt(secret)]);
  return { secret, otpauthUrl: totp.otpauthUrl(secret, user.email) };
}

async function enable(user, code, ip) {
  if (user.totp_enabled) throw new HttpError(409, 'Two-step sign-in is already on');
  if (!user.totp_pending_enc) throw new HttpError(409, 'Start setup first');
  const secret = decrypt(user.totp_pending_enc);
  const step = totp.verify(secret, code, clock.now());
  if (step === null) throw new HttpError(422, 'That code is not right. Check the app and try again.');
  return db.withTransaction(async (client) => {
    await client.query(
      `UPDATE users SET totp_enabled = true, totp_secret_enc = totp_pending_enc, totp_pending_enc = NULL,
              totp_last_step = $2, totp_failures = 0, totp_locked_until = NULL, updated_at = now() WHERE id = $1`,
      [user.id, step]
    );
    const codes = await newRecoveryCodes(user.id, client);
    await audit.record({ userId: user.id, actorId: user.id, action: 'user.two_factor_enabled', ip }, client);
    return codes;
  });
}

async function disable(userId, ip, actorId = userId) {
  await db.query(
    `UPDATE users SET totp_enabled = false, totp_secret_enc = NULL, totp_pending_enc = NULL,
            totp_failures = 0, totp_locked_until = NULL, updated_at = now() WHERE id = $1`,
    [userId]
  );
  await db.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
  await audit.record({ userId, actorId, action: 'user.two_factor_disabled', ip });
}

const remainingRecoveryCodes = async (userId) => (await db.query(
  'SELECT count(*)::int AS n FROM recovery_codes WHERE user_id = $1 AND used_at IS NULL', [userId]
)).rows[0].n;

module.exports = { checkCode, startSetup, enable, disable, newRecoveryCodes, remainingRecoveryCodes };
