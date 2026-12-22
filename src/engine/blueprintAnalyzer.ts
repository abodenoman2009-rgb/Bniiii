import type {
  BlueprintAnalysisResult,
  BlueprintColumn,
  BlueprintDimensionAnnotation,
  BlueprintDoorSwing,
  BlueprintOpening,
  BlueprintOpeningKind,
  BlueprintQualityMetrics,
  BlueprintRoom,
  BlueprintScaleCalibration,
  BlueprintScaleUnit,
  BlueprintStair,
  BlueprintValidationIssue,
  BlueprintWallKind,
  BlueprintWallSegment,
  BuildingElement,
  FloorLevel,
  LandConfig,
} from '../types/studio';
import { makeId } from './geometryMath';

export interface FileValidationResult {
  valid: boolean;
  errorCode?: 'unsupported_type' | 'file_too_large' | 'empty_file';
}

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 35 * 1024 * 1024; // 35 MB safety limit for mobile browsers

export function validateBlueprintFile(
  file: { name: string; type: string; size: number },
  kind: 'image' | 'pdf',
): FileValidationResult {
  if (!file || file.size <= 0) {
    return { valid: false, errorCode: 'empty_file' };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { valid: false, errorCode: 'file_too_large' };
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const mime = (file.type || '').toLowerCase();

  if (kind === 'pdf') {
    if (mime === 'application/pdf' || ext === 'pdf') {
      return { valid: true };
    }
    return { valid: false, errorCode: 'unsupported_type' };
  }

  // Some mobile browsers leave file.type empty for gallery images, so accept valid extension OR MIME
  if (IMAGE_MIMES.has(mime) || IMAGE_EXTS.has(ext)) {
    return { valid: true };
  }
  return { valid: false, errorCode: 'unsupported_type' };
}

export function unitToMetersFactor(unit: BlueprintScaleUnit): number {
  switch (unit) {
    case 'mm':
      return 0.001;
    case 'cm':
      return 0.01;
    case 'ft':
      return 0.3048;
    default:
      return 1;
  }
}

export function formatDistanceInUnit(meters: number, unit: BlueprintScaleUnit): string {
  const val = meters / unitToMetersFactor(unit);
  if (unit === 'mm') return `${Math.round(val)} mm`;
  if (unit === 'cm') return `${val.toFixed(1)} cm`;
  if (unit === 'ft') return `${val.toFixed(2)} ft`;
  return `${val.toFixed(2)} m`;
}

/**
 * Parses printed architectural dimension text (e.g. "12.50 m", "450cm", "3200mm", "14'-6\"", "4.80").
 * Returns null if the token is not a plausible building dimension.
 */
export function parsePrintedDimensionText(
  raw: string,
): { valueMeters: number; unit: BlueprintScaleUnit; rawValue: number } | null {
  const text = raw.trim().replace(/,/g, '.');
  if (!text || text.length > 20) return null;

  // Feet & inches format: e.g. 14'-6" or 14' 6"
  const ftInMatch = text.match(/^(\d{1,3})\s*['’]\s*-?\s*(\d{1,2}(?:\.\d+)?)?\s*["”]?$/);
  if (ftInMatch) {
    const feet = Number(ftInMatch[1]);
    const inches = ftInMatch[2] ? Number(ftInMatch[2]) : 0;
    const totalFt = feet + inches / 12;
    if (totalFt >= 1 && totalFt <= 400) {
      return { valueMeters: totalFt * 0.3048, unit: 'ft', rawValue: totalFt };
    }
    return null;
  }

  // Explicit unit suffix
  const unitMatch = text.match(/^(\d{1,5}(?:\.\d{1,3})?)\s*(mm|cm|m|ft|mtr|m\.)$/i);
  if (unitMatch) {
    const num = Number(unitMatch[1]);
    const uRaw = unitMatch[2].toLowerCase().replace('.', '');
    const unit: BlueprintScaleUnit =
      uRaw === 'mm' ? 'mm' : uRaw === 'cm' ? 'cm' : uRaw === 'ft' ? 'ft' : 'm';
    const meters = num * unitToMetersFactor(unit);
    if (meters >= 0.4 && meters <= 120) {
      return { valueMeters: meters, unit, rawValue: num };
    }
    return null;
  }

  // Bare decimal (common metric architectural plans e.g. "4.20", "12.50")
  const decMatch = text.match(/^(\d{1,3}\.\d{1,3})$/);
  if (decMatch) {
    const num = Number(decMatch[1]);
    if (num >= 0.6 && num <= 80) {
      return { valueMeters: num, unit: 'm', rawValue: num };
    }
  }

  // Bare 3-5 digit integer (common mm architectural plans e.g. "3600", "12000")
  const mmMatch = text.match(/^([1-9]\d{2,4})$/);
  if (mmMatch) {
    const num = Number(mmMatch[1]);
    const meters = num * 0.001;
    // Ignore likely room numbers/years (e.g. 2024, 1998) unless clean architectural multiple of 50mm
    if (meters >= 0.6 && meters <= 60 && num % 50 === 0) {
      return { valueMeters: meters, unit: 'mm', rawValue: num };
    }
  }

  return null;
}

export interface CropRect {
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
}

/**
 * Finds the bounding box of dark drawing ink to auto-trim blank outer margins.
 * Uses percentile trimming to avoid being pulled by tiny isolated specks near edges.
 */
export function detectContentCropBox(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inkThreshold = 210,
): CropRect {
  if (width < 4 || height < 4) return { x: 0, y: 0, w: 1, h: 1 };

  const step = Math.max(1, Math.floor(Math.min(width, height) / 400));
  const xs: number[] = [];
  const ys: number[] = [];

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      const lum = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      const alpha = rgba[idx + 3];
      if (alpha > 32 && lum < inkThreshold) {
        xs.push(x);
        ys.push(y);
      }
    }
  }

  if (xs.length < 10) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);

  // Use 0.5% / 99.5% bounds so stray border dust doesn't defeat auto-trim
  const lo = Math.floor(xs.length * 0.005);
  const hi = Math.min(xs.length - 1, Math.ceil(xs.length * 0.995));
  const minX = xs[lo];
  const maxX = xs[hi];
  const minY = ys[lo];
  const maxY = ys[hi];

  if (maxX <= minX || maxY <= minY) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }

  const padX = Math.max(6, Math.round((maxX - minX) * 0.03));
  const padY = Math.max(6, Math.round((maxY - minY) * 0.03));
  const x0 = Math.max(0, minX - padX);
  const y0 = Math.max(0, minY - padY);
  const x1 = Math.min(width - 1, maxX + padX);
  const y1 = Math.min(height - 1, maxY + padY);

  return {
    x: x0 / width,
    y: y0 / height,
    w: Math.max(0.08, (x1 - x0 + 1) / width),
    h: Math.max(0.08, (y1 - y0 + 1) / height),
  };
}

/**
 * Pure pixel-level brightness, contrast, background shadow cleanup, sharpening, and clarity enhancement.
 */
export function applyImageEnhancements(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  brightness: number,
  contrast: number,
  clarity: number,
  grayscale: boolean,
  extra?: { width?: number; height?: number; backgroundCleanup?: boolean; sharpen?: number; denoise?: boolean },
): void {
  const bOffset = brightness * 2.1;
  const cFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
  const clarityNorm = Math.max(0, Math.min(1, clarity / 100));

  for (let i = 0; i < src.length; i += 4) {
    let r = cFactor * (src[i] - 128) + 128 + bOffset;
    let g = cFactor * (src[i + 1] - 128) + 128 + bOffset;
    let b = cFactor * (src[i + 2] - 128) + 128 + bOffset;

    if (grayscale || clarityNorm > 0.02) {
      let lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (clarityNorm > 0.02) {
        const norm = Math.max(0, Math.min(1, lum / 255));
        const power = 1 + clarityNorm * 2.4;
        const crisp =
          norm < 0.62
            ? Math.pow(norm / 0.62, power) * 0.62
            : 1 - Math.pow((1 - norm) / 0.38, power) * 0.38;
        lum = crisp * 255;
      }
      if (grayscale) {
        r = lum;
        g = lum;
        b = lum;
      } else {
        const blend = clarityNorm * 0.85;
        r = r * (1 - blend) + lum * blend;
        g = g * (1 - blend) + lum * blend;
        b = b * (1 - blend) + lum * blend;
      }
    }

    dst[i] = Math.max(0, Math.min(255, r));
    dst[i + 1] = Math.max(0, Math.min(255, g));
    dst[i + 2] = Math.max(0, Math.min(255, b));
    dst[i + 3] = src[i + 3];
  }

  const w = extra?.width;
  const h = extra?.height;
  if (!w || !h || w < 8 || h < 8) return;

  // Optional local illumination flattening (removes uneven phone shadows)
  if (extra.backgroundCleanup) {
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      gray[i] = Math.round(0.299 * dst[i * 4] + 0.587 * dst[i * 4 + 1] + 0.114 * dst[i * 4 + 2]);
    }
    const norm = removeUnevenBackground(gray, w, h);
    for (let i = 0; i < w * h; i++) {
      const v = norm[i];
      if (grayscale) {
        dst[i * 4] = v;
        dst[i * 4 + 1] = v;
        dst[i * 4 + 2] = v;
      } else {
        const orig = Math.max(1, gray[i]);
        const ratio = Math.min(2.4, v / orig);
        dst[i * 4] = Math.min(255, dst[i * 4] * ratio);
        dst[i * 4 + 1] = Math.min(255, dst[i * 4 + 1] * ratio);
        dst[i * 4 + 2] = Math.min(255, dst[i * 4 + 2] * ratio);
      }
    }
  }

  // Optional lightweight 3×3 unsharp line sharpening
  if (extra.sharpen && extra.sharpen > 0) {
    const amount = Math.min(1.5, extra.sharpen / 65);
    const snap = new Uint8ClampedArray(dst);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const c = (y * w + x) * 4;
        const avg =
          ((snap[c - 4] + snap[c + 4] + snap[c - w * 4] + snap[c + w * 4]) * 0.25 +
            (snap[c - 4 - w * 4] + snap[c + 4 - w * 4] + snap[c - 4 + w * 4] + snap[c + 4 + w * 4]) * 0.25) *
          0.5;
        const lum = 0.299 * snap[c] + 0.587 * snap[c + 1] + 0.114 * snap[c + 2];
        const diff = lum - avg;
        dst[c] = Math.max(0, Math.min(255, snap[c] + diff * amount));
        dst[c + 1] = Math.max(0, Math.min(255, snap[c + 1] + diff * amount));
        dst[c + 2] = Math.max(0, Math.min(255, snap[c + 2] + diff * amount));
      }
    }
  }

  // Optional fast 3×3 salt-and-pepper noise suppression
  if (extra.denoise) {
    const snap = new Uint8ClampedArray(dst);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = (y * w + x) * 4;
        const lum = 0.299 * snap[idx] + 0.587 * snap[idx + 1] + 0.114 * snap[idx + 2];
        let darkN = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const n = ((y + dy) * w + (x + dx)) * 4;
            const nl = 0.299 * snap[n] + 0.587 * snap[n + 1] + 0.114 * snap[n + 2];
            if (nl < 165) darkN++;
            sumR += snap[n];
            sumG += snap[n + 1];
            sumB += snap[n + 2];
          }
        }
        // Only suppress isolated dark specks (<=1 dark neighbor) to avoid blurring crisp walls
        if (lum < 150 && darkN <= 1) {
          dst[idx] = Math.round(sumR / 8);
          dst[idx + 1] = Math.round(sumG / 8);
          dst[idx + 2] = Math.round(sumB / 8);
        }
      }
    }
  }
}

