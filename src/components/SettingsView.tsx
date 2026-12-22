import { useState } from 'react';
import { getTranslations } from '../data/i18n';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { StudioSettings } from '../types/studio';
import { ConfirmModal } from './ConfirmModal';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: StudioSettings;
  onChange: (patch: Partial<StudioSettings>) => void;
  onResetAllData: () => void;
}

export function SettingsView({ settings, onChange, onResetAllData }: SettingsViewProps) {
  const t = getTranslations(settings.language);
  const { isInstalled } = usePWAInstall();
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            {t.settings.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.settings.subtitle}
          </p>
        </div>

        <section className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {/* Language */}
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{t.settings.language}</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ language: 'en' })}
                className={`min-h-9 px-3.5 rounded-md text-xs font-medium ${
                  settings.language === 'en'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                English (LTR)
              </button>
              <button
                type="button"
                onClick={() => onChange({ language: 'ar' })}
                className={`min-h-9 px-3.5 rounded-md text-xs font-medium ${
                  settings.language === 'ar'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                العربية (RTL)
              </button>
            </div>
          </div>

          {/* Operating Mode */}
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{t.settings.mode}</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ mode: 'beginner' })}
                className={`min-h-9 px-3.5 rounded-md text-xs font-medium ${
                  settings.mode === 'beginner'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {t.mode.beginner}
              </button>
              <button
                type="button"
                onClick={() => onChange({ mode: 'pro' })}
                className={`min-h-9 px-3.5 rounded-md text-xs font-medium ${
                  settings.mode === 'pro'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {t.mode.pro}
              </button>
            </div>
          </div>

          {/* Theme */}
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{t.settings.theme}</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ theme: 'light' })}
                className={`min-h-9 px-3.5 rounded-md text-xs font-medium ${
                  settings.theme === 'light'
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {t.settings.light}
              </button>
              <button
                type="button"
                onClick={() => onChange({ theme: 'dark' })}
                className={`min-h-9 px-3.5 rounded-md text-xs font-medium ${
                  settings.theme === 'dark'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-300 dark:border-slate-700'
                }`}
              >
                {t.settings.dark}
              </button>
            </div>
          </div>

          {/* Units */}
          <div className="p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">{t.settings.units}</span>
            <select
              value={settings.units}
              onChange={(e) => onChange({ units: e.target.value as StudioSettings['units'] })}
              className="min-h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              <option value="m">Meters (m)</option>
              <option value="cm">Centimeters (cm)</option>
              <option value="ft">Feet (ft)</option>
            </select>
          </div>

          {/* Snap & Grid Toggles */}
          <div className="p-4 flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t.settings.snap}</span>
            <div className="flex items-center gap-3">
              <select
                value={settings.snapSize}
                onChange={(e) => onChange({ snapSize: Number(e.target.value) })}
                className="min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
              >
                <option value={0.1}>0.1 m</option>
                <option value={0.25}>0.25 m</option>
                <option value={0.5}>0.5 m</option>
                <option value={1}>1.0 m</option>
              </select>
              <input
                type="checkbox"
                checked={settings.snapEnabled}
                onChange={(e) => onChange({ snapEnabled: e.target.checked })}
                className="w-4 h-4 accent-blue-600"
              />
            </div>
          </div>

          <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-sm font-medium">{t.settings.showGrid}</span>
            <input
              type="checkbox"
              checked={settings.showGrid}
              onChange={(e) => onChange({ showGrid: e.target.checked })}
              className="w-4 h-4 accent-blue-600"
            />
          </label>

          <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-sm font-medium">{t.settings.showDimensions}</span>
            <input
              type="checkbox"
              checked={settings.showDimensions}
              onChange={(e) => onChange({ showDimensions: e.target.checked })}
              className="w-4 h-4 accent-blue-600"
            />
          </label>

          <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
            <span className="text-sm font-medium">{t.settings.showShadows}</span>
            <input
              type="checkbox"
              checked={settings.showShadows}
              onChange={(e) => onChange({ showShadows: e.target.checked })}
              className="w-4 h-4 accent-blue-600"
            />
          </label>
        </section>

        {/* PWA Install Section */}
        <section className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t.settings.pwaTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {isInstalled ? t.settings.installed : t.settings.pwaDesc}
            </p>
          </div>
          <PWAInstallButton language={settings.language} />
        </section>

        {/* Danger Zone */}
        <section className="rounded-lg bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-red-700 dark:text-red-400">
              {t.settings.dangerZone}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {t.settings.resetConfirmMsg}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="min-h-9 px-4 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
          >
            {t.settings.resetAll}
          </button>
        </section>
      </div>

      <ConfirmModal
        open={confirmReset}
        title={t.settings.resetConfirmTitle}
        message={t.settings.resetConfirmMsg}
        confirmLabel={t.common.confirm}
        cancelLabel={t.common.cancel}
        destructive
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          onResetAllData();
          setConfirmReset(false);
        }}
      />
    </main>
  );
}
