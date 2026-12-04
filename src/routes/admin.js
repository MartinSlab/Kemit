import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pool, query } from '../config/db.js';
import { requireAdmin } from '../middleware/auth.js';
import { adminImageUpload, hasValidImageSignature } from '../middleware/upload.js';

const router = Router();
router.use(requireAdmin);

const REQUIRED = ['class_label', 'name_en', 'description_en'];
const FIELDS = [...REQUIRED, 'historical_period', 'current_location', 'is_abroad'];

function validateArtifact(body, partial = false) {
  if (!partial) {
    const missing = REQUIRED.filter((k) => !body?.[k] || !String(body[k]).trim());
    if (missing.length) return `Missing fields: ${missing.join(', ')}`;
  }
  if (body?.is_abroad !== undefined && typeof body.is_abroad !== 'boolean') return 'is_abroad must be boolean';
  return null;
}

// Replace sources of an artifact (body.sources = [{citation_text, source_url, author_or_institution}])
async function saveSources(client, artifactId, sources) {
  await client.query('DELETE FROM artifact_sources WHERE artifact_id = $1', [artifactId]);
  for (const s of sources) {
    if (!s.citation_text) throw Object.assign(new Error('Each source needs citation_text'), { status: 400 });
    await client.query(
      'INSERT INTO artifact_sources (artifact_id, citation_text, source_url, author_or_institution) VALUES ($1,$2,$3,$4)',
      [artifactId, s.citation_text, s.source_url || null, s.author_or_institution || null]
    );
  }
}

// POST /api/v1/admin/artifacts
router.post('/artifacts', async (req, res) => {
  const err = validateArtifact(req.body);
  if (err) return res.status(400).json({ error: err });
  if (req.body.sources !== undefined && !Array.isArray(req.body.sources)) {
    return res.status(400).json({ error: 'sources must be an array' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const b = req.body;
    const { rows } = await client.query(
      `INSERT INTO artifacts (class_label, name_en, description_en,
                              historical_period, current_location, is_abroad)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [b.class_label, b.name_en, b.description_en,
       b.historical_period || null, b.current_location || null, b.is_abroad ?? false]
    );
    if (b.sources?.length) await saveSources(client, rows[0].id, b.sources);
    await client.query('COMMIT');
    const { search_vector, ...artifact } = rows[0];
    res.status(201).json(artifact);
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') return res.status(409).json({ error: 'class_label already exists' });
    throw e;
  } finally {
    client.release();
  }
});

// PUT /api/v1/admin/artifacts/:id  (partial update allowed)
router.put('/artifacts/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
  const err = validateArtifact(req.body, true);
  if (err) return res.status(400).json({ error: err });
  if (req.body.sources !== undefined && !Array.isArray(req.body.sources)) {
    return res.status(400).json({ error: 'sources must be an array' });
  }

  const sets = [];
  const params = [];
  for (const f of FIELDS) {
    if (req.body[f] !== undefined) {
      params.push(req.body[f]);
      sets.push(`${f} = $${params.length}`);
    }
  }
  if (!sets.length && req.body.sources === undefined) return res.status(400).json({ error: 'Nothing to update' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let row;
    if (sets.length) {
      params.push(id);
      const r = await client.query(`UPDATE artifacts SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
      row = r.rows[0];
    } else {
      row = (await client.query('SELECT * FROM artifacts WHERE id = $1', [id])).rows[0];
    }
    if (!row) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Artifact not found' }); }
    if (req.body.sources !== undefined) await saveSources(client, id, req.body.sources);
    await client.query('COMMIT');
    const { search_vector, ...artifact } = row;
    res.json(artifact);
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') return res.status(409).json({ error: 'class_label already exists' });
    throw e;
  } finally {
    client.release();
  }
});

// DELETE /api/v1/admin/artifacts/:id
router.delete('/artifacts/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
  const imgs = await query('SELECT image_url FROM artifact_images WHERE artifact_id = $1', [id]);
  const del = await query('DELETE FROM artifacts WHERE id = $1', [id]);
  if (!del.rowCount) return res.status(404).json({ error: 'Artifact not found' });
  for (const { image_url } of imgs.rows) {
    await fs.unlink(path.resolve('uploads', path.basename(image_url))).catch(() => {});
  }
  res.status(204).end();
});

// POST /api/v1/admin/artifacts/:id/images  (multipart: image, source_url, license_type, is_primary?)
router.post('/artifacts/:id/images', adminImageUpload.single('image'), async (req, res) => {
  const cleanup = () => (req.file ? fs.unlink(req.file.path).catch(() => {}) : null);
  const id = parseInt(req.params.id);
  const { source_url, license_type } = req.body || {};

  if (!Number.isInteger(id)) { await cleanup(); return res.status(400).json({ error: 'Invalid id' }); }
  if (!req.file) return res.status(400).json({ error: 'image file is required (field name: image)' });
  if (!source_url?.trim() || !license_type?.trim()) {
    await cleanup();
    return res.status(400).json({ error: 'source_url and license_type are mandatory' });
  }
  const head = (await fs.readFile(req.file.path)).subarray(0, 16);
  if (!hasValidImageSignature(head)) { await cleanup(); return res.status(400).json({ error: 'File is not a valid image' }); }

  const exists = await query('SELECT 1 FROM artifacts WHERE id = $1', [id]);
  if (!exists.rowCount) { await cleanup(); return res.status(404).json({ error: 'Artifact not found' }); }

  const isPrimary = req.body.is_primary === 'true';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (isPrimary) await client.query('UPDATE artifact_images SET is_primary = FALSE WHERE artifact_id = $1', [id]);
    const { rows } = await client.query(
      `INSERT INTO artifact_images (artifact_id, image_url, source_url, license_type, is_primary)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [id, `/uploads/${req.file.filename}`, source_url.trim(), license_type.trim(), isPrimary]
    );
    await client.query('COMMIT');
    res.status(201).json(rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    await cleanup();
    throw e;
  } finally {
    client.release();
  }
});

// GET /api/v1/admin/stats
router.get('/stats', async (_req, res) => {
  const [counts, rec, top] = await Promise.all([
    query(`SELECT (SELECT count(*)::int FROM users) AS users,
                  (SELECT count(*)::int FROM artifacts) AS artifacts,
                  (SELECT count(*)::int FROM artifact_images) AS images`),
    query(`SELECT count(*)::int AS total,
                  count(*) FILTER (WHERE is_recognized)::int AS recognized,
                  count(*) FILTER (WHERE NOT is_recognized)::int AS unrecognized,
                  round(avg(confidence_score)::numeric, 3) AS avg_confidence
           FROM recognition_logs WHERE model_type = 'artifact'`),
    query(`SELECT predicted_label, count(*)::int AS hits FROM recognition_logs
           WHERE is_recognized GROUP BY predicted_label ORDER BY hits DESC LIMIT 5`),
  ]);
  const r = rec.rows[0];
  res.json({
    ...counts.rows[0],
    recognition: {
      ...r,
      avg_confidence: r.avg_confidence === null ? null : Number(r.avg_confidence),
      success_rate: r.total ? Number((r.recognized / r.total).toFixed(3)) : null,
    },
    top_recognized: top.rows,
  });
});

export default router;
