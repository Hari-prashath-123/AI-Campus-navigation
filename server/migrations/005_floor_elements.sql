CREATE TABLE IF NOT EXISTS wayfinder.floor_elements (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL,
  building_id uuid NOT NULL,
  floor_id uuid NOT NULL,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  kind text NOT NULL CHECK (kind IN ('room', 'corridor', 'wall')),
  geometry geometry(Geometry, 4326) NOT NULL CHECK (ST_IsValid(geometry) AND NOT ST_IsEmpty(geometry)),
  CHECK ((kind = 'room' AND GeometryType(geometry) = 'POLYGON') OR (kind IN ('corridor','wall') AND GeometryType(geometry) = 'LINESTRING')),
  FOREIGN KEY (campus_id, building_id, floor_id) REFERENCES wayfinder.floors(campus_id, building_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS wayfinder_floor_elements_geometry_idx ON wayfinder.floor_elements USING gist (geometry);
