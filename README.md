# Wayfinder campus navigation

This is the new, empty campus workspace. The active application uses a local API and PostgreSQL/PostGIS. The legacy application is not used by the new entry point; its data is not automatically imported.

## Local development

Requirements: Node.js, PostgreSQL with the PostGIS extension installed, and a dedicated empty database. Install dependencies with `npm install`.

Set these variables in the terminal where the API will run (replace the examples with your local database credentials and a long, random administrator secret):

```powershell
$env:DATABASE_URL = 'postgresql://wayfinder:YOUR_PASSWORD@localhost:5432/wayfinder'
$env:WAYFINDER_ADMIN_TOKEN = 'YOUR_LONG_RANDOM_ADMIN_SECRET'
npm run db:migrate
npm run dev
```

Alternatively, copy `.env.example` to `.env.local` and fill in the local values there. That file is ignored by Git. Its `DATABASE_URL` takes precedence over inherited terminal values to prevent accidental writes to an unrelated database. For the administrator token and port, explicit terminal variables take precedence. Without the file, terminal variables are used. Never share the file or commit real credentials.

The database user needs permission to create the PostGIS extension and the `wayfinder` schema. Where the extension requires elevated database privileges, have the database administrator create it first. The migration creates a separate `wayfinder` schema and does not delete legacy tables. No sample campus is inserted.

Run `npm run dev` and open `http://localhost:3000`; this starts both the map and API. Use **Save campus** to save. The local development proxy reads the token from `.env.local` and supplies it to the API without exposing it in the editor; it blocks browser writes from other origins. Anyone with local access to the editor can make changes. This is a development setup, not an admin login or production authentication. Refreshing discards unsaved edits.

In the editor, find a region using the town or city search (GeoNames through Open-Meteo), enter coordinates, or pan and zoom the map. The town search does not guarantee results for individual campuses. The editing stages group the work into campus, boundary, buildings, roads and gates, building entrances, and floors. For the boundary, hold and drag in 2D; release to pause, then resume or add individual points. Finish the outline and save; reopening the map focuses the saved campus.

To redraw a boundary, open **2. Boundary** and choose **Remove campus boundary**, then draw a replacement. To remove an imported building, select it under **3. Buildings** and choose **Remove selected building**. Removing a building also removes its floors, indoor elements, points and their connected paths. Both changes remain unsaved until **Save campus**; reload beforehand to discard them.

Within the boundary, the road stage can import available Overture road segments, or you can draw roads by holding and dragging. The eraser removes entire imported or drawn campus segments; it does not modify the background map. Campus and building gates can be marked main or side. Routing follows road lines and same-level intersections, joins a point to its nearest road or corridor within 2 metres, and connects a line endpoint within 2 metres of another line on the same level. Room doors, lifts and stairs can be destinations. Existing destination points are retained for compatibility. A single matching main or side entrance outside and on level 0 within 2 metres can connect automatically; when there are multiple candidates, other floors, or larger gaps, use **Connect path** to link the correct entrance points. Review nearby roads, crossings and doors: these short automatic connections do not check for walls, barriers or bridges, and source coverage can be incomplete. Derived lines are not treated as verified accessible paths; accessible routes require explicit verified connections. Routing rejects maps with more than 3,000 road and corridor segments.

Create a named campus using **Create empty campus**, or select imported buildings and use **Create campus from selected** to copy them, their sections, floors and linked floor data into a new campus. The campus selector opens each separately; nearby unverified buildings are hidden by default for named campuses. **Load vegetation in this area** downloads Overture land-cover areas around the map center; save the campus to keep them. Land cover is approximate and does not identify individual trees.

`npm run build` checks types and builds the client. `npm run test:fresh` runs the routing foundation tests. A valid PostgreSQL/PostGIS instance is required for migration and database integration checks.

## Footprint lookup

The optional Overture lookup requires Python 3.11 or newer. Install the pinned client into a project-local Python environment using `python -m pip install -r requirements-overture.txt`, and set `OVERTURE_PYTHON` in `.env.local` to that environment's Python executable. If the package is installed in a separate directory, set `OVERTURE_PYTHONPATH` as well. Restart the API after changing these settings. The computer used for this development task has these paths configured locally; they are not included in the repository.

