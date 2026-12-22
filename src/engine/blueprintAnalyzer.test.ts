import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeBlueprintPixels,
  computeBlueprintDiffMetrics,
  convertBlueprintToElements,
  detectContentCropBox,
  detectSkewAngle,
  parsePrintedDimensionText,
  removeUnevenBackground,
  snapAndJoinWallCorners,
  syncBlueprintIntoElements,
  validateBlueprintFile,
  validateBlueprintGeometry,
} from './blueprintAnalyzer';
import type { BuildingElement } from '../types/studio';

function makeCanvas(w: number, h: number, bg = 255): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = bg;
    buf[i + 1] = bg;
    buf[i + 2] = bg;
    buf[i + 3] = 255;
  }
  return buf;
}

function fillRect(
  buf: Uint8ClampedArray,
  w: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  gray = 20,
) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= w) continue;
      const idx = (y * w + x) * 4;
      if (idx + 3 >= buf.length) continue;
      buf[idx] = gray;
      buf[idx + 1] = gray;
      buf[idx + 2] = gray;
      buf[idx + 3] = 255;
    }
  }
}

test('validateBlueprintFile accepts supported images and PDFs, rejects invalid types', () => {
  assert.equal(validateBlueprintFile({ name: 'plan.jpg', type: 'image/jpeg', size: 50000 }, 'image').valid, true);
  assert.equal(validateBlueprintFile({ name: 'plan.PNG', type: '', size: 50000 }, 'image').valid, true);
  assert.equal(validateBlueprintFile({ name: 'plan.webp', type: 'image/webp', size: 50000 }, 'image').valid, true);
  assert.equal(validateBlueprintFile({ name: 'plan.pdf', type: 'application/pdf', size: 50000 }, 'pdf').valid, true);
  assert.equal(validateBlueprintFile({ name: 'notes.txt', type: 'text/plain', size: 100 }, 'image').errorCode, 'unsupported_type');
  assert.equal(validateBlueprintFile({ name: 'huge.png', type: 'image/png', size: 50 * 1024 * 1024 }, 'image').errorCode, 'file_too_large');
});

test('parsePrintedDimensionText parses metric, mm, cm, and imperial dimensions while rejecting noise', () => {
  assert.deepEqual(parsePrintedDimensionText('12.50 m')?.valueMeters, 12.5);
  assert.deepEqual(parsePrintedDimensionText('450cm')?.valueMeters, 4.5);
  assert.deepEqual(parsePrintedDimensionText('3200mm')?.valueMeters, 3.2);
  assert.ok(Math.abs((parsePrintedDimensionText("14'-6\"")!.valueMeters) - 4.4196) < 0.01);
  assert.equal(parsePrintedDimensionText('2024'), null); // not a multiple of 50mm
  assert.equal(parsePrintedDimensionText('BEDROOM'), null);
});

test('detectContentCropBox trims empty outer margins and ignores stray corner specks', () => {
  const w = 220;
  const h = 180;
  const buf = makeCanvas(w, h);
  fillRect(buf, w, 44, 34, 176, 144, 25);
  // Stray speck in top-left corner should NOT block trimming
  fillRect(buf, w, 2, 2, 3, 3, 10);
  const crop = detectContentCropBox(buf, w, h);
  assert.ok(crop.x > 0.14 && crop.x < 0.24, `unexpected crop.x=${crop.x}`);
  assert.ok(crop.y > 0.14 && crop.y < 0.24, `unexpected crop.y=${crop.y}`);
  assert.ok(crop.w > 0.55 && crop.w < 0.72);
});

test('analyzeBlueprintPixels detects exterior walls, divider, doorway, column, room & preserves exact reference dimensions', () => {
  // Reference drawing: 200px wide x 160px tall at scale 0.05 m/px => 10.0m x 8.0m exact!
  const w = 280;
  const h = 220;
  const buf = makeCanvas(w, h);
  // Outer thick walls (7px thick) from x=40..240 (200px), y=30..190 (160px)
  fillRect(buf, w, 40, 30, 240, 36, 15);
  fillRect(buf, w, 40, 184, 240, 190, 15);
  fillRect(buf, w, 40, 30, 46, 190, 15);
  fillRect(buf, w, 234, 30, 240, 190, 15);
  // Interior divider with doorway gap (y 96..118)
  fillRect(buf, w, 138, 30, 143, 95, 15);
  fillRect(buf, w, 138, 119, 143, 190, 15);
  // Thin 1px dimension line outside building — MUST NOT be treated as a wall!
  fillRect(buf, w, 40, 14, 240, 14, 30);
  // Structural square column inside left room
  fillRect(buf, w, 82, 98, 92, 108, 10);

  const result = analyzeBlueprintPixels(buf, w, h, {
    calibration: { calibrated: true, metersPerPixel: 0.05, unit: 'm' },
  });

  // Verify thin dimension line was filtered out
  assert.ok((result.filteredNoiseLines ?? 0) >= 1, 'Expected thin dimension line to be filtered');
  assert.ok(result.walls.every((wl) => Math.min(wl.y1, wl.y2) > 22), 'Thin dimension line leaked as a wall!');

  // Verify structural footprint matches reference 10m x 8m within ±0.4m
  const reconW = result.boundsPx.width * 0.05;
  const reconH = result.boundsPx.height * 0.05;
  assert.ok(Math.abs(reconW - 10.0) < 0.45, `Expected ~10.0m width, got ${reconW.toFixed(2)}m`);
  assert.ok(Math.abs(reconH - 8.0) < 0.45, `Expected ~8.0m height, got ${reconH.toFixed(2)}m`);

  assert.ok(result.walls.length >= 5, `expected >=5 walls, got ${result.walls.length}`);
  assert.ok(result.openings.length >= 1, `expected >=1 opening, got ${result.openings.length}`);
  assert.ok(result.columns.length >= 1, `expected >=1 column, got ${result.columns.length}`);
  assert.ok(result.rooms.length >= 1, `expected >=1 room, got ${result.rooms.length}`);

  // Test pixel coverage metric
  const diff = computeBlueprintDiffMetrics(buf, w, h, result.walls, result.columns);
  assert.ok(diff.inkCoveragePct >= 65, `Expected >=65% ink match, got ${diff.inkCoveragePct}%`);
});

