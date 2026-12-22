import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Eye, EyeOff, LayoutGrid, Ruler } from 'lucide-react';
import { formatDistanceInUnit } from '../engine/blueprintAnalyzer';
import { StudioMaterialLibrary } from '../engine/materials';
import { buildElementMesh, disposeGroupGeometries } from '../engine/meshFactory';
import type {
  BlueprintRoom,
  BlueprintScaleUnit,
  BlueprintWallSegment,
  BuildingElement,
} from '../types/studio';

export type PreviewCameraView = 'orbit' | 'top' | 'front' | 'back' | 'left' | 'right' | 'interior';

interface BlueprintPreview3DLabels {
  viewOrbit?: string;
  viewTop?: string;
  viewFront?: string;
  viewBack?: string;
  viewLeft?: string;
  viewRight?: string;
  viewSide?: string;
  viewInterior?: string;
  toggleWalls?: string;
  toggleCeilings?: string;
  toggleDimensions?: string;
  separateRooms?: string;
}

interface BlueprintPreview3DProps {
  elements: BuildingElement[];
  rooms?: BlueprintRoom[];
  walls?: BlueprintWallSegment[];
  boundsPx?: { x: number; y: number; width: number; height: number };
  metersPerPixel?: number;
  unit?: BlueprintScaleUnit;
  selectedRoomId?: string | null;
  onSelectRoom?: (roomId: string | null) => void;
  heightClass?: string;
  emptyLabel?: string;
  showControls?: boolean;
  labels?: BlueprintPreview3DLabels;
}

interface ProjectedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  kind: 'room' | 'wall';
  roomId?: string;
  selected?: boolean;
}

/**
 * Interactive live Three.js preview for the Blueprint-to-3D reconstruction engine.
 * Supports 360° orbit/zoom/pan, all facade presets (Front/Back/Left/Right/Top/Interior),
 * Wall & Ceiling visibility toggles, Separated Rooms mode, projected true dimensions,
 * and clickable room selection synced with the 2D Blueprint Editor.
 */
