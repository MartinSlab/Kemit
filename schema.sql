-- Kemsight Phase 1 schema (PostgreSQL)
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  points        INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS artifacts (
  id                SERIAL PRIMARY KEY,
  class_label       VARCHAR(120) NOT NULL UNIQUE,  -- must match CNN model output
  name_en           VARCHAR(255) NOT NULL,
  description_en    TEXT NOT NULL,
  historical_period VARCHAR(120),
  current_location  VARCHAR(255),
  is_abroad         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  search_vector     tsvector GENERATED ALWAYS AS (
    to_tsvector('english',
      coalesce(name_en,'') || ' ' || coalesce(description_en,''))
  ) STORED
);
CREATE INDEX IF NOT EXISTS idx_artifacts_search ON artifacts USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS idx_artifacts_period ON artifacts (historical_period);
CREATE INDEX IF NOT EXISTS idx_artifacts_abroad ON artifacts (is_abroad);

CREATE TABLE IF NOT EXISTS artifact_images (
  id          SERIAL PRIMARY KEY,
  artifact_id INTEGER NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  image_url   TEXT NOT NULL,
  source_url  TEXT NOT NULL,
  license_type VARCHAR(120) NOT NULL,
  is_primary  BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_images_artifact ON artifact_images (artifact_id);

CREATE TABLE IF NOT EXISTS artifact_sources (
  id                   SERIAL PRIMARY KEY,
  artifact_id          INTEGER NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  citation_text        TEXT NOT NULL,
  source_url           TEXT,
  author_or_institution VARCHAR(255)
);
CREATE INDEX IF NOT EXISTS idx_sources_artifact ON artifact_sources (artifact_id);

-- Anonymous logs: no user id, no IP, no image
CREATE TABLE IF NOT EXISTS recognition_logs (
  id               SERIAL PRIMARY KEY,
  model_type       VARCHAR(20) NOT NULL DEFAULT 'artifact',
  predicted_label  VARCHAR(120),
  confidence_score REAL,
  is_recognized    BOOLEAN NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