/**
 * Normalizes uneven lighting / shadows on phone photographs of paper plans
 * by estimating local paper brightness in coarse tiles and dividing it out.
 */
export function removeUnevenBackground(gray: Uint8Array, w: number, h: number): Uint8Array {
  const tile = Math.max(16, Math.round(Math.min(w, h) / 10));
  const cols = Math.max(1, Math.ceil(w / tile));
  const rows = Math.max(1, Math.ceil(h / tile));
  const bgGrid = new Float32Array(cols * rows);

  // Estimate paper background per tile using 85th percentile luminance
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hist = new Uint16Array(64);
      let count = 0;
      const y0 = r * tile;
      const y1 = Math.min(h, y0 + tile);
      const x0 = c * tile;
      const x1 = Math.min(w, x0 + tile);
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          hist[gray[y * w + x] >> 2]++;
          count++;
        }
      }
      const target = count * 0.85;
      let acc = 0;
      let p85 = 240;
      for (let b = 0; b < 64; b++) {
        acc += hist[b];
        if (acc >= target) {
          p85 = b * 4 + 2;
          break;
        }
      }
      bgGrid[r * cols + c] = Math.max(70, p85);
    }
  }

  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) / tile - 0.5;
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor(fy)));
    const r1 = Math.max(0, Math.min(rows - 1, r0 + 1));
    const ty = Math.max(0, Math.min(1, fy - r0));
    for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) / tile - 0.5;
      const c0 = Math.max(0, Math.min(cols - 1, Math.floor(fx)));
      const c1 = Math.max(0, Math.min(cols - 1, c0 + 1));
      const tx = Math.max(0, Math.min(1, fx - c0));
      const top = bgGrid[r0 * cols + c0] * (1 - tx) + bgGrid[r0 * cols + c1] * tx;
      const bot = bgGrid[r1 * cols + c0] * (1 - tx) + bgGrid[r1 * cols + c1] * tx;
      const localBg = top * (1 - ty) + bot * ty;
      const norm = (gray[y * w + x] / localBg) * 250;
      out[y * w + x] = Math.max(0, Math.min(255, Math.round(norm)));
    }
  }
  return out;
}

/** Removes isolated dark speckle pixels from a binary ink mask while preserving connected walls. */
export function despeckleBinary(binary: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(binary);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (binary[i] === 0) continue;
      let count = 0;
      if (binary[i - 1]) count++;
      if (binary[i + 1]) count++;
      if (binary[i - w]) count++;
      if (binary[i + w]) count++;
      if (binary[i - w - 1]) count++;
      if (binary[i - w + 1]) count++;
      if (binary[i + w - 1]) count++;
      if (binary[i + w + 1]) count++;
      if (count <= 1) out[i] = 0;
    }
  }
  return out;
}

/** Computes Otsu optimal binarization threshold for a grayscale buffer. */
function computeOtsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;

  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];

  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 155;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }
  return Math.max(80, Math.min(220, threshold));
}

/**
 * Estimates image skew angle (-10°..+10°) by maximizing horizontal+vertical projection variance
 * of dark drawing lines. Returns degrees to rotate by to straighten the drawing.
 */
export function detectSkewAngle(rgba: Uint8ClampedArray, width: number, height: number): number {
  const maxDim = 220;
  const s = Math.min(1, maxDim / Math.max(width, height));
  const gw = Math.max(24, Math.round(width * s));
  const gh = Math.max(24, Math.round(height * s));

  const inkPts: Array<[number, number]> = [];
  for (let gy = 0; gy < gh; gy += 1) {
    const sy = Math.min(height - 1, Math.floor(gy / s));
    for (let gx = 0; gx < gw; gx += 1) {
      const sx = Math.min(width - 1, Math.floor(gx / s));
      const idx = (sy * width + sx) * 4;
      const lum = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      if (rgba[idx + 3] > 40 && lum < 160) {
        inkPts.push([gx - gw / 2, gy - gh / 2]);
      }
    }
  }

  if (inkPts.length < 40) return 0;
  // Subsample uniformly for speed on dense CAD sheets
  const stride = Math.max(1, Math.floor(inkPts.length / 2600));
  const diag = Math.ceil(Math.hypot(gw, gh));
  const halfDiag = Math.floor(diag / 2);

  let bestAngle = 0;
  let bestScore = -1;
  let zeroScore = 0;

  for (let deg = -10; deg <= 10; deg += 0.5) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rowHist = new Uint16Array(diag);
    const colHist = new Uint16Array(diag);
    for (let i = 0; i < inkPts.length; i += stride) {
      const [px, py] = inkPts[i];
      const rx = Math.round(px * cos - py * sin) + halfDiag;
      const ry = Math.round(px * sin + py * cos) + halfDiag;
      if (ry >= 0 && ry < diag) rowHist[ry]++;
      if (rx >= 0 && rx < diag) colHist[rx]++;
    }
    let score = 0;
    for (let i = 0; i < diag; i++) {
      score += rowHist[i] * rowHist[i] + colHist[i] * colHist[i];
    }
    if (deg === 0) zeroScore = score;
    if (score > bestScore) {
      bestScore = score;
      bestAngle = deg;
    }
  }

  // Only recommend straightening if variance improves meaningfully over 0°
  if (Math.abs(bestAngle) < 0.5 || bestScore < zeroScore * 1.04) return 0;
  return bestAngle;
}

/**
 * Assesses uploaded blueprint image quality (sharpness, contrast, noise, lighting uniformity).
 */
export function assessImageQuality(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  detectedSkewDeg = 0,
): BlueprintQualityMetrics {
  const maxDim = 256;
  const s = Math.min(1, maxDim / Math.max(width, height));
  const gw = Math.max(16, Math.round(width * s));
  const gh = Math.max(16, Math.round(height * s));

  const gray = new Uint8Array(gw * gh);
  const hist = new Uint32Array(256);
  let darkCount = 0;

  for (let y = 0; y < gh; y++) {
    const sy = Math.min(height - 1, Math.floor(y / s));
    for (let x = 0; x < gw; x++) {
      const sx = Math.min(width - 1, Math.floor(x / s));
      const idx = (sy * width + sx) * 4;
      const lum = rgba[idx + 3] < 40
        ? 255
        : Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
      gray[y * gw + x] = lum;
      hist[lum]++;
      if (lum < 120) darkCount++;
    }
  }

  const total = gw * gh;
  const percentile = (p: number) => {
    const target = total * p;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= target) return i;
    }
    return 255;
  };

  const p05 = percentile(0.05);
  const p95 = percentile(0.95);
  const contrastSpread = Math.max(0, p95 - p05);
  const contrast = Math.min(100, Math.round((contrastSpread / 210) * 100));

  // Laplacian variance proxy for sharpness
  let lapSum = 0;
  let lapSq = 0;
  let lapCount = 0;
  let noiseSum = 0;
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const c = y * gw + x;
      const lap = 4 * gray[c] - gray[c - 1] - gray[c + 1] - gray[c - gw] - gray[c + gw];
      lapSum += lap;
      lapSq += lap * lap;
      lapCount++;
      if (Math.abs(lap) > 10 && Math.abs(lap) < 35) noiseSum++;
    }
  }
  const meanLap = lapSum / Math.max(1, lapCount);
  const lapVar = lapSq / Math.max(1, lapCount) - meanLap * meanLap;
  const sharpness = Math.min(100, Math.round((Math.sqrt(Math.max(0, lapVar)) / 42) * 100));
  const noiseLevel = Math.min(100, Math.round((noiseSum / Math.max(1, lapCount)) * 450));

  // Check corner illumination spread for uneven shadows
  const qMean = (x0: number, y0: number) => {
    let sum = 0;
    let cnt = 0;
    for (let y = y0; y < Math.min(gh, y0 + Math.floor(gh * 0.25)); y++) {
      for (let x = x0; x < Math.min(gw, x0 + Math.floor(gw * 0.25)); x++) {
        sum += gray[y * gw + x];
        cnt++;
      }
    }
    return sum / Math.max(1, cnt);
  };
  const qs = [
    qMean(0, 0),
    qMean(Math.floor(gw * 0.75), 0),
    qMean(0, Math.floor(gh * 0.75)),
    qMean(Math.floor(gw * 0.75), Math.floor(gh * 0.75)),
  ];
  const hasUnevenLighting = Math.max(...qs) - Math.min(...qs) > 28;
  const resolutionOk = Math.max(width, height) >= 500;

  return {
    sharpness,
    contrast,
    noiseLevel,
    resolutionOk,
    isBlurry: sharpness < 28,
    isLowContrast: contrast < 35,
    isInverted: darkCount > total * 0.65,
    detectedSkewDeg,
    hasUnevenLighting,
  };
}

interface RawRun {
  axis: 'h' | 'v';
  perp: number;
  start: number;
  end: number;
}

