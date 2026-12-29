const db = require('../db');
const { decrypt } = require('../utils/crypto');

const CATEGORIES = ['documents', 'accounts', 'wishes', 'instructions', 'other'];

const serializeEntry = (e) => ({
  id: e.id,
  category: e.category,
  title: decrypt(e.title_enc),
  body: decrypt(e.body_enc),
  createdAt: e.created_at,
  updatedAt: e.updated_at,
});

// The vault opens to emergency contacts once a run has actually gone out,
// whether it ended "sent" or "failed". Cancelled or pending runs never open it.
async function isReleased(ownerId) {
  const { rows } = await db.query(
    "SELECT 1 FROM activations WHERE user_id = $1 AND status IN ('sent', 'failed') LIMIT 1", [ownerId]
  );
  return rows.length > 0;
}

async function entries(ownerId) {
  const { rows } = await db.query(
    'SELECT * FROM vault_entries WHERE user_id = $1 ORDER BY category, created_at', [ownerId]
  );
  return rows.map(serializeEntry);
}

module.exports = { CATEGORIES, serializeEntry, isReleased, entries };
