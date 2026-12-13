ALTER TABLE wayfinder.campuses ADD COLUMN IF NOT EXISTS vegetation jsonb NOT NULL DEFAULT '[]'::jsonb;
