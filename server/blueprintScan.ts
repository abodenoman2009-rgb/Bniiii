import { GoogleGenAI } from '@google/genai';

export interface RawAIScanWall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  kind: 'external_wall' | 'internal_wall' | 'structural_wall';
  confidence: number;
}

export interface RawAIScanOpening {
  kind: 'single_door' | 'double_door' | 'sliding_door' | 'window_standard' | 'window_panoramic';
  x: number;
  y: number;
  width: number;
  orientation: 'h' | 'v' | 'diag';
  swing: 'in_left' | 'in_right' | 'out_left' | 'out_right';
  confidence: number;
}

export interface RawAIScanRoom {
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
}

export interface RawAIScanColumn {
  x: number;
  y: number;
  width: number;
  height: number;
  shape: 'rect' | 'round';
  confidence: number;
}

export interface RawAIScanStair {
  x: number;
  y: number;
  width: number;
  height: number;
  orientation: 'h' | 'v';
  stepsEstimate: number;
  confidence: number;
}

export interface RawAIScanSymbol {
  kind:
    | 'wc'
    | 'sink'
    | 'shower'
    | 'bathtub'
    | 'stove'
    | 'fridge'
    | 'counter'
    | 'bed'
    | 'sofa'
    | 'dining_table'
    | 'void_opening'
    | 'elevator'
    | 'shaft'
    | 'door_swing'
    | 'other';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
}

export interface RawAIScanDimension {
  text: string;
  valueMeters: number;
  unit: 'mm' | 'cm' | 'm' | 'ft';
  x: number;
  y: number;
  width: number;
  orientation: 'h' | 'v';
}

export interface RawAIScanUncertainItem {
  category: 'scale' | 'wall' | 'door' | 'window' | 'room' | 'symbol' | 'dimension' | 'boundary';
  title: string;
  description: string;
  suggestedAction: string;
  x?: number;
  y?: number;
  confidence: number;
}

export interface RawAIScanResult {
  buildingBounds: {
    x: number;
    y: number;
    width: number;
    height: number;
    polygon?: Array<{ x: number; y: number }>;
  };
  estimatedWidthM?: number;
  estimatedDepthM?: number;
  detectedUnit: 'mm' | 'cm' | 'm' | 'ft';
  scaleConfidence: number;
  scaleNote: string;
  walls: RawAIScanWall[];
  openings: RawAIScanOpening[];
  rooms: RawAIScanRoom[];
  columns: RawAIScanColumn[];
  stairs: RawAIScanStair[];
  symbols: RawAIScanSymbol[];
  dimensions: RawAIScanDimension[];
  uncertainItems: RawAIScanUncertainItem[];
}

const ALLOWED_WALL_KINDS = new Set(['external_wall', 'internal_wall', 'structural_wall']);
const ALLOWED_OPENING_KINDS = new Set([
  'single_door',
  'double_door',
  'sliding_door',
  'window_standard',
  'window_panoramic',
]);
const ALLOWED_SWINGS = new Set(['in_left', 'in_right', 'out_left', 'out_right']);
const ALLOWED_ROOM_KINDS = new Set([
  'room',
  'living',
  'majlis',
  'bedroom',
  'kitchen',
  'bathroom',
  'corridor',
  'entrance',
  'stair_hall',
  'storage',
]);
const ALLOWED_SYMBOL_KINDS = new Set([
  'wc',
  'sink',
  'shower',
  'bathtub',
  'stove',
  'fridge',
  'counter',
  'bed',
  'sofa',
  'dining_table',
  'void_opening',
  'elevator',
  'shaft',
  'door_swing',
  'other',
]);
const ALLOWED_UNITS = new Set(['mm', 'cm', 'm', 'ft']);
const ALLOWED_UNCERTAIN_CATS = new Set([
  'scale',
  'wall',
  'door',
  'window',
  'room',
  'symbol',
  'dimension',
  'boundary',
]);

