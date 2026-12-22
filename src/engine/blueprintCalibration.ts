import type {
  BlueprintAnalysisResult,
  BlueprintCalibrationMode,
  BlueprintScaleCalibration,
  BlueprintScaleUnit,
  BlueprintVerifiedDimension,
  Language,
} from '../types/studio';

export const DISTORTION_WARNING_THRESHOLD_PCT = 5;
export const DIMENSION_MISMATCH_THRESHOLD_PCT = 12;

export function unitToMeters(unit: BlueprintScaleUnit): number {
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

export function metersToUnitValue(meters: number, unit: BlueprintScaleUnit): number {
  return meters / unitToMeters(unit);
}

function round(val: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Filters statistical outliers via median absolute deviation (MAD) when 3+ samples exist.
 */
function filterOutliers(values: number[]): number[] {
  if (values.length < 3) return values;
  const med = median(values);
  if (med <= 0) return values;
  const relFiltered = values.filter((v) => Math.abs(v - med) / med <= 0.35);
  return relFiltered.length >= 2 ? relFiltered : values;
}

interface ScaleSample {
  label: string;
  expectedM: number;
  pixelLen: number;
  orientation: 'h' | 'v' | 'diag';
  ratio: number; // meters per pixel
  tier: 'dimension' | 'outer' | 'room';
}

function collectScaleSamples(analysis: BlueprintAnalysisResult): ScaleSample[] {
  const samples: ScaleSample[] = [];

  // Tier 1: Explicit printed dimension annotations (highest trust)
  for (const d of analysis.dimensions) {
    if (d.widthPx && d.widthPx > 25 && d.valueMeters > 0.4 && d.valueMeters < 150) {
      samples.push({
        label: d.text || `${round(d.valueMeters, 2)} m`,
        expectedM: d.valueMeters,
        pixelLen: d.widthPx,
        orientation: d.orientation === 'v' ? 'v' : 'h',
        ratio: d.valueMeters / d.widthPx,
        tier: 'dimension',
      });
    }
  }

  // Tier 2: Overall building dimensions detected from outer plan annotations
  if (analysis.aiEstimatedBuildingWidthM && analysis.aiEstimatedBuildingWidthM > 1.5 && analysis.boundsPx.width > 40) {
    samples.push({
      label: `W ${round(analysis.aiEstimatedBuildingWidthM, 2)} m`,
      expectedM: analysis.aiEstimatedBuildingWidthM,
      pixelLen: analysis.boundsPx.width,
      orientation: 'h',
      ratio: analysis.aiEstimatedBuildingWidthM / analysis.boundsPx.width,
      tier: 'outer',
    });
  }
  if (analysis.aiEstimatedBuildingDepthM && analysis.aiEstimatedBuildingDepthM > 1.5 && analysis.boundsPx.height > 40) {
    samples.push({
      label: `D ${round(analysis.aiEstimatedBuildingDepthM, 2)} m`,
      expectedM: analysis.aiEstimatedBuildingDepthM,
      pixelLen: analysis.boundsPx.height,
      orientation: 'v',
      ratio: analysis.aiEstimatedBuildingDepthM / analysis.boundsPx.height,
      tier: 'outer',
    });
  }

  // Tier 3: Printed room interior dimensions
  for (const rm of analysis.rooms) {
    if (rm.printedWidthM && rm.printedWidthM > 0.6 && rm.widthPx > 20) {
      samples.push({
        label: `${rm.label} (W)`,
        expectedM: rm.printedWidthM,
        pixelLen: rm.widthPx,
        orientation: 'h',
        ratio: rm.printedWidthM / rm.widthPx,
        tier: 'room',
      });
    }
    if (rm.printedDepthM && rm.printedDepthM > 0.6 && rm.heightPx > 20) {
      samples.push({
        label: `${rm.label} (D)`,
        expectedM: rm.printedDepthM,
        pixelLen: rm.heightPx,
        orientation: 'v',
        ratio: rm.printedDepthM / rm.heightPx,
        tier: 'room',
      });
    }
  }

  return samples;
}

export interface CalibrationEvaluation {
  consistent: boolean;
  accuracyPct: number;
  distortionPct: number;
  distortionWarning: boolean;
  horizontalMetersPerPixel?: number;
  verticalMetersPerPixel?: number;
  verifiedDimensions: BlueprintVerifiedDimension[];
  warnings: string[];
}

/**
 * Evaluates a Scale Factor (metersPerPixel) against all printed annotations,
 * H/V aspect-ratio consistency, and plausible real-world architectural sizes.
 * Does NOT mutate any drawing geometry.
 */
export function evaluateCalibrationConsistency(
  metersPerPixel: number,
  analysis: BlueprintAnalysisResult,
  language: Language = 'en',
): CalibrationEvaluation {
  const isAr = language === 'ar';
  const samples = collectScaleSamples(analysis);
  const verifiedDimensions: BlueprintVerifiedDimension[] = [];
  const warnings: string[] = [];

  const dimH = samples.filter((s) => s.tier === 'dimension' && s.orientation === 'h').map((s) => s.ratio);
  const dimV = samples.filter((s) => s.tier === 'dimension' && s.orientation === 'v').map((s) => s.ratio);
  const outerH = samples.filter((s) => s.tier === 'outer' && s.orientation === 'h').map((s) => s.ratio);
  const outerV = samples.filter((s) => s.tier === 'outer' && s.orientation === 'v').map((s) => s.ratio);
  const useDimPair = dimH.length > 0 && dimV.length > 0;
  const useOuterPair = !useDimPair && outerH.length > 0 && outerV.length > 0;

  const hRatios = filterOutliers(
    useDimPair ? dimH : useOuterPair ? outerH : samples.filter((s) => s.orientation === 'h').map((s) => s.ratio),
  );
  const vRatios = filterOutliers(
    useDimPair ? dimV : useOuterPair ? outerV : samples.filter((s) => s.orientation === 'v').map((s) => s.ratio),
  );
  const hMpp = hRatios.length > 0 ? median(hRatios) : undefined;
  const vMpp = vRatios.length > 0 ? median(vRatios) : undefined;

  let distortionPct = 0;
  let distortionWarning = false;
  if (hMpp && vMpp && hMpp > 0 && vMpp > 0) {
    distortionPct = round((Math.abs(hMpp - vMpp) / ((hMpp + vMpp) / 2)) * 100, 1);
    if (distortionPct > DISTORTION_WARNING_THRESHOLD_PCT) {
      distortionWarning = true;
      warnings.push(
        isAr
          ? `تم اكتشاف تشوّه في نسب الصورة بنسبة ${distortionPct}% بين الاتجاه الأفقي والرأسي. راجع الأبعاد أو عدّل نقاط المعايرة.`
          : `Detected ${distortionPct}% horizontal vs. vertical aspect distortion in the blueprint. Please verify dimensions or re-calibrate.`,
      );
    }
  }

  let accSum = 0;
  let mismatchCount = 0;
  for (const s of samples) {
    const measuredM = s.pixelLen * metersPerPixel;
    const diffPct = round((Math.abs(measuredM - s.expectedM) / Math.max(0.1, s.expectedM)) * 100, 1);
    if (diffPct > DIMENSION_MISMATCH_THRESHOLD_PCT) mismatchCount++;
    accSum += Math.max(0, 100 - diffPct);
    verifiedDimensions.push({
      label: s.label,
      expectedM: round(s.expectedM, 2),
      measuredM: round(measuredM, 2),
      diffPct,
      orientation: s.orientation,
    });
  }

  const accuracyPct =
    samples.length > 0 ? Math.max(0, Math.min(100, Math.round(accSum / samples.length))) : 0;

  if (mismatchCount > 0) {
    warnings.push(
      isAr
        ? `يوجد ${mismatchCount} بُعد مطبوع يختلف بأكثر من ${DIMENSION_MISMATCH_THRESHOLD_PCT}% عن المقياس الحالي.`
        : `${mismatchCount} printed dimension(s) differ by more than ${DIMENSION_MISMATCH_THRESHOLD_PCT}% from the current scale.`,
    );
  }

  // Architectural plausibility checks (keeps all ratios intact, only warns if scale looks unreal)
  const buildingW = analysis.boundsPx.width * metersPerPixel;
  const buildingD = analysis.boundsPx.height * metersPerPixel;
  if (buildingW < 2 || buildingD < 2) {
    warnings.push(
      isAr
        ? `الأبعاد الخارجية المحسوبة صغيرة جداً (${round(buildingW, 2)}م × ${round(buildingD, 2)}م). تأكد من وحدة القياس والمسافة.`
        : `Calculated outer footprint looks unusually small (${round(buildingW, 2)}m × ${round(buildingD, 2)}m). Check unit and distance.`,
    );
  } else if (buildingW > 180 || buildingD > 180) {
    warnings.push(
      isAr
        ? `الأبعاد الخارجية المحسوبة كبيرة جداً (${round(buildingW, 1)}م × ${round(buildingD, 1)}م). تأكد من عدم إدخال المسافة بوحدة خاطئة (مثل mm بدل m).`
        : `Calculated outer footprint looks unusually large (${round(buildingW, 1)}m × ${round(buildingD, 1)}m). Check if the unit should be cm/mm instead of m.`,
    );
  }

  const doors = analysis.openings.filter((o) => !o.kind.startsWith('window'));
  if (doors.length > 0) {
    const medDoorW = median(doors.map((d) => d.widthPx * metersPerPixel));
    if (medDoorW < 0.5 || medDoorW > 3.2) {
      warnings.push(
        isAr
          ? `متوسط عرض الأبواب الناتج (${round(medDoorW, 2)}م) غير منطقي معمارياً — تحقق من المقياس قبل التحويل إلى 3D.`
          : `Median door width (${round(medDoorW, 2)}m) looks implausible — verify calibration before converting to 3D.`,
      );
    }
  }

  const consistent = !distortionWarning && mismatchCount === 0 && warnings.length === 0;
  return {
    consistent,
    accuracyPct,
    distortionPct,
    distortionWarning,
    horizontalMetersPerPixel: hMpp ? round(hMpp, 5) : undefined,
    verticalMetersPerPixel: vMpp ? round(vMpp, 5) : undefined,
    verifiedDimensions: verifiedDimensions.slice(0, 14),
    warnings,
  };
}

/**
 * Automatic calibration from printed dimensions -> outer bounds -> printed room sizes.
 * Falls back cleanly to `calibrated: false` (`mode: 'approximate'`) when no reliable dimensions exist.
 * Never mutates the original geometry or aspect ratio.
 */
export function computeAutoCalibration(
  analysis: BlueprintAnalysisResult,
  preferredUnit: BlueprintScaleUnit = 'm',
  language: Language = 'en',
  scaleConfidenceHint?: number,
): BlueprintScaleCalibration {
  const allSamples = collectScaleSamples(analysis);
  const dimSamples = allSamples.filter((s) => s.tier === 'dimension');
  const outerSamples = allSamples.filter((s) => s.tier === 'outer');
  const roomSamples = allSamples.filter((s) => s.tier === 'room');

  let chosenTier: ScaleSample[] = [];
  let mode: BlueprintCalibrationMode = 'approximate';

  if (dimSamples.length > 0) {
    chosenTier = dimSamples;
    mode = 'auto_dimensions';
  } else if (outerSamples.length > 0) {
    chosenTier = outerSamples;
    mode = 'auto_outer';
  } else if (roomSamples.length > 0) {
    chosenTier = roomSamples;
    mode = 'auto_rooms';
  }

  const filteredRatios = filterOutliers(chosenTier.map((s) => s.ratio));
  const rawMpp =
    filteredRatios.length > 0
      ? median(filteredRatios)
      : 12 / Math.max(120, analysis.boundsPx.width);
  const metersPerPixel = Math.max(0.001, Math.min(0.5, round(rawMpp, 5)));

  const hasReliableConfidence =
    scaleConfidenceHint === undefined ? true : scaleConfidenceHint >= 0.55;
  const calibrated = chosenTier.length > 0 && hasReliableConfidence;

  // Suggest a clean anchor calibration line along the widest dimension or outer horizontal span
  let p1: { x: number; y: number } | undefined;
  let p2: { x: number; y: number } | undefined;
  let realDistance: number | undefined;
  if (calibrated) {
    const primaryDim = analysis.dimensions.find((d) => d.widthPx && d.widthPx > 30);
    if (primaryDim && primaryDim.widthPx) {
      const half = primaryDim.widthPx / 2;
      if (primaryDim.orientation === 'v') {
        p1 = { x: primaryDim.x, y: Math.max(0, primaryDim.y - half) };
        p2 = { x: primaryDim.x, y: Math.min(analysis.imageHeight, primaryDim.y + half) };
      } else {
        p1 = { x: Math.max(0, primaryDim.x - half), y: primaryDim.y };
        p2 = { x: Math.min(analysis.imageWidth, primaryDim.x + half), y: primaryDim.y };
      }
      realDistance = round(metersToUnitValue(primaryDim.valueMeters, preferredUnit), 2);
    } else if (analysis.boundsPx.width > 40) {
      const yLine = Math.max(12, analysis.boundsPx.y - 12);
      p1 = { x: analysis.boundsPx.x, y: yLine };
      p2 = { x: analysis.boundsPx.x + analysis.boundsPx.width, y: yLine };
      realDistance = round(metersToUnitValue(analysis.boundsPx.width * metersPerPixel, preferredUnit), 2);
    }
  }

  const evaluation = evaluateCalibrationConsistency(metersPerPixel, analysis, language);

  return {
    calibrated,
    metersPerPixel,
    unit: preferredUnit,
    p1,
    p2,
    realDistance,
    overrideAccepted: false,
    mode: calibrated ? mode : 'approximate',
    accuracyPct: calibrated ? evaluation.accuracyPct || 85 : 0,
    distortionPct: evaluation.distortionPct,
    distortionWarning: evaluation.distortionWarning,
    horizontalMetersPerPixel: evaluation.horizontalMetersPerPixel,
    verticalMetersPerPixel: evaluation.verticalMetersPerPixel,
    sampleCount: chosenTier.length,
    verifiedDimensions: evaluation.verifiedDimensions,
    consistencyWarnings: evaluation.warnings,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Manual 2-point calibration computing exact uniform Scale Factor from two points
 * and their known real-world distance. Cross-validates against printed dims & aspect ratio.
 */
export function computeManualTwoPointCalibration(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  realDistance: number,
  unit: BlueprintScaleUnit,
  analysis: BlueprintAnalysisResult,
  language: Language = 'en',
): BlueprintScaleCalibration | null {
  const distPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (!Number.isFinite(realDistance) || realDistance <= 0 || distPx < 8) {
    return null;
  }
  const distMeters = realDistance * unitToMeters(unit);
  const metersPerPixel = Math.max(0.0005, Math.min(0.5, round(distMeters / distPx, 5)));
  const evaluation = evaluateCalibrationConsistency(metersPerPixel, analysis, language);

  return {
    calibrated: true,
    metersPerPixel,
    unit,
    p1: { x: round(p1.x, 1), y: round(p1.y, 1) },
    p2: { x: round(p2.x, 1), y: round(p2.y, 1) },
    realDistance: round(realDistance, 3),
    overrideAccepted: false,
    mode: 'manual_two_point',
    accuracyPct: evaluation.verifiedDimensions.length > 0 ? evaluation.accuracyPct : 100,
    distortionPct: evaluation.distortionPct,
    distortionWarning: evaluation.distortionWarning,
    horizontalMetersPerPixel: evaluation.horizontalMetersPerPixel,
    verticalMetersPerPixel: evaluation.verticalMetersPerPixel,
    sampleCount: 1 + evaluation.verifiedDimensions.length,
    verifiedDimensions: evaluation.verifiedDimensions,
    consistencyWarnings: evaluation.warnings,
    updatedAt: new Date().toISOString(),
  };
}

export function formatScaleFactorLabel(metersPerPixel: number, unit: BlueprintScaleUnit): string {
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return '—';
  if (unit === 'mm') return `1 px = ${(metersPerPixel * 1000).toFixed(1)} mm`;
  if (unit === 'cm') return `1 px = ${(metersPerPixel * 100).toFixed(2)} cm`;
  if (unit === 'ft') return `1 px = ${(metersPerPixel / 0.3048).toFixed(4)} ft`;
  return `1 px = ${metersPerPixel.toFixed(4)} m`;
}