interface AxisBand {
  perpCenter: number;
  thickness: number;
  start: number;
  end: number;
  source: 'auto' | 'double_line';
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

/**
 * Deduplicates collinear overlapping walls, snaps T/L endpoints to exact mathematical intersections,
 * and trims micro-overshoots so generated 3D corners are watertight.
 */
export function snapAndJoinWallCorners(
  walls: BlueprintWallSegment[],
  snapTolPx = 18,
  overlapPerpTolPx = 12,
): BlueprintWallSegment[] {
  const cloned = walls.map((w) => ({ ...w }));

  // 1. Deduplicate / merge overlapping collinear H and V wall segments
  const dedupeAxis = (axis: 'h' | 'v') => {
    const group = cloned.filter((w) => w.orientation === axis);
    const keep: BlueprintWallSegment[] = [];
    group.sort((a, b) => {
      const la = Math.hypot(a.x2 - a.x1, a.y2 - a.y1);
      const lb = Math.hypot(b.x2 - b.x1, b.y2 - b.y1);
      return lb - la;
    });

    for (const w of group) {
      const wPerp = axis === 'h' ? (w.y1 + w.y2) / 2 : (w.x1 + w.x2) / 2;
      const wMin = axis === 'h' ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2);
      const wMax = axis === 'h' ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
      let merged = false;

      for (const k of keep) {
        const kPerp = axis === 'h' ? (k.y1 + k.y2) / 2 : (k.x1 + k.x2) / 2;
        if (Math.abs(kPerp - wPerp) > Math.max(overlapPerpTolPx, Math.max(k.thicknessPx, w.thicknessPx) * 0.7)) {
          continue;
        }
        const kMin = axis === 'h' ? Math.min(k.x1, k.x2) : Math.min(k.y1, k.y2);
        const kMax = axis === 'h' ? Math.max(k.x1, k.x2) : Math.max(k.y1, k.y2);
        const overlap = Math.min(kMax, wMax) - Math.max(kMin, wMin);
        if (overlap >= -2) {
          // Only merge truly duplicate/touching spans — do NOT bridge door gaps (> 2px)
          const avgPerp = (kPerp + wPerp) / 2;
          const nMin = Math.min(kMin, wMin);
          const nMax = Math.max(kMax, wMax);
          if (axis === 'h') {
            k.x1 = nMin;
            k.x2 = nMax;
            k.y1 = avgPerp;
            k.y2 = avgPerp;
          } else {
            k.y1 = nMin;
            k.y2 = nMax;
            k.x1 = avgPerp;
            k.x2 = avgPerp;
          }
          k.thicknessPx = Math.max(k.thicknessPx, w.thicknessPx);
          k.confidence = Math.max(k.confidence ?? 0.8, w.confidence ?? 0.8);
          if (w.kind === 'external_wall') k.kind = 'external_wall';
          merged = true;
          break;
        }
      }
      if (!merged) keep.push(w);
    }
    return keep;
  };

  const hWalls = dedupeAxis('h');
  const vWalls = dedupeAxis('v');
  const dWalls = cloned.filter((w) => w.orientation === 'diag');

  // 2. Snap L and T corner endpoints cleanly to intersecting perpendicular walls
  for (const hw of hWalls) {
    const hy = (hw.y1 + hw.y2) / 2;
    const hMinX = Math.min(hw.x1, hw.x2);
    const hMaxX = Math.max(hw.x1, hw.x2);
    for (const vw of vWalls) {
      const vx = (vw.x1 + vw.x2) / 2;
      const vMinY = Math.min(vw.y1, vw.y2);
      const vMaxY = Math.max(vw.y1, vw.y2);

      const yNearV = hy >= vMinY - snapTolPx && hy <= vMaxY + snapTolPx;
      const xNearH = vx >= hMinX - snapTolPx && vx <= hMaxX + snapTolPx;
      if (!yNearV || !xNearH) continue;

      // Snap horizontal endpoints to vertical wall centerline
      if (Math.abs(hw.x1 - vx) <= snapTolPx) hw.x1 = vx;
      if (Math.abs(hw.x2 - vx) <= snapTolPx) hw.x2 = vx;
      // Snap vertical endpoints to horizontal wall centerline
      if (Math.abs(vw.y1 - hy) <= snapTolPx) vw.y1 = hy;
      if (Math.abs(vw.y2 - hy) <= snapTolPx) vw.y2 = hy;
    }
  }

  return [...hWalls, ...vWalls, ...dWalls];
}

/**
 * Pure client-side high-precision architectural floor plan analyzer.
 * Handles solid thick walls, double-line hollow CAD walls, diagonal walls, columns,
 * staircases, doors/windows (with swing heuristic), thin-line annotation filtering,
 * corner snapping, polygon room tracing, and automatic validation.
 */
