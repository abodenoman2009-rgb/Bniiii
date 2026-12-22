import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDigitalPlanMap,
  buildScanReport,
  compareAndCorrectBlueprintScan,
  convertAIScanToAnalysis,
  type AIScanPayload,
} from './blueprintReconstruction.ts';
import { convertBlueprintToElements } from './blueprintAnalyzer.ts';

function makeBlueprintRaster(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 255;
    buf[i + 1] = 255;
    buf[i + 2] = 255;
    buf[i + 3] = 255;
  }
  const drawRect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
        const idx = (y * w + x) * 4;
        buf[idx] = 20;
        buf[idx + 1] = 20;
        buf[idx + 2] = 20;
      }
    }
  };
  // Exterior walls matching normalized 100..900 x 100..900
  drawRect(100, 100, 900, 114);
  drawRect(100, 886, 900, 900);
  drawRect(100, 100, 114, 900);
  drawRect(886, 100, 900, 900);
  // Interior divider at x=500
  drawRect(494, 100, 506, 900);
  // Horizontal divider at y=500 on right half
  drawRect(500, 494, 900, 506);
  return buf;
}

test('full Auto Plan Scan pipeline converts vision scan to digital map, auto-corrects alignment, builds report & 3D elements', () => {
  const w = 1000;
  const h = 1000;
  const rgba = makeBlueprintRaster(w, h);

  const mockScan: AIScanPayload = {
    buildingBounds: { x: 100, y: 100, width: 800, height: 800 },
    estimatedWidthM: 12.0,
    estimatedDepthM: 12.0,
    detectedUnit: 'm',
    scaleConfidence: 0.92,
    scaleNote: 'Derived from outer printed dimension 12.0m x 12.0m',
    walls: [
      { x1: 100, y1: 100, x2: 900, y2: 106, thickness: 14, kind: 'external_wall', confidence: 0.95 }, // slightly tilted -> should auto-straighten
      { x1: 100, y1: 893, x2: 900, y2: 893, thickness: 14, kind: 'external_wall', confidence: 0.95 },
      { x1: 107, y1: 100, x2: 107, y2: 900, thickness: 14, kind: 'external_wall', confidence: 0.95 },
      { x1: 893, y1: 100, x2: 893, y2: 900, thickness: 14, kind: 'external_wall', confidence: 0.95 },
      { x1: 500, y1: 100, x2: 500, y2: 900, thickness: 12, kind: 'internal_wall', confidence: 0.9 },
      { x1: 500, y1: 500, x2: 900, y2: 500, thickness: 12, kind: 'internal_wall', confidence: 0.9 },
    ],
    openings: [
      { kind: 'single_door', x: 514, y: 320, width: 70, orientation: 'v', swing: 'in_left', confidence: 0.88 }, // offset 14px -> auto-seat onto x=500!
      { kind: 'window_standard', x: 300, y: 103, width: 120, orientation: 'h', swing: 'in_left', confidence: 0.9 },
    ],
    rooms: [
      {
        label: 'مجلس',
        kind: 'majlis',
        x: 114,
        y: 114,
        width: 380,
        height: 772,
        printedWidthM: 6.0,
        printedDepthM: 12.0,
        adjacentLabels: ['مطبخ', 'غرفة نوم'],
        confidence: 0.94,
      },
      {
        label: 'مطبخ',
        kind: 'kitchen',
        x: 506,
        y: 114,
        width: 380,
        height: 380,
        printedWidthM: 6.0,
        printedDepthM: 6.0,
        adjacentLabels: ['مجلس', 'غرفة نوم'],
        confidence: 0.92,
      },
      {
        label: 'غرفة نوم',
        kind: 'bedroom',
        x: 506,
        y: 506,
        width: 380,
        height: 380,
        printedWidthM: 6.0,
        printedDepthM: 6.0,
        adjacentLabels: ['مجلس', 'مطبخ'],
        confidence: 0.9,
      },
    ],
    columns: [{ x: 500, y: 500, width: 22, height: 22, shape: 'rect', confidence: 0.88 }],
    stairs: [],
    symbols: [
      { kind: 'stove', label: 'Stove', x: 780, y: 210, width: 50, height: 45, confidence: 0.84 },
    ],
    dimensions: [{ text: '12.00 m', valueMeters: 12.0, unit: 'm', x: 500, y: 50, width: 800, orientation: 'h' }],
    uncertainItems: [
      {
        category: 'window',
        title: 'تأكيد نافذة جانبية',
        description: 'إحدى خطوط الواجهة الشرقية غير واضحة.',
        suggestedAction: 'راجع الجدار الشرقي',
        x: 893,
        y: 300,
        confidence: 0.55,
      },
    ],
  };

  // Phase 1 -> pixel coordinates & relationships
  const { analysis: rawAnalysis, calibration } = convertAIScanToAnalysis(mockScan, w, h, 'ar');
  assert.equal(calibration.calibrated, true);
  assert.equal(rawAnalysis.rooms.length, 3);
  assert.equal(rawAnalysis.symbols?.length, 1);
  assert.equal(rawAnalysis.symbols?.[0].roomId, rawAnalysis.rooms[1].id);
  assert.ok((rawAnalysis.rooms[0].adjacentRoomIds?.length ?? 0) >= 2);

  // Phase 4 -> comparison & auto-correction
  const { analysis: corrected, comparison } = compareAndCorrectBlueprintScan(rawAnalysis, calibration, 'ar', rgba);
  assert.ok(comparison.autoCorrections.length >= 2, `Expected ortho + seating auto-corrections, got ${comparison.autoCorrections}`);
  assert.ok(comparison.overallMatchPct >= 80, `Expected high match score, got ${comparison.overallMatchPct}`);
  const door = corrected.openings.find((o) => o.kind === 'single_door')!;
  assert.ok(Math.abs(door.x - 500) <= 2, `Door should be auto-seated onto x=500 wall, got ${door.x}`);
  const northWall = corrected.walls.find((wl) => wl.y1 < 150 && wl.orientation === 'h')!;
  assert.equal(northWall.y1, northWall.y2, 'Slightly tilted north wall should be auto-straightened');

  // Phase 2 -> digital plan map JSON
  const digitalMap = buildDigitalPlanMap(corrected, calibration);
  assert.equal(digitalMap.walls.length, 6);
  assert.equal(digitalMap.rooms.length, 3);
  assert.ok(Math.abs(digitalMap.building.widthM - 12.0) < 0.35);
  assert.equal(digitalMap.symbols.length, 1);

  // Phase 5 -> scan report
  const report = buildScanReport(corrected, digitalMap, comparison, calibration);
  assert.equal(report.totalRooms, 3);
  assert.equal(report.roomBreakdown.majlis, 1);
  assert.equal(report.roomBreakdown.kitchen, 1);
  assert.equal(report.roomBreakdown.bedroom, 1);
  assert.equal(report.totalDoors, 1);
  assert.equal(report.totalWindows, 1);
  assert.equal(report.uncertainItems.length, 1);

  // Phase 3 -> real 3D building elements with slab, ceiling, walls, openings, columns
  const built3d = convertBlueprintToElements(corrected, {
    floor: { id: 'fl_0', index: 0, name: 'Ground Floor', elevation: 0, height: 3, visible: true },
    metersPerPixel: calibration.metersPerPixel,
    wallHeight: 3,
    externalThickness: 0.25,
    internalThickness: 0.15,
    includeSlab: true,
    includeFoundations: false,
    includeCeiling: true,
  });
  assert.ok(built3d.elements.some((e) => e.category === 'slabs'));
  assert.ok(built3d.elements.some((e) => e.category === 'roofs'));
  assert.ok(built3d.elements.some((e) => e.category === 'openings' && e.type === 'single_door'));
  assert.ok(built3d.elements.some((e) => e.category === 'openings' && e.type === 'window_standard'));
  assert.ok(built3d.elements.some((e) => e.category === 'columns'));
});
