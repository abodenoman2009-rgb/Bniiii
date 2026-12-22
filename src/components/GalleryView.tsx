import { useRef, useState } from 'react';
import { Copy, Download, History, Layers, Plus, Trash2, Upload } from 'lucide-react';
import { getTranslations } from '../data/i18n';
import { exportProjectJSON } from '../engine/exporters';
import type { Language, Project, ProjectSnapshotVersion } from '../types/studio';
import { ConfirmModal } from './ConfirmModal';

interface GalleryViewProps {
  language: Language;
  projects: Project[];
  activeProjectId: string;
  onCreateNew: () => void;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onImportProjectJSON: (project: Project) => void;
  onRestoreVersion: (projectId: string, version: ProjectSnapshotVersion) => void;
}

export function GalleryView({
  language,
  projects,
  activeProjectId,
  onCreateNew,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onImportProjectJSON,
  onRestoreVersion,
}: GalleryViewProps) {
  const t = getTranslations(language);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Project | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Project;
      if (!parsed || !Array.isArray(parsed.elements) || !Array.isArray(parsed.floors)) {
        setErrorMsg('Invalid project JSON file.');
        return;
      }
      setErrorMsg(null);
      onImportProjectJSON(parsed);
    } catch {
      setErrorMsg('Could not parse JSON file.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t.gallery.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.gallery.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept=".json" onChange={handleFileChange} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-10 px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium flex items-center gap-1.5"
            >
              <Upload className="w-4 h-4" />
              <span>{t.gallery.importJson}</span>
            </button>
            <button
              type="button"
              onClick={onCreateNew}
              className="min-h-10 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{t.gallery.createNew}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((proj) => {
            const active = proj.id === activeProjectId;
            return (
              <article
                key={proj.id}
                className={`rounded-lg bg-white dark:bg-slate-900 border overflow-hidden flex flex-col ${
                  active ? 'border-blue-600' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {proj.thumbnailDataUrl ? (
                  <img
                    src={proj.thumbnailDataUrl}
                    alt={proj.name}
                    className="w-full h-40 object-cover border-b border-slate-100 dark:border-slate-800"
                  />
                ) : (
                  <div className="h-40 bg-slate-100 dark:bg-slate-800 flex items-center justify-center border-b border-slate-200 dark:border-slate-700">
                    <Layers className="w-10 h-10 text-slate-400" />
                  </div>
                )}

                <div className="p-4 flex-1 flex flex-col gap-3">
                  {editingId === proj.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (draftName.trim()) onRenameProject(proj.id, draftName.trim());
                        setEditingId(null);
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        autoFocus
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="flex-1 min-h-8 px-2 rounded border border-blue-500 bg-white dark:bg-slate-800 text-sm"
                      />
                      <button type="submit" className="px-2.5 rounded bg-blue-600 text-white text-xs font-medium">
                        {t.common.save}
                      </button>
                    </form>
                  ) : (
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {proj.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {proj.elements.length} {t.gallery.elements} · {proj.floors.length}{' '}
                        {language === 'en' && proj.floors.length === 1
                          ? 'Floor'
                          : t.templates.floorsLabel}{' '}
                        · {proj.land.width}×{proj.land.depth}m
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {t.gallery.updated}: {new Date(proj.updatedAt).toLocaleString()}
                      </p>
                    </div>
                  )}

                  <div className="mt-auto pt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="flex-1 min-h-9 px-3 rounded-md bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium"
                    >
                      {t.gallery.open}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(proj.id);
                        setDraftName(proj.name);
                      }}
                      className="min-h-9 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs"
                    >
                      {t.gallery.rename}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateProject(proj.id)}
                      aria-label={`${t.gallery.duplicate} ${proj.name}`}
                      className="min-h-9 min-w-9 flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-700"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryTarget(proj)}
                      aria-label={`${t.gallery.versions} ${proj.name}`}
                      className="min-h-9 min-w-9 flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-700"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => exportProjectJSON(proj)}
                      aria-label={`${t.gallery.exportJson} ${proj.name}`}
                      className="min-h-9 min-w-9 flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-700"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={projects.length <= 1}
                      onClick={() => setDeleteTarget(proj.id)}
                      aria-label={`${t.gallery.delete} ${proj.name}`}
                      className="min-h-9 min-w-9 flex items-center justify-center rounded-md border border-red-200 dark:border-red-900 text-red-600 disabled:opacity-35"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Version History Drawer Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.gallery.versionHistory}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{historyTarget.name}</p>
            <div className="mt-4 space-y-2 max-h-64 overflow-y-auto studio-scroll">
              {(!historyTarget.versions || historyTarget.versions.length === 0) ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No previous recovery snapshots yet. Snapshots are created automatically as you edit.
                </p>
              ) : (
                historyTarget.versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded border border-slate-200 dark:border-slate-700"
                  >
                    <div>
                      <p className="text-xs font-medium text-slate-900 dark:text-white">{ver.label}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {new Date(ver.savedAt).toLocaleString()} · {ver.elementCount} obj
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreVersion(historyTarget.id, ver);
                        setHistoryTarget(null);
                      }}
                      className="min-h-8 px-3 rounded bg-blue-600 text-white text-xs font-medium"
                    >
                      {t.gallery.restoreVersion}
                    </button>
                  </div>
                ))
              )}
            </div>
            <button
              type="button"
              onClick={() => setHistoryTarget(null)}
              className="mt-4 w-full min-h-9 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title={t.gallery.deleteProjectTitle}
        message={t.gallery.deleteProjectMsg}
        confirmLabel={t.gallery.delete}
        cancelLabel={t.common.cancel}
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteProject(deleteTarget);
          setDeleteTarget(null);
        }}
      />
    </main>
  );
}
