const request = require('supertest');
const { app, db, sms, resetDb, api, readyUser, registerUser } = require('./helpers');
const { runSchedulerTick } = require('../src/services/activations');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const PHRASE = 'SEND MY MESSAGES';
const SAM = '+14155550111';

beforeEach(resetDb);
afterEach(() => { sms.failInMockMode.clear(); jest.restoreAllMocks(); });
afterAll(() => db.pool.end());

const later = (ms) => new Date(Date.now() + ms);
const sentTo = (phone) => sms.sentInMockMode.filter((m) => m.to === phone);

async function scheduledRun() {
  const ready = await readyUser({ dispatchDelayHours: 1 });
  const { activation } = (await ready.client.post('/api/activations', { password: 'correct-horse-1', confirmationPhrase: PHRASE }).expect(201)).body;
  return { ...ready, activation };
}

const deliveries = async (client, id) => (await client.get(`/api/activations/${id}/deliveries`).expect(200)).body.deliveries;

describe('retries', () => {
  test('a failed text is retried and the run finishes once it goes through', async () => {
    const { client, activation } = await scheduledRun();
    sms.failInMockMode.add(SAM);
    await runSchedulerTick(later(2 * HOUR));
    let [d] = await deliveries(client, activation.id);
    expect(d).toMatchObject({ status: 'retrying', attempts: 1, contactName: 'Sam', templateName: 'Goodbye' });
    expect((await client.get('/api/activations').expect(200)).body.current.status).toBe('dispatching');

    sms.failInMockMode.clear();
    await runSchedulerTick(later(2 * HOUR + 2 * MIN)); // too early for the retry
    expect(sentTo(SAM)).toHaveLength(0);
    await runSchedulerTick(later(2 * HOUR + 6 * MIN));
    [d] = await deliveries(client, activation.id);
    expect(d).toMatchObject({ status: 'sent', attempts: 2, error: null });
    expect(sentTo(SAM)).toHaveLength(1);
    expect((await client.get('/api/activations').expect(200)).body.activations[0].status).toBe('sent');
  });

  test('after three failed tries the text and the run are marked failed', async () => {
    const { client, activation } = await scheduledRun();
    sms.failInMockMode.add(SAM);
    await runSchedulerTick(later(2 * HOUR));
    await runSchedulerTick(later(2 * HOUR + 6 * MIN));
    await runSchedulerTick(later(2 * HOUR + 40 * MIN));
    const [d] = await deliveries(client, activation.id);
    expect(d).toMatchObject({ status: 'failed', attempts: 3, error: 'Mock delivery failure' });
    expect((await client.get('/api/activations').expect(200)).body.activations[0].status).toBe('failed');
  });

  test('a text left mid-send by a crash is marked unknown, never sent twice', async () => {
    const { client, activation, contact, user } = await scheduledRun();
    const { rows: [t] } = await db.query('SELECT id FROM message_templates WHERE user_id = $1', [user.id]);
    await db.query("UPDATE activations SET status = 'dispatching' WHERE id = $1", [activation.id]);
    await db.query(
      "INSERT INTO deliveries (activation_id, template_id, contact_id, status, last_attempt_at) VALUES ($1, $2, $3, 'sending', $4)",
      [activation.id, t.id, contact.id, later(2 * HOUR)]
    );
    await runSchedulerTick(later(2 * HOUR + MIN));
    expect((await deliveries(client, activation.id))[0].status).toBe('sending');
    await runSchedulerTick(later(2 * HOUR + 15 * MIN));
    expect((await deliveries(client, activation.id))[0]).toMatchObject({ status: 'failed', error: expect.stringMatching(/Outcome unknown/) });
    expect(sentTo(SAM)).toHaveLength(0);
  });
});

describe('delivery receipts', () => {
  test('a signed receipt marks the text delivered or undelivered', async () => {
    const { client, activation } = await scheduledRun();
    await runSchedulerTick(later(2 * HOUR));
    const sid = sentTo(SAM)[0].id;
    jest.spyOn(sms, 'validateWebhook').mockReturnValue(true);
    await request(app).post('/api/webhooks/twilio/status').type('form')
      .send({ MessageSid: sid, MessageStatus: 'undelivered', ErrorCode: '30003' }).expect(204);
    expect((await deliveries(client, activation.id))[0]).toMatchObject({ status: 'undelivered', error: expect.stringMatching(/30003/) });

    // A later, conflicting receipt does not overwrite the final outcome.
    await request(app).post('/api/webhooks/twilio/status').type('form')
      .send({ MessageSid: sid, MessageStatus: 'delivered' }).expect(204);
    expect((await deliveries(client, activation.id))[0].status).toBe('undelivered');
  });

  test('receipts without a valid signature are refused', async () => {
    await request(app).post('/api/webhooks/twilio/status').type('form')
      .send({ MessageSid: 'SM1', MessageStatus: 'delivered' }).expect(403);
  });
});

describe('test text to yourself', () => {
  test('sends a generic test or one of your messages to your own number', async () => {
    const { client, user } = await readyUser();
    const { rows: [t] } = await db.query('SELECT id FROM message_templates WHERE user_id = $1', [user.id]);
    await client.post('/api/me/test-message', {}).expect(200);
    const { body } = await client.post('/api/me/test-message', { templateId: t.id }).expect(200);
    expect(body).toMatchObject({ mode: 'mock', to: '+14155550100' });
    expect(sentTo('+14155550100').map((m) => m.body)).toEqual(
      expect.arrayContaining([expect.stringMatching(/test/), `[Test] Hi ${user.name}, this is my message.`])
    );
    expect(sentTo(SAM)).toHaveLength(0);
  });

  test('needs your phone number and only your own messages', async () => {
    const noPhone = api(await registerUser());
    await noPhone.post('/api/me/test-message', {}).expect(422);
    const { user } = await readyUser();
    const { rows: [t] } = await db.query('SELECT id FROM message_templates WHERE user_id = $1', [user.id]);
    const other = (await readyUser()).client;
    await other.post('/api/me/test-message', { templateId: t.id }).expect(404);
  });
});
