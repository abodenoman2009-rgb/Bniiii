import {
  ChevronDown,
  ChevronUp,
  Copy,
  Maximize2,
  MousePointer2,
  Move,
  Redo2,
  RotateCw,
  Trash2,
  Undo2,
  Footprints,
} from 'lucide-react';
import { getTranslations } from '../data/i18n';
import type { CameraPreset, Language, TransformTool } from '../types/studio';

interface EditorBottomDockProps {
  language: Language;
  collapsed: boolean;
  tool: TransformTool;
  hasSelection: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isWalkthrough: boolean;
  onToggleCollapse: () => void;
  onSetTool: (tool: TransformTool) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
}

export function EditorBottomDock({
  language,
  collapsed,
  tool,
  hasSelection,
  canUndo,
  canRedo,
  isWalkthrough,
  onToggleCollapse,
  onSetTool,
  onDuplicate,
  onDelete,
  onUndo,
  onRedo,
  onCameraPreset,
}: EditorBottomDockProps) {
  const t = getTranslations(language);

  return (
    <div className="pointer-events-none absolute bottom-3 inset-x-0 z-20 flex flex-col items-center px-2">
      {/* Collapse/Expand Toggle Tab */}
      <button
        type="button"
        onClick={onToggleCollapse}
        className="pointer-events-auto mb-1 px-3 py-1 rounded-t-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 shadow-sm"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>{collapsed ? t.editor.showControls : t.editor.hideControls}</span>
      </button>

      {!collapsed && (
        <div className="pointer-events-auto max-w-[min(940px,calc(100%-16px))] overflow-x-auto studio-scroll rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg p-1.5 flex items-center gap-1">
          {/* Transform Tools */}
          {([
            ['select', MousePointer2, t.editor.select],
            ['move', Move, t.editor.move],
            ['rotate', RotateCw, t.editor.rotate],
            ['scale', Maximize2, t.editor.scale],
          ] as const).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onSetTool(id)}
              aria-label={label}
              title={label}
              className={`min-h-10 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tool === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}

          <span className="h-6 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />

          {/* Selection Actions */}
          <button
            type="button"
            disabled={!hasSelection}
            onClick={onDuplicate}
            aria-label={t.editor.duplicate}
            title={t.editor.duplicate}
            className="min-h-10 min-w-10 px-2 rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!hasSelection}
            onClick={onDelete}
            aria-label={t.editor.delete}
            title={t.editor.delete}
            className="min-h-10 min-w-10 px-2 rounded-md flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-35 shrink-0"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <span className="h-6 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />

          {/* Undo / Redo */}
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label={t.editor.undo}
            title={t.editor.undo}
            className="min-h-10 min-w-10 px-2 rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label={t.editor.redo}
            title={t.editor.redo}
            className="min-h-10 min-w-10 px-2 rounded-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <span className="h-6 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />

          {/* Camera Views */}
          {([
            ['perspective', t.editor.camPersp],
            ['top', t.editor.camTop],
            ['front', t.editor.camFront],
            ['rear', t.editor.camRear],
            ['left', t.editor.camLeft],
            ['right', t.editor.camRight],
          ] as const).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => onCameraPreset(preset)}
              className="min-h-10 px-2.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => onCameraPreset(isWalkthrough ? 'perspective' : 'walkthrough')}
            className={`min-h-10 px-2.5 rounded-md text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 ${
              isWalkthrough
                ? 'bg-emerald-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Footprints className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">
              {isWalkthrough ? t.editor.exitWalk : t.editor.walkthrough}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