export function BlueprintPreview3D({
  elements,
  rooms = [],
  walls = [],
  boundsPx,
  metersPerPixel = 0.02,
  unit = 'm',
  selectedRoomId = null,
  onSelectRoom,
  heightClass = 'h-72 sm:h-80',
  emptyLabel = 'No geometry yet',
  showControls = true,
  labels,
}: BlueprintPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const roomGroupRef = useRef<THREE.Group | null>(null);
  const matsRef = useRef<StudioMaterialLibrary | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boundsRef = useRef<THREE.Box3>(new THREE.Box3());
  const onSelectRoomRef = useRef(onSelectRoom);
  onSelectRoomRef.current = onSelectRoom;

  const [webglError, setWebglError] = useState(false);
  const [cameraView, setCameraView] = useState<PreviewCameraView>('orbit');
  const [showWalls, setShowWalls] = useState(true);
  const [showCeilings, setShowCeilings] = useState(true);
  const [showDimensions, setShowDimensions] = useState(false);
  const [separateRooms, setSeparateRooms] = useState(false);
  const [projectedLabels, setProjectedLabels] = useState<ProjectedLabel[]>([]);

  const labelAnchorsRef = useRef<
    Array<{ id: string; text: string; pos: THREE.Vector3; kind: 'room' | 'wall'; roomId?: string; selected?: boolean }>
  >([]);
  const showDimsRef = useRef(showDimensions || separateRooms);
  showDimsRef.current = showDimensions || separateRooms;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    } catch {
      setWebglError(true);
      return;
    }

    const w = Math.max(200, container.clientWidth);
    const h = Math.max(180, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#EEF4FA');

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.15, 240);
    camera.position.set(14, 11, 16);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 0.8;
    controls.maxDistance = 85;
    controls.target.set(0, 1.4, 0);
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight(0xf8fbff, 0xcbd5e1, 1.05));
    const sun = new THREE.DirectionalLight(0xfffcf5, 1.25);
    sun.position.set(18, 28, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    scene.add(new THREE.GridHelper(48, 48, 0x94a3b8, 0xdbe5f0));

    const group = new THREE.Group();
    scene.add(group);
    groupRef.current = group;

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);
    roomGroupRef.current = roomGroup;

    const mats = new StudioMaterialLibrary();
    matsRef.current = mats;

    // Click raycasting on room floor overlays
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!onSelectRoomRef.current) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(roomGroup.children, true);
      if (hits.length > 0) {
        const rid = hits[0].object.userData.roomId as string | undefined;
        if (rid) onSelectRoomRef.current(rid);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    let frameCount = 0;
    const tmpV = new THREE.Vector3();
    const renderLoop = () => {
      rafId = requestAnimationFrame(renderLoop);
      controls.update();
      renderer.render(scene, camera);

      if (showDimsRef.current && frameCount % 3 === 0) {
        const cw = renderer.domElement.clientWidth;
        const ch = renderer.domElement.clientHeight;
        const next: ProjectedLabel[] = [];
        for (const a of labelAnchorsRef.current) {
          tmpV.copy(a.pos).project(camera);
          if (tmpV.z >= -1 && tmpV.z <= 1) {
            const sx = (tmpV.x * 0.5 + 0.5) * cw;
            const sy = (-tmpV.y * 0.5 + 0.5) * ch;
            if (sx >= 8 && sx <= cw - 8 && sy >= 8 && sy <= ch - 8) {
              next.push({ id: a.id, text: a.text, x: sx, y: sy, kind: a.kind, roomId: a.roomId, selected: a.selected });
            }
          }
        }
        setProjectedLabels(next);
      }
      frameCount++;
    };
    renderLoop();

    const onResize = () => {
      if (!container) return;
      const nw = Math.max(200, container.clientWidth);
      const nh = Math.max(180, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      if (groupRef.current) disposeGroupGeometries(groupRef.current);
      if (roomGroupRef.current) disposeGroupGeometries(roomGroupRef.current);
      mats.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Build structural/architectural meshes with live Walls & Ceiling visibility toggles
  useEffect(() => {
    const group = groupRef.current;
    const mats = matsRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!group || !mats) return;

    disposeGroupGeometries(group);
    while (group.children.length > 0) group.remove(group.children[0]);

    for (const el of elements) {
      if (separateRooms && (el.category === 'roofs' || el.metadata?.blueprintSegmentRole === 'ceiling' || el.category === 'walls' || el.category === 'openings')) continue;
      if (!showWalls && (el.category === 'walls' || el.category === 'openings')) continue;
      if (!showCeilings && (el.category === 'roofs' || el.metadata?.blueprintSegmentRole === 'ceiling')) continue;
      try {
        const mesh = buildElementMesh(el, mats);
        mesh.position.set(el.position.x, el.position.y, el.position.z);
        mesh.rotation.set(el.rotation.x, el.rotation.y, el.rotation.z);
        group.add(mesh);
      } catch {
        // Skip malformed element safely
      }
    }

    if (elements.length > 0) {
      const box = new THREE.Box3().setFromObject(group);
      if (!box.isEmpty()) {
        boundsRef.current.copy(box);
        if (camera && controls && cameraView === 'orbit') {
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const radius = Math.max(6, Math.hypot(size.x, size.z) * 0.72, size.y * 1.4);
          if (camera.position.distanceTo(center) < 2 || camera.position.distanceTo(center) > radius * 4) {
            controls.target.copy(center);
            camera.position.set(center.x + radius * 1.15, center.y + radius * 0.9, center.z + radius * 1.25);
            controls.update();
          }
        }
      }
    }
  }, [elements, showWalls, showCeilings, separateRooms, cameraView]);

  // Build interactive room floor pads + projected dimension anchors
  useEffect(() => {
    const roomGroup = roomGroupRef.current;
    if (!roomGroup) return;

    disposeGroupGeometries(roomGroup);
    while (roomGroup.children.length > 0) roomGroup.remove(roomGroup.children[0]);

    const anchors: typeof labelAnchorsRef.current = [];
    if (!boundsPx || rooms.length === 0) {
      if (boundsPx) {
        const cxPx = boundsPx.x + boundsPx.width / 2;
        const cyPx = boundsPx.y + boundsPx.height / 2;
        for (const w of walls.slice(0, 24)) {
          const lenM = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) * metersPerPixel;
          if (lenM < 0.8) continue;
          const mx = ((w.x1 + w.x2) / 2 - cxPx) * metersPerPixel;
          const mz = ((w.y1 + w.y2) / 2 - cyPx) * metersPerPixel;
          anchors.push({
            id: `wl_${w.id}`,
            text: formatDistanceInUnit(lenM, unit),
            pos: new THREE.Vector3(mx, 3.15, mz),
            kind: 'wall',
          });
        }
      }
      labelAnchorsRef.current = anchors;
      if (!showDimensions) setProjectedLabels([]);
      return;
    }

    const cxPx = boundsPx.x + boundsPx.width / 2;
    const cyPx = boundsPx.y + boundsPx.height / 2;
    const roomPalette: Record<string, number> = {
      living: 0x3b82f6,
      majlis: 0x6366f1,
      bedroom: 0x10b981,
      kitchen: 0xf59e0b,
      bathroom: 0x06b6d4,
      corridor: 0x64748b,
      entrance: 0x8b5cf6,
      stair_hall: 0x475569,
      storage: 0x94a3b8,
      room: 0x10b981,
    };

    for (const rm of rooms) {
      const isSel = rm.id === selectedRoomId;
      const color = isSel ? 0x2563eb : (roomPalette[rm.kind || 'room'] ?? 0x10b981);
      const rcx = (rm.x + rm.widthPx / 2 - cxPx) * metersPerPixel;
      const rcz = (rm.y + rm.heightPx / 2 - cyPx) * metersPerPixel;
      const explodeOffsetX = separateRooms ? rcx * 0.42 : 0;
      const explodeOffsetZ = separateRooms ? rcz * 0.42 : 0;

      if (separateRooms) {
        const rw = Math.max(0.6, rm.widthPx * metersPerPixel * 0.94);
        const rd = Math.max(0.6, rm.heightPx * metersPerPixel * 0.94);
        const blockH = isSel ? 1.55 : 1.15;
        const boxGeo = new THREE.BoxGeometry(rw, blockH, rd);
        const boxMat = new THREE.MeshStandardMaterial({
          color,
          transparent: true,
          opacity: isSel ? 0.85 : 0.62,
          roughness: 0.55,
        });
        const block = new THREE.Mesh(boxGeo, boxMat);
        block.position.set(rcx + explodeOffsetX, blockH / 2 + 0.18, rcz + explodeOffsetZ);
        block.userData.roomId = rm.id;
        roomGroup.add(block);

        const edgeGeo = new THREE.EdgesGeometry(boxGeo);
        const edgeLine = new THREE.LineSegments(
          edgeGeo,
          new THREE.LineBasicMaterial({ color: isSel ? 0x1e3a8a : 0x0f172a }),
        );
        edgeLine.position.copy(block.position);
        roomGroup.add(edgeLine);
      } else {
        let mesh: THREE.Mesh;
        if (rm.polygon && rm.polygon.length >= 3) {
          const shape = new THREE.Shape();
          rm.polygon.forEach((p, idx) => {
            const wx = (p.x - cxPx) * metersPerPixel;
            const wz = (p.y - cyPx) * metersPerPixel;
            if (idx === 0) shape.moveTo(wx, -wz);
            else shape.lineTo(wx, -wz);
          });
          shape.closePath();
          const geo = new THREE.ShapeGeometry(shape);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshStandardMaterial({
            color,
            transparent: true,
            opacity: isSel ? 0.42 : 0.18,
            roughness: 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          mesh = new THREE.Mesh(geo, mat);
          mesh.position.y = isSel ? 0.045 : 0.025;
        } else {
          const rw = Math.max(0.4, rm.widthPx * metersPerPixel);
          const rd = Math.max(0.4, rm.heightPx * metersPerPixel);
          const geo = new THREE.PlaneGeometry(rw, rd);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshStandardMaterial({
            color,
            transparent: true,
            opacity: isSel ? 0.42 : 0.18,
            roughness: 0.9,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(rcx, isSel ? 0.045 : 0.025, rcz);
        }
        mesh.userData.roomId = rm.id;
        roomGroup.add(mesh);
      }

      const areaM2 = rm.areaPx * metersPerPixel * metersPerPixel;
      anchors.push({
        id: `rm_${rm.id}`,
        text: `${rm.label} · ${areaM2.toFixed(1)} m²`,
        pos: new THREE.Vector3(rcx + explodeOffsetX, separateRooms ? 1.85 : 0.35, rcz + explodeOffsetZ),
        kind: 'room',
        roomId: rm.id,
        selected: isSel,
      });
    }

    for (const w of walls.slice(0, 20)) {
      if (separateRooms) continue;
      const lenM = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) * metersPerPixel;
      if (lenM < 1.2) continue;
      const mx = ((w.x1 + w.x2) / 2 - cxPx) * metersPerPixel;
      const mz = ((w.y1 + w.y2) / 2 - cyPx) * metersPerPixel;
      anchors.push({
        id: `wl_${w.id}`,
        text: formatDistanceInUnit(lenM, unit),
        pos: new THREE.Vector3(mx, 3.18, mz),
        kind: 'wall',
      });
    }

    labelAnchorsRef.current = anchors;
    if (!showDimensions && !separateRooms) setProjectedLabels([]);
  }, [rooms, walls, boundsPx, metersPerPixel, unit, selectedRoomId, showDimensions, separateRooms]);

  function applyCameraPreset(view: PreviewCameraView) {
    setCameraView(view);
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const box = boundsRef.current;
    const center = box.isEmpty() ? new THREE.Vector3(0, 1.4, 0) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? new THREE.Vector3(10, 3, 8) : box.getSize(new THREE.Vector3());
    const radius = Math.max(7, Math.hypot(size.x, size.z) * 0.78, size.y * 1.4);

    if (view === 'orbit') {
      controls.target.copy(center);
      camera.position.set(center.x + radius * 1.05, center.y + radius * 0.85, center.z + radius * 1.15);
    } else if (view === 'top') {
      controls.target.copy(center);
      camera.position.set(center.x, Math.max(size.x, size.z) * 1.45 + 6, center.z + 0.01);
    } else if (view === 'front') {
      controls.target.copy(center);
      camera.position.set(center.x, center.y + 0.6, center.z + radius * 1.5);
    } else if (view === 'back') {
      controls.target.copy(center);
      camera.position.set(center.x, center.y + 0.6, center.z - radius * 1.5);
    } else if (view === 'left') {
      controls.target.copy(center);
      camera.position.set(center.x - radius * 1.5, center.y + 0.6, center.z);
    } else if (view === 'right') {
      controls.target.copy(center);
      camera.position.set(center.x + radius * 1.5, center.y + 0.6, center.z);
    } else if (view === 'interior') {
      // Pick the selected room (or largest room) and stand near one open corner looking diagonally across
      const activeRoom =
        rooms.find((r) => r.id === selectedRoomId) ||
        [...rooms].sort((a, b) => b.areaPx - a.areaPx)[0];
      if (activeRoom && boundsPx) {
        const cxPx = boundsPx.x + boundsPx.width / 2;
        const cyPx = boundsPx.y + boundsPx.height / 2;
        const rxMin = (activeRoom.x - cxPx) * metersPerPixel;
        const rxMax = (activeRoom.x + activeRoom.widthPx - cxPx) * metersPerPixel;
        const rzMin = (activeRoom.y - cyPx) * metersPerPixel;
        const rzMax = (activeRoom.y + activeRoom.heightPx - cyPx) * metersPerPixel;
        const insetX = Math.min(0.95, Math.max(0.45, (rxMax - rxMin) * 0.22));
        const insetZ = Math.min(0.95, Math.max(0.45, (rzMax - rzMin) * 0.22));
        camera.position.set(rxMin + insetX, 1.55, rzMax - insetZ);
        controls.target.set(rxMax - insetX * 0.6, 1.35, rzMin + insetZ * 0.6);
      } else {
        camera.position.set(center.x - size.x * 0.3, 1.55, center.z + size.z * 0.3);
        controls.target.set(center.x + size.x * 0.25, 1.35, center.z - size.z * 0.25);
      }
    }
    controls.update();
  }

  if (webglError) {
    return (
      <div className={`${heightClass} rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-600 dark:text-slate-300 px-4 text-center`}>
        3D preview unavailable in this browser context.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {showControls && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            {([
              ['orbit', labels?.viewOrbit || '3D'],
              ['top', labels?.viewTop || 'Top'],
              ['front', labels?.viewFront || 'Front'],
              ['back', labels?.viewBack || 'Back'],
              ['left', labels?.viewLeft || 'Left'],
              ['right', labels?.viewRight || 'Right'],
              ['interior', labels?.viewInterior || 'Interior'],
            ] as const).map(([v, txt]) => (
              <button
                key={v}
                type="button"
                data-testid={`preview3d-cam-${v}`}
                onClick={() => applyCameraPreset(v)}
                className={`min-h-7 px-2 rounded font-medium whitespace-nowrap ${
                  cameraView === v
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {txt}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="preview3d-toggle-walls"
              onClick={() => setShowWalls((v) => !v)}
              className={`min-h-7 px-2 rounded border font-medium flex items-center gap-1 ${
                showWalls
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-500'
              }`}
            >
              {showWalls ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>{labels?.toggleWalls || 'Walls'}</span>
            </button>
            <button
              type="button"
              data-testid="preview3d-toggle-ceiling"
              onClick={() => setShowCeilings((v) => !v)}
              className={`min-h-7 px-2 rounded border font-medium flex items-center gap-1 ${
                showCeilings
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-500'
              }`}
            >
              {showCeilings ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              <span>{labels?.toggleCeilings || 'Ceiling'}</span>
            </button>
            {rooms.length > 0 && (
              <button
                type="button"
                data-testid="preview3d-toggle-separate-rooms"
                onClick={() => {
                  setSeparateRooms((v) => {
                    if (!v) applyCameraPreset('orbit');
                    return !v;
                  });
                }}
                className={`min-h-7 px-2 rounded border font-medium flex items-center gap-1 ${
                  separateRooms
                    ? 'border-purple-400 bg-purple-600 text-white'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>{labels?.separateRooms || 'Rooms Split'}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="preview3d-toggle-dims"
              onClick={() => {
                setShowDimensions((v) => {
                  if (v && !separateRooms) setProjectedLabels([]);
                  return !v;
                });
              }}
              className={`min-h-7 px-2 rounded border font-medium flex items-center gap-1 ${
                showDimensions
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Ruler className="w-3 h-3" />
              <span>{labels?.toggleDimensions || 'Dimensions'}</span>
            </button>
          </div>
        </div>
      )}

      <div className={`relative w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100`}>
        <div ref={containerRef} className="w-full h-full" />

        {/* Projected 3D real dimensions & clickable room tags */}
        {(showDimensions || separateRooms) && projectedLabels.map((lbl) => (
          <button
            key={lbl.id}
            type="button"
            disabled={!lbl.roomId}
            onClick={() => {
              if (lbl.roomId && onSelectRoom) onSelectRoom(lbl.roomId);
            }}
            style={{ left: `${lbl.x}px`, top: `${lbl.y}px` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded font-mono text-[10px] whitespace-nowrap shadow-sm border ${
              lbl.kind === 'room'
                ? lbl.selected
                  ? 'bg-blue-600 text-white border-blue-700 cursor-pointer'
                  : 'bg-white/95 text-emerald-800 border-emerald-300 cursor-pointer hover:bg-emerald-50'
                : 'bg-slate-900/80 text-white border-slate-700 pointer-events-none'
            }`}
          >
            {lbl.text}
          </button>
        ))}

        {elements.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/70 text-xs font-medium text-slate-600">
            {emptyLabel}
          </div>
        )}
      </div>
    </div>
  );
}
