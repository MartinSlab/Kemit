import { Router } from 'express';
import { query } from '../config/db.js';

const router = Router();

const LIST_SELECT = `
  SELECT a.id, a.class_label, a.name_en, a.historical_period,
         a.current_location, a.is_abroad,
         (SELECT image_url FROM artifact_images i
           WHERE i.artifact_id = a.id ORDER BY i.is_primary DESC, i.id LIMIT 1) AS primary_image
  FROM artifacts a`;

function paging(req) {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 12));
  return { page, limit, offset: (page - 1) * limit };
}

// GET /api/v1/artifacts?page=&limit=&period=&is_abroad=
router.get('/', async (req, res) => {
  const { page, limit, offset } = paging(req);
  const where = [];
  const params = [];
  if (req.query.period) {
    params.push(req.query.period);
    where.push(`a.historical_period = $${params.length}`);
  }
  if (req.query.is_abroad !== undefined) {
    params.push(req.query.is_abroad === 'true');
    where.push(`a.is_abroad = $${params.length}`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const total = await query(`SELECT count(*)::int AS n FROM artifacts a ${clause}`, params);
  const { rows } = await query(
    `${LIST_SELECT} ${clause} ORDER BY a.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );
  res.json({ items: rows, page, limit, total: total.rows[0].n });
});

// GET /api/v1/artifacts/search?q=   (must be before /:id)
router.get('/search', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'q is required' });
  const { page, limit, offset } = paging(req);
  const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;

  // full-text OR partial match on the name
  const cond = `(a.search_vector @@ plainto_tsquery('english', $1)
                 OR a.name_en ILIKE $2)`;
  const total = await query(`SELECT count(*)::int AS n FROM artifacts a WHERE ${cond}`, [q, like]);
  const { rows } = await query(
    `${LIST_SELECT} WHERE ${cond}
     ORDER BY ts_rank(a.search_vector, plainto_tsquery('english', $1)) DESC, a.id
     LIMIT $3 OFFSET $4`,
    [q, like, limit, offset]
  );
  res.json({ items: rows, page, limit, total: total.rows[0].n });
});

// GET /api/v1/artifacts/:id
router.get('/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
  const a = await query('SELECT id, class_label, name_en, description_en, historical_period, current_location, is_abroad, created_at FROM artifacts WHERE id = $1', [id]);
  if (!a.rows[0]) return res.status(404).json({ error: 'Artifact not found' });
  const [images, sources] = await Promise.all([
    query('SELECT id, image_url, source_url, license_type, is_primary FROM artifact_images WHERE artifact_id = $1 ORDER BY is_primary DESC, id', [id]),
    query('SELECT id, citation_text, source_url, author_or_institution FROM artifact_sources WHERE artifact_id = $1 ORDER BY id', [id]),
  ]);
  res.json({ ...a.rows[0], images: images.rows, sources: sources.rows });
});

export default router;