const BLUEPRINT_SCAN_SCHEMA = {
  type: 'object',
  properties: {
    buildingBounds: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'Left edge of exterior building footprint (0..1000)' },
        y: { type: 'number', description: 'Top edge of exterior building footprint (0..1000)' },
        width: { type: 'number', description: 'Width of exterior building footprint (0..1000)' },
        height: { type: 'number', description: 'Height of exterior building footprint (0..1000)' },
        polygon: {
          type: 'array',
          description: 'Outer building contour vertices clockwise in 0..1000 coordinates',
          items: {
            type: 'object',
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
            },
            required: ['x', 'y'],
          },
        },
      },
      required: ['x', 'y', 'width', 'height'],
    },
    estimatedWidthM: { type: 'number', description: 'Total outer building width in meters if readable from dimensions or clearly inferable, else 0' },
    estimatedDepthM: { type: 'number', description: 'Total outer building depth in meters if readable from dimensions or clearly inferable, else 0' },
    detectedUnit: { type: 'string', description: 'One of: m, cm, mm, ft' },
    scaleConfidence: { type: 'number', description: '0..1 confidence that real-world scale in meters is accurate from printed dimensions' },
    scaleNote: { type: 'string', description: 'Short explanation of how scale was derived or why user confirmation is needed' },
    walls: {
      type: 'array',
      description: 'Every continuous exterior, structural, and interior wall segment centerline in 0..1000 normalized coords',
      items: {
        type: 'object',
        properties: {
          x1: { type: 'number' },
          y1: { type: 'number' },
          x2: { type: 'number' },
          y2: { type: 'number' },
          thickness: { type: 'number', description: 'Wall thickness in 0..1000 normalized coords (typically 6..25)' },
          kind: { type: 'string', description: 'external_wall | internal_wall | structural_wall' },
          confidence: { type: 'number' },
        },
        required: ['x1', 'y1', 'x2', 'y2', 'thickness', 'kind', 'confidence'],
      },
    },
    openings: {
      type: 'array',
      description: 'All doors and windows located on walls in 0..1000 coords',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', description: 'single_door | double_door | sliding_door | window_standard | window_panoramic' },
          x: { type: 'number', description: 'Center X (0..1000)' },
          y: { type: 'number', description: 'Center Y (0..1000)' },
          width: { type: 'number', description: 'Opening span length along wall (0..1000)' },
          orientation: { type: 'string', description: 'h | v | diag' },
          swing: { type: 'string', description: 'in_left | in_right | out_left | out_right' },
          confidence: { type: 'number' },
        },
        required: ['kind', 'x', 'y', 'width', 'orientation', 'confidence'],
      },
    },
    rooms: {
      type: 'array',
      description: 'Every enclosed room/space with label, functional type, bounding box (0..1000), printed dimensions if shown, and adjacent rooms',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Exact room name read from plan (preserve Arabic if Arabic)' },
          kind: { type: 'string', description: 'room | living | majlis | bedroom | kitchen | bathroom | corridor | entrance | stair_hall | storage' },
          x: { type: 'number', description: 'Left X (0..1000)' },
          y: { type: 'number', description: 'Top Y (0..1000)' },
          width: { type: 'number', description: 'Width (0..1000)' },
          height: { type: 'number', description: 'Height (0..1000)' },
          printedWidthM: { type: 'number', description: 'Printed width in meters if visible, else 0' },
          printedDepthM: { type: 'number', description: 'Printed depth in meters if visible, else 0' },
          printedAreaM2: { type: 'number', description: 'Printed area in m2 if visible, else 0' },
          polygon: {
            type: 'array',
            description: 'Optional room boundary vertices clockwise (0..1000) for L-shaped or irregular rooms',
            items: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
              },
              required: ['x', 'y'],
            },
          },
          adjacentLabels: {
            type: 'array',
            items: { type: 'string' },
            description: 'Names of neighboring connected rooms',
          },
          confidence: { type: 'number' },
        },
        required: ['label', 'kind', 'x', 'y', 'width', 'height', 'confidence'],
      },
    },
    columns: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          shape: { type: 'string', description: 'rect | round' },
          confidence: { type: 'number' },
        },
        required: ['x', 'y', 'width', 'height', 'shape', 'confidence'],
      },
    },
    stairs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          orientation: { type: 'string', description: 'h | v' },
          stepsEstimate: { type: 'number' },
          confidence: { type: 'number' },
        },
        required: ['x', 'y', 'width', 'height', 'orientation', 'stepsEstimate', 'confidence'],
      },
    },
    symbols: {
      type: 'array',
      description: 'Architectural symbols & fixtures (WC, sink, shower, bathtub, stove, fridge, counter, bed, sofa, dining_table, void_opening, elevator, shaft, other)',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string' },
          label: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          confidence: { type: 'number' },
        },
        required: ['kind', 'label', 'x', 'y', 'width', 'height', 'confidence'],
      },
    },
    dimensions: {
      type: 'array',
      description: 'Printed numeric dimensions on the drawing',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          valueMeters: { type: 'number' },
          unit: { type: 'string', description: 'mm | cm | m | ft' },
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          orientation: { type: 'string', description: 'h | v' },
        },
        required: ['text', 'valueMeters', 'unit', 'x', 'y', 'width', 'orientation'],
      },
    },
    uncertainItems: {
      type: 'array',
      description: 'Elements or dimensions that are blurry, illegible, or ambiguous and should be confirmed by the user instead of guessed',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'scale | wall | door | window | room | symbol | dimension | boundary' },
          title: { type: 'string' },
          description: { type: 'string' },
          suggestedAction: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          confidence: { type: 'number' },
        },
        required: ['category', 'title', 'description', 'suggestedAction', 'confidence'],
      },
    },
  },
  required: [
    'buildingBounds',
    'detectedUnit',
    'scaleConfidence',
    'scaleNote',
    'walls',
    'openings',
    'rooms',
    'columns',
    'stairs',
    'symbols',
    'dimensions',
    'uncertainItems',
  ],
};

