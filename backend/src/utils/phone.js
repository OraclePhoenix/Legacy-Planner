const { parsePhoneNumberFromString } = require('libphonenumber-js');
const config = require('../config');

// Returns the number in E.164 form, or null when it is not a valid number.
function normalizePhone(raw) {
  if (!raw) return null;
  const parsed = parsePhoneNumberFromString(String(raw).trim(), config.defaultPhoneCountry);
  return parsed && parsed.isValid() ? parsed.number : null;
}

// Returns a lower-cased email address, or null when it doesn't look like one.
function normalizeEmail(raw) {
  if (!raw) return null;
  const email = String(raw).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

module.exports = { normalizePhone, normalizeEmail };
