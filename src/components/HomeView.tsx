import { useRef } from 'react';
import { ArrowRight, Box, Compass, FolderOpen, Images, Layers, Plus } from 'lucide-react';
import { getTranslations } from '../data/i18n';
import { BUILDING_TEMPLATES } from '../engine/templates';
import type { AppSection, Language, OperatingMode, Project } from '../types/studio';
import { TemplatePreviewSvg } from './ComponentPreviewSvg';

interface HomeViewProps {
  language: Language;
  mode: OperatingMode;
  projects: Project[];
  activeProjectId: string;
  onNavigate: (section: AppSection) => void;
  onOpenProject: (id: string) => void;
  onStartWizard: () => void;
  onOpenTemplate: (templateId: string) => void;
  onSetMode: (mode: OperatingMode) => void;
  onPickGalleryFiles: (files: File[]) => void;
}

export function HomeView({
  language,
  mode,
  projects,
  activeProjectId,
  onNavigate,
  onOpenProject,
  onStartWizard,
  onOpenTemplate,
  onSetMode,
  onPickGalleryFiles,
}: HomeViewProps) {
  const t = getTranslations(language);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Native photo gallery picker opened synchronously on tap — NO capture attribute */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        multiple
        data-testid="home-gallery-input"
        aria-label={t.blueprint.importGalleryBtn}
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length > 0) onPickGalleryFiles(picked);
        }}
        className="sr-only"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12">
        {/* Hero Band */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              {t.home.freeLocalNote}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              {t.home.title}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              {t.home.subtitle}
            </p>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('editor')}
                className="min-h-11 px-5 py-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Box className="w-4 h-4 shrink-0" />
                <span>{t.home.openEditor}</span>
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                data-testid="home-import-gallery-btn"
                className="min-h-11 px-5 py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shadow-sm"
              >
                <Images className="w-4 h-4 shrink-0" />
                <span>{t.blueprint.importGalleryBtn}</span>
              </button>
              <button
                type="button"
                onClick={onStartWizard}
                className="min-h-11 px-4 py-2.5 rounded-md bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span>{t.home.startWizard}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('new_project')}
                className="min-h-11 px-4 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900 text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{t.home.startNew}</span>
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.home.quickStats}
            </p>
          </div>

          {/* Mode Selection Card */}
          <div className="lg:col-span-5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {language === 'ar' ? 'اختر أسلوب العمل المفضل' : 'Choose Your Workspace Mode'}
            </h2>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  onSetMode('beginner');
                  onNavigate('editor');
                }}
                className={`w-full text-start p-3.5 rounded-md border transition-colors ${
                  mode === 'beginner'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.mode.beginner}
                  </span>
                  <ArrowRight className="w-4 h-4 text-blue-600 rtl:rotate-180" />
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {t.mode.beginnerDesc}
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetMode('pro');
                  onNavigate('editor');
                }}
                className={`w-full text-start p-3.5 rounded-md border transition-colors ${
                  mode === 'pro'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.mode.pro}
                  </span>
                  <ArrowRight className="w-4 h-4 text-blue-600 rtl:rotate-180" />
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {t.mode.proDesc}
                </p>
              </button>
            </div>
          </div>
        </section>

        {/* Ready-Made 3D Templates Strip */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t.home.featuredTemplates}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('templates')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              <span>{t.home.browseTemplates}</span>
              <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {BUILDING_TEMPLATES.slice(0, 4).map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
              >
                <div className="h-32 border-b border-slate-100 dark:border-slate-800">
                  <TemplatePreviewSvg
                    category={tpl.category}
                    floors={tpl.floors}
                    accentColor={tpl.accentColor}
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {language === 'ar' ? tpl.nameAr : tpl.nameEn}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {tpl.floors}{' '}
                      {language === 'en' && tpl.floors === 1 ? 'Floor' : t.templates.floorsLabel} ·{' '}
                      {tpl.footprintWidth}×{tpl.footprintDepth}m
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenTemplate(tpl.id)}
                    className="w-full min-h-9 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-blue-600 hover:text-white hover:border-blue-600 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
                  >
                    {t.templates.insertNew}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Recent Local Projects */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              {t.home.recentProjects}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('gallery')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{t.nav.gallery}</span>
            </button>
          </div>
          {projects.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6">{t.home.noProjects}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {projects.slice(0, 6).map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    className={`rounded-lg bg-white dark:bg-slate-900 border overflow-hidden flex flex-col ${
                      isActive
                        ? 'border-blue-500'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {proj.thumbnailDataUrl ? (
                      <img
                        src={proj.thumbnailDataUrl}
                        alt={proj.name}
                        className="w-full h-36 object-cover border-b border-slate-100 dark:border-slate-800"
                      />
                    ) : (
                      <div className="h-36 bg-slate-100 dark:bg-slate-800 flex items-center justify-center border-b border-slate-200 dark:border-slate-700">
                        <Layers className="w-8 h-8 text-slate-400" />
                      </div>
                    )}
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {proj.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {proj.elements.length} {t.gallery.elements} · {proj.floors.length}{' '}
                          {language === 'en' && proj.floors.length === 1
                            ? 'Floor'
                            : t.templates.floorsLabel}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="min-h-9 px-3 py-1.5 rounded-md bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        {t.home.resume}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
