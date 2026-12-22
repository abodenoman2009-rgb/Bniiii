import type {
  BlueprintAnalysisResult,
  BlueprintComparisonItem,
  BlueprintComparisonSummary,
  BlueprintDigitalMap,
  BlueprintOpening,
  BlueprintRoom,
  BlueprintRoomRelationship,
  BlueprintScaleCalibration,
  BlueprintScaleUnit,
  BlueprintScanReport,
  BlueprintSymbol,
  BlueprintUncertainItem,
  BlueprintWallSegment,
  Language,
} from '../types/studio';
import {
  computeBlueprintDiffMetrics,
  snapAndJoinWallCorners,
  validateBlueprintGeometry,
} from './blueprintAnalyzer';
import { makeId } from './geometryMath';

export interface AIScanPayload {
  buildingBounds: {
    x: number;
    y: number;
    width: number;
    height: number;
    polygon?: Array<{ x: number; y: number }>;
  };
  estimatedWidthM?: number;
  estimatedDepthM?: number;
  detectedUnit: BlueprintScaleUnit;
  scaleConfidence: number;
  scaleNote: string;
  walls: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    thickness: number;
    kind: 'external_wall' | 'internal_wall' | 'structural_wall';
    confidence: number;
  }>;
  openings: Array<{
    kind: 'single_door' | 'double_door' | 'sliding_door' | 'window_standard' | 'window_panoramic';
    x: number;
    y: number;
    width: number;
    orientation: 'h' | 'v' | 'diag';
    swing: 'in_left' | 'in_right' | 'out_left' | 'out_right';
    confidence: number;
  }>;
  rooms: Array<{
    label: string;
    kind:
      | 'room'
      | 'living'
      | 'majlis'
      | 'bedroom'
      | 'kitchen'
      | 'bathroom'
      | 'corridor'
      | 'entrance'
      | 'stair_hall'
      | 'storage';
    x: number;
    y: number;
    width: number;
    height: number;
    polygon?: Array<{ x: number; y: number }>;
    printedWidthM?: number;
    printedDepthM?: number;
    printedAreaM2?: number;
    adjacentLabels?: string[];
    confidence: number;
  }>;
  columns: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    shape: 'rect' | 'round';
    confidence: number;
  }>;
  stairs: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
    orientation: 'h' | 'v';
    stepsEstimate: number;
    confidence: number;
  }>;
  symbols: Array<{
    kind: BlueprintSymbol['kind'];
    label: string;
    x: number;
    y: number;
    width: number;
    height: number;
    confidence: number;
  }>;
  dimensions: Array<{
    text: string;
    valueMeters: number;
    unit: BlueprintScaleUnit;
    x: number;
    y: number;
    width: number;
    orientation: 'h' | 'v';
  }>;
  uncertainItems: Array<{
    category: BlueprintUncertainItem['category'];
    title: string;
    description: string;
    suggestedAction: string;
    x?: number;
    y?: number;
    confidence: number;
  }>;
}

function distPtSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): { dist: number; cx: number; cy: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { dist: Math.hypot(px - x1, py - y1), cx: x1, cy: y1 };
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), cx, cy };
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Converts normalized (0..1000) Gemini Vision scan output into exact image-pixel BlueprintAnalysisResult
 * plus a derived real-world scale calibration when printed dimensions or reliable estimates exist.
 */
