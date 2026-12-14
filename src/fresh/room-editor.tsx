import { useCallback, useMemo, useRef, useState, type SetStateAction, type PointerEvent as ReactPointerEvent } from 'react';
import type { FloorElement, Point, Position, RoomInteriorItem } from './model';
import { drawingPoints, type DrawingMode } from './drawing';
import { useHistory } from './history';

type Props = { room: FloorElement; doors: Point[]; onCancel: () => void; onApply: (items: RoomInteriorItem[]) => void };
type Mode = 'select' | 'wall' | 'path' | 'marker' | 'erase';
const makeId = () => crypto.randomUUID();
const inside = ([x, y]: Position, polygon: Position[]) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

export function RoomEditor({ room, doors, onCancel, onApply }: Props) {
  const itemHistory = useHistory<RoomInteriorItem[]>(useMemo(() => structuredClone(room.interior || []), []));
  const items = itemHistory.present, setItems = itemHistory.set;
  const [mode, setMode] = useState<Mode>('select');
  const [drawStyle, setDrawStyle] = useState<DrawingMode>('line');
  const [draft, setDraftRaw] = useState<Position[]>([]);
  const [draftRedo, setDraftRedo] = useState<Position[]>([]);
  const setDraft = useCallback((value: SetStateAction<Position[]>) => { setDraftRedo([]); setDraftRaw(value); }, []);
  const undo = () => { if (draft.length) { setDraftRedo(previous => [draft[draft.length - 1], ...previous]); setDraftRaw(previous => previous.slice(0, -1)); } else if (!draftRedo.length) { itemHistory.undo(); setSelected(''); } };
  const redo = () => { if (draftRedo.length) { setDraftRaw(previous => [...previous, draftRedo[0]]); setDraftRedo(previous => previous.slice(1)); } else if (!draft.length) itemHistory.redo(); };
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Position>([0, 0]);
  const [notice, setNotice] = useState('');
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef<{ id: string; index: number } | null>(null);
  const drawing = useRef(false);
  const strokeStart = useRef<Position | null>(null);
  const bounds = useMemo(() => {
    const xs = room.coordinates.map(p => p[0]), ys = room.coordinates.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const dx = maxX - minX, dy = maxY - minY;
    const width = dx * Math.cos((minY + maxY) / 2 * Math.PI / 180), height = dy;
    const longest = Math.max(width, height, 1e-12);
    return { minX, maxY, dx: dx || 1e-12, dy: dy || 1e-12, sx: 800 * width / longest, sy: 800 * height / longest };
  }, [room.coordinates]);
  const polygon = room.coordinates.map(([x, y]) => [(x - bounds.minX) / bounds.dx, (bounds.maxY - y) / bounds.dy] as Position);
  const toSvg = ([x, y]: Position): Position => [500 + (x - .5) * bounds.sx, 500 + (y - .5) * bounds.sy];
  const fromEvent = (event: ReactPointerEvent<SVGSVGElement>): Position | null => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix || !bounds.sx || !bounds.sy) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [(p.x - 500) / bounds.sx + .5, (p.y - 500) / bounds.sy + .5];
  };
  const valid = (p: Position) => p.every(n => n >= 0 && n <= 1) && inside(p, polygon);
  const snapPath = (p: Position): Position => {
    let result = p, closest = 16 / zoom;
    for (const item of items) if (item.kind === 'path') for (let i = 1; i < item.coordinates.length; i++) {
      const a = item.coordinates[i - 1], b = item.coordinates[i];
      const dx = (b[0] - a[0]) * bounds.sx, dy = (b[1] - a[1]) * bounds.sy;
      const px = (p[0] - a[0]) * bounds.sx, py = (p[1] - a[1]) * bounds.sy;
      const denom = dx * dx + dy * dy; if (!denom) continue;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / denom));
      const metres = Math.hypot(px - t * dx, py - t * dy);
      if (metres < closest) { closest = metres; result = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    }
    return result;
  };
  const wallInside = (points: Position[]) => points.slice(1).every((end, i) => Array.from({ length: 21 }, (_, k) => { const t = k / 20, start = points[i]; return valid([start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]); }).every(Boolean));
  const selectedItem = items.find(item => item.id === selected);
  const path = (points: Position[]) => points.map(p => toSvg(p).join(',')).join(' ');
  const choose = (next: Mode) => { setMode(next); setDraft([]); setSelected(''); setNotice(''); };
  const pointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || dragging.current) return;
    const p = fromEvent(event);
    if (!p || !valid(p)) { if (mode !== 'select') setNotice('Place the point inside the room.'); return; }
    if (mode === 'marker') {
      const label = name.trim(); if (!label) { setNotice('Enter a name for this place first.'); return; }
      const id = makeId(); setItems(previous => [...previous, { id, kind: 'marker', name: label, coordinates: [p] }]); setSelected(id); setName(''); setMode('select'); setNotice('Place added. Drag it to move it.');
    } else if (mode === 'wall' || mode === 'path') {
      drawing.current = true; svg.current?.setPointerCapture(event.pointerId);
      strokeStart.current = p;
      const next = mode === 'path' && (drawStyle !== 'curve' || draft.length !== 1) ? snapPath(p) : p;
      setDraft(previous => previous.length >= (drawStyle === 'curve' ? 3 : 500) ? previous : [...previous, next]); setNotice('');
    }
    else setSelected('');
  };
  const startDrag = (event: ReactPointerEvent<SVGCircleElement>, id: string, index: number) => {
    if (mode !== 'select') return;
    event.stopPropagation(); setSelected(id); dragging.current = { id, index }; svg.current?.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragging.current, p = fromEvent(event);
    if (!p || !valid(p)) return;
    if (drawing.current && drawStyle === 'pencil' && (mode === 'wall' || mode === 'path')) { setDraft(previous => previous.length < 500 && (!previous.length || Math.hypot((p[0]-previous[previous.length-1][0])*bounds.sx,(p[1]-previous[previous.length-1][1])*bounds.sy) > 4/zoom) ? [...previous,p] : previous); return; }
    if (!drag) return;
    setItems(previous => previous.map(item => { if (item.id !== drag.id) return item; const coordinates = item.coordinates.map((point, i) => i === drag.index ? p : point); return item.kind === 'wall' && !wallInside(coordinates) ? item : { ...item, coordinates }; }));
  };
  const pointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const end = fromEvent(event), start = strokeStart.current;
    if (drawing.current && drawStyle === 'line' && start && end && valid(end) && Math.hypot((end[0]-start[0])*bounds.sx,(end[1]-start[1])*bounds.sy) > 4/zoom) setDraft(previous => previous.length < 500 ? [...previous, mode === 'path' ? snapPath(end) : end] : previous);
    dragging.current = null; drawing.current = false; strokeStart.current = null;
  };
  const finishLine = () => {
    let coordinates = drawingPoints(drawStyle, draft);
    if (coordinates.length < 2) { setNotice(drawStyle === 'curve' ? 'Add a start, control point and end.' : 'Add at least two points.'); return; }
    if (mode === 'path') coordinates = coordinates.map((point, i) => i === 0 || i === coordinates.length - 1 ? snapPath(point) : point);
    // Test intermediate positions too, so a wall cannot shortcut outside a concave room.
    if (!wallInside(coordinates)) { setNotice('The line must stay inside the room. Add points around the room outline.'); return; }
    const kind = mode === 'path' ? 'path' : 'wall';
    const id = makeId(); setItems(previous => [...previous, { id, kind, name: name.trim() || (kind === 'path' ? 'Room path' : 'Interior wall'), coordinates }]); setSelected(id); setDraft([]); setName(''); setMode('select'); setNotice(`${kind === 'path' ? 'Path' : 'Wall'} added. Select it to edit its corners.`);
  };
  const size = 1000 / zoom, origin = (1000 - size) / 2;
  return <div className="room-modal-backdrop"><section className="room-modal" role="dialog" aria-modal="true" aria-label={`Edit ${room.name}`}>
    <header><div><strong>Edit room · {room.name}</strong><p>Draw interior walls and mark places inside this room.</p></div><div><button onClick={undo} disabled={!draft.length && (!!draftRedo.length || !itemHistory.past.length)}>Undo</button><button onClick={redo} disabled={!draftRedo.length && (!!draft.length || !itemHistory.future.length)}>Redo</button><button onClick={onCancel} aria-label="Close room editor">×</button></div></header>
    <div className="room-editor-body"><div className="room-canvas-wrap"><div className="room-canvas-controls"><button onClick={() => setZoom(z => Math.min(5, z * 1.3))}>Zoom in</button><button onClick={() => setZoom(z => Math.max(1, z / 1.3))}>Zoom out</button><button onClick={() => { setZoom(1); setPan([0,0]); }}>Fit room</button><button aria-label="Pan left" onClick={() => setPan(([x,y]) => [x - size / 4,y])}>←</button><button aria-label="Pan right" onClick={() => setPan(([x,y]) => [x + size / 4,y])}>→</button><button aria-label="Pan up" onClick={() => setPan(([x,y]) => [x,y - size / 4])}>↑</button><button aria-label="Pan down" onClick={() => setPan(([x,y]) => [x,y + size / 4])}>↓</button></div>
      <svg ref={svg} className="room-canvas" role="img" aria-label="Room editing canvas" viewBox={`${origin + pan[0]} ${origin + pan[1]} ${size} ${size}`} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { dragging.current = null; drawing.current = false; strokeStart.current = null; }}>
        <polygon points={path(polygon)} fill="#e5f4ef" stroke="#348e76" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        {doors.map(door => { const [cx,cy] = toSvg([(door.coordinates[0] - bounds.minX) / bounds.dx, (bounds.maxY - door.coordinates[1]) / bounds.dy]); return <g key={door.id}><circle cx={cx} cy={cy} r={9 / zoom} fill="#a855f7" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none"/><text x={cx + 12/zoom} y={cy} fontSize={16/zoom} fill="#663399" pointerEvents="none">Room door</text></g>; })}
        {items.map(item => item.kind !== 'marker' ? <g key={item.id}><polyline points={path(item.coordinates)} fill="none" stroke={selected === item.id ? '#2563eb' : item.kind === 'path' ? '#91a9ba' : '#526b82'} strokeWidth="6" vectorEffect="non-scaling-stroke" onPointerDown={event => { if (mode === 'select' || mode === 'erase') { event.stopPropagation(); if (mode === 'erase') setItems(previous => previous.filter(entry => entry.id !== item.id)); else setSelected(item.id); } }} />{selected === item.id && item.coordinates.map((p, i) => { const [cx,cy] = toSvg(p); return <circle key={i} cx={cx} cy={cy} r={8 / zoom} fill="#2563eb" onPointerDown={event => startDrag(event, item.id, i)} />; })}</g> : <g key={item.id}>{(() => { const [cx,cy] = toSvg(item.coordinates[0]); return <><circle cx={cx} cy={cy} r={10 / zoom} fill={selected === item.id ? '#2563eb' : '#e74c8b'} stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" onPointerDown={event => { if (mode === 'erase') { event.stopPropagation(); setItems(previous => previous.filter(entry => entry.id !== item.id)); } else startDrag(event, item.id, 0); }} /><text x={cx + 14 / zoom} y={cy + 4 / zoom} fontSize={18 / zoom} fill="#243b53" pointerEvents="none">{item.name}</text></>; })()}</g>)}
        {draft.length > 0 && <><polyline points={path(draft)} fill="none" stroke="#2563eb" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeDasharray="6 4" />{draft.map((p,i) => { const [cx,cy] = toSvg(p); return <circle key={i} cx={cx} cy={cy} r={6 / zoom} fill="#2563eb" />; })}</>}
      </svg></div><aside className="room-tools"><div className="room-mode-buttons"><button className={mode === 'select' ? 'active' : ''} onClick={() => choose('select')}>Select / move</button><button className={mode === 'wall' ? 'active' : ''} onClick={() => choose('wall')}>Draw wall</button><button className={mode === 'path' ? 'active' : ''} onClick={() => choose('path')}>Draw path</button><button className={mode === 'marker' ? 'active' : ''} onClick={() => choose('marker')}>Mark place</button><button className={mode === 'erase' ? 'active' : ''} onClick={() => choose('erase')}>Eraser</button><button disabled={!selected} onClick={() => { setItems(previous => previous.filter(item => item.id !== selected)); setSelected(''); }}>Delete</button></div>
      {(mode === 'wall' || mode === 'path') && <div className="room-mode-buttons" aria-label="Drawing style">{([['pencil','Pencil'],['line','Straight line'],['curve','Curve']] as const).map(([style,label]) => <button key={style} className={drawStyle === style ? 'active' : ''} onClick={() => { setDrawStyle(style); setDraft([]); }}>{label}</button>)}</div>}
      {mode === 'erase' && <p className="fresh-hint">Click an interior item to erase it.</p>}
      {['wall','path','marker'].includes(mode) && <label className="fresh-label">{mode === 'wall' ? 'WALL NAME (OPTIONAL)' : mode === 'path' ? 'PATH NAME (OPTIONAL)' : 'PLACE NAME'}<input value={name} onChange={e => setName(e.target.value)} placeholder={mode === 'marker' ? 'e.g. HOD cabin or staff place' : mode === 'path' ? 'Room path' : 'Interior wall'} /></label>}
      {(mode === 'wall' || mode === 'path') && <><p className="fresh-hint">{drawStyle === 'pencil' ? 'Hold and drag, or click points.' : drawStyle === 'curve' ? 'Click start, control point and end.' : 'Click each corner.'} {mode === 'path' ? 'Start or end near a room door, marker or existing path to connect.' : ''}</p><div className="fresh-row"><button className="fresh-small" onClick={undo} disabled={!draft.length}>Undo point</button><button className="fresh-small" onClick={finishLine}>Finish {mode} ({draft.length})</button></div></>}
      {mode === 'marker' && <p className="fresh-hint">Click inside the room to place the named marker.</p>}
      {selectedItem && <><label className="fresh-label">SELECTED {selectedItem.kind.toUpperCase()}<input value={selectedItem.name} onChange={e => { const value = e.target.value; setItems(previous => previous.map(item => item.id === selected ? { ...item, name: value } : item)); }} /></label><p className="fresh-hint">Drag the {selectedItem.kind !== 'marker' ? 'blue corner handles' : 'marker'} to move it.</p><button className="fresh-small" onClick={() => { setItems(previous => previous.filter(item => item.id !== selected)); setSelected(''); }}>Delete selected</button></>}
      <p className="fresh-section">ROOM CONTENTS</p><div className="room-items">{items.map(item => <button key={item.id} onClick={() => { setSelected(item.id); setMode('select'); }}>{item.name} · {item.kind}</button>)}{!items.length && <p className="fresh-hint">No interior items yet.</p>}</div>{notice && <p className="fresh-alert">{notice}</p>}</aside></div>
    <footer><span>Room paths connect through the room door. Walls are visual references.</span><button className="fresh-small" onClick={onCancel}>Cancel</button><button className="fresh-primary" onClick={() => { if (items.some(item => !item.name.trim())) { setNotice('Give each interior item a name.'); return; } if (draft.length) { setNotice('Finish or undo the line before applying.'); return; } onApply(items); }}>Apply room changes</button></footer>
  </section></div>;
}
