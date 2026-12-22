import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoCalibration,
  computeManualTwoPointCalibration,
  evaluateCalibrationConsistency,
} from './blueprintCalibration.ts';
import type { BlueprintAnalysisResult } from '../types/studio.ts';

function makeBaseAnalysis(): BlueprintAnalysisResult {
  return {
    walls: [
      { id: 'w1', x1: 100, y1: 100, x2: 900, y2: 100, thicknessPx: 14, orientation: 'h', kind: 'external_wall', confidence: 0.95 },
      { id: 'w2', x1: 100, y1: 700, x2: 900, y2: 700, thicknessPx: 14, orientation: 'h', kind: 'external_wall', confidence: 0.95 },
      { id: 'w3', x1: 100, y1: 100, x2: 100, y2: 700, thicknessPx: 14, orientation: 'v', kind: 'external_wall', confidence: 0.95 },
      { id: 'w4', x1: 900, y1: 100, x2: 900, y2: 700, thicknessPx: 14, orientation: 'v', kind: 'external_wall', confidence: 0.95 },
    ],
    openings: [
      { id: 'o1', x: 500, y: 100, widthPx: 64, orientation: 'h', kind: 'single_door', swing: 'in_left', confidence: 0.9 },
    ],
    columns: [],
    stairs: [],
    rooms: [
      {
        id: 'r1',
        label: 'Living',
        kind: 'living',
        x: 114,
        y: 114,
        widthPx: 772,
        heightPx: 572,
        areaPx: 772 * 572,
        printedWidthM: 11.58,
        printedDepthM: 8.58,
      },
    ],
    dimensions: [
      { id: 'd1', text: '12.00 m', valueMeters: 12.0, unit: 'm', x: 500, y: 60, widthPx: 800, orientation: 'h' },
      { id: 'd2', text: '9.00 m', valueMeters: 9.0, unit: 'm', x: 60, y: 400, widthPx: 600, orientation: 'v' },
    ],
    boundsPx: { x: 100, y: 100, width: 800, height: 600 },
    thresholdUsed: 165,
    imageWidth: 1000,
    imageHeight: 800,
    medianWallThicknessPx: 14,
  };
}

test('auto calibration uses printed dimensions, computes high accuracy, 0% distortion & never mutates geometry', () => {
  const analysis = makeBaseAnalysis();
  const wallSnapshot = JSON.stringify(analysis.walls);

  const cal = computeAutoCalibration(analysis, 'm', 'ar', 0.95);
  assert.equal(cal.calibrated, true);
  assert.equal(cal.mode, 'auto_dimensions');
  assert.ok(Math.abs(cal.metersPerPixel - 0.015) < 0.0005, `Expected ~0.015 m/px, got ${cal.metersPerPixel}`);
  assert.equal(cal.distortionPct, 0);
  assert.equal(cal.distortionWarning, false);
  assert.ok((cal.accuracyPct ?? 0) >= 95);
  assert.ok(cal.p1 && cal.p2);
  // Original design geometry must remain completely untouched
  assert.equal(JSON.stringify(analysis.walls), wallSnapshot);
});

test('auto calibration detects H/V aspect-ratio distortion when horizontal and vertical scales disagree', () => {
  const analysis = makeBaseAnalysis();
  // Vertical dimension says 600px = 12m (0.02 m/px) vs horizontal 800px = 12m (0.015 m/px) -> ~28.6% distortion!
  analysis.dimensions[1] = { id: 'd2', text: '12.00 m', valueMeters: 12.0, unit: 'm', x: 60, y: 400, widthPx: 600, orientation: 'v' };

  const cal = computeAutoCalibration(analysis, 'm', 'en', 0.9);
  assert.equal(cal.distortionWarning, true);
  assert.ok((cal.distortionPct ?? 0) > 20);
  assert.ok((cal.consistencyWarnings?.length ?? 0) >= 1);
});

test('auto calibration filters statistical outliers from printed dimensions', () => {
  const analysis = makeBaseAnalysis();
  analysis.dimensions.push(
    { id: 'd3', text: '12.00 m', valueMeters: 12.0, unit: 'm', x: 500, y: 740, widthPx: 800, orientation: 'h' },
    // Corrupted OCR outlier
    { id: 'd4', text: '45.00 m', valueMeters: 45.0, unit: 'm', x: 500, y: 770, widthPx: 800, orientation: 'h' },
  );

  const cal = computeAutoCalibration(analysis, 'm', 'en', 0.9);
  assert.ok(Math.abs(cal.metersPerPixel - 0.015) < 0.0008, `Outlier should not skew scale, got ${cal.metersPerPixel}`);
});

test('auto calibration falls back cleanly to uncalibrated approximate mode when no printed dimensions exist', () => {
  const analysis = makeBaseAnalysis();
  analysis.dimensions = [];
  analysis.rooms = [{ id: 'r1', label: 'Room', kind: 'room', x: 114, y: 114, widthPx: 772, heightPx: 572, areaPx: 772 * 572 }];
  analysis.aiEstimatedBuildingWidthM = undefined;
  analysis.aiEstimatedBuildingDepthM = undefined;

  const cal = computeAutoCalibration(analysis, 'm', 'ar');
  assert.equal(cal.calibrated, false);
  assert.equal(cal.mode, 'approximate');
});

test('manual 2-point calibration computes exact scale factor and flags implausible door widths', () => {
  const analysis = makeBaseAnalysis();

  const good = computeManualTwoPointCalibration(
    { x: 100, y: 100 },
    { x: 900, y: 100 },
    12,
    'm',
    analysis,
    'ar',
  );
  assert.ok(good);
  assert.equal(good.calibrated, true);
  assert.equal(good.mode, 'manual_two_point');
  assert.ok(Math.abs(good.metersPerPixel - 0.015) < 0.0002);
  assert.equal(good.distortionWarning, false);
  assert.ok((good.accuracyPct ?? 0) >= 95);

  // Implausible manual distance: 800px = 100m -> doorway becomes 8m wide!
  const badEval = evaluateCalibrationConsistency(100 / 800, analysis, 'en');
  assert.equal(badEval.consistent, false);
  assert.ok(badEval.warnings.length >= 2);
});