test('analyzeBlueprintPixels pairs double-line hollow CAD walls into wall segments', () => {
  const w = 260;
  const h = 200;
  const buf = makeCanvas(w, h);
  // North double-line hollow wall (two 1px lines separated by 8px)
  fillRect(buf, w, 30, 30, 230, 31, 10);
  fillRect(buf, w, 30, 39, 230, 40, 10);
  // South double-line hollow wall
  fillRect(buf, w, 30, 160, 230, 161, 10);
  fillRect(buf, w, 30, 169, 230, 170, 10);
  // West double-line hollow wall
  fillRect(buf, w, 30, 30, 31, 170, 10);
  fillRect(buf, w, 39, 30, 40, 170, 10);
  // East double-line hollow wall
  fillRect(buf, w, 220, 30, 221, 170, 10);
  fillRect(buf, w, 229, 30, 230, 170, 10);

  const res = analyzeBlueprintPixels(buf, w, h);
  assert.equal(res.walls.filter((wl) => wl.source === 'double_line').length >= 4, true);
  assert.equal(res.walls.length, 4, `Expected 4 paired hollow walls, got ${res.walls.length}`);
});

test('analyzeBlueprintPixels detects staircases and handles shadowed paper photo cleanup', () => {
  const w = 260;
  const h = 220;
  const buf = makeCanvas(w, h);
  // Simulate uneven phone shadow gradient across paper
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const shade = Math.round(245 - (x / w) * 95);
      const idx = (y * w + x) * 4;
      buf[idx] = shade;
      buf[idx + 1] = shade;
      buf[idx + 2] = shade;
    }
  }
  // Thick exterior walls
  fillRect(buf, w, 25, 25, 235, 31, 20);
  fillRect(buf, w, 25, 190, 235, 196, 20);
  fillRect(buf, w, 25, 25, 31, 196, 20);
  fillRect(buf, w, 229, 25, 235, 196, 20);
  // 7 evenly spaced thin horizontal stair treads
  for (let i = 0; i < 7; i++) {
    const ty = 60 + i * 11;
    fillRect(buf, w, 150, ty, 205, ty, 15);
  }
  // Random noise dust specks
  fillRect(buf, w, 70, 70, 70, 70, 5);
  fillRect(buf, w, 90, 120, 90, 120, 5);

  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = buf[i * 4];
  const flattened = removeUnevenBackground(gray, w, h);
  assert.ok(Math.abs(flattened[50 * w + 20] - flattened[50 * w + 240]) < 25, 'Background lighting should be flattened');

  const res = analyzeBlueprintPixels(buf, w, h, { backgroundCleanup: true, denoise: true });
  assert.ok(res.walls.length >= 4, `Expected >=4 walls on shadowed photo, got ${res.walls.length}`);
  assert.ok(res.stairs.length >= 1, `Expected >=1 stair tread cluster, got ${res.stairs.length}`);
});

test('detectSkewAngle detects tilted blueprint rotation accurately', () => {
  const w = 220;
  const h = 180;
  const buf = makeCanvas(w, h);
  const deg = 4;
  const rad = (deg * Math.PI) / 180;
  for (let t = -80; t <= 80; t++) {
    const x1 = Math.round(110 + t * Math.cos(rad) - (-50) * Math.sin(rad));
    const y1 = Math.round(90 + t * Math.sin(rad) + (-50) * Math.cos(rad));
    fillRect(buf, w, x1 - 1, y1 - 1, x1 + 1, y1 + 1, 15);
    const x2 = Math.round(110 + t * Math.cos(rad) - 50 * Math.sin(rad));
    const y2 = Math.round(90 + t * Math.sin(rad) + 50 * Math.cos(rad));
    fillRect(buf, w, x2 - 1, y2 - 1, x2 + 1, y2 + 1, 15);
  }
  const detected = detectSkewAngle(buf, w, h);
  assert.ok(Math.abs(detected - (-deg)) <= 1.5 || Math.abs(detected - deg) <= 1.5, `Expected ~4deg skew, got ${detected}`);
});

