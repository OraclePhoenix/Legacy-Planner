// For whoever runs the server, when a user has no mobile number saved and
// cannot reset their own password. Prints a one-time temporary password.
// Add --turn-off-two-step if they also lost their authenticator app and recovery codes.
// Usage: npm run reset-password -- someone@example.com [--turn-off-two-step]
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../src/db');
const audit = require('../src/services/audit');

(async () => {
  const email = (process.argv[2] || '').toLowerCase();
  if (!email) throw new Error('Usage: npm run reset-password -- <email>');
  const temporary = `${crypto.randomBytes(9).toString('base64url')}7a`;
  const hash = await bcrypt.hash(temporary, 12);
  const { rows } = await db.query(
    'UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE lower(email) = $1 RETURNING id',
    [email, hash]
  );
  if (!rows[0]) {
    console.log(`No user with email ${email}`);
  } else {
    await audit.record({ userId: rows[0].id, action: 'user.password_reset_by_operator' });
    if (process.argv.includes('--turn-off-two-step')) {
      await require('../src/services/twoFactor').disable(rows[0].id, null, null);
      console.log('Two-step sign-in is now off for this account.');
    }
    console.log(`Temporary password for ${email}: ${temporary}`);
    console.log('Give it to them in person or by phone, and ask them to change it in Settings.');
  }
  await db.pool.end();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
