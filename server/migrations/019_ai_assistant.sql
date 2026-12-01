CREATE TABLE IF NOT EXISTS operational_ai_settings (
 id integer PRIMARY KEY CHECK(id=1), payload jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), updated_by text NOT NULL
);
CREATE TABLE IF NOT EXISTS operational_ai_context (
 employee text PRIMARY KEY, query jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS operational_ai_usage (
 id bigserial PRIMARY KEY, employee text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 model text NOT NULL, prompt_tokens integer NOT NULL DEFAULT 0, completion_tokens integer NOT NULL DEFAULT 0,
 audio_seconds integer NOT NULL DEFAULT 0
);
