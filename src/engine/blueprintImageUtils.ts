import type {
  BlueprintColumn,
  BlueprintDimensionAnnotation,
  BlueprintWallSegment,
} from '../types/studio';
import {
  applyImageEnhancements,
  detectSkewAngle,
  parsePrintedDimensionText,
  type CropRect,
} from './blueprintAnalyzer';
import { makeId } from './geometryMath';

export interface BlueprintEditOptions {
  rotation90: number;          // 0, 90, 180, 270
  tiltDeg: number;             // -15..15
  perspectiveX: number;        // -0.25..0.25 horizontal keystone
  perspectiveY: number;        // -0.25..0.25 vertical keystone
  crop: CropRect;              // normalized 0..1 relative to rotated/warped frame
  brightness: number;          // -100..100
  contrast: number;            // -100..100
  clarity: number;             // 0..100
  sharpen: number;             // 0..100
  backgroundCleanup: boolean;  // removes uneven phone photo shadows
  denoise: boolean;            // suppresses salt-and-pepper dust specks
  grayscale: boolean;
}

export const DEFAULT_BLUEPRINT_EDIT: BlueprintEditOptions = {
  rotation90: 0,
  tiltDeg: 0,
  perspectiveX: 0,
  perspectiveY: 0,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  brightness: 0,
  contrast: 12,
  clarity: 30,
  sharpen: 15,
  backgroundCleanup: false,
  denoise: true,
  grayscale: false,
};

/**
 * Loads an image File (JPG, JPEG, PNG, WebP) from the device photo gallery
 * into a memory-safe HTMLCanvasElement capped at maxDim for iOS/Android stability.
 */
export async function loadImageFileToDataUrl(
  file: File,
  maxDim = 2200,
): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('corrupt_image'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (natW < 8 || natH < 8) {
      throw new Error('corrupt_image');
    }

    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const width = Math.max(16, Math.round(natW * scale));
    const height = Math.max(16, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas_unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
    const dataUrl = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.92);
    return { dataUrl, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Loads a dataURL into an HTMLImageElement for canvas processing.
 */
export function loadDataUrlImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('corrupt_image'));
    img.src = dataUrl;
  });
}

/**
 * Dynamically loads pdfjs-dist, renders up to maxPages locally, AND extracts printed
 * architectural dimension annotations from the PDF text layer (100% offline).
 */
export async function loadPdfFileToPages(
  file: File,
  maxPages = 5,
  onProgress?: (pct: number) => void,
): Promise<
  Array<{
    dataUrl: string;
    width: number;
    height: number;
    pageNum: number;
    dimensions: BlueprintDimensionAnnotation[];
  }>
