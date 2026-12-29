const express = require('express');
const db = require('../db');
const sms = require('../services/sms');
const checkins = require('../services/checkins');

const router = express.Router();
router.use(express.urlencoded({ extended: false, limit: '20kb' }));

// Every webhook must carry a valid Twilio signature. Without a public API
// address or live credentials nothing can be verified, so everything is refused.
const requireTwilio = (path) => (req, res, next) => {
  if (!sms.validateWebhook(req, path)) return res.status(403).send('Invalid signature');
  next();
};

const FINAL = { delivered: 'delivered', undelivered: 'undelivered', failed: 'undelivered' };

// Twilio's delivery receipts. Only the final outcome is recorded; "queued",
// "sent" and the like are progress updates.
router.post('/twilio/status', requireTwilio('/api/webhooks/twilio/status'), async (req, res, next) => {
  try {
    const { MessageSid, MessageStatus, ErrorCode } = req.body;
    const status = FINAL[MessageStatus];
    if (MessageSid && status) {
      await db.query(
        `UPDATE deliveries SET status = $2, provider_status = $3, error = $4, updated_at = now()
          WHERE provider_id = $1 AND status = 'sent'`,
        [MessageSid, status, MessageStatus, status === 'delivered' ? null : `Carrier could not deliver (Twilio error ${ErrorCode || 'unknown'})`]
      );
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

const escapeXml = (text) => text.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

// Texts sent to the app's number. Replying OK checks the owner in.
router.post('/twilio/inbound', requireTwilio('/api/webhooks/twilio/inbound'), async (req, res, next) => {
  try {
    const reply = await checkins.handleIncomingText(req.body.From, req.body.Body);
    res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?><Response>${reply ? `<Message>${escapeXml(reply)}</Message>` : ''}</Response>`);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
