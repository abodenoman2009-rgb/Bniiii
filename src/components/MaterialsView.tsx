import { useState } from 'react';
import { Check } from 'lucide-react';
import { MATERIAL_CATALOG } from '../data/catalog';
import { getTranslations } from '../data/i18n';
import type { Language, MaterialId, MaterialSpec } from '../types/studio';

interface MaterialsViewProps {
  language: Language;
  defaultMaterial: MaterialId;
  hasSelection: boolean;
  onSetDefault: (id: MaterialId) => void;
  onApplyToSelected: (id: MaterialId) => void;
}

export function MaterialsView({
  language,
  defaultMaterial,
  hasSelection,
  onSetDefault,
  onApplyToSelected,
}: MaterialsViewProps) {
  const t = getTranslations(language);
  const [cat, setCat] = useState<'all' | MaterialSpec['category']>('all');

  const filtered = MATERIAL_CATALOG.filter((m) => cat === 'all' || m.category === cat);

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t.materials.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.materials.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-md">
            {(['all', 'structural', 'masonry', 'finishing', 'metal', 'glass', 'roof', 'site'] as const).map(
              (c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCat(c)}
                  className={`px-2.5 py-1 rounded text-xs font-medium capitalize ${
                    cat === c
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {c === 'all' ? t.materials.all : c}
                </button>
              ),
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((mat) => {
            const isDefault = mat.id === defaultMaterial;
            return (
              <div
                key={mat.id}
                className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
              >
                <div
                  className="h-24 border-b border-slate-100 dark:border-slate-800 relative"
                  style={{
                    backgroundColor: mat.colorHex,
                    backgroundImage:
                      mat.pattern === 'brick'
                        ? 'repeating-linear-gradient(0deg, transparent, transparent 14px, rgba(255,255,255,0.22) 14px, rgba(255,255,255,0.22) 16px), repeating-linear-gradient(90deg, transparent, transparent 28px, rgba(255,255,255,0.18) 28px, rgba(255,255,255,0.18) 30px)'
                        : mat.pattern === 'wood'
                          ? 'repeating-linear-gradient(90deg, rgba(0,0,0,0.08) 0px, transparent 3px, transparent 24px)'
                          : mat.pattern === 'glass'
                            ? 'linear-gradient(135deg, rgba(255,255,255,0.5) 0%, transparent 50%, rgba(255,255,255,0.25) 100%)'
                            : mat.pattern === 'tile'
                              ? 'repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 2px, transparent 2px, transparent 16px)'
                              : undefined,
                  }}
                />
                <div className="p-4 flex-1 flex flex-col gap-2.5">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {language === 'ar' ? mat.nameAr : mat.nameEn}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                      {t.materials.roughness} {mat.roughness.toFixed(2)} · {t.materials.metalness}{' '}
                      {mat.metalness.toFixed(2)}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {language === 'ar' ? mat.descAr : mat.descEn}
                    </p>
                  </div>
                  <div className="mt-auto pt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => onSetDefault(mat.id)}
                      className={`flex-1 min-h-9 px-2 rounded-md text-xs font-medium flex items-center justify-center gap-1 border ${
                        isDefault
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isDefault && <Check className="w-3.5 h-3.5" />}
                      <span>{isDefault ? t.materials.activeDefault : t.materials.setDefault}</span>
                    </button>
                    {hasSelection && (
                      <button
                        type="button"
                        onClick={() => onApplyToSelected(mat.id)}
                        className="min-h-9 px-3 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
                      >
                        {t.common.apply}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}
