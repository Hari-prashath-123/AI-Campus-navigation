ALTER TABLE wayfinder.buildings ALTER COLUMN footprint TYPE geometry(Geometry, 4326) USING footprint::geometry;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wayfinder_building_footprint_kind_check' AND conrelid = 'wayfinder.buildings'::regclass) THEN
    ALTER TABLE wayfinder.buildings ADD CONSTRAINT wayfinder_building_footprint_kind_check CHECK (GeometryType(footprint) IN ('POLYGON', 'MULTIPOLYGON'));
  END IF;
END $$;