> {
  const [pdfjsLib, workerUrlMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlMod.default;

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const totalPages = Math.min(pdf.numPages, maxPages);
  const pages: Array<{
    dataUrl: string;
    width: number;
    height: number;
    pageNum: number;
    dimensions: BlueprintDimensionAnnotation[];
  }> = [];

  for (let p = 1; p <= totalPages; p++) {
    const page = await pdf.getPage(p);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(2.4, 1800 / Math.max(baseVp.width, baseVp.height));
    const vp = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

    // Extract printed dimension labels from PDF text layer (no external OCR upload!)
    const dimensions: BlueprintDimensionAnnotation[] = [];
    try {
      const textContent = await page.getTextContent();
      for (const item of textContent.items) {
        if (!('str' in item) || typeof item.str !== 'string') continue;
        const parsed = parsePrintedDimensionText(item.str);
        if (!parsed) continue;
        const tx = item.transform;
        const [vx, vy] = vp.convertToViewportPoint(tx[4], tx[5]);
        if (vx < 0 || vx > canvas.width || vy < 0 || vy > canvas.height) continue;
        dimensions.push({
          id: makeId('pdim'),
          text: item.str.trim(),
          valueMeters: parsed.valueMeters,
          unit: parsed.unit,
          x: vx,
          y: vy,
          orientation: Math.abs(tx[1]) > Math.abs(tx[0]) ? 'v' : 'h',
        });
      }
    } catch {
      // Scanned image-only PDFs simply yield empty dimensions
    }

    pages.push({
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
      pageNum: p,
      dimensions: dimensions.slice(0, 48),
    });
    onProgress?.(Math.round((p / totalPages) * 100));
  }

  return pages;
}

/**
 * Estimates the fine skew angle (-10°..+10°) of an HTMLImageElement rotated by rotation90.
 */
export function detectImageSkew(img: HTMLImageElement, rotation90: number): number {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const rotNorm = ((rotation90 % 360) + 360) % 360;
  const swap = rotNorm === 90 || rotNorm === 270;
  const baseW = swap ? natH : natW;
  const baseH = swap ? natW : natH;
  const s = Math.min(1, 360 / Math.max(baseW, baseH));
  const w = Math.max(24, Math.round(baseW * s));
  const h = Math.max(24, Math.round(baseH * s));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.translate(w / 2, h / 2);
  ctx.rotate((rotNorm * Math.PI) / 180);
  const drawW = swap ? h : w;
  const drawH = swap ? w : h;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

  const data = ctx.getImageData(0, 0, w, h);
  return -detectSkewAngle(data.data, w, h);
}

/**
 * Applies bilinear keystone warp for perspective/tilt correction on an architectural photo.
 */
function applyPerspectiveWarp(
  srcCanvas: HTMLCanvasElement,
  px: number,
  py: number,
): HTMLCanvasElement {
  if (Math.abs(px) < 0.005 && Math.abs(py) < 0.005) return srcCanvas;

  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = w;
  dstCanvas.height = h;
  const dstCtx = dstCanvas.getContext('2d', { willReadFrequently: true });
  if (!dstCtx) return srcCanvas;

  dstCtx.fillStyle = '#FFFFFF';
  dstCtx.fillRect(0, 0, w, h);

  const strips = 40;
  if (Math.abs(px) >= 0.005) {
    const stripH = h / strips;
    for (let i = 0; i < strips; i++) {
      const t = i / Math.max(1, strips - 1);
      const inset = px > 0 ? px * (1 - t) : Math.abs(px) * t;
      const sx = Math.max(0, inset * w * 0.5);
      const sw = Math.max(10, w - inset * w);
      dstCtx.drawImage(
        srcCanvas,
        sx,
        i * stripH,
        sw,
        stripH + 1,
        0,
        i * stripH,
        w,
        stripH + 1,
      );
    }
  } else {
    dstCtx.drawImage(srcCanvas, 0, 0);
  }

  if (Math.abs(py) >= 0.005) {
    const mid = document.createElement('canvas');
    mid.width = w;
    mid.height = h;
    const midCtx = mid.getContext('2d', { willReadFrequently: true });
    if (midCtx) {
      midCtx.fillStyle = '#FFFFFF';
      midCtx.fillRect(0, 0, w, h);
      const stripW = w / strips;
      for (let i = 0; i < strips; i++) {
        const t = i / Math.max(1, strips - 1);
        const inset = py > 0 ? py * (1 - t) : Math.abs(py) * t;
        const sy = Math.max(0, inset * h * 0.5);
        const sh = Math.max(10, h - inset * h);
        midCtx.drawImage(
          dstCanvas,
          i * stripW,
          sy,
          stripW + 1,
          sh,
          i * stripW,
          0,
          stripW + 1,
          h,
        );
      }
      return mid;
    }
  }

  return dstCanvas;
}

/**
 * Renders the full edited blueprint pipeline (rotate 90°, fine tilt, perspective keystone,
 * crop margins, uneven shadow cleanup, noise removal, sharpening, brightness/contrast/clarity).
 */
export function renderEditedBlueprintCanvas(
  img: HTMLImageElement,
  opts: BlueprintEditOptions,
  maxOutDim = 1600,
): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const rotNorm = ((opts.rotation90 % 360) + 360) % 360;
  const swap = rotNorm === 90 || rotNorm === 270;

  const baseW = swap ? natH : natW;
  const baseH = swap ? natW : natH;
  const preScale = Math.min(1, maxOutDim / Math.max(baseW, baseH));
  const workW = Math.max(32, Math.round(baseW * preScale));
  const workH = Math.max(32, Math.round(baseH * preScale));

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = workW;
  rotCanvas.height = workH;
  const rotCtx = rotCanvas.getContext('2d', { willReadFrequently: true })!;
  rotCtx.fillStyle = '#FFFFFF';
  rotCtx.fillRect(0, 0, workW, workH);
  rotCtx.save();
  rotCtx.translate(workW / 2, workH / 2);
  rotCtx.rotate(((rotNorm + opts.tiltDeg) * Math.PI) / 180);
  const drawW = swap ? workH : workW;
  const drawH = swap ? workW : workH;
  rotCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  rotCtx.restore();

  const warpedCanvas = applyPerspectiveWarp(rotCanvas, opts.perspectiveX, opts.perspectiveY);

  const cx = Math.max(0, Math.min(0.92, opts.crop.x));
  const cy = Math.max(0, Math.min(0.92, opts.crop.y));
  const cw = Math.max(0.08, Math.min(1 - cx, opts.crop.w));
  const ch = Math.max(0.08, Math.min(1 - cy, opts.crop.h));

  const sx = Math.round(cx * warpedCanvas.width);
  const sy = Math.round(cy * warpedCanvas.height);
  const sw = Math.max(16, Math.round(cw * warpedCanvas.width));
  const sh = Math.max(16, Math.round(ch * warpedCanvas.height));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = sw;
  outCanvas.height = sh;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true })!;
  outCtx.fillStyle = '#FFFFFF';
  outCtx.fillRect(0, 0, sw, sh);
  outCtx.drawImage(warpedCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

  if (
    opts.brightness !== 0 ||
    opts.contrast !== 0 ||
    opts.clarity > 0 ||
    opts.sharpen > 0 ||
    opts.backgroundCleanup ||
    opts.denoise ||
    opts.grayscale
  ) {
    const imgData = outCtx.getImageData(0, 0, sw, sh);
    applyImageEnhancements(
      imgData.data,
      imgData.data,
      opts.brightness,
      opts.contrast,
      opts.clarity,
      opts.grayscale,
      {
        width: sw,
        height: sh,
        backgroundCleanup: opts.backgroundCleanup,
        sharpen: opts.sharpen,
        denoise: opts.denoise,
      },
    );
    outCtx.putImageData(imgData, 0, 0);
  }

  return outCanvas;
}

