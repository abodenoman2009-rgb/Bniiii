import { useState } from 'react';
import { Menu, X, Globe } from 'lucide-react';
import { getTranslations } from '../data/i18n';
import type { AppSection, Language, OperatingMode } from '../types/studio';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderNavProps {
  section: AppSection;
  language: Language;
  mode: OperatingMode;
  onNavigate: (section: AppSection) => void;
  onToggleLanguage: () => void;
  onToggleMode: (mode: OperatingMode) => void;
}

const PRIMARY_NAV: AppSection[] = [
  'home',
  'editor',
  'blueprint',
  'templates',
  'components',
  'materials',
  'quantities',
  'gallery',
  'settings',
];

export function HeaderNav({
  section,
  language,
  mode,
  onNavigate,
  onToggleLanguage,
  onToggleMode,
}: HeaderNavProps) {
  const t = getTranslations(language);
  const [menuOpen, setMenuOpen] = useState(false);

  const labelMap: Record<AppSection, string> = {
    home: t.nav.home,
    new_project: t.nav.newProject,
    editor: t.nav.editor,
    blueprint: t.blueprint.navShort,
    components: t.nav.components,
    templates: t.nav.templates,
    materials: t.nav.materials,
    quantities: t.nav.quantities,
    gallery: t.nav.gallery,
    settings: t.nav.settings,
  };

  return (
    <header className="relative z-40 shrink-0 h-14 px-3 sm:px-5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
      {/* Brand Wordmark */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <img src="/icon.svg" alt="" className="w-7 h-7 rounded shrink-0" />
          <span>{t.brand}</span>
        </button>
      </div>

      {/* Desktop Navigation Links */}
      <nav aria-label="Primary" className="hidden xl:flex items-center gap-1 overflow-x-auto">
        {PRIMARY_NAV.map((item) => {
          const active = section === item;
          return (
            <button
              key={item}
              type="button"
              onClick={() => onNavigate(item)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {labelMap[item]}
            </button>
          );
        })}
      </nav>

      {/* Right Utilities: Mode Switch + Language + PWA + Mobile Menu */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Operating Mode Segmented Toggle */}
        <div
          className="hidden sm:flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          role="group"
          aria-label="Operating mode"
        >
          <button
            type="button"
            onClick={() => onToggleMode('beginner')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'beginner'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.mode.beginner}
          </button>
          <button
            type="button"
            onClick={() => onToggleMode('pro')}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'pro'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.mode.pro}
          </button>
        </div>

        <PWAInstallButton language={language} compact />

        <button
          type="button"
          onClick={onToggleLanguage}
          aria-label="Toggle language"
          className="min-h-9 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span>{language === 'en' ? 'العربية' : 'EN'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          className="xl:hidden min-h-9 min-w-9 flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {/* Collapsible Tablet/Mobile Nav Drawer */}
      {menuOpen && (
        <div className="xl:hidden absolute top-14 inset-x-0 z-50 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-lg p-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {[...PRIMARY_NAV, 'new_project' as AppSection].map((item) => {
              const active = section === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    onNavigate(item);
                    setMenuOpen(false);
                  }}
                  className={`min-h-11 px-3 py-2 rounded-md text-xs font-medium text-start transition-colors ${
                    active
                      ? 'bg-slate-900 dark:bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {item === 'blueprint' ? t.nav.blueprint : labelMap[item]}
                </button>
              );
            })}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 sm:hidden">
            <button
              type="button"
              onClick={() => onToggleMode('beginner')}
              className={`flex-1 min-h-10 rounded-md text-xs font-medium ${
                mode === 'beginner'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {t.mode.beginner}
            </button>
            <button
              type="button"
              onClick={() => onToggleMode('pro')}
              className={`flex-1 min-h-10 rounded-md text-xs font-medium ${
                mode === 'pro'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {t.mode.pro}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
