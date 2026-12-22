import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Ruler,
  Sparkles,
} from 'lucide-react';
import { formatScaleFactorLabel } from '../engine/blueprintCalibration';
import type { BlueprintScaleCalibration, Language } from '../types/studio';

interface CalibrationPanelProps {
  calibration: BlueprintScaleCalibration;
  language: Language;
  hasPrintedDimensions: boolean;
  isCalibratingTool: boolean;
  onStartManualEdit: () => void;
  onRunAutoCalibrate: () => void;
  onResetCalibration: () => void;
}

export function CalibrationPanel({
  calibration,
  language,
  hasPrintedDimensions,
  isCalibratingTool,
  onStartManualEdit,
  onRunAutoCalibrate,
  onResetCalibration,
}: CalibrationPanelProps) {
  const isAr = language === 'ar';
  const [showTable, setShowTable] = useState(false);

  const modeLabel = (() => {
    switch (calibration.mode) {
      case 'auto_dimensions':
        return isAr ? 'معايرة تلقائية (من الأبعاد المكتوبة)' : 'Auto (Printed Dimensions)';
      case 'auto_outer':
        return isAr ? 'معايرة تلقائية (الأبعاد الخارجية)' : 'Auto (Outer Size)';
      case 'auto_rooms':
        return isAr ? 'معايرة تلقائية (أبعاد الغرف)' : 'Auto (Room Dimensions)';
      case 'manual_two_point':
        return isAr ? 'معايرة يدوية (نقطتان)' : 'Manual (2-Point Line)';
      default:
        return calibration.calibrated
          ? isAr ? 'مقياس معتمد' : 'Calibrated'
          : isAr ? 'يتطلب معايرة يدوية' : 'Needs Calibration';
    }
  })();

  const accuracy = calibration.accuracyPct ?? (calibration.calibrated ? 90 : 0);
  const distortion = calibration.distortionPct ?? 0;
  const warnings = calibration.consistencyWarnings || [];
  const verified = calibration.verifiedDimensions || [];
  const hasIssue = Boolean(calibration.distortionWarning || warnings.length > 0 || !calibration.calibrated);

  return (
    <div
      data-testid="calibration-status-panel"
      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold flex items-center gap-1.5 text-slate-900 dark:text-white">
          <Ruler className="w-4 h-4 text-blue-600 shrink-0" />
          <span>{isAr ? 'معايرة المقياس (Calibration)' : 'Scale Calibration'}</span>
        </h3>
        <span
          className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
            !calibration.calibrated
              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
              : calibration.distortionWarning
                ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {modeLabel}
        </span>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
          <p className="text-[11px] font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {formatScaleFactorLabel(calibration.metersPerPixel, calibration.unit)}
          </p>
          <p className="text-[9px] text-slate-500 mt-0.5">{isAr ? 'معامل المقياس' : 'Scale Factor'}</p>
        </div>
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
          <p
            className={`text-sm font-bold font-mono tabular-nums ${
              !calibration.calibrated
                ? 'text-slate-400'
                : accuracy >= 85
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {calibration.calibrated ? `${accuracy}%` : '—'}
          </p>
          <p className="text-[9px] text-slate-500">{isAr ? 'نسبة الدقة' : 'Accuracy'}</p>
        </div>
        <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
          <p
            className={`text-sm font-bold font-mono tabular-nums ${
              calibration.distortionWarning
                ? 'text-red-600 dark:text-red-400'
                : distortion > 2.5
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {distortion.toFixed(1)}%
          </p>
          <p className="text-[9px] text-slate-500">{isAr ? 'التشوّه H/V' : 'Distortion'}</p>
        </div>
      </div>

      {/* Consistency Status or Warnings */}
      {!hasIssue ? (
        <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-2 flex items-center gap-2 text-[11px] text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isAr
              ? 'الأبعاد والنسب الهندسية متناسقة دون تشوّه. التصميم الأصلي محفوظ بالكامل.'
              : 'Proportions & aspect ratio are consistent with no distortion detected.'}
          </span>
        </div>
      ) : (
        warnings.length > 0 && (
          <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 p-2.5 space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
            {warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          data-testid="calibration-edit-line-btn"
          onClick={onStartManualEdit}
          className={`flex-1 min-h-8 px-2.5 rounded-md font-semibold text-[11px] flex items-center justify-center gap-1 border transition-colors ${
            isCalibratingTool
              ? 'bg-blue-600 text-white border-blue-600'
              : 'border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40'
          }`}
        >
          <Ruler className="w-3.5 h-3.5 shrink-0" />
          <span>
            {calibration.p1 && calibration.p2
              ? isAr ? 'تعديل خط المعايرة' : 'Adjust Points'
              : isAr ? 'تحديد نقطتين' : 'Pick 2 Points'}
          </span>
        </button>
        {hasPrintedDimensions && (
          <button
            type="button"
            data-testid="calibration-auto-btn"
            onClick={onRunAutoCalibrate}
            className="min-h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>{isAr ? 'معايرة تلقائية' : 'Auto'}</span>
          </button>
        )}
        {calibration.p1 && calibration.p2 && (
          <button
            type="button"
            title={isAr ? 'إعادة ضبط المعايرة' : 'Reset calibration'}
            onClick={onResetCalibration}
            className="min-h-8 min-w-8 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Verified Printed Dimensions Comparison Table */}
      {verified.length > 0 && (
        <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="w-full flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300 py-1"
          >
            <span>
              {isAr
                ? `التحقق من الأبعاد المكتوبة (${verified.length})`
                : `Verified Printed Dimensions (${verified.length})`}
            </span>
            {showTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showTable && (
            <div className="mt-1.5 max-h-36 overflow-y-auto studio-scroll rounded border border-slate-200 dark:border-slate-700">
              <table className="w-full text-[10px] font-mono tabular-nums">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="text-start px-2 py-1">{isAr ? 'البُعد' : 'Dim'}</th>
                    <th className="text-end px-1.5 py-1">{isAr ? 'الأصلي' : 'Plan'}</th>
                    <th className="text-end px-1.5 py-1">{isAr ? 'المحسوب' : 'Scaled'}</th>
                    <th className="text-end px-2 py-1">{isAr ? 'فرق' : 'Diff'}</th>
                  </tr>
                </thead>
                <tbody>
                  {verified.map((d, idx) => (
                    <tr key={idx} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-2 py-1 truncate max-w-[90px]">{d.label}</td>
                      <td className="text-end px-1.5 py-1">{d.expectedM.toFixed(2)}m</td>
                      <td className="text-end px-1.5 py-1">{d.measuredM.toFixed(2)}m</td>
                      <td
                        className={`text-end px-2 py-1 font-semibold ${
                          d.diffPct <= 6
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : d.diffPct <= 12
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {d.diffPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
