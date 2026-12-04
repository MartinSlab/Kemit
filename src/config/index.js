import 'dotenv/config';

const required = ['DATABASE_URL', 'JWT_SECRET'];
for (const k of required) {
  if (!process.env[k]) throw new Error(`Missing env var: ${k}`);
}

export const config = {
  port: Number(process.env.PORT) || 4000,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  confidenceThreshold: Number(process.env.CONFIDENCE_THRESHOLD) || 0.7,
  maxImageBytes: (Number(process.env.MAX_IMAGE_MB) || 5) * 1024 * 1024,
  ai: {
    url: process.env.AI_SERVICE_URL || '',
    apiKey: process.env.AI_SERVICE_API_KEY || '',
    mock: process.env.AI_MOCK === 'true',
  },
  // Separate text-generation API used to write artifact descriptions
  descAi: {
    url: process.env.DESC_AI_URL || '',
    apiKey: process.env.DESC_AI_API_KEY || '',
    mock: process.env.DESC_AI_MOCK === 'true',
  },
};