test('snapAndJoinWallCorners deduplicates collinear walls and snaps L corners cleanly', () => {
  const joined = snapAndJoinWallCorners([
    { id: 'h1', x1: 0, y1: 100, x2: 200, y2: 100, thicknessPx: 8, orientation: 'h', kind: 'external_wall' },
    { id: 'h2', x1: 10, y1: 102, x2: 195, y2: 102, thicknessPx: 8, orientation: 'h', kind: 'external_wall' },
    { id: 'v1', x1: 208, y1: 105, x2: 208, y2: 300, thicknessPx: 8, orientation: 'v', kind: 'external_wall' },
  ], 18);
  assert.equal(joined.length, 2, 'Duplicate overlapping horizontal wall should merge');
  const hw = joined.find((w) => w.orientation === 'h')!;
  const vw = joined.find((w) => w.orientation === 'v')!;
  assert.equal(hw.x2, vw.x1, 'Horizontal end should snap exactly to vertical centerline');
  assert.equal(vw.y1, hw.y1, 'Vertical top should snap exactly to horizontal centerline');
});

test('validateBlueprintGeometry flags uncalibrated scale, overlapping walls, and floating openings', () => {
  const issues = validateBlueprintGeometry({
    walls: [
      { id: 'w1', x1: 0, y1: 0, x2: 200, y2: 0, thicknessPx: 10, orientation: 'h', kind: 'external_wall' },
      { id: 'w2', x1: 20, y1: 2, x2: 180, y2: 2, thicknessPx: 10, orientation: 'h', kind: 'external_wall' },
    ],
    openings: [{ id: 'o1', x: 100, y: 140, widthPx: 40, orientation: 'h', kind: 'single_door' }],
    columns: [],
    stairs: [],
    rooms: [],
    dimensions: [],
    boundsPx: { x: 0, y: 0, width: 200, height: 160 },
    thresholdUsed: 150,
    imageWidth: 300,
    imageHeight: 240,
  });
  const codes = new Set(issues.map((i) => i.code));
  assert.ok(codes.has('uncalibrated_scale'));
  assert.ok(codes.has('overlapping_walls'));
  assert.ok(codes.has('opening_outside_wall'));
});

test('convertBlueprintToElements splits walls with real door/window cutouts and sync preserves manual elements', () => {
  const built = convertBlueprintToElements(
    {
      walls: [
        { id: 'w1', x1: 0, y1: 0, x2: 200, y2: 0, thicknessPx: 5, orientation: 'h', kind: 'external_wall' },
      ],
      openings: [
        { id: 'op1', x: 100, y: 0, widthPx: 30, orientation: 'h', kind: 'window_standard', sillHeightM: 0.9, openingHeightM: 1.3 },
      ],
      columns: [],
      stairs: [],
      rooms: [],
      dimensions: [],
      boundsPx: { x: 0, y: 0, width: 200, height: 100 },
      thresholdUsed: 150,
      imageWidth: 300,
      imageHeight: 200,
    },
    {
      floor: { id: 'fl_0', index: 0, name: 'Ground Floor', elevation: 0, height: 3.0, visible: true },
      metersPerPixel: 0.05,
      wallHeight: 3.0,
      externalThickness: 0.25,
      internalThickness: 0.15,
      includeSlab: false,
      includeFoundations: false,
      sourceBlueprintId: 'bp_src_1',
    },
  );
  // No invented foundation/slab when flags are false!
  assert.equal(built.elements.some((e) => e.category === 'foundations'), false);
  assert.equal(built.elements.some((e) => e.category === 'slabs'), false);
  // Window splits wall into left span + sill + lintel + right span = 4 wall segments
  const wallSegs = built.elements.filter((e) => e.category === 'walls');
  assert.equal(wallSegs.length, 4, `Expected 4 cutout wall segments, got ${wallSegs.length}`);

  // Non-destructive sync keeps manually added tree/furniture untouched!
  const manualTree: BuildingElement = {
    id: 'manual_tree_1',
    type: 'tree_broadleaf',
    category: 'landscape',
    name: 'My Tree',
    floorId: 'fl_0',
    position: { x: 8, y: 0, z: 8 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 2, height: 4, depth: 2 },
    materialId: 'grass',
  };
  const synced = syncBlueprintIntoElements([manualTree, ...built.elements], [built.elements[0]], 'bp_src_1');
  assert.equal(synced.length, 2);
  assert.ok(synced.some((e) => e.id === 'manual_tree_1'));
});
