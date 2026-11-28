const request = require('supertest');
const { app, db, clock, resetDb, registerUser, api } = require('./helpers');
const totp = require('../src/utils/totp');

beforeEach(resetDb);
afterAll(() => db.pool.end());

const login = (email, password, code) => request(app).post('/api/auth/login').send({ email, password, ...(code ? { code } : {}) });
const codeAt = (secret, ms) => totp.codeAt(secret, totp.stepAt(new Date(ms)));

async function withTwoFactor() {
  const user = await registerUser();
  const client = api(user);
  await client.post('/api/me/two-factor/setup', { password: 'wrong-pass-123' }).expect(403);
  const { secret, otpauthUrl } = (await client.post('/api/me/two-factor/setup', { password: user.password }).expect(200)).body;
  expect(otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
  await client.post('/api/me/two-factor/enable', { code: '000000' === codeAt(secret, Date.now()) ? '111111' : '000000' }).expect(422);
  const { recoveryCodes } = (await client.post('/api/me/two-factor/enable', { code: codeAt(secret, Date.now()) }).expect(200)).body;
  expect(recoveryCodes).toHaveLength(10);
  return { user, client, secret, recoveryCodes };
}

test('RFC 6238 test vector', () => {
  const secret = totp.base32Encode(Buffer.from('12345678901234567890'));
  expect(totp.codeAt(secret, totp.stepAt(new Date(59 * 1000)))).toBe('287082');
  expect(totp.codeAt(secret, totp.stepAt(new Date(1111111109 * 1000)))).toBe('081804');
});

test('once on, signing in needs the code, and each code works once', async () => {
  const { user, secret } = await withTwoFactor();
  const first = await login(user.email, user.password).expect(200);
  expect(first.body).toEqual({ twoFactorRequired: true });

  clock.set(Date.now() + 60 * 1000);
  const code = codeAt(secret, Date.now() + 60 * 1000);
  const ok = await login(user.email, user.password, code).expect(200);
  expect(ok.body.token).toBeTruthy();
  expect(ok.body.user.twoFactorEnabled).toBe(true);
  await login(user.email, user.password, code).expect(401); // replay
});

test('a recovery code works once, and wrong codes lock sign-in for a while', async () => {
  const { user, recoveryCodes } = await withTwoFactor();
  const res = await login(user.email, user.password, recoveryCodes[0].toUpperCase()).expect(200);
  expect(res.body.recoveryCodesLeft).toBe(9);
  await login(user.email, user.password, recoveryCodes[0]).expect(401);

  for (let i = 0; i < 4; i += 1) await login(user.email, user.password, '123456').expect(401);
  await login(user.email, user.password, recoveryCodes[1]).expect(429);
  clock.set(Date.now() + 16 * 60 * 1000);
  await login(user.email, user.password, recoveryCodes[1]).expect(200);
});

test('turning it off needs the password and a code', async () => {
  const { user, client, secret } = await withTwoFactor();
  clock.set(Date.now() + 60 * 1000);
  await client.post('/api/me/two-factor/disable', { password: user.password, code: '12' }).expect(401);
  await client.post('/api/me/two-factor/disable', { password: user.password, code: codeAt(secret, Date.now() + 60 * 1000) }).expect(200);
  expect((await login(user.email, user.password).expect(200)).body.token).toBeTruthy();
});