export function convertAIScanToAnalysis(
  scan: AIScanPayload,
  imageWidth: number,
  imageHeight: number,
  language: Language,
): { analysis: BlueprintAnalysisResult; calibration: BlueprintScaleCalibration } {
  const sx = (v: number) => (v / 1000) * imageWidth;
  const sy = (v: number) => (v / 1000) * imageHeight;
  const avgScale = (imageWidth + imageHeight) / 2000;

  const walls: BlueprintWallSegment[] = scan.walls.map((w) => {
    const x1 = sx(w.x1);
    const y1 = sy(w.y1);
    const x2 = sx(w.x2);
    const y2 = sy(w.y2);
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const orientation: 'h' | 'v' | 'diag' =
      dy <= Math.max(6, dx * 0.08) ? 'h' : dx <= Math.max(6, dy * 0.08) ? 'v' : 'diag';
    return {
      id: makeId('bw_ai'),
      x1,
      y1,
      x2,
      y2,
      thicknessPx: Math.max(6, Math.min(48, w.thickness * avgScale)),
      orientation,
      kind: w.kind,
      confidence: w.confidence,
      source: 'auto',
    };
  });

  const openings: BlueprintOpening[] = scan.openings.map((o) => {
    const widthPx = o.orientation === 'v' ? sy(o.width) : sx(o.width);
    return {
      id: makeId('bo_ai'),
      x: sx(o.x),
      y: sy(o.y),
      widthPx: Math.max(18, widthPx),
      orientation: o.orientation,
      kind: o.kind,
      swing: o.swing,
      confidence: o.confidence,
      source: 'auto',
    };
  });

  const rooms: BlueprintRoom[] = scan.rooms.map((r) => {
    const x = sx(r.x);
    const y = sy(r.y);
    const widthPx = sx(r.width);
    const heightPx = sy(r.height);
    const polygon = r.polygon && r.polygon.length >= 3
      ? r.polygon.map((p) => ({ x: sx(p.x), y: sy(p.y) }))
      : [
          { x, y },
          { x: x + widthPx, y },
          { x: x + widthPx, y: y + heightPx },
          { x, y: y + heightPx },
        ];
    return {
      id: makeId('br_ai'),
      label: r.label,
      kind: r.kind,
      x,
      y,
      widthPx,
      heightPx,
      areaPx: widthPx * heightPx,
      polygon,
      confidence: r.confidence,
      printedWidthM: r.printedWidthM,
      printedDepthM: r.printedDepthM,
      printedAreaM2: r.printedAreaM2,
      adjacentRoomIds: [],
    };
  });

  // Resolve adjacentLabels to concrete room IDs
  const roomByLabel = new Map<string, string>();
  rooms.forEach((rm) => roomByLabel.set(rm.label.trim().toLowerCase(), rm.id));
  scan.rooms.forEach((rawRm, idx) => {
    const target = rooms[idx];
    if (!target || !rawRm.adjacentLabels) return;
    target.adjacentRoomIds = rawRm.adjacentLabels
      .map((lbl) => roomByLabel.get(lbl.trim().toLowerCase()))
      .filter((id): id is string => Boolean(id && id !== target.id));
  });

  const columns = scan.columns.map((c) => ({
    id: makeId('bc_ai'),
    x: sx(c.x),
    y: sy(c.y),
    widthPx: Math.max(12, sx(c.width)),
    heightPx: Math.max(12, sy(c.height)),
    shape: c.shape,
    confidence: c.confidence,
    source: 'auto' as const,
  }));

  const stairs = scan.stairs.map((st) => ({
    id: makeId('bs_ai'),
    x: sx(st.x),
    y: sy(st.y),
    widthPx: Math.max(30, sx(st.width)),
    heightPx: Math.max(30, sy(st.height)),
    orientation: st.orientation,
    stepsEstimate: st.stepsEstimate,
    confidence: st.confidence,
    source: 'auto' as const,
  }));

  const symbols: BlueprintSymbol[] = scan.symbols.map((sym) => ({
    id: makeId('bsym'),
    kind: sym.kind,
    label: sym.label,
    x: sx(sym.x),
    y: sy(sym.y),
    widthPx: Math.max(10, sx(sym.width)),
    heightPx: Math.max(10, sy(sym.height)),
    confidence: sym.confidence,
    source: 'ai',
  }));

  // Link symbols to enclosing rooms
  for (const sym of symbols) {
    const host = rooms.find(
      (r) => sym.x >= r.x && sym.x <= r.x + r.widthPx && sym.y >= r.y && sym.y <= r.y + r.heightPx,
    );
    if (host) sym.roomId = host.id;
  }

  const dimensions = scan.dimensions.map((d) => ({
    id: makeId('bd_ai'),
    text: d.text,
    valueMeters: d.valueMeters,
    unit: d.unit,
    x: sx(d.x),
    y: sy(d.y),
    widthPx: d.orientation === 'v' ? sy(d.width) : sx(d.width),
    orientation: d.orientation,
  }));

  // Derive building footprint bounds from AI bounds or actual wall extrema
  let bMinX = sx(scan.buildingBounds.x);
  let bMinY = sy(scan.buildingBounds.y);
  let bMaxX = bMinX + sx(scan.buildingBounds.width);
  let bMaxY = bMinY + sy(scan.buildingBounds.height);
  if (walls.length > 0) {
    const wMinX = Math.min(...walls.flatMap((w) => [w.x1, w.x2]));
    const wMaxX = Math.max(...walls.flatMap((w) => [w.x1, w.x2]));
    const wMinY = Math.min(...walls.flatMap((w) => [w.y1, w.y2]));
    const wMaxY = Math.max(...walls.flatMap((w) => [w.y1, w.y2]));
    bMinX = Math.min(bMinX, wMinX);
    bMaxX = Math.max(bMaxX, wMaxX);
    bMinY = Math.min(bMinY, wMinY);
    bMaxY = Math.max(bMaxY, wMaxY);
  }
  const boundsPx = {
    x: bMinX,
    y: bMinY,
    width: Math.max(40, bMaxX - bMinX),
    height: Math.max(40, bMaxY - bMinY),
  };

  const boundaryPolygon =
    scan.buildingBounds.polygon && scan.buildingBounds.polygon.length >= 3
      ? scan.buildingBounds.polygon.map((p) => ({ x: sx(p.x), y: sy(p.y) }))
      : [
          { x: boundsPx.x, y: boundsPx.y },
          { x: boundsPx.x + boundsPx.width, y: boundsPx.y },
          { x: boundsPx.x + boundsPx.width, y: boundsPx.y + boundsPx.height },
          { x: boundsPx.x, y: boundsPx.y + boundsPx.height },
        ];

  // Derive metersPerPixel with strict priority:
  // (1) explicit printed dimension lines -> (2) outer building width/depth -> (3) interior printed room dimensions
  const dimSamples: number[] = [];
  for (const d of dimensions) {
    if (d.widthPx && d.widthPx > 40 && d.valueMeters > 0.8 && d.valueMeters < 80) {
      dimSamples.push(d.valueMeters / d.widthPx);
    }
  }
  const outerSamples: number[] = [];
  if (scan.estimatedWidthM && scan.estimatedWidthM > 1.5 && boundsPx.width > 40) {
    outerSamples.push(scan.estimatedWidthM / boundsPx.width);
  }
  if (scan.estimatedDepthM && scan.estimatedDepthM > 1.5 && boundsPx.height > 40) {
    outerSamples.push(scan.estimatedDepthM / boundsPx.height);
  }
  const roomSamples: number[] = [];
  for (const rm of rooms) {
    if (rm.printedWidthM && rm.printedWidthM > 0.8 && rm.widthPx > 25) {
      roomSamples.push(rm.printedWidthM / rm.widthPx);
    }
    if (rm.printedDepthM && rm.printedDepthM > 0.8 && rm.heightPx > 25) {
      roomSamples.push(rm.printedDepthM / rm.heightPx);
    }
  }

  const scaleSamples =
    dimSamples.length > 0 ? dimSamples : outerSamples.length > 0 ? outerSamples : roomSamples;
  const hasReliableScale = scaleSamples.length > 0 && scan.scaleConfidence >= 0.55;
  const metersPerPixel =
    scaleSamples.length > 0
      ? Math.max(0.002, Math.min(0.25, median(scaleSamples)))
      : 12 / Math.max(120, boundsPx.width);

  const uncertainItems: BlueprintUncertainItem[] = scan.uncertainItems.map((u) => ({
    id: makeId('bunc'),
    category: u.category,
    title: u.title,
    description: u.description,
    suggestedAction: u.suggestedAction,
    x: u.x !== undefined ? sx(u.x) : undefined,
    y: u.y !== undefined ? sy(u.y) : undefined,
    confidence: u.confidence,
    confirmed: false,
    dismissed: false,
  }));

  // Surface low-confidence scale explicitly if not already mentioned
  if (!hasReliableScale && !uncertainItems.some((u) => u.category === 'scale')) {
    uncertainItems.unshift({
      id: makeId('bunc_scale'),
      category: 'scale',
      title: language === 'ar' ? 'تأكيد مقياس الرسم' : 'Confirm drawing scale',
      description:
        scan.scaleNote ||
        (language === 'ar'
          ? 'لم يتم العثور على أبعاد رقمية واضحة بالكامل. يرجى تأكيد الأبعاد الخارجية أو معايرة المقياس بنقطتين.'
          : 'Printed scale dimensions were not fully clear. Please calibrate with 2 points or confirm outer width.'),
      suggestedAction: language === 'ar' ? 'استخدم أداة معايرة المقياس لتحديد جدار معروف' : 'Use Calibrate Scale on a known wall',
      confidence: scan.scaleConfidence || 0.4,
      confirmed: false,
      dismissed: false,
    });
  }

  const calibration: BlueprintScaleCalibration = {
    calibrated: hasReliableScale,
    metersPerPixel: Math.round(metersPerPixel * 10000) / 10000,
    unit: scan.detectedUnit || 'm',
    overrideAccepted: !hasReliableScale,
  };

  const roomRelationships = deriveRoomRelationships(rooms, walls, openings);

  const analysis: BlueprintAnalysisResult = {
    walls,
    openings,
    columns,
    stairs,
    rooms,
    dimensions,
    boundsPx,
    thresholdUsed: 165,
    imageWidth,
    imageHeight,
    medianWallThicknessPx: median(walls.map((w) => w.thicknessPx)) || 12,
    boundaryPolygon,
    symbols,
    roomRelationships,
    uncertainItems,
    scanMethod: 'gemini_vision',
    scaleConfidence: scan.scaleConfidence,
    scaleNote: scan.scaleNote,
    aiEstimatedBuildingWidthM: scan.estimatedWidthM,
    aiEstimatedBuildingDepthM: scan.estimatedDepthM,
  };

  return { analysis, calibration };
}

