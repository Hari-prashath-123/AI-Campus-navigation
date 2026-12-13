ALTER TABLE wayfinder.floors ADD COLUMN IF NOT EXISTS outline geometry(Geometry,4326);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wayfinder_floor_outline_check' AND conrelid = 'wayfinder.floors'::regclass) THEN
    ALTER TABLE wayfinder.floors ADD CONSTRAINT wayfinder_floor_outline_check CHECK (outline IS NULL OR (GeometryType(outline) IN ('POLYGON','MULTIPOLYGON') AND ST_IsValid(outline) AND NOT ST_IsEmpty(outline)));
  END IF;
END $$;
