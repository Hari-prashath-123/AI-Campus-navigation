// Clip provider roads to the campus so the editable overlay does not extend outside it.
export async function clipRoadSegments(pool, segments, boundary) {
  const outline = { type: 'Polygon', coordinates: [[...boundary, boundary[0]]] };
  const result = await pool.query(`WITH boundary AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($2),4326) AS geom), input AS (SELECT value->>'sourceId' AS source_id, value->>'name' AS name, ST_SetSRID(ST_GeomFromGeoJSON((value->'geometry')::text),4326) AS geom FROM jsonb_array_elements($1::jsonb)), parts AS (SELECT source_id, name, (ST_Dump(ST_CollectionExtract(ST_Intersection(input.geom,boundary.geom),2))).* FROM input CROSS JOIN boundary WHERE ST_IsValid(boundary.geom) AND ST_Intersects(input.geom,boundary.geom)) SELECT source_id || ':' || COALESCE(array_to_string(path,'.'),'') AS "sourceId", name, ST_AsGeoJSON(geom)::json AS geometry FROM parts WHERE NOT ST_IsEmpty(geom) AND ST_NPoints(geom) >= 2`, [JSON.stringify(segments), JSON.stringify(outline)]);
  return result.rows.map(({ geometry, ...road }) => ({ ...road, coordinates: geometry.coordinates }));
}