/**
 * Computes structural relationships between rooms, surrounding walls, openings, and neighboring rooms.
 */
export function deriveRoomRelationships(
  rooms: BlueprintRoom[],
  walls: BlueprintWallSegment[],
  openings: BlueprintOpening[],
): BlueprintRoomRelationship[] {
  const rels: BlueprintRoomRelationship[] = [];
  const tol = 28;

  for (const rm of rooms) {
    const x0 = rm.x - tol;
    const x1 = rm.x + rm.widthPx + tol;
    const y0 = rm.y - tol;
    const y1 = rm.y + rm.heightPx + tol;

    const wallIds = walls
      .filter((w) => {
        const mx = (w.x1 + w.x2) / 2;
        const my = (w.y1 + w.y2) / 2;
        return mx >= x0 && mx <= x1 && my >= y0 && my <= y1;
      })
      .map((w) => w.id);

    const openingIds = openings
      .filter((o) => o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1)
      .map((o) => o.id);

    const adjSet = new Set<string>(rm.adjacentRoomIds || []);
    for (const other of rooms) {
      if (other.id === rm.id) continue;
      const overlapX = Math.min(rm.x + rm.widthPx, other.x + other.widthPx) - Math.max(rm.x, other.x);
      const overlapY = Math.min(rm.y + rm.heightPx, other.y + other.heightPx) - Math.max(rm.y, other.y);
      const touchesX = Math.abs(rm.x + rm.widthPx - other.x) <= tol * 1.4 || Math.abs(other.x + other.widthPx - rm.x) <= tol * 1.4;
      const touchesY = Math.abs(rm.y + rm.heightPx - other.y) <= tol * 1.4 || Math.abs(other.y + other.heightPx - rm.y) <= tol * 1.4;
      if ((touchesX && overlapY > 18) || (touchesY && overlapX > 18)) {
        adjSet.add(other.id);
      }
    }

    rm.adjacentRoomIds = Array.from(adjSet);
    rels.push({
      roomId: rm.id,
      roomLabel: rm.label,
      adjacentRoomIds: rm.adjacentRoomIds,
      wallIds,
      openingIds,
    });
  }

  return rels;
}

