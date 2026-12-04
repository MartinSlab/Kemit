/**
 * ============================================================
 *  AI DESCRIPTION GENERATOR  (placeholder - separate API from the CNN)
 * ============================================================
 * Takes the artifact NAME (the one coming from the recognition model /
 * database) and asks a text-generation API to write a short description.
 *
 * Expected contract of the description API (change if yours differs):
 *   POST {DESC_AI_URL}/generate-description
 *   Content-Type: application/json
 *   Header (optional): Authorization: Bearer {DESC_AI_API_KEY}
 *   Body:     { "name": "Rosetta Stone", "language": "en", "prompt": "<built below>" }
 *   Response: { "description": "..." }
 *
 * Fail-soft: on any error it returns null, so recognition never breaks
 * because the description API is down.
 */
import { config } from '../config/index.js';

const cache = new Map(); // `${name}|${lang}` -> text  (simple in-memory cache)

// TODO: tune the prompt with the team. Keep it factual to limit hallucination.
function buildPrompt(name) {
  return (
    `Write a short factual description (3-4 sentences) in English about the ` +
    `Egyptian archaeological artifact "${name}". Mention its historical period and significance only ` +
    `if you are sure. Do not invent details.`
  );
}

export const isDescriptionAiEnabled = () => Boolean(config.descAi.url || config.descAi.mock);

/**
 * @param {{name: string}} p
 * @returns {Promise<string|null>}
 */
export async function generateDescription({ name }) {
  const lang = 'en';
  if (!name || !isDescriptionAiEnabled()) return null;

  const key = `${name}|${lang}`;
  if (cache.has(key)) return cache.get(key);

  if (config.descAi.mock) {
    const text = `[mock ${lang}] AI-generated description for ${name}.`;
    cache.set(key, text);
    return text;
  }

  try {
    const res = await fetch(`${config.descAi.url.replace(/\/$/, '')}/generate-description`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.descAi.apiKey ? { Authorization: `Bearer ${config.descAi.apiKey}` } : {}),
      },
      body: JSON.stringify({ name, language: lang, prompt: buildPrompt(name) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const text = (await res.json()).description;
    if (typeof text !== 'string' || !text.trim()) return null;
    cache.set(key, text.trim());
    return text.trim();
  } catch {
    return null;
  }
}
