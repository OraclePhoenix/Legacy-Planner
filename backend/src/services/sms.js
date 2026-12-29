const config = require('../config');

let client = null;
const sentInMockMode = [];
// Tests add numbers here to make mock sends to them fail.
const failInMockMode = new Set();

const isLive = () => Boolean(config.twilio.accountSid && config.twilio.authToken && config.twilio.fromNumber);

function getClient() {
  if (!client) client = require('twilio')(config.twilio.accountSid, config.twilio.authToken);
  return client;
}

// Where Twilio posts delivery receipts. Only set when the API has a public address.
const statusCallbackUrl = () => (config.publicApiUrl ? `${config.publicApiUrl}/api/webhooks/twilio/status` : null);

// Without Twilio credentials messages are logged, not sent, so development can never text anyone.
async function send(to, body) {
  if (!isLive()) {
    if (failInMockMode.has(to)) throw new Error('Mock delivery failure');
    const id = `mock-${Date.now()}-${sentInMockMode.length}`;
    sentInMockMode.push({ id, to, body });
    if (config.env !== 'test') console.log(`[sms:mock] to=${to} body=${JSON.stringify(body)}`);
    return { id, status: 'mock' };
  }
  const params = { to, from: config.twilio.fromNumber, body };
  const callback = statusCallbackUrl();
  if (callback) params.statusCallback = callback;
  const message = await getClient().messages.create(params);
  return { id: message.sid, status: message.status };
}

// Checks that a webhook request really came from Twilio.
function validateWebhook(req, path) {
  if (!isLive() || !config.publicApiUrl) return false;
  const signature = req.get('X-Twilio-Signature') || '';
  return require('twilio').validateRequest(config.twilio.authToken, signature, `${config.publicApiUrl}${path}`, req.body || {});
}

module.exports = { send, isLive, validateWebhook, statusCallbackUrl, sentInMockMode, failInMockMode };
