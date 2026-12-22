import { useState } from 'react';
import { Download, PlusCircle } from 'lucide-react';
import { getTranslations } from '../data/i18n';
import { exportElementsToGLB } from '../engine/exporters';
import { BUILDING_TEMPLATES } from '../engine/templates';
import type { Language, TemplateSpec } from '../types/studio';
import { TemplatePreviewSvg } from './ComponentPreviewSvg';

interface TemplatesViewProps {
  language: Language;
  onOpenAsNewProject: (templateId: string) => void;
  onInsertIntoCurrent: (templateId: string) => void;
}

export function TemplatesView({
  language,
  onOpenAsNewProject,
  onInsertIntoCurrent,
}: TemplatesViewProps) {
  const t = getTranslations(language);
  const [filter, setFilter] = useState<'all' | TemplateSpec['category']>('all');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const filtered = BUILDING_TEMPLATES.filter(
    (tpl) => filter === 'all' || tpl.category === filter,
  );

  async function handleDownloadGLB(tpl: TemplateSpec) {
    setDownloadingId(tpl.id);
    try {
      const built = tpl.build();
      await exportElementsToGLB(built.elements, tpl.nameEn);
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t.templates.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.templates.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-md">
            {([
              ['all', t.templates.all],
              ['residential', t.templates.residential],
              ['commercial', t.templates.commercial],
              ['industrial', t.templates.industrial],
              ['structural', t.templates.structural],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
                  filter === id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map((tpl) => (
            <article
              key={tpl.id}
              className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
            >
              <div className="h-36 border-b border-slate-100 dark:border-slate-800">
                <TemplatePreviewSvg
                  category={tpl.category}
                  floors={tpl.floors}
                  accentColor={tpl.accentColor}
                />
              </div>
              <div className="p-4 flex-1 flex flex-col gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {language === 'ar' ? tpl.nameAr : tpl.nameEn}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {tpl.floors}{' '}
                    {language === 'en' && tpl.floors === 1 ? 'Floor' : t.templates.floorsLabel} ·{' '}
                    {tpl.footprintWidth}×{tpl.footprintDepth}m
                  </p>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {language === 'ar' ? tpl.descAr : tpl.descEn}
                  </p>
                </div>

                <div className="mt-auto space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenAsNewProject(tpl.id)}
                    className="w-full min-h-10 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
                  >
                    {t.templates.insertNew}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onInsertIntoCurrent(tpl.id)}
                      className="min-h-9 px-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center justify-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{language === 'ar' ? 'إدراج' : 'Insert'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={downloadingId === tpl.id}
                      onClick={() => handleDownloadGLB(tpl)}
                      className="min-h-9 px-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center justify-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>GLB</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
