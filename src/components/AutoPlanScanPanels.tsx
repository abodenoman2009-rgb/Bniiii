import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Download,
  Layers,
  Loader2,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import { formatDistanceInUnit } from '../engine/blueprintAnalyzer';
import { downloadDigitalPlanJson } from '../engine/blueprintReconstruction';
import type {
  BlueprintComparisonSummary,
  BlueprintDigitalMap,
  BlueprintRoomKind,
  BlueprintScaleUnit,
  BlueprintScanReport,
  BlueprintUncertainItem,
  Language,
} from '../types/studio';

export type AutoScanStage = 'idle' | 'scan' | 'digital_map' | 'build_3d' | 'compare' | 'report' | 'done';

interface AutoScanProgressStepperProps {
  stage: AutoScanStage;
  language: Language;
  detail?: string;
  onCancel?: () => void;
}

const STAGE_ORDER: AutoScanStage[] = ['scan', 'digital_map', 'build_3d', 'compare', 'report', 'done'];

export function AutoScanProgressStepper({
  stage,
  language,
  detail,
  onCancel,
}: AutoScanProgressStepperProps) {
  if (stage === 'idle') return null;
  const isAr = language === 'ar';
  const curIdx = STAGE_ORDER.indexOf(stage);

  const steps: Array<{ key: AutoScanStage; label: string }> = [
    { key: 'scan', label: isAr ? '1. الفحص الذكي' : '1. Smart Scan' },
    { key: 'digital_map', label: isAr ? '2. الخريطة الرقمية' : '2. Digital Map' },
    { key: 'build_3d', label: isAr ? '3. البناء 3D' : '3. 3D Build' },
    { key: 'compare', label: isAr ? '4. المقارنة والتصحيح' : '4. Compare' },
    { key: 'report', label: isAr ? '5. تقرير الفحص' : '5. Report' },
    { key: 'done', label: isAr ? '6. العرض النهائي' : '6. Display' },
  ];

  return (
    <div
      data-testid="auto-scan-stepper"
      className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/90 dark:bg-blue-950/40 p-3.5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-200">
          <Loader2 className={`w-4 h-4 text-blue-600 shrink-0 ${stage !== 'done' ? 'animate-spin' : 'hidden'}`} />
          {stage === 'done' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
          <span>{detail || (isAr ? 'جاري الفحص الشامل وإعادة البناء ثلاثي الأبعاد...' : 'Running Auto Plan Scan & 3D Reconstruction...')}</span>
        </div>
        {onCancel && stage !== 'done' && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs underline text-red-600 dark:text-red-400 font-medium"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 text-[11px]">
        {steps.map((st, idx) => {
          const isDone = curIdx > idx || stage === 'done';
          const isActive = curIdx === idx && stage !== 'done';
          return (
            <div
              key={st.key}
              className={`px-2 py-1.5 rounded-md border font-medium flex items-center gap-1.5 ${
                isDone
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : isActive
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-500'
              }`}
            >
              {isDone ? (
                <Check className="w-3 h-3 shrink-0" />
              ) : isActive ? (
                <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-700 shrink-0" />
              )}
              <span className="truncate">{st.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface AutoScanReportPanelProps {
  report: BlueprintScanReport;
  unit: BlueprintScaleUnit;
  language: Language;
  roomTypeLabels: Record<BlueprintRoomKind, string>;
  onConfirmUncertain: (itemId: string) => void;
  onDismissUncertain: (itemId: string) => void;
  onFocusPoint: (x: number, y: number) => void;
  onOpenCalibration: () => void;
}

export function AutoScanReportPanel({
  report,
  unit,
  language,
  roomTypeLabels,
  onConfirmUncertain,
  onDismissUncertain,
  onFocusPoint,
  onOpenCalibration,
}: AutoScanReportPanelProps) {
  const isAr = language === 'ar';
  const activeUncertain = report.uncertainItems.filter((u) => !u.dismissed);
  const unresolvedCount = activeUncertain.filter((u) => !u.confirmed).length;

  const scaleBadgeText =
    report.scaleSource === 'manual'
      ? isAr ? 'معايرة يدوية' : 'Manual Scale'
      : report.scaleSource === 'printed_dimension'
        ? isAr ? 'من الأبعاد المطبوعة' : 'From Printed Dims'
        : report.scaleSource === 'ai_estimate'
          ? isAr ? 'تقدير ذكي' : 'AI Estimate'
          : isAr ? 'تقريبي — يرجى المعايرة' : 'Approximate — Confirm';

  return (
    <section
      data-testid="auto-scan-report-panel"
      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isAr ? 'تقرير الفحص الشامل للمخطط' : 'Comprehensive Scan Report'}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
              report.scanMethod === 'gemini_vision'
                ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {report.scanMethod === 'gemini_vision'
              ? isAr ? 'فحص ذكي (Gemini Vision)' : 'AI Vision Scan'
              : isAr ? 'تحليل محلي للبكسل' : 'Local Pixel Scan'}
          </span>
          <span
            className={`px-2 py-0.5 rounded font-semibold text-[10px] font-mono tabular-nums ${
              report.matchPct >= 80
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
            }`}
          >
            {isAr ? `المطابقة ${report.matchPct}%` : `Match ${report.matchPct}%`}
          </span>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 p-2">
          <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">{report.totalRooms}</p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400">{isAr ? 'الغرف' : 'Rooms'}</p>
        </div>
        <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 p-2">
          <p className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">{report.totalWalls}</p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400">
            {isAr ? `الجدران (${report.externalWalls} خ)` : `Walls (${report.externalWalls} ext)`}
          </p>
        </div>
        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 p-2">
          <p className="text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">{report.totalDoors}</p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400">{isAr ? 'الأبواب' : 'Doors'}</p>
        </div>
        <div className="rounded-lg bg-cyan-50 dark:bg-cyan-950/40 p-2">
          <p className="text-base font-bold font-mono tabular-nums text-cyan-700 dark:text-cyan-300">{report.totalWindows}</p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400">{isAr ? 'النوافذ' : 'Windows'}</p>
        </div>
        <div className="rounded-lg bg-purple-50 dark:bg-purple-950/40 p-2">
          <p className="text-base font-bold font-mono tabular-nums text-purple-700 dark:text-purple-300">{report.totalColumns}</p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400">{isAr ? 'الأعمدة' : 'Columns'}</p>
        </div>
        <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2">
          <p className="text-base font-bold font-mono tabular-nums text-slate-800 dark:text-slate-100">{report.totalAreaM2.toFixed(1)}</p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400">{isAr ? 'المساحة م²' : 'Total m²'}</p>
        </div>
        <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2">
          <p className="text-xs font-bold font-mono tabular-nums text-slate-800 dark:text-slate-100 pt-1">
            {formatDistanceInUnit(report.outerWidthM, unit)} × {formatDistanceInUnit(report.outerDepthM, unit)}
          </p>
          <p className="text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">{isAr ? 'الأبعاد الخارجية' : 'Outer Size'}</p>
        </div>
      </div>

      {/* Room Type Breakdown */}
      {Object.keys(report.roomBreakdown).length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-semibold text-slate-600 dark:text-slate-300 me-1">
            {isAr ? 'توزيع الغرف:' : 'Rooms detected:'}
          </span>
          {Object.entries(report.roomBreakdown).map(([k, count]) => (
            <span
              key={k}
              className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium"
            >
              {roomTypeLabels[k as BlueprintRoomKind] || k}: <strong className="font-mono">{count}</strong>
            </span>
          ))}
          <span className="ms-auto px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-medium">
            {isAr ? `مصدر المقياس: ${scaleBadgeText}` : `Scale: ${scaleBadgeText}`}
          </span>
        </div>
      )}

      {/* Auto-Corrections Applied */}
      {report.autoCorrections.length > 0 && (
        <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-2.5 space-y-1">
          <p className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isAr ? 'تصحيحات تلقائية تم تطبيقها:' : 'Automatic corrections applied:'}</span>
          </p>
          <ul className="space-y-0.5 text-[11px] text-emerald-700 dark:text-emerald-300 list-disc list-inside">
            {report.autoCorrections.map((c, idx) => (
              <li key={idx}>{c}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Uncertain Items Asking User Confirmation */}
      {activeUncertain.length > 0 && (
        <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                {isAr
                  ? `عناصر تحتاج تأكيدك (${unresolvedCount} غير مؤكد)`
                  : `Items needing your confirmation (${unresolvedCount} pending)`}
              </span>
            </p>
            <button
              type="button"
              onClick={onOpenCalibration}
              className="text-[11px] px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              {isAr ? 'معايرة المقياس' : 'Calibrate Scale'}
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto studio-scroll pe-1">
            {activeUncertain.map((item: BlueprintUncertainItem) => (
              <div
                key={item.id}
                className={`rounded-md border p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  item.confirmed
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
                    : 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800/70'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-white">{item.title}</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {Math.round(item.confidence * 100)}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">{item.description}</p>
                  {item.suggestedAction && (
                    <p className="text-[10px] text-blue-700 dark:text-blue-400">{item.suggestedAction}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {typeof item.x === 'number' && typeof item.y === 'number' && (
                    <button
                      type="button"
                      onClick={() => onFocusPoint(item.x!, item.y!)}
                      className="min-h-7 px-2 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-medium flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>{isAr ? 'تحديد' : 'Locate'}</span>
                    </button>
                  )}
                  {!item.confirmed && (
                    <button
                      type="button"
                      onClick={() => onConfirmUncertain(item.id)}
                      className="min-h-7 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>{isAr ? 'تأكيد' : 'Confirm'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={isAr ? 'تجاهل' : 'Dismiss'}
                    onClick={() => onDismissUncertain(item.id)}
                    className="min-h-7 min-w-7 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-red-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

interface BlueprintComparisonCardProps {
  comparison: BlueprintComparisonSummary;
  language: Language;
  onFocusPoint: (x: number, y: number) => void;
}

export function BlueprintComparisonCard({
  comparison,
  language,
  onFocusPoint,
}: BlueprintComparisonCardProps) {
  const isAr = language === 'ar';
  const metrics = [
    { label: isAr ? 'الحدود الخارجية' : 'Boundary', val: comparison.boundaryMatchPct },
    { label: isAr ? 'استقامة الجدران' : 'Walls', val: comparison.wallAlignmentPct },
    { label: isAr ? 'مواقع الفتحات' : 'Openings', val: comparison.openingMatchPct },
    { label: isAr ? 'أبعاد الغرف' : 'Room Dims', val: comparison.roomDimMatchPct },
    { label: isAr ? 'تغطية الخطوط' : 'Ink Cover', val: comparison.inkCoveragePct },
  ];

  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-blue-600" />
          <span>{isAr ? 'مقارنة النموذج بالمخطط الأصلي' : 'Model vs. Blueprint Comparison'}</span>
        </h3>
        <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
          {comparison.overallMatchPct}%
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5 text-center">
        {metrics.map((m) => (
          <div key={m.label} className="rounded bg-slate-50 dark:bg-slate-800 p-1.5">
            <p className={`font-mono font-bold tabular-nums text-xs ${m.val >= 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {m.val}%
            </p>
            <p className="text-[9px] text-slate-500 truncate">{m.label}</p>
          </div>
        ))}
      </div>

      {comparison.items.length > 0 && (
        <div className="space-y-1 max-h-36 overflow-y-auto studio-scroll pe-1">
          {comparison.items.map((item) => {
            const Icon =
              item.status === 'match' || item.status === 'corrected'
                ? CheckCircle2
                : item.status === 'warning'
                  ? AlertTriangle
                  : AlertCircle;
            const cls =
              item.status === 'match'
                ? 'border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : item.status === 'corrected'
                  ? 'border-blue-200 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300'
                  : 'border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300';
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.x === undefined || item.y === undefined}
                onClick={() => {
                  if (typeof item.x === 'number' && typeof item.y === 'number') onFocusPoint(item.x, item.y);
                }}
                className={`w-full text-start p-2 rounded border flex items-start gap-2 ${cls}`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold text-[11px]">{item.label}</p>
                  <p className="text-[10px] opacity-90">{item.detail}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface DigitalPlanMapPanelProps {
  digitalMap: BlueprintDigitalMap;
  projectName: string;
  language: Language;
}

export function DigitalPlanMapPanel({
  digitalMap,
  projectName,
  language,
}: DigitalPlanMapPanelProps) {
  const isAr = language === 'ar';
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white"
        >
          <Code2 className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>{isAr ? 'الخريطة الهندسية الرقمية (JSON)' : 'Digital Plan Map (JSON)'}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          data-testid="download-digital-map-btn"
          onClick={() => downloadDigitalPlanJson(digitalMap, `${(projectName || 'plan').replace(/\s+/g, '_')}-digital-map.json`)}
          className="min-h-7 px-2.5 rounded border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-semibold flex items-center gap-1 text-[11px]"
        >
          <Download className="w-3 h-3" />
          <span>JSON</span>
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
        <div className="rounded bg-slate-50 dark:bg-slate-800 p-1.5">
          <strong>{digitalMap.walls.length}</strong> {isAr ? 'جدار' : 'walls'}
        </div>
        <div className="rounded bg-slate-50 dark:bg-slate-800 p-1.5">
          <strong>{digitalMap.rooms.length}</strong> {isAr ? 'غرفة' : 'rooms'}
        </div>
        <div className="rounded bg-slate-50 dark:bg-slate-800 p-1.5">
          <strong>{digitalMap.symbols.length}</strong> {isAr ? 'رمز' : 'symbols'}
        </div>
      </div>

      {expanded && (
        <pre className="max-h-56 overflow-auto studio-scroll rounded-lg bg-slate-950 text-slate-100 p-3 font-mono text-[10px] leading-relaxed" dir="ltr">
          {JSON.stringify(digitalMap, null, 2)}
        </pre>
      )}
    </div>
  );
}