function clampCoord(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1000, Math.round(n * 10) / 10));
}

function clampPos(val: unknown, maxVal = 1000): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(maxVal, Math.round(n * 10) / 10);
}

function clampConf(val: unknown, fallback = 0.7): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, Math.round(n * 100) / 100));
}

function safeStr(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeScanResult(raw: unknown): RawAIScanResult {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const bb = (obj.buildingBounds && typeof obj.buildingBounds === 'object'
    ? obj.buildingBounds
    : {}) as Record<string, unknown>;

  const polygonRaw = Array.isArray(bb.polygon) ? bb.polygon.slice(0, 40) : [];
  const polygon = polygonRaw
    .map((p) => {
      const po = p as Record<string, unknown>;
      return { x: clampCoord(po?.x), y: clampCoord(po?.y) };
    })
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

  const wallsRaw = Array.isArray(obj.walls) ? obj.walls.slice(0, 140) : [];
  const walls: RawAIScanWall[] = wallsRaw
    .map((w) => {
      const wo = w as Record<string, unknown>;
      const kind = ALLOWED_WALL_KINDS.has(String(wo?.kind))
        ? (String(wo.kind) as RawAIScanWall['kind'])
        : 'internal_wall';
      return {
        x1: clampCoord(wo?.x1),
        y1: clampCoord(wo?.y1),
        x2: clampCoord(wo?.x2),
        y2: clampCoord(wo?.y2),
        thickness: Math.max(3, Math.min(45, clampPos(wo?.thickness, 45) || 10)),
        kind,
        confidence: clampConf(wo?.confidence, 0.8),
      };
    })
    .filter((w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) >= 8);

  const openingsRaw = Array.isArray(obj.openings) ? obj.openings.slice(0, 90) : [];
  const openings: RawAIScanOpening[] = openingsRaw.map((o) => {
    const oo = o as Record<string, unknown>;
    const kind = ALLOWED_OPENING_KINDS.has(String(oo?.kind))
      ? (String(oo.kind) as RawAIScanOpening['kind'])
      : 'single_door';
    const orientRaw = String(oo?.orientation);
    const orientation: 'h' | 'v' | 'diag' =
      orientRaw === 'v' ? 'v' : orientRaw === 'diag' ? 'diag' : 'h';
    const swing = ALLOWED_SWINGS.has(String(oo?.swing))
      ? (String(oo.swing) as RawAIScanOpening['swing'])
      : 'in_left';
    return {
      kind,
      x: clampCoord(oo?.x),
      y: clampCoord(oo?.y),
      width: Math.max(12, Math.min(260, clampPos(oo?.width, 260) || 42)),
      orientation,
      swing,
      confidence: clampConf(oo?.confidence, 0.78),
    };
  });

  const roomsRaw = Array.isArray(obj.rooms) ? obj.rooms.slice(0, 48) : [];
  const rooms: RawAIScanRoom[] = roomsRaw
    .map((r) => {
      const ro = r as Record<string, unknown>;
      const kind = ALLOWED_ROOM_KINDS.has(String(ro?.kind))
        ? (String(ro.kind) as RawAIScanRoom['kind'])
        : 'room';
      const pw = Number(ro?.printedWidthM);
      const pd = Number(ro?.printedDepthM);
      const pa = Number(ro?.printedAreaM2);
      const rmPolyRaw = Array.isArray(ro?.polygon) ? ro.polygon.slice(0, 32) : [];
      const rmPoly = rmPolyRaw
        .map((p) => {
          const po = p as Record<string, unknown>;
          return { x: clampCoord(po?.x), y: clampCoord(po?.y) };
        })
        .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
      return {
        label: safeStr(ro?.label, 64) || 'Room',
        kind,
        x: clampCoord(ro?.x),
        y: clampCoord(ro?.y),
        width: Math.max(15, clampPos(ro?.width, 1000)),
        height: Math.max(15, clampPos(ro?.height, 1000)),
        polygon: rmPoly.length >= 3 ? rmPoly : undefined,
        printedWidthM: Number.isFinite(pw) && pw > 0.3 && pw < 100 ? Math.round(pw * 100) / 100 : undefined,
        printedDepthM: Number.isFinite(pd) && pd > 0.3 && pd < 100 ? Math.round(pd * 100) / 100 : undefined,
        printedAreaM2: Number.isFinite(pa) && pa > 0.5 && pa < 5000 ? Math.round(pa * 100) / 100 : undefined,
        adjacentLabels: Array.isArray(ro?.adjacentLabels)
          ? ro.adjacentLabels.slice(0, 12).map((s) => safeStr(s, 48)).filter(Boolean)
          : [],
        confidence: clampConf(ro?.confidence, 0.8),
      };
    })
    .filter((r) => r.width >= 15 && r.height >= 15);

  const columnsRaw = Array.isArray(obj.columns) ? obj.columns.slice(0, 80) : [];
  const columns: RawAIScanColumn[] = columnsRaw.map((c) => {
    const co = c as Record<string, unknown>;
    return {
      x: clampCoord(co?.x),
      y: clampCoord(co?.y),
      width: Math.max(8, Math.min(80, clampPos(co?.width, 80) || 18)),
      height: Math.max(8, Math.min(80, clampPos(co?.height, 80) || 18)),
      shape: String(co?.shape) === 'round' ? 'round' : 'rect',
      confidence: clampConf(co?.confidence, 0.75),
    };
  });

  const stairsRaw = Array.isArray(obj.stairs) ? obj.stairs.slice(0, 12) : [];
  const stairs: RawAIScanStair[] = stairsRaw.map((s) => {
    const so = s as Record<string, unknown>;
    return {
      x: clampCoord(so?.x),
      y: clampCoord(so?.y),
      width: Math.max(20, clampPos(so?.width, 600) || 80),
      height: Math.max(20, clampPos(so?.height, 600) || 120),
      orientation: String(so?.orientation) === 'h' ? 'h' : 'v',
      stepsEstimate: Math.max(4, Math.min(40, Math.round(Number(so?.stepsEstimate) || 14))),
      confidence: clampConf(so?.confidence, 0.78),
    };
  });

  const symbolsRaw = Array.isArray(obj.symbols) ? obj.symbols.slice(0, 80) : [];
  const symbols: RawAIScanSymbol[] = symbolsRaw.map((s) => {
    const so = s as Record<string, unknown>;
    const kind = ALLOWED_SYMBOL_KINDS.has(String(so?.kind))
      ? (String(so.kind) as RawAIScanSymbol['kind'])
      : 'other';
    return {
      kind,
      label: safeStr(so?.label, 48) || kind,
      x: clampCoord(so?.x),
      y: clampCoord(so?.y),
      width: Math.max(10, clampPos(so?.width, 400) || 32),
      height: Math.max(10, clampPos(so?.height, 400) || 32),
      confidence: clampConf(so?.confidence, 0.72),
    };
  });

  const dimsRaw = Array.isArray(obj.dimensions) ? obj.dimensions.slice(0, 60) : [];
  const dimensions: RawAIScanDimension[] = dimsRaw
    .map((d) => {
      const doObj = d as Record<string, unknown>;
      const vm = Number(doObj?.valueMeters);
      if (!Number.isFinite(vm) || vm <= 0.1 || vm > 250) return null;
      const unit = ALLOWED_UNITS.has(String(doObj?.unit))
        ? (String(doObj.unit) as RawAIScanDimension['unit'])
        : 'm';
      return {
        text: safeStr(doObj?.text, 32) || `${vm.toFixed(2)} m`,
        valueMeters: Math.round(vm * 1000) / 1000,
        unit,
        x: clampCoord(doObj?.x),
        y: clampCoord(doObj?.y),
        width: Math.max(8, clampPos(doObj?.width, 1000) || 60),
        orientation: String(doObj?.orientation) === 'v' ? ('v' as const) : ('h' as const),
      };
    })
    .filter((d): d is RawAIScanDimension => d !== null);

  const uncertainRaw = Array.isArray(obj.uncertainItems) ? obj.uncertainItems.slice(0, 24) : [];
  const uncertainItems: RawAIScanUncertainItem[] = uncertainRaw.map((u) => {
    const uo = u as Record<string, unknown>;
    const cat = ALLOWED_UNCERTAIN_CATS.has(String(uo?.category))
      ? (String(uo.category) as RawAIScanUncertainItem['category'])
      : 'room';
    return {
      category: cat,
      title: safeStr(uo?.title, 90) || 'Unclear item',
      description: safeStr(uo?.description, 260) || '',
      suggestedAction: safeStr(uo?.suggestedAction, 160) || '',
      x: uo?.x !== undefined ? clampCoord(uo.x) : undefined,
      y: uo?.y !== undefined ? clampCoord(uo.y) : undefined,
      confidence: clampConf(uo?.confidence, 0.45),
    };
  });

  const estW = Number(obj.estimatedWidthM);
  const estD = Number(obj.estimatedDepthM);
  const detectedUnit = ALLOWED_UNITS.has(String(obj.detectedUnit))
    ? (String(obj.detectedUnit) as RawAIScanResult['detectedUnit'])
    : 'm';

  return {
    buildingBounds: {
      x: clampCoord(bb.x),
      y: clampCoord(bb.y),
      width: Math.max(50, clampPos(bb.width, 1000) || 900),
      height: Math.max(50, clampPos(bb.height, 1000) || 900),
      polygon: polygon.length >= 3 ? polygon : undefined,
    },
    estimatedWidthM: Number.isFinite(estW) && estW > 1 && estW < 200 ? Math.round(estW * 100) / 100 : undefined,
    estimatedDepthM: Number.isFinite(estD) && estD > 1 && estD < 200 ? Math.round(estD * 100) / 100 : undefined,
    detectedUnit,
    scaleConfidence: clampConf(obj.scaleConfidence, 0.5),
    scaleNote: safeStr(obj.scaleNote, 260),
    walls,
    openings,
    rooms,
    columns,
    stairs,
    symbols,
    dimensions,
    uncertainItems,
  };
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

export function isGeminiVisionConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    cachedClient = null;
    cachedApiKey = '';
    return null;
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function extractInteractionText(interaction: unknown): string {
  const obj = interaction as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  if (typeof obj?.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj?.steps)) {
    const chunks: string[] = [];
    for (const step of obj.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            chunks.push(block.text);
          }
        }
      }
    }
    return chunks.join('\n').trim();
  }
  return '';
}

