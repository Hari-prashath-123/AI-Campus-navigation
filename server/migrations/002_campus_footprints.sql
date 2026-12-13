ALTER TABLE wayfinder.campuses ADD COLUMN IF NOT EXISTS boundary geometry(Polygon, 4326);
ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'draft';
ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS source_date timestamptz;
ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS height_estimated boolean NOT NULL DEFAULT true;
