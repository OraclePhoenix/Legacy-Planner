// Fills a running server with a realistic, invented plan. Used by the browser
// tests, the iOS simulator test and the screenshot tool, so all three show the
// same thing.
//
//   node tools/demo-data.mjs [http://localhost:4000]
//
// It only talks to the public API and creates its own accounts. It never sends
// anything: run it against a server without Twilio or SMTP settings.
import { pathToFileURL } from 'node:url';

export const PASSWORD = 'demo-password-1';

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const TASKS = [
  ['Sign the will with two witnesses', 'legal', 'high', 9, 'Appointment with Hale & Orr, bring ID.', false],
  ['Name a healthcare proxy', 'legal', 'high', -20, null, true],
  ['List every bank and pension account', 'financial', 'medium', 16, null, false],
  ['Cancel unused subscriptions', 'financial', 'low', -31, null, true],
  ['Update life insurance beneficiaries', 'financial', 'high', -3, 'Policy papers are in the blue folder.', false],
  ['Write letters to the grandchildren', 'personal', 'medium', 40, null, false],
  ['Label the family photo albums', 'personal', 'low', -12, null, true],
  ['Print medication list for the fridge', 'medical', 'medium', -8, null, true],
  ['Set up a password manager emergency kit', 'digital', 'high', 5, null, false],
];
const CONTACTS = [
  ['Nadia Brandt', '+14155550123', 'nadia@example.com', 'Daughter', 1],
  ['Theo Brandt', '+14155550145', null, 'Son', 1],
  ['Ruth Okafor', '+14155550167', 'ruth@example.com', 'Sister', 2],
  ['Sam Whitfield', null, 'sam@example.com', 'Neighbor', 3],
];

export async function seed(base, { id = Date.now().toString(36) } = {}) {
  const call = async (token, method, path, body) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    const data = res.status === 204 ? null : await res.json();
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
    return data;
  };
  const register = async (name, email) => (await call(null, 'POST', '/auth/register', { name, email, password: PASSWORD })).token;

  const email = `margaret.${id}@example.com`;
  const helperEmail = `nadia.${id}@example.com`;
  const owner = await register('Margaret Brandt', email);
  const helper = await register('Nadia Brandt', helperEmail);

  for (const [title, category, priority, due, notes, done] of TASKS) {
    await call(owner, 'POST', '/checklist', { title, category, priority, dueDate: day(due), notes, status: done ? 'completed' : 'pending' });
  }
  const ids = [];
  for (const [name, phone, mail, relationship, priority] of CONTACTS) {
    ids.push((await call(owner, 'POST', '/contacts', { name, phone, email: mail, relationship, priority })).contact.id);
  }
  await call(owner, 'POST', '/templates', { name: 'For the children', channel: 'both', subject: 'Something I wrote for you', contactIds: ids.slice(0, 2),
    body: 'Dear {{name}}, if you are reading this, the blue folder in the study has everything you need. I love you. Take your time.' });
  await call(owner, 'POST', '/templates', { name: 'Friends and neighbors', channel: 'sms', subject: null, contactIds: ids.slice(2),
    body: 'Hello {{name}}, this is a note Margaret prepared. Nadia will be in touch about arrangements.' });
  await call(owner, 'POST', '/vault', { title: 'The blue folder', category: 'documents', body: 'Study, second drawer. Will, house deed, insurance and birth certificates.' });
  await call(owner, 'POST', '/vault', { title: 'Music for the service', category: 'wishes', body: 'Nothing gloomy. Start with Clair de Lune.' });
  await call(owner, 'PATCH', '/me', { phone: '+14155550100', inactivityEnabled: true, inactivityDays: 30, remindersEnabled: true });

  await call(owner, 'POST', '/trustees', { email: helperEmail, canReport: true, canConfirm: true });
  const { invitations } = await call(helper, 'GET', '/trustees/invitations');
  await call(helper, 'POST', `/trustees/invitations/${invitations[0].id}/accept`);
  return { email, helperEmail, password: PASSWORD, ownerToken: owner, helperToken: helper };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { email, helperEmail, password } = await seed(process.argv[2] || 'http://localhost:4000', { id: process.argv[3] });
  console.log(JSON.stringify({ email, helperEmail, password }, null, 2));
}
