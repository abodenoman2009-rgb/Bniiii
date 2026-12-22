import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getComponentSpec } from '../data/catalog';
import { computeSmartPlacement, formatLength, snapValue } from '../engine/geometryMath';
import { StudioMaterialLibrary } from '../engine/materials';
import { buildElementMesh, disposeGroupGeometries } from '../engine/meshFactory';
import type {
  BuildingElement,
  CameraPreset,
  ElementType,
  FloorLevel,
  LandConfig,
  StudioSettings,
  TransformTool,
} from '../types/studio';

export interface Viewport3DHandle {
  captureSnapshot: () => string | undefined;
  setCameraPreset: (preset: CameraPreset) => void;
  resetCamera: () => void;
}

interface Viewport3DProps {
  elements: BuildingElement[];
  floors: FloorLevel[];
  activeFloorId: string;
  land: LandConfig;
  selectedIds: string[];
  tool: TransformTool;
  pendingPlacementType: ElementType | null;
  cameraPreset: CameraPreset;
  settings: StudioSettings;
  onSelect: (ids: string[]) => void;
  onUpdateElement: (id: string, patch: Partial<BuildingElement>, recordHistory?: boolean) => void;
  onPlaceElement: (type: ElementType, position: { x: number; y: number; z: number }) => void;
  onCancelPlacement: () => void;
  onCameraPresetHandled?: () => void;
}

