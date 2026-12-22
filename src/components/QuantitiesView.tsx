import { AlertTriangle, Download, FileText } from 'lucide-react';
import { getTranslations } from '../data/i18n';
import { exportFloorPlanPDF, exportQuantitiesToCSV } from '../engine/exporters';
import { calculateQuantities } from '../engine/quantities';
import type { Language, MaterialPrices, Project } from '../types/studio';

interface QuantitiesViewProps {
  language: Language;
  project: Project;
  onUpdatePrices: (prices: MaterialPrices) => void;
  onCaptureSnapshot: () => string | undefined;
}

export function QuantitiesView({
  language,
  project,
  onUpdatePrices,
  onCaptureSnapshot,
}: QuantitiesViewProps) {
  const t = getTranslations(language);
  const report = calculateQuantities(project.elements, project.prices);
  const cur = project.prices.currency || 'USD';

  function updateField<K extends keyof MaterialPrices>(key: K, val: MaterialPrices[K]) {
    onUpdatePrices({ ...project.prices, [key]: val });
  }

  const rows: Array<{ label: string; value: string; unit: string; cost?: string; bold?: boolean }> = [
    { label: t.quantities.concreteTotal, value: report.concreteVolumeM3.toFixed(2), unit: 'm³', cost: report.costs.concrete.toFixed(2), bold: true },
    { label: t.quantities.foundationsConc, value: report.foundationConcreteM3.toFixed(2), unit: 'm³' },
    { label: t.quantities.columnsConc, value: report.columnConcreteM3.toFixed(2), unit: 'm³' },
    { label: t.quantities.beamsConc, value: report.beamConcreteM3.toFixed(2), unit: 'm³' },
    { label: t.quantities.slabsConc, value: report.slabConcreteM3.toFixed(2), unit: 'm³' },
    { label: t.quantities.wallGross, value: report.grossWallAreaM2.toFixed(2), unit: 'm²' },
    { label: t.quantities.openingDeduct, value: `−${report.openingDeductionM2.toFixed(2)}`, unit: 'm²' },
    { label: t.quantities.wallNet, value: report.netWallAreaM2.toFixed(2), unit: 'm²', bold: true },
    { label: t.quantities.wallVol, value: report.wallVolumeM3.toFixed(2), unit: 'm³' },
    { label: t.quantities.estBlocks, value: String(report.estimatedBlocks), unit: 'pcs', cost: report.costs.masonry.toFixed(2) },
    { label: t.quantities.estBricks, value: String(report.estimatedBricks), unit: 'pcs' },
    { label: t.quantities.floorArea, value: report.floorAreaM2.toFixed(2), unit: 'm²', cost: report.costs.flooring.toFixed(2) },
    { label: t.quantities.roofArea, value: report.roofAreaM2.toFixed(2), unit: 'm²', cost: report.costs.roofing.toFixed(2) },
    { label: t.quantities.paintArea, value: report.finishingPaintAreaM2.toFixed(2), unit: 'm²', cost: report.costs.paint.toFixed(2) },
    {
      label: t.quantities.rebarEst,
      value: report.rebarKg !== null ? report.rebarKg.toFixed(1) : t.quantities.rebarUnset,
      unit: report.rebarKg !== null ? 'kg' : '',
      cost: report.costs.rebar !== null ? report.costs.rebar.toFixed(2) : undefined,
      bold: report.rebarKg !== null,
    },
  ];

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t.quantities.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.quantities.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => exportQuantitiesToCSV(project, report)}
              className="min-h-10 px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{t.quantities.exportCSV}</span>
            </button>
            <button
              type="button"
              onClick={() => exportFloorPlanPDF(project, report, onCaptureSnapshot())}
              className="min-h-10 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>{t.quantities.exportPDF}</span>
            </button>
          </div>
        </div>

        {/* Engineering Integrity Disclaimer */}
        <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/35 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <p className="font-semibold">{t.quantities.disclaimerTitle}</p>
            <p className="mt-1">{t.quantities.disclaimerBody}</p>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.quantities.concreteTotal}</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {report.concreteVolumeM3.toFixed(1)} <span className="text-sm font-normal text-slate-500">m³</span>
            </p>
          </div>
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.quantities.wallNet}</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {report.netWallAreaM2.toFixed(1)} <span className="text-sm font-normal text-slate-500">m²</span>
            </p>
          </div>
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.quantities.floorArea}</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {report.floorAreaM2.toFixed(1)} <span className="text-sm font-normal text-slate-500">m²</span>
            </p>
          </div>
          <div className="rounded-lg bg-slate-900 dark:bg-blue-950 border border-slate-800 dark:border-blue-800 p-4 text-white">
            <p className="text-xs text-slate-300">{t.quantities.totalEstCost}</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums">
              {report.costs.total.toLocaleString(undefined, { maximumFractionDigits: 0 })}{' '}
              <span className="text-xs font-normal text-slate-300">{cur}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editable Unit Prices */}
          <div className="lg:col-span-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.quantities.unitPrices}
            </h2>
            <div className="space-y-3">
              {([
                ['currency', language === 'ar' ? 'العملة' : 'Currency', 'text'],
                ['concretePerM3', language === 'ar' ? `الخرسانة (${cur}/م³)` : `Concrete (${cur}/m³)`, 'number'],
                ['blockPerUnit', language === 'ar' ? `البلوك (${cur}/حبة)` : `CMU Block (${cur}/pc)`, 'number'],
                ['brickPerUnit', language === 'ar' ? `الطوب (${cur}/حبة)` : `Clay Brick (${cur}/pc)`, 'number'],
                ['flooringPerM2', language === 'ar' ? `الأرضيات (${cur}/م²)` : `Flooring (${cur}/m²)`, 'number'],
                ['roofingPerM2', language === 'ar' ? `الأسقف (${cur}/م²)` : `Roofing (${cur}/m²)`, 'number'],
                ['paintPerM2', language === 'ar' ? `الدهان/اللياسة (${cur}/م²)` : `Paint / Plaster (${cur}/m²)`, 'number'],
                ['steelRatioKgPerM3', language === 'ar' ? 'نسبة الحديد (كجم/م³)' : 'Rebar Ratio (kg/m³)', 'number'],
                ['rebarPerKg', language === 'ar' ? `سعر الحديد (${cur}/كجم)` : `Rebar Price (${cur}/kg)`, 'number'],
              ] as const).map(([key, label, inputType]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">{label}</span>
                  <input
                    type={inputType}
                    step={inputType === 'number' ? '0.1' : undefined}
                    min={inputType === 'number' ? 0 : undefined}
                    value={project.prices[key]}
                    onChange={(e) => {
                      if (inputType === 'text') {
                        updateField(key, e.target.value.slice(0, 6).toUpperCase());
                      } else {
                        const n = parseFloat(e.target.value);
                        updateField(key, Number.isFinite(n) && n >= 0 ? n : 0);
                      }
                    }}
                    className="w-24 min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-end font-mono tabular-nums"
                  />
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
              {t.quantities.rebarNote}
            </p>
          </div>

          {/* Quantities Table */}
          <div className="lg:col-span-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-3 px-4 text-start font-semibold">{t.quantities.item}</th>
                    <th className="py-3 px-4 text-end font-semibold">{t.quantities.value}</th>
                    <th className="py-3 px-4 text-start font-semibold">{t.quantities.unit}</th>
                    <th className="py-3 px-4 text-end font-semibold">{t.quantities.estCost} ({cur})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((r) => (
                    <tr key={r.label} className={r.bold ? 'bg-slate-50/70 dark:bg-slate-800/40 font-semibold' : ''}>
                      <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200">{r.label}</td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-900 dark:text-white">{r.value}</td>
                      <td className="py-2.5 px-4 text-slate-500 font-mono">{r.unit}</td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {r.cost ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>{language === 'ar' ? 'الأعمدة' : 'Columns'}: {report.columnCount}</span>
              <span>{language === 'ar' ? 'الكمرات' : 'Beams'}: {report.beamCount}</span>
              <span>{language === 'ar' ? 'الأبواب' : 'Doors'}: {report.doorCount}</span>
              <span>{language === 'ar' ? 'النوافذ' : 'Windows'}: {report.windowCount}</span>
              <span>{language === 'ar' ? 'السلالم' : 'Stairs'}: {report.stairCount}</span>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
