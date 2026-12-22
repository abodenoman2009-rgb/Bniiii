import { useState } from 'react';
import { getTranslations } from '../data/i18n';
import { BUILDING_TEMPLATES } from '../engine/templates';
import type { Language } from '../types/studio';

interface NewProjectViewProps {
  language: Language;
  onCreate: (config: {
    name: string;
    description: string;
    landWidth: number;
    landDepth: number;
    floorCount: number;
    floorHeight: number;
    templateId: string; // 'blank' | 'guided' | templateId
  }) => void;
}

export function NewProjectView({ language, onCreate }: NewProjectViewProps) {
  const t = getTranslations(language);
  const [name, setName] = useState(language === 'ar' ? 'مشروع مبنى جديد' : 'New Building Project');
  const [description, setDescription] = useState('');
  const [landWidth, setLandWidth] = useState(18);
  const [landDepth, setLandDepth] = useState(16);
  const [floorCount, setFloorCount] = useState(2);
  const [floorHeight, setFloorHeight] = useState(3.2);
  const [templateId, setTemplateId] = useState('guided');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate({
      name: name.trim(),
      description: description.trim(),
      landWidth: Math.max(6, Math.min(80, landWidth)),
      landDepth: Math.max(6, Math.min(80, landDepth)),
      floorCount: Math.max(1, Math.min(8, floorCount)),
      floorHeight: Math.max(2.4, Math.min(8, floorHeight)),
      templateId,
    });
  }

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="space-y-1 mb-6">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t.newProject.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.newProject.subtitle}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5"
        >
          <div className="space-y-1.5">
            <label htmlFor="proj-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t.newProject.projectName}
            </label>
            <input
              id="proj-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-10 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="proj-desc" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t.newProject.projectDesc}
            </label>
            <input
              id="proj-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full min-h-10 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t.newProject.landWidth}
              </span>
              <input
                type="number"
                min={6}
                max={80}
                value={landWidth}
                onChange={(e) => setLandWidth(Number(e.target.value) || 16)}
                className="w-full min-h-10 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t.newProject.landDepth}
              </span>
              <input
                type="number"
                min={6}
                max={80}
                value={landDepth}
                onChange={(e) => setLandDepth(Number(e.target.value) || 14)}
                className="w-full min-h-10 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t.newProject.floorCount}
              </span>
              <input
                type="number"
                min={1}
                max={8}
                value={floorCount}
                onChange={(e) => setFloorCount(Number(e.target.value) || 1)}
                className="w-full min-h-10 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1.5 block">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {t.newProject.floorHeight}
              </span>
              <input
                type="number"
                min={2.4}
                max={8}
                step={0.1}
                value={floorHeight}
                onChange={(e) => setFloorHeight(Number(e.target.value) || 3.2)}
                className="w-full min-h-10 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-2">
            <label htmlFor="proj-starter" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t.newProject.starter}
            </label>
            <select
              id="proj-starter"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="w-full min-h-10 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value="guided">{t.newProject.guidedStart}</option>
              <option value="blank">{t.newProject.blankPlot}</option>
              {BUILDING_TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {language === 'ar' ? tpl.nameAr : tpl.nameEn} ({tpl.footprintWidth}×{tpl.footprintDepth}m)
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="w-full min-h-11 px-5 py-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
          >
            {t.newProject.createBtn}
          </button>
        </form>
      </div>
    </main>
  );
}
