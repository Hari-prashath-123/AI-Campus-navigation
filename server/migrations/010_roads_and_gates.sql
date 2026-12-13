CREATE TABLE IF NOT EXISTS wayfinder.campus_roads (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL REFERENCES wayfinder.campuses(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  geometry geometry(LineString,4326) NOT NULL CHECK (ST_IsValid(geometry) AND NOT ST_IsEmpty(geometry))
);
ALTER TABLE wayfinder.points ADD COLUMN IF NOT EXISTS entrance_role text;
ALTER TABLE wayfinder.points DROP CONSTRAINT IF EXISTS points_kind_check;
ALTER TABLE wayfinder.points ADD CONSTRAINT points_kind_check CHECK (kind IN ('waypoint','campus-gate','building-entrance','room-door','destination','stairs','elevator','ramp'));
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wayfinder_entrance_role_check' AND conrelid = 'wayfinder.points'::regclass) THEN
    ALTER TABLE wayfinder.points ADD CONSTRAINT wayfinder_entrance_role_check CHECK (entrance_role IS NULL OR entrance_role IN ('main','side'));
  END IF;
END $$;
