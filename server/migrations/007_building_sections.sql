CREATE TABLE IF NOT EXISTS wayfinder.building_sections (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL,
  building_id uuid NOT NULL,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  height double precision NOT NULL CHECK (height > 0 AND height <= 500),
  floor_count integer CHECK (floor_count IS NULL OR floor_count BETWEEN 1 AND 200),
  footprint geometry(Geometry,4326) NOT NULL CHECK (GeometryType(footprint) IN ('POLYGON','MULTIPOLYGON') AND ST_IsValid(footprint) AND NOT ST_IsEmpty(footprint)),
  FOREIGN KEY (campus_id,building_id) REFERENCES wayfinder.buildings(campus_id,id) ON DELETE CASCADE
);
