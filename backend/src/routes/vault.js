const express = require('express');
const { body, param } = require('express-validator');
const db = require('../db');
const validate = require('../middleware/validate');
const audit = require('../services/audit');
const vault = require('../services/vault');
const { encrypt } = require('../utils/crypto');
const HttpError = require('../utils/httpError');

const router = express.Router();
const MAX_ENTRIES = 200;

const rules = (optional) => {
  const o = (chain) => (optional ? chain.optional() : chain);
  return [
    o(body('title')).isString().trim().isLength({ min: 1, max: 200 }),
    o(body('body')).isString().isLength({ min: 1, max: 20000 }),
    body('category').optional().isIn(vault.CATEGORIES),
  ];
};

router.get('/', async (req, res, next) => {
  try {
    const { rows: viewers } = await db.query(
      `SELECT DISTINCT ON (l.actor_id) u.name, l.created_at FROM audit_logs l JOIN users u ON u.id = l.actor_id
        WHERE l.user_id = $1 AND l.action = 'vault.viewed' ORDER BY l.actor_id, l.created_at DESC`,
      [req.user.id]
    );
    res.json({
      entries: await vault.entries(req.user.id),
      released: await vault.isReleased(req.user.id),
      viewedBy: viewers.map((v) => ({ name: v.name, at: v.created_at })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', rules(false), validate, async (req, res, next) => {
  try {
    const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM vault_entries WHERE user_id = $1', [req.user.id]);
    if (n >= MAX_ENTRIES) throw new HttpError(422, `You can keep up to ${MAX_ENTRIES} notes`);
    const { rows } = await db.query(
      'INSERT INTO vault_entries (user_id, category, title_enc, body_enc) VALUES ($1, $2, $3, $4) RETURNING *',
      [req.user.id, req.body.category || 'other', encrypt(req.body.title), encrypt(req.body.body)]
    );
    await audit.record({ userId: req.user.id, actorId: req.user.id, action: 'vault.entry_added', ip: req.ip });
    res.status(201).json({ entry: vault.serializeEntry(rows[0]) });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', param('id').isUUID(), rules(true), validate, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `UPDATE vault_entries SET title_enc = COALESCE($3, title_enc), body_enc = COALESCE($4, body_enc),
              category = COALESCE($5, category), updated_at = now()
        WHERE id = $1 AND user_id = $2 RETURNING *`,
      [req.params.id, req.user.id, req.body.title !== undefined ? encrypt(req.body.title) : null,
        req.body.body !== undefined ? encrypt(req.body.body) : null, req.body.category ?? null]
    );
    if (!rows[0]) throw new HttpError(404, 'Note not found');
    res.json({ entry: vault.serializeEntry(rows[0]) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', param('id').isUUID(), validate, async (req, res, next) => {
  try {
    const { rowCount } = await db.query('DELETE FROM vault_entries WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!rowCount) throw new HttpError(404, 'Note not found');
    await audit.record({ userId: req.user.id, actorId: req.user.id, action: 'vault.entry_deleted', ip: req.ip });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
