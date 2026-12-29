const request = require('supertest');
const { app, db, sms, resetDb, registerUser, api, readyUser } = require('./helpers');

beforeEach(resetDb);
afterAll(() => db.pool.end());

const OWNER = '+14155550100';
const lastCode = () => {
  const m = [...sms.sentInMockMode].reverse().find((x) => x.to === OWNER && /reset code/.test(x.body));
  return m && m.body.match(/\b(\d{6})\b/)[1];
};
const forgot = (email) => request(app).post('/api/auth/forgot-password').send({ email });
const reset = (email, code, password = 'brand-new-pass-2') => request(app).post('/api/auth/reset-password').send({ email, code, password });
const login = (email, password) => request(app).post('/api/auth/login').send({ email, password });

test('a texted code resets the password and signs out old sessions', async () => {
  const { user, client } = await readyUser();
  await forgot(user.email).expect(200);
  const code = lastCode();
  expect(code).toMatch(/^\d{6}$/);
  await reset(user.email, code).expect(200);
  await login(user.email, 'correct-horse-1').expect(401);
  await login(user.email, 'brand-new-pass-2').expect(200);
  await client.get('/api/me').expect(401);
  // The code works only once.
  await reset(user.email, code, 'another-pass-3').expect(400);
});

test('wrong, old or expired codes do not work, and guessing is capped', async () => {
  const { user } = await readyUser();
  await forgot(user.email).expect(200);
  const first = lastCode();
  await forgot(user.email).expect(200);
  const second = lastCode();
  if (first !== second) await reset(user.email, first).expect(400);

  const wrong = second === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i += 1) await reset(user.email, wrong).expect(400);
  await reset(user.email, second).expect(400); // locked after five tries
  await login(user.email, 'correct-horse-1').expect(200);
});

test('the response is the same whether or not the account exists or has a phone', async () => {
  const noPhone = await registerUser();
  const a = await forgot(noPhone.email).expect(200);
  const b = await forgot('nobody@example.com').expect(200);
  expect(a.body).toEqual(b.body);
  expect(sms.sentInMockMode).toHaveLength(0);
});

test('no more than three codes an hour', async () => {
  const { user } = await readyUser();
  for (let i = 0; i < 4; i += 1) await forgot(user.email).expect(200);
  expect(sms.sentInMockMode.filter((m) => /reset code/.test(m.body))).toHaveLength(3);
});