When the map is zoomed in, nearby Overture building footprints appear automatically as temporary, unverified previews. These are not saved to the database. In the map editor, select a preview and choose **Import building as draft**, then check its name, outline, height and optional floor count before saving. The floor count is descriptive and does not automatically create indoor floor plans. You can also draw a campus boundary and choose **Find building footprints**; that search covers the rectangle surrounding the boundary, so inspect each candidate before importing it. Polygon holes and multiple parts are preserved; use the detailed GeoJSON editor to edit these, or redraw to replace them with one simple outline. Heights without source data default to an estimate. Overture buildings are ODbL-licensed; retain attribution and review applicable data-use requirements. The map background and footprint lookup require network access. The first lookup can take some time, and unavailable or incomplete source coverage can leave an area without previews.

Use **Move / resize building** and drag the on-map handles to move or resize the building along with its floor geometry, plan references, and building points. Review connections to outside points afterward. Use **Move footprint corners** to adjust an outline, and **Cut hole or shape** to remove a drawn area. Select two or more buildings and choose **Merge selected buildings** to keep their separate sections and floors under one building. Add and edit building sections for different heights and floor counts; draw all the sections that should appear in 3D. Section corners can be moved individually. Middle-mouse drag orbits the map. These tools edit footprint extrusions, not arbitrary 3D meshes. Moving individual footprint or section corners does not reshape the interior floor geometry, so check its alignment afterward.

## Indoor floor editor

In the map editor, select a saved or draft building, enter a floor name and level, and select **Floor**. Each level can have its own outline, separate parts and cutouts, so an upper floor can cover just part of the building. Draw rooms as polygons and corridors and walls as lines directly on the building map; select a shape to rename, redraw or remove it. Building entrances, room doors, stairs, lifts and ramps are separate named point tools. Select a point to move, rename or remove it. Changes are saved with **Save campus**.

For rooms, click the corners or hold and drag to trace the outline, then choose **Finish floor shape**. A newly placed gate or entrance is selected immediately, so its name can be corrected in the selected-point field before saving.

To add a corridor branch, choose **Draw corridor**, or select an existing corridor and choose **Draw branch from this corridor**. Draw from any point along a corridor to another corridor or to a lift, stairs, ramp, entrance or other navigation point on the same floor. A green ring marks a snap target within 2 metres. Finish the drawing and save; the branch is included in routing without adding manual path connections. Corridor names are optional, and a branch started on a corridor inherits its name when possible. Verify that the drawn branch follows a real passage, since snapping does not detect walls.

The on-map toolbar offers select, pencil, straight line, curve, rectangle, eraser and delete controls where applicable. A curve uses three clicks: start, control point and end. The eraser removes a whole editable road or floor item. Select a road or floor shape to rename, redraw, delete or move individual points; select a building to edit it through the building controls. Changes remain a draft until saved.

Optionally select a PNG, JPEG or WebP reference image up to 1 MB. Click its top-left, top-right, bottom-right and bottom-left corners on the map, then choose **Align reference**. The four map points determine position, scale and rotation. Use **Realign reference** to adjust it, and save the campus. Plan images are stored in the database; the complete campus save is limited to 10 MB. Corridor lines contribute to the navigation graph; room shapes, walls and plan images remain visual references and do not establish walkability automatically.

## Current scope

