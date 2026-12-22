import { ChevronLeft, ChevronRight, Sparkles, X, Check } from 'lucide-react';
import { getTranslations } from '../data/i18n';
import type { Language } from '../types/studio';

interface GuidedWizardProps {
  open: boolean;
  step: number;
  language: Language;
  onStepChange: (step: number) => void;
  onAutoBuildStep: (step: number) => void;
  onClose: () => void;
}

const STEP_PREVIEW_COLORS = [
  '#2563EB',
  '#0284C7',
  '#475569',
  '#334155',
  '#1D4ED8',
  '#B45338',
  '#0F766E',
  '#3B82F6',
  '#15803D',
];

export function GuidedWizard({
  open,
  step,
  language,
  onStepChange,
  onAutoBuildStep,
  onClose,
}: GuidedWizardProps) {
  if (!open) return null;
  const t = getTranslations(language);
  const total = t.wizard.steps.length;
  const safeStep = Math.max(0, Math.min(total - 1, step));
  const current = t.wizard.steps[safeStep];
  const canAutoPlace = safeStep >= 2 && safeStep <= 7;

  return (
    <aside
      aria-label={t.wizard.title}
      className="absolute bottom-24 end-3 sm:end-5 z-30 w-[calc(100%-24px)] max-w-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
    >
      {/* Top Progress */}
      <div className="h-1.5 bg-slate-100 dark:bg-slate-800">
        <div
          className="h-full bg-blue-600 transition-all duration-200"
          style={{ width: `${((safeStep + 1) / total) * 100}%` }}
        />
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums">
              {t.wizard.stepOf} {safeStep + 1} / {total}
            </p>
            <h3 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
              {current.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.wizard.close}
            className="min-h-8 min-w-8 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Simple visual step illustration */}
        <div className="mt-3 h-16 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
          <svg viewBox="0 0 180 56" className="w-44 h-14">
            <rect x="20" y="42" width="140" height="6" rx="2" fill="#CBD5E1" />
            {safeStep >= 2 && <rect x="34" y="36" width="112" height="6" fill="#475569" />}
            {safeStep >= 3 && (
              <>
                <rect x="38" y="18" width="6" height="18" fill="#64748B" />
                <rect x="87" y="18" width="6" height="18" fill="#64748B" />
                <rect x="136" y="18" width="6" height="18" fill="#64748B" />
              </>
            )}
            {safeStep >= 4 && <rect x="38" y="14" width="104" height="5" fill="#2563EB" />}
            {safeStep >= 5 && <rect x="44" y="19" width="92" height="17" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1" />}
            {safeStep >= 6 && <polygon points="32,15 90,2 148,15" fill={STEP_PREVIEW_COLORS[safeStep]} />}
            {safeStep >= 7 && (
              <>
                <rect x="84" y="25" width="12" height="11" fill="#5E3D28" />
                <rect x="54" y="23" width="16" height="8" fill="#60A5FA" />
                <rect x="110" y="23" width="16" height="8" fill="#60A5FA" />
              </>
            )}
          </svg>
        </div>

        <p className="mt-3 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          {current.desc}
        </p>
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {current.tip}
        </p>

        {canAutoPlace && (
          <button
            type="button"
            onClick={() => onAutoBuildStep(safeStep)}
            className="mt-3 w-full min-h-10 px-3 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t.wizard.autoPlace}</span>
          </button>
        )}

        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={safeStep === 0}
            onClick={() => onStepChange(safeStep - 1)}
            className="min-h-9 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t.wizard.prev}</span>
          </button>
          {safeStep < total - 1 ? (
            <button
              type="button"
              onClick={() => onStepChange(safeStep + 1)}
              className="min-h-9 px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-700 text-white text-xs font-medium flex items-center gap-1"
            >
              <span>{t.wizard.next}</span>
              <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-9 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t.wizard.finish}</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
