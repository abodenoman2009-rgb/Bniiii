import * as THREE from 'three';
import type { BuildingElement } from '../types/studio';
import type { StudioMaterialLibrary } from './materials';

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

function cyl(rTop: number, rBot: number, h: number, segs: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a composite multi-part THREE.Group for any BuildingElement.
 * Pivot convention: (0, 0, 0) is bottom-center of the element's bounding footprint.
 */
export function buildElementMesh(el: BuildingElement, mats: StudioMaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  group.name = el.id;
  group.userData.elementId = el.id;

  const { width: w, height: h, depth: d } = el.dimensions;
  const rx = Math.max(1, Math.round(w / 2.2));
  const ry = Math.max(1, Math.round(h / 2.2));
  const rz = Math.max(1, Math.round(d / 2.2));

  const mainMat = mats.getMaterial(el.materialId, el.colorOverride, rx, ry);
  const flatMainMat = mats.getMaterial(el.materialId, el.colorOverride, rx, rz);
  const darkConc = mats.getSimple('#5F6770', 0.9, 0.02);
  const trimLight = mats.getSimple('#E2E8F0', 0.65, 0.05);
  const steelDark = mats.getSimple('#2C3644', 0.38, 0.85);
  const steelBright = mats.getSimple('#94A3B8', 0.25, 0.9);
  const glassMat = mats.getMaterial('glass_clear', undefined, 1, 1);
  const glassTint = mats.getMaterial('glass_tinted', undefined, 1, 1);
  const woodDark = mats.getMaterial('wood_walnut', undefined, 1, 1);

  switch (el.type) {
    // ── FOUNDATIONS ─────────────────────────────────────────────
    case 'isolated_footing': {
      // Lower stepped pad + upper pedestal + base chamfer
      group.add(box(w, h * 0.55, d, flatMainMat, 0, h * 0.275, 0));
      group.add(box(w * 0.72, h * 0.25, d * 0.72, mainMat, 0, h * 0.675, 0));
      group.add(box(w * 0.38, h * 0.2, d * 0.38, darkConc, 0, h * 0.9, 0));
      // Lean blinding pad beneath
      group.add(box(w + 0.14, 0.06, d + 0.14, darkConc, 0, 0.03, 0, false));
      break;
    }
    case 'strip_foundation': {
      group.add(box(w + 0.1, 0.06, d + 0.18, darkConc, 0, 0.03, 0, false));
      group.add(box(w, h * 0.6, d, flatMainMat, 0, h * 0.3 + 0.03, 0));
      group.add(box(w, h * 0.4, d * 0.45, mainMat, 0, h * 0.8, 0));
      break;
    }
    case 'raft_foundation': {
      group.add(box(w + 0.2, 0.06, d + 0.2, darkConc, 0, 0.03, 0, false));
      group.add(box(w, h * 0.72, d, flatMainMat, 0, h * 0.36 + 0.03, 0));
      // Perimeter raised edge beam
      const edgeH = h * 0.28;
      const edgeT = Math.min(0.45, w * 0.08, d * 0.08);
      group.add(box(w, edgeH, edgeT, darkConc, 0, h - edgeH / 2, d / 2 - edgeT / 2));
      group.add(box(w, edgeH, edgeT, darkConc, 0, h - edgeH / 2, -d / 2 + edgeT / 2));
      group.add(box(edgeT, edgeH, d - edgeT * 2, darkConc, w / 2 - edgeT / 2, h - edgeH / 2, 0));
      group.add(box(edgeT, edgeH, d - edgeT * 2, darkConc, -w / 2 + edgeT / 2, h - edgeH / 2, 0));
      break;
    }

    // ── COLUMNS ─────────────────────────────────────────────────
    case 'concrete_column': {
      const baseH = Math.min(0.16, h * 0.08);
      group.add(box(w * 1.18, baseH, d * 1.18, darkConc, 0, baseH / 2, 0));
      group.add(box(w, h - baseH * 1.7, d, mainMat, 0, baseH + (h - baseH * 1.7) / 2, 0));
      group.add(box(w * 1.14, baseH * 0.7, d * 1.14, trimLight, 0, h - baseH * 0.35, 0));
      break;
    }
    case 'steel_column': {
      const flangeT = Math.max(0.03, d * 0.14);
      const webT = Math.max(0.025, w * 0.12);
      // Base plate + 4 anchor bolts
      group.add(box(w * 1.45, 0.06, d * 1.45, steelDark, 0, 0.03, 0));
      for (const bx of [-1, 1]) {
        for (const bz of [-1, 1]) {
          group.add(cyl(0.022, 0.022, 0.09, 6, steelBright, bx * w * 0.56, 0.075, bz * d * 0.56));
        }
      }
      // Flanges & web
      group.add(box(w, h - 0.12, flangeT, mainMat, 0, h / 2, -d / 2 + flangeT / 2));
      group.add(box(w, h - 0.12, flangeT, mainMat, 0, h / 2, d / 2 - flangeT / 2));
      group.add(box(webT, h - 0.12, d - flangeT * 2, mainMat, 0, h / 2, 0));
      // Cap plate
      group.add(box(w * 1.35, 0.06, d * 1.35, steelDark, 0, h - 0.03, 0));
      break;
    }
    case 'circular_column': {
      const r = Math.min(w, d) / 2;
      group.add(box(w * 1.16, 0.14, d * 1.16, trimLight, 0, 0.07, 0));
      group.add(cyl(r * 1.08, r * 1.12, 0.1, 20, darkConc, 0, 0.19, 0));
      group.add(cyl(r * 0.96, r, h - 0.42, 24, mainMat, 0, 0.24 + (h - 0.42) / 2, 0));
      group.add(cyl(r * 1.14, r * 0.98, 0.18, 20, trimLight, 0, h - 0.09, 0));
      break;
    }

    // ── WALLS ───────────────────────────────────────────────────
    case 'external_wall':
    case 'brick_wall':
    case 'block_wall':
    case 'concrete_wall': {
      const plinthH = Math.min(0.18, h * 0.1);
      const copeH = Math.min(0.08, h * 0.05);
      // Plinth course
      group.add(box(w, plinthH, d + 0.03, darkConc, 0, plinthH / 2, 0));
      // Main wall body
      group.add(box(w, h - plinthH - copeH, d, mainMat, 0, plinthH + (h - plinthH - copeH) / 2, 0));
      // Top coping cap
      group.add(box(w + 0.02, copeH, d + 0.04, trimLight, 0, h - copeH / 2, 0));
      break;
    }
    case 'internal_wall': {
      const baseH = 0.12;
      group.add(box(w, baseH, d + 0.02, mats.getSimple('#CBD5E1', 0.55, 0.0), 0, baseH / 2, 0));
      group.add(box(w, h - baseH - 0.06, d, mainMat, 0, baseH + (h - baseH - 0.06) / 2, 0));
      group.add(box(w, 0.06, d + 0.015, trimLight, 0, h - 0.03, 0));
      break;
    }

    // ── BEAMS & FRAMES ──────────────────────────────────────────
    case 'concrete_beam': {
      // Main beam web + chamfered soffit lip + end stirrup collars
      group.add(box(w, h, d, mainMat, 0, h / 2, 0));
      group.add(box(w, 0.05, d + 0.02, darkConc, 0, 0.025, 0));
      group.add(box(0.08, h + 0.02, d + 0.03, darkConc, -w / 2 + 0.04, h / 2, 0));
      group.add(box(0.08, h + 0.02, d + 0.03, darkConc, w / 2 - 0.04, h / 2, 0));
      break;
    }
    case 'steel_girder': {
      const flT = Math.max(0.035, h * 0.13);
      const webT = Math.max(0.03, d * 0.18);
      group.add(box(w, flT, d, mainMat, 0, h - flT / 2, 0));
      group.add(box(w, flT, d, mainMat, 0, flT / 2, 0));
      group.add(box(w, h - flT * 2, webT, mainMat, 0, h / 2, 0));
      const ribCount = Math.max(2, Math.floor(w / 1.5));
      for (let i = 0; i <= ribCount; i++) {
        const px = -w / 2 + (w * i) / ribCount;
        group.add(box(0.04, h - flT * 2, d * 0.9, steelDark, px, h / 2, 0));
      }
      break;
    }
    case 'portal_frame': {
      const colW = Math.min(0.4, w * 0.045);
      const legH = h * 0.72;
      const peakH = h;
      // Left & right legs + base plates
      group.add(box(colW, legH, d, mainMat, -w / 2 + colW / 2, legH / 2, 0));
      group.add(box(colW, legH, d, mainMat, w / 2 - colW / 2, legH / 2, 0));
      group.add(box(colW * 1.5, 0.08, d * 1.4, steelDark, -w / 2 + colW / 2, 0.04, 0));
      group.add(box(colW * 1.5, 0.08, d * 1.4, steelDark, w / 2 - colW / 2, 0.04, 0));
      // Sloped rafters
      const halfSpan = w / 2 - colW / 2;
      const rise = peakH - legH;
      const rafterLen = Math.hypot(halfSpan, rise);
      const angle = Math.atan2(rise, halfSpan);
      const leftRafter = box(rafterLen, colW * 0.95, d * 0.92, mainMat, -halfSpan / 2, legH + rise / 2, 0);
      leftRafter.rotation.z = angle;
      const rightRafter = box(rafterLen, colW * 0.95, d * 0.92, mainMat, halfSpan / 2, legH + rise / 2, 0);
      rightRafter.rotation.z = -angle;
      group.add(leftRafter, rightRafter);
      // Haunch gussets & apex plate
      group.add(box(0.55, 0.3, d * 0.85, steelBright, 0, peakH - 0.14, 0));
      group.add(box(colW * 0.8, 0.55, d * 0.7, steelDark, -w / 2 + colW, legH - 0.25, 0));
      group.add(box(colW * 0.8, 0.55, d * 0.7, steelDark, w / 2 - colW, legH - 0.25, 0));
      break;
    }

    // ── SLABS ───────────────────────────────────────────────────
    case 'concrete_slab': {
      group.add(box(w, h * 0.82, d, flatMainMat, 0, h * 0.41, 0));
      group.add(box(w + 0.04, h * 0.18, d + 0.04, trimLight, 0, h * 0.91, 0));
      break;
    }
    case 'flat_slab': {
      group.add(box(w, h, d, flatMainMat, 0, h / 2, 0));
      // Subtle column-band drop panels underneath
      for (const sx of [-0.32, 0.32]) {
        for (const sz of [-0.32, 0.32]) {
          group.add(box(w * 0.16, 0.09, d * 0.16, darkConc, w * sx, 0.045, d * sz));
        }
      }
      break;
    }
    case 'ribbed_slab': {
      const topT = h * 0.38;
      group.add(box(w, topT, d, flatMainMat, 0, h - topT / 2, 0));
      const ribCount = Math.max(3, Math.floor(d / 0.7));
      const ribH = h - topT;
      for (let i = 0; i <= ribCount; i++) {
        const pz = -d / 2 + 0.12 + ((d - 0.24) * i) / ribCount;
        group.add(box(w, ribH, 0.16, darkConc, 0, ribH / 2, pz));
      }
      break;
    }

    // ── ROOFS & CEILINGS ────────────────────────────────────────
    case 'flat_roof': {
      const deckH = Math.min(0.24, h * 0.35);
      const wallT = 0.22;
      group.add(box(w, deckH, d, mats.getMaterial('concrete', undefined, rx, rz), 0, deckH / 2, 0));
      // Perimeter parapet walls + coping cap
      group.add(box(w, h - deckH, wallT, mainMat, 0, deckH + (h - deckH) / 2, d / 2 - wallT / 2));
      group.add(box(w, h - deckH, wallT, mainMat, 0, deckH + (h - deckH) / 2, -d / 2 + wallT / 2));
      group.add(box(wallT, h - deckH, d - wallT * 2, mainMat, w / 2 - wallT / 2, deckH + (h - deckH) / 2, 0));
      group.add(box(wallT, h - deckH, d - wallT * 2, mainMat, -w / 2 + wallT / 2, deckH + (h - deckH) / 2, 0));
      // Coping stone rim
      group.add(box(w + 0.08, 0.08, wallT + 0.08, trimLight, 0, h + 0.02, d / 2 - wallT / 2));
      group.add(box(w + 0.08, 0.08, wallT + 0.08, trimLight, 0, h + 0.02, -d / 2 + wallT / 2));
      group.add(box(wallT + 0.08, 0.08, d, trimLight, w / 2 - wallT / 2, h + 0.02, 0));
      group.add(box(wallT + 0.08, 0.08, d, trimLight, -w / 2 + wallT / 2, h + 0.02, 0));
      break;
    }
    case 'gable_roof': {
      // Triangular extruded prism along X with eaves fascia & ridge cap
      const shape = new THREE.Shape();
      shape.moveTo(-d / 2, 0);
      shape.lineTo(0, h);
      shape.lineTo(d / 2, 0);
      shape.closePath();
      const extrude = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 1 });
      extrude.center();
      const prism = new THREE.Mesh(extrude, mainMat);
      prism.rotation.y = Math.PI / 2;
      prism.position.y = h / 2;
      prism.castShadow = true;
      prism.receiveShadow = true;
      group.add(prism);
      // Ridge beam cap
      group.add(box(w + 0.14, 0.14, 0.24, darkConc, 0, h + 0.02, 0));
      // Fascia boards
      group.add(box(w + 0.14, 0.18, 0.1, trimLight, 0, 0.09, d / 2));
      group.add(box(w + 0.14, 0.18, 0.1, trimLight, 0, 0.09, -d / 2));
      break;
    }
    case 'hip_roof': {
      // 4-sided hipped roof built as a tapered truncated pyramid
      const geo = new THREE.ConeGeometry(Math.SQRT1_2, h, 4);
      geo.rotateY(Math.PI / 4);
      const mesh = new THREE.Mesh(geo, mainMat);
      mesh.scale.set(w, 1, d);
      mesh.position.y = h / 2 + 0.12;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      // Fascia base skirt
      group.add(box(w + 0.08, 0.16, d + 0.08, trimLight, 0, 0.08, 0));
      // Ridge ornament
      group.add(cyl(0.12, 0.18, 0.18, 8, darkConc, 0, h + 0.16, 0));
      break;
    }
    case 'ceiling_panel': {
      group.add(box(w, h, d, flatMainMat, 0, h / 2, 0));
      // Subtle recessed acoustic grid battens
      const strips = Math.max(2, Math.floor(w / 1.0));
      for (let i = 1; i < strips; i++) {
        group.add(box(0.04, 0.04, d - 0.1, steelBright, -w / 2 + (w * i) / strips, 0.02, 0, false));
      }
      break;
    }

    // ── STAIRCASES ──────────────────────────────────────────────
    case 'straight_stair': {
      const steps = Math.max(6, Math.round(h / 0.19));
      const riser = h / steps;
      const tread = d / steps;
      for (let i = 0; i < steps; i++) {
        const sy = (i + 1) * riser;
        const sz = -d / 2 + (i + 0.5) * tread;
        group.add(box(w, riser * 0.92, tread + 0.04, mainMat, 0, sy - riser * 0.46, sz));
        // Subtle nosing strip
        group.add(box(w, 0.025, 0.04, trimLight, 0, sy - 0.012, sz + tread / 2, false));
      }
      // Side stringers & handrails
      const slopeLen = Math.hypot(d, h);
      const slopeAng = Math.atan2(h, d);
      for (const side of [-1, 1]) {
        const stringer = box(0.08, 0.24, slopeLen, darkConc, side * (w / 2 + 0.02), h / 2, 0);
        stringer.rotation.x = -slopeAng;
        group.add(stringer);
        const rail = box(0.05, 0.05, slopeLen, steelDark, side * (w / 2 + 0.02), h / 2 + 0.9, 0);
        rail.rotation.x = -slopeAng;
        group.add(rail);
        // Baluster posts
        for (const t of [0.05, 0.5, 0.95]) {
          group.add(box(0.04, 0.92, 0.04, steelBright, side * (w / 2 + 0.02), t * h + 0.45, -d / 2 + t * d));
        }
      }
      break;
    }
    case 'curved_stair': {
      const steps = 14;
      const radius = Math.min(w, d) * 0.48;
      const riser = h / steps;
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * (Math.PI * 0.55);
        const sy = (i + 0.5) * riser;
        const stepMesh = box(radius * 0.85, riser * 0.85, 0.42, mainMat, Math.cos(ang) * radius * 0.55 - radius * 0.25, sy, Math.sin(ang) * radius * 0.55 - radius * 0.25);
        stepMesh.rotation.y = -ang;
        group.add(stepMesh);
        group.add(cyl(0.025, 0.025, 0.9, 8, steelDark, Math.cos(ang) * radius * 0.92 - radius * 0.25, sy + 0.45, Math.sin(ang) * radius * 0.92 - radius * 0.25));
      }
      break;
    }
    case 'spiral_stair': {
      const radius = Math.min(w, d) / 2;
      const steps = 14;
      const riser = h / steps;
      // Central steel mast
      group.add(cyl(0.11, 0.11, h + 0.9, 16, steelDark, 0, (h + 0.9) / 2, 0));
      group.add(cyl(0.24, 0.24, 0.08, 16, steelBright, 0, 0.04, 0));
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const sy = (i + 1) * riser;
        const holder = new THREE.Group();
        holder.rotation.y = ang;
        holder.position.y = sy;
        holder.add(box(radius * 0.92, 0.06, 0.34, mainMat, radius * 0.46, 0, 0));
        holder.add(cyl(0.02, 0.02, 0.88, 6, steelBright, radius * 0.88, 0.44, 0));
        group.add(holder);
      }
      break;
    }

    // ── DOORS, WINDOWS & OPENINGS ───────────────────────────────
    case 'single_door': {
      const ft = 0.09;
      // Jambs & header frame
      group.add(box(ft, h, d + 0.03, steelDark, -w / 2 + ft / 2, h / 2, 0));
      group.add(box(ft, h, d + 0.03, steelDark, w / 2 - ft / 2, h / 2, 0));
      group.add(box(w + 0.06, ft, d + 0.04, steelDark, 0, h - ft / 2, 0));
      // Threshold
      group.add(box(w + 0.06, 0.04, d + 0.08, darkConc, 0, 0.02, 0));
      // Door leaf + recessed panels + lever handle
      group.add(box(w - ft * 2, h - ft - 0.04, 0.06, mainMat, 0, (h - ft + 0.04) / 2, 0));
      group.add(box(w * 0.56, h * 0.34, 0.075, woodDark, 0, h * 0.68, 0));
      group.add(box(w * 0.56, h * 0.3, 0.075, woodDark, 0, h * 0.28, 0));
      group.add(box(0.14, 0.03, 0.14, steelBright, w * 0.3, h * 0.46, 0));
      break;
    }
    case 'double_door': {
      const ft = 0.1;
      const glazeBack = mats.getSimple('#1E3348', 0.32, 0.35);
      group.add(box(ft, h, d + 0.04, steelDark, -w / 2 + ft / 2, h / 2, 0));
      group.add(box(ft, h, d + 0.04, steelDark, w / 2 - ft / 2, h / 2, 0));
      group.add(box(w + 0.08, ft * 1.2, d + 0.06, steelDark, 0, h - ft * 0.6, 0));
      group.add(box(w + 0.08, 0.05, d + 0.1, darkConc, 0, 0.025, 0));
      const leafW = (w - ft * 2) / 2 - 0.015;
      for (const s of [-1, 1]) {
        group.add(box(leafW, h - ft * 1.2 - 0.04, d * 0.45, mainMat, s * (leafW / 2 + 0.01), (h - ft * 1.2 + 0.04) / 2, 0));
        group.add(box(leafW * 0.48, h * 0.46, d * 0.56, glazeBack, s * (leafW / 2 + 0.01), h * 0.58, 0));
        group.add(box(leafW * 0.46, h * 0.44, d * 0.6, glassTint, s * (leafW / 2 + 0.01), h * 0.58, 0));
        group.add(cyl(0.018, 0.018, 0.45, 8, steelBright, s * 0.08, h * 0.48, d * 0.34 + 0.04));
        group.add(cyl(0.018, 0.018, 0.45, 8, steelBright, s * 0.08, h * 0.48, -(d * 0.34 + 0.04)));
      }
      break;
    }
    case 'sliding_door': {
      const ft = 0.08;
      const glazeBack = mats.getSimple('#1D354B', 0.25, 0.42);
      const slideDepth = d + 0.08;
      // Dark interior reveal backing so glass reads crisp even when mounted flush against a wall
      group.add(box(w - ft * 1.8, h - ft - 0.05, slideDepth * 0.72, glazeBack, 0, h / 2, 0, false));
      group.add(box(ft, h, slideDepth, steelDark, -w / 2 + ft / 2, h / 2, 0));
      group.add(box(ft, h, slideDepth, steelDark, w / 2 - ft / 2, h / 2, 0));
      group.add(box(w + 0.04, ft, slideDepth + 0.02, steelDark, 0, h - ft / 2, 0));
      group.add(box(w + 0.06, 0.055, slideDepth + 0.06, steelBright, 0, 0.0275, 0));
      // Overlapping glass leaves on both sides of wall plane
      const leafW = (w - ft * 2) * 0.52;
      group.add(box(leafW, h - ft - 0.05, slideDepth * 0.88, glassTint, -w / 4 + ft / 2, h / 2, 0.01));
      group.add(box(leafW, h - ft - 0.05, slideDepth * 0.8, glassTint, w / 4 - ft / 2, h / 2, -0.01));
      group.add(box(0.065, h - ft - 0.05, slideDepth * 0.96, steelDark, 0, h / 2, 0));
      break;
    }
    case 'window_standard': {
      const ft = 0.08;
      const glazeBack = mats.getSimple('#23415C', 0.22, 0.45);
      const winDepth = d + 0.08;
      // Dark interior glazing recess so exterior views show rich blue-slate depth
      group.add(box(w - ft * 2, h - ft * 2, winDepth * 0.72, glazeBack, 0, h / 2, 0, false));
      // Glazing pane slightly proud of recess
      group.add(box(w - ft * 2, h - ft * 2, winDepth * 0.84, glassMat, 0, h / 2, 0));
      // Sill + header + side jambs
      group.add(box(w + 0.16, 0.085, winDepth + 0.1, trimLight, 0, 0.042, 0));
      group.add(box(w + 0.06, ft, winDepth + 0.02, steelDark, 0, h - ft / 2, 0));
      group.add(box(ft, h, winDepth + 0.02, steelDark, -w / 2 + ft / 2, h / 2, 0));
      group.add(box(ft, h, winDepth + 0.02, steelDark, w / 2 - ft / 2, h / 2, 0));
      // Center vertical mullion
      group.add(box(0.06, h - ft * 2, winDepth * 0.95, steelDark, 0, h / 2, 0));
      break;
    }
    case 'window_panoramic': {
      const ft = 0.09;
      const glazeBack = mats.getSimple('#1D3750', 0.2, 0.5);
      const winDepth = d + 0.09;
      group.add(box(w - 0.08, h - 0.16, winDepth * 0.72, glazeBack, 0, h / 2, 0, false));
      group.add(box(w - 0.08, h - 0.16, winDepth * 0.85, glassTint, 0, h / 2, 0));
      group.add(box(w + 0.14, 0.095, winDepth + 0.06, steelDark, 0, 0.047, 0));
      group.add(box(w + 0.14, 0.095, winDepth + 0.06, steelDark, 0, h - 0.047, 0));
      const bays = Math.max(2, Math.round(w / 1.1));
      for (let i = 0; i <= bays; i++) {
        group.add(box(ft * 0.75, h, winDepth * 0.96, steelDark, -w / 2 + (w * i) / bays, h / 2, 0));
      }
      group.add(box(w - 0.1, 0.065, winDepth * 0.94, steelDark, 0, h * 0.72, 0));
      break;
    }
    case 'opening_arch': {
      const pierW = Math.min(0.28, w * 0.18);
      const archR = (w - pierW * 2) / 2;
      const pierH = Math.max(0.6, h - archR - 0.15);
      group.add(box(pierW, pierH, d, mainMat, -w / 2 + pierW / 2, pierH / 2, 0));
      group.add(box(pierW, pierH, d, mainMat, w / 2 - pierW / 2, pierH / 2, 0));
      const archGeo = new THREE.TorusGeometry(archR + pierW * 0.5, Math.min(pierW, d) * 0.52, 8, 20, Math.PI);
      const archMesh = new THREE.Mesh(archGeo, mainMat);
      archMesh.position.set(0, pierH, 0);
      archMesh.castShadow = true;
      group.add(archMesh);
      break;
    }

    // ── REINFORCEMENT & STRUCTURAL STEEL ────────────────────────
    case 'rebar_cage': {
      const barR = 0.022;
      const offX = w * 0.38;
      const offZ = d * 0.38;
      // 4 vertical longitudinal bars
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          group.add(cyl(barR, barR, h, 8, mainMat, sx * offX, h / 2, sz * offZ));
        }
      }
      // Horizontal stirrups every ~0.3m
      const ties = Math.max(4, Math.floor(h / 0.35));
      for (let i = 0; i <= ties; i++) {
        const ty = 0.12 + ((h - 0.24) * i) / ties;
        group.add(box(offX * 2 + 0.04, 0.022, 0.022, steelBright, 0, ty, offZ));
        group.add(box(offX * 2 + 0.04, 0.022, 0.022, steelBright, 0, ty, -offZ));
        group.add(box(0.022, 0.022, offZ * 2 + 0.04, steelBright, offX, ty, 0));
        group.add(box(0.022, 0.022, offZ * 2 + 0.04, steelBright, -offX, ty, 0));
      }
      break;
    }
    case 'rebar_mesh': {
      const countX = Math.max(5, Math.floor(w / 0.45));
      const countZ = Math.max(5, Math.floor(d / 0.45));
      for (let i = 0; i <= countX; i++) {
        const px = -w / 2 + (w * i) / countX;
        const bar = cyl(0.016, 0.016, d, 6, mainMat, px, h / 2, 0);
        bar.rotation.x = Math.PI / 2;
        group.add(bar);
      }
      for (let j = 0; j <= countZ; j++) {
        const pz = -d / 2 + (d * j) / countZ;
        const bar = cyl(0.016, 0.016, w, 6, mainMat, 0, h / 2 + 0.025, pz);
        bar.rotation.z = Math.PI / 2;
        group.add(bar);
      }
      break;
    }
    case 'steel_truss': {
      // Top & bottom chords + triangulated Warren diagonals
      group.add(box(w, 0.14, d, mainMat, 0, h - 0.07, 0));
      group.add(box(w, 0.14, d, mainMat, 0, 0.07, 0));
      const bays = Math.max(4, Math.floor(w / 1.4));
      const bayW = w / bays;
      for (let i = 0; i <= bays; i++) {
        group.add(box(0.08, h, d * 0.7, steelDark, -w / 2 + i * bayW, h / 2, 0));
        if (i < bays) {
          const diagLen = Math.hypot(bayW, h - 0.14);
          const diag = box(diagLen, 0.065, d * 0.55, steelBright, -w / 2 + (i + 0.5) * bayW, h / 2, 0);
          diag.rotation.z = (i % 2 === 0 ? 1 : -1) * Math.atan2(h - 0.14, bayW);
          group.add(diag);
        }
      }
      break;
    }
    case 'steel_brace': {
      const diagLen = Math.hypot(w, h);
      const ang = Math.atan2(h, w);
      const b1 = box(diagLen, 0.08, d * 0.6, mainMat, 0, h / 2, 0);
      b1.rotation.z = ang;
      const b2 = box(diagLen, 0.08, d * 0.6, mainMat, 0, h / 2, 0);
      b2.rotation.z = -ang;
      group.add(b1, b2, cyl(0.1, 0.1, d * 0.9, 10, steelBright, 0, h / 2, 0));
      break;
    }

    // ── MEP (PLUMBING, DRAINAGE, ELECTRICAL) ────────────────────
    case 'water_tank': {
      const standH = h * 0.3;
      const tankH = h * 0.65;
      const r = Math.min(w, d) * 0.44;
      // 4 steel stand legs
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          group.add(box(0.09, standH, 0.09, steelDark, sx * r * 0.65, standH / 2, sz * r * 0.65));
        }
      }
      group.add(box(r * 1.6, 0.08, r * 1.6, steelDark, 0, standH, 0));
      // Ribbed cylindrical tank + dome lid
      group.add(cyl(r, r, tankH, 24, mainMat, 0, standH + tankH / 2 + 0.04, 0));
      group.add(cyl(r * 0.85, r, h * 0.07, 20, trimLight, 0, standH + tankH + 0.07, 0));
      group.add(cyl(0.22, 0.22, 0.1, 14, steelDark, 0, h - 0.04, 0));
      break;
    }
    case 'drain_pipe': {
      const r = Math.min(h, d) / 2;
      const pipe = cyl(r, r, w, 16, mainMat, 0, r + 0.03, 0);
      pipe.rotation.z = Math.PI / 2;
      group.add(pipe);
      const joints = Math.max(2, Math.floor(w / 1.5));
      for (let i = 0; i <= joints; i++) {
        const collar = cyl(r * 1.24, r * 1.24, 0.14, 16, darkConc, -w / 2 + (w * i) / joints, r + 0.03, 0);
        collar.rotation.z = Math.PI / 2;
        group.add(collar);
      }
      break;
    }
    case 'septic_chamber': {
      group.add(box(w, h * 0.82, d, mainMat, 0, h * 0.41, 0));
      group.add(box(w + 0.12, h * 0.18, d + 0.12, trimLight, 0, h * 0.91, 0));
      group.add(cyl(Math.min(w, d) * 0.32, Math.min(w, d) * 0.32, 0.06, 16, steelDark, 0, h + 0.02, 0));
      break;
    }
    case 'electrical_panel': {
      group.add(box(w, h, d, mainMat, 0, h / 2, 0));
      group.add(box(w * 0.86, h * 0.86, 0.03, trimLight, 0, h / 2, d / 2 + 0.015));
      // Breaker window + conduit stubs
      group.add(box(w * 0.48, h * 0.25, 0.04, steelDark, 0, h * 0.62, d / 2 + 0.02));
      group.add(box(0.08, 0.08, 0.04, mats.getSimple('#EF4444', 0.4, 0.1), w * 0.24, h * 0.34, d / 2 + 0.02));
      group.add(cyl(0.028, 0.028, 0.45, 8, steelBright, -w * 0.22, h + 0.22, 0));
      group.add(cyl(0.028, 0.028, 0.45, 8, steelBright, w * 0.22, h + 0.22, 0));
      break;
    }
    case 'light_fixture': {
      group.add(box(w * 1.35, 0.08, d * 1.35, darkConc, 0, 0.04, 0));
      group.add(cyl(w * 0.36, w * 0.4, h * 0.72, 14, mainMat, 0, h * 0.36 + 0.04, 0));
      group.add(cyl(w * 0.38, w * 0.38, h * 0.18, 14, mats.getSimple('#FEF08A', 0.2, 0.0), 0, h * 0.82, 0));
      group.add(cyl(w * 0.48, w * 0.44, h * 0.08, 14, mainMat, 0, h - 0.04, 0));
      break;
    }
    case 'hvac_unit': {
      group.add(box(w, h * 0.9, d, mainMat, 0, h * 0.45 + 0.06, 0));
      // Rubber mounting feet
      for (const sx of [-0.4, 0.4]) {
        group.add(box(0.14, 0.06, d * 0.9, steelDark, w * sx, 0.03, 0));
      }
      // Circular fan shroud
      const fanR = Math.min(w * 0.3, h * 0.34);
      const fan = cyl(fanR, fanR, 0.06, 20, steelDark, -w * 0.16, h * 0.5, d / 2 + 0.02);
      fan.rotation.x = Math.PI / 2;
      group.add(fan);
      // Louver panel
      for (let i = 0; i < 4; i++) {
        group.add(box(w * 0.26, 0.04, 0.05, darkConc, w * 0.28, h * (0.3 + i * 0.15), d / 2 + 0.015));
      }
      break;
    }

    // ── EXTERIOR, FACADES, FENCES, ROADS ────────────────────────
    case 'facade_panel': {
      // Top & bottom aluminum frame rails + vertical architectural louvers
      group.add(box(w, 0.1, d, steelDark, 0, 0.05, 0));
      group.add(box(w, 0.1, d, steelDark, 0, h - 0.05, 0));
      const slats = Math.max(4, Math.floor(w / 0.28));
      for (let i = 0; i <= slats; i++) {
        const px = -w / 2 + 0.08 + ((w - 0.16) * i) / slats;
        group.add(box(0.065, h - 0.2, d * 0.85, mainMat, px, h / 2, 0));
      }
      break;
    }
    case 'balcony_railing': {
      const posts = Math.max(2, Math.floor(w / 1.2) + 1);
      for (let i = 0; i < posts; i++) {
        group.add(box(0.06, h, 0.06, steelDark, -w / 2 + (w * i) / (posts - 1), h / 2, 0));
      }
      group.add(box(w + 0.06, 0.06, 0.1, steelBright, 0, h - 0.03, 0));
      group.add(box(w - 0.08, h - 0.22, 0.025, glassMat, 0, h * 0.5, 0));
      break;
    }
    case 'fence_section': {
      const plinthH = h * 0.32;
      group.add(box(w, plinthH, d, mainMat, 0, plinthH / 2, 0));
      // Masonry end pillars
      group.add(box(0.32, h, d + 0.08, mainMat, -w / 2 + 0.16, h / 2, 0));
      group.add(box(0.32, h, d + 0.08, mainMat, w / 2 - 0.16, h / 2, 0));
      group.add(box(0.38, 0.08, d + 0.14, trimLight, -w / 2 + 0.16, h + 0.03, 0));
      group.add(box(0.38, 0.08, d + 0.14, trimLight, w / 2 - 0.16, h + 0.03, 0));
      // Vertical steel infill slats
      const slats = Math.max(5, Math.floor((w - 0.64) / 0.24));
      for (let i = 1; i < slats; i++) {
        const px = -w / 2 + 0.32 + ((w - 0.64) * i) / slats;
        group.add(box(0.04, h - plinthH - 0.14, 0.04, steelDark, px, plinthH + (h - plinthH - 0.14) / 2, 0));
      }
      group.add(box(w - 0.6, 0.06, 0.08, steelDark, 0, h - 0.18, 0));
      break;
    }
    case 'road_segment': {
      group.add(box(w, h, d, flatMainMat, 0, h / 2, 0, false));
      // Side curbs
      group.add(box(w, h + 0.07, 0.22, trimLight, 0, (h + 0.07) / 2, d / 2 - 0.11));
      group.add(box(w, h + 0.07, 0.22, trimLight, 0, (h + 0.07) / 2, -d / 2 + 0.11));
      // Dashed centerline markings
      const dashes = Math.max(2, Math.floor(w / 2.2));
      for (let i = 0; i < dashes; i++) {
        const px = -w / 2 + (w * (i + 0.5)) / dashes;
        group.add(box(1.1, 0.015, 0.14, mats.getSimple('#F8FAFC', 0.85, 0), px, h + 0.01, 0, false));
      }
      break;
    }
    case 'sidewalk': {
      group.add(box(w, h, d, flatMainMat, 0, h / 2, 0, false));
      group.add(box(w, h + 0.03, 0.12, darkConc, 0, (h + 0.03) / 2, d / 2 - 0.06));
      group.add(box(w, h + 0.03, 0.12, darkConc, 0, (h + 0.03) / 2, -d / 2 + 0.06));
      break;
    }

    // ── LANDSCAPING ─────────────────────────────────────────────
    case 'tree_broadleaf': {
      const trunkMat = mats.getSimple('#6B4F37', 0.92, 0);
      const canopyA = mats.getMaterial('grass', el.colorOverride || '#4F7D3E', 1, 1);
      const canopyB = mats.getSimple('#60934D', 0.94, 0);
      const trunkH = h * 0.44;
      group.add(cyl(w * 0.055, w * 0.09, trunkH, 10, trunkMat, 0, trunkH / 2, 0));
      // Layered foliage clusters
      const sph1 = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.36, 1), canopyA);
      sph1.position.set(0, trunkH + h * 0.24, 0);
      sph1.castShadow = true;
      const sph2 = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.26, 1), canopyB);
      sph2.position.set(w * 0.2, trunkH + h * 0.18, d * 0.12);
      sph2.castShadow = true;
      const sph3 = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.24, 1), canopyB);
      sph3.position.set(-w * 0.18, trunkH + h * 0.3, -d * 0.1);
      sph3.castShadow = true;
      group.add(sph1, sph2, sph3);
      break;
    }
    case 'tree_palm': {
      const trunkMat = mats.getSimple('#7C6047', 0.9, 0);
      const frondMat = mats.getSimple('#4C8038', 0.88, 0);
      const trunkSegs = 6;
      let cx = 0;
      for (let i = 0; i < trunkSegs; i++) {
        const sh = (h * 0.82) / trunkSegs;
        const nextX = cx + 0.08 * (i / trunkSegs);
        const seg = cyl(0.14 - i * 0.01, 0.16 - i * 0.01, sh * 1.05, 8, trunkMat, nextX, (i + 0.5) * sh, 0);
        seg.rotation.z = -0.05;
        group.add(seg);
        cx = nextX;
      }
      const crownY = h * 0.82;
      const fronds = 7;
      for (let f = 0; f < fronds; f++) {
        const ang = (f / fronds) * Math.PI * 2;
        const holder = new THREE.Group();
        holder.position.set(cx, crownY, 0);
        holder.rotation.y = ang;
        const leaf = box(w * 0.52, 0.05, 0.28, frondMat, w * 0.26, 0.04, 0);
        leaf.rotation.z = -0.32;
        holder.add(leaf);
        group.add(holder);
      }
      break;
    }
    case 'hedge_row': {
      const planterH = h * 0.36;
      group.add(box(w, planterH, d, trimLight, 0, planterH / 2, 0));
      group.add(box(w - 0.12, h - planterH, d - 0.12, mainMat, 0, planterH + (h - planterH) / 2, 0));
      break;
    }
    case 'lawn_patch': {
      group.add(box(w, h, d, flatMainMat, 0, h / 2, 0, false));
      group.add(box(w + 0.1, h + 0.04, 0.08, trimLight, 0, (h + 0.04) / 2, d / 2, false));
      group.add(box(w + 0.1, h + 0.04, 0.08, trimLight, 0, (h + 0.04) / 2, -d / 2, false));
      break;
    }
    case 'patio_deck': {
      group.add(box(w - 0.2, h * 0.45, d - 0.2, darkConc, 0, h * 0.225, 0, false));
      group.add(box(w, h * 0.55, d, flatMainMat, 0, h * 0.725, 0));
      break;
    }

    default: {
      group.add(box(w, h, d, mainMat, 0, h / 2, 0));
      break;
    }
  }

  return group;
}

/**
 * Recursively disposes all BufferGeometries inside a Three.js Group.
 */
export function disposeGroupGeometries(group: THREE.Object3D) {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.geometry?.dispose();
    }
  });
}
