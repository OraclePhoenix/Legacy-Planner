// Sends one real text through the configured Twilio account and waits for
// the delivery outcome. Usage: npm run sms-test -- +15551234567
const config = require('../src/config');
const { normalizePhone } = require('../src/utils/phone');

async function main() {
  const to = normalizePhone(process.argv[2]);
  if (!to) throw new Error('Give the number to text, e.g. npm run sms-test -- +15551234567');
  const { accountSid, authToken, fromNumber } = config.twilio;
  if (!accountSid || !authToken || !fromNumber) {
    throw new Error('Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER first');
  }
  const client = require('twilio')(accountSid, authToken);
  const message = await client.messages.create({ to, from: fromNumber, body: 'Legacy Planner: this is a test text. No action needed.' });
  console.log(`Sent ${message.sid} to ${to}, waiting for the delivery receipt...`);
  for (let i = 0; i < 30; i += 1) {
    await new Promise((r) => setTimeout(r, 2000));
    const m = await client.messages(message.sid).fetch();
    if (['delivered', 'undelivered', 'failed'].includes(m.status)) {
      console.log(`Final status: ${m.status}${m.errorCode ? ` (error ${m.errorCode}: ${m.errorMessage || 'see https://www.twilio.com/docs/api/errors/' + m.errorCode})` : ''}`);
      process.exit(m.status === 'delivered' ? 0 : 1);
    }
    process.stdout.write(`  ${m.status}\n`);
  }
  console.log('No final status after a minute. Check the message in the Twilio console.');
  process.exit(1);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
