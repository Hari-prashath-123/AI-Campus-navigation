-- The new application has its own schema. This does not alter legacy tables.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE SCHEMA IF NOT EXISTS wayfinder;

CREATE TABLE IF NOT EXISTS wayfinder.campuses (
  id text PRIMARY KEY,
  name text NOT NULL,
  revision bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS wayfinder.buildings (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL REFERENCES wayfinder.campuses(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  footprint geometry(Polygon, 4326) NOT NULL CHECK (ST_IsValid(footprint) AND NOT ST_IsEmpty(footprint)),
  height double precision NOT NULL CHECK (height > 0),
  UNIQUE (campus_id, id)
);
CREATE INDEX IF NOT EXISTS wayfinder_buildings_geometry_idx ON wayfinder.buildings USING gist (footprint);
CREATE TABLE IF NOT EXISTS wayfinder.floors (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL,
  building_id uuid NOT NULL,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  level integer NOT NULL,
  UNIQUE (campus_id, id),
  UNIQUE (campus_id, building_id, id),
  FOREIGN KEY (campus_id, building_id) REFERENCES wayfinder.buildings(campus_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS wayfinder.rooms (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL,
  building_id uuid NOT NULL,
  floor_id uuid NOT NULL,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  boundary geometry(Polygon, 4326),
  FOREIGN KEY (campus_id, building_id, floor_id) REFERENCES wayfinder.floors(campus_id, building_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS wayfinder.points (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL REFERENCES wayfinder.campuses(id) ON DELETE CASCADE,
  building_id uuid,
  floor_id uuid,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  kind text NOT NULL CHECK (kind IN ('waypoint', 'building-entrance', 'room-door', 'destination', 'stairs', 'elevator', 'ramp')),
  location geometry(Point, 4326) NOT NULL,
  UNIQUE (campus_id, id),
  CHECK (floor_id IS NULL OR building_id IS NOT NULL),
  CHECK (kind NOT IN ('room-door', 'destination') OR floor_id IS NOT NULL),
  FOREIGN KEY (campus_id, building_id) REFERENCES wayfinder.buildings(campus_id, id) ON DELETE CASCADE,
  FOREIGN KEY (campus_id, building_id, floor_id) REFERENCES wayfinder.floors(campus_id, building_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS wayfinder_points_location_idx ON wayfinder.points USING gist (location);
CREATE TABLE IF NOT EXISTS wayfinder.edges (
  id uuid PRIMARY KEY,
  campus_id text NOT NULL,
  source_id uuid NOT NULL,
  target_id uuid NOT NULL,
  accessible boolean NOT NULL DEFAULT true,
  CHECK (source_id <> target_id),
  FOREIGN KEY (campus_id, source_id) REFERENCES wayfinder.points(campus_id, id) ON DELETE CASCADE,
  FOREIGN KEY (campus_id, target_id) REFERENCES wayfinder.points(campus_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS wayfinder_unique_edge ON wayfinder.edges (campus_id, LEAST(source_id, target_id), GREATEST(source_id, target_id));