The outdoor map, indoor floor editor and graph routing are early features. Explicit entrance and matching stair/lift/ramp connections can join floors; automatic validation of real-world walkability, an indoor minimap, multi-user editing and production authentication remain future work. Do not rely on it for real-world navigation yet.
Phase 1 — Fresh project foundation
Build
1. Remove the old application workflow and unused legacy project components within the project’s scope.
2. Replace the prototype’s browser-only storage with a backend and PostgreSQL/PostGIS database.
3. Create the core entities: campus, building, floor, room, building entrance, room door, path, and navigation connection.
4. Set up database migrations, basic admin access, and a development setup guide.
5. Start with an empty campus, as requested.
Test before moving on
- The application starts from a clean setup.
- Data can be created, saved, retrieved, and retained after restart.
- Database migrations run successfully on an empty database.
- The previous navigation workflow no longer appears.
Data reset: You have authorized removing the old data. I’ll identify the application’s exact browser-storage and database targets before clearing them, and report what was removed. I won’t delete unrelated browser or computer data.
Phase 2 — Campus map and building footprints
Build
1. Add the interactive outdoor map with pan, zoom, rotation, and 2D/3D switching.
2. Let an admin locate a campus and define its boundary.
3. Add footprint lookup from Overture Maps and display results as drafts.
4. Allow the admin to draw or correct a footprint when automatic data is missing or inaccurate.
5. Save building name, height, floor count, footprint, and data source.
Test before moving on
- A building can be imported or drawn, edited, saved, and reopened.
- The 2D footprint and 3D extrusion represent the same building.
- An absent footprint produces a clear message and allows manual creation.
- Draft buildings are distinguishable from verified buildings.
Phase 3 — Indoor floor editor
Build
1. Let an admin create floors and upload or draw a floor plan.
2. Align the floor plan with its building using scale, rotation, and reference points.
3. Add tools for rooms, corridors, walls, room doors, building entrances, stairs, lifts, and ramps.
4. Make building entrances and room doors distinct types with separate rules.
5. Support editing, saving, reloading, and previewing each floor.
Test before moving on
- Floor layouts retain their position and scale after reload.
- A room door cannot be used as an outdoor building entrance.
- Multiple buildings and floors can be edited without losing each other’s data.
- The Admin Block ground floor can be represented accurately enough for the pilot.
Phase 4 — Connected routing
Build
1. Create a single navigation graph covering outdoor paths and indoor floors.
2. Add explicit links between each building entrance’s outdoor and indoor sides.
3. Add connections for corridors, doors, stairs, lifts, and ramps.
4. Calculate routes using Dijkstra or A*, with walking and accessible-route options.
5. Return one route divided into outdoor and floor segments for display.
6. Show useful errors for disconnected or invalid paths instead of drawing invented shortcuts.
Test before moving on
- CT Main Gate → Admin Block entrance → Mechanical Lab follows the declared paths.
- The route remains the same when changing between campus and floor views.
- A Soil Lab room door cannot change the building entrance used by the route.
- Same-floor, cross-floor, cross-building, disconnected, and accessible routes pass automated tests.
- A missing connection produces an actionable error.
Phase 5 — Game-inspired map and minimap
Build
1. Style the campus map with simplified 3D buildings and clear place icons, inspired by your references.
2. Add a highlighted route and turn instruction card.
3. Add a compact minimap that uses the same campus data and route.
4. On entering a building, focus the building, fade or hide the roof, and display the appropriate indoor floor and minimap.
5. Add floor selection and allow users to inspect upcoming route segments.
Test before moving on
- The same route appears in 2D, 3D, and the minimap.
- Switching to the indoor view keeps the correct destination and route.
- The map does not display floor coordinates on the campus map.
- Controls and labels remain usable on desktop and mobile screen sizes.
- The route is readable when buildings or roofs would otherwise obscure it.
Phase 6 — Editable 3D buildings
Build
1. Generate simple 3D buildings from verified footprints and heights.
2. Let admins edit building shape, height, floors, roof, colors, and entrance positions.
3. Support optional custom GLB building models.
4. Add floor cutaways so users can see inside a selected building.
5. Keep visual models linked to the same building and floor records used by routing.
Test before moving on
- Edits persist after saving and reopening.
- Replacing a visual model does not break entrances or routes.
- Building and floor geometry remain aligned.
- The map remains usable on a representative phone or laptop.
Phase 7 — Location and indoor transitions
Build
1. Add permission-based outdoor device location and show its accuracy.
2. Add manual start selection and floor selection.
3. Add QR-code entry at known entrances or indoor points.
4. Switch to the indoor map automatically only when location and floor are reliable; otherwise let the user confirm.
5. Investigate more precise indoor positioning as a separate optional feature.
Test before moving on
- Denied or inaccurate location does not prevent manual navigation.
- Scanning or selecting a known entrance opens the correct building and floor.
- The app does not silently choose the wrong floor.
- Location permission and uncertainty are clearly presented.
Phase 8 — End-to-end verification
Test
- Create a campus from an empty installation.
- Add two buildings and at least two floors.
- Create and validate routes between outdoor and indoor destinations.
- Test normal and accessible routing, error cases, and floor switching.
- Restart the services and verify that all data remains.
- Export and restore a campus backup.
- Test the app on desktop and mobile, including a weaker network connection.
- Review the result against your reference images and the pilot route.
Only after these checks pass will the rebuild be considered ready.
