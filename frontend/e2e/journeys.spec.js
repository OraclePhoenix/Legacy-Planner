import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { API, expect, notice, signIn, test } from './helpers.js';

test('register, sign out and see a clear error for a wrong password', async ({ page, isMobile }) => {
  const email = `new.${Date.now()}.${isMobile}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Create an account' }).click();
  await page.getByLabel('Name').fill('Ida Moss');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('long-enough-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Ida' })).toBeVisible();
  await expect(page.getByText('Your checklist is empty')).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('not-the-password-1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('add, change, finish and delete a task', async ({ page, signedIn }) => {
  await page.goto('/checklist');
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByRole('textbox', { name: 'Task' }).fill('Choose a photo');
  await page.getByLabel('Due date').fill('2020-01-02');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(notice(page)).toContainText('Task saved.');
  await expect(page.getByText(/Overdue since Jan 2, 2020/)).toBeVisible();
  await page.getByRole('button', { name: /^Choose a photo/ }).click();
  await page.getByRole('textbox', { name: 'Task' }).fill('Choose a portrait');
  await page.getByRole('button', { name: 'Save' }).click();
  const tick = page.getByLabel('Mark Choose a portrait as done');
  await tick.click();
  await expect(tick).toBeChecked();
  await page.getByRole('button', { name: /^Choose a portrait/ }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete “Choose a portrait”?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(notice(page)).toContainText('Task deleted.');
  await expect(page.getByText('Choose a portrait')).toHaveCount(0);
});

test('contacts: add, import and export', async ({ page, signedIn }) => {
  await page.goto('/contacts');
  await page.getByRole('button', { name: 'Add contact' }).click();
  await page.getByLabel('Name').fill('Ola Berg');
  await page.getByLabel('Mobile number').fill('12');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await page.getByLabel('Mobile number').fill('+14155550188');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Ola Berg')).toBeVisible();
  await page.getByLabel('Import CSV').setInputFiles({ name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('name,phone,email,relationship,priority\nPia Lund,+14155550199,,Friend,2\nBad Row,xx,,,2\n') });
  await expect(page.getByText('Imported 1 contact.')).toBeVisible();
  await expect(page.getByText(/^Row \d+:/)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('contacts.csv');
  expect(readFileSync(await download.path(), 'utf8')).toContain('Pia Lund');
});

test('messages and notes: write, preview and test', async ({ page, signedIn }) => {
  await page.goto('/messages');
  await page.getByRole('button', { name: 'Write a message' }).click();
  await page.getByLabel('Label (only you see this)').fill('Book club');
  await page.getByLabel('Message', { exact: true }).fill('Hi {{name}}, keep reading.');
  await page.getByRole('checkbox', { name: /Ruth Okafor/ }).check();
  await expect(page.getByText('Hi Ruth Okafor, keep reading.')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  const card = page.locator('.card', { hasText: 'Book club' });
  await expect(card).toContainText('To Ruth Okafor');
  await card.getByRole('button', { name: 'Send it to me' }).click();
  await expect(notice(page)).toContainText('Test mode: the server logged “Book club”');
  await page.goto('/vault');
  await page.getByRole('button', { name: 'Add a note' }).click();
  await page.getByLabel('Title').fill('Spare key');
  await page.getByLabel('Note', { exact: true }).fill('Under the fern.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Under the fern.')).toBeVisible();
});

test('sending needs the phrase and the password, and can be cancelled', async ({ page, signedIn }) => {
  await page.goto('/send');
  await expect(page.getByText('Ready to send: 4 messages to 4 people.')).toBeVisible();
  await page.getByRole('button', { name: 'Start sending…' }).click();
  await expect(page.getByText(/^Dear Nadia Brandt,/)).toBeVisible();
  await page.getByRole('button', { name: 'This is correct' }).click();
  const schedule = page.getByRole('button', { name: 'Schedule messages' });
  await page.getByLabel('Your password').fill(signedIn.password);
  await page.getByLabel(/^Type SEND MY MESSAGES/).fill('send my messages');
  await expect(schedule).toBeDisabled();
  await page.getByLabel(/^Type SEND MY MESSAGES/).fill('SEND MY MESSAGES');
  await schedule.click();
  await expect(page.locator('.card-urgent')).toContainText('Scheduled');
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Review or cancel' })).toBeVisible();
  await page.getByRole('link', { name: 'Review or cancel' }).click();
  await page.getByRole('button', { name: 'Cancel sending' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Your password').fill('wrong-password-1');
  await sheet.getByRole('button', { name: 'Cancel sending' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await sheet.getByLabel('Your password').fill(signedIn.password);
  await sheet.getByRole('button', { name: 'Cancel sending' }).click();
  await expect(page.getByText('Started by you · you cancelled')).toBeVisible();
});

test('settings: each card saves on its own', async ({ page, signedIn }) => {
  await page.goto('/settings');
  const auto = page.locator('.card', { hasText: 'Automatic sending' });
  await auto.getByLabel('Days without signing in').fill('45');
  await auto.getByRole('switch', { name: 'An administrator must confirm first' }).check();
  await expect(auto.getByText('45 days without signing in')).toBeVisible();
  await expect(auto.getByText('An administrator confirms')).toBeVisible();
  await auto.getByRole('button', { name: 'Save' }).click();
  await expect(notice(page)).toContainText('Settings saved.');
  await page.reload();
  await expect(auto.getByLabel('Days without signing in')).toHaveValue('45');
  await expect(auto.getByRole('switch', { name: 'An administrator must confirm first' })).toBeChecked();
  await expect(page.getByLabel('Your mobile number')).toHaveValue('+14155550100');
});

test('an emergency contact reports, the owner checks in, and it stops', async ({ browser, page, plan, isMobile }) => {
  await signIn(page, plan.helperEmail, plan.password);
  await page.goto('/trusted');
  await page.getByRole('button', { name: 'Report that something has happened' }).click();
  await page.getByLabel('Your password').fill(plan.password);
  await page.getByRole('button', { name: 'Report', exact: true }).click();
  await expect(page.getByText(/They have until .* to sign in and stop it\./)).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await other.goto('http://localhost:3200/');
  await other.getByLabel('Email').fill(plan.email);
  await other.getByLabel('Password').fill(plan.password);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(notice(other)).toContainText("won't be sent");
  await other.context().close();
  await page.reload();
  await expect(page.getByText('Nothing in progress.')).toBeVisible();
});

function totp(secret) {
  const bits = [...secret.replace(/=+$/, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', key).update(step).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

test('two-step sign-in: turn on, then sign in with a recovery code', async ({ page, signedIn }) => {
  await page.goto('/security');
  await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
  await page.getByLabel('Your password').fill(signedIn.password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByAltText('QR code for your authenticator app')).toBeVisible();
  const secret = (await page.locator('form code').textContent()).replaceAll(' ', '');
  await page.getByLabel('6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Turn on', exact: true }).click();
  const code = await page.locator('.codes code').first().textContent();
  await page.getByRole('button', { name: "I've saved them" }).click();
  await expect(page.getByRole('button', { name: 'Turn off' })).toBeVisible();
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill(signedIn.email);
  await page.getByLabel('Password').fill(signedIn.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(notice(page)).toContainText('9 are left');
});

test('an administrator can reject a report that needs confirming', async ({ page, plan }) => {
  const DATABASE_URL = process.env.E2E_DATABASE_URL || 'postgres://legacy:legacy@localhost:5432/legacy_e2e';
  const call = async (token, method, path, body) => {
    const res = await fetch(`${API}/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    expect(res.ok, path).toBe(true);
    return res.json();
  };
  execFileSync('node', ['scripts/make-admin.js', plan.helperEmail], { cwd: '../backend', env: { ...process.env, DATABASE_URL, JWT_SECRET: 'x'.repeat(40), ENCRYPTION_KEY: 'a'.repeat(64) } });
  const { people } = await call(plan.helperToken, 'GET', '/trustees/people');
  await call(plan.helperToken, 'POST', `/trustees/people/${people[0].id}/report`, { password: plan.password });
  await signIn(page, plan.helperEmail, plan.password);
  await page.goto('/admin');
  await page.getByLabel('Show').selectOption('checkin_pending');
  const row = page.locator('.row', { hasText: plan.email });
  await row.getByRole('button', { name: 'Reject' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reject' }).click();
  await expect(notice(page)).toContainText('Rejected for Margaret Brandt.');
  await expect(row).toHaveCount(0);
});

test('losing the connection explains itself and does not sign you out', async ({ page, signedIn }) => {
  await page.route('**/api/**', (route) => route.abort());
  await page.goto('/contacts');
  await expect(page.getByText("Couldn't reach the server.")).toBeVisible();
  await page.unroute('**/api/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Ruth Okafor')).toBeVisible();
});

test('a reply cut off by a weak signal offers to try again', async ({ page, signedIn }) => {
  await page.route('**/api/contacts', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"items":[{"na' }));
  await page.goto('/contacts');
  await expect(page.getByText("Couldn't reach the server.")).toBeVisible();
  await page.unroute('**/api/contacts');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Ruth Okafor')).toBeVisible();
});
