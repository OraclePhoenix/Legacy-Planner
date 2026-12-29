const request = require('supertest');
const { app, db, sms, resetDb, readyUser } = require('./helpers');
const { runSchedulerTick } = require('../src/services/activations');
const { backfillPhoneHashes } = require('../src/services/checkins');

const DAY = 24 * 60 * 60 * 1000;
const OWNER = '+14155550100';

beforeEach(resetDb);
afterEach(() => jest.restoreAllMocks());
afterAll(() => db.pool.end());

const later = (ms) => new Date(Date.now() + ms);

async function inactiveOwner() {
  const ready = await readyUser({ inactivityEnabled: true, inactivityDays: 7 });
  await runSchedulerTick(later(8 * DAY));
  const current = (await ready.client.get('/api/activations').expect(200)).body.current;
  expect(current.status).toBe('checkin_pending');
  return ready;
}

const checkInText = () => [...sms.sentInMockMode].reverse().find((m) => m.to === OWNER && /check in/i.test(m.body));
const inbound = (From, Body) => request(app).post('/api/webhooks/twilio/inbound').type('form').send({ From, Body });

describe('one-time link', () => {
  test('the check-in text has a link that cancels the run once', async () => {
    const { client } = await inactiveOwner();
    const text = checkInText().body;
    expect(text).toMatch(/reply OK/);
    const token = text.match(/\/check-in#([\w-]+)/)[1];

    const res = await request(app).post('/api/auth/check-in').send({ token }).expect(200);
    expect(res.body.cancelledRuns).toBe(1);
    const { body } = await client.get('/api/activations').expect(200);
    expect(body.current).toBeNull();
    expect(body.activations[0].cancelReason).toBe('user_checked_in_by_link');

    await request(app).post('/api/auth/check-in').send({ token }).expect(400);
    await request(app).post('/api/auth/check-in').send({ token: 'not-a-real-token-at-all' }).expect(400);
  });
});

describe('replying to the text', () => {
  beforeEach(() => jest.spyOn(sms, 'validateWebhook').mockReturnValue(true));

  test('replying OK from the owner number cancels the run', async () => {
    const { client } = await inactiveOwner();
    const res = await inbound(OWNER, ' ok! ').expect(200);
    expect(res.text).toMatch(/checked in\. Your messages will not be sent/);
    expect((await client.get('/api/activations').expect(200)).body.current).toBeNull();
  });

  test('other replies or other numbers change nothing', async () => {
    const { client } = await inactiveOwner();
    expect((await inbound(OWNER, 'who is this?').expect(200)).text).toMatch(/reply OK to check in/);
    expect((await inbound('+14155559999', 'OK').expect(200)).text).not.toMatch(/<Message>/);
    expect((await client.get('/api/activations').expect(200)).body.current.status).toBe('checkin_pending');
  });

  test('accounts that saved a number before this change are matched after backfill', async () => {
    const { client, user } = await inactiveOwner();
    await db.query('UPDATE users SET phone_hash = NULL WHERE id = $1', [user.id]);
    await inbound(OWNER, 'OK').expect(200);
    expect((await client.get('/api/activations').expect(200)).body.current).not.toBeNull();
    expect(await backfillPhoneHashes()).toBe(1);
    await inbound(OWNER, 'OK').expect(200);
    expect((await client.get('/api/activations').expect(200)).body.current).toBeNull();
  });

  test('unsigned requests are refused', async () => {
    jest.restoreAllMocks();
    await inbound(OWNER, 'OK').expect(403);
  });
});
