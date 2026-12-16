import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as LibreMap } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Building2, Crosshair, Layers, LocateFixed, Map as MapIcon, Navigation, Plus, Route, Settings2, X, MousePointer2, Pencil, Minus, Spline, Square, Eraser, Trash2 } from 'lucide-react';
import { connectionError, distance, EMPTY_CAMPUS, findRoute, findRouteOptions, routeChoices, routeFailureMessage, removeBuilding, removeFloorElements, type Campus, type CampusArea, type NodeKind, type Point, type Position } from './model';
import { copySelectedCampus } from './campus-copy';
import { buildingBounds, transformBuilding, type Affine } from './building-transform';
import { drawingPoints, drawingTool, type DrawingMode } from './drawing';
import { corridorSnap } from './corridor-snap';
import { destinationLabel, roomForDoor } from './room-destinations';
import { mirroredEntrances } from './entrance-mirrors';
import { roadSnap } from './road-snap';
import { RoomEditor } from './room-editor';
import { routeDirections, routeViews } from './route-directions';
import { roomPosition } from './room-geometry';
import { Minimap } from './minimap';
import { floorCutaway, lineStrips } from './floor-cutaway';
import { BuildingModels, parseModel } from './glb-layer';
import { useHistory } from './history';
import { prepareCampusSave } from './save-campus';
import { touchesCampus } from './campus-boundary';
import { stairView } from './stair-view';
import { simulationLegs, simulationPosition, smoothHeading } from './route-simulation';
import { PresetPreview, SkinPreview } from './preset-preview';
import { searchOnlineModels, downloadOnlineModel, searchOnlineSkins, downloadOnlineSkin, type OnlineAsset } from './online-presets';
import { verticalMirrors, removePointOrHideVertical } from './vertical-mirrors';
import { buildingFaces } from './building-faces';
import { FaceSkinLayer } from './face-skin-layer';
import { floorHeight } from './floor-elevation';
import { OBJECT_PRESETS, SKIN_PRESETS, skinCanvas, presetGlb, blobData, downloadBlob, objectAsBuilding } from './presets';
import './fresh.css';

maplibregl.setWorkerUrl(workerUrl);

type Tool = 'select' | 'boundary' | 'area' | 'road' | 'redraw-road' | 'erase-road' | 'campus-gate' | 'building' | 'redraw-building' | 'cut-building' | 'building-add-part' | 'building-section' | 'floor-outline' | 'floor-add-part' | 'floor-cut' | 'redraw-element' | 'plan-anchor' | 'move-point' | 'place-object' | 'move-object' | 'waypoint' | 'building-entrance' | 'room-door' | 'destination' | 'connect' | 'room' | 'corridor' | 'wall' | 'stairs' | 'elevator' | 'ramp';
interface FootprintCandidate { sourceId: string; name: string; height: number; heightEstimated: boolean; footprint: Position[]; geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon }
interface PlaceResult { id: number; name: string; admin1?: string; country?: string; latitude: number; longitude: number }
const id = () => crypto.randomUUID();
const empty = (): Campus => ({ ...EMPTY_CAMPUS, buildings: [], floors: [], points: [], edges: [], elements: [] });
const collection = (features: GeoJSON.Feature[] = []): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const shape = (item: { footprint: Position[]; geometry?: GeoJSON.Polygon | GeoJSON.MultiPolygon }): GeoJSON.Polygon | GeoJSON.MultiPolygon => item.geometry || { type: 'Polygon', coordinates: [[...item.footprint, item.footprint[0]]] };