export function analyzeBlueprintPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  opts?: {
    sensitivity?: number;
    minWallRatio?: number;
    backgroundCleanup?: boolean;
    denoise?: boolean;
    filterThinLines?: boolean;
    dimensions?: BlueprintDimensionAnnotation[];
    calibration?: BlueprintScaleCalibration;
    abortCheck?: () => boolean;
  },
): BlueprintAnalysisResult {
  const maxGrid = 560;
  const scale = Math.min(1, maxGrid / Math.max(width, height));
  const gw = Math.max(32, Math.round(width * scale));
  const gh = Math.max(32, Math.round(height * scale));
  const invScaleX = width / gw;
  const invScaleY = height / gh;

  const quality = assessImageQuality(rgba, width, height, 0);

  let gray: Uint8Array<ArrayBufferLike> = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(height - 1, Math.floor(gy * invScaleY));
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(width - 1, Math.floor(gx * invScaleX));
      const idx = (sy * width + sx) * 4;
      const a = rgba[idx + 3];
      gray[gy * gw + gx] =
        a < 40
          ? 255
          : Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
    }
  }

  if (quality.isInverted) {
    for (let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i];
  }

  // Automatic or requested local background shadow cleanup
  if (opts?.backgroundCleanup || quality.hasUnevenLighting) {
    gray = removeUnevenBackground(gray, gw, gh);
  }

  const sensitivity = opts?.sensitivity ?? 0;
  const threshold = Math.max(55, Math.min(230, computeOtsuThreshold(gray) + sensitivity));
  let binary: Uint8Array<ArrayBufferLike> = new Uint8Array(gw * gh);
  for (let i = 0; i < gray.length; i++) {
    binary[i] = gray[i] < threshold ? 1 : 0;
  }

  if (opts?.denoise !== false) {
    binary = despeckleBinary(binary, gw, gh);
  }

  if (opts?.abortCheck?.()) {
    throw new Error('analysis_cancelled');
  }

  const minWallRatio = opts?.minWallRatio ?? 0.075;
  const minRunLen = Math.max(12, Math.round(Math.min(gw, gh) * minWallRatio));

  // 1. Extract continuous horizontal and vertical ink runs
  const runs: RawRun[] = [];
  for (let y = 0; y < gh; y++) {
    let start = -1;
    let gap = 0;
    for (let x = 0; x < gw; x++) {
      if (binary[y * gw + x] === 1) {
        if (start === -1) start = x;
        gap = 0;
      } else if (start !== -1) {
        gap++;
        if (gap > 2) {
          const end = x - gap;
          if (end - start + 1 >= minRunLen) {
            runs.push({ axis: 'h', perp: y, start, end });
          }
          start = -1;
          gap = 0;
        }
      }
    }
    if (start !== -1 && gw - 1 - start + 1 >= minRunLen) {
      runs.push({ axis: 'h', perp: y, start, end: gw - 1 });
    }
  }

  for (let x = 0; x < gw; x++) {
    let start = -1;
    let gap = 0;
    for (let y = 0; y < gh; y++) {
      if (binary[y * gw + x] === 1) {
        if (start === -1) start = y;
        gap = 0;
      } else if (start !== -1) {
        gap++;
        if (gap > 2) {
          const end = y - gap;
          if (end - start + 1 >= minRunLen) {
            runs.push({ axis: 'v', perp: x, start, end });
          }
          start = -1;
          gap = 0;
        }
      }
    }
    if (start !== -1 && gh - 1 - start + 1 >= minRunLen) {
      runs.push({ axis: 'v', perp: x, start, end: gh - 1 });
    }
  }

  // 2. Cluster adjacent runs into parallel bands (preserving exact stroke thickness!)
  const clusterAxis = (axis: 'h' | 'v'): AxisBand[] => {
    const sorted = runs
      .filter((r) => r.axis === axis)
      .sort((a, b) => a.perp - b.perp || a.start - b.start);
    const clusters: Array<{ perpMin: number; perpMax: number; start: number; end: number }> = [];

    for (const r of sorted) {
      let merged = false;
      for (const c of clusters) {
        const perpClose = r.perp - c.perpMax <= 2; // tight band so double-lines stay distinct!
        const overlap = Math.min(r.end, c.end) - Math.max(r.start, c.start);
        const minLen = Math.min(r.end - r.start, c.end - c.start);
        if (perpClose && overlap >= Math.max(5, minLen * 0.45)) {
          c.perpMax = Math.max(c.perpMax, r.perp);
          c.start = Math.min(c.start, r.start);
          c.end = Math.max(c.end, r.end);
          merged = true;
          break;
        }
      }
      if (!merged) {
        clusters.push({ perpMin: r.perp, perpMax: r.perp, start: r.start, end: r.end });
      }
    }

    const out: AxisBand[] = [];
    for (const c of clusters) {
      const perpCenter = (c.perpMin + c.perpMax) / 2;
      const thickness = Math.max(1, c.perpMax - c.perpMin + 1);
      if (thickness > Math.min(gw, gh) * 0.085) continue; // skip filled title blocks

      let joined = false;
      for (const prev of out) {
        if (Math.abs(prev.perpCenter - perpCenter) <= 2.5) {
          const gap = Math.max(c.start - prev.end, prev.start - c.end);
          if (gap <= 3) {
            prev.start = Math.min(prev.start, c.start);
            prev.end = Math.max(prev.end, c.end);
            prev.thickness = Math.max(prev.thickness, thickness);
            joined = true;
            break;
          }
        }
      }
      if (!joined) {
        out.push({ perpCenter, thickness, start: c.start, end: c.end, source: 'auto' });
      }
    }
    return out;
  };

  const hRaw = clusterAxis('h');
  const vRaw = clusterAxis('v');

  // 3. Separate genuine thick solid walls, double-line hollow CAD walls, and thin annotations!
  const filterThin = opts?.filterThinLines !== false;
  const maxThickVal = Math.max(
    0,
    ...hRaw.map((b) => b.thickness),
    ...vRaw.map((b) => b.thickness),
  );
  // Treat thin lines (<=3px, or <34% of max wall thickness on thick-wall plans) as candidates for
  // double-line hollow CAD wall pairing & stair tread detection before discarding thin annotations!
  const solidWallMinPx = filterThin
    ? Math.max(3, maxThickVal >= 5 ? Math.floor(maxThickVal * 0.34) : 3)
    : 1;

  const extractWallsAndRejectThin = (bands: AxisBand[], axis: 'h' | 'v'): { walls: AxisBand[]; filteredCount: number } => {
    const solid: AxisBand[] = [];
    const thin: AxisBand[] = [];
    for (const b of bands) {
      if (b.thickness >= solidWallMinPx) solid.push(b);
      else thin.push(b);
    }

    // Detect double-line hollow CAD walls by pairing two parallel thin bands separated by [3..15] grid px
    const usedThin = new Set<number>();
    const paired: AxisBand[] = [];
    const minDoubleGap = 3;
    const maxDoubleGap = Math.max(12, Math.round(Math.min(gw, gh) * 0.048));

    for (let i = 0; i < thin.length; i++) {
      if (usedThin.has(i)) continue;
      const a = thin[i];
      let bestJ = -1;
      let bestOverlap = 0;
      for (let j = i + 1; j < thin.length; j++) {
        if (usedThin.has(j)) continue;
        const b = thin[j];
        const dist = Math.abs(b.perpCenter - a.perpCenter);
        if (dist < minDoubleGap || dist > maxDoubleGap) continue;
        const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
        const minLen = Math.min(a.end - a.start, b.end - b.start);
        if (overlap >= Math.max(minRunLen * 0.85, minLen * 0.65) && overlap > bestOverlap) {
          // Verify interior band between a & b isn't dense text/dimension clutter
          const pMin = Math.floor(Math.min(a.perpCenter, b.perpCenter)) + 1;
          const pMax = Math.ceil(Math.max(a.perpCenter, b.perpCenter)) - 1;
          const s0 = Math.floor(Math.max(a.start, b.start));
          const s1 = Math.ceil(Math.min(a.end, b.end));
          let inkInside = 0;
          let totalInside = 0;
          if (pMax >= pMin && s1 > s0) {
            for (let s = s0; s <= s1; s += 2) {
              for (let p = pMin; p <= pMax; p++) {
                totalInside++;
                const idx = axis === 'h' ? p * gw + s : s * gw + p;
                if (binary[idx] === 1) inkInside++;
              }
            }
          }
          const density = totalInside > 0 ? inkInside / totalInside : 0;
          if (density < 0.45) {
            bestJ = j;
            bestOverlap = overlap;
          }
        }
      }

      if (bestJ !== -1) {
        const b = thin[bestJ];
        usedThin.add(i);
        usedThin.add(bestJ);
        const wallThick = Math.max(a.thickness + b.thickness, Math.abs(b.perpCenter - a.perpCenter) + 1);
        paired.push({
          perpCenter: (a.perpCenter + b.perpCenter) / 2,
          thickness: wallThick,
          start: Math.max(a.start, b.start),
          end: Math.min(a.end, b.end),
          source: 'double_line',
        });
      }
    }

    // If zero solid walls exist AND zero double-line pairs exist (pure thin single-line sketch),
    // gracefully fall back to treating long thin runs as walls so hand sketches still convert!
    if (solid.length === 0 && paired.length === 0 && thin.length >= 3) {
      const longThin = thin.filter((t) => t.end - t.start >= minRunLen * 1.4);
      return { walls: longThin, filteredCount: thin.length - longThin.length };
    }

    // Detect if two solid walls actually duplicate a thick single wall
    const combined = [...solid, ...paired];
    const filteredCount = thin.length - usedThin.size;
    return { walls: combined, filteredCount };
  };

  // Detect staircases from clusters of >= 5 evenly spaced parallel thin treads BEFORE discarding thin lines!
  const stairs: BlueprintStair[] = [];
  const findStairs = (thinList: AxisBand[], axis: 'h' | 'v') => {
    const used = new Set<number>();
    const sorted = [...thinList].sort((a, b) => a.perpCenter - b.perpCenter || a.start - b.start);
    for (let i = 0; i < sorted.length; i++) {
      if (used.has(i)) continue;
      const group: AxisBand[] = [sorted[i]];
      let lastPerp = sorted[i].perpCenter;
      const baseLen = sorted[i].end - sorted[i].start;
      const baseMid = (sorted[i].start + sorted[i].end) / 2;

      for (let j = i + 1; j < sorted.length; j++) {
        if (used.has(j)) continue;
        const cand = sorted[j];
        const step = cand.perpCenter - lastPerp;
        if (step < 3 || step > 22) continue;
        const len = cand.end - cand.start;
        const mid = (cand.start + cand.end) / 2;
        if (Math.abs(len - baseLen) <= baseLen * 0.25 && Math.abs(mid - baseMid) <= baseLen * 0.2) {
          group.push(cand);
          lastPerp = cand.perpCenter;
          used.add(j);
        }
      }

      if (group.length >= 5) {
        // Verify even spacing (std dev of steps is small)
        const steps: number[] = [];
        for (let k = 1; k < group.length; k++) steps.push(group[k].perpCenter - group[k - 1].perpCenter);
        const avgStep = steps.reduce((a, b) => a + b, 0) / steps.length;
        const maxDev = Math.max(...steps.map((s) => Math.abs(s - avgStep)));
        if (maxDev <= Math.max(3, avgStep * 0.35)) {
          const p0 = group[0].perpCenter;
          const p1 = group[group.length - 1].perpCenter;
          const s0 = Math.min(...group.map((g) => g.start));
          const s1 = Math.max(...group.map((g) => g.end));
          stairs.push({
            id: makeId('bs'),
            x: (axis === 'h' ? s0 : p0) * invScaleX,
            y: (axis === 'h' ? p0 : s0) * invScaleY,
            widthPx: (axis === 'h' ? s1 - s0 : p1 - p0) * invScaleX,
            heightPx: (axis === 'h' ? p1 - p0 : s1 - s0) * invScaleY,
            orientation: axis === 'h' ? 'v' : 'h', // travel direction is perpendicular to tread lines
            stepsEstimate: group.length,
            confidence: 0.78,
            source: 'auto',
          });
        }
      }
    }
  };
  const hThinAll = hRaw.filter((b) => b.thickness < solidWallMinPx);
  const vThinAll = vRaw.filter((b) => b.thickness < solidWallMinPx);
  findStairs(hThinAll, 'h');
  findStairs(vThinAll, 'v');

  // Prevent thin staircase tread lines from being mistakenly paired as hollow double-line CAD walls
  const isInsideStairBox = (bar: (typeof hRaw)[number], axis: 'h' | 'v'): boolean => {
    if (bar.thickness >= solidWallMinPx || stairs.length === 0) return false;
    const cx = (axis === 'h' ? (bar.start + bar.end) / 2 : bar.perpCenter) * invScaleX;
    const cy = (axis === 'h' ? bar.perpCenter : (bar.start + bar.end) / 2) * invScaleY;
    const pad = 6;
    return stairs.some(
      (st) =>
        cx >= st.x - pad &&
        cx <= st.x + st.widthPx + pad &&
        cy >= st.y - pad &&
        cy <= st.y + st.heightPx + pad,
    );
  };
  const hForWalls = hRaw.filter((b) => !isInsideStairBox(b, 'h'));
  const vForWalls = vRaw.filter((b) => !isInsideStairBox(b, 'v'));

  const hRes = extractWallsAndRejectThin(hForWalls, 'h');
  const vRes = extractWallsAndRejectThin(vForWalls, 'v');
  const hWalls = hRes.walls;
  const vWalls = vRes.walls;
  const filteredNoiseLines = hRes.filteredCount + vRes.filteredCount;

  // 4. Compute global wall footprint bounds & median wall thickness
  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  let bMaxY = -Infinity;
  for (const w of hWalls) {
    bMinX = Math.min(bMinX, w.start);
    bMaxX = Math.max(bMaxX, w.end);
    bMinY = Math.min(bMinY, w.perpCenter);
    bMaxY = Math.max(bMaxY, w.perpCenter);
  }
  for (const w of vWalls) {
    bMinX = Math.min(bMinX, w.perpCenter);
    bMaxX = Math.max(bMaxX, w.perpCenter);
    bMinY = Math.min(bMinY, w.start);
    bMaxY = Math.max(bMaxY, w.end);
  }

  const allThickGrid = [...hWalls, ...vWalls].map((w) => w.thickness);
  const medianThickGrid = median(allThickGrid) || 4;
  const extMargin = Math.max(8, Math.min(gw, gh) * 0.045);

  let walls: BlueprintWallSegment[] = [];
  for (const hw of hWalls) {
    const isExternal =
      Math.abs(hw.perpCenter - bMinY) <= extMargin ||
      Math.abs(hw.perpCenter - bMaxY) <= extMargin;
    const isStructural = !isExternal && hw.thickness >= medianThickGrid * 1.25;
    const kind: BlueprintWallKind = isExternal
      ? 'external_wall'
      : isStructural
        ? 'structural_wall'
        : 'internal_wall';
    walls.push({
      id: makeId('bw'),
      x1: hw.start * invScaleX,
      y1: hw.perpCenter * invScaleY,
      x2: hw.end * invScaleX,
      y2: hw.perpCenter * invScaleY,
      thicknessPx: Math.max(4, hw.thickness * invScaleY),
      orientation: 'h',
      kind,
      confidence: hw.source === 'double_line' ? 0.88 : 0.92,
      source: hw.source,
    });
  }

  for (const vw of vWalls) {
    const isExternal =
      Math.abs(vw.perpCenter - bMinX) <= extMargin ||
      Math.abs(vw.perpCenter - bMaxX) <= extMargin;
    const isStructural = !isExternal && vw.thickness >= medianThickGrid * 1.25;
    const kind: BlueprintWallKind = isExternal
      ? 'external_wall'
      : isStructural
        ? 'structural_wall'
        : 'internal_wall';
    walls.push({
      id: makeId('bw'),
      x1: vw.perpCenter * invScaleX,
      y1: vw.start * invScaleY,
      x2: vw.perpCenter * invScaleX,
      y2: vw.end * invScaleY,
      thicknessPx: Math.max(4, vw.thickness * invScaleX),
      orientation: 'v',
      kind,
      confidence: vw.source === 'double_line' ? 0.88 : 0.92,
      source: vw.source,
    });
  }

  // 5. Snap corners & deduplicate overlapping wall segments before opening/room detection
  walls = snapAndJoinWallCorners(
    walls,
    Math.max(12, Math.min(width, height) * 0.025),
    Math.max(8, medianThickGrid * invScaleX * 0.85),
  );

  // 6. Build wall-coverage mask so we can detect standalone Columns & residual Diagonal walls
  const coveredMask = new Uint8Array(gw * gh);
  for (const w of walls) {
    const x1 = Math.max(0, Math.min(gw - 1, Math.round(w.x1 / invScaleX)));
    const y1 = Math.max(0, Math.min(gh - 1, Math.round(w.y1 / invScaleY)));
    const x2 = Math.max(0, Math.min(gw - 1, Math.round(w.x2 / invScaleX)));
    const y2 = Math.max(0, Math.min(gh - 1, Math.round(w.y2 / invScaleY)));
    const pad = Math.max(4, Math.ceil((w.thicknessPx / invScaleX) * 0.75));
    if (w.orientation === 'h') {
      for (let x = Math.min(x1, x2) - 2; x <= Math.max(x1, x2) + 2; x++) {
        if (x < 0 || x >= gw) continue;
        for (let dy = -pad; dy <= pad; dy++) {
          const yy = y1 + dy;
          if (yy >= 0 && yy < gh) coveredMask[yy * gw + x] = 1;
        }
      }
    } else {
      for (let y = Math.min(y1, y2) - 2; y <= Math.max(y1, y2) + 2; y++) {
        if (y < 0 || y >= gh) continue;
        for (let dx = -pad; dx <= pad; dx++) {
          const xx = x1 + dx;
          if (xx >= 0 && xx < gw) coveredMask[y * gw + xx] = 1;
        }
      }
    }
  }

  // 7. Detect structural Columns (compact solid square/circular dark blobs)
  const columns: BlueprintColumn[] = [];
  const colVisited = new Uint8Array(gw * gh);
  const colQueue = new Int32Array(gw * gh);
  const minColSide = Math.max(5, Math.round(medianThickGrid * 0.9));
  const maxColSide = Math.max(20, Math.round(Math.min(gw, gh) * 0.065));

  for (let y = 2; y < gh - 2; y++) {
    for (let x = 2; x < gw - 2; x++) {
      const idx = y * gw + x;
      if (binary[idx] === 0 || coveredMask[idx] === 1 || colVisited[idx] === 1) continue;
      let head = 0;
      let tail = 0;
      colQueue[tail++] = idx;
      colVisited[idx] = 1;
      let minX = x, maxX = x, minY = y, maxY = y;
      while (head < tail && tail < 4000) {
        const cur = colQueue[head++];
        const cx = cur % gw;
        const cy = (cur - cx) / gw;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        const ns = [cur - 1, cur + 1, cur - gw, cur + gw];
        for (const n of ns) {
          if (n >= 0 && n < gw * gh && binary[n] === 1 && coveredMask[n] === 0 && colVisited[n] === 0) {
            colVisited[n] = 1;
            colQueue[tail++] = n;
          }
        }
      }
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const fillRatio = tail / Math.max(1, bw * bh);
      const aspect = bw / Math.max(1, bh);
      if (
        bw >= minColSide &&
        bw <= maxColSide &&
        bh >= minColSide &&
        bh <= maxColSide &&
        aspect >= 0.55 &&
        aspect <= 1.85 &&
        fillRatio >= 0.68
      ) {
        // Distinguish circular column vs rectangular column by fill ratio (~0.785 = pi/4)
        const isRound = fillRatio >= 0.68 && fillRatio <= 0.84 && aspect >= 0.82 && aspect <= 1.22;
        columns.push({
          id: makeId('bc'),
          x: ((minX + maxX) / 2) * invScaleX,
          y: ((minY + maxY) / 2) * invScaleY,
          widthPx: bw * invScaleX,
          heightPx: bh * invScaleY,
          shape: isRound ? 'round' : 'rect',
          confidence: Math.min(0.95, 0.55 + fillRatio * 0.4),
          source: 'auto',
        });
      }
    }
  }

  // 8. Detect Door & Window Openings from collinear wall gaps + swing arc heuristic
  const openings: BlueprintOpening[] = [];
  const maxDoorGap = Math.max(24, Math.min(gw, gh) * 0.24);
  const minOpenGap = Math.max(6, Math.min(gw, gh) * 0.02);

  const probeDoorArc = (
    cx: number,
    cy: number,
    gapPx: number,
    axis: 'h' | 'v',
  ): { found: boolean; swing: BlueprintDoorSwing } => {
    const r = gapPx * 0.85;
    let hitsPos = 0;
    let hitsNeg = 0;
    for (let a = 15; a <= 75; a += 6) {
      const rad = (a * Math.PI) / 180;
      const sx = axis === 'h' ? Math.round(cx - gapPx * 0.45 + Math.cos(rad) * r) : Math.round(cx + Math.sin(rad) * r);
      const sy = axis === 'h' ? Math.round(cy + Math.sin(rad) * r) : Math.round(cy - gapPx * 0.45 + Math.cos(rad) * r);
      if (sx >= 0 && sx < gw && sy >= 0 && sy < gh && binary[sy * gw + sx] === 1) hitsPos++;
      const sx2 = axis === 'h' ? Math.round(cx - gapPx * 0.45 + Math.cos(rad) * r) : Math.round(cx - Math.sin(rad) * r);
      const sy2 = axis === 'h' ? Math.round(cy - Math.sin(rad) * r) : Math.round(cy - gapPx * 0.45 + Math.cos(rad) * r);
      if (sx2 >= 0 && sx2 < gw && sy2 >= 0 && sy2 < gh && binary[sy2 * gw + sx2] === 1) hitsNeg++;
    }
    if (hitsPos >= 3 || hitsNeg >= 3) {
      return { found: true, swing: hitsPos >= hitsNeg ? 'in_left' : 'out_left' };
    }
    return { found: false, swing: 'in_left' };
  };

  const findOpeningsOnAxis = (axis: 'h' | 'v') => {
    const list = walls
      .filter((w) => w.orientation === axis)
      .map((w) => ({
        wall: w,
        perp: axis === 'h' ? (w.y1 + w.y2) / 2 / invScaleY : (w.x1 + w.x2) / 2 / invScaleX,
        start: axis === 'h' ? Math.min(w.x1, w.x2) / invScaleX : Math.min(w.y1, w.y2) / invScaleY,
        end: axis === 'h' ? Math.max(w.x1, w.x2) / invScaleX : Math.max(w.y1, w.y2) / invScaleY,
      }))
      .sort((a, b) => a.perp - b.perp || a.start - b.start);

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (Math.abs(a.perp - b.perp) > 7) continue;
        const gap = b.start - a.end;
        if (gap >= minOpenGap && gap <= maxDoorGap) {
          const mid = (a.end + b.start) / 2;
          const cx = axis === 'h' ? mid : a.perp;
          const cy = axis === 'h' ? a.perp : mid;
          const isExternal = a.wall.kind === 'external_wall' || b.wall.kind === 'external_wall';
          const arcCheck = probeDoorArc(cx, cy, gap, axis);

          let kind: BlueprintOpeningKind;
          if (arcCheck.found) {
            kind = gap > Math.min(gw, gh) * 0.14 ? 'double_door' : 'single_door';
          } else if (isExternal) {
            kind = gap > Math.min(gw, gh) * 0.17 ? 'window_panoramic' : 'window_standard';
          } else {
            kind = 'single_door';
          }

          openings.push({
            id: makeId('bo'),
            x: cx * invScaleX,
            y: cy * invScaleY,
            widthPx: gap * (axis === 'h' ? invScaleX : invScaleY),
            orientation: axis,
            kind,
            swing: arcCheck.swing,
            wallId: a.wall.id,
            confidence: arcCheck.found ? 0.9 : 0.72,
            source: 'auto',
          });
          break;
        }
      }
    }
  };
  findOpeningsOnAxis('h');
  findOpeningsOnAxis('v');

  // 9. Enclosed room flood fill with exact simplified polygon contour & corridor detection
  const rooms: BlueprintRoom[] = [];
  if (walls.length >= 3) {
    const mask = new Uint8Array(gw * gh);
    for (const w of walls) {
      const x1 = Math.max(0, Math.min(gw - 1, Math.round(w.x1 / invScaleX)));
      const y1 = Math.max(0, Math.min(gh - 1, Math.round(w.y1 / invScaleY)));
      const x2 = Math.max(0, Math.min(gw - 1, Math.round(w.x2 / invScaleX)));
      const y2 = Math.max(0, Math.min(gh - 1, Math.round(w.y2 / invScaleY)));
      if (w.orientation === 'h') {
        for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) {
          for (let dy = -2; dy <= 2; dy++) {
            const yy = y1 + dy;
            if (yy >= 0 && yy < gh) mask[yy * gw + x] = 1;
          }
        }
      } else {
        for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) {
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x1 + dx;
            if (xx >= 0 && xx < gw) mask[y * gw + xx] = 1;
          }
        }
      }
    }

    // Seal small wall-endpoint T-junction / corner gaps inside the segmentation mask ONLY
    // (never modifying exported wall coordinates) so rooms do not bleed through 1–18px drafting breaks.
    const maxSealDist = Math.max(10, Math.round(Math.min(gw, gh) * 0.055));
    const drawMaskThick = (x0: number, y0: number, x1: number, y1: number, halfT = 2) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let s = 0; s <= steps; s++) {
        const px = Math.round(x0 + ((x1 - x0) * s) / steps);
        const py = Math.round(y0 + ((y1 - y0) * s) / steps);
        for (let dy = -halfT; dy <= halfT; dy++) {
          const yy = py + dy;
          if (yy < 0 || yy >= gh) continue;
          for (let dx = -halfT; dx <= halfT; dx++) {
            const xx = px + dx;
            if (xx >= 0 && xx < gw) mask[yy * gw + xx] = 1;
          }
        }
      }
    };

    // 1) Seal detected opening gaps FIRST (perpendicular ±3px) so rays from interior wall stubs hit them
    for (const op of openings) {
      const cx = op.x / invScaleX;
      const cy = op.y / invScaleY;
      const half = op.widthPx / (op.orientation === 'h' ? invScaleX : invScaleY) / 2 + 4;
      if (op.orientation === 'h') {
        drawMaskThick(cx - half, cy, cx + half, cy, 3);
      } else {
        drawMaskThick(cx, cy - half, cx, cy + half, 3);
      }
    }

    // 2) Then bridge short endpoint breaks (<= maxSealDist) to walls or sealed openings
    for (const w of walls) {
      const x1 = w.x1 / invScaleX;
      const y1 = w.y1 / invScaleY;
      const x2 = w.x2 / invScaleX;
      const y2 = w.y2 / invScaleY;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 4) continue;
      const ux = (x2 - x1) / len;
      const uy = (y2 - y1) / len;
      for (const [ex, ey, dx, dy] of [
        [x1, y1, -ux, -uy],
        [x2, y2, ux, uy],
      ]) {
        for (let d = 3; d <= maxSealDist; d++) {
          const tx = Math.round(ex + dx * d);
          const ty = Math.round(ey + dy * d);
          if (tx < 0 || tx >= gw || ty < 0 || ty >= gh) break;
          if (mask[ty * gw + tx] === 1) {
            drawMaskThick(ex, ey, tx, ty, 2);
            break;
          }
        }
      }
    }

    const roomIdGrid = new Uint16Array(gw * gh);
    const minRoomCells = Math.max(60, Math.round(gw * gh * 0.012));
    const maxRoomCells = Math.round(gw * gh * 0.85);
    const queue = new Int32Array(gw * gh);

    let roomIndex = 0;
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        const startIdx = y * gw + x;
        if (mask[startIdx] === 1 || roomIdGrid[startIdx] !== 0) continue;

        roomIndex++;
        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        roomIdGrid[startIdx] = roomIndex;
        let touchesBorder = false;
        let rMinX = x;
        let rMaxX = x;
        let rMinY = y;
        let rMaxY = y;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % gw;
          const cy = (cur - cx) / gw;
          if (cx === 0 || cy === 0 || cx === gw - 1 || cy === gh - 1) touchesBorder = true;
          if (cx < rMinX) rMinX = cx;
          if (cx > rMaxX) rMaxX = cx;
          if (cy < rMinY) rMinY = cy;
          if (cy > rMaxY) rMaxY = cy;

          const ns = [cur - 1, cur + 1, cur - gw, cur + gw];
          for (const n of ns) {
            if (n >= 0 && n < gw * gh && mask[n] === 0 && roomIdGrid[n] === 0) {
              roomIdGrid[n] = roomIndex;
              queue[tail++] = n;
            }
          }
        }

        if (!touchesBorder && tail >= minRoomCells && tail <= maxRoomCells) {
          const roomNum = rooms.length + 1;
          const rx0 = rMinX * invScaleX;
          const ry0 = rMinY * invScaleY;
          const rw = (rMaxX - rMinX + 1) * invScaleX;
          const rh = (rMaxY - rMinY + 1) * invScaleY;
          const aspect = Math.max(rw, rh) / Math.max(1, Math.min(rw, rh));
          const isCorridor = aspect >= 2.75;
          const hasStairInside = stairs.some((st) => {
            const scx = st.x + st.widthPx / 2;
            const scy = st.y + st.heightPx / 2;
            return scx >= rx0 && scx <= rx0 + rw && scy >= ry0 && scy <= ry0 + rh;
          });

          // Build clean rectangular contour OR stepped L-shape contour isolated strictly to this roomId
          const rectRatio = tail / Math.max(1, (rMaxX - rMinX + 1) * (rMaxY - rMinY + 1));
          const polygon: Array<{ x: number; y: number }> = [
            { x: rx0, y: ry0 },
            { x: rx0 + rw, y: ry0 },
            { x: rx0 + rw, y: ry0 + rh },
            { x: rx0, y: ry0 + rh },
          ];
          if (rectRatio < 0.86) {
            const leftPts: Array<{ x: number; y: number }> = [];
            const rightPts: Array<{ x: number; y: number }> = [];
            const rowStep = Math.max(4, Math.floor((rMaxY - rMinY) / 14));
            for (let ry = rMinY; ry <= rMaxY; ry += rowStep) {
              let rowMin = -1;
              let rowMax = -1;
              for (let rx = rMinX; rx <= rMaxX; rx++) {
                if (roomIdGrid[ry * gw + rx] === roomIndex) {
                  if (rowMin === -1) rowMin = rx;
                  rowMax = rx;
                }
              }
              if (rowMin !== -1) {
                leftPts.push({ x: rowMin * invScaleX, y: ry * invScaleY });
                rightPts.push({ x: (rowMax + 1) * invScaleX, y: ry * invScaleY });
              }
            }
            if (leftPts.length >= 3) {
              polygon.length = 0;
              polygon.push(...leftPts, ...rightPts.reverse());
            }
          }

          const kind = hasStairInside ? 'stair_hall' : isCorridor ? 'corridor' : 'room';
          const label = hasStairInside
            ? `Stair Hall ${roomNum}`
            : isCorridor
              ? `Corridor ${roomNum}`
              : `Room ${roomNum}`;

          rooms.push({
            id: makeId('br'),
            label,
            kind,
            x: rx0,
            y: ry0,
            widthPx: rw,
            heightPx: rh,
            areaPx: tail * invScaleX * invScaleY,
            polygon,
          });
        }
      }
    }
  }

  const boundsPx = Number.isFinite(bMinX)
    ? {
        x: bMinX * invScaleX,
        y: bMinY * invScaleY,
        width: Math.max(10, (bMaxX - bMinX) * invScaleX),
        height: Math.max(10, (bMaxY - bMinY) * invScaleY),
      }
    : { x: 0, y: 0, width, height };

  const result: BlueprintAnalysisResult = {
    walls: walls.slice(0, 140),
    openings: openings.slice(0, 80),
    columns: columns.slice(0, 80),
    stairs: stairs.slice(0, 12),
    rooms: rooms.slice(0, 36),
    dimensions: opts?.dimensions || [],
    boundsPx,
    thresholdUsed: threshold,
    imageWidth: width,
    imageHeight: height,
    medianWallThicknessPx: medianThickGrid * invScaleX,
    filteredNoiseLines,
    quality,
  };

  result.validationIssues = validateBlueprintGeometry(result, opts?.calibration);
  return result;
}

