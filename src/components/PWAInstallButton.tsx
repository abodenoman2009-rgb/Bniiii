import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/studio';

export function PWAInstallButton({
  language,
  compact = false,
}: {
  language: Language;
  compact?: boolean;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const label = language === 'ar' ? 'تثبيت التطبيق' : 'Install App';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'min-h-9 px-3 py-1.5 text-xs' : 'min-h-10 px-4 py-2 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'min-h-9 px-3 py-1.5 text-xs' : 'min-h-10 px-4 py-2 text-sm'
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{label}</span>
        </button>
        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-xl">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {language === 'ar' ? 'التثبيت على iPhone / iPad' : 'Install on iPhone / iPad'}
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {language === 'ar'
                  ? '1. اضغط على زر المشاركة في Safari.\n2. اختر إضافة إلى الشاشة الرئيسية.'
                  : '1. Tap the Share button in the Safari toolbar.\n2. Scroll down and tap Add to Home Screen.'}
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-4 w-full min-h-10 rounded-md bg-slate-900 dark:bg-blue-600 text-white text-sm font-medium"
              >
                {language === 'ar' ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
