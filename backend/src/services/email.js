const config = require('../config');

let transport = null;
const sentInMockMode = [];
const failInMockMode = new Set();

const isLive = () => Boolean(config.email.smtpUrl && config.email.from);

function getTransport() {
  if (!transport) transport = require('nodemailer').createTransport(config.email.smtpUrl);
  return transport;
}

// Like SMS: without SMTP settings, email is logged and never sent.
async function send({ to, subject, text }) {
  if (!isLive()) {
    if (failInMockMode.has(to)) throw new Error('Mock email failure');
    const id = `mock-email-${Date.now()}-${sentInMockMode.length}`;
    sentInMockMode.push({ id, to, subject, text });
    if (config.env !== 'test') console.log(`[email:mock] to=${to} subject=${JSON.stringify(subject)}`);
    return { id, status: 'mock' };
  }
  const info = await getTransport().sendMail({ from: config.email.from, to, subject, text });
  return { id: info.messageId, status: 'accepted' };
}

module.exports = { send, isLive, sentInMockMode, failInMockMode };