/**
 * Automatic geometry & scale validator run before allowing final 3D generation.
 * Flags unresolved issues with exact blueprint coordinates so the user can inspect and fix them.
 */
export function validateBlueprintGeometry(
  analysis: BlueprintAnalysisResult,
  calibration?: BlueprintScaleCalibration,
): BlueprintValidationIssue[] {
  const issues: BlueprintValidationIssue[] = [];
  const walls = analysis.walls;

  if (walls.length === 0) {
    issues.push({
      id: makeId('vi'),
      code: 'no_walls_detected',
      severity: 'error',
      detail: 'No structural walls were detected. Adjust contrast/sensitivity or draw walls manually.',
    });
    return issues;
  }

  if (analysis.quality && (analysis.quality.isBlurry || analysis.quality.isLowContrast)) {
    issues.push({
      id: makeId('vi'),
      code: 'blurry_or_low_contrast',
      severity: 'warning',
      detail: 'Source image is blurry or low contrast. Verify every wall and opening before converting.',
    });
  }

  if (!calibration || (!calibration.calibrated && !calibration.overrideAccepted)) {
    issues.push({
      id: makeId('vi'),
      code: 'uncalibrated_scale',
      severity: 'error',
      detail: 'Drawing scale is not calibrated yet. Measure a known wall between two points before generating 3D.',
    });
  }

  // Check overlapping walls (same orientation & perpendicular proximity & high span overlap)
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const a = walls[i];
      const b = walls[j];
      if (a.orientation !== b.orientation || a.orientation === 'diag') continue;
      const pA = a.orientation === 'h' ? (a.y1 + a.y2) / 2 : (a.x1 + a.x2) / 2;
      const pB = b.orientation === 'h' ? (b.y1 + b.y2) / 2 : (b.x1 + b.x2) / 2;
      if (Math.abs(pA - pB) > Math.max(8, Math.min(a.thicknessPx, b.thicknessPx) * 0.65)) continue;
      const aMin = a.orientation === 'h' ? Math.min(a.x1, a.x2) : Math.min(a.y1, a.y2);
      const aMax = a.orientation === 'h' ? Math.max(a.x1, a.x2) : Math.max(a.y1, a.y2);
      const bMin = b.orientation === 'h' ? Math.min(b.x1, b.x2) : Math.min(b.y1, b.y2);
      const bMax = b.orientation === 'h' ? Math.max(b.x1, b.x2) : Math.max(b.y1, b.y2);
      const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin);
      if (overlap > Math.min(aMax - aMin, bMax - bMin) * 0.4) {
        issues.push({
          id: makeId('vi'),
          code: 'overlapping_walls',
          severity: 'warning',
          x: (a.x1 + a.x2) / 2,
          y: (a.y1 + a.y2) / 2,
          featureId: a.id,
          detail: 'Overlapping duplicate wall detected. Use Auto-Join or delete one segment.',
        });
      }
    }
  }

  // Check short wall fragments & slight off-axis angles
  const minDimPx = Math.min(analysis.imageWidth, analysis.imageHeight);
  const cornerTol = Math.max(16, minDimPx * 0.032);
  for (const w of walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (len < Math.max(18, minDimPx * 0.03)) {
      issues.push({
        id: makeId('vi'),
        code: 'short_wall_fragment',
        severity: 'warning',
        x: (w.x1 + w.x2) / 2,
        y: (w.y1 + w.y2) / 2,
        featureId: w.id,
        detail: `Very short wall fragment (${Math.round(len)}px) may be a symbol or text artifact.`,
      });
    }
    const angleDeg = Math.abs((Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * 180) / Math.PI);
    const devFrom90 = Math.min(angleDeg, Math.abs(angleDeg - 90), Math.abs(angleDeg - 180));
    if (devFrom90 > 0.8 && devFrom90 < 6) {
      issues.push({
        id: makeId('vi'),
        code: 'angle_off_axis',
        severity: 'warning',
        x: (w.x1 + w.x2) / 2,
        y: (w.y1 + w.y2) / 2,
        featureId: w.id,
        detail: `Wall is tilted ${devFrom90.toFixed(1)}° off axis. Straighten image or adjust endpoints.`,
      });
    }

    // Check unconnected endpoints (not touching any other wall OR an opening gap)
    const endpoints = [
      { x: w.x1, y: w.y1 },
      { x: w.x2, y: w.y2 },
    ];
    for (const pt of endpoints) {
      let connected = false;
      for (const other of walls) {
        if (other.id === w.id) continue;
        const d = distPointToSegment(pt.x, pt.y, other.x1, other.y1, other.x2, other.y2);
        if (d <= cornerTol) {
          connected = true;
          break;
        }
      }
      if (!connected) {
        for (const op of analysis.openings) {
          if (Math.hypot(pt.x - op.x, pt.y - op.y) <= op.widthPx * 0.95 + cornerTol * 0.8) {
            connected = true;
            break;
          }
        }
      }
      if (!connected) {
        issues.push({
          id: makeId('vi'),
          code: 'unconnected_endpoint',
          severity: 'info',
          x: pt.x,
          y: pt.y,
          featureId: w.id,
          detail: 'Wall endpoint is unconnected — check for a missing corner or opening.',
        });
      }
    }
  }

  // Check openings seated near a wall or gap
  for (const op of analysis.openings) {
    let nearWall = false;
    for (const w of walls) {
      if (distPointToSegment(op.x, op.y, w.x1, w.y1, w.x2, w.y2) <= op.widthPx * 0.8 + cornerTol) {
        nearWall = true;
        break;
      }
    }
    if (!nearWall) {
      issues.push({
        id: makeId('vi'),
        code: 'opening_outside_wall',
        severity: 'warning',
        x: op.x,
        y: op.y,
        featureId: op.id,
        detail: 'Door or window is not aligned with any wall segment.',
      });
    }
  }

  // Check columns outside building footprint
  const b = analysis.boundsPx;
  for (const col of analysis.columns) {
    if (
      col.x < b.x - cornerTol * 2 ||
      col.x > b.x + b.width + cornerTol * 2 ||
      col.y < b.y - cornerTol * 2 ||
      col.y > b.y + b.height + cornerTol * 2
    ) {
      issues.push({
        id: makeId('vi'),
        code: 'column_outside_footprint',
        severity: 'warning',
        x: col.x,
        y: col.y,
        featureId: col.id,
        detail: 'Column lies outside the main building footprint.',
      });
    }
  }

  // Check calibrated scale against PDF printed dimension annotations when available
  if (calibration?.calibrated && analysis.dimensions.length > 0) {
    const dim = analysis.dimensions.find((d) => d.widthPx && d.widthPx > 20);
    if (dim && dim.widthPx) {
      const measuredM = dim.widthPx * calibration.metersPerPixel;
      const diffRatio = Math.abs(measuredM - dim.valueMeters) / Math.max(0.1, dim.valueMeters);
      if (diffRatio > 0.12) {
        issues.push({
          id: makeId('vi'),
          code: 'scale_dimension_mismatch',
          severity: 'warning',
          x: dim.x,
          y: dim.y,
          detail: `Calibrated scale differs from printed dimension "${dim.text}" by ${Math.round(diffRatio * 100)}%.`,
        });
      }
    }
  }

  return issues.slice(0, 60);
}

function distPointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export interface BlueprintDiffMetrics {
  inkCoveragePct: number; // % of blueprint dark ink covered by reconstructed walls/columns
  unmatchedInkCount: number;
  wallPixelCount: number;
}

/**
 * Computes pixel coverage comparing original blueprint ink to reconstructed walls & columns.
 */
export function computeBlueprintDiffMetrics(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  walls: BlueprintWallSegment[],
  columns: BlueprintColumn[] = [],
  threshold = 175,
): BlueprintDiffMetrics {
  const maxGrid = 320;
  const s = Math.min(1, maxGrid / Math.max(width, height));
  const gw = Math.max(24, Math.round(width * s));
  const gh = Math.max(24, Math.round(height * s));
  const recon = new Uint8Array(gw * gh);

  for (const w of walls) {
    const x1 = w.x1 * s, y1 = w.y1 * s, x2 = w.x2 * s, y2 = w.y2 * s;
    const len = Math.max(1, Math.hypot(x2 - x1, y2 - y1));
    const halfT = Math.max(2, (w.thicknessPx * s) * 0.65);
    const steps = Math.ceil(len);
    for (let k = 0; k <= steps; k++) {
      const cx = x1 + ((x2 - x1) * k) / steps;
      const cy = y1 + ((y2 - y1) * k) / steps;
      for (let dy = -Math.ceil(halfT); dy <= Math.ceil(halfT); dy++) {
        for (let dx = -Math.ceil(halfT); dx <= Math.ceil(halfT); dx++) {
          const rx = Math.round(cx + dx);
          const ry = Math.round(cy + dy);
          if (rx >= 0 && rx < gw && ry >= 0 && ry < gh) recon[ry * gw + rx] = 1;
        }
      }
    }
  }
  for (const c of columns) {
    const x0 = Math.max(0, Math.floor((c.x - c.widthPx / 2) * s));
    const x1 = Math.min(gw - 1, Math.ceil((c.x + c.widthPx / 2) * s));
    const y0 = Math.max(0, Math.floor((c.y - c.heightPx / 2) * s));
    const y1 = Math.min(gh - 1, Math.ceil((c.y + c.heightPx / 2) * s));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) recon[y * gw + x] = 1;
  }

  let inkTotal = 0;
  let inkCovered = 0;
  let wallPixels = 0;
  for (let y = 0; y < gh; y++) {
    const sy = Math.min(height - 1, Math.floor(y / s));
    for (let x = 0; x < gw; x++) {
      const sx = Math.min(width - 1, Math.floor(x / s));
      const idx = (sy * width + sx) * 4;
      const lum = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      const isInk = rgba[idx + 3] > 40 && lum < threshold;
      const isRecon = recon[y * gw + x] === 1;
      if (isRecon) wallPixels++;
      if (isInk) {
        inkTotal++;
        if (isRecon) inkCovered++;
      }
    }
  }

  return {
    inkCoveragePct: inkTotal > 0 ? Math.round((inkCovered / inkTotal) * 100) : 0,
    unmatchedInkCount: Math.max(0, inkTotal - inkCovered),
    wallPixelCount: wallPixels,
  };
}

