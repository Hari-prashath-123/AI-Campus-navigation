ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS face_skins jsonb NOT NULL DEFAULT '[]'::jsonb;
