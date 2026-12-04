/**
 * ============================================================
 *  AI MODEL INTEGRATION POINT  (placeholder)
 * ============================================================
 * This is the ONLY file that talks to the AI/CNN service.
 * When the model team finishes, edit the two functions below.
 *
 * Expected contract of the AI service (change if theirs differs):
 *   POST {AI_SERVICE_URL}/predict/artifact
 *   Content-Type: multipart/form-data, field "image"
 *   Header (optional): Authorization: Bearer {AI_SERVICE_API_KEY}
 *   Response 200: { "label": "<class_label>", "confidence": 0.93 }
 *
 * "label" must equal artifacts.class_label in the database.
 * Confidence may be 0-1 or 0-100; it is normalised to 0-1 here.
 */
import { config } from '../config/index.js';

export class AiUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.status = 503;
  }
}

/**
 * TODO (FR-REC-02): content-safety check before recognition.
 * Plug the moderation model/API here. Return { safe: boolean }.
 */
export async function checkImageSafety(_buffer, _mimetype) {
  return { safe: true };
}

/**
 * @returns {Promise<{label: string, confidence: number}>} confidence in 0..1
 */
export async function predictArtifact(buffer, mimetype) {
  if (config.ai.mock) {
    return { label: 'mock_artifact', confidence: 0.95 };
  }
  if (!config.ai.url) {
    throw new AiUnavailableError('AI service is not configured yet (set AI_SERVICE_URL)');
  }

  const form = new FormData();
  form.append('image', new Blob([buffer], { type: mimetype }), 'upload');

  let res;
  try {
    res = await fetch(`${config.ai.url.replace(/\/$/, '')}/predict/artifact`, {
      method: 'POST',
      headers: config.ai.apiKey ? { Authorization: `Bearer ${config.ai.apiKey}` } : {},
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new AiUnavailableError('AI service is unreachable');
  }
  if (!res.ok) throw new AiUnavailableError(`AI service error (${res.status})`);

  const data = await res.json();
  let confidence = Number(data.confidence);
  if (confidence > 1) confidence /= 100;
  return { label: String(data.label), confidence };
}