/**
 * Phase 4: Compares the extracted blueprint model against the original image pixels & printed dimensions,
 * automatically applies high-confidence corrections (ortho snap, corner join, opening seating),
 * and produces a structured BlueprintComparisonSummary.
 */
export function compareAndCorrectBlueprintScan(
  rawAnalysis: BlueprintAnalysisResult,
  calibration: BlueprintScaleCalibration,
  language: Language,
  rgba?: Uint8ClampedArray,
): { analysis: BlueprintAnalysisResult; comparison: BlueprintComparisonSummary } {
  const isAr = language === 'ar';
  const autoCorrections: string[] = [];
  const items: BlueprintComparisonItem[] = [];

  // 1. Auto-straighten nearly horizontal/vertical walls (deviation <= 4 deg)
  let orthoFixedCount = 0;
  let walls = rawAnalysis.walls.map((w) => {
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    const len = Math.hypot(dx, dy);
    if (len < 10) return { ...w };
    const absDeg = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI);
    const devH = Math.min(absDeg, Math.abs(absDeg - 180));
    const devV = Math.abs(absDeg - 90);
    if (devH > 0.3 && devH <= 4.0) {
      const my = (w.y1 + w.y2) / 2;
      orthoFixedCount++;
      return { ...w, y1: my, y2: my, orientation: 'h' as const };
    }
    if (devV > 0.3 && devV <= 4.0) {
      const mx = (w.x1 + w.x2) / 2;
      orthoFixedCount++;
      return { ...w, x1: mx, x2: mx, orientation: 'v' as const };
    }
    return { ...w };
  });
  if (orthoFixedCount > 0) {
    autoCorrections.push(
      isAr
        ? `تصحيح استقامة ${orthoFixedCount} جدار تلقائياً لتطابق المحاور الهندسية.`
        : `Straightened ${orthoFixedCount} wall(s) automatically onto orthogonal axes.`,
    );
  }

  // 2. Deduplicate overlapping walls & snap T/L wall corners
  const beforeWallCount = walls.length;
  const snapTol = Math.max(12, Math.min(rawAnalysis.imageWidth, rawAnalysis.imageHeight) * 0.022);
  walls = snapAndJoinWallCorners(walls, snapTol, Math.max(8, (rawAnalysis.medianWallThicknessPx || 10) * 0.7));
  if (walls.length < beforeWallCount) {
    autoCorrections.push(
      isAr
        ? `دمج ${beforeWallCount - walls.length} جدار متداخل أو مكرر.`
        : `Merged ${beforeWallCount - walls.length} duplicate/overlapping wall(s).`,
    );
  }

  // 3. Seat slightly offset doors/windows cleanly onto nearest host wall centerline
  let seatedCount = 0;
  let unseatedCount = 0;
  const seatTol = Math.max(24, Math.min(rawAnalysis.imageWidth, rawAnalysis.imageHeight) * 0.045);
  const openings: BlueprintOpening[] = rawAnalysis.openings.map((op) => {
    let bestWall: BlueprintWallSegment | null = null;
    let bestDist = Infinity;
    let bestPt = { cx: op.x, cy: op.y };
    for (const w of walls) {
      const res = distPtSeg(op.x, op.y, w.x1, w.y1, w.x2, w.y2);
      if (res.dist < bestDist) {
        bestDist = res.dist;
        bestWall = w;
        bestPt = { cx: res.cx, cy: res.cy };
      }
    }
    if (bestWall && bestDist <= seatTol) {
      if (bestDist > 3) seatedCount++;
      return {
        ...op,
        x: bestPt.cx,
        y: bestPt.cy,
        orientation: bestWall.orientation === 'diag' ? op.orientation : bestWall.orientation,
        wallId: bestWall.id,
      };
    }
    unseatedCount++;
    items.push({
      id: makeId('cmp_op'),
      kind: 'opening',
      status: 'warning',
      label: isAr ? 'فتحة غير متصلة بجدار' : 'Opening not seated on wall',
      detail: isAr
        ? 'تم اكتشاف باب أو نافذة بعيداً عن الجدران — يرجى التحقق من موقعها.'
        : 'A door or window lies off all detected walls — please verify its placement.',
      x: op.x,
      y: op.y,
    });
    return { ...op };
  });

  if (seatedCount > 0) {
    autoCorrections.push(
      isAr
        ? `محاذاة ${seatedCount} باب/نافذة تلقائياً على مركز الجدار الأقرب.`
        : `Aligned ${seatedCount} door/window opening(s) onto their host wall centerlines.`,
    );
  }

  // 4. Ink coverage comparison against original blueprint pixels
  let inkCoveragePct = 78;
  if (rgba && rgba.length >= rawAnalysis.imageWidth * rawAnalysis.imageHeight * 4) {
    const diff = computeBlueprintDiffMetrics(
      rgba,
      rawAnalysis.imageWidth,
      rawAnalysis.imageHeight,
      walls,
      rawAnalysis.columns,
      rawAnalysis.thresholdUsed || 165,
    );
    inkCoveragePct = diff.inkCoveragePct;
    items.push({
      id: makeId('cmp_ink'),
      kind: 'ink_coverage',
      status: inkCoveragePct >= 55 ? 'match' : 'warning',
      label: isAr ? 'تطابق خطوط المخطط' : 'Blueprint line coverage',
      detail: isAr
        ? `نسبة تغطية الجدران والأعمدة لحبر المخطط الأصلي: ${inkCoveragePct}%`
        : `Walls and columns cover ${inkCoveragePct}% of detected blueprint ink.`,
    });
  }

  // 5. Building boundary comparison against wall extents
  const b = rawAnalysis.boundsPx;
  const wMinX = walls.length ? Math.min(...walls.flatMap((w) => [w.x1, w.x2])) : b.x;
  const wMaxX = walls.length ? Math.max(...walls.flatMap((w) => [w.x1, w.x2])) : b.x + b.width;
  const wMinY = walls.length ? Math.min(...walls.flatMap((w) => [w.y1, w.y2])) : b.y;
  const wMaxY = walls.length ? Math.max(...walls.flatMap((w) => [w.y1, w.y2])) : b.y + b.height;
  const wallBoxW = Math.max(10, wMaxX - wMinX);
  const wallBoxH = Math.max(10, wMaxY - wMinY);
  const widthDiff = Math.abs(wallBoxW - b.width) / Math.max(1, b.width);
  const heightDiff = Math.abs(wallBoxH - b.height) / Math.max(1, b.height);
  const boundaryMatchPct = Math.max(0, Math.min(100, Math.round((1 - (widthDiff + heightDiff) / 2) * 100)));

  items.push({
    id: makeId('cmp_bnd'),
    kind: 'boundary',
    status: boundaryMatchPct >= 88 ? 'match' : 'corrected',
    label: isAr ? 'مطابقة حدود المبنى الخارجية' : 'Exterior boundary match',
    detail: isAr
      ? `مطابقة الحدود الخارجية بنسبة ${boundaryMatchPct}% (${round2(wallBoxW * calibration.metersPerPixel)}م × ${round2(wallBoxH * calibration.metersPerPixel)}م).`
      : `Outer footprint matches ${boundaryMatchPct}% (${round2(wallBoxW * calibration.metersPerPixel)}m × ${round2(wallBoxH * calibration.metersPerPixel)}m).`,
    discrepancyPct: Math.round(((widthDiff + heightDiff) / 2) * 100),
  });

  // 6. Compare room dimensions vs printed room dimensions when present
  let roomCheckCount = 0;
  let roomGoodCount = 0;
  for (const rm of rawAnalysis.rooms) {
    if (rm.printedWidthM && rm.printedWidthM > 0.5) {
      roomCheckCount++;
      const measuredW = rm.widthPx * calibration.metersPerPixel;
      const pct = Math.abs(measuredW - rm.printedWidthM) / rm.printedWidthM;
      if (pct <= 0.15) roomGoodCount++;
      items.push({
        id: makeId('cmp_rm'),
        kind: 'room_dim',
        status: pct <= 0.15 ? 'match' : 'warning',
        label: rm.label,
        detail: isAr
          ? `العرض المحسوب ${round2(measuredW)}م مقابل المطبوع ${rm.printedWidthM}م (فرق ${Math.round(pct * 100)}%).`
          : `Measured ${round2(measuredW)}m vs printed ${rm.printedWidthM}m (${Math.round(pct * 100)}% diff).`,
        discrepancyPct: Math.round(pct * 100),
        x: rm.x + rm.widthPx / 2,
        y: rm.y + rm.heightPx / 2,
      });
    }
  }
  const roomDimMatchPct = roomCheckCount > 0 ? Math.round((roomGoodCount / roomCheckCount) * 100) : 90;

  const openingMatchPct =
    openings.length > 0 ? Math.round(((openings.length - unseatedCount) / openings.length) * 100) : 100;
  const wallAlignmentPct =
    walls.length > 0
      ? Math.round(
          (walls.filter((w) => w.orientation === 'h' || w.orientation === 'v').length / walls.length) * 100,
        )
      : 0;

  const overallMatchPct = Math.round(
    boundaryMatchPct * 0.28 +
      openingMatchPct * 0.22 +
      wallAlignmentPct * 0.2 +
      roomDimMatchPct * 0.15 +
      Math.max(55, inkCoveragePct) * 0.15,
  );

  // Sync updated bounds & relationships
  const nextBounds = { x: wMinX, y: wMinY, width: wallBoxW, height: wallBoxH };
  const rooms = rawAnalysis.rooms.map((r) => ({ ...r }));
  const roomRelationships = deriveRoomRelationships(rooms, walls, openings);

  const nextAnalysis: BlueprintAnalysisResult = {
    ...rawAnalysis,
    walls,
    openings,
    rooms,
    boundsPx: nextBounds,
    roomRelationships,
  };
  nextAnalysis.validationIssues = validateBlueprintGeometry(nextAnalysis, calibration);

  const comparison: BlueprintComparisonSummary = {
    overallMatchPct: Math.max(0, Math.min(100, overallMatchPct)),
    inkCoveragePct,
    boundaryMatchPct,
    wallAlignmentPct,
    openingMatchPct,
    roomDimMatchPct,
    autoCorrections,
    items,
  };

  return { analysis: nextAnalysis, comparison };
}

