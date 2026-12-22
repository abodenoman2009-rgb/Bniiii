import { useState } from 'react';
import { Search } from 'lucide-react';
import { CATEGORY_LIST, COMPONENT_CATALOG } from '../data/catalog';
import { getTranslations } from '../data/i18n';
import type { ElementCategory, ElementType, Language } from '../types/studio';
import { ComponentPreviewSvg } from './ComponentPreviewSvg';

interface ComponentsViewProps {
  language: Language;
  onPlaceInEditor: (type: ElementType) => void;
}

export function ComponentsView({ language, onPlaceInEditor }: ComponentsViewProps) {
  const t = getTranslations(language);
  const [cat, setCat] = useState<'all' | ElementCategory>('all');
  const [query, setQuery] = useState('');

  const filtered = COMPONENT_CATALOG.filter((item) => {
    if (cat !== 'all' && item.category !== cat) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        item.nameEn.toLowerCase().includes(q) ||
        item.nameAr.toLowerCase().includes(q) ||
        item.descEn.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t.components.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.components.subtitle}
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 start-3 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.editor.searchPlaceholder}
              className="w-full min-h-10 ps-9 pe-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCat('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              cat === 'all'
                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            {t.components.allCategories} ({COMPONENT_CATALOG.length})
          </button>
          {CATEGORY_LIST.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCat(c.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                cat === c.id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {language === 'ar' ? c.nameAr : c.nameEn}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((spec) => (
            <div
              key={spec.type}
              className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                  <ComponentPreviewSvg category={spec.category} className="w-11 h-11" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {language === 'ar' ? spec.nameAr : spec.nameEn}
                  </h2>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {spec.defaultDimensions.width} × {spec.defaultDimensions.height} × {spec.defaultDimensions.depth}m
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex-1">
                {language === 'ar' ? spec.descAr : spec.descEn}
              </p>
              <button
                type="button"
                onClick={() => onPlaceInEditor(spec.type)}
                className="w-full min-h-9 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
              >
                {t.components.insertEditor}
              </button>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
