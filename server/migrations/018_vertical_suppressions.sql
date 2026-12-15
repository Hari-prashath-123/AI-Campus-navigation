ALTER TABLE wayfinder.floors ADD COLUMN IF NOT EXISTS blocked_verticals jsonb NOT NULL DEFAULT '[]'::jsonb;