/**
 * Phase 2: Generates the structured Digital Plan Map JSON — single source of truth for 3D generation.
 */
export function buildDigitalPlanMap(
  analysis: BlueprintAnalysisResult,
  calibration: BlueprintScaleCalibration,
): BlueprintDigitalMap {
  const mpp = calibration.metersPerPixel;
  const bx = analysis.boundsPx.x;
  const by = analysis.boundsPx.y;

  const walls = analysis.walls.map((w) => {
    const x1M = round2((w.x1 - bx) * mpp);
    const y1M = round2((w.y1 - by) * mpp);
    const x2M = round2((w.x2 - bx) * mpp);
    const y2M = round2((w.y2 - by) * mpp);
    return {
      id: w.id,
      kind: w.kind,
      orientation: w.orientation,
      x1M,
      y1M,
      x2M,
      y2M,
      lengthM: round2(Math.hypot(x2M - x1M, y2M - y1M)),
      thicknessM: round2(w.thicknessMetersOverride ?? Math.max(0.08, Math.min(0.6, w.thicknessPx * mpp))),
      confidence: round2(w.confidence ?? 0.8),
    };
  });

  const extThicks = walls.filter((w) => w.kind === 'external_wall').map((w) => w.thicknessM);
  const intThicks = walls.filter((w) => w.kind === 'internal_wall').map((w) => w.thicknessM);

  const relMap = new Map<string, BlueprintRoomRelationship>();
  (analysis.roomRelationships || []).forEach((r) => relMap.set(r.roomId, r));

  const rooms = analysis.rooms.map((rm) => {
    const rel = relMap.get(rm.id);
    const widthM = round2(rm.widthPx * mpp);
    const depthM = round2(rm.heightPx * mpp);
    const areaM2 = round2(rm.areaPx * mpp * mpp);
    return {
      id: rm.id,
      label: rm.label,
      kind: rm.kind || 'room',
      xM: round2((rm.x - bx) * mpp),
      yM: round2((rm.y - by) * mpp),
      widthM,
      depthM,
      areaM2,
      perimeterM: round2(2 * (widthM + depthM)),
      printedWidthM: rm.printedWidthM,
      printedDepthM: rm.printedDepthM,
      printedAreaM2: rm.printedAreaM2,
      adjacentRoomIds: rel?.adjacentRoomIds || rm.adjacentRoomIds || [],
      wallIds: rel?.wallIds || [],
      openingIds: rel?.openingIds || [],
    };
  });

  const widthM = round2(analysis.boundsPx.width * mpp);
  const depthM = round2(analysis.boundsPx.height * mpp);
  const totalRoomArea = rooms.reduce((sum, r) => sum + r.areaM2, 0);

  return {
    version: '1.0',
    generatedAt: new Date().toISOString(),
    scanMethod: analysis.scanMethod || 'local_pixel',
    unit: calibration.unit,
    metersPerPixel: calibration.metersPerPixel,
    building: {
      widthM,
      depthM,
      totalAreaM2: round2(totalRoomArea > 0 ? totalRoomArea : widthM * depthM),
      externalWallThicknessM: round2(median(extThicks) || 0.25),
      internalWallThicknessM: round2(median(intThicks) || 0.15),
      boundaryPolygonM: (analysis.boundaryPolygon || [
        { x: bx, y: by },
        { x: bx + analysis.boundsPx.width, y: by },
        { x: bx + analysis.boundsPx.width, y: by + analysis.boundsPx.height },
        { x: bx, y: by + analysis.boundsPx.height },
      ]).map((p) => ({
        xM: round2((p.x - bx) * mpp),
        yM: round2((p.y - by) * mpp),
      })),
    },
    walls,
    rooms,
    openings: analysis.openings.map((o) => ({
      id: o.id,
      kind: o.kind,
      xM: round2((o.x - bx) * mpp),
      yM: round2((o.y - by) * mpp),
      widthM: round2(o.widthPx * mpp),
      orientation: o.orientation,
      swing: o.swing,
      wallId: o.wallId,
    })),
    columns: analysis.columns.map((c) => ({
      id: c.id,
      xM: round2((c.x - bx) * mpp),
      yM: round2((c.y - by) * mpp),
      widthM: round2(c.widthPx * mpp),
      depthM: round2(c.heightPx * mpp),
      shape: c.shape,
    })),
    stairs: analysis.stairs.map((st) => ({
      id: st.id,
      xM: round2((st.x - bx) * mpp),
      yM: round2((st.y - by) * mpp),
      widthM: round2(st.widthPx * mpp),
      depthM: round2(st.heightPx * mpp),
      orientation: st.orientation,
      stepsEstimate: st.stepsEstimate,
    })),
    symbols: (analysis.symbols || []).map((s) => ({
      id: s.id,
      kind: s.kind,
      label: s.label,
      xM: round2((s.x - bx) * mpp),
      yM: round2((s.y - by) * mpp),
      widthM: round2(s.widthPx * mpp),
      depthM: round2(s.heightPx * mpp),
    })),
    printedDimensions: analysis.dimensions.map((d) => ({
      text: d.text,
      valueMeters: d.valueMeters,
      unit: d.unit,
      xM: round2((d.x - bx) * mpp),
      yM: round2((d.y - by) * mpp),
    })),
  };
}

