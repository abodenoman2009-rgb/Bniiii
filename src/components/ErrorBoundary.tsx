import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Studio ErrorBoundary caught error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetAndReload = () => {
    try {
      localStorage.removeItem('3d_building_studio_projects_v1');
      localStorage.removeItem('3d_building_studio_active_id_v1');
      localStorage.removeItem('3d_building_studio_settings_v1');
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isArabic = document.documentElement.lang === 'ar';
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            {isArabic ? 'حدث خطأ أثناء تشغيل الاستوديو' : 'Something went wrong'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {isArabic
              ? 'يمكنك إعادة تحميل الصفحة أو إعادة ضبط البيانات المحلية المؤقتة للمتابعة.'
              : 'Reload the page to retry, or reset cached local studio data if the problem continues.'}
          </p>
          {this.state.errorMessage && (
            <p className="text-[11px] font-mono text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-md px-3 py-2 break-words">
              {this.state.errorMessage}
            </p>
          )}
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-10 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
            >
              {isArabic ? 'إعادة التحميل' : 'Reload'}
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="min-h-10 px-4 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium"
            >
              {isArabic ? 'إعادة ضبط البيانات' : 'Reset Local Data'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