function makeTypedError(code: string, statusCode: number): Error & { statusCode: number } {
  const err = new Error(code) as Error & { statusCode: number };
  err.statusCode = statusCode;
  return err;
}

export async function runGeminiBlueprintScan(params: {
  imageBase64: string;
  mimeType: string;
  language: 'en' | 'ar';
  imageWidth: number;
  imageHeight: number;
}): Promise<RawAIScanResult> {
  const ai = getGeminiClient();
  if (!ai) {
    const err = new Error('GEMINI_API_KEY_MISSING');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const systemInstruction = `You are a senior architectural CAD digitization engineer.
Inspect the uploaded floor plan image with extreme geometric precision and extract every architectural element into the JSON schema.

Rules:
- ALL coordinates (x, y, x1, y1, x2, y2, width, height, thickness) MUST be normalized to a 0..1000 coordinate system where (0,0) is top-left and (1000,1000) is bottom-right of the image.
- Keep walls faithful to the REAL lines drawn in the image. Do NOT invent a generic rectangular building. Trace the exact exterior perimeter (including setbacks, L-shapes, courtyards, projections) and every internal partition wall.
- Represent each wall segment by its centerline (x1,y1) -> (x2,y2). Split or mark exterior walls as "external_wall", load-bearing/thick concrete walls as "structural_wall", and interior partitions as "internal_wall".
- Detect ALL doors (using swing arcs, breaks, double-leaf or sliding symbols) and ALL windows (glazed lines along exterior walls). Place opening (x,y) centered right on the wall line it belongs to, with its matching orientation ("h" or "v").
- Identify EVERY enclosed room, kitchen (مطبخ), bathroom (حمام/دورة مياه), majlis (مجلس), living room/hall (صالة/معيشة), bedroom (غرفة نوم), corridor/hallway (ممر), entrance (مدخل), stair hall (درج/سلم), and storage (مستودع). Preserve Arabic labels verbatim when written in Arabic.
- Read ALL printed numeric dimensions (in m, cm, mm, or ft). Convert valueMeters accurately. Use printed room and overall building dimensions to fill estimatedWidthM, estimatedDepthM, printedWidthM, printedDepthM, and printedAreaM2 whenever readable.
- Detect structural columns, staircases (with approximate tread count), and architectural symbols/fixtures (wc, sink, shower, bathtub, stove, fridge, counter, bed, sofa, dining_table, void_opening, elevator, shaft).
- List neighboring room labels in adjacentLabels where doors/passages connect rooms.
- If ANY element, room name, dimension, wall junction, or scale is blurry, unreadable, or ambiguous, DO NOT guess confidently: assign a lower confidence score (<0.65) and add a clear entry in uncertainItems asking the user to confirm it. Write uncertainItems titles/descriptions and scaleNote in ${params.language === 'ar' ? 'Arabic' : 'English'}.
- Return ONLY valid JSON strictly matching the schema.`;

  const userPrompt = `Analyze this architectural blueprint image (${params.imageWidth}x${params.imageHeight}px). Extract the complete geometry, exterior boundary, all exterior and interior walls, all rooms with types/dimensions/adjacencies, all doors and windows, columns, staircases, fixtures/symbols, printed dimension annotations, estimated building size in meters, and any uncertain items needing user confirmation.`;

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const requestPromise = ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: [
          {
            type: 'image',
            mime_type: params.mimeType,
            data: params.imageBase64,
          },
          {
            type: 'text',
            text: userPrompt,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BLUEPRINT_SCAN_SCHEMA,
        },
        generation_config: {
          thinking_level: 'high',
        },
        store: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        const timer = setTimeout(() => reject(makeTypedError('SCAN_TIMEOUT', 504)), 90_000);
        requestPromise.finally(() => clearTimeout(timer)).catch(() => undefined);
      });

      const interaction = await Promise.race([requestPromise, timeoutPromise]);

      const rawText = extractInteractionText(interaction);
      if (!rawText) {
        throw makeTypedError('EMPTY_MODEL_OUTPUT', 502);
      }

      // Safely strip optional markdown fences if any
      const cleaned = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        throw makeTypedError('INVALID_MODEL_JSON', 502);
      }

      const sanitized = sanitizeScanResult(parsed);
      if (sanitized.walls.length === 0 && sanitized.rooms.length === 0) {
        throw makeTypedError('EMPTY_BLUEPRINT_GEOMETRY', 422);
      }
      return sanitized;
    } catch (err) {
      lastError = err;
      const msg = String((err as Error)?.message || err);
      // Do not retry auth/quota/invalid-argument/empty-geometry errors
      if (
        msg.includes('403') ||
        msg.includes('400') ||
        msg.includes('401') ||
        msg.includes('404') ||
        msg.includes('429') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('NOT_FOUND') ||
        msg === 'EMPTY_BLUEPRINT_GEOMETRY' ||
        msg === 'SCAN_TIMEOUT'
      ) {
        break;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 650));
      }
    }
  }

  throw lastError;
}
