const { db, resetDb, registerUser, api, readyUser } = require('./helpers');
const { runSchedulerTick } = require('../src/services/activations');

const HOUR = 60 * 60 * 1000;
const PW = 'correct-horse-1';

beforeEach(resetDb);
afterAll(() => db.pool.end());

const later = (ms) => new Date(Date.now() + ms);

async function ownerWithTrustee() {
  const { user: owner, client } = await readyUser({ dispatchDelayHours: 1 });
  const trustee = await registerUser();
  await client.post('/api/trustees', { email: trustee.email }).expect(201);
  const [invite] = (await api(trustee).get('/api/trustees/invitations').expect(200)).body.invitations;
  await api(trustee).post(`/api/trustees/invitations/${invite.id}/accept`).expect(200);
  return { owner, client, trustee: api(trustee), trusteeUser: trustee };
}

test('owners keep encrypted notes', async () => {
  const client = api(await registerUser());
  const { entry } = (await client.post('/api/vault', { title: 'Will', body: 'In the blue folder, top drawer', category: 'documents' }).expect(201)).body;
  await client.post('/api/vault', { title: 'x', body: 'y', category: 'nonsense' }).expect(422);
  await client.patch(`/api/vault/${entry.id}`, { body: 'Moved to the safe' }).expect(200);
  const { body } = await client.get('/api/vault').expect(200);
  expect(body).toMatchObject({ released: false, entries: [{ title: 'Will', body: 'Moved to the safe', category: 'documents' }] });
  const { rows } = await db.query('SELECT title_enc, body_enc FROM vault_entries WHERE id = $1', [entry.id]);
  expect(rows[0].body_enc).not.toContain('safe');

  const other = api(await registerUser());
  await other.patch(`/api/vault/${entry.id}`, { body: 'hijack' }).expect(404);
  await other.delete(`/api/vault/${entry.id}`).expect(404);
});

test('emergency contacts see the notes only after the messages have gone out', async () => {
  const { owner, client, trustee, trusteeUser } = await ownerWithTrustee();
  await client.post('/api/vault', { title: 'Passwords', body: 'In 1Password, emergency kit in the safe', category: 'accounts' }).expect(201);

  await trustee.get(`/api/trustees/people/${owner.id}/vault`).expect(403);
  expect((await trustee.get('/api/trustees/people').expect(200)).body.people[0].vaultAvailable).toBe(false);

  // A cancelled run does not open it.
  const run = (await client.post('/api/activations', { password: PW, confirmationPhrase: 'SEND MY MESSAGES' }).expect(201)).body.activation;
  await client.post(`/api/activations/${run.id}/cancel`, { password: PW }).expect(200);
  await trustee.get(`/api/trustees/people/${owner.id}/vault`).expect(403);

  await client.post('/api/activations', { password: PW, confirmationPhrase: 'SEND MY MESSAGES' }).expect(201);
  await runSchedulerTick(later(2 * HOUR));
  expect((await trustee.get('/api/trustees/people').expect(200)).body.people[0].vaultAvailable).toBe(true);
  const { body } = await trustee.get(`/api/trustees/people/${owner.id}/vault`).expect(200);
  expect(body.entries).toEqual([expect.objectContaining({ title: 'Passwords' })]);

  const mine = (await client.get('/api/vault').expect(200)).body;
  expect(mine.released).toBe(true);
  expect(mine.viewedBy).toEqual([expect.objectContaining({ name: trusteeUser.name })]);
});

test('people who are not accepted emergency contacts never see the notes', async () => {
  const { owner, client } = await ownerWithTrustee();
  await client.post('/api/vault', { title: 'A', body: 'B' }).expect(201);
  await client.post('/api/activations', { password: PW, confirmationPhrase: 'SEND MY MESSAGES' }).expect(201);
  await runSchedulerTick(later(2 * HOUR));
  const stranger = api(await registerUser());
  await stranger.get(`/api/trustees/people/${owner.id}/vault`).expect(404);
});