const _vec3 = new THREE.Vector3();
const _targetVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    elements,
    floors,
    activeFloorId,
    land,
    selectedIds,
    tool,
    pendingPlacementType,
    cameraPreset,
    settings,
    onSelect,
    onUpdateElement,
    onPlaceElement,
    onCancelPlacement,
    onCameraPresetHandled,
  },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Store live props inside refs so the WebGL scene mounts ONCE without teardown
  const propsRef = useRef({
    elements,
    floors,
    activeFloorId,
    land,
    selectedIds,
    tool,
    pendingPlacementType,
    settings,
    onSelect,
    onUpdateElement,
    onPlaceElement,
    onCancelPlacement,
    onCameraPresetHandled,
  });
  propsRef.current = {
    elements,
    floors,
    activeFloorId,
    land,
    selectedIds,
    tool,
    pendingPlacementType,
    settings,
    onSelect,
    onUpdateElement,
    onPlaceElement,
    onCancelPlacement,
    onCameraPresetHandled,
  };

  // Internal imperative bridges updated inside useEffect([])
  const engineRef = useRef<{
    syncScene: () => void;
    syncEnvironment: () => void;
    syncSelection: () => void;
    syncGhost: () => void;
    applyCameraPreset: (preset: CameraPreset, instant?: boolean) => void;
    captureSnapshot: () => string | undefined;
    requestRender: () => void;
  } | null>(null);

  useImperativeHandle(ref, () => ({
    captureSnapshot: () => engineRef.current?.captureSnapshot(),
    setCameraPreset: (preset: CameraPreset) => engineRef.current?.applyCameraPreset(preset, false),
    resetCamera: () => engineRef.current?.applyCameraPreset('perspective', false),
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }
    setWebglUnavailable(false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl && propsRef.current.settings.showShadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'w-full h-full block touch-canvas';
    renderer.domElement.setAttribute('data-testid', 'viewport-3d-canvas');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.15, 280);
    camera.position.set(18, 13, 21);

    // Three-point warm/cool architectural daylight rig
    const hemiLight = new THREE.HemisphereLight('#DBEAFE', '#94A3B8', 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#FFF7ED', 1.65);
    sunLight.position.set(22, 34, 18);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 90;
    const d = 24;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.03;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#BFDBFE', 0.55);
    rimLight.position.set(-20, 14, -22);
    scene.add(rimLight);

    // Extended outdoor terrain plane (avoids floating void)
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#DFE5EC',
      roughness: 0.96,
      metalness: 0.0,
    });
    const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.025;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    // Subtle soft ground pad for building plot
    const plotPadMat = new THREE.MeshStandardMaterial({
      color: '#E8EDF2',
      roughness: 0.94,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plotPad = new THREE.Mesh(new THREE.PlaneGeometry(22, 18), plotPadMat);
    plotPad.rotation.x = -Math.PI / 2;
    plotPad.position.y = -0.01;
    plotPad.receiveShadow = true;
    scene.add(plotPad);

    const gridHelper = new THREE.GridHelper(60, 60, '#94A3B8', '#CBD5E1');
    gridHelper.position.y = 0.004;
    scene.add(gridHelper);

    const boundaryGroup = new THREE.Group();
    scene.add(boundaryGroup);

    const elementsGroup = new THREE.Group();
    scene.add(elementsGroup);

    const selectionHelpersGroup = new THREE.Group();
    scene.add(selectionHelpersGroup);

    const ghostGroup = new THREE.Group();
    ghostGroup.visible = false;
    scene.add(ghostGroup);

    const matLib = new StudioMaterialLibrary(
      renderer.capabilities.getMaxAnisotropy(),
      isSoftwareGl,
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 2.0;
    controls.maxDistance = 110;
    controls.target.set(0, 2.5, 0);
    controls.update();

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.85);
    const tcHelper = transformControls.getHelper();
    scene.add(tcHelper);

    const meshMap = new Map<string, { group: THREE.Group; signature: string }>();

    // Smooth camera preset transition state
    let camTransition: {
      pos: THREE.Vector3;
      target: THREE.Vector3;
    } | null = null;

    // First-person walkthrough state
    let walkActive = false;
    let walkYaw = 0;
    let walkPitch = 0;
    let isWalkDragging = false;
    let lastWalkX = 0;
    let lastWalkY = 0;
    const keysPressed = new Set<string>();

    // Render-on-demand scheduler with software-WebGL afterDraw pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function updateSelectedLabel() {
      const labelEl = labelRef.current;
      if (!labelEl) return;
      const { selectedIds: sIds, elements: els, settings: st } = propsRef.current;
      if (!st.showDimensions || sIds.length !== 1 || walkActive) {
        labelEl.style.display = 'none';
        return;
      }
      const el = els.find((item) => item.id === sIds[0]);
      if (!el || el.hidden) {
        labelEl.style.display = 'none';
        return;
      }
      _vec3.set(el.position.x, el.position.y + el.dimensions.height + 0.45, el.position.z);
      _vec3.project(camera);
      if (_vec3.z > 1 || _vec3.z < -1) {
        labelEl.style.display = 'none';
        return;
      }
      if (!container) return;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const sx = ((_vec3.x + 1) / 2) * cw;
      const sy = ((-_vec3.y + 1) / 2) * ch;
      labelEl.style.display = 'block';
      labelEl.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -100%)`;
      labelEl.textContent = `${el.name} · ${formatLength(el.dimensions.width, st.units, 1)} × ${formatLength(el.dimensions.height, st.units, 1)} × ${formatLength(el.dimensions.depth, st.units, 1)}`;
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        // Smooth camera preset transition
        let keepAnimating = false;
        if (camTransition && !walkActive) {
          if (isSoftwareGl) {
            camera.position.copy(camTransition.pos);
            controls.target.copy(camTransition.target);
            camTransition = null;
          } else {
            const k = 0.16;
            camera.position.lerp(camTransition.pos, k);
            controls.target.lerp(camTransition.target, k);
            if (
              camera.position.distanceTo(camTransition.pos) < 0.08 &&
              controls.target.distanceTo(camTransition.target) < 0.08
            ) {
              camera.position.copy(camTransition.pos);
              controls.target.copy(camTransition.target);
              camTransition = null;
            } else {
              keepAnimating = true;
            }
          }
        }

        // First-person walkthrough movement
        if (walkActive && keysPressed.size > 0) {
          const speed = 0.24;
          const forwardX = -Math.sin(walkYaw);
          const forwardZ = -Math.cos(walkYaw);
          const rightX = Math.cos(walkYaw);
          const rightZ = -Math.sin(walkYaw);
          if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) {
            camera.position.x += forwardX * speed;
            camera.position.z += forwardZ * speed;
          }
          if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) {
            camera.position.x -= forwardX * speed;
            camera.position.z -= forwardZ * speed;
          }
          if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) {
            camera.position.x += rightX * speed;
            camera.position.z += rightZ * speed;
          }
          if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) {
            camera.position.x -= rightX * speed;
            camera.position.z -= rightZ * speed;
          }
          if (keysPressed.has('KeyE')) camera.position.y = Math.min(18, camera.position.y + 0.14);
          if (keysPressed.has('KeyQ')) camera.position.y = Math.max(1.2, camera.position.y - 0.14);
          keepAnimating = true;
        }

        if (walkActive) {
          camera.rotation.order = 'YXZ';
          camera.rotation.y = walkYaw;
          camera.rotation.x = walkPitch;
        } else {
          controls.update();
        }

        renderer.render(scene, camera);
        updateSelectedLabel();

        const done = () => {
          renderBusy = false;
          if (renderDirty || keepAnimating) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function syncEnvironment() {
      const { settings: st, land: ld } = propsRef.current;
      const isDark = st.theme === 'dark';
      const skyHex = isDark ? '#0F172A' : '#E2ECF7';
      scene.background = new THREE.Color(skyHex);
      scene.fog = new THREE.Fog(skyHex, 42, 130);
      groundMat.color.set(isDark ? '#172033' : '#D9E1EA');
      plotPadMat.color.set(isDark ? '#1E293B' : '#EBF0F5');
      gridHelper.visible = st.showGrid;
      renderer.shadowMap.enabled = !isSoftwareGl && st.showShadows;
      sunLight.castShadow = !isSoftwareGl && st.showShadows;

      // Update plot pad & land boundary
      plotPad.scale.set(ld.width / 22, ld.depth / 18, 1);
      while (boundaryGroup.children.length > 0) {
        const ch = boundaryGroup.children[0] as THREE.Line;
        ch.geometry?.dispose();
        boundaryGroup.remove(ch);
      }
      if (ld.showBoundary) {
        const hw = ld.width / 2;
        const hd = ld.depth / 2;
        const pts = [
          new THREE.Vector3(-hw, 0.03, -hd),
          new THREE.Vector3(hw, 0.03, -hd),
          new THREE.Vector3(hw, 0.03, hd),
          new THREE.Vector3(-hw, 0.03, hd),
          new THREE.Vector3(-hw, 0.03, -hd),
        ];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineDashedMaterial({
          color: '#2563EB',
          dashSize: 0.6,
          gapSize: 0.35,
        });
        const line = new THREE.Line(geo, lineMat);
        line.computeLineDistances();
        boundaryGroup.add(line);
      }

      requestRender();
    }

    function syncSelection() {
      // Clear selection box outlines
      while (selectionHelpersGroup.children.length > 0) {
        const ch = selectionHelpersGroup.children[0] as THREE.BoxHelper;
        ch.geometry?.dispose();
        selectionHelpersGroup.remove(ch);
      }

      const { selectedIds: sIds, tool: activeTool, elements: els } = propsRef.current;

      for (const id of sIds) {
        const entry = meshMap.get(id);
        if (entry && entry.group.visible) {
          const boxHelper = new THREE.BoxHelper(entry.group, '#2563EB');
          selectionHelpersGroup.add(boxHelper);
        }
      }

      if (
        sIds.length === 1 &&
        activeTool !== 'select' &&
        !walkActive &&
        !propsRef.current.pendingPlacementType
      ) {
        const el = els.find((item) => item.id === sIds[0]);
        const entry = el ? meshMap.get(el.id) : undefined;
        if (el && entry && entry.group.visible && !el.locked) {
          transformControls.attach(entry.group);
          const tcMode =
            activeTool === 'move' ? 'translate' : activeTool === 'rotate' ? 'rotate' : 'scale';
          transformControls.setMode(tcMode);
          transformControls.showX = activeTool !== 'rotate';
          transformControls.showZ = activeTool !== 'rotate';
          transformControls.showY = true;
          tcHelper.visible = true;
        } else {
          transformControls.detach();
          tcHelper.visible = false;
        }
      } else {
        transformControls.detach();
        tcHelper.visible = false;
      }

      requestRender();
    }

    function syncScene() {
      const { elements: els, floors: fls } = propsRef.current;
      const visibleFloors = new Set(fls.filter((f) => f.visible).map((f) => f.id));
      const alive = new Set<string>();

      for (const el of els) {
        alive.add(el.id);
        const signature = `${el.type}|${el.dimensions.width}|${el.dimensions.height}|${el.dimensions.depth}|${el.materialId}|${el.colorOverride || ''}`;
        const existing = meshMap.get(el.id);

        if (!existing || existing.signature !== signature) {
          if (existing) {
            if (transformControls.object === existing.group) transformControls.detach();
            elementsGroup.remove(existing.group);
            disposeGroupGeometries(existing.group);
          }
          const group = buildElementMesh(el, matLib);
          group.position.set(el.position.x, el.position.y, el.position.z);
          group.rotation.set(el.rotation.x, el.rotation.y, el.rotation.z);
          group.visible = !el.hidden && (visibleFloors.has(el.floorId) || el.category === 'landscape');
          elementsGroup.add(group);
          meshMap.set(el.id, { group, signature });
        } else {
          existing.group.position.set(el.position.x, el.position.y, el.position.z);
          existing.group.rotation.set(el.rotation.x, el.rotation.y, el.rotation.z);
          existing.group.scale.set(1, 1, 1);
          existing.group.visible = !el.hidden && (visibleFloors.has(el.floorId) || el.category === 'landscape');
        }
      }

      for (const [id, entry] of meshMap.entries()) {
        if (!alive.has(id)) {
          if (transformControls.object === entry.group) transformControls.detach();
          elementsGroup.remove(entry.group);
          disposeGroupGeometries(entry.group);
          meshMap.delete(id);
        }
      }

      syncSelection();
      requestRender();
    }

    let currentGhostType: ElementType | null = null;
    function syncGhost() {
      const pType = propsRef.current.pendingPlacementType;
      if (pType === currentGhostType) return;
      currentGhostType = pType;

      while (ghostGroup.children.length > 0) {
        const ch = ghostGroup.children[0];
        disposeGroupGeometries(ch);
        ghostGroup.remove(ch);
      }

      if (!pType) {
        ghostGroup.visible = false;
        requestRender();
        return;
      }

      const spec = getComponentSpec(pType);
      const preview = buildElementMesh(
        {
          id: 'ghost',
          type: pType,
          category: spec.category,
          name: 'Ghost',
          floorId: propsRef.current.activeFloorId,
          position: { x: 0, y: 0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: spec.defaultDimensions,
          materialId: spec.defaultMaterial,
        },
        matLib,
      );
      preview.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = false;
          m.receiveShadow = false;
          m.material = new THREE.MeshBasicMaterial({
            color: '#2563EB',
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
          });
        }
      });
      ghostGroup.add(preview);
      ghostGroup.visible = true;
      requestRender();
    }

    function applyCameraPreset(preset: CameraPreset, instant = false) {
      if (preset === 'walkthrough') {
        walkActive = true;
        camTransition = null;
        controls.enabled = false;
        transformControls.detach();
        tcHelper.visible = false;
        camera.position.set(0, 1.75, Math.max(5, propsRef.current.land.depth * 0.55));
        walkYaw = 0;
        walkPitch = 0;
        camera.rotation.order = 'YXZ';
        camera.rotation.set(0, 0, 0);
        requestRender();
        return;
      }

      walkActive = false;
      controls.enabled = true;
      const span = Math.max(12, propsRef.current.land.width, propsRef.current.land.depth);
      const dist = span * 1.15;
      const target = new THREE.Vector3(0, 2.4, 0);
      const pos = new THREE.Vector3(dist * 0.72, dist * 0.52, dist * 0.85);

      if (preset === 'top') {
        pos.set(0.01, dist * 1.25, 0.01);
        target.set(0, 0, 0);
      } else if (preset === 'front') {
        pos.set(0, 4.5, dist * 1.05);
      } else if (preset === 'rear') {
        pos.set(0, 4.5, -dist * 1.05);
      } else if (preset === 'left') {
        pos.set(-dist * 1.05, 4.5, 0);
      } else if (preset === 'right') {
        pos.set(dist * 1.05, 4.5, 0);
      }

      if (instant || isSoftwareGl) {
        camera.position.copy(pos);
        controls.target.copy(target);
        controls.update();
        camTransition = null;
      } else {
        camTransition = { pos, target };
      }
      syncSelection();
      requestRender();
    }

    // TransformControls interaction events
    transformControls.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      controls.enabled = !dragging && !walkActive;
      if (!dragging && transformControls.object) {
        const obj = transformControls.object;
        const id = obj.userData.elementId as string;
        const el = propsRef.current.elements.find((item) => item.id === id);
        if (!el) return;
        const st = propsRef.current.settings;

        if (propsRef.current.tool === 'move') {
          onUpdateElementRef(id, {
            position: {
              x: snapValue(obj.position.x, st.snapSize, st.snapEnabled),
              y: Math.max(0, snapValue(obj.position.y, st.snapSize * 0.5, st.snapEnabled)),
              z: snapValue(obj.position.z, st.snapSize, st.snapEnabled),
            },
          }, true);
        } else if (propsRef.current.tool === 'rotate') {
          onUpdateElementRef(id, {
            rotation: { x: 0, y: obj.rotation.y, z: 0 },
          }, true);
        } else if (propsRef.current.tool === 'scale') {
          const newDims = {
            width: Math.max(0.1, Math.round(el.dimensions.width * obj.scale.x * 100) / 100),
            height: Math.max(0.1, Math.round(el.dimensions.height * obj.scale.y * 100) / 100),
            depth: Math.max(0.1, Math.round(el.dimensions.depth * obj.scale.z * 100) / 100),
          };
          obj.scale.set(1, 1, 1);
          onUpdateElementRef(id, { dimensions: newDims }, true);
        }
      }
    });

    function onUpdateElementRef(id: string, patch: Partial<BuildingElement>, recordHistory = false) {
      propsRef.current.onUpdateElement(id, patch, recordHistory);
    }

    transformControls.addEventListener('change', () => {
      selectionHelpersGroup.children.forEach((h) => (h as THREE.BoxHelper).update());
      requestRender();
    });

    controls.addEventListener('start', () => {
      camTransition = null;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // Pointer / raycasting handlers
    let downX = 0;
    let downY = 0;
    let lastMoveRaycast = 0;

    function updatePointer(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function onPointerDown(e: PointerEvent) {
      if (walkActive) {
        isWalkDragging = true;
        lastWalkX = e.clientX;
        lastWalkY = e.clientY;
        return;
      }
      downX = e.clientX;
      downY = e.clientY;
    }

    function onPointerMove(e: PointerEvent) {
      if (walkActive && isWalkDragging) {
        const dx = e.clientX - lastWalkX;
        const dy = e.clientY - lastWalkY;
        lastWalkX = e.clientX;
        lastWalkY = e.clientY;
        walkYaw -= dx * 0.005;
        walkPitch = Math.max(-1.0, Math.min(1.0, walkPitch - dy * 0.004));
        requestRender();
        return;
      }

      const pType = propsRef.current.pendingPlacementType;
      if (!pType) return;
      const now = performance.now();
      if (now - lastMoveRaycast < 32) return;
      lastMoveRaycast = now;

      updatePointer(e);
      _raycaster.setFromCamera(_pointer, camera);
      const fl = propsRef.current.floors.find((f) => f.id === propsRef.current.activeFloorId) || propsRef.current.floors[0];
      _groundPlane.constant = -(fl?.elevation || 0);
      if (_raycaster.ray.intersectPlane(_groundPlane, _targetVec)) {
        const spec = getComponentSpec(pType);
        const pos = computeSmartPlacement(
          { x: _targetVec.x, y: fl?.elevation || 0, z: _targetVec.z },
          pType,
          spec.category,
          fl,
          propsRef.current.elements,
          propsRef.current.settings.snapSize,
          propsRef.current.settings.snapEnabled,
          propsRef.current.settings.autoAlignWalls,
        );
        ghostGroup.position.set(pos.x, pos.y, pos.z);
        ghostGroup.visible = true;
        requestRender();
      }
    }

    function onPointerUp(e: PointerEvent) {
      if (walkActive) {
        isWalkDragging = false;
        return;
      }
      if (e.button === 2 && propsRef.current.pendingPlacementType) {
        propsRef.current.onCancelPlacement();
        return;
      }
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      if ((transformControls as unknown as { dragging?: boolean }).dragging) return;

      updatePointer(e);
      _raycaster.setFromCamera(_pointer, camera);

      const pType = propsRef.current.pendingPlacementType;
      if (pType) {
        const fl = propsRef.current.floors.find((f) => f.id === propsRef.current.activeFloorId) || propsRef.current.floors[0];
        _groundPlane.constant = -(fl?.elevation || 0);
        if (_raycaster.ray.intersectPlane(_groundPlane, _targetVec)) {
          const spec = getComponentSpec(pType);
          const pos = computeSmartPlacement(
            { x: _targetVec.x, y: fl?.elevation || 0, z: _targetVec.z },
            pType,
            spec.category,
            fl,
            propsRef.current.elements,
            propsRef.current.settings.snapSize,
            propsRef.current.settings.snapEnabled,
            propsRef.current.settings.autoAlignWalls,
          );
          propsRef.current.onPlaceElement(pType, pos);
        }
        return;
      }

      // Selection raycast against visible element meshes
      const visibleGroups = Array.from(meshMap.values())
        .filter((v) => v.group.visible)
        .map((v) => v.group);
      const hits = _raycaster.intersectObjects(visibleGroups, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData.elementId) {
          obj = obj.parent;
        }
        const hitId = obj?.userData.elementId as string | undefined;
        if (hitId) {
          if (e.shiftKey) {
            const cur = propsRef.current.selectedIds;
            const next = cur.includes(hitId) ? cur.filter((x) => x !== hitId) : [...cur, hitId];
            propsRef.current.onSelect(next);
          } else {
            propsRef.current.onSelect([hitId]);
          }
          return;
        }
      }
      if (!e.shiftKey) propsRef.current.onSelect([]);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Escape' && propsRef.current.pendingPlacementType) {
        propsRef.current.onCancelPlacement();
      }
      if (walkActive) {
        keysPressed.add(e.code);
        requestRender();
      }
    }

    function onKeyUp(e: KeyboardEvent) {
      keysPressed.delete(e.code);
    }

    function onContextMenu(e: MouseEvent) {
      if (propsRef.current.pendingPlacementType) {
        e.preventDefault();
        propsRef.current.onCancelPlacement();
      }
    }

    function onContextLost(e: Event) {
      e.preventDefault();
      setContextLost(true);
    }
    function onContextRestored() {
      setContextLost(false);
      requestRender();
    }

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('webglcontextlost', onContextLost);
    dom.addEventListener('webglcontextrestored', onContextRestored);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // ResizeObserver for crisp responsive reflow
    const ro = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(200, container.clientWidth);
      const h = Math.max(200, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    // Expose bridges
    engineRef.current = {
      syncScene,
      syncEnvironment,
      syncSelection,
      syncGhost,
      applyCameraPreset,
      captureSnapshot: () => {
        try {
          renderer.render(scene, camera);
          return renderer.domElement.toDataURL('image/png');
        } catch {
          return undefined;
        }
      },
      requestRender,
    };

    syncEnvironment();
    syncScene();
    applyCameraPreset('perspective', true);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('webglcontextlost', onContextLost);
      dom.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      transformControls.dispose();
      controls.dispose();
      meshMap.forEach((entry) => disposeGroupGeometries(entry.group));
      meshMap.clear();
      matLib.dispose();
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
      engineRef.current = null;
    };
  }, []);

  // Reactive sync bridges (never tear down WebGL canvas!)
  useEffect(() => {
    engineRef.current?.syncScene();
  }, [elements, floors]);

  useEffect(() => {
    engineRef.current?.syncEnvironment();
  }, [settings.theme, settings.showGrid, settings.showShadows, land.width, land.depth, land.showBoundary]);

  useEffect(() => {
    engineRef.current?.syncSelection();
  }, [selectedIds, tool, pendingPlacementType, settings.showDimensions]);

  useEffect(() => {
    engineRef.current?.syncGhost();
  }, [pendingPlacementType]);

  useEffect(() => {
    engineRef.current?.applyCameraPreset(cameraPreset, false);
    onCameraPresetHandled?.();
  }, [cameraPreset]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={mountRef} className="w-full h-full" />

      {/* Projected 3D dimension badge over selected object */}
      <div
        ref={labelRef}
        style={{ display: 'none' }}
        className="pointer-events-none absolute top-0 left-0 z-10 rounded-md bg-slate-900/90 px-2.5 py-1 text-xs font-medium text-white font-mono tabular-nums whitespace-nowrap shadow-sm border border-slate-700"
      />

      {webglUnavailable && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-white p-6 text-center">
          <div className="max-w-sm space-y-2">
            <p className="font-semibold text-base">
              {settings.language === 'ar'
                ? 'العرض ثلاثي الأبعاد غير متاح في هذا المتصفح'
                : '3D WebGL view is unavailable'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {settings.language === 'ar'
                ? 'يمكنك المتابعة عبر تبويب المخطط ثنائي الأبعاد (2D Plan) أو الواجهات، أو تفعيل تسريع الرسوميات في المتصفح.'
                : 'Switch to 2D Plan, Front, Side, or Section views in the toolbar above, or enable hardware acceleration in your browser.'}
            </p>
          </div>
        </div>
      )}

      {contextLost && !webglUnavailable && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/85 text-white p-6 text-center">
          <div className="max-w-sm">
            <p className="font-semibold text-base">
              {settings.language === 'ar'
                ? 'تم إيقاف سياق WebGL مؤقتاً'
                : 'WebGL context interrupted'}
            </p>
            <p className="mt-2 text-sm text-slate-300">
              {settings.language === 'ar'
                ? 'مشروعك محفوظ محلياً بأمان. جاري استعادة العرض ثلاثي الأبعاد تلقائياً.'
                : 'Your project is safely saved locally. Restoring the 3D view automatically.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
});