/**
 * Phase 5: Summarizes everything detected, match accuracy, auto-corrections, and uncertain items needing confirmation.
 */
export function buildScanReport(
  analysis: BlueprintAnalysisResult,
  digitalMap: BlueprintDigitalMap,
  comparison: BlueprintComparisonSummary,
  calibration: BlueprintScaleCalibration,
): BlueprintScanReport {
  const roomBreakdown: Record<string, number> = {};
  for (const r of analysis.rooms) {
    const k = r.kind || 'room';
    roomBreakdown[k] = (roomBreakdown[k] || 0) + 1;
  }

  const doors = analysis.openings.filter((o) => !o.kind.startsWith('window'));
  const windows = analysis.openings.filter((o) => o.kind.startsWith('window'));

  const scaleSource: BlueprintScanReport['scaleSource'] = calibration.p1 && calibration.p2
    ? 'manual'
    : analysis.dimensions.length > 0 && calibration.calibrated
      ? 'printed_dimension'
      : analysis.scanMethod === 'gemini_vision' && calibration.calibrated
        ? 'ai_estimate'
        : 'approximate';

  return {
    totalRooms: analysis.rooms.length,
    roomBreakdown,
    totalWalls: analysis.walls.length,
    externalWalls: analysis.walls.filter((w) => w.kind === 'external_wall').length,
    internalWalls: analysis.walls.filter((w) => w.kind === 'internal_wall').length,
    structuralWalls: analysis.walls.filter((w) => w.kind === 'structural_wall').length,
    totalDoors: doors.length,
    totalWindows: windows.length,
    totalColumns: analysis.columns.length,
    totalStairs: analysis.stairs.length,
    totalSymbols: analysis.symbols?.length || 0,
    totalAreaM2: digitalMap.building.totalAreaM2,
    outerWidthM: digitalMap.building.widthM,
    outerDepthM: digitalMap.building.depthM,
    scaleSource,
    scaleConfidence: analysis.scaleConfidence ?? (calibration.calibrated ? 0.9 : 0.45),
    scanMethod: analysis.scanMethod || 'local_pixel',
    matchPct: comparison.overallMatchPct,
    uncertainItems: analysis.uncertainItems || [],
    autoCorrections: comparison.autoCorrections,
  };
}

/**
 * Triggers a clean browser download of the generated Digital Plan Map JSON file.
 */
export function downloadDigitalPlanJson(digitalMap: BlueprintDigitalMap, filename = 'digital-plan-map.json'): void {
  const blob = new Blob([JSON.stringify(digitalMap, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
