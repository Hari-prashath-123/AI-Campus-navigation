ALTER TABLE wayfinder.buildings ADD COLUMN IF NOT EXISTS floor_count integer;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wayfinder_building_floor_count_check' AND conrelid = 'wayfinder.buildings'::regclass) THEN
    ALTER TABLE wayfinder.buildings ADD CONSTRAINT wayfinder_building_floor_count_check CHECK (floor_count IS NULL OR floor_count BETWEEN 1 AND 200);
  END IF;
END $$;
