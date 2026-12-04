# Kemsight Backend - Phase 1

Node.js (>=18) + Express 5 + PostgreSQL (English only). 11 Phase 1 endpoints under `/api/v1`.

## Setup
```bash
npm install
cp .env.example .env        # fill DATABASE_URL and JWT_SECRET
npm run db:init             # creates the 5 Phase 1 tables
npm run create-admin -- "Your Name" admin@mail.com StrongPass123
npm run dev
```

## Endpoints
| # | Method | Path | Auth |
|---|--------|------|------|
| 1 | POST | /auth/register | - |
| 2 | POST | /auth/login | - |
| 3 | GET | /artifacts?page&limit&period&is_abroad | - |
| 4 | GET | /artifacts/search?q= | - |
| 5 | GET | /artifacts/:id | - |
| 6 | POST | /predict/artifact (multipart `image`) | - |
| 7 | POST | /admin/artifacts | admin |
| 8 | PUT | /admin/artifacts/:id | admin |
| 9 | DELETE | /admin/artifacts/:id | admin |
| 10 | POST | /admin/artifacts/:id/images (multipart `image`, `source_url`, `license_type`, `is_primary`) | admin |
| 11 | GET | /admin/stats | admin |

Admin routes need `Authorization: Bearer <token>`.

## Plugging in the AI model
Everything is in **`src/services/aiClient.js`**:
- `predictArtifact(buffer, mimetype)` -> `{ label, confidence }` (label must equal `artifacts.class_label`)
- `checkImageSafety(buffer, mimetype)` -> `{ safe }` (FR-REC-02 hook, currently always safe)

Set `AI_SERVICE_URL` / `AI_SERVICE_API_KEY` in `.env`. Until then `/predict/artifact` returns 503.
For testing without a model: `AI_MOCK=true` returns label `mock_artifact` at 95% - add an artifact with
`class_label = "mock_artifact"` to see the full recognized flow.
Threshold: `CONFIDENCE_THRESHOLD` (default 0.70).

## AI-generated description
`src/services/descriptionAi.js` -> `generateDescription({ name })` calls a separate text API
(`DESC_AI_URL`, `DESC_AI_API_KEY`) and is used by `POST /predict/artifact`, which then returns
`ai_description: { text, is_ai_generated: true }` next to the documented `artifact` data
(or `null` if the API is off/failing). `DESC_AI_MOCK=true` for testing.
"# Kemit" 
