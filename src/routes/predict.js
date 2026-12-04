import { Router } from 'express';
import { query } from '../config/db.js';
import { config } from '../config/index.js';
import { scanUpload, hasValidImageSignature } from '../middleware/upload.js';
import { checkImageSafety, predictArtifact } from '../services/aiClient.js';
import { generateDescription, isDescriptionAiEnabled } from '../services/descriptionAi.js';

const router = Router();

async function logAttempt(label, confidence, recognized) {
  try {
    await query(
      `INSERT INTO recognition_logs (model_type, predicted_label, confidence_score, is_recognized)
       VALUES ('artifact', $1, $2, $3)`,
      [label, confidence, recognized]
    );
  } catch (e) {
    console.error('recognition log failed', e.message); // never fail the request because of logging
  }
}

// POST /api/v1/predict/artifact  (multipart, field "image"). No login required.
router.post('/artifact', scanUpload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'image file is required (field name: image)' });
  if (!hasValidImageSignature(req.file.buffer)) {
    return res.status(400).json({ error: 'File is not a valid image' });
  }

  const safety = await checkImageSafety(req.file.buffer, req.file.mimetype);
  if (!safety.safe) {
    return res.status(422).json({ status: 'rejected', message: 'This image cannot be processed.' });
  }

  const { label, confidence } = await predictArtifact(req.file.buffer, req.file.mimetype);

  let artifact = null;
  if (confidence >= config.confidenceThreshold) {
    const { rows } = await query(
      `SELECT id, class_label, name_en, description_en,
              historical_period, current_location, is_abroad
       FROM artifacts WHERE class_label = $1`, [label]);
    artifact = rows[0] || null;
  }

  const recognized = Boolean(artifact);
  await logAttempt(label, confidence, recognized);

  if (!recognized) {
    return res.json({
      status: 'unrecognized',
      confidence,
      message: 'We could not confidently recognize this artifact. Try a clearer photo.',
    });
  }

  const [images, sources] = await Promise.all([
    query('SELECT id, image_url, source_url, license_type, is_primary FROM artifact_images WHERE artifact_id = $1 ORDER BY is_primary DESC, id', [artifact.id]),
    query('SELECT id, citation_text, source_url, author_or_institution FROM artifact_sources WHERE artifact_id = $1', [artifact.id]),
  ]);

  // AI-written description from the artifact name (separate API, optional, fail-soft)
  let ai_description = null;
  if (isDescriptionAiEnabled()) {
    const text = await generateDescription({ name: artifact.name_en });
    if (text) ai_description = { text, is_ai_generated: true };
  }

  res.json({
    status: 'recognized',
    confidence,
    artifact: { ...artifact, images: images.rows, sources: sources.rows },
    ai_description,
  });
});

export default router;