/**
 * Generates a visual difference-highlighting data URL comparing original dark blueprint ink
 * against reconstructed walls/columns:
 * - Emerald Green = Matched blueprint ink explained by reconstructed walls
 * - Red           = Original ink missing from reconstruction (check for missing walls/symbols)
 * - Royal Blue    = Reconstructed wall geometry where source image had blank space
 */
export function renderBlueprintDiffDataUrl(
  sourceCanvas: HTMLCanvasElement,
  walls: BlueprintWallSegment[],
  columns: BlueprintColumn[] = [],
  threshold = 175,
): string {
  const maxW = 720;
  const scale = Math.min(1, maxW / Math.max(sourceCanvas.width, sourceCanvas.height));
  const w = Math.max(32, Math.round(sourceCanvas.width * scale));
  const h = Math.max(32, Math.round(sourceCanvas.height * scale));

  const srcC = document.createElement('canvas');
  srcC.width = w;
  srcC.height = h;
  const sCtx = srcC.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return '';
  sCtx.fillStyle = '#FFFFFF';
  sCtx.fillRect(0, 0, w, h);
  sCtx.drawImage(sourceCanvas, 0, 0, w, h);
  const srcData = sCtx.getImageData(0, 0, w, h);

  // Rasterize reconstructed walls & columns onto mask canvas
  const mC = document.createElement('canvas');
  mC.width = w;
  mC.height = h;
  const mCtx = mC.getContext('2d', { willReadFrequently: true });
  if (!mCtx) return '';
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, w, h);
  mCtx.strokeStyle = '#FFFFFF';
  mCtx.lineCap = 'square';
  for (const wall of walls) {
    mCtx.lineWidth = Math.max(4, wall.thicknessPx * scale);
    mCtx.beginPath();
    mCtx.moveTo(wall.x1 * scale, wall.y1 * scale);
    mCtx.lineTo(wall.x2 * scale, wall.y2 * scale);
    mCtx.stroke();
  }
  mCtx.fillStyle = '#FFFFFF';
  for (const col of columns) {
    mCtx.fillRect(
      (col.x - col.widthPx / 2) * scale,
      (col.y - col.heightPx / 2) * scale,
      col.widthPx * scale,
      col.heightPx * scale,
    );
  }
  const maskData = mCtx.getImageData(0, 0, w, h);

  const out = sCtx.createImageData(w, h);
  for (let i = 0; i < srcData.data.length; i += 4) {
    const lum = 0.299 * srcData.data[i] + 0.587 * srcData.data[i + 1] + 0.114 * srcData.data[i + 2];
    const isInk = lum < threshold;
    const isRecon = maskData.data[i] > 128;
    if (isInk && isRecon) {
      // Matched ink -> crisp Emerald
      out.data[i] = 16;
      out.data[i + 1] = 185;
      out.data[i + 2] = 129;
      out.data[i + 3] = 255;
    } else if (isInk && !isRecon) {
      // Blueprint ink NOT covered by walls -> vivid Red
      out.data[i] = 220;
      out.data[i + 1] = 38;
      out.data[i + 2] = 38;
      out.data[i + 3] = 255;
    } else if (!isInk && isRecon) {
      // Reconstructed wall outside source ink -> Blue tint
      out.data[i] = 59;
      out.data[i + 1] = 130;
      out.data[i + 2] = 246;
      out.data[i + 3] = 210;
    } else {
      // Background -> clean light slate
      out.data[i] = 248;
      out.data[i + 1] = 250;
      out.data[i + 2] = 252;
      out.data[i + 3] = 255;
    }
  }
  sCtx.putImageData(out, 0, 0);
  return srcC.toDataURL('image/png');
}

/** Compresses a canvas into a compact JPEG dataURL suitable for storing inside a localStorage Project. */
export function compressBlueprintForStorage(sourceCanvas: HTMLCanvasElement, maxW = 960): string {
  const scale = Math.min(1, maxW / Math.max(sourceCanvas.width, sourceCanvas.height));
  const c = document.createElement('canvas');
  c.width = Math.max(16, Math.round(sourceCanvas.width * scale));
  c.height = Math.max(16, Math.round(sourceCanvas.height * scale));
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(sourceCanvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}