export function FreshApp() {
  const campusHistory = useHistory<Campus>(useMemo(empty, []));
  const data = campusHistory.present, setData = campusHistory.set;
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [campusId, setCampusId] = useState('default');
  const activeCampusId = useRef(campusId);
  activeCampusId.current = campusId;
  const [campuses, setCampuses] = useState<{ id: string; name: string }[]>([]);
  const [campusName, setCampusName] = useState('');
  const [importName, setImportName] = useState('');
  const [selection, setSelection] = useState<string[]>([]);
  const [showNearby, setShowNearby] = useState(false);
  const [showEditorNearby, setShowEditorNearby] = useState(true);
  const [vegetation, setVegetation] = useState<GeoJSON.Feature[]>([]);
  const [vegetationStatus, setVegetationStatus] = useState('');
  const [buildingName, setBuildingName] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [sectionHeight, setSectionHeight] = useState('12');
  const [sectionFloors, setSectionFloors] = useState('');
  const [editingVertices, setEditingVertices] = useState(false);
  const [editingBoundary, setEditingBoundary] = useState(false);
  const [editingTransform, setEditingTransform] = useState(false);
  const [editSectionId, setEditSectionId] = useState('');
  const [elementName, setElementName] = useState('');
  const [pointName, setPointName] = useState('');
  const [entranceRole, setEntranceRole] = useState<'main' | 'side'>('main');
  const [stairFlights, setStairFlights] = useState(1);
  const [roadName, setRoadName] = useState('Campus road');
  const [areaName, setAreaName] = useState('');
  const [areaKind, setAreaKind] = useState<CampusArea['kind']>('parking');
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [selectedObjectId, setSelectedObjectId] = useState('');
  const [objectQuery, setObjectQuery] = useState('');
  const [skinQuery, setSkinQuery] = useState('');
  const [pendingObject, setPendingObject] = useState<{ preset: { id:string; name:string; width:number; depth:number; height:number }; model:string } | null>(null);
  const [onlineObjects, setOnlineObjects] = useState<OnlineAsset[]>([]);
  const [searchingOnlineObjects, setSearchingOnlineObjects] = useState(false);
  const [onlineObjectStatus, setOnlineObjectStatus] = useState('');
  const [onlineSkins, setOnlineSkins] = useState<OnlineAsset[]>([]);
  const [onlineSkinStatus, setOnlineSkinStatus] = useState('');
  const [selectedFaces, setSelectedFaces] = useState<string[]>([]);
  const [applyingSkin, setApplyingSkin] = useState(false);
  const [searchingOnlineSkins, setSearchingOnlineSkins] = useState(false);
  const onlineSkinSequence = useRef(0);
  const [preparingOnline, setPreparingOnline] = useState(false);
  const onlineSearchSequence = useRef(0);
  const [redrawAreaId, setRedrawAreaId] = useState('');
  const [lookingRoads, setLookingRoads] = useState(false);
  const [pendingPlan, setPendingPlan] = useState('');
  const [floorName, setFloorName] = useState('Ground floor');
  const [floorLevel, setFloorLevel] = useState('0');
  const [selectedElementId, setSelectedElementId] = useState('');
  const [roomEditorId, setRoomEditorId] = useState('');
  const [selectedPointId, setSelectedPointId] = useState('');
  const [selectedRoadId, setSelectedRoadId] = useState('');
  const [editingPathVertices, setEditingPathVertices] = useState(false);
  const [drawingMode, setDrawingMode] = useState<DrawingMode>('pencil');
  const [dirty, setDirty] = useState(false);
  const [candidates, setCandidates] = useState<FootprintCandidate[]>([]);
  const [nearby, setNearby] = useState<FootprintCandidate[]>([]);
  const [nearbyStatus, setNearbyStatus] = useState<'loading' | 'ready' | 'error' | 'zoom'>('loading');
  const [nearbyError, setNearbyError] = useState('');
  const [selectedNearby, setSelectedNearby] = useState<FootprintCandidate | null>(null);
  const [geometryText, setGeometryText] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [places, setPlaces] = useState<PlaceResult[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [stops, setStops] = useState<string[]>([]);
  const [accessible, setAccessible] = useState(false);
  const [travelMode, setTravelMode] = useState<'walk' | 'car'>('walk');
  const [route, setRoute] = useState<Point[] | null>(null);
  const [routeOptions, setRouteOptions] = useState<Point[][]>([]);
  const routeInteraction = useRef({ route, routeOptions, admin:false });
  const [simulating, setSimulating] = useState(false);
  const simulatingRef = useRef(false);
  simulatingRef.current = simulating;
  useEffect(() => { if (!route) setSimulating(false); }, [route]);
  useEffect(() => { setRoute(null); setRouteOptions([]); }, [data]);
  const [error, setError] = useState('');
  const [admin, setAdmin] = useState(false);
  routeInteraction.current = { route, routeOptions, admin };
  const visibleNearby = admin ? showEditorNearby : showNearby;
  const [editorStep, setEditorStep] = useState<'campus' | 'boundary' | 'buildings' | 'roads' | 'entrances' | 'floors' | 'grounds' | 'presets'>('campus');
  const [tool, setTool] = useState<Tool>('select');
  const [draft, setDraftRaw] = useState<Position[]>([]);
  const [draftRedo, setDraftRedo] = useState<Position[]>([]);
  const setDraft = useCallback((value: SetStateAction<Position[]>) => { setDraftRedo([]); setDraftRaw(value); }, []);
  const [firstPoint, setFirstPoint] = useState('');
  const [connectionAccessible, setConnectionAccessible] = useState(false);
  const [view3d, setView3d] = useState(true);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const modelLayer = useRef<BuildingModels | null>(null);
  const faceSkinLayer = useRef<FaceSkinLayer | null>(null);
  const [loadedModels, setLoadedModels] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [styleEpoch, setStyleEpoch] = useState(0);
  const centeredOnCampus = useRef(false);
  const previousFloor = useRef('');
  const state = useRef({ data, buildingId, floorId, tool, draft, firstPoint, connectionAccessible, loaded, nearby, admin, selectedPointId, pointName, entranceRole, drawingMode, stairFlights, pendingObject, selectedObjectId });
  state.current = { data, buildingId, floorId, tool, draft, firstPoint, connectionAccessible, loaded, nearby, admin, selectedPointId, pointName, entranceRole, drawingMode, stairFlights, pendingObject, selectedObjectId };
  const previewCell = useRef('');
  const previewSequence = useRef(0);
  const requestPreview = useRef<(m: LibreMap) => void>(() => {});
  requestPreview.current = m => {
    if (m.getZoom() < 14) { previewCell.current = ''; ++previewSequence.current; setNearby([]); setNearbyStatus('zoom'); return; }
    const center = m.getCenter();
    const key = `${Math.round(center.lng / 0.004)}:${Math.round(center.lat / 0.004)}`;
    if (key === previewCell.current) return;
    previewCell.current = key;
    const sequence = ++previewSequence.current;
    setNearbyStatus('loading');
    fetch(`/api/footprint-preview?lon=${encodeURIComponent(center.lng)}&lat=${encodeURIComponent(center.lat)}`)
      .then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Building preview unavailable.'); return result; })
      .then(result => { if (sequence === previewSequence.current) { setNearby(result.candidates); setNearbyStatus('ready'); } })
      .catch(error => { if (sequence === previewSequence.current) { setNearby([]); setNearbyError(error instanceof Error ? error.message : 'Building preview unavailable.'); setNearbyStatus('error'); } });
  };
  const building = data.buildings.find(b => b.id === buildingId);
  const faces = useMemo(() => building ? buildingFaces(building) : [], [building]);
  useEffect(() => { setSelectedFaces([]); }, [buildingId]);
  const currentCampusName = campuses.find(item => item.id === campusId)?.name || 'Campus';
  const floors = data.floors.filter(f => f.buildingId === buildingId).sort((a, b) => a.level - b.level);
  const currentFloor = data.floors.find(f => f.id === floorId);
  const selectedElement = data.elements?.find(item => item.id === selectedElementId && item.floorId === floorId);
  const heightSection = building?.sections?.find(section => section.id === editSectionId);
  const vertical = useMemo(() => verticalMirrors(data), [data]);
  const selectedPoint = [...data.points, ...vertical.points].find(item => item.id === selectedPointId && (item.floorId || '') === floorId);
  const nearestSelectedRoad = selectedPoint && !selectedPoint.floorId ? roadSnap(data, selectedPoint.coordinates, Infinity, false) : null;
  const selectedAreaAccess = selectedPoint?.kind === 'waypoint' && !selectedPoint.floorId && (data.areas || []).some(area => area.name.trim().toLocaleLowerCase() === selectedPoint.name.trim().toLocaleLowerCase());
  const selectedRoad = !floorId ? data.roads?.find(item => item.id === selectedRoadId) : undefined;
  const selectedArea = !floorId ? data.areas?.find(item => item.id === selectedAreaId) : undefined;
  const selectedObject = !floorId ? data.objects?.find(item => item.id === selectedObjectId) : undefined;
  useEffect(() => { setGeometryText(building ? JSON.stringify(shape(building), null, 2) : ''); }, [buildingId]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setLoaded(false); centeredOnCampus.current = false;
    const load = () => fetch(`/api/campus?id=${encodeURIComponent(campusId)}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Could not load the campus. Start the API and check the database setup.');
      return response.json();
    }).then(result => { campusHistory.reset(result.data); setVegetation(result.data.vegetation || []); setVegetationStatus(result.data.vegetation?.length ? `${result.data.vegetation.length} saved vegetation areas · Overture Maps` : ''); setRevision(result.revision); setLoaded(true); setError(previous => previous.startsWith('Could not load the campus.') ? '' : previous); })
      .catch(err => { if (err.name !== 'AbortError') { setError('Could not load the campus. Start the API and check the database setup.'); timer = setTimeout(load, 5000); } });
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [campusId]);

  useEffect(() => { setVegetation(data.vegetation || []); }, [data.vegetation]);

  const undoEdit = () => {
    if (draft.length) { setDraftRedo(previous => [draft[draft.length - 1], ...previous]); setDraftRaw(previous => previous.slice(0, -1)); return; }
    if (draftRedo.length) return;
    if (!campusHistory.past.length) return;
    campusHistory.undo(); setDirty(true); setSelectedPointId(''); setSelectedElementId(''); setSelectedRoadId(''); setSelectedAreaId(''); setError('Change undone. Save the campus to keep this state.');
  };
  const redoEdit = () => {
    if (draftRedo.length) { setDraftRaw(previous => [...previous, draftRedo[0]]); setDraftRedo(previous => previous.slice(1)); return; }
    if (draft.length) return;
    if (!campusHistory.future.length) return;
    campusHistory.redo(); setDirty(true); setError('Change redone. Save the campus to keep this state.');
  };

  const refreshCampuses = useCallback(async () => { const response = await fetch('/api/campuses'); if (response.ok) setCampuses((await response.json()).campuses); }, []);
  useEffect(() => { void refreshCampuses().catch(() => {}); }, [refreshCampuses]);

  const exportCampus = () => {
    if (!loaded) return;
    if (draft.length) { setError('Finish or cancel the drawing before exporting.'); return; }
    const content = JSON.stringify({ format: 'wayfinder-campus', version: 1, name: currentCampusName, data });
    if (content.length > 10_000_000) { setError('This campus exceeds the 10 MB transfer limit. Reduce model or floor-plan sizes before exporting.'); return; }
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = `${currentCampusName.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'campus'}-wayfinder.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setError(dirty ? 'Campus file exported with your current unsaved edits. Save campus separately to keep them here.' : 'Campus file exported.');
  };
  const importCampus = async (file: File) => {
    if (dirty && !window.confirm('You have unsaved changes. Discard them and open the imported campus?')) return;
    const before = data, beforeDraft = draft, previousCampus = campusId;
    try {
      if (file.size > 20_000_000) throw new Error('Campus file is too large.');
      const content = JSON.parse(await file.text());
      if (importName.trim()) content.name = importName.trim();
      const payload = JSON.stringify(content); if (payload.length > 10_000_000) throw new Error('Campus file exceeds the 10 MB transfer limit.');
      const response = await fetch('/api/campus-import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Could not import the campus.');
      await refreshCampuses();
      if (activeCampusId.current !== previousCampus || state.current.data !== before || state.current.draft !== beforeDraft) { setError(`Imported ${result.name} as a new campus. Select it from the campus list when ready.`); return; }
      setBuildingId(''); setFloorId(''); setSelection([]); setDraft([]); setDirty(false); setRoute(null); setCampusId(result.id); setShowNearby(false); setImportName(''); setError(`Imported ${result.name} as a new campus.`);
    } catch (error) { setError(error instanceof SyntaxError ? 'This is not a valid JSON campus file.' : error instanceof Error ? error.message : 'Could not import the campus.'); }
  };

  const saveCampus = async () => {
    if (!loaded || saving) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/campus?id=${encodeURIComponent(campusId)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, data: prepareCampusSave(data) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save the campus.');
      setRevision(result.revision);
      void refreshCampuses();
      if (state.current.data === data) { setDirty(false); setError('Campus saved.'); }
      else { setDirty(true); setError('Earlier changes saved. Newer edits still need to be saved.'); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save the campus.'); }
    finally { setSaving(false); }
  };

  const switchCampus = (next: string) => {
    if (next === campusId) return;
    if (dirty && !window.confirm('You have unsaved changes. Discard them and switch campuses?')) return;
    setCampusId(next); setBuildingId(''); setFloorId(''); setSelection([]); setSelectedObjectId(''); setPendingObject(null); setTool('select'); setDraft([]); setVegetation([]); setVegetationStatus(''); setSelectedNearby(null); setDirty(false); setRoute(null); setRouteOptions([]); setStart(''); setEnd(''); setStops([]); setShowNearby(false); setError('');
  };
  const createCampus = async () => {
    const name = campusName.trim();
    if (!name) { setError('Enter a campus name.'); return; }
    if (dirty && !window.confirm('You have unsaved changes. Discard them and create a new campus?')) return;
    try {
      const response = await fetch('/api/campuses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Could not create campus.');
      setCampuses(previous => [...previous, result]); setCampusName(''); setDirty(false); setBuildingId(''); setFloorId(''); setSelection([]); setShowNearby(false); setCampusId(result.id); setError('Campus created. Select nearby buildings to import them.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create campus.'); }
  };
  const createCampusFromSelection = async () => {
    const name = campusName.trim();
    if (!name || selection.length === 0) { setError('Enter a campus name and select at least one saved building.'); return; }
    if (dirty) { setError('Save the current campus before copying its buildings.'); return; }
    try {
      const response = await fetch('/api/campuses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
      const campus = await response.json(); if (!response.ok) throw new Error(campus.error || 'Could not create campus.');
      const copy = copySelectedCampus(data, selection, id);
      const saved = await fetch(`/api/campus?id=${encodeURIComponent(campus.id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: 0, data: copy }) });
      const result = await saved.json(); if (!saved.ok) { await refreshCampuses(); throw new Error(result.error || 'The campus was created but its buildings could not be saved.'); }
      setCampuses(previous => [...previous, campus]); setCampusName(''); setBuildingId(''); setFloorId(''); setSelection([]); setShowNearby(false); setCampusId(campus.id); setError('Campus created with the selected buildings.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create campus.'); }
  };
  const loadVegetation = async () => {
    const m = map.current; if (!m) return;
    const requestedCampus = campusId;
    const center = m.getCenter();
    setVegetationStatus('Loading mapped vegetation…');
    try {
      const response = await fetch(`/api/vegetation-preview?lon=${encodeURIComponent(center.lng)}&lat=${encodeURIComponent(center.lat)}`);
      if (!response.ok) throw new Error('Vegetation provider unavailable.');
      const result = await response.json();
      if (activeCampusId.current !== requestedCampus) return;
      const features: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>[] = result.features;
      setVegetation(features); setData(previous => ({ ...previous, vegetation: features })); setDirty(true); setVegetationStatus(features.length ? `${features.length} mapped vegetation areas nearby · Overture Maps. Save the campus to keep them.` : 'No mapped vegetation areas found here.');
    } catch { if (activeCampusId.current === requestedCampus) setVegetationStatus('Could not load vegetation. Check the connection or try again.'); }
  };

  const handleMapClick = useCallback((coordinates: Position, pointId?: string, selectedBuildingId?: string, nearbyIndex?: number, elementId?: string, roadId?: string, areaId?: string, objectId?: string) => {
    const s = state.current;
    if (!s.loaded && s.tool !== 'select') { setError('Connect the database before editing the campus.'); return; }
    if (s.tool === 'place-object' && s.pendingObject) { const objectId = id(), { preset, model } = s.pendingObject; setData(previous => ({ ...previous, objects:[...(previous.objects || []), { id:objectId, name:preset.name, coordinates, width:preset.width, depth:preset.depth, height:preset.height, rotation:0, model, preset:preset.id }] })); setSelectedObjectId(objectId); setPendingObject(null); setTool('select'); setDirty(true); setError('Object placed. Adjust its dimensions or position, then save.'); return; }
    if (s.tool === 'move-object' && s.selectedObjectId) { setData(previous => ({ ...previous, objects:(previous.objects || []).map(item => item.id === s.selectedObjectId ? { ...item, coordinates } : item) })); setTool('select'); setDirty(true); setError('Object moved. Save the campus.'); return; }
    if (s.tool === 'select') {
      if (objectId && s.admin) { setSelectedObjectId(objectId); setEditorStep('presets'); setSelectedPointId(''); setSelectedAreaId(''); setSelectedRoadId(''); return; }
      if (pointId?.startsWith('mirror:')) { setError('This is the ground-floor view of the outside entrance. Edit the entrance on the outdoor map.'); return; }
      if (pointId && s.admin) { setSelectedPointId(pointId); setSelectedElementId(''); setSelectedRoadId(''); setSelectedAreaId(''); setEditingPathVertices(false); }
      else if (elementId && s.admin) { setSelectedElementId(elementId); setSelectedPointId(''); setSelectedRoadId(''); setSelectedAreaId(''); setEditingPathVertices(false); }
      else if (roadId && s.admin) { setSelectedRoadId(roadId); setSelectedPointId(''); setSelectedElementId(''); setSelectedAreaId(''); setEditingPathVertices(false); }
      else if (areaId && s.admin) { setSelectedAreaId(areaId); setSelectedPointId(''); setSelectedElementId(''); setSelectedRoadId(''); setEditorStep('grounds'); }
      else if (selectedBuildingId) { setBuildingId(selectedBuildingId); setFloorId(''); setSelectedNearby(null); setSelectedPointId(''); setSelectedElementId(''); setSelectedRoadId(''); setSelectedAreaId(''); setEditingPathVertices(false); }
      else if (s.admin && nearbyIndex !== undefined && s.nearby[nearbyIndex]) { setSelectedNearby(s.nearby[nearbyIndex]); setEditorStep('buildings'); }
      return;
    }
    if (s.tool === 'move-point') { if (!s.selectedPointId) return; setData(previous => ({ ...previous, points: previous.points.map(point => point.id === s.selectedPointId ? { ...point, coordinates } : point) })); setDirty(true); setTool('select'); setError('Point moved. Save the campus to keep it.'); return; }
    if (['boundary', 'building', 'area', 'road', 'redraw-road', 'erase-road', 'room', 'wall', 'corridor'].includes(s.tool)) return;
    if (['building', 'redraw-building', 'cut-building', 'building-add-part', 'building-section', 'floor-outline', 'floor-add-part', 'floor-cut', 'redraw-element', 'plan-anchor', 'room', 'corridor', 'wall'].includes(s.tool)) { if (['room', 'corridor', 'wall', 'redraw-element', 'plan-anchor', 'floor-outline', 'floor-add-part', 'floor-cut'].includes(s.tool) && !s.floorId) { setError('Select a floor before drawing its layout.'); return; } setDraft(previous => s.tool === 'plan-anchor' && previous.length >= 4 ? previous : [...previous, coordinates]); return; }
    if (s.tool === 'connect') {
      if (!pointId) { setError('Select a point on the map to connect it.'); return; }
      if (pointId.startsWith('vertical:')) { setError('This stair or lift is inherited. Draw a corridor to it; floor transitions are inferred and not verified accessible.'); return; }
      if (!s.firstPoint) { setFirstPoint(pointId); setError('Now select the second point.'); return; }
      const a = s.data.points.find(p => p.id === s.firstPoint), b = s.data.points.find(p => p.id === pointId);
      if (!a || !b) return;
      const problem = connectionError(a, b);
      if (problem) { setError(problem); setFirstPoint(''); return; }
      if (s.data.edges.some(e => (e.from === a.id && e.to === b.id) || (e.from === b.id && e.to === a.id))) { setError('These points are already connected.'); setFirstPoint(''); return; }
      const verifiedAccessible = s.connectionAccessible && a.kind !== 'stairs' && b.kind !== 'stairs';
      setData(previous => ({ ...previous, edges: [...previous.edges, { id: id(), from: a.id, to: b.id, accessible: verifiedAccessible }] })); setDirty(true);
      setFirstPoint(''); setError(s.connectionAccessible && !verifiedAccessible ? 'Path connected. Stairs cannot be marked accessible.' : 'Path connected.'); return;
    }
    if (s.floorId && !s.buildingId) { setError('Choose a building first.'); return; }
    if (['room-door', 'destination', 'stairs', 'elevator', 'ramp'].includes(s.tool) && !s.floorId) { setError('Choose a floor before placing indoor points.'); return; }
    if (s.tool === 'building-entrance' && !s.buildingId) { setError('Select the building this entrance belongs to first.'); return; }
    const name = s.pointName.trim();
    if (!name) { setError('Enter a name for this point before placing it.'); return; }
    const isGate = s.tool === 'campus-gate';
    const point: Point = { id: id(), name, coordinates, buildingId: isGate ? null : s.buildingId || null, floorId: isGate ? null : s.floorId || null, kind: s.tool as NodeKind, ...(['campus-gate', 'building-entrance'].includes(s.tool) ? { entranceRole: s.entranceRole } : {}), ...(s.tool === 'stairs' ? { stairDesign: { flights: s.stairFlights } } : {}) };
    setData(previous => ({ ...previous, points: [...previous.points, point] })); setDirty(true);
    setSelectedPointId(point.id); setSelectedElementId(''); setTool('select');
    setError(`${name} added. Edit its name below if needed, then save the campus.`);
  }, []);

  useEffect(() => {
    if (!container.current || map.current) return;
    const m = new maplibregl.Map({ container: container.current, style: 'https://tiles.openfreemap.org/styles/liberty', center: [78.739, 10.93], zoom: 15, pitch: 45, attributionControl: { compact: true } });
    map.current = m;
    let orbit: { x: number; y: number; bearing: number; pitch: number } | null = null;
    const canvas = m.getCanvas();
    const orbitStart = (event: MouseEvent) => { if (event.button !== 1) return; event.preventDefault(); orbit = { x: event.clientX, y: event.clientY, bearing: m.getBearing(), pitch: m.getPitch() }; };
    const orbitMove = (event: MouseEvent) => { if (orbit) m.jumpTo({ bearing: orbit.bearing + (event.clientX - orbit.x) * 0.5, pitch: Math.max(0, Math.min(80, orbit.pitch - (event.clientY - orbit.y) * 0.35)) }); };
    const orbitEnd = () => { orbit = null; };
    canvas.addEventListener('mousedown', orbitStart); window.addEventListener('mousemove', orbitMove); window.addEventListener('mouseup', orbitEnd);
    // Some OpenFreeMap styles reference a toll-booth icon absent from their
    // sprite. Supply a visible local symbol when MapLibre requests it.
    m.setMissingStyleImageResolver(imageId => {
      if (!['toll_booth', 'atm', 'office'].includes(imageId) || m.hasImage(imageId)) return;
      const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 32;
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      ctx.fillStyle = '#875f42'; ctx.beginPath(); ctx.arc(16, 16, 15, 0, Math.PI * 2); ctx.fill();
      if (imageId !== 'toll_booth') {
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(imageId === 'atm' ? 'ATM' : 'OFF', 16, 16);
        m.addImage(imageId, ctx.getImageData(0, 0, 32, 32)); return;
      }
      ctx.fillStyle = '#ffffff'; ctx.fillRect(8, 17, 5, 8); ctx.fillRect(20, 17, 4, 8);
      ctx.fillRect(7, 11, 19, 4); ctx.fillRect(11, 8, 10, 3);
      m.addImage(imageId, ctx.getImageData(0, 0, 32, 32), { pixelRatio: 2 });
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    m.on('load', () => {
      for (const source of ['campus-boundary', 'vegetation', 'campus-areas', 'nearby-buildings', 'campus-buildings', 'building-face-selection', 'preset-objects', 'floor-outline', 'floor-elements', 'floor-cutaway', 'floor-stairs', 'floor-3d-lines', 'floor-3d-route', 'floor-3d-alternatives', 'room-interiors', 'campus-roads', 'campus-edges', 'campus-route', 'campus-alternatives', 'campus-points', 'campus-draft', 'corridor-snap', 'simulation-position']) m.addSource(source, { type: 'geojson', data: collection() });
      for (const preset of SKIN_PRESETS) { const canvas = skinCanvas(preset.id), ctx = canvas.getContext('2d'); if (ctx) m.addImage(`skin-${preset.id}`, ctx.getImageData(0,0,64,64)); }
      const arrowCanvas=document.createElement('canvas'); arrowCanvas.width=64; arrowCanvas.height=64; const arrowContext=arrowCanvas.getContext('2d');
      if (arrowContext) { arrowContext.fillStyle='#182638'; arrowContext.strokeStyle='#ffffff'; arrowContext.lineWidth=4; arrowContext.beginPath(); arrowContext.arc(32,32,28,0,Math.PI*2); arrowContext.fill(); arrowContext.stroke(); arrowContext.fillStyle='#ffffff'; arrowContext.beginPath(); arrowContext.moveTo(32,12); arrowContext.lineTo(20,46); arrowContext.lineTo(32,40); arrowContext.lineTo(44,46); arrowContext.closePath(); arrowContext.fill(); m.addImage('simulation-arrow',arrowContext.getImageData(0,0,64,64)); }
      m.addLayer({ id: 'boundary-fill', type: 'fill', source: 'campus-boundary', paint: { 'fill-color': '#7db89d', 'fill-opacity': 0.12 } });
      m.addLayer({ id: 'boundary-outline', type: 'line', source: 'campus-boundary', paint: { 'line-color': '#388d6b', 'line-width': 2, 'line-dasharray': [3, 2] } });
      m.addLayer({ id: 'vegetation-fill', type: 'fill', source: 'vegetation', filter: ['==', ['get', 'kind'], 'green'], paint: { 'fill-color': '#8abf8c', 'fill-opacity': 0.48 } });
      m.addLayer({ id: 'vegetation-trees', type: 'circle', source: 'vegetation', filter: ['==', ['get', 'kind'], 'tree'], paint: { 'circle-color': '#479760', 'circle-radius': 5, 'circle-stroke-color': '#e2f1dc', 'circle-stroke-width': 1 } });
      m.addLayer({ id: 'campus-area-fill', type: 'fill', source: 'campus-areas', paint: { 'fill-color': ['match', ['get', 'kind'], 'parking', '#8394a3', 'garden', '#72bf83', 'playground', '#dcb87b', '#a9b4bd'], 'fill-opacity': 0.65, 'fill-outline-color': '#4f6e7c' } });
      m.addLayer({ id: 'campus-area-labels', type: 'symbol', source: 'campus-areas', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#29485e', 'text-halo-color': '#fff', 'text-halo-width': 1 } });
      m.addLayer({ id: 'nearby-3d', type: 'fill-extrusion', source: 'nearby-buildings', paint: { 'fill-extrusion-color': '#93a9bf', 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.78 } });
      m.addLayer({ id: 'buildings-3d', type: 'fill-extrusion', source: 'campus-buildings', filter: ['==',['get','pattern'],''], paint: { 'fill-extrusion-color': ['case', ['!=', ['get', 'color'], ''], ['to-color', ['get', 'color']], ['match', ['get', 'skin'], 'glass', '#81aeca', 'brick', '#a97466', 'concrete', '#a5acb0', 'sand', '#c2b18d', ['match', ['get', 'reviewStatus'], 'verified', '#718da7', '#a9aec1']]], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.92 } });
      m.addLayer({ id:'buildings-pattern', type:'fill-extrusion', source:'campus-buildings', filter:['!=',['get','pattern'],''], paint:{ 'fill-extrusion-pattern':['concat','skin-',['get','pattern']], 'fill-extrusion-height':['get','height'], 'fill-extrusion-opacity':0.92 } });
      m.addLayer({ id: 'building-hit', type: 'fill', source: 'campus-buildings', paint: { 'fill-color': '#000000', 'fill-opacity': 0.001 } });
      modelLayer.current = new BuildingModels(ids => setLoadedModels(previous => ids.length === previous.length && ids.every(id => previous.includes(id)) ? previous : ids));
      m.addLayer(modelLayer.current);
      faceSkinLayer.current = new FaceSkinLayer(); m.addLayer(faceSkinLayer.current);
      m.addLayer({ id:'building-face-selection-line', type:'line', source:'building-face-selection', paint:{ 'line-color':'#f54d91', 'line-width':5 } });
      m.addLayer({ id: 'floor-outline-fill', type: 'fill', source: 'floor-outline', paint: { 'fill-color': '#e5eef6', 'fill-opacity': 0.8 } });
      m.addLayer({ id: 'floor-outline-line', type: 'line', source: 'floor-outline', paint: { 'line-color': '#6d839a', 'line-width': 2, 'line-dasharray': [3, 2] } });
      m.addLayer({ id: 'floor-room-fill', type: 'fill', source: 'floor-elements', filter: ['==', ['get', 'kind'], 'room'], paint: { 'fill-color': '#78c4ac', 'fill-opacity': 0.55, 'fill-outline-color': '#318972' } });
      m.addLayer({ id: 'floor-room-outline', type: 'line', source: 'floor-elements', filter: ['==', ['get', 'kind'], 'room'], paint: { 'line-color': '#318972', 'line-width': 2 } });
      m.addLayer({ id: 'floor-lines', type: 'line', source: 'floor-elements', filter: ['!=', ['get', 'kind'], 'room'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'kind'], 'wall', '#4a5c6f', '#b9c5d0'], 'line-width': ['match', ['get', 'kind'], 'wall', 3, 7] } });
      m.addLayer({ id:'floor-3d-slab', type:'fill-extrusion', source:'floor-outline', layout:{visibility:'none'}, paint:{'fill-extrusion-color':'#e5eef6','fill-extrusion-base':0,'fill-extrusion-height':0,'fill-extrusion-opacity':.85} });
      m.addLayer({ id:'floor-3d-rooms', type:'fill-extrusion', source:'floor-elements', filter:['==',['get','kind'],'room'], layout:{visibility:'none'}, paint:{'fill-extrusion-color':'#78c4ac','fill-extrusion-base':0,'fill-extrusion-height':0,'fill-extrusion-opacity':.65} });
      m.addLayer({ id:'floor-3d-lines-layer', type:'fill-extrusion', source:'floor-3d-lines', paint:{'fill-extrusion-color':'#aebdc9','fill-extrusion-base':0,'fill-extrusion-height':0} });
      m.addLayer({ id:'floor-3d-alternatives-layer', type:'fill-extrusion', source:'floor-3d-alternatives', paint:{'fill-extrusion-color':'#93a9bd','fill-extrusion-base':0,'fill-extrusion-height':0,'fill-extrusion-opacity':.8} });
      m.addLayer({ id:'floor-3d-route-layer', type:'fill-extrusion', source:'floor-3d-route', paint:{'fill-extrusion-color':'#f1468b','fill-extrusion-base':0,'fill-extrusion-height':0} });
      m.addLayer({ id: 'floor-cutaway-walls', type: 'fill-extrusion', source: 'floor-cutaway', paint: { 'fill-extrusion-color': '#8198ab', 'fill-extrusion-base':['get','base'], 'fill-extrusion-height': ['get','height'], 'fill-extrusion-opacity': 0.65 } });
      m.addLayer({ id: 'floor-stair-steps', type: 'fill-extrusion', source: 'floor-stairs', paint: { 'fill-extrusion-color': '#9caec0', 'fill-extrusion-base':['get','base'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.8 } });
      m.addLayer({ id: 'floor-labels', type: 'symbol', source: 'floor-elements', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#29485e', 'text-halo-color': '#ffffff', 'text-halo-width': 1 } });
      m.addLayer({ id: 'room-interior-walls', type: 'line', source: 'room-interiors', filter: ['==', ['get', 'kind'], 'wall'], paint: { 'line-color': '#526b82', 'line-width': 3 } });
      m.addLayer({ id: 'room-interior-paths', type: 'line', source: 'room-interiors', filter: ['==', ['get', 'kind'], 'path'], paint: { 'line-color': '#a5b6c6', 'line-width': 4 } });
      m.addLayer({ id: 'room-interior-markers', type: 'circle', source: 'room-interiors', filter: ['==', ['get', 'kind'], 'marker'], paint: { 'circle-radius': 4, 'circle-color': '#e74c8b', 'circle-stroke-width': 1, 'circle-stroke-color': '#fff' } });
      m.addLayer({ id: 'room-interior-labels', type: 'symbol', source: 'room-interiors', filter: ['==', ['get', 'kind'], 'marker'], minzoom: 18, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.2] }, paint: { 'text-color': '#243b53', 'text-halo-color': '#fff', 'text-halo-width': 1 } });
      m.addLayer({ id: 'campus-road-lines', type: 'line', source: 'campus-roads', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#60788c', 'line-width': 6 } });
      m.addLayer({ id: 'path-lines', type: 'line', source: 'campus-edges', paint: { 'line-color': '#667789', 'line-width': 4, 'line-opacity': 0.7 } });
      m.addLayer({ id: 'alternative-lines', type: 'line', source: 'campus-alternatives', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#8da9c5', 'line-width': 7, 'line-opacity': 0.9 } });
      m.addLayer({ id: 'route-halo', type: 'line', source: 'campus-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 10, 'line-opacity': 0.85 } });
      m.addLayer({ id: 'route-line', type: 'line', source: 'campus-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f1468b', 'line-width': 6 } });
      m.addLayer({ id: 'draft-line', type: 'line', source: 'campus-draft', paint: { 'line-color': '#3b82f6', 'line-width': 3, 'line-dasharray': [2, 2] } });
      m.addLayer({ id: 'draft-vertices', type: 'circle', source: 'campus-draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 3, 'circle-color': '#2563eb', 'circle-stroke-width': 1, 'circle-stroke-color': '#ffffff' } });
      m.addLayer({ id: 'corridor-snap-marker', type: 'circle', source: 'corridor-snap', paint: { 'circle-radius': 9, 'circle-color': '#12a875', 'circle-opacity': 0.45, 'circle-stroke-color': '#047857', 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'point-circles', type: 'circle', source: 'campus-points', paint: { 'circle-radius': 7, 'circle-color': ['match', ['get', 'kind'], 'building-entrance', '#f59e0b', 'room-door', '#a855f7', 'destination', '#f1468b', '#3885d7'], 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } });
      m.addLayer({ id:'object-markers', type:'circle', source:'preset-objects', paint:{ 'circle-radius':6, 'circle-color':'#459b72', 'circle-stroke-color':'#ffffff', 'circle-stroke-width':2 } });
      m.addLayer({ id: 'point-symbols', type: 'symbol', source: 'campus-points', layout: { 'text-field': ['match', ['get', 'kind'], 'campus-gate', 'G', 'building-entrance', 'E', 'room-door', 'D', 'stairs', 'S', 'elevator', 'L', 'ramp', 'R', ''], 'text-font': ['Noto Sans Regular'], 'text-size': 9, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#ffffff' } });
      m.addLayer({ id: 'point-labels', type: 'symbol', source: 'campus-points', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 1.4], 'text-anchor': 'top' }, paint: { 'text-color': '#243446', 'text-halo-color': '#ffffff', 'text-halo-width': 1 } });
      m.addLayer({ id:'simulation-arrow-layer',type:'symbol',source:'simulation-position',layout:{'icon-image':'simulation-arrow','icon-size':.55,'icon-allow-overlap':true,'icon-ignore-placement':true,'icon-rotation-alignment':'viewport','icon-rotate':['get','rotation'],'symbol-height-offset':['get','elevation']} });
      setReady(true); setStyleEpoch(value => value + 1);
      requestPreview.current(m);
    });
    const routePopup = new maplibregl.Popup({ closeButton:false, closeOnClick:false, offset:12 });
    const alternativeAt = (point: maplibregl.Point) => {
      if (routeInteraction.current.admin || routeInteraction.current.routeOptions.length < 2 || !m.getLayer('alternative-lines')) return undefined;
      const box:[[number,number],[number,number]]=[[point.x-5,point.y-5],[point.x+5,point.y+5]];
      if (m.queryRenderedFeatures(box,{layers:['route-line','floor-3d-route-layer']}).length) return undefined;
      const match=m.queryRenderedFeatures(box,{layers:['alternative-lines','floor-3d-alternatives-layer']})[0];
      const index=Number(match?.properties?.optionIndex);
      return Number.isInteger(index) ? routeInteraction.current.routeOptions[index] : undefined;
    };
    m.on('mousemove', e => { const option=alternativeAt(e.point); if (!option) { routePopup.remove(); return; } const metres=option.slice(1).reduce((sum,p,i)=>sum+distance(option[i].coordinates,p.coordinates),0); routePopup.setLngLat(e.lngLat).setText(`${Math.round(metres)} m · Click to select`).addTo(m); });
    m.on('mouseout', () => routePopup.remove());
    m.on('click', e => {
      const alternative=alternativeAt(e.point); if (alternative) { setSimulating(false); setRoute(alternative); routePopup.remove(); return; }
      const p = m.getLayer('point-circles') ? m.queryRenderedFeatures(e.point, { layers: ['point-circles','point-symbols','point-labels'] })[0] : undefined;
      const b = m.getLayer('buildings-3d') ? m.queryRenderedFeatures(e.point, { layers: ['buildings-3d', 'buildings-pattern', 'building-hit'] })[0] : undefined;
      const n = m.getLayer('nearby-3d') ? m.queryRenderedFeatures(e.point, { layers: ['nearby-3d'] })[0] : undefined;
      const f = m.getLayer('floor-room-fill') ? m.queryRenderedFeatures(e.point, { layers: ['floor-lines', 'floor-room-fill', 'floor-3d-rooms'] })[0] : undefined;
      const r = m.getLayer('campus-road-lines') ? m.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ['campus-road-lines'] })[0] : undefined;
      const a = m.getLayer('campus-area-fill') ? m.queryRenderedFeatures(e.point, { layers: ['campus-area-fill'] })[0] : undefined;
      const o = m.getLayer('object-markers') ? m.queryRenderedFeatures(e.point, { layers: ['object-markers'] })[0] : undefined;
      handleMapClick([e.lngLat.lng, e.lngLat.lat], p?.properties?.id as string | undefined, b?.properties?.id as string | undefined, n ? Number(n.properties?.index) : undefined, f?.properties?.id as string | undefined, r?.properties?.id as string | undefined, a?.properties?.id as string | undefined, o?.properties?.id as string | undefined);
    });
    let drawing = false;
    let lastPixel: { x: number; y: number } | null = null;
    let strokeOrigin: { x: number; y: number } | null = null;
    let strokeStartIndex = 0;
    const snapped = (position: Position) => state.current.tool === 'corridor' ? corridorSnap(state.current.data, state.current.buildingId, state.current.floorId, position) : ['road', 'redraw-road'].includes(state.current.tool) ? roadSnap(state.current.data, position) : null;
    const showSnap = (position: Position | null) => {
      const source = m.getSource('corridor-snap') as GeoJSONSource | undefined;
      source?.setData(collection(position ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: position } }] : []));
    };
    const erased = new Set<string>();
    const eraseAt = (point: { x: number; y: number }) => {
      const layer = state.current.floorId ? ['floor-lines', 'floor-room-fill'] : ['campus-road-lines'];
      const hits = m.getLayer(layer[0]) ? m.queryRenderedFeatures([[point.x - 8, point.y - 8], [point.x + 8, point.y + 8]], { layers: layer }) : [];
      const ids = hits.map(hit => hit.properties?.id).filter((id): id is string => typeof id === 'string' && !erased.has(id));
      if (!ids.length) return;
      ids.forEach(id => erased.add(id));
      if (state.current.floorId) setData(previous => removeFloorElements(previous, ids));
      else setData(previous => ({ ...previous, roads: (previous.roads || []).filter(item => !ids.includes(item.id)) }));
      setSelectedRoadId(''); setSelectedElementId(''); setDirty(true); setError('Map item removed from this draft. Save to keep the change.');
    };
    m.on('mousedown', event => {
      if (!state.current.admin || !state.current.loaded || !['boundary', 'building', 'area', 'road', 'redraw-road', 'erase-road', 'room', 'wall', 'corridor'].includes(state.current.tool) || event.originalEvent.button !== 0) return;
      if (['room', 'wall', 'corridor'].includes(state.current.tool) && !state.current.floorId) { setError('Select a floor before drawing its layout.'); return; }
      event.preventDefault(); drawing = true; lastPixel = event.point; strokeOrigin = event.point; strokeStartIndex = state.current.draft.length;
      if (state.current.tool === 'erase-road') { erased.clear(); eraseAt(event.point); return; }
      const limit = state.current.drawingMode === 'curve' ? 3 : state.current.drawingMode === 'rectangle' ? 2 : Infinity;
      const raw: Position = [event.lngLat.lng, event.lngLat.lat];
      const snap = state.current.drawingMode === 'curve' && state.current.draft.length === 1 ? null : snapped(raw);
      const start = snap?.coordinates || raw;
      setDraft(previous => previous.length >= limit || (previous.length > 0 && previous[previous.length - 1][0] === start[0] && previous[previous.length - 1][1] === start[1]) ? previous : [...previous, start]);
    });
    m.on('mousemove', event => {
      if (['corridor', 'road', 'redraw-road'].includes(state.current.tool)) { const candidate = snapped([event.lngLat.lng, event.lngLat.lat]); showSnap(candidate?.coordinates || null); }
      else showSnap(null);
      if (!drawing || !['boundary', 'building', 'area', 'road', 'redraw-road', 'erase-road', 'room', 'wall', 'corridor'].includes(state.current.tool)) return;
      if (lastPixel && Math.hypot(event.point.x - lastPixel.x, event.point.y - lastPixel.y) < 6) return;
      if (state.current.tool === 'erase-road') { lastPixel = event.point; eraseAt(event.point); return; }
      if (state.current.drawingMode !== 'pencil') return;
      lastPixel = event.point; setDraft(previous => [...previous, [event.lngLat.lng, event.lngLat.lat]]);
    });
    m.on('mouseup', event => {
      const moved = drawing && strokeOrigin && Math.hypot(event.point.x - strokeOrigin.x, event.point.y - strokeOrigin.y) >= 6;
      const raw: Position = [event.lngLat.lng, event.lngLat.lat];
      const end = snapped(raw)?.coordinates || raw;
      if (moved && state.current.tool !== 'erase-road' && ['line', 'rectangle'].includes(state.current.drawingMode)) setDraft(previous => state.current.drawingMode === 'rectangle' && previous.length >= 2 ? previous : [...previous, end]);
      else if (moved && ['corridor', 'road', 'redraw-road'].includes(state.current.tool) && state.current.drawingMode === 'pencil') setDraft(previous => previous.length > strokeStartIndex + 1 ? [...previous.slice(0, -1), end] : [...previous, end]);
      drawing = false; lastPixel = null; strokeOrigin = null;
    });
    const finishStroke = () => { drawing = false; lastPixel = null; strokeOrigin = null; };
    window.addEventListener('mouseup', finishStroke);
    let moveTimer: ReturnType<typeof setTimeout>;
    m.on('moveend', () => { clearTimeout(moveTimer); moveTimer = setTimeout(() => requestPreview.current(m), 650); });
    m.on('error', () => setError(previous => previous || 'The map could not load. Check your internet connection.'));
    return () => { routePopup.remove(); window.removeEventListener('mouseup', finishStroke); canvas.removeEventListener('mousedown', orbitStart); window.removeEventListener('mousemove', orbitMove); window.removeEventListener('mouseup', orbitEnd); clearTimeout(moveTimer); ++previewSequence.current; previewCell.current = ''; m.remove(); modelLayer.current = null; faceSkinLayer.current = null; map.current = null; };
  }, [handleMapClick]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getLayer('floor-3d-slab')) return;
    const put = (source: string, features: GeoJSON.Feature[]) => (m.getSource(source) as GeoJSONSource | undefined)?.setData(collection(features));
    const imported = new Set(data.buildings.map(b => b.source));
    put('nearby-buildings', floorId || !visibleNearby ? [] : nearby.flatMap((b, index) => imported.has(`Overture Maps: ${b.sourceId}`) || (!admin && data.boundary && touchesCampus(shape(b), data.boundary)) ? [] : [{ type: 'Feature' as const, properties: { index, height: b.height }, geometry: shape(b) }]));
    put('campus-boundary', data.boundary && data.boundary.length >= 3 ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...data.boundary, data.boundary[0]]] } }] : []);
    put('building-face-selection', admin && !floorId ? faces.filter(face => selectedFaces.includes(face.id)).map(face => ({ type:'Feature', properties:{}, geometry:{type:'LineString',coordinates:[face.a,face.b]} })) : []);
    put('vegetation', floorId ? [] : vegetation);
    put('campus-areas', floorId ? [] : (data.areas || []).map(area => ({ type: 'Feature', properties: { id: area.id, name: area.name, kind: area.kind }, geometry: { type: 'Polygon', coordinates: [[...area.coordinates, area.coordinates[0]]] } })));
    put('preset-objects', floorId || (!admin && view3d) ? [] : (data.objects || []).map(item => ({ type:'Feature', properties:{ id:item.id, name:item.name }, geometry:{ type:'Point', coordinates:item.coordinates } })));
    put('campus-buildings', data.buildings.filter(b => !floorId || b.id !== buildingId).flatMap(b => b.sections?.length ? b.sections.map(section => ({ type: 'Feature' as const, properties: { id: b.id, name: `${b.name} · ${section.name}`, height: view3d && loadedModels.includes(b.id) ? 0 : section.height, skin: b.skin || '', color: b.color || '', pattern: b.skinPattern || '', reviewStatus: b.reviewStatus || 'draft' }, geometry: section.geometry })) : [{ type: 'Feature' as const, properties: { id: b.id, name: b.name, height: view3d && loadedModels.includes(b.id) ? 0 : b.height, skin: b.skin || '', color: b.color || '', pattern: b.skinPattern || '', reviewStatus: b.reviewStatus || 'draft' }, geometry: shape(b) }]));
    const floorBuilding = data.buildings.find(item => item.id === buildingId);
    const selectedFloor = data.floors.find(f => f.id === floorId);
    const floorElevation = floorHeight(selectedFloor);
    const floor3d = !!floorId && view3d;
    for (const layer of ['floor-outline-fill','floor-outline-line','floor-room-fill','floor-room-outline','floor-lines','room-interior-walls','room-interior-paths','room-interior-markers','route-line','route-halo','alternative-lines','path-lines']) if (m.getLayer(layer)) m.setLayoutProperty(layer,'visibility',floor3d ? 'none' : 'visible');
    for (const layer of ['floor-3d-slab','floor-3d-rooms']) m.setLayoutProperty(layer,'visibility',floor3d ? 'visible' : 'none');
    for (const layer of ['floor-labels','point-symbols','point-labels','room-interior-labels']) if (m.getLayer(layer)) m.setLayoutProperty(layer,'symbol-height-offset',floor3d ? floorElevation + .2 : 0);
    m.setLayoutProperty('point-circles','visibility',floor3d && floorElevation !== 0 ? 'none' : 'visible');
    m.setPaintProperty('point-symbols','text-color',floor3d && floorElevation !== 0 ? '#29485e' : '#ffffff');
    m.setPaintProperty('floor-3d-slab','fill-extrusion-base',floorElevation-.12); m.setPaintProperty('floor-3d-slab','fill-extrusion-height',floorElevation);
    m.setPaintProperty('floor-3d-rooms','fill-extrusion-base',floorElevation); m.setPaintProperty('floor-3d-rooms','fill-extrusion-height',floorElevation+.06);
    m.setPaintProperty('floor-3d-lines-layer','fill-extrusion-base',floorElevation+.05); m.setPaintProperty('floor-3d-lines-layer','fill-extrusion-height',floorElevation+.08);
    m.setPaintProperty('floor-3d-alternatives-layer','fill-extrusion-base',floorElevation+.085); m.setPaintProperty('floor-3d-alternatives-layer','fill-extrusion-height',floorElevation+.11);
    m.setPaintProperty('floor-3d-route-layer','fill-extrusion-base',floorElevation+.09); m.setPaintProperty('floor-3d-route-layer','fill-extrusion-height',floorElevation+.12);
    put('floor-outline', floorId && floorBuilding ? [{ type: 'Feature', properties: {}, geometry: data.floors.find(f => f.id === floorId)?.outline || shape(floorBuilding) }] : []);
    put('floor-cutaway', floorId && floorBuilding && view3d ? floorCutaway(selectedFloor?.outline || shape(floorBuilding), (data.elements || []).filter(item => item.floorId === floorId && item.buildingId === buildingId)).map(f => ({ ...f, properties:{base:floorElevation,height:floorElevation+3} })) : []);
    put('floor-stairs', floorId && view3d ? stairView([...data.points, ...vertical.points].filter(p => p.floorId === floorId && p.buildingId === buildingId)).map(f => ({ ...f, properties:{base:floorElevation,height:floorElevation + Number(f.properties?.height || 0)} })) : []);
    const elevatedPaths = (data.elements || []).filter(item => item.floorId === floorId).flatMap(item => item.kind === 'corridor' ? [item.coordinates] : item.kind === 'room' ? (item.interior || []).filter(inside => inside.kind === 'path').map(inside => inside.coordinates.map(position => roomPosition(item, position))) : []);
    put('floor-3d-lines', floor3d ? lineStrips(elevatedPaths, .25) : []);
    put('floor-elements', (data.elements || []).filter(item => item.floorId === floorId && !!floorId).map(item => ({ type: 'Feature', properties: { id: item.id, name: item.name, kind: item.kind }, geometry: item.kind === 'room' ? { type: 'Polygon', coordinates: [[...item.coordinates, item.coordinates[0]]] } : { type: 'LineString', coordinates: item.coordinates } })));
    put('room-interiors', (data.elements || []).filter(room => room.kind === 'room' && room.floorId === floorId && !!floorId && room.interior?.length).flatMap(room => room.interior!.map(item => { const coordinates = item.coordinates.map(position => roomPosition(room, position)); return { type: 'Feature' as const, properties: { kind: item.kind, name: item.name }, geometry: item.kind === 'marker' ? { type: 'Point' as const, coordinates: coordinates[0] } : { type: 'LineString' as const, coordinates } }; })));
    const visible = (p: Point) => (p.floorId || '') === floorId;
    const byId = new Map(data.points.map(p => [p.id, p]));
    put('campus-points', [...data.points, ...vertical.points, ...mirroredEntrances(data).map(pair => pair.inside)].filter(p => visible(p) && (admin || p.kind !== 'waypoint' || !!route?.some(point => point.id === p.id))).map(p => ({ type: 'Feature', properties: { id: p.id, kind: p.kind, name: p.name }, geometry: { type: 'Point', coordinates: p.coordinates } })));
    put('campus-edges', data.edges.flatMap(e => { const a = byId.get(e.from), b = byId.get(e.to); return a && b && visible(a) && visible(b) ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: [a.coordinates, b.coordinates] } }] : []; }));
    const segments = (route || []).slice(1).flatMap((p, i) => { const previous = route![i]; return visible(previous) && visible(p) ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: [previous.coordinates, p.coordinates] } }] : []; });
    put('campus-route', segments);
    put('floor-3d-route', floor3d ? lineStrips(segments.map(segment => segment.geometry.coordinates as Position[]), .17) : []);
    const alternatives=routeOptions.flatMap((option,optionIndex) => option === route ? [] : option.slice(1).flatMap((p, i) => visible(option[i]) && visible(p) ? [{ type:'Feature' as const, properties:{optionIndex}, geometry:{ type:'LineString' as const, coordinates:[option[i].coordinates,p.coordinates] } }] : []));
    put('campus-alternatives', alternatives);
    put('floor-3d-alternatives', floor3d ? alternatives.flatMap(item => lineStrips([item.geometry.coordinates as Position[]],.2).map(feature => ({ ...feature, properties:item.properties }))) : []);
    put('campus-roads', floorId ? [] : (data.roads || []).map(road => ({ type: 'Feature', properties: { id: road.id, name: road.name }, geometry: { type: 'LineString', coordinates: road.coordinates } })));
    put('campus-draft', [...(draft.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: draft } }] : []), ...draft.map(point => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: point } }))]);
  }, [data, vertical, faces, selectedFaces, floorId, buildingId, route, routeOptions, draft, ready, styleEpoch, nearby, visibleNearby, admin, vegetation, view3d, loadedModels]);

  useEffect(() => { if (ready) modelLayer.current?.update(view3d ? [...data.buildings.filter(b => !floorId || b.id !== buildingId), ...(floorId ? [] : (data.objects || []).map(objectAsBuilding))] : []); }, [ready, data.buildings, data.objects, view3d, floorId, buildingId]);
  useEffect(() => { if (ready) faceSkinLayer.current?.update(view3d ? data.buildings.filter(b => !floorId || b.id !== buildingId) : []); }, [ready,data.buildings,view3d,floorId,buildingId]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (!['corridor', 'road', 'redraw-road'].includes(tool)) (m.getSource('corridor-snap') as GeoJSONSource | undefined)?.setData(collection());
    if (admin && ['boundary', 'building', 'area', 'road', 'redraw-road', 'erase-road', 'room', 'wall', 'corridor'].includes(tool)) { m.dragPan.disable(); m.getCanvas().style.cursor = 'crosshair'; }
    else { m.dragPan.enable(); m.getCanvas().style.cursor = ''; }
    return () => { m.dragPan.enable(); m.getCanvas().style.cursor = ''; };
  }, [tool, admin, ready]);

  const fitCampus = useCallback((duration = 500) => {
    const m = map.current;
    if (!m) return;
    const corners = data.boundary?.length ? data.boundary : data.buildings.flatMap(item => { const g = shape(item); return (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()).flat().map(p => [p[0], p[1]] as Position); });
    if (!corners.length) return;
    const bounds = corners.reduce((result, point) => result.extend(point), new maplibregl.LngLatBounds(corners[0], corners[0]));
    m.fitBounds(bounds, { padding: 80, maxZoom: 18, duration });
  }, [data.boundary, data.buildings]);

  useEffect(() => {
    if (!ready || !loaded || centeredOnCampus.current) return;
    centeredOnCampus.current = true;
    fitCampus(0);
  }, [loaded, ready, fitCampus]);

  useEffect(() => {
    if (!ready) return;
    if (previousFloor.current && !floorId) fitCampus();
    previousFloor.current = floorId;
  }, [floorId, ready, fitCampus]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !floorId) return;
    if (simulatingRef.current) return;
    const selected = data.buildings.find(item => item.id === buildingId);
    if (!selected) return;
    const g = shape(selected);
    const corners = (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()).flat();
    const bounds = corners.reduce((result, point) => result.extend([point[0], point[1]]), new maplibregl.LngLatBounds(corners[0] as Position, corners[0] as Position));
    m.fitBounds(bounds, { padding: 90, maxZoom: 20, pitch: 0, duration: 500 });
    setView3d(false); setTool(current => current === 'connect' ? current : 'select'); setDraft([]); setSelectedElementId(''); setSelectedPointId(''); setPendingPlan('');
  }, [floorId, ready]);

  useEffect(() => {
    const m = map.current;
    if (!simulating || !route?.length || !m) return;
    const length = simulationLegs(route).reduce((sum, leg) => sum + leg.metres, 0);
    const duration = Math.max(5000, Math.min(60000, length / 20 * 1000));
    let frame = 0, started: number | undefined, previousTime: number | undefined, floor: string | null = null, block: string | null = null;
    let heading = simulationPosition(route, 0)?.bearing ?? m.getBearing(), zoom = m.getZoom();
    m.stop();
    setView3d(true);
    const advance = (time: number) => {
      started ??= time;
      const progress = Math.min(1, (time - started) / duration);
      const position = simulationPosition(route, progress);
      if (!position) { setSimulating(false); return; }
      const nextFloor = position.floorId || '', nextBlock = nextFloor ? position.buildingId || '' : '';
      if (floor !== nextFloor || block !== nextBlock) { floor = nextFloor; block = nextBlock; setBuildingId(block); setFloorId(floor); }
      const elapsed = previousTime === undefined ? 16 : Math.min(100, time - previousTime); previousTime = time;
      if (position.bearing !== null) heading = smoothHeading(heading, position.bearing, elapsed);
      zoom += ((nextFloor ? 20.4 : 19) - zoom) * (1 - Math.exp(-elapsed / 550));
      const floorRecord=state.current.data.floors.find(f => f.id === nextFloor);
      const elevation=floorHeight(floorRecord);
      (m.getSource('simulation-position') as GeoJSONSource | undefined)?.setData(collection([{ type:'Feature',properties:{rotation:position.bearing === null ? 0 : position.bearing-heading,elevation:elevation+.3},geometry:{type:'Point',coordinates:position.coordinates} }]));
      m.jumpTo({ center: position.coordinates, zoom, pitch: 55, bearing: heading });
      if (progress < 1) frame = requestAnimationFrame(advance); else setSimulating(false);
    };
    frame = requestAnimationFrame(advance);
    return () => { cancelAnimationFrame(frame); (m.getSource('simulation-position') as GeoJSONSource | undefined)?.setData(collection()); };
  }, [simulating, route]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !admin || !editingBoundary || !data.boundary) return;
    const original = data.boundary, snapshot = data, selectedCampus = campusId;
    let markers: maplibregl.Marker[] = [];
    const refresh = () => {
    markers.forEach(marker => marker.remove());
    let last: { x:number; y:number } | null = null;
    const shown = original.map((position, index) => ({ position, index })).filter(({position}) => { const point = m.project(position); if (last && Math.hypot(point.x-last.x,point.y-last.y) < 18) return false; last = point; return true; });
    markers = shown.map(({ position, index }) => {
      const element = document.createElement('button'); element.type = 'button'; element.className = 'fresh-vertex'; element.title = 'Drag campus boundary point';
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat(position).addTo(m);
      marker.on('dragend', async () => {
        const point = marker.getLngLat(), boundary = original.map((p, i) => i === index ? [point.lng, point.lat] as Position : p);
        const polygon: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[...boundary, boundary[0]]] };
        try {
          await computeGeometry('union', [polygon, polygon]);
          if (activeCampusId.current !== selectedCampus || state.current.data !== snapshot) { marker.setLngLat(position); setError('The campus changed while editing. Please move the point again.'); return; }
          setData(previous => ({ ...previous, boundary })); setDirty(true); setError('Boundary point moved. Save the campus to keep this change.');
        } catch { marker.setLngLat(position); setError('The boundary cannot cross itself. Move the point to a valid position.'); }
      }); return marker;
    });
    };
    refresh(); m.on('moveend', refresh);
    return () => { m.off('moveend', refresh); markers.forEach(marker => marker.remove()); };
  }, [ready, admin, editingBoundary, data, campusId]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !admin || !editingVertices || !building || floorId) return;
    const section = editSectionId ? building.sections?.find(item => item.id === editSectionId) : undefined;
    if (editSectionId && !section) return;
    const original = section ? section.geometry : shape(building);
    const polygons = original.type === 'Polygon' ? [original.coordinates] : original.coordinates;
    const vertices = polygons.flatMap((poly, pi) => poly.flatMap((ring, ri) => ring.slice(0, -1).map((position, vi) => ({ pi, ri, vi, position }))));
    if (vertices.length > 300) { setError('This footprint has more than 300 corners; redraw or use the detailed geometry editor.'); return; }
    const markers = vertices.map(({ pi, ri, vi, position }) => {
      const element = document.createElement('button'); element.type = 'button'; element.className = 'fresh-vertex'; element.title = 'Drag to move footprint corner';
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat([position[0], position[1]]).addTo(m);
      marker.on('dragend', async () => {
        const geometry = structuredClone(original);
        const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
        const ring = polys[pi][ri], point = marker.getLngLat();
        ring[vi] = [point.lng, point.lat]; if (vi === 0) ring[ring.length - 1] = [point.lng, point.lat];
        const footprint = polys[0][0].slice(0, -1).map(p => [p[0], p[1]] as Position);
        try {
          const updatedSections = section ? (building.sections || []).map(part => part.id === section.id ? { ...part, geometry } : part) : undefined;
          const outline = updatedSections ? updatedSections.length === 1 ? updatedSections[0].geometry : await computeGeometry('union', updatedSections.map(part => part.geometry)) : geometry;
          const outlineFootprint = updatedSections ? geometryFootprint(outline) : footprint;
          setData(previous => ({ ...previous, buildings: previous.buildings.map(item => item.id !== building.id ? item : { ...item, ...(updatedSections ? { sections: updatedSections } : {}), geometry: outline, footprint: outlineFootprint, reviewStatus: 'draft' }) }));
          setGeometryText(JSON.stringify(outline, null, 2)); setDirty(true); setError('Shape changed. Check the building and floor alignment, then save.');
        } catch (err) { marker.setLngLat([position[0], position[1]]); setError(err instanceof Error ? err.message : 'Could not resize this section.'); }
      });
      return marker;
    });
    return () => { markers.forEach(marker => marker.remove()); };
  }, [admin, editingVertices, editSectionId, building, floorId, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !admin || !editingTransform || !building || floorId) return;
    const [west, south, east, north] = buildingBounds(shape(building));
    if (!(east > west && north > south)) return;
    const center: Position = [(west + east) / 2, (south + north) / 2];
    const handles: maplibregl.Marker[] = [];
    const renderPreview = (next: Campus) => {
      const features = next.buildings.flatMap(b => b.sections?.length ? b.sections.map(section => ({ type: 'Feature' as const, properties: { id: b.id, name: section.name, height: section.height, skin: b.skin || '', color: b.color || '', pattern: b.skinPattern || '', reviewStatus: b.reviewStatus || 'draft' }, geometry: section.geometry })) : [{ type: 'Feature' as const, properties: { id: b.id, name: b.name, height: b.height, skin: b.skin || '', color: b.color || '', pattern: b.skinPattern || '', reviewStatus: b.reviewStatus || 'draft' }, geometry: shape(b) }]);
      (m.getSource('campus-buildings') as GeoJSONSource | undefined)?.setData(collection(features));
    };
    const addHandle = (at: Position, kind: 'move' | 'resize', opposite?: Position) => {
      const element = document.createElement('button'); element.type = 'button'; element.className = kind === 'move' ? 'fresh-move-handle' : 'fresh-resize-handle'; element.title = kind === 'move' ? 'Drag building to move' : 'Drag corner to resize'; element.textContent = kind === 'move' ? '✥' : '↔';
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat(at).addTo(m);
      const transformFor = (): Affine | null => {
        const location = marker.getLngLat();
        if (kind === 'move') { const dx = location.lng - at[0], dy = location.lat - at[1]; return ([x, y]) => [x + dx, y + dy]; }
        if (!opposite) return null;
        const sx = (location.lng - opposite[0]) / (at[0] - opposite[0]), sy = (location.lat - opposite[1]) / (at[1] - opposite[1]);
        if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx < 0.05 || sy < 0.05 || sx > 10 || sy > 10) return null;
        return ([x, y]) => [opposite[0] + (x - opposite[0]) * sx, opposite[1] + (y - opposite[1]) * sy];
      };
      marker.on('drag', () => { const transform = transformFor(); if (transform) renderPreview(transformBuilding(data, building.id, transform)); });
      marker.on('dragend', () => {
        const transform = transformFor();
        if (!transform) { marker.setLngLat(at); renderPreview(data); setError('Resize within the opposite corner, without flipping the building.'); return; }
        const next = transformBuilding(data, building.id, transform);
        const updated = next.buildings.find(item => item.id === building.id);
        if (updated) setGeometryText(JSON.stringify(shape(updated), null, 2));
        setData(next); setRoute(null); setDirty(true); setError(kind === 'move' ? 'Building and its floor data moved. Save to keep the change.' : 'Building and its floor data resized. Save to keep the change.');
      });
      handles.push(marker);
    };
    addHandle(center, 'move');
    addHandle([west, north], 'resize', [east, south]); addHandle([east, north], 'resize', [west, south]);
    addHandle([east, south], 'resize', [west, north]); addHandle([west, south], 'resize', [east, north]);
    return () => handles.forEach(marker => marker.remove());
  }, [admin, editingTransform, building, data, floorId, ready]);

  useEffect(() => {
    const m = map.current;
    const item = selectedElement || selectedRoad || (editorStep === 'grounds' ? selectedArea : undefined);
    if (!m || !ready || !admin || !editingPathVertices || !item) return;
    if (item.coordinates.length > 300) { setError('This item has more than 300 points. Redraw it to simplify the shape.'); return; }
    const markers = item.coordinates.map((position, index) => {
      const element = document.createElement('button'); element.type = 'button'; element.className = 'fresh-vertex'; element.title = 'Drag to move this point';
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat(position).addTo(m);
      marker.on('dragend', () => {
        const location = marker.getLngLat(), coordinates = item.coordinates.map((p, i) => i === index ? [location.lng, location.lat] as Position : p);
        if (selectedElement) setData(previous => ({ ...previous, elements: (previous.elements || []).map(entry => entry.id === item.id ? { ...entry, coordinates } : entry) }));
        else if (selectedRoad) setData(previous => ({ ...previous, roads: (previous.roads || []).map(entry => entry.id === item.id ? { ...entry, coordinates } : entry) }));
        else setData(previous => ({ ...previous, areas: (previous.areas || []).map(entry => entry.id === item.id ? { ...entry, coordinates } : entry) }));
        setDirty(true); setRoute(null); setError('Shape point moved. Save the campus to keep the change.');
      });
      return marker;
    });
    return () => markers.forEach(marker => marker.remove());
  }, [admin, editingPathVertices, ready, selectedElement, selectedRoad, selectedArea, editorStep]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !m.getLayer('floor-outline-fill')) return;
    if (m.getLayer('floor-plan-image-layer')) m.removeLayer('floor-plan-image-layer');
    if (m.getSource('floor-plan-image')) m.removeSource('floor-plan-image');
    const plan = currentFloor?.plan;
    m.setPaintProperty('floor-outline-fill', 'fill-opacity', plan ? 0.08 : 0.8);
    if (plan) {
      m.addSource('floor-plan-image', { type: 'image', url: plan.image, coordinates: plan.corners });
      m.addLayer({ id: 'floor-plan-image-layer', type: 'raster', source: 'floor-plan-image', layout:{visibility:view3d ? 'none' : 'visible'}, paint: { 'raster-opacity': 0.75 } }, 'floor-outline-fill');
    }
  }, [ready, styleEpoch, view3d, currentFloor?.id, currentFloor?.plan]);

  const routeDistance = useMemo(() => (route || []).slice(1).reduce((sum, p, i) => sum + distance(route![i].coordinates, p.coordinates), 0), [route]);
  const changeTool = (next: Tool) => { setTool(next); if (next === 'connect') setConnectionAccessible(false); if (next !== 'area') setRedrawAreaId(''); setDrawingMode('pencil'); setFirstPoint(''); setDraft([]); setError(''); if (next !== 'select') { setEditingTransform(false); setEditingVertices(false); setEditingPathVertices(false); if (next !== 'move-point') setSelectedPointId(''); } if (next === 'boundary' || next === 'building' || next === 'area' || next === 'road' || (!!floorId && next !== 'select')) { setView3d(false); map.current?.easeTo({ pitch: 0, bearing: 0, duration: 250 }); } if (['waypoint', 'campus-gate', 'building-entrance', 'room-door', 'destination', 'stairs', 'elevator', 'ramp'].includes(next)) setPointName(next === 'waypoint' ? 'Path point' : next === 'campus-gate' ? 'Campus gate' : next === 'building-entrance' ? 'Building entrance' : next === 'room-door' ? 'Room door' : next === 'elevator' ? 'Lift' : next[0].toUpperCase() + next.slice(1)); };
  const chooseDrawing = (mode: DrawingMode) => {
    const next = drawingTool(editorStep, tool, !!floorId, mode);
    if (next !== tool) changeTool(next);
    setDrawingMode(mode);
  };
  const importRoads = async () => {
    if (!data.boundary?.length) { setError('Draw and finish the campus boundary before importing roads.'); return; }
    const requestedCampus = campusId;
    setLookingRoads(true);
    try {
      const response = await fetch('/api/roads/lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ boundary: data.boundary }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load mapped roads.');
      if (activeCampusId.current !== requestedCampus) return;
      const existing = new Set((state.current.data.roads || []).map(road => road.sourceId).filter(Boolean));
      const added = (result.roads as { sourceId: string; name: string; coordinates: Position[] }[]).filter(road => { if (!road.sourceId || existing.has(road.sourceId)) return false; existing.add(road.sourceId); return true; }).map(road => ({ ...road, id: id() }));
      if (added.length) { setData(previous => ({ ...previous, roads: [...(previous.roads || []), ...added] })); setDirty(true); }
      setError(added.length ? `${added.length} mapped road segments added. Review their crossings and save the campus.` : 'No new mapped roads were found in this boundary. You can draw roads manually.');
    } catch (err) { if (activeCampusId.current === requestedCampus) setError(err instanceof Error ? err.message : 'Could not load mapped roads.'); }
    finally { setLookingRoads(false); }
  };
  const finishRoad = () => {
    const coordinates = drawingPoints(drawingMode, draft);
    if (coordinates.length < 2 || !coordinates.some(p => p[0] !== coordinates[0][0] || p[1] !== coordinates[0][1])) { setError('Draw enough different points for this road.'); return; }
    const nearest = roadSnap(data, coordinates[0]);
    const name = roadName.trim() || (nearest?.kind === 'road' ? nearest.name : 'Campus road');
    setData(previous => ({ ...previous, roads: tool === 'redraw-road' && selectedRoad ? (previous.roads || []).map(road => road.id === selectedRoad.id ? { ...road, name, coordinates } : road) : [...(previous.roads || []), { id: id(), name, coordinates }] }));
    setDirty(true); setDraft([]); setTool('select'); setError('Road added. Save the campus to keep it. Points within 2 m can connect to this road.');
  };
  const finishArea = () => {
    const coordinates = drawingPoints(drawingMode, draft);
    const name = areaName.trim();
    if (!name || coordinates.length < 3) { setError('Enter an area name and draw at least three corners.'); return; }
    const area: CampusArea = { id: redrawAreaId || id(), name, kind: areaKind, coordinates, buildingId: redrawAreaId ? selectedArea?.buildingId || null : null };
    setData(previous => ({ ...previous, areas: redrawAreaId ? (previous.areas || []).map(item => item.id === redrawAreaId ? area : item) : [...(previous.areas || []), area] }));
    setSelectedAreaId(area.id); setRedrawAreaId(''); setDraft([]); setTool('select'); setDirty(true); setError('Campus area updated. Save the campus to keep it.');
  };
  const choosePlan = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_000_000) { setError('Choose a PNG, JPEG, or WebP image no larger than 1 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === 'string') { setPendingPlan(reader.result); changeTool('plan-anchor'); setError('Click the image corners on the map in order: top left, top right, bottom right, bottom left.'); } };
    reader.onerror = () => setError('Could not read the floor-plan image.');
    reader.readAsDataURL(file);
  };
  const applyPlan = () => {
    if (!currentFloor || !pendingPlan || draft.length !== 4) { setError('Choose an image and mark all four corners in order.'); return; }
    const cross = (a: Position, b: Position, c: Position) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const turns = draft.map((p, i) => cross(p, draft[(i + 1) % 4], draft[(i + 2) % 4]));
    if (turns.some(value => Math.abs(value) < 1e-16) || !(turns.every(value => value > 0) || turns.every(value => value < 0))) { setError('Choose four distinct corners around the image without crossing the sides.'); return; }
    const plan = { image: pendingPlan, corners: draft as [Position, Position, Position, Position] };
    setData(previous => ({ ...previous, floors: previous.floors.map(f => f.id === currentFloor.id ? { ...f, plan } : f) }));
    setDirty(true); setPendingPlan(''); setDraft([]); setTool('select'); setError('Floor-plan reference aligned. Save the campus to keep it.');
  };
  const finishFloorElement = () => {
    if (!currentFloor || !buildingId) { setError('Choose a building and floor first.'); return; }
    const kind = tool === 'redraw-element' ? selectedElement?.kind : tool;
    if (kind !== 'room' && kind !== 'corridor' && kind !== 'wall') return;
    const coordinates = tool === 'redraw-element' ? draft : drawingPoints(drawingMode, draft);
    const minimum = kind === 'room' ? 3 : 2;
    if (coordinates.length < minimum) { setError(`Draw enough points for this ${kind} and the selected drawing tool.`); return; }
    if (tool === 'redraw-element' && selectedElement) {
      setData(previous => ({ ...previous, elements: (previous.elements || []).map(item => item.id === selectedElement.id ? { ...item, coordinates } : item) }));
    } else {
      const nearby = kind === 'corridor' ? corridorSnap(data, buildingId, floorId, coordinates[0]) : null;
      const name = elementName.trim() || (kind === 'corridor' ? nearby?.kind === 'corridor' ? nearby.name : 'Corridor' : '');
      if (!name) { setError(`Enter a name for this ${kind}.`); return; }
      const nextId = id();
      setData(previous => ({ ...previous, elements: [...(previous.elements || []), { id: nextId, name, kind, floorId, buildingId, coordinates }] }));
      setSelectedElementId(nextId);
    }
    setDirty(true); setDraft([]); setElementName(''); setTool('select'); setError(kind === 'corridor' ? 'Corridor added. Draw another branch from it or save the campus.' : 'Floor layout updated. Save the campus to keep it.');
  };
  const createBuilding = () => {
    const footprint = drawingPoints(drawingMode, draft);
    if (footprint.length < 3) { setError('Draw at least three building corners, or use the rectangle tool.'); return; }
    const name = buildingName.trim();
    if (!name) { setError('Enter a building name.'); return; }
    const newId = id();
    setData(previous => ({ ...previous, buildings: [...previous.buildings, { id: newId, name, footprint, height: 12, source: 'manual', sourceDate: new Date().toISOString(), heightEstimated: true, reviewStatus: 'draft' }] })); setDirty(true);
    setBuildingId(newId); setDraft([]); setBuildingName(''); setTool('select'); setError('Building added. Add a floor and entrance points next.');
  };
  const finishBoundary = () => {
    const boundary = drawingPoints(drawingMode, draft);
    if (boundary.length < 3) { setError('Draw at least three boundary corners, or use the rectangle tool.'); return; }
    setData(previous => ({ ...previous, boundary })); setDirty(true);
    setDraft([]); setTool('select'); setError('Campus boundary updated. Save the campus to keep it.');
  };
  const clearBoundary = () => {
    setData(previous => ({ ...previous, boundary: null })); setDraft([]); setTool('select'); setDirty(true);
    setError('Boundary removed in this draft. Draw a replacement or save the campus to keep it removed.');
  };
  const removeSelectedBuilding = () => {
    if (!building) return;
    const name = building.name;
    setData(previous => removeBuilding(previous, building.id));
    setSelection(previous => previous.filter(item => item !== building.id));
    setBuildingId(''); setFloorId(''); setSelectedPointId(''); setSelectedElementId(''); setEditingTransform(false); setEditingVertices(false); setTool('select'); setDraft([]); setDirty(true);
    setError(`${name} and its floors, points and connected paths were removed from this draft. Save to keep the change; reload to undo before saving.`);
  };
  const deleteSelectedMapItem = () => {
    if (selectedPoint) { setData(previous => removePointOrHideVertical(previous, selectedPoint.id)); setSelectedPointId(''); }
    else if (selectedElement) { setData(previous => removeFloorElements(previous, [selectedElement.id])); setSelectedElementId(''); }
    else if (selectedRoad) { setData(previous => ({ ...previous, roads: (previous.roads || []).filter(road => road.id !== selectedRoad.id) })); setSelectedRoadId(''); }
    else if (selectedArea && editorStep === 'grounds') { setData(previous => ({ ...previous, areas: (previous.areas || []).filter(area => area.id !== selectedArea.id) })); setSelectedAreaId(''); }
    else return;
    setDirty(true); setRoute(null); setError('Selected item removed from this draft. Save to keep the change.');
  };
  const finishBuildingRedraw = () => {
    if (!buildingId || draft.length < 3) { setError('Select a building and click at least three corners.'); return; }
    if (building?.sections?.length) { setError('Resize the individual sections or remove them before redrawing the complete footprint.'); return; }
    setData(previous => ({ ...previous, buildings: previous.buildings.map(b => b.id === buildingId ? { ...b, footprint: draft, geometry: undefined, reviewStatus: 'draft' } : b) }));
    setGeometryText(JSON.stringify({ type: 'Polygon', coordinates: [[...draft, draft[0]]] }, null, 2));
    setDirty(true); setDraft([]); setTool('select'); setError('Building shape updated and marked as draft. Save the campus to keep it.');
  };
  const updateBuilding = (update: Partial<Campus['buildings'][number]>) => {
    if ('geometry' in update || 'footprint' in update || 'sections' in update) setSelectedFaces([]);
    setData(previous => ({ ...previous, buildings: previous.buildings.map(b => b.id === buildingId ? { ...b, ...update, ...(('geometry' in update || 'footprint' in update || 'sections' in update) && b.faceSkins?.length ? {faceSkins:[]} : {}) } : b) }));
    setDirty(true);
  };
  const preparePreset = async (preset: typeof OBJECT_PRESETS[number], download = false) => {
    const targetCampus = campusId;
    try { const blob = await presetGlb(preset.id); if (download) { downloadBlob(blob, `${preset.id}.glb`); return; } const model = await blobData(blob); if (activeCampusId.current !== targetCampus) return; setPendingObject({ preset, model }); setFloorId(''); setTool('place-object'); setError(`Click the outdoor map to place ${preset.name}.`); }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not prepare the preset.'); }
  };
  const searchModels = async () => {
    const sequence = ++onlineSearchSequence.current;
    setSearchingOnlineObjects(true); setOnlineObjectStatus('Searching Poly Haven…');
    try { const results = await searchOnlineModels(objectQuery); if (sequence === onlineSearchSequence.current) { setOnlineObjects(results); setOnlineObjectStatus(results.length ? `${results.length} results from Poly Haven` : 'No matching online models.'); } }
    catch { if (sequence === onlineSearchSequence.current) { setOnlineObjects([]); setOnlineObjectStatus('Online models are unavailable. Check your connection and try again.'); } }
    finally { if (sequence === onlineSearchSequence.current) setSearchingOnlineObjects(false); }
  };
  const prepareOnlineModel = async (asset: OnlineAsset, download = false) => {
    const targetCampus = campusId;
    setPreparingOnline(true); setOnlineObjectStatus(`Downloading and preparing ${asset.name}…`);
    try {
      const blob = await downloadOnlineModel(asset.id);
      if (download) downloadBlob(blob, `${asset.id}.glb`);
      else { const model = await blobData(blob); if (activeCampusId.current !== targetCampus) return; setPendingObject({ preset:{ id:`polyhaven:${asset.id}`, name:asset.name, width:2, depth:2, height:2 }, model }); setFloorId(''); setTool('place-object'); setError(`Click the outdoor map to place ${asset.name}; adjust its dimensions after placing.`); }
      setOnlineObjectStatus('Model ready. Source: Poly Haven (CC0).');
    } catch (error) { setOnlineObjectStatus(error instanceof Error ? error.message : 'Could not prepare this online model.'); }
    finally { setPreparingOnline(false); }
  };
  const downloadSkin = (preset: typeof SKIN_PRESETS[number]) => { skinCanvas(preset.id).toBlob(blob => { if (blob) downloadBlob(blob, `${preset.id}-skin.png`); else setError('Could not prepare the material image.'); }, 'image/png'); };
  const searchSkins = async () => {
    const sequence = ++onlineSkinSequence.current; setSearchingOnlineSkins(true); setOnlineSkinStatus('Searching Poly Haven…');
    try { const results = await searchOnlineSkins(skinQuery); if (sequence === onlineSkinSequence.current) { setOnlineSkins(results); setOnlineSkinStatus(results.length ? `${results.length} results from Poly Haven` : 'No matching online skins.'); } }
    catch { if (sequence === onlineSkinSequence.current) { setOnlineSkins([]); setOnlineSkinStatus('Online skins are unavailable. Check your connection and try again.'); } }
    finally { if (sequence === onlineSkinSequence.current) setSearchingOnlineSkins(false); }
  };
  const downloadSkinImage = async (asset: OnlineAsset) => {
    setOnlineSkinStatus(`Downloading ${asset.name}…`);
    try { downloadBlob(await downloadOnlineSkin(asset.id), `${asset.id}.jpg`); setOnlineSkinStatus('Skin image downloaded. Applying online skins to building faces is not yet available.'); }
    catch (error) { setOnlineSkinStatus(error instanceof Error ? error.message : 'Could not download this skin.'); }
  };
  const applySkinToFaces = async (asset: OnlineAsset) => {
    if (!building || !selectedFaces.length || building.model) return;
    if ((building.faceSkins || []).filter(s => !selectedFaces.includes(s.face)).length + selectedFaces.length > 200) { setOnlineSkinStatus('A building can have at most 200 textured walls.'); return; }
    const targetCampus=campusId, targetId=building.id, targetGeometry=JSON.stringify(buildingFaces(building)), targetFaces=[...selectedFaces];
    setApplyingSkin(true); setOnlineSkinStatus(`Preparing ${asset.name}…`);
    try {
      const blob=await downloadOnlineSkin(asset.id), bitmap=await createImageBitmap(blob);
      const canvas=document.createElement('canvas'); canvas.width=256; canvas.height=256;
      const context=canvas.getContext('2d'); if (!context) { bitmap.close(); throw new Error('Could not prepare the texture.'); }
      context.drawImage(bitmap,0,0,256,256); bitmap.close();
      const image=canvas.toDataURL('image/jpeg',.75);
      if (image.length > 200000) throw new Error('The texture is too large to save.');
      const latest=state.current.data.buildings.find(b=>b.id===targetId);
      if (activeCampusId.current!==targetCampus || state.current.buildingId!==targetId || !latest || JSON.stringify(buildingFaces(latest))!==targetGeometry) throw new Error('The building changed while the texture downloaded. Select its faces again.');
      setData(previous=>({ ...previous, buildings:previous.buildings.map(b=>b.id===targetId ? { ...b, faceSkins:[...(b.faceSkins || []).filter(s=>!targetFaces.includes(s.face)), ...targetFaces.map(face=>({face,image,source:`Poly Haven: ${asset.id}`}))] } : b) }));
      setView3d(true); setDirty(true); setOnlineSkinStatus(`Applied ${asset.name} to ${targetFaces.length} wall faces. Save the campus.`);
    } catch(error) { setOnlineSkinStatus(error instanceof Error ? error.message : 'Could not apply this texture.'); }
    finally { setApplyingSkin(false); }
  };
  const updateObject = (update: Partial<NonNullable<Campus['objects']>[number]>) => { setData(previous => ({ ...previous, objects:(previous.objects || []).map(item => item.id === selectedObjectId ? { ...item, ...update } : item) })); setDirty(true); };
  const uploadBuildingModel = async (file: File) => {
    const targetId = buildingId, targetCampus = campusId;
    try {
      if (file.size > 2_000_000) throw new Error('Choose a GLB file no larger than 2 MB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      await parseModel(bytes);
      let binary = ''; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      if (activeCampusId.current !== targetCampus || state.current.buildingId !== targetId) return;
      setData(previous => ({ ...previous, buildings: previous.buildings.map(b => b.id === targetId ? { ...b, model: { data: `data:model/gltf-binary;base64,${btoa(binary)}`, rotation: 0 }, reviewStatus: 'draft' } : b) }));
      setDirty(true); setError('Model added. Check its alignment in 3D, then save the campus.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not read this GLB model.'); }
  };
  const computeGeometry = async (operation: 'union' | 'difference', geometries: (GeoJSON.Polygon | GeoJSON.MultiPolygon)[]) => {
    const response = await fetch('/api/geometry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation, geometries }) });
    const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Could not update the footprint.');
    return result.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
  };
  const geometryFootprint = (geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon): Position[] => (geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.coordinates[0][0]).slice(0, -1).map(p => [p[0], p[1]]);
  const cutBuilding = async () => {
    if (!building || draft.length < 3) { setError('Select a building and draw at least three corners for the cut.'); return; }
    try {
      const cut: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[...draft, draft[0]]] };
      const geometry = await computeGeometry('difference', [shape(building), cut]);
      let sections = building.sections;
      if (sections?.length) {
        const updated = [];
        for (const section of sections) updated.push({ ...section, geometry: await computeGeometry('difference', [section.geometry, cut]) });
        sections = updated;
      }
      updateBuilding({ geometry, footprint: geometryFootprint(geometry), ...(sections ? { sections } : {}), reviewStatus: 'draft' }); setGeometryText(JSON.stringify(geometry, null, 2)); setDraft([]); setTool('select'); setError('Cut applied. Save the campus to keep it.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not cut building.'); }
  };
  const addBuildingPart = async () => {
    if (!building || draft.length < 3) { setError('Select a building and click at least three corners of the area to add.'); return; }
    const before = data, targetId = building.id, targetCampus = campusId;
    try {
      const drawn: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[...draft, draft[0]]] };
      const original = shape(building);
      const geometry = await computeGeometry('union', [original, drawn]);
      // Trim overlapping edges from the new section so different 3D heights do not overlap.
      const added = building.sections?.length ? await computeGeometry('difference', [drawn, original]) : undefined;
      if (activeCampusId.current !== targetCampus || state.current.data !== before || state.current.buildingId !== targetId) { setError('The map changed while adding the area. Please try again.'); return; }
      const sections = added ? [...building.sections!, { id: id(), name: 'Added area', geometry: added, height: building.height, floorCount: building.floorCount ?? null }] : building.sections;
      updateBuilding({ geometry, footprint: geometryFootprint(geometry), ...(sections ? { sections } : {}), reviewStatus: 'draft' });
      setGeometryText(JSON.stringify(geometry, null, 2)); setDraft([]); setTool('select');
      setError(`Area added${geometry.type === 'MultiPolygon' ? ', but parts are still separate. Draw another area overlapping both parts to connect them' : ''}. Review it and save the campus. Floor outlines and routes are unchanged.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add the building area.'); }
  };
  const finishFloorOutline = async () => {
    if (!currentFloor || !building || draft.length < 3) { setError('Select a floor and draw at least three corners.'); return; }
    if (tool === 'floor-add-part' && !currentFloor.outline) { setError('Draw this floor’s first outline before adding another part.'); return; }
    try {
      const drawn: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[...draft, draft[0]]] };
      const outline = tool === 'floor-outline' ? drawn : await computeGeometry(tool === 'floor-cut' ? 'difference' : 'union', [currentFloor.outline || shape(building), drawn]);
      setData(previous => ({ ...previous, floors: previous.floors.map(f => f.id === currentFloor.id ? { ...f, outline } : f) }));
      setDirty(true); setDraft([]); setTool('select'); setError('Floor outline updated. Save the campus to keep it.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not change the floor outline.'); }
  };
  const addBuildingSection = () => {
    if (!building || draft.length < 3) { setError('Select a building and draw at least three corners for the section.'); return; }
    const height = Number(sectionHeight), floorCount = sectionFloors.trim() ? Number(sectionFloors) : null;
    if (!sectionName.trim() || !Number.isFinite(height) || height <= 0 || height > 500 || (floorCount !== null && (!Number.isInteger(floorCount) || floorCount < 1 || floorCount > 200))) { setError('Enter a section name, a valid height and an optional floor count.'); return; }
    const geometry: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[...draft, draft[0]]] };
    updateBuilding({ sections: [...(building.sections || []), { id: id(), name: sectionName.trim(), height, floorCount, geometry }], reviewStatus: 'draft' });
    setSectionName(''); setDraft([]); setTool('select'); setError('Section added. Draw each section of the building, then save.');
  };
  const mergeBuildings = async () => {
    const selected = data.buildings.filter(item => selection.includes(item.id));
    if (selected.length < 2) { setError('Select at least two imported buildings to merge.'); return; }
    try {
      const geometry = await computeGeometry('union', selected.map(shape));
      const target = selected[0], joined = new Set(selected.map(item => item.id));
      const sections = selected.flatMap(item => item.sections?.length ? item.sections : [{ id: id(), name: item.name, geometry: shape(item), height: item.height, floorCount: item.floorCount ?? null }]);
      setData(previous => ({ ...previous,
        buildings: previous.buildings.filter(item => !joined.has(item.id) || item.id === target.id).map(item => item.id === target.id ? { ...item, geometry, footprint: geometryFootprint(geometry), sections, reviewStatus: 'draft', source: 'Merged building' } : item),
        floors: previous.floors.map(item => joined.has(item.buildingId) ? { ...item, buildingId: target.id } : item),
        points: previous.points.map(item => item.buildingId && joined.has(item.buildingId) ? { ...item, buildingId: target.id } : item),
        elements: (previous.elements || []).map(item => joined.has(item.buildingId) ? { ...item, buildingId: target.id } : item),
      }));
      setBuildingId(target.id); setFloorId(''); setSelection([]); setDirty(true); setGeometryText(JSON.stringify(geometry, null, 2)); setError('Buildings merged into one building with separate height sections. Save to keep the changes.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not merge buildings.'); }
  };
  const applyGeometry = () => {
    if (building?.sections?.length) { setError('Resize the individual sections or remove them before replacing the complete footprint.'); return; }
    try {
      const geometry = JSON.parse(geometryText) as GeoJSON.Polygon | GeoJSON.MultiPolygon;
      if (!['Polygon', 'MultiPolygon'].includes(geometry.type) || !Array.isArray(geometry.coordinates)) throw new Error();
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      const validRing = (ring: number[][]) => Array.isArray(ring) && ring.length >= 4 && ring.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
      if (!polygons.length || !polygons.every(poly => Array.isArray(poly) && poly.length && poly.every(validRing))) throw new Error();
      updateBuilding({ geometry, footprint: polygons[0][0].slice(0, -1).map(p => [p[0], p[1]]), reviewStatus: 'draft' });
      setError('Footprint updated. Save the campus to check and retain it.');
    } catch { setError('Enter a valid GeoJSON Polygon or MultiPolygon with closed rings.'); }
  };
  const lookupFootprints = async () => {
    if (!data.boundary || data.boundary.length < 3) { setError('Draw and save a campus boundary before searching for footprints.'); return; }
    const xs = data.boundary.map(point => point[0]), ys = data.boundary.map(point => point[1]);
    const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    setLookingUp(true); setCandidates([]);
    try {
      const response = await fetch('/api/footprints', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bounds }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Footprint lookup failed.');
      setCandidates(result.candidates);
      setError(result.candidates.length ? `${result.candidates.length} candidates found in the boundary's surrounding rectangle. Review each footprint before saving.${result.skipped ? ` ${result.skipped} complex shapes could not be imported.` : ''}` : 'No supported building footprints were found. Draw buildings manually.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Footprint lookup failed.'); }
    finally { setLookingUp(false); }
  };
  const importFootprint = (candidate: FootprintCandidate, index?: number) => {
    if (candidate.sourceId && data.buildings.some(b => b.source === `Overture Maps: ${candidate.sourceId}`)) { setError('This footprint has already been imported.'); return; }
    const newId = id();
    setData(previous => ({ ...previous, buildings: [...previous.buildings, { id: newId, name: candidate.name, height: candidate.height, footprint: candidate.footprint, geometry: candidate.geometry, source: `Overture Maps${candidate.sourceId ? `: ${candidate.sourceId}` : ''}`, sourceDate: new Date().toISOString(), heightEstimated: candidate.heightEstimated, reviewStatus: 'draft' }] }));
    if (index !== undefined) setCandidates(previous => previous.filter((_, i) => i !== index));
    setSelectedNearby(null);
    setBuildingId(newId); setFloorId(''); setDirty(true);
    const first = candidate.footprint[0]; if (first) map.current?.flyTo({ center: first, zoom: Math.max(map.current.getZoom(), 17) });
    setError(`Imported as a draft${candidate.heightEstimated ? '; the height is estimated' : ''}. Verify its position and details, then save.`);
  };
  const locateCoordinates = () => {
    const lat = Number(latitude), lon = Number(longitude);
    if (!latitude.trim() || !longitude.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { setError('Enter a valid latitude and longitude.'); return; }
    map.current?.flyTo({ center: [lon, lat], zoom: 17 }); setError('');
  };
  const searchPlaces = async () => {
    const query = placeQuery.trim();
    if (query.length < 2) { setError('Enter at least two characters to search for a town or city.'); return; }
    setSearchingPlaces(true); setPlaces([]);
    try {
      const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=8&language=en&format=json`);
      if (!response.ok) throw new Error('Location search is unavailable. Use coordinates or move the map instead.');
      const result = await response.json();
      const matches: PlaceResult[] = (result.results || []).filter((place: PlaceResult) => Number.isFinite(place.latitude) && Number.isFinite(place.longitude));
      setPlaces(matches); setError(matches.length ? '' : 'No town or city found. Try another name or use coordinates.');
    } catch { setError('Location search is unavailable. Use coordinates or move the map instead.'); }
    finally { setSearchingPlaces(false); }
  };
  const addFloor = () => {
    if (!buildingId) return;
    const name = floorName.trim();
    if (!name) { setError('Enter a floor name.'); return; }
    if (!floorLevel.trim() || !Number.isInteger(Number(floorLevel))) { setError('Enter a whole-number floor level.'); return; }
    if (floors.some(item => item.level === Number(floorLevel))) { setError('This building already has a floor at that level.'); return; }
    const newId = id();
    setData(previous => ({ ...previous, floors: [...previous.floors, { id: newId, buildingId, name, level: Number(floorLevel) }] })); setDirty(true);
    setFloorId(newId);
  };
  const calculate = () => {
    if (!start || !end || stops.some(stop => !stop) || [start,...stops,end].some((p, i, list) => i > 0 && p === list[i-1])) { setError('Choose a start, destination and different points for each stop.'); setRoute(null); setRouteOptions([]); return; }
    try {
      const locations = [start,...stops,end];
      if (travelMode === 'car' && locations.some(value => value.startsWith('room-marker:') || !!data.points.find(point => point.id === value && point.floorId) || vertical.points.some(point => point.id === value))) { setRoute(null); setRouteOptions([]); setError('Car routes use outdoor points only. Choose a gate, building entrance or parking access point; use walking for an indoor room.'); return; }
      const options = findRouteOptions(data, locations, accessible, travelMode);
      setRouteOptions(options); setRoute(options[0] || null);
      const failed = options.length || locations.some(value => value.startsWith('area:')) ? -1 : locations.slice(1).findIndex((point, i) => !findRoute(data, locations[i], point, accessible, travelMode));
      setError(options.length ? '' : travelMode === 'car' ? 'No connected car route found. An admin must mark vehicle-permitted roads and place the endpoints on that network.' : failed >= 0 ? routeFailureMessage(data, locations[failed], locations[failed + 1], accessible) : 'No connected route found through these locations. Check their road and floor connections.');
    } catch (err) { setRoute(null); setError(err instanceof Error ? err.message : 'Could not calculate the route.'); }
  };

  return <div className="fresh-app">
    <aside className="fresh-sidebar">
      <div className="fresh-brand"><div className="fresh-logo"><Navigation size={20} /></div><div><strong>WAYFINDER</strong><span>CAMPUS NAVIGATION</span></div></div>
      <div className="fresh-panel-heading"><span>EXPLORE YOUR CAMPUS</span><button title={admin ? 'Close editor' : 'Open editor'} onClick={() => { setSimulating(false); setAdmin(!admin); changeTool('select'); }}><Settings2 size={18} /></button></div>
      <label className="fresh-label">CAMPUS<select value={campusId} onChange={e => switchCampus(e.target.value)}>{!campuses.some(c => c.id === 'default') && <option value="default">Default workspace</option>}{campuses.map(campus => <option key={campus.id} value={campus.id}>{campus.name}</option>)}</select></label>
      {!admin ? <>
        <h1>Where to?</h1><p className="fresh-muted">Find your way from the campus to the room.</p>
        <label className="fresh-label">STARTING POINT<select value={start} onChange={e => { setStart(e.target.value); setRoute(null); setRouteOptions([]); }}><option value="">Choose a starting point</option>{routeChoices(data).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        {stops.map((stop,index) => <div className="fresh-stop" key={index}><label className="fresh-label">STOP {index + 1}<select value={stop} onChange={e => { const value = e.target.value; setStops(previous => previous.map((item,i) => i === index ? value : item)); setRoute(null); setRouteOptions([]); }}><option value="">Choose a stop</option>{routeChoices(data).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label><button aria-label={`Remove stop ${index + 1}`} onClick={() => { setStops(previous => previous.filter((_,i) => i !== index)); setRoute(null); setRouteOptions([]); }}>×</button></div>)}
        <button className="fresh-small" disabled={stops.length >= 5} onClick={() => { setStops(previous => [...previous, '']); setRoute(null); setRouteOptions([]); }}>+ Add stop</button>
        <label className="fresh-label">DESTINATION<select value={end} onChange={e => { setEnd(e.target.value); setRoute(null); setRouteOptions([]); }}><option value="">Choose a destination</option>{routeChoices(data).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <div className="fresh-route-views" aria-label="Travel mode"><button className={travelMode === 'walk' ? 'active' : ''} onClick={() => { setTravelMode('walk'); setRoute(null); setRouteOptions([]); setError(''); }}>Walking</button><button className={travelMode === 'car' ? 'active' : ''} onClick={() => { setTravelMode('car'); setAccessible(false); setRoute(null); setRouteOptions([]); setError(''); }}>Car</button></div>
        <label className="fresh-checkbox"><input type="checkbox" checked={accessible} disabled={travelMode === 'car'} onChange={e => { setAccessible(e.target.checked); setRoute(null); setRouteOptions([]); setError(''); }} /> Accessible paths only</label>
        <button className="fresh-primary" onClick={calculate}><Route size={17} /> Find route</button>
        {route && <button className="fresh-small" onClick={() => setSimulating(value => !value)}>{simulating ? 'Stop simulation' : 'Simulate route in 3D'}</button>}
        {route && <div className="fresh-result"><span>YOUR ROUTE</span><strong>{Math.round(routeDistance)} m</strong>{routeOptions.length > 1 && <div className="fresh-route-views" aria-label="Route alternatives">{routeOptions.map((option,i) => <button key={i} className={route === option ? 'active' : ''} onClick={() => { setSimulating(false); setRoute(option); }}>{i === 0 ? 'Shortest' : `Route ${i + 1}`} · {Math.round(option.slice(1).reduce((sum,p,j) => sum + distance(option[j].coordinates,p.coordinates),0))} m</button>)}</div>}<p>Follow the highlighted paths. Choose a route section to view it.</p><div className="fresh-route-views" aria-label="Route sections">{routeViews(route, data.buildings, data.floors).map((view, i) => <button key={i} className={(floorId || '') === view.floorId && (!view.floorId || buildingId === view.buildingId) ? 'active' : ''} onClick={() => { setSimulating(false); setBuildingId(view.buildingId); setFloorId(view.floorId); if (!view.floorId && !floorId) fitCampus(); }}>{view.label}</button>)}</div><ol className="fresh-directions">{routeDirections(route.map((point, i) => i === route.length - 1 ? { ...point, name: destinationLabel(data, point) } : point), data.buildings, data.floors).map((instruction, i) => <li key={i}>{instruction}</li>)}</ol></div>}
        {data.points.length === 0 && data.buildings.length === 0 && <div className="fresh-empty"><MapIcon size={22} /><strong>A fresh map awaits</strong><p>Open the editor to add your first building and paths.</p><button onClick={() => setAdmin(true)}>Open map editor →</button></div>}
      </> : <>
        <div className="fresh-editor-title"><div><h1>Map editor</h1><p className="fresh-muted">Create a new campus from scratch.</p></div><button onClick={() => { setAdmin(false); changeTool('select'); }}><X size={18} /></button></div>
        <div className="fresh-transfer"><button className="fresh-small" disabled={!loaded} onClick={exportCampus}>Export campus</button><label className="fresh-label">IMPORT NAME (OPTIONAL)<input value={importName} maxLength={200} onChange={e => setImportName(e.target.value)} placeholder="Keep name from file" /></label><label className="fresh-import-button">Import campus file<input type="file" accept=".json,application/json" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void importCampus(file); }} /></label></div>
        <nav className="fresh-steps" aria-label="Map editing stages">{([['campus','1. Campus'],['boundary','2. Boundary'],['buildings','3. Buildings'],['roads','4. Roads & gates'],['entrances','5. Entrances'],['floors','6. Floors'],['grounds','7. Outdoor areas'],['presets','8. 3D presets']] as const).map(([step,label]) => <button key={step} className={editorStep === step ? 'active' : ''} onClick={() => { setEditorStep(step); setEditingBoundary(false); setEditingTransform(false); setEditingVertices(false); if (step !== 'floors') setFloorId(''); changeTool('select'); }}>{label}</button>)}</nav>
        {editorStep === 'presets' && <section><p className="fresh-hint">Search the built-in object library. Download a GLB or select Place and click the outdoor map. These simple models are included with Wayfinder and work offline.</p><label className="fresh-label">SEARCH 3D OBJECTS<input value={objectQuery} onChange={e => { setObjectQuery(e.target.value); ++onlineSearchSequence.current; setOnlineObjects([]); setOnlineObjectStatus(''); setSearchingOnlineObjects(false); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void searchModels(); } }} placeholder="Tree, bench, lamp…" /></label>{OBJECT_PRESETS.filter(p => p.name.toLowerCase().includes(objectQuery.trim().toLowerCase())).map(preset => <div className="fresh-preset-row" key={preset.id}><PresetPreview id={preset.id} name={preset.name}/><strong>{preset.name}</strong><button className="fresh-small" onClick={() => void preparePreset(preset)}>Place</button><button className="fresh-small" onClick={() => void preparePreset(preset,true)}>Download GLB</button></div>)}<button className="fresh-small" disabled={searchingOnlineObjects} onClick={() => void searchModels()}>Search online models</button><p className="fresh-hint">Online models and previews from Poly Haven (CC0). Models are converted to GLB and must fit the 2 MB limit. {onlineObjectStatus}</p>{onlineObjects.map(asset => <div className="fresh-preset-row" key={asset.id}><img className="fresh-preset-preview" src={asset.preview} alt={`${asset.name} preview`} loading="lazy"/><strong>{asset.name}</strong><button className="fresh-small" disabled={preparingOnline} onClick={() => void prepareOnlineModel(asset)}>Apply</button><button className="fresh-small" disabled={preparingOnline} onClick={() => void prepareOnlineModel(asset,true)}>Download GLB</button></div>)}<span className="fresh-section">PLACED OBJECTS</span>{(data.objects || []).map(item => <button className="fresh-small fresh-lookup" key={item.id} onClick={() => setSelectedObjectId(item.id)}>{item.name}</button>)}{selectedObject && <div className="fresh-building-properties"><label className="fresh-label">OBJECT NAME<input value={selectedObject.name} onChange={e => updateObject({name:e.target.value})}/></label><div className="fresh-row">{(['width','depth','height'] as const).map(key => <label className="fresh-label" key={key}>{key.toUpperCase()} (M)<input type="number" min="0.1" max="100" step="0.1" value={selectedObject[key]} onChange={e => updateObject({[key]:Math.max(.1,Math.min(100,Number(e.target.value)||.1))})}/></label>)}</div><label className="fresh-label">ROTATION<input type="range" min="-180" max="180" value={selectedObject.rotation} onChange={e => updateObject({rotation:Number(e.target.value)})}/></label><div className="fresh-row"><button className="fresh-small" onClick={() => { setTool('move-object'); setError('Click the new outdoor position.'); }}>Move object</button><button className="fresh-small" onClick={() => { setData(previous => ({ ...previous, objects:(previous.objects || []).filter(item => item.id !== selectedObject.id) })); setSelectedObjectId(''); setDirty(true); }}>Remove object</button></div></div>}</section>}
        {editorStep === 'boundary' && data.boundary && <><p className="fresh-hint">Drag boundary points to adjust the outline. Zoom in to reveal more points. Your buildings and paths stay in place.</p><button className="fresh-small fresh-lookup" onClick={() => { changeTool('select'); setEditingBoundary(value => !value); setView3d(false); map.current?.easeTo({ pitch: 0, bearing: 0, duration: 250 }); }}>{editingBoundary ? 'Finish editing boundary points' : 'Move boundary points'}</button><button className="fresh-small fresh-lookup" onClick={() => { setEditingBoundary(false); clearBoundary(); }}>Remove campus boundary</button></>}
        <section hidden={editorStep !== 'campus'}>
        <label className="fresh-label">NEW CAMPUS NAME<input value={campusName} onChange={e => setCampusName(e.target.value)} placeholder="e.g. Technology Campus" /></label><button className="fresh-small fresh-lookup" onClick={createCampus}>Create empty campus</button>
        <p className="fresh-hint">Import creates a separate campus. Export includes the current editor changes, including unsaved changes.</p>
        </section>
        <section hidden={editorStep !== 'buildings'}>
        {data.buildings.length > 0 && <><p className="fresh-hint">Select imported buildings to merge them or copy them into a named campus.</p><div className="fresh-candidates">{data.buildings.map(item => <label className="fresh-checkbox" key={item.id}><input type="checkbox" checked={selection.includes(item.id)} onChange={e => setSelection(previous => e.target.checked ? [...previous, item.id] : previous.filter(value => value !== item.id))} /> {item.name}</label>)}</div><button className="fresh-small fresh-lookup" onClick={createCampusFromSelection}>Create campus from selected ({selection.length})</button><button className="fresh-small fresh-lookup" disabled={selection.length < 2} onClick={() => void mergeBuildings()}>Merge selected buildings ({selection.length})</button></>}
        <label className="fresh-checkbox"><input type="checkbox" checked={showEditorNearby} onChange={e => setShowEditorNearby(e.target.checked)} /> Show nearby unverified buildings</label>
        {selectedNearby && <div className="fresh-empty"><strong>{selectedNearby.name}</strong><p>Unverified nearby footprint. Import it as a draft, then check its shape and height.</p><button onClick={() => importFootprint(selectedNearby)}>Import building as draft →</button></div>}
        </section>
        <section hidden={editorStep !== 'campus'}>
        <button className="fresh-small fresh-lookup" onClick={() => void loadVegetation()}>Load vegetation in this area</button>{vegetationStatus && <p className="fresh-hint">{vegetationStatus} · <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">Overture Maps Foundation</a></p>}
        <label className="fresh-label">FIND A TOWN OR CITY<input value={placeQuery} onChange={e => setPlaceQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void searchPlaces(); } }} placeholder="e.g. Tiruchirappalli" /></label><button className="fresh-small fresh-lookup" disabled={searchingPlaces} onClick={searchPlaces}>{searchingPlaces ? 'Searching…' : 'Search location'}</button>
        {places.length > 0 && <div className="fresh-candidates">{places.map(place => <button key={place.id} onClick={() => { map.current?.flyTo({ center: [place.longitude, place.latitude], zoom: 14 }); setPlaces([]); setError('Move or zoom the map to find your campus.'); }}>{[place.name, place.admin1, place.country].filter(Boolean).join(', ')}</button>)}<p className="fresh-hint">Locations: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> via Open-Meteo. Search covers towns and cities; use coordinates for a specific campus.</p></div>}
        <div className="fresh-row"><label className="fresh-label">LATITUDE<input inputMode="decimal" value={latitude} onChange={e => setLatitude(e.target.value)} placeholder="e.g. 10.930" /></label><label className="fresh-label">LONGITUDE<input inputMode="decimal" value={longitude} onChange={e => setLongitude(e.target.value)} placeholder="e.g. 78.739" /></label></div><button className="fresh-small fresh-lookup" onClick={locateCoordinates}>Go to coordinates</button>
        </section>
        <section hidden={editorStep !== 'buildings'}>
        <button className="fresh-small fresh-lookup" disabled={!loaded || lookingUp} onClick={lookupFootprints}>{lookingUp ? 'Searching Overture…' : 'Find building footprints'}</button>
        {candidates.length > 0 && <div className="fresh-candidates"><p className="fresh-hint">Overture Maps candidates · review on the map. © OpenStreetMap contributors and Overture Maps Foundation.</p>{candidates.map((candidate, index) => <button key={`${candidate.sourceId}-${index}`} onClick={() => importFootprint(candidate, index)}>{candidate.name} <span>Import draft +</span></button>)}</div>}
        </section>
        <section hidden={!['buildings','entrances','floors'].includes(editorStep)}>
        <label className="fresh-label">BUILDING<select value={buildingId} onChange={e => { setBuildingId(e.target.value); setFloorId(''); }}><option value="">Campus overview</option>{data.buildings.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        </section>
        <section hidden={editorStep !== 'buildings'}>
        {building && <div className="fresh-building-properties"><span className="fresh-section">BUILDING DETAILS · {(building.reviewStatus || 'draft').toUpperCase()}</span><label className="fresh-label">NAME<input value={building.name} onChange={e => updateBuilding({ name: e.target.value, reviewStatus: 'draft' })} /></label><label className="fresh-label">HEIGHT (METRES)<input type="number" min="1" max="500" value={building.height} onChange={e => updateBuilding({ height: Number(e.target.value), heightEstimated: false, reviewStatus: 'draft' })} /></label><label className="fresh-label">NUMBER OF FLOORS<input type="number" min="1" max="200" placeholder="Unknown" value={building.floorCount ?? ''} onChange={e => updateBuilding({ floorCount: e.target.value === '' ? null : Number(e.target.value), reviewStatus: 'draft' })} /></label><label className="fresh-label">BUILDING APPEARANCE<select value={building.skin || ''} onChange={e => updateBuilding({ skin: (e.target.value || null) as Campus['buildings'][number]['skin'], color: null, skinPattern:null })}><option value="">Default</option><option value="glass">Glass blue</option><option value="brick">Brick red</option><option value="concrete">Concrete grey</option><option value="sand">Sandstone</option></select></label><label className="fresh-label">CUSTOM BUILDING COLOUR<input type="color" value={building.color || '#a9aec1'} onChange={e => updateBuilding({ color: e.target.value, skinPattern:null })} /></label><button className="fresh-small" onClick={() => updateBuilding({ color: null, skinPattern:null })}>Use appearance preset</button><span className="fresh-section">BUILDING SKIN LIBRARY</span><p className="fresh-hint">Select wall faces below; pink lines show the selection on the map. Online textures apply to those walls, not the roof. Redrawing an outline clears its face skins.</p><div className="fresh-face-list">{faces.map(face => <label className="fresh-checkbox" key={face.id}><input type="checkbox" checked={selectedFaces.includes(face.id)} onChange={e => { const checked=e.target.checked; setSelectedFaces(previous => checked ? [...previous,face.id] : previous.filter(id => id !== face.id)); }}/>{face.label}{building.faceSkins?.some(s => s.face === face.id) ? ' · textured' : ''}</label>)}</div><div className="fresh-row"><button className="fresh-small" onClick={() => setSelectedFaces(faces.map(f=>f.id))}>Select all walls</button><button className="fresh-small" onClick={() => setSelectedFaces([])}>Clear selection</button><button className="fresh-small" disabled={!selectedFaces.length} onClick={() => updateBuilding({faceSkins:(building.faceSkins || []).filter(s=>!selectedFaces.includes(s.face))})}>Remove selected skins</button></div>{building.model && <p className="fresh-hint">Wall skins are unavailable while this building uses a custom GLB model.</p>}<label className="fresh-label">SEARCH SKINS<input value={skinQuery} onChange={e => { setSkinQuery(e.target.value); ++onlineSkinSequence.current; setOnlineSkins([]); setOnlineSkinStatus(''); setSearchingOnlineSkins(false); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void searchSkins(); } }} placeholder="Brick, glass, concrete…" /></label>{SKIN_PRESETS.filter(s => s.name.toLowerCase().includes(skinQuery.trim().toLowerCase())).map(s => <div className="fresh-preset-row" key={s.id}><SkinPreview id={s.id} name={s.name}/><strong>{s.name}</strong><button className="fresh-small" onClick={() => updateBuilding({skinPattern:s.id})}>Apply</button><button className="fresh-small" onClick={() => downloadSkin(s)}>Download PNG</button></div>)}<button className="fresh-small" disabled={searchingOnlineSkins} onClick={() => void searchSkins()}>Search online skins</button><p className="fresh-hint">Choose wall faces, then apply a Poly Haven texture or download the image. {onlineSkinStatus}</p>{onlineSkins.map(asset => <div className="fresh-preset-row" key={asset.id}><img className="fresh-preset-preview" src={asset.preview} alt={`${asset.name} skin preview`} loading="lazy"/><strong>{asset.name}</strong><button className="fresh-small" disabled={!selectedFaces.length || applyingSkin || !!building.model} onClick={() => void applySkinToFaces(asset)}>Apply to walls</button><button className="fresh-small" onClick={() => void downloadSkinImage(asset)}>Download image</button></div>)}<p className="fresh-hint">Skins apply to footprint extrusions; an uploaded GLB uses its own materials.</p><label className="fresh-label">CUSTOM 3D MODEL (GLB, MAX 2 MB)<input type="file" accept=".glb,model/gltf-binary" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void uploadBuildingModel(file); }} /></label><p className="fresh-hint">Use a self-contained GLB. It is fitted to the building footprint and height; routes and floor plans remain separate. Save campus to keep it.</p>{building.model && <><label className="fresh-label">MODEL ROTATION: {building.model.rotation}°<input type="range" min="-180" max="180" value={building.model.rotation} onChange={e => updateBuilding({ model: { ...building.model!, rotation: Number(e.target.value) } })} /></label><button className="fresh-small" onClick={() => updateBuilding({ model: null })}>Remove 3D model</button></>}<p className="fresh-hint">Appearance presets change the building colour. Source: {building.source || 'manual'}{building.sourceDate ? ` · Added ${new Date(building.sourceDate).toLocaleDateString()}` : ''}. {building.heightEstimated !== false ? 'Height is estimated.' : 'Height supplied by source or admin.'} Floor count is descriptive; add floor plans separately.</p><div className="fresh-row"><button className="fresh-small" onClick={() => changeTool('redraw-building')}>Redraw footprint</button><button className="fresh-small" onClick={() => updateBuilding({ reviewStatus: building.reviewStatus === 'verified' ? 'draft' : 'verified' })}>{building.reviewStatus === 'verified' ? 'Mark draft' : 'Mark verified'}</button></div></div>}
        {building && <><p className="fresh-hint">Removing this building also removes its floors, indoor items, entrances, and connected paths. Save to apply; reload before saving to undo.</p><button className="fresh-small fresh-lookup" onClick={removeSelectedBuilding}>Remove selected building</button></>}
        {building && <details className="fresh-hint"><summary>Edit detailed footprint (GeoJSON)</summary><p>Edit Polygon or MultiPolygon coordinates, including any courtyard holes. Redrawing the footprint replaces all parts with one outline.</p><textarea aria-label="Building footprint GeoJSON" value={geometryText} onChange={e => setGeometryText(e.target.value)} rows={8} style={{ width: '100%' }} /><button className="fresh-small" onClick={applyGeometry}>Apply detailed footprint</button></details>}
        {building && !floorId && <>
          <p className="fresh-section">BUILDING SHAPE</p><p className="fresh-hint">Hold the middle mouse button and drag to orbit. Drag corners to resize the footprint; use the height field above for height.</p>
          <div className="fresh-row"><button className="fresh-small" onClick={() => { setEditingVertices(false); setEditingTransform(!editingTransform); changeTool('select'); }}>{editingTransform ? 'Finish moving building' : 'Move / resize building'}</button><button className="fresh-small" disabled={!!building.sections?.length} onClick={() => { setEditingTransform(false); setEditSectionId(''); setEditingVertices(editSectionId ? true : !editingVertices); changeTool('select'); }}>{editingVertices && !editSectionId ? 'Finish moving corners' : 'Move footprint corners'}</button><button className="fresh-small" onClick={() => { setEditingTransform(false); setEditingVertices(false); changeTool('cut-building'); }}>Cut hole or shape</button></div><button className="fresh-small" onClick={() => { setEditingTransform(false); setEditingVertices(false); changeTool('building-add-part'); setView3d(false); map.current?.easeTo({ pitch: 0, bearing: 0, duration: 250 }); }}>Add or connect building area</button><p className="fresh-hint">Draw the missing wing or bridge. Overlap both existing parts to join them; the new area uses this building's height. Floor layouts and routes stay unchanged.</p>{!!building.sections?.length && <p className="fresh-hint">For a building with sections, move each section's corners to keep its outline aligned.</p>}
          <p className="fresh-section">BUILDING SECTIONS</p><p className="fresh-hint">Draw each section separately to give different parts different heights and floor counts. Floor count describes the section; floor layouts are edited below.</p>
          <button className="fresh-small" onClick={() => { setEditingVertices(false); changeTool('building-section'); }}>Draw building section</button>
          {building.sections?.map(section => <div className="fresh-building-properties" key={section.id}>
            <label className="fresh-label">SECTION NAME<input value={section.name} onChange={e => updateBuilding({ sections: building.sections!.map(item => item.id === section.id ? { ...item, name: e.target.value } : item), reviewStatus: 'draft' })} /></label>
            <div className="fresh-row"><label className="fresh-label">HEIGHT (M)<input type="number" min="1" max="500" value={section.height} onChange={e => updateBuilding({ sections: building.sections!.map(item => item.id === section.id ? { ...item, height: Number(e.target.value) } : item), reviewStatus: 'draft' })} /></label><label className="fresh-label">FLOORS<input type="number" min="1" max="200" value={section.floorCount ?? ''} onChange={e => updateBuilding({ sections: building.sections!.map(item => item.id === section.id ? { ...item, floorCount: e.target.value ? Number(e.target.value) : null } : item), reviewStatus: 'draft' })} /></label></div>
            <div className="fresh-row"><button className="fresh-small" onClick={() => { setEditingTransform(false); const same = editingVertices && editSectionId === section.id; setEditSectionId(section.id); setEditingVertices(!same); changeTool('select'); }}>{editingVertices && editSectionId === section.id ? 'Finish moving corners' : 'Move section corners'}</button><button className="fresh-small" onClick={() => { setEditingVertices(false); updateBuilding({ sections: building.sections!.filter(item => item.id !== section.id), reviewStatus: 'draft' }); }}>Remove section</button></div>
          </div>)}
        </>}
        </section>
        <section hidden={editorStep !== 'floors'}>
        <label className="fresh-label">FLOOR<select value={floorId} onChange={e => setFloorId(e.target.value)}><option value="">Outdoor map</option>{floors.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        {currentFloor && <><label className="fresh-label">FLOOR ELEVATION ABOVE CAMPUS GROUND (METRES)<input type="number" min="-1000" max="1000" step="0.1" placeholder={`Estimated ${currentFloor.level * 3} m`} value={currentFloor.elevation ?? ''} onChange={e => { const value=e.target.value, elevation=value === '' ? null : Number(value); if (elevation !== null && (!Number.isFinite(elevation) || elevation < -1000 || elevation > 1000)) return; setData(previous => ({ ...previous, floors:previous.floors.map(f => f.id === currentFloor.id ? { ...f, elevation } : f) })); setDirty(true); }}/></label><p className="fresh-hint">Enter the measured floor height relative to campus ground. An empty value uses an estimate of 3 m per level.</p></>}
        {currentFloor?.blockedVerticals?.map(sourceId => <div className="fresh-building-properties" key={sourceId}><p className="fresh-hint">{data.points.find(p => p.id === sourceId)?.name || 'Stair or lift'} is hidden on this and higher floors.</p><button className="fresh-small" onClick={() => { setData(previous => ({ ...previous, floors:previous.floors.map(f => f.id === currentFloor.id ? { ...f, blockedVerticals:(f.blockedVerticals || []).filter(id => id !== sourceId) } : f) })); setDirty(true); }}>Restore on this and higher floors</button></div>)}
        {buildingId && <div className="fresh-row"><label className="fresh-label">NEW FLOOR NAME<input value={floorName} onChange={e => setFloorName(e.target.value)} /></label><label className="fresh-label">LEVEL<input type="number" step="1" value={floorLevel} onChange={e => setFloorLevel(e.target.value)} /></label><button className="fresh-small" onClick={addFloor}><Plus size={15} /> Floor</button></div>}
        {currentFloor && <><p className="fresh-section">THIS FLOOR'S FOOTPRINT</p><p className="fresh-hint">Draw the actual outline for this level. Add separate parts or cut openings when this floor covers only part of the building.</p><div className="fresh-row"><button className="fresh-small" onClick={() => changeTool('floor-outline')}>Draw floor outline</button><button className="fresh-small" onClick={() => changeTool('floor-add-part')}>Add floor part</button><button className="fresh-small" onClick={() => changeTool('floor-cut')}>Cut floor</button></div>{currentFloor.outline && <button className="fresh-small" onClick={() => { setData(previous => ({ ...previous, floors: previous.floors.map(f => f.id === currentFloor.id ? { ...f, outline: null } : f) })); setDirty(true); }}>Use building outline</button>}</>}
        {currentFloor && <><p className="fresh-hint">Draw directly on the map over the building outline. The plan uses map coordinates, so it stays aligned when you zoom or rotate.</p><label className="fresh-label">FLOOR PLAN REFERENCE (PNG, JPEG OR WEBP, MAX 1 MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { choosePlan(e.target.files?.[0]); e.target.value = ''; }} /></label>{currentFloor.plan && <div className="fresh-row"><button className="fresh-small" onClick={() => { setPendingPlan(currentFloor.plan!.image); changeTool('plan-anchor'); }}>Realign reference</button><button className="fresh-small" onClick={() => { setData(previous => ({ ...previous, floors: previous.floors.map(f => f.id === currentFloor.id ? { ...f, plan: null } : f) })); setDirty(true); }}>Remove reference</button></div>}{tool === 'plan-anchor' && <><p className="fresh-hint">Click four corners in image order: top left, top right, bottom right, bottom left. This sets its position, scale and rotation.</p><button className="fresh-primary" onClick={applyPlan}>Align reference ({draft.length}/4)</button></>}<p className="fresh-section">FLOOR LAYOUT</p><div className="fresh-candidates">{(data.elements || []).filter(item => item.floorId === floorId).map(item => <button key={item.id} onClick={() => { setSelectedElementId(item.id); setSelectedPointId(''); setSelectedRoadId(''); setEditingPathVertices(false); changeTool('select'); }}>{item.name} <span>{item.kind}</span></button>)}{!(data.elements || []).some(item => item.floorId === floorId) && <p className="fresh-hint">No floor layout yet. Draw a room, corridor, or wall.</p>}</div>{selectedElement && <div className="fresh-building-properties"><label className="fresh-label">SELECTED {selectedElement.kind.toUpperCase()}<input value={selectedElement.name} onChange={e => { const name = e.target.value; setData(previous => ({ ...previous, elements: (previous.elements || []).map(item => item.id === selectedElement.id ? { ...item, name } : item) })); setDirty(true); }} /></label><div className="fresh-row"><button className="fresh-small" onClick={() => changeTool('redraw-element')}>Redraw shape</button><button className="fresh-small" onClick={() => { setData(previous => removeFloorElements(previous, [selectedElement.id])); setSelectedElementId(''); setDirty(true); }}>Remove from floor</button></div></div>}</>}
        </section>
        {editorStep === 'grounds' && <section><p className="fresh-hint">Draw parking, garden or playground outlines. Add an access point on a road to make an area searchable for routes.</p><div className="fresh-candidates">{(data.areas || []).map(area => <button key={area.id} onClick={() => { setSelectedAreaId(area.id); setSelectedPointId(''); setSelectedRoadId(''); setSelectedElementId(''); changeTool('select'); }}>{area.name} <span>{area.kind}</span></button>)}{!data.areas?.length && <p className="fresh-hint">No outdoor areas yet.</p>}</div>{selectedArea && <div className="fresh-building-properties"><label className="fresh-label">AREA NAME<input value={selectedArea.name} onChange={e => { const name = e.target.value; setData(previous => ({ ...previous, areas: (previous.areas || []).map(area => area.id === selectedArea.id ? { ...area, name } : area) })); setDirty(true); }} /></label><label className="fresh-label">AREA TYPE<select value={selectedArea.kind} onChange={e => { const kind = e.target.value as CampusArea['kind']; setData(previous => ({ ...previous, areas: (previous.areas || []).map(area => area.id === selectedArea.id ? { ...area, kind } : area) })); setDirty(true); }}><option value="parking">Parking</option><option value="garden">Garden</option><option value="playground">Playground</option></select></label><label className="fresh-label">ASSOCIATED BUILDING<select value={selectedArea.buildingId || ''} onChange={e => { const associated = e.target.value || null; setData(previous => ({ ...previous, areas: (previous.areas || []).map(area => area.id === selectedArea.id ? { ...area, buildingId: associated } : area) })); setDirty(true); }}><option value="">Campus-wide</option>{data.buildings.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="fresh-row"><button className="fresh-small" onClick={() => { setRedrawAreaId(selectedArea.id); setAreaName(selectedArea.name); setAreaKind(selectedArea.kind); changeTool('area'); }}>Redraw area</button><button className="fresh-small" onClick={() => { setData(previous => ({ ...previous, areas: (previous.areas || []).filter(area => area.id !== selectedArea.id) })); setSelectedAreaId(''); setDirty(true); }}>Remove area</button></div><button className="fresh-small" onClick={() => { setBuildingId(selectedArea.buildingId || ''); changeTool('waypoint'); setPointName(selectedArea.name); }}>Place road access point</button></div>}</section>}
        {selectedPoint && <div className="fresh-building-properties"><label className="fresh-label">SELECTED {selectedPoint.kind.toUpperCase()}<input disabled={selectedPoint.id.startsWith('vertical:')} value={selectedPoint.name} onChange={e => { const name = e.target.value; setData(previous => ({ ...previous, points: previous.points.map(item => item.id === selectedPoint.id ? { ...item, name } : item) })); setDirty(true); }} /></label><div className="fresh-row"><button className="fresh-small" disabled={selectedPoint.id.startsWith('vertical:')} onClick={() => changeTool('move-point')}>Move point</button><button className="fresh-small" onClick={() => { setData(previous => removePointOrHideVertical(previous, selectedPoint.id)); setSelectedPointId(''); setDirty(true); setError('Point removed or hidden on this and higher floors. Save to keep this change.'); }}>Remove point</button></div></div>}
        {selectedPoint && !selectedPoint.floorId && nearestSelectedRoad && nearestSelectedRoad.distance > 2 && <div className="fresh-building-properties"><p className="fresh-hint">Nearest mapped road: {nearestSelectedRoad.name || 'Unnamed road'}, approximately {nearestSelectedRoad.distance.toFixed(1)} m away. {selectedAreaAccess ? 'Routes use a straight automatic connection; check that it follows a real walkway. It is not verified for accessible routing.' : 'This point is too far away to connect automatically.'} A nearby road may also be disconnected from the rest of the network.</p><button className="fresh-small" onClick={() => { const start = selectedPoint.coordinates; setEditorStep('roads'); changeTool('road'); setDrawingMode('line'); setDraft([start]); setRoadName(nearestSelectedRoad.name || 'Access path'); setError('Draw the real access path from this point to a connected road, then finish and save.'); }}>Draw access path from this point</button></div>}
        {selectedPoint?.id.startsWith('vertical:') && <p className="fresh-hint">Inherited from a lower floor. Removing it hides this stair or lift on this and higher floors. Add a new point here if it changes location.</p>}
        {selectedPoint?.kind === 'stairs' && !selectedPoint.id.startsWith('vertical:') && <label className="fresh-label">STAIR FLIGHTS (1–6)<input type="number" min="1" max="6" value={selectedPoint.stairDesign?.flights || 1} onChange={e => { const flights = Math.max(1, Math.min(6, Math.round(Number(e.target.value) || 1))); setData(previous => ({ ...previous, points: previous.points.map(p => p.id === selectedPoint.id ? { ...p, stairDesign: { flights } } : p) })); setDirty(true); }} /></label>}
        {selectedPoint && data.edges.some(edge => edge.from === selectedPoint.id || edge.to === selectedPoint.id) && <div className="fresh-building-properties"><p className="fresh-section">CONNECTED PATHS</p>{data.edges.filter(edge => edge.from === selectedPoint.id || edge.to === selectedPoint.id).map(edge => { const other = data.points.find(point => point.id === (edge.from === selectedPoint.id ? edge.to : edge.from)); const stairs = selectedPoint.kind === 'stairs' || other?.kind === 'stairs'; return <div key={edge.id}><p className="fresh-hint">To {other?.name || 'unknown point'}{stairs ? ' · stairs are not accessible' : ''}</p><label className="fresh-checkbox"><input type="checkbox" disabled={stairs} checked={!stairs && edge.accessible} onChange={e => { const verified = e.target.checked; setData(previous => ({ ...previous, edges: previous.edges.map(item => item.id === edge.id ? { ...item, accessible: verified } : item) })); setDirty(true); }} /> I verified this connection is accessible</label><button className="fresh-small" onClick={() => { setData(previous => ({ ...previous, edges: previous.edges.filter(item => item.id !== edge.id) })); setDirty(true); }}>Remove connection</button></div>; })}</div>}
        {selectedPoint && ['campus-gate', 'building-entrance'].includes(selectedPoint.kind) && <label className="fresh-label">ENTRANCE TYPE<select value={selectedPoint.entranceRole || 'main'} onChange={e => { const entranceRole = e.target.value as 'main' | 'side'; setData(previous => ({ ...previous, points: previous.points.map(item => item.id === selectedPoint.id ? { ...item, entranceRole } : item) })); setDirty(true); }}><option value="main">Main entrance</option><option value="side">Side entrance</option></select></label>}
        {selectedPoint?.kind === 'room-door' && <label className="fresh-label">ROOM FOR THIS DOOR<select value={selectedPoint.roomId || ''} onChange={e => { const roomId = e.target.value || null; setData(previous => ({ ...previous, points: previous.points.map(point => point.id === selectedPoint.id ? { ...point, roomId } : point) })); setDirty(true); }}><option value="">{roomForDoor(data, selectedPoint) ? `Automatic: ${roomForDoor(data, selectedPoint)!.name}` : 'Choose a room'}</option>{(data.elements || []).filter(room => room.kind === 'room' && room.floorId === selectedPoint.floorId && room.buildingId === selectedPoint.buildingId).map(room => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>}
        {selectedPoint?.kind === 'destination' && selectedPoint.floorId && <><p className="fresh-hint">If this point marks a room's door, convert it so it connects directly to the corridor.</p><button className="fresh-small" onClick={() => { setData(previous => ({ ...previous, points: previous.points.map(point => point.id === selectedPoint.id ? { ...point, kind: 'room-door' } : point) })); setDirty(true); setRoute(null); setError('Point converted to a room door. Save the campus to keep this change.'); }}>Convert to room door</button></>}
        {(selectedElement || selectedRoad || (editorStep === 'grounds' && selectedArea)) && <button className="fresh-small" onClick={() => { changeTool('select'); setEditingPathVertices(previous => !previous); }}>{editingPathVertices ? 'Finish moving shape points' : 'Move shape points'}</button>}
        {selectedElement?.kind === 'room' && <button className="fresh-small fresh-lookup" onClick={() => setRoomEditorId(selectedElement.id)}>Edit inside this room</button>}
        {selectedElement?.kind === 'corridor' && <button className="fresh-small" onClick={() => { setElementName(selectedElement.name); changeTool('corridor'); }}>Draw branch from this corridor</button>}
        {selectedRoad && <div className="fresh-building-properties"><label className="fresh-label">SELECTED ROAD<input value={selectedRoad.name} onChange={e => { const name = e.target.value; setData(previous => ({ ...previous, roads: (previous.roads || []).map(road => road.id === selectedRoad.id ? { ...road, name } : road) })); setDirty(true); }} /></label><label className="fresh-checkbox"><input type="checkbox" checked={selectedRoad.vehicleAllowed === true} onChange={e => { const vehicleAllowed=e.target.checked; setData(previous => ({ ...previous, roads:(previous.roads || []).map(road => road.id === selectedRoad.id ? { ...road, vehicleAllowed } : road) })); setDirty(true); }}/> Cars are permitted on this road</label><p className="fresh-hint">Mark this only after checking vehicle access. Imported and new roads are not assumed to allow cars.</p><div className="fresh-row"><button className="fresh-small" onClick={() => { setRoadName(selectedRoad.name); changeTool('redraw-road'); }}>Redraw road</button><button className="fresh-small" onClick={deleteSelectedMapItem}>Remove road</button></div></div>}
        {selectedRoad && <button className="fresh-small" onClick={() => { setRoadName(selectedRoad.name); changeTool('road'); }}>Draw branch from this road</button>}
        {editorStep === 'roads' && <><button className="fresh-small" disabled={lookingRoads || !loaded} onClick={() => void importRoads()}>{lookingRoads ? 'Looking for roads…' : 'Import mapped roads within boundary'}</button><p className="fresh-hint">Roads connect at crossings. Place gates and entrances within 2 m of a road; review crossings and remove incorrect segments. For accessible routes, add verified path connections.</p></>}
        {editorStep !== 'campus' && <><p className="fresh-section">TOOLS · {editorStep.toUpperCase()}</p>
        <div className="fresh-tools">{(editorStep === 'boundary' ? [['select','Select'],['boundary','Draw boundary']] : editorStep === 'buildings' ? [['select','Select'],['building','Draw building']] : editorStep === 'roads' ? [['select','Select'],['road','Draw road'],['erase-road','Erase road segment'],['campus-gate','Campus gate'],['waypoint','Path point'],['connect','Connect path']] : editorStep === 'entrances' ? [['select','Select'],['building-entrance','Building entrance'],['connect','Connect path']] : editorStep === 'grounds' ? [['select','Select'],['area','Draw area'],['waypoint','Access point']] : floorId ? [['select', 'Select'], ['room', 'Draw room'], ['corridor', 'Draw corridor'], ['wall', 'Draw wall'], ['waypoint', 'Path point'], ['building-entrance', 'Building entrance'], ['room-door', 'Room door'], ['stairs', 'Stairs'], ['elevator', 'Lift'], ['ramp', 'Ramp'], ['connect', 'Connect path']] : [['select','Select']] as [Tool, string][]).map(([value, label]) => <button key={value} className={tool === value ? 'active' : ''} onClick={() => changeTool(value as Tool)}>{label}</button>)}</div></>}
        {tool === 'building' && <><label className="fresh-label">NEW BUILDING NAME<input value={buildingName} onChange={e => setBuildingName(e.target.value)} placeholder="Building name" /></label><p className="fresh-hint">Click each building corner on the map, then finish the shape.</p><button className="fresh-primary" onClick={createBuilding}>Finish building ({draft.length})</button></>}
        {tool === 'area' && <><label className="fresh-label">AREA NAME<input value={areaName} onChange={e => setAreaName(e.target.value)} placeholder="e.g. Admin Block parking" /></label><label className="fresh-label">AREA TYPE<select value={areaKind} onChange={e => setAreaKind(e.target.value as CampusArea['kind'])}><option value="parking">Parking</option><option value="garden">Garden</option><option value="playground">Playground</option></select></label><p className="fresh-hint">Trace the area or use the rectangle tool, then finish the outline.</p><button className="fresh-primary" onClick={finishArea}>Finish area ({draft.length})</button></>}
        {tool === 'boundary' && <><p className="fresh-hint">Hold the left mouse button to trace, release to pause, then continue. You can also click individual corners. Finish connects the last point to the first.</p><button className="fresh-small" onClick={undoEdit} disabled={!draft.length}>Undo last point</button><button className="fresh-primary" onClick={finishBoundary}>Finish boundary ({draft.length})</button></>}
        {(tool === 'road' || tool === 'redraw-road') && <><label className="fresh-label">ROAD NAME<input value={roadName} onChange={e => setRoadName(e.target.value)} /></label><p className="fresh-hint">{drawingMode === 'curve' ? 'Click start, control point and end.' : drawingMode === 'line' ? 'Click each corner or drag connected straight segments, then finish the road.' : 'Hold and drag to trace a road, or click individual points.'}</p><button className="fresh-small" onClick={undoEdit} disabled={!draft.length}>Undo last point</button><button className="fresh-primary" onClick={finishRoad}>Finish road ({draft.length})</button></>}
        {tool === 'erase-road' && <p className="fresh-hint">Click or drag over a {floorId ? 'room, corridor or wall' : 'campus road'} to remove the whole item. The background map remains unchanged.</p>}
        {tool === 'redraw-building' && <><p className="fresh-hint">Click the new corners of {building?.name}.</p><button className="fresh-primary" onClick={finishBuildingRedraw}>Finish footprint ({draft.length})</button></>}
        {tool === 'cut-building' && <><p className="fresh-hint">Click around the area to remove. A shape entirely inside the building makes a courtyard hole.</p><button className="fresh-primary" onClick={() => void cutBuilding()}>Cut footprint ({draft.length})</button></>}
        {tool === 'building-add-part' && <><p className="fresh-hint">Click each corner of the missing area. To connect two blocks, draw across the gap and overlap both blocks. Click the first corner's position only once.</p><div className="fresh-row"><button className="fresh-small" disabled={!draft.length} onClick={undoEdit}>Undo corner</button><button className="fresh-small" onClick={() => changeTool('select')}>Cancel</button></div><button className="fresh-primary" onClick={() => void addBuildingPart()}>Add area ({draft.length})</button></>}
        {tool === 'building-section' && <><label className="fresh-label">SECTION NAME<input value={sectionName} onChange={e => setSectionName(e.target.value)} placeholder="Front or back" /></label><div className="fresh-row"><label className="fresh-label">HEIGHT (M)<input type="number" value={sectionHeight} onChange={e => setSectionHeight(e.target.value)} /></label><label className="fresh-label">FLOORS<input type="number" value={sectionFloors} onChange={e => setSectionFloors(e.target.value)} /></label></div><p className="fresh-hint">Click each corner of this section on the map.</p><button className="fresh-primary" onClick={addBuildingSection}>Finish section ({draft.length})</button></>}
        {(['floor-outline', 'floor-add-part', 'floor-cut'] as Tool[]).includes(tool) && <><p className="fresh-hint">Click the corners of the area to {tool === 'floor-cut' ? 'remove from' : 'use for'} this floor.</p><button className="fresh-primary" onClick={() => void finishFloorOutline()}>Finish floor outline ({draft.length})</button></>}
        {(['room', 'corridor', 'wall', 'redraw-element'] as Tool[]).includes(tool) && <>{tool !== 'redraw-element' && <label className="fresh-label">{tool === 'corridor' ? 'CORRIDOR NAME (OPTIONAL)' : 'NAME'}<input value={elementName} onChange={e => setElementName(e.target.value)} placeholder={`Name this ${tool}`} /></label>}<p className="fresh-hint">{drawingMode === 'rectangle' ? 'Drag between opposite corners or click both corners.' : drawingMode === 'curve' ? 'Click start, control point and end.' : drawingMode === 'line' ? 'Click each corner or drag connected straight segments, then finish the shape.' : tool === 'room' ? 'Click room corners or hold and drag to trace.' : 'Click points along the line, or hold and drag.'}</p><button className="fresh-primary" onClick={finishFloorElement}>Finish floor shape ({draft.length})</button></>}
        {tool === 'corridor' && <p className="fresh-hint">Start or end on a corridor, lift, stairs, ramp or entrance. A green ring marks a nearby connection; branches connect automatically. The name is optional.</p>}
        {(['waypoint', 'campus-gate', 'building-entrance', 'room-door', 'destination', 'stairs', 'elevator', 'ramp'] as Tool[]).includes(tool) && <label className="fresh-label">POINT NAME<input value={pointName} onChange={e => setPointName(e.target.value)} /></label>}
        {tool === 'stairs' && <><label className="fresh-label">STAIR LAYOUT<select value={stairFlights === 1 ? 'single' : 'divided'} onChange={e => setStairFlights(e.target.value === 'single' ? 1 : Math.max(2, stairFlights))}><option value="single">Single flight</option><option value="divided">Divided flights</option></select></label>{stairFlights > 1 && <label className="fresh-label">NUMBER OF FLIGHTS<input type="number" min="2" max="6" step="1" value={stairFlights} onChange={e => setStairFlights(Math.max(2, Math.min(6, Math.round(Number(e.target.value) || 2))))} /></label>}<p className="fresh-hint">The 3D steps are schematic. Connect matching stair points between floors for navigation.</p></>}
        {(tool === 'campus-gate' || tool === 'building-entrance') && <label className="fresh-label">ENTRANCE TYPE<select value={entranceRole} onChange={e => setEntranceRole(e.target.value as 'main' | 'side')}><option value="main">Main entrance</option><option value="side">Side entrance</option></select></label>}
        {tool === 'room-door' && <p className="fresh-hint">Place the door near its room and corridor. Select it to choose a room if the room is not identified automatically.</p>}
        {tool === 'connect' && <><p className="fresh-hint">Select the first point, switch maps or floors, then select its matching point. Use this for matching lift, stairs, or ramp points on different floors, or existing separately placed entrances.</p><label className="fresh-checkbox"><input type="checkbox" checked={connectionAccessible} onChange={e => setConnectionAccessible(e.target.checked)} /> I verified this connection is accessible</label><p className="fresh-hint">Only mark connections you have checked in person. Stairs are never included in accessible routes.</p></>}
        {!['select', 'connect', 'building', 'boundary', 'area', 'road', 'redraw-road', 'erase-road', 'redraw-building', 'cut-building', 'building-add-part', 'building-section', 'floor-outline', 'floor-add-part', 'floor-cut', 'room', 'corridor', 'wall', 'redraw-element', 'plan-anchor'].includes(tool) && <p className="fresh-hint">Click the map to place a {tool.replace('-', ' ')}.</p>}
        <p className="fresh-hint">A building entrance and a room door are different point types. Room doors cannot link directly to the campus.</p>
        <button className="fresh-primary" disabled={!loaded || !dirty || saving} onClick={saveCampus}>{saving ? 'Saving…' : 'Save campus'}</button>
      </>}
      {error && <div className="fresh-alert" role="status">{error}</div>}
      <div className="fresh-footer"><span>MAP DATA</span><strong>{currentCampusName}</strong><small>{!loaded ? 'Database unavailable' : dirty ? 'Unsaved changes' : 'Saved in the database'}</small></div>
    </aside>
    <main className="fresh-map-area"><div ref={container} className="fresh-map" />
      {admin && (['boundary', 'buildings', 'roads', 'grounds'].includes(editorStep) || (editorStep === 'floors' && !!floorId)) && <div className="fresh-drawing-toolbar" role="toolbar" aria-label="Map drawing tools"><button title="Select map item" aria-label="Select" className={tool === 'select' ? 'active' : ''} onClick={() => changeTool('select')}><MousePointer2 size={17}/></button><button title="Freehand pencil" aria-label="Pencil" className={['room','corridor','wall','road','redraw-road','boundary','building','area'].includes(tool) && drawingMode === 'pencil' ? 'active' : ''} onClick={() => chooseDrawing('pencil')}><Pencil size={17}/></button><button title="Straight line" aria-label="Straight line" disabled={editorStep === 'boundary' || editorStep === 'buildings' || editorStep === 'grounds'} className={drawingMode === 'line' && ['road','redraw-road','room','corridor','wall'].includes(tool) ? 'active' : ''} onClick={() => chooseDrawing('line')}><Minus size={17}/></button><button title="Curve: start, control point, end" aria-label="Curve line" className={drawingMode === 'curve' && ['road','redraw-road','room','corridor','wall','boundary','building','area'].includes(tool) ? 'active' : ''} onClick={() => chooseDrawing('curve')}><Spline size={17}/></button>{(!!floorId || editorStep === 'boundary' || editorStep === 'buildings' || editorStep === 'grounds') && <button title="Draw rectangle" aria-label="Rectangle" className={drawingMode === 'rectangle' && ['room','boundary','building','area'].includes(tool) ? 'active' : ''} onClick={() => chooseDrawing('rectangle')}><Square size={17}/></button>}<button title="Erase a road or floor shape" aria-label="Eraser" className={tool === 'erase-road' ? 'active' : ''} onClick={() => editorStep === 'boundary' ? clearBoundary() : editorStep === 'buildings' ? removeSelectedBuilding() : changeTool('erase-road')} disabled={editorStep === 'grounds' || (editorStep === 'boundary' && !data.boundary) || (editorStep === 'buildings' && !building)}><Eraser size={17}/></button><button title="Delete selected point, road or floor shape" aria-label="Delete selected" disabled={!selectedPoint && !selectedElement && !selectedRoad && !(editorStep === 'buildings' && building) && !(editorStep === 'grounds' && selectedArea)} onClick={() => editorStep === 'buildings' && building && !selectedPoint && !selectedElement && !selectedRoad ? removeSelectedBuilding() : deleteSelectedMapItem()}><Trash2 size={17}/></button></div>}
      {admin && ['boundary', 'building', 'area', 'road', 'redraw-road', 'room', 'corridor', 'wall'].includes(tool) && <div className="fresh-drawing-actions"><button disabled={!draft.length} onClick={undoEdit}>Undo point</button><button onClick={tool === 'boundary' ? finishBoundary : tool === 'building' ? createBuilding : tool === 'area' ? finishArea : tool === 'road' || tool === 'redraw-road' ? finishRoad : finishFloorElement}>Finish drawing ({draft.length})</button></div>}
      <div className="fresh-breadcrumb"><button onClick={() => { setFloorId(''); setBuildingId(''); fitCampus(); }}>{currentCampusName}</button>{building && <> <span>›</span> <button onClick={() => setFloorId('')}>{building.name}</button></>}{currentFloor && <> <span>›</span> {currentFloor.name}</>}</div>
      {admin && <div className="fresh-history-controls" role="toolbar" aria-label="Edit history"><button onClick={undoEdit} disabled={!draft.length && (!!draftRedo.length || !campusHistory.past.length)}>Undo</button><button onClick={redoEdit} disabled={!draftRedo.length && (!!draft.length || !campusHistory.future.length)}>Redo</button><button onClick={saveCampus} disabled={!loaded || !dirty || saving || !!draft.length}>{saving ? 'Saving…' : 'Save'}</button></div>}
      <div className="fresh-controls"><button onClick={() => { setView3d(false); map.current?.easeTo({ pitch: 0, duration: 500 }); }} className={!view3d ? 'active' : ''}>2D</button><button onClick={() => { setView3d(true); map.current?.easeTo({ pitch: 50, duration: 500 }); }} className={view3d ? 'active' : ''}>3D</button></div>
      {admin && building && !floorId && (editingTransform || (editingVertices && heightSection)) && <div className="fresh-height-control"><label>{heightSection && editingVertices ? `${heightSection.name} height` : 'Building height'} <strong>{Math.round(heightSection && editingVertices ? heightSection.height : building.sections?.length ? Math.max(...building.sections.map(s => s.height)) : building.height)} m</strong><input aria-label={heightSection && editingVertices ? 'Adjust section height' : 'Adjust building height'} type="range" min="1" max="100" step="1" value={Math.min(100, heightSection && editingVertices ? heightSection.height : building.sections?.length ? Math.max(...building.sections.map(s => s.height)) : building.height)} onChange={e => { const nextHeight = Number(e.target.value); if (heightSection && editingVertices) { updateBuilding({ sections: building.sections!.map(section => section.id === heightSection.id ? { ...section, height: nextHeight } : section), heightEstimated: false, reviewStatus: 'draft' }); return; } const previousHeight = building.sections?.length ? Math.max(...building.sections.map(s => s.height)) : building.height; updateBuilding({ height: nextHeight, heightEstimated: false, reviewStatus: 'draft', ...(building.sections?.length ? { sections: building.sections.map(section => ({ ...section, height: Math.max(1, Math.min(500, section.height * nextHeight / previousHeight)) })) } : {}) }); }} /></label><small>{heightSection && editingVertices ? 'Drag section corners to adjust its footprint' : 'Drag center to move · drag corners to resize'}</small></div>}
      {building && <div className="fresh-floor-picker"><button className={!floorId ? 'active' : ''} onClick={() => setFloorId('')}><Building2 size={15} /> Outdoor</button>{floors.map(f => <button key={f.id} className={floorId === f.id ? 'active' : ''} onClick={() => setFloorId(f.id)}><Layers size={15} /> {f.name}</button>)}</div>}
      {!admin && <Minimap data={data} floorId={floorId} buildingId={buildingId} route={route} />}
      <div className="fresh-map-caption"><LocateFixed size={15} /> {currentFloor ? `${building?.name} · ${currentFloor.name}` : 'Campus map'} <Crosshair size={14} /></div>
      {floorId && view3d && <div className="fresh-cutaway-note">3D floor view · schematic walls</div>}
      {!floorId && <div className="fresh-preview-status"><button onClick={() => admin ? setShowEditorNearby(!showEditorNearby) : setShowNearby(!showNearby)}>{visibleNearby ? 'Hide nearby buildings' : 'Show nearby buildings'}</button>{visibleNearby && <> · {nearbyStatus === 'loading' ? 'Loading nearby buildings…' : nearbyStatus === 'ready' ? nearby.length ? 'Nearby buildings · unverified' : 'No footprints found here. Draw a building in the editor.' : nearbyStatus === 'zoom' ? 'Zoom in to see nearby buildings' : <>{nearbyError || 'Nearby buildings unavailable.'} <button onClick={() => { previewCell.current = ''; if (map.current) requestPreview.current(map.current); }}>Retry</button></>}</>}</div>}
      {(nearby.length > 0 || data.buildings.some(item => item.source?.startsWith('Overture Maps'))) && <div className="fresh-source-credit">Building data: <a href="https://overturemaps.org/" target="_blank" rel="noreferrer">Overture Maps Foundation</a> and <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></div>}
    </main>
    {roomEditorId && (() => { const room = data.elements?.find(item => item.id === roomEditorId && item.kind === 'room'); return room ? <RoomEditor key={room.id} room={room} doors={data.points.filter(point => point.kind === 'room-door' && roomForDoor(data, point)?.id === room.id)} onCancel={() => setRoomEditorId('')} onApply={interior => { setData(previous => ({ ...previous, elements: (previous.elements || []).map(item => item.id === room.id ? { ...item, interior } : item) })); setDirty(true); setRoomEditorId(''); setError('Room interior updated. Save campus to keep your changes.'); }} /> : null; })()}
  </div>;
}
