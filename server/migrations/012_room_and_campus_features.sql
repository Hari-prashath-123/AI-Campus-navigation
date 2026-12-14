ALTER TABLE wayfinder.points ADD COLUMN IF NOT EXISTS room_id uuid;
ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS skin text;
ALTER TABLE wayfinder.campuses ADD COLUMN IF NOT EXISTS areas jsonb NOT NULL DEFAULT '[]'::jsonb;
