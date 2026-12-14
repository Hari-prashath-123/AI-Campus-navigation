ALTER TABLE wayfinder.campuses ADD COLUMN IF NOT EXISTS objects jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS skin_pattern text;
