const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');
const config = require('../config');
const audit = require('./audit');
const sms = require('./sms');
const mailer = require('./email');
const clock = require('../utils/clock');
const { decrypt } = require('../utils/crypto');
const HttpError = require('../utils/httpError');

const CODE_MINUTES = 15;
const MAX_TRIES = 5;
const MAX_CODES_PER_HOUR = 3;
const MINUTE = 60 * 1000;

const hashCode = (userId, code) => crypto.createHmac('sha256', config.jwtSecret).update(`${userId}:${code}`).digest('hex');

// Always looks the same to the caller, so it can't be used to find out
// which emails have accounts or phone numbers.
async function requestReset(email, ip) {
  const { rows: [user] } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  if (!user) return;
  const phone = decrypt(user.phone_enc);
  const now = clock.now();
  const { rows: [{ n }] } = await db.query(
    'SELECT count(*)::int AS n FROM password_resets WHERE user_id = $1 AND created_at > $2',
    [user.id, new Date(now.getTime() - 60 * MINUTE)]
  );
  // Email only counts as a route when real email is set up, so codes never end up in mock logs.
  const byEmail = mailer.isLive();
  if ((!phone && !byEmail) || n >= MAX_CODES_PER_HOUR) {
    await audit.record({ userId: user.id, action: 'user.password_reset_refused',
      details: { reason: n >= MAX_CODES_PER_HOUR ? 'too_many_requests' : 'no_phone' }, ip });
    return;
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  // Only the newest code works.
  await db.query('UPDATE password_resets SET used_at = $2 WHERE user_id = $1 AND used_at IS NULL', [user.id, now]);
  await db.query(
    'INSERT INTO password_resets (user_id, code_hash, expires_at, created_at) VALUES ($1, $2, $3, $4)',
    [user.id, hashCode(user.id, code), new Date(now.getTime() + CODE_MINUTES * MINUTE), now]
  );
  await audit.record({ userId: user.id, action: 'user.password_reset_requested', ip });
  const text = `Legacy Planner: your password reset code is ${code}. It expires in ${CODE_MINUTES} minutes. `
    + 'If you did not ask for this, you can ignore it.';
  // Not awaited, so the response takes the same time whether or not anything goes out.
  if (phone) {
    sms.send(phone, text).catch((err) => console.error(`Failed to text reset code to user ${user.id}:`, err.message));
  }
  if (byEmail) {
    mailer.send({ to: user.email, subject: 'Your Legacy Planner reset code', text })
      .catch((err) => console.error(`Failed to email reset code to user ${user.id}:`, err.message));
  }
}

async function resetPassword(email, code, password, ip) {
  const invalid = new HttpError(400, 'That code is wrong or has expired. Ask for a new one.');
  const { rows: [user] } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  if (!user) throw invalid;
  const now = clock.now();
  const { rows: [reset] } = await db.query(
    `UPDATE password_resets SET attempts = attempts + 1
      WHERE id = (SELECT id FROM password_resets WHERE user_id = $1 AND used_at IS NULL AND expires_at > $2
                   ORDER BY created_at DESC LIMIT 1)
      RETURNING *`,
    [user.id, now]
  );
  if (!reset || reset.attempts > MAX_TRIES) throw invalid;
  const expected = Buffer.from(reset.code_hash, 'hex');
  const given = Buffer.from(hashCode(user.id, String(code).trim()), 'hex');
  if (!crypto.timingSafeEqual(expected, given)) {
    await audit.record({ userId: user.id, action: 'user.password_reset_code_rejected', ip });
    throw invalid;
  }
  const { rowCount } = await db.query('UPDATE password_resets SET used_at = $2 WHERE id = $1 AND used_at IS NULL', [reset.id, now]);
  if (!rowCount) throw invalid;
  const hash = await bcrypt.hash(password, 12);
  // Bumping token_version signs out every existing session.
  await db.query('UPDATE users SET password_hash = $2, token_version = token_version + 1, updated_at = now() WHERE id = $1', [user.id, hash]);
  await audit.record({ userId: user.id, actorId: user.id, action: 'user.password_reset', ip });
}

module.exports = { requestReset, resetPassword };
