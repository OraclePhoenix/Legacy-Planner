const request = require('supertest');
const { app, db, sms, email, resetDb, registerUser, api, readyUser } = require('./helpers');
const { runSchedulerTick } = require('../src/services/activations');

const HOUR = 60 * 60 * 1000;
const PHRASE = 'SEND MY MESSAGES';

beforeEach(resetDb);
afterEach(() => jest.restoreAllMocks());
afterAll(() => db.pool.end());

const later = (ms) => new Date(Date.now() + ms);

async function sendAll(client) {
  await client.post('/api/activations', { password: 'correct-horse-1', confirmationPhrase: PHRASE }).expect(201);
  await runSchedulerTick(later(48 * HOUR));
  const { body } = await client.get('/api/activations').expect(200);
  return { run: body.activations[0], deliveries: (await client.get(`/api/activations/${body.activations[0].id}/deliveries`)).body.deliveries };
}

describe('contacts', () => {
  test('need a phone number or an email address', async () => {
    const client = api(await registerUser());
    await client.post('/api/contacts', { name: 'Nobody' }).expect(422);
    await client.post('/api/contacts', { name: 'Bad', email: 'not-an-email' }).expect(422);
    const c = (await client.post('/api/contacts', { name: 'Eve', email: ' Eve@Example.com ' }).expect(201)).body.contact;
    expect(c).toMatchObject({ email: 'eve@example.com', phone: null });
    await client.patch(`/api/contacts/${c.id}`, { email: null }).expect(422);
    const { rows } = await db.query('SELECT email_enc FROM contacts WHERE id = $1', [c.id]);
    expect(rows[0].email_enc).not.toContain('eve@');
  });

  test('CSV import accepts email-only rows', async () => {
    const user = await registerUser();
    const csv = 'name,phone,email\nAna,,ana@example.com\nBen,,\nCal,+14155550125,cal@example.com\n';
    const res = await user.auth(request(app).post('/api/contacts/import')).attach('file', Buffer.from(csv), 'c.csv').expect(200);
    expect(res.body.imported).toBe(2);
    expect(res.body.errors).toEqual([{ row: 3, message: 'Needs a phone number or an email address' }]);
  });
});

describe('sending', () => {
  test('email messages go by email, with a default subject', async () => {
    const { client, user } = await readyUser();
    const eve = (await client.post('/api/contacts', { name: 'Eve', email: 'eve@example.com' }).expect(201)).body.contact;
    const long = 'x'.repeat(3000);
    await client.post('/api/templates', { name: 'Long', body: `Dear {{name}}, ${long}`, channel: 'sms', contactIds: [eve.id] }).expect(422);
    await client.post('/api/templates', { name: 'Long', body: `Dear {{name}}, ${long}`, channel: 'email', contactIds: [eve.id] }).expect(201);
    const { run, deliveries } = await sendAll(client);
    expect(run.status).toBe('sent');
    expect(email.sentInMockMode).toEqual([expect.objectContaining({
      to: 'eve@example.com', subject: `A message from ${user.name}`, text: `Dear Eve, ${long}`,
    })]);
    expect(deliveries.find((d) => d.contactName === 'Eve')).toMatchObject({ channel: 'email', status: 'sent' });
  });

  test('"both" sends a text and an email; a missing channel falls back to the other', async () => {
    const { client, contact } = await readyUser();
    await client.patch(`/api/contacts/${contact.id}`, { email: 'sam@example.com' }).expect(200);
    const eve = (await client.post('/api/contacts', { name: 'Eve', email: 'eve@example.com' }).expect(201)).body.contact;
    await client.post('/api/templates', { name: 'Both', body: 'Hello {{name}}', channel: 'both', subject: 'From me', contactIds: [contact.id] }).expect(201);
    await client.post('/api/templates', { name: 'Text', body: 'Text for {{name}}', channel: 'sms', contactIds: [eve.id] }).expect(201);
    const { deliveries } = await sendAll(client);
    expect(deliveries.map((d) => `${d.templateName}/${d.contactName}/${d.channel}`).sort()).toEqual([
      'Both/Sam/email', 'Both/Sam/sms', 'Goodbye/Sam/sms', 'Text/Eve/email',
    ]);
    expect(email.sentInMockMode.find((m) => m.to === 'sam@example.com').subject).toBe('From me');
    expect(sms.sentInMockMode.filter((m) => m.body === 'Hello Sam')).toHaveLength(1);
  });

  test('failed emails are retried like texts', async () => {
    const { client } = await readyUser();
    const eve = (await client.post('/api/contacts', { name: 'Eve', email: 'eve@example.com' }).expect(201)).body.contact;
    await client.post('/api/templates', { name: 'E', body: 'Hi', channel: 'email', contactIds: [eve.id] }).expect(201);
    email.failInMockMode.add('eve@example.com');
    const { run } = await sendAll(client);
    expect(run.status).toBe('dispatching');
    email.failInMockMode.clear();
    await runSchedulerTick(later(49 * HOUR));
    expect((await client.get('/api/activations').expect(200)).body.activations[0].status).toBe('sent');
  });
});

test('with email set up, reset codes and alerts also go to the account email', async () => {
  jest.spyOn(email, 'isLive').mockReturnValue(true);
  const user = await registerUser();
  await request(app).post('/api/auth/forgot-password').send({ email: user.email }).expect(200);
  expect(email.sentInMockMode).toEqual([expect.objectContaining({ to: user.email, text: expect.stringMatching(/reset code is \d{6}/) })]);
});