export interface BlueprintConversionOptions {
  floor: FloorLevel;
  metersPerPixel: number;
  wallHeight: number;
  externalThickness: number;
  internalThickness: number;
  includeSlab: boolean;
  includeFoundations: boolean;
  includeCeiling?: boolean;
  useMeasuredThickness?: boolean;
  originOffsetX?: number;
  originOffsetZ?: number;
  sourceBlueprintId?: string;
}

/**
 * Converts confirmed 2D architectural blueprint geometry into exact editable 3D BuildingElements.
 * Splits walls around seated doors & windows to produce true sill/lintel cutouts with zero z-fighting.
 */
export function convertBlueprintToElements(
  analysis: BlueprintAnalysisResult,
  options: BlueprintConversionOptions,
): { elements: BuildingElement[]; land: LandConfig } {
  const {
    floor,
    metersPerPixel,
    wallHeight,
    externalThickness,
    internalThickness,
    includeSlab,
    includeFoundations,
    includeCeiling = false,
    useMeasuredThickness = true,
    originOffsetX = 0,
    originOffsetZ = 0,
    sourceBlueprintId,
  } = options;

  const b = analysis.boundsPx;
  const cxPx = b.x + b.width / 2;
  const cyPx = b.y + b.height / 2;
  const buildW = Math.max(2, Math.round(b.width * metersPerPixel * 100) / 100);
  const buildD = Math.max(2, Math.round(b.height * metersPerPixel * 100) / 100);

  const elements: BuildingElement[] = [];
  const baseY = floor.elevation;
  const baseMeta = (featureId: string, role?: string): Record<string, string | number | boolean> => ({
    ...(sourceBlueprintId ? { sourceBlueprintId } : {}),
    blueprintFeatureId: featureId,
    ...(role ? { blueprintSegmentRole: role } : {}),
  });

  if (includeFoundations && floor.index === 0) {
    elements.push({
      id: makeId('bp_fd'),
      type: 'raft_foundation',
      category: 'foundations',
      name: 'Blueprint Foundation',
      floorId: floor.id,
      position: { x: originOffsetX, y: 0, z: originOffsetZ },
      rotation: { x: 0, y: 0, z: 0 },
      dimensions: {
        width: Math.round((buildW + 0.8) * 100) / 100,
        height: 0.35,
        depth: Math.round((buildD + 0.8) * 100) / 100,
      },
      materialId: 'concrete_dark',
      metadata: baseMeta('foundation', 'foundation'),
    });
  }

  const wallBaseY = includeFoundations && floor.index === 0 ? Math.max(baseY, 0.35) : baseY;

  if (includeSlab) {
    elements.push({
      id: makeId('bp_sl'),
      type: 'concrete_slab',
      category: 'slabs',
      name: `${floor.name} Slab`,
      floorId: floor.id,
      position: { x: originOffsetX, y: wallBaseY, z: originOffsetZ },
      rotation: { x: 0, y: 0, z: 0 },
      dimensions: {
        width: Math.round((buildW + 0.3) * 100) / 100,
        height: 0.16,
        depth: Math.round((buildD + 0.3) * 100) / 100,
      },
      materialId: 'marble_cream',
      metadata: baseMeta('slab', 'slab'),
    });
  }

  const seatedY = includeSlab ? wallBaseY + 0.16 : wallBaseY;

  // Map openings seated inside wall spans so we can create real physical wall cutouts
  const wallOpeningMap = new Map<string, Array<{ tCenter: number; halfT: number; op: BlueprintOpening }>>();
  const standaloneOpenings = new Set<string>();

  for (const op of analysis.openings) {
    let seated = false;
    for (const w of analysis.walls) {
      const lenPx = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      if (lenPx < 10) continue;
      const dist = distPointToSegment(op.x, op.y, w.x1, w.y1, w.x2, w.y2);
      if (dist <= Math.max(12, w.thicknessPx * 0.9)) {
        const t = ((op.x - w.x1) * (w.x2 - w.x1) + (op.y - w.y1) * (w.y2 - w.y1)) / (lenPx * lenPx);
        const halfT = op.widthPx / 2 / lenPx;
        if (t > 0.04 && t < 0.96) {
          const list = wallOpeningMap.get(w.id) || [];
          list.push({ tCenter: t, halfT, op });
          wallOpeningMap.set(w.id, list);
          seated = true;
          break;
        }
      }
    }
    if (!seated) standaloneOpenings.add(op.id);
  }

  // Generate walls (splitting around any seated door/window opening for true 3D cutouts!)
  for (const w of analysis.walls) {
    const lenPx = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const lenM = Math.round(lenPx * metersPerPixel * 100) / 100;
    if (lenM < 0.2) continue;
    const angle = Math.atan2(-(w.y2 - w.y1), w.x2 - w.x1);
    const isExt = w.kind === 'external_wall';
    const isStruct = w.kind === 'structural_wall';
    const defaultThick = isExt ? externalThickness : isStruct ? Math.max(externalThickness * 0.85, internalThickness) : internalThickness;
    const measuredM = Math.max(0.08, Math.min(0.8, Math.round(w.thicknessPx * metersPerPixel * 100) / 100));
    const thicknessM = w.thicknessMetersOverride ?? (useMeasuredThickness ? measuredM : defaultThick);
    const wallType = isExt ? 'external_wall' : isStruct ? 'concrete_wall' : 'internal_wall';
    const matId = isExt ? 'stucco_white' : isStruct ? 'concrete' : 'stucco_sand';
    const wallLabel = isExt ? 'External Wall' : isStruct ? 'Structural Wall' : 'Internal Wall';

    const pushSegment = (t0: number, t1: number, segY: number, segH: number, role: string) => {
      const segLenM = (t1 - t0) * lenM;
      if (segLenM < 0.08 || segH < 0.08) return;
      const sx1 = w.x1 + (w.x2 - w.x1) * t0;
      const sy1 = w.y1 + (w.y2 - w.y1) * t0;
      const sx2 = w.x1 + (w.x2 - w.x1) * t1;
      const sy2 = w.y1 + (w.y2 - w.y1) * t1;
      const midX = ((sx1 + sx2) / 2 - cxPx) * metersPerPixel + originOffsetX;
      const midZ = ((sy1 + sy2) / 2 - cyPx) * metersPerPixel + originOffsetZ;
      elements.push({
        id: makeId('bp_w'),
        type: wallType,
        category: 'walls',
        name: wallLabel,
        floorId: floor.id,
        position: {
          x: Math.round(midX * 1000) / 1000,
          y: Math.round(segY * 1000) / 1000,
          z: Math.round(midZ * 1000) / 1000,
        },
        rotation: { x: 0, y: Math.round(angle * 1000) / 1000, z: 0 },
        dimensions: {
          width: Math.round(segLenM * 1000) / 1000,
          height: Math.round(segH * 1000) / 1000,
          depth: Math.round(thicknessM * 1000) / 1000,
        },
        materialId: matId,
        metadata: baseMeta(w.id, role),
      });
    };

    const seatedOps = (wallOpeningMap.get(w.id) || []).sort((a, b) => a.tCenter - b.tCenter);
    if (seatedOps.length === 0) {
      pushSegment(0, 1, seatedY, wallHeight, 'full');
    } else {
      let cursor = 0;
      for (const entry of seatedOps) {
        const a = Math.max(cursor, entry.tCenter - entry.halfT);
        const bEnd = Math.min(1, entry.tCenter + entry.halfT);
        if (a - cursor > 0.01) pushSegment(cursor, a, seatedY, wallHeight, 'span');
        const op = entry.op;
        const isWin = op.kind === 'window_standard' || op.kind === 'window_panoramic';
        const sillH = isWin ? (op.sillHeightM ?? 0.9) : 0;
        const openH = op.openingHeightM ?? (isWin ? Math.min(1.35, wallHeight - sillH - 0.25) : Math.min(2.2, wallHeight - 0.25));
        if (isWin && sillH > 0.08) pushSegment(a, bEnd, seatedY, sillH, 'sill');
        const lintelY = seatedY + sillH + openH;
        const lintelH = wallHeight - (sillH + openH);
        if (lintelH > 0.08) pushSegment(a, bEnd, lintelY, lintelH, 'lintel');
        cursor = Math.max(cursor, bEnd);
      }
      if (1 - cursor > 0.01) pushSegment(cursor, 1, seatedY, wallHeight, 'span');
    }
  }

  // Generate Doors & Windows
  for (const op of analysis.openings) {
    const px = (op.x - cxPx) * metersPerPixel + originOffsetX;
    const pz = (op.y - cyPx) * metersPerPixel + originOffsetZ;
    const openW = Math.max(0.6, Math.min(4.8, Math.round(op.widthPx * metersPerPixel * 100) / 100));
    const isWin = op.kind === 'window_standard' || op.kind === 'window_panoramic';
    const sillH = isWin ? (op.sillHeightM ?? 0.9) : 0;
    const openH = op.openingHeightM ?? (isWin ? Math.min(1.35, wallHeight - sillH - 0.25) : Math.min(2.2, wallHeight - 0.25));
    const rotY = op.angleRad ?? (op.orientation === 'v' ? Math.PI / 2 : 0);

    elements.push({
      id: makeId('bp_op'),
      type: op.kind,
      category: 'openings',
      name: isWin
        ? op.kind === 'window_panoramic' ? 'Panoramic Window' : 'Window'
        : op.kind === 'double_door'
          ? 'Double Door'
          : op.kind === 'sliding_door'
            ? 'Sliding Door'
            : 'Single Door',
      floorId: floor.id,
      position: {
        x: Math.round(px * 1000) / 1000,
        y: Math.round((seatedY + sillH) * 1000) / 1000,
        z: Math.round(pz * 1000) / 1000,
      },
      rotation: { x: 0, y: rotY, z: 0 },
      dimensions: {
        width: openW,
        height: Math.round(Math.max(0.6, openH) * 1000) / 1000,
        depth: Math.round((externalThickness + 0.04) * 1000) / 1000,
      },
      materialId: isWin ? 'glass_clear' : 'wood_walnut',
      metadata: {
        ...baseMeta(op.id, standaloneOpenings.has(op.id) ? 'gap_opening' : 'cutout_opening'),
        ...(op.swing ? { doorSwing: op.swing } : {}),
      },
    });

    // For gap-detected openings (not seated inside a continuous wall span), add matching
    // sill (windows) and lintel (doors & windows) segments so the 3D opening reads as a true wall cutout.
    if (standaloneOpenings.has(op.id)) {
      const refWall =
        analysis.walls.find((w) => w.id === op.wallId) ||
        analysis.walls.reduce<BlueprintWallSegment | undefined>((best, w) => {
          const dW = distPointToSegment(op.x, op.y, w.x1, w.y1, w.x2, w.y2);
          if (!best) return w;
          const dB = distPointToSegment(op.x, op.y, best.x1, best.y1, best.x2, best.y2);
          return dW < dB ? w : best;
        }, undefined);
      const isExt = refWall ? refWall.kind === 'external_wall' : isWin;
      const isStruct = refWall ? refWall.kind === 'structural_wall' : false;
      const defaultThick = isExt
        ? externalThickness
        : isStruct
          ? Math.max(externalThickness * 0.85, internalThickness)
          : internalThickness;
      const measuredM = refWall
        ? Math.max(0.08, Math.min(0.8, Math.round(refWall.thicknessPx * metersPerPixel * 100) / 100))
        : defaultThick;
      const thicknessM = refWall?.thicknessMetersOverride ?? (useMeasuredThickness ? measuredM : defaultThick);
      const wallType = isExt ? 'external_wall' : isStruct ? 'concrete_wall' : 'internal_wall';
      const matId = isExt ? 'stucco_white' : isStruct ? 'concrete' : 'stucco_sand';

      if (isWin && sillH > 0.08) {
        elements.push({
          id: makeId('bp_ws'),
          type: wallType,
          category: 'walls',
          name: isExt ? 'External Wall' : 'Internal Wall',
          floorId: floor.id,
          position: {
            x: Math.round(px * 1000) / 1000,
            y: Math.round(seatedY * 1000) / 1000,
            z: Math.round(pz * 1000) / 1000,
          },
          rotation: { x: 0, y: rotY, z: 0 },
          dimensions: {
            width: Math.round(openW * 1000) / 1000,
            height: Math.round(sillH * 1000) / 1000,
            depth: Math.round(thicknessM * 1000) / 1000,
          },
          materialId: matId,
          metadata: baseMeta(op.id, 'sill'),
        });
      }
      const lintelY = seatedY + sillH + openH;
      const lintelH = wallHeight - (sillH + openH);
      if (lintelH > 0.08) {
        elements.push({
          id: makeId('bp_wl'),
          type: wallType,
          category: 'walls',
          name: isExt ? 'External Wall' : 'Internal Wall',
          floorId: floor.id,
          position: {
            x: Math.round(px * 1000) / 1000,
            y: Math.round(lintelY * 1000) / 1000,
            z: Math.round(pz * 1000) / 1000,
          },
          rotation: { x: 0, y: rotY, z: 0 },
          dimensions: {
            width: Math.round(openW * 1000) / 1000,
            height: Math.round(lintelH * 1000) / 1000,
            depth: Math.round(thicknessM * 1000) / 1000,
          },
          materialId: matId,
          metadata: baseMeta(op.id, 'lintel'),
        });
      }
    }
  }

  // Generate Structural Columns
  for (const col of analysis.columns) {
    const px = (col.x - cxPx) * metersPerPixel + originOffsetX;
    const pz = (col.y - cyPx) * metersPerPixel + originOffsetZ;
    const cw = Math.max(0.2, Math.min(1.2, Math.round(col.widthPx * metersPerPixel * 100) / 100));
    const cd = Math.max(0.2, Math.min(1.2, Math.round(col.heightPx * metersPerPixel * 100) / 100));
    elements.push({
      id: makeId('bp_col'),
      type: col.shape === 'round' ? 'circular_column' : 'concrete_column',
      category: 'columns',
      name: col.shape === 'round' ? 'Circular Column' : 'Concrete Column',
      floorId: floor.id,
      position: {
        x: Math.round(px * 1000) / 1000,
        y: Math.round(seatedY * 1000) / 1000,
        z: Math.round(pz * 1000) / 1000,
      },
      rotation: { x: 0, y: 0, z: 0 },
      dimensions: { width: cw, height: wallHeight, depth: cd },
      materialId: 'concrete',
      metadata: baseMeta(col.id, 'column'),
    });
  }

  // Generate Staircases
  for (const st of analysis.stairs) {
    const px = (st.x + st.widthPx / 2 - cxPx) * metersPerPixel + originOffsetX;
    const pz = (st.y + st.heightPx / 2 - cyPx) * metersPerPixel + originOffsetZ;
    const sw = Math.max(0.9, Math.round(st.widthPx * metersPerPixel * 100) / 100);
    const sd = Math.max(1.8, Math.round(st.heightPx * metersPerPixel * 100) / 100);
    elements.push({
      id: makeId('bp_st'),
      type: 'straight_stair',
      category: 'stairs',
      name: 'Staircase',
      floorId: floor.id,
      position: {
        x: Math.round(px * 1000) / 1000,
        y: Math.round(seatedY * 1000) / 1000,
        z: Math.round(pz * 1000) / 1000,
      },
      rotation: { x: 0, y: st.orientation === 'h' ? Math.PI / 2 : 0, z: 0 },
      dimensions: {
        width: st.orientation === 'h' ? sd : sw,
        height: wallHeight,
        depth: st.orientation === 'h' ? sw : sd,
      },
      materialId: 'concrete',
      metadata: baseMeta(st.id, 'stair'),
    });
  }

  // Optional Roof / Ceiling Panel (can be hidden in 3D preview to inspect room layout)
  if (includeCeiling) {
    elements.push({
      id: makeId('bp_ceil'),
      type: 'ceiling_panel',
      category: 'roofs',
      name: `${floor.name} Ceiling`,
      floorId: floor.id,
      position: { x: originOffsetX, y: Math.round((seatedY + wallHeight) * 1000) / 1000, z: originOffsetZ },
      rotation: { x: 0, y: 0, z: 0 },
      dimensions: {
        width: Math.round((buildW + 0.35) * 100) / 100,
        height: 0.16,
        depth: Math.round((buildD + 0.35) * 100) / 100,
      },
      materialId: 'stucco_white',
      metadata: baseMeta('ceiling', 'ceiling'),
    });
  }

  const land: LandConfig = {
    width: Math.max(14, Math.ceil(buildW + 8)),
    depth: Math.max(12, Math.ceil(buildD + 8)),
    showBoundary: true,
  };

  return { elements, land };
}

/**
 * Non-destructive 2D↔3D sync: replaces ONLY elements tagged with sourceBlueprintId
 * while keeping unrelated manually added elements intact.
 */
export function syncBlueprintIntoElements(
  existing: BuildingElement[],
  nextBlueprintElements: BuildingElement[],
  sourceBlueprintId: string,
): BuildingElement[] {
  const preserved = existing.filter((el) => el.metadata?.sourceBlueprintId !== sourceBlueprintId);
  return [...preserved, ...nextBlueprintElements];
}
