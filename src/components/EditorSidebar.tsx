import { useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Lock,
  Minus,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Unlock,
  Layers,
  X,
} from 'lucide-react';
import {
  CATEGORY_LIST,
  COMPONENT_CATALOG,
  MATERIAL_CATALOG,
  getComponentSpec,
} from '../data/catalog';
import { getTranslations } from '../data/i18n';
import { clampDimensions, formatLength } from '../engine/geometryMath';
import type {
  BuildingElement,
  ElementCategory,
  ElementType,
  FloorLevel,
  Language,
  MaterialId,
  OperatingMode,
  UnitSystem,
} from '../types/studio';
import { ComponentPreviewSvg } from './ComponentPreviewSvg';

export type SidebarTab = 'add' | 'properties' | 'floors';

interface EditorSidebarProps {
  open: boolean;
  tab: SidebarTab;
  language: Language;
  mode: OperatingMode;
  units: UnitSystem;
  floors: FloorLevel[];
  activeFloorId: string;
  elements: BuildingElement[];
  selectedIds: string[];
  pendingPlacementType: ElementType | null;
  onTabChange: (tab: SidebarTab) => void;
  onClose: () => void;
  onStartPlace: (type: ElementType) => void;
  onQuickDrop: (type: ElementType) => void;
  onUpdateElement: (id: string, patch: Partial<BuildingElement>, recordHistory?: boolean) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSelectFloor: (floorId: string) => void;
  onToggleFloorVisibility: (floorId: string) => void;
  onAddFloor: () => void;
  onDuplicateFloor: () => void;
  onSelectElement: (ids: string[]) => void;
}

export function EditorSidebar({
  open,
  tab,
  language,
  mode,
  units,
  floors,
  activeFloorId,
  elements,
  selectedIds,
  pendingPlacementType,
  onTabChange,
  onClose,
  onStartPlace,
  onQuickDrop,
  onUpdateElement,
  onDuplicateSelected,
  onDeleteSelected,
  onSelectFloor,
  onToggleFloorVisibility,
  onAddFloor,
  onDuplicateFloor,
  onSelectElement,
}: EditorSidebarProps) {
  const t = getTranslations(language);
  const [activeCategory, setActiveCategory] = useState<ElementCategory | 'all'>('all');
  const [query, setQuery] = useState('');

  if (!open) return null;

  const selectedEl =
    selectedIds.length === 1 ? elements.find((e) => e.id === selectedIds[0]) : undefined;

  const visibleCategories =
    mode === 'beginner'
      ? CATEGORY_LIST.filter((c) => c.beginnerVisible)
      : CATEGORY_LIST;

  const filteredComponents = COMPONENT_CATALOG.filter((c) => {
    if (mode === 'beginner' && activeCategory === 'all' && !query && !c.beginnerFeatured) {
      return false;
    }
    if (activeCategory !== 'all' && c.category !== activeCategory) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        c.nameEn.toLowerCase().includes(q) ||
        c.nameAr.toLowerCase().includes(q) ||
        c.descEn.toLowerCase().includes(q)
      );
    }
    return true;
  });

  function stepDimension(key: 'width' | 'height' | 'depth', delta: number) {
    if (!selectedEl || selectedEl.locked) return;
    const next = clampDimensions({
      ...selectedEl.dimensions,
      [key]: selectedEl.dimensions[key] + delta,
    });
    onUpdateElement(selectedEl.id, { dimensions: next }, true);
  }

  return (
    <aside
      aria-label="Editor Tools"
      className="fixed top-14 bottom-0 start-0 z-30 md:static md:top-auto md:bottom-auto md:h-full md:shrink-0 md:z-10 w-[min(320px,88vw)] md:w-80 bg-white dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800 flex flex-col shadow-lg md:shadow-none"
    >
      {/* Tab Bar */}
      <div className="shrink-0 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-2 py-2 gap-1">
        <div className="flex items-center gap-1 flex-1">
          {([
            ['add', t.editor.addComponent],
            ['properties', t.editor.properties],
            ['floors', t.editor.floors],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`flex-1 min-h-9 px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          className="min-h-9 min-w-9 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3">
        {/* TAB: ADD COMPONENTS */}
        {tab === 'add' && (
          <div className="space-y-3">
            {mode === 'beginner' && (
              <div className="rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 p-2.5 text-xs text-blue-900 dark:text-blue-200">
                <p className="font-semibold">{t.editor.beginnerTipTitle}</p>
                <p className="mt-0.5 text-blue-800 dark:text-blue-300">{t.editor.beginnerTipText}</p>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 start-2.5 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.editor.searchPlaceholder}
                aria-label={t.editor.searchPlaceholder}
                className="w-full min-h-9 ps-8 pe-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            {/* Category filter */}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`px-2 py-1 rounded text-xs font-medium ${
                  activeCategory === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {language === 'ar' ? 'الكل' : 'Featured'}
              </button>
              {visibleCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-2 py-1 rounded text-xs font-medium ${
                    activeCategory === cat.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {language === 'ar' ? cat.nameAr : cat.nameEn}
                </button>
              ))}
            </div>

            {/* Component Cards */}
            <div className={`grid gap-2 ${mode === 'beginner' ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {filteredComponents.map((spec) => {
                const isPlacing = pendingPlacementType === spec.type;
                return (
                  <div
                    key={spec.type}
                    draggable
                    onDragEnd={() => onQuickDrop(spec.type)}
                    className={`rounded-md border p-2.5 flex ${
                      mode === 'beginner' ? 'flex-col items-center text-center' : 'flex-row items-center gap-2.5'
                    } transition-colors ${
                      isPlacing
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-blue-400'
                    }`}
                  >
                    <ComponentPreviewSvg
                      category={spec.category}
                      className={mode === 'beginner' ? 'w-12 h-12 shrink-0' : 'w-9 h-9 shrink-0'}
                    />
                    <div className={`min-w-0 flex-1 ${mode === 'beginner' ? 'mt-1.5' : ''}`}>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {language === 'ar' ? spec.nameAr : spec.nameEn}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        {spec.defaultDimensions.width}×{spec.defaultDimensions.depth}m
                      </p>
                      <div className={`mt-2 flex gap-1 ${mode === 'beginner' ? 'justify-center' : ''}`}>
                        <button
                          type="button"
                          onClick={() => onQuickDrop(spec.type)}
                          className="min-h-8 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium whitespace-nowrap"
                        >
                          {language === 'ar' ? '+ إضافة' : '+ Drop'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartPlace(spec.type)}
                          className="min-h-8 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          {language === 'ar' ? 'تحديد موقع' : 'Aim'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB: PROPERTIES INSPECTOR */}
        {tab === 'properties' && (
          <div className="space-y-4">
            {!selectedEl ? (
              <div className="text-center py-8 px-3">
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {selectedIds.length > 1
                    ? `${selectedIds.length} ${t.editor.selectedCount}`
                    : t.editor.nothingSelected}
                </p>
                {selectedIds.length > 1 && (
                  <div className="mt-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={onDuplicateSelected}
                      className="min-h-9 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium"
                    >
                      {t.editor.duplicate}
                    </button>
                    <button
                      type="button"
                      onClick={onDeleteSelected}
                      className="min-h-9 px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-medium"
                    >
                      {t.editor.delete}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                  <input
                    type="text"
                    value={selectedEl.name}
                    aria-label="Object name"
                    onChange={(e) => onUpdateElement(selectedEl.id, { name: e.target.value }, false)}
                    className="w-full min-h-9 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {language === 'ar'
                      ? getComponentSpec(selectedEl.type).nameAr
                      : getComponentSpec(selectedEl.type).nameEn}{' '}
                    · {formatLength(selectedEl.dimensions.width, units, 2)} ×{' '}
                    {formatLength(selectedEl.dimensions.depth, units, 2)}
                  </p>
                </div>

                {/* Quick Action Buttons */}
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    disabled={selectedEl.locked}
                    onClick={() =>
                      onUpdateElement(
                        selectedEl.id,
                        { rotation: { x: 0, y: selectedEl.rotation.y + Math.PI / 2, z: 0 } },
                        true,
                      )
                    }
                    aria-label={t.editor.rotate90}
                    className="min-h-10 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium disabled:opacity-40"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>90°</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDuplicateSelected}
                    aria-label={t.editor.duplicate}
                    className="min-h-10 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.editor.duplicate}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateElement(selectedEl.id, { locked: !selectedEl.locked }, false)
                    }
                    aria-label={selectedEl.locked ? t.editor.unlock : t.editor.lock}
                    className={`min-h-10 rounded-md border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                      selectedEl.locked
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {selectedEl.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span>{selectedEl.locked ? t.editor.unlock : t.editor.lock}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    aria-label={t.editor.delete}
                    className="min-h-10 rounded-md border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.editor.delete}</span>
                  </button>
                </div>

                {/* Visual Dimensions with +/- buttons & numeric input */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    {t.editor.dimensions} ({units})
                  </h4>
                  {([
                    ['width', t.editor.width],
                    ['height', t.editor.height],
                    ['depth', t.editor.depth],
                  ] as const).map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between gap-2">
                      <label className="text-xs text-slate-600 dark:text-slate-300 flex-1">
                        {label}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={selectedEl.locked}
                          aria-label={`Decrease ${label}`}
                          onClick={() => stepDimension(key, -0.25)}
                          className="min-h-8 min-w-8 flex items-center justify-center rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          step="0.1"
                          min="0.08"
                          disabled={selectedEl.locked}
                          value={selectedEl.dimensions[key]}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val) && val > 0) {
                              onUpdateElement(
                                selectedEl.id,
                                {
                                  dimensions: clampDimensions({
                                    ...selectedEl.dimensions,
                                    [key]: val,
                                  }),
                                },
                                true,
                              );
                            }
                          }}
                          className="w-16 min-h-8 px-1.5 text-center rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums text-xs"
                        />
                        <button
                          type="button"
                          disabled={selectedEl.locked}
                          aria-label={`Increase ${label}`}
                          onClick={() => stepDimension(key, 0.25)}
                          className="min-h-8 min-w-8 flex items-center justify-center rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Dimension Presets */}
                  {getComponentSpec(selectedEl.type).presets && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {getComponentSpec(selectedEl.type).presets!.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={selectedEl.locked}
                          onClick={() =>
                            onUpdateElement(
                              selectedEl.id,
                              { dimensions: { ...preset.dimensions } },
                              true,
                            )
                          }
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono hover:bg-blue-50 dark:hover:bg-slate-800"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Pro Mode Position / Rotation X, Y, Z */}
                {mode === 'pro' && (
                  <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                      {t.editor.position} (m)
                    </h4>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['x', 'y', 'z'] as const).map((axis) => (
                        <label key={axis} className="block">
                          <span className="text-[10px] font-mono text-slate-500 uppercase">{axis}</span>
                          <input
                            type="number"
                            step="0.25"
                            disabled={selectedEl.locked}
                            value={selectedEl.position[axis]}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              if (Number.isFinite(val)) {
                                onUpdateElement(
                                  selectedEl.id,
                                  { position: { ...selectedEl.position, [axis]: val } },
                                  true,
                                );
                              }
                            }}
                            className="w-full min-h-8 px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums text-xs"
                          />
                        </label>
                      ))}
                    </div>

                    <label className="flex items-center justify-between text-xs pt-1">
                      <span className="text-slate-600 dark:text-slate-300">{t.editor.rotation} (Y°)</span>
                      <input
                        type="number"
                        step="15"
                        disabled={selectedEl.locked}
                        value={Math.round((selectedEl.rotation.y * 180) / Math.PI)}
                        onChange={(e) => {
                          const deg = parseFloat(e.target.value);
                          if (Number.isFinite(deg)) {
                            onUpdateElement(
                              selectedEl.id,
                              { rotation: { x: 0, y: (deg * Math.PI) / 180, z: 0 } },
                              true,
                            );
                          }
                        }}
                        className="w-20 min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums text-xs"
                      />
                    </label>

                    <label className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{t.editor.floorLevel}</span>
                      <select
                        value={selectedEl.floorId}
                        onChange={(e) =>
                          onUpdateElement(selectedEl.id, { floorId: e.target.value }, true)
                        }
                        className="min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                      >
                        {floors.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateElement(selectedEl.id, { hidden: !selectedEl.hidden }, false)
                      }
                      className="w-full min-h-9 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center justify-center gap-1.5"
                    >
                      {selectedEl.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{selectedEl.hidden ? t.editor.show : t.editor.hide}</span>
                    </button>
                  </div>
                )}

                {/* Material Swatches */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                    {t.editor.material}
                  </h4>
                  <div className="grid grid-cols-5 gap-1.5">
                    {MATERIAL_CATALOG.slice(0, 15).map((mat) => {
                      const active = selectedEl.materialId === mat.id;
                      return (
                        <button
                          key={mat.id}
                          type="button"
                          title={language === 'ar' ? mat.nameAr : mat.nameEn}
                          aria-label={language === 'ar' ? mat.nameAr : mat.nameEn}
                          onClick={() =>
                            onUpdateElement(
                              selectedEl.id,
                              { materialId: mat.id as MaterialId, colorOverride: undefined },
                              true,
                            )
                          }
                          className={`h-8 rounded border-2 transition-transform ${
                            active ? 'border-blue-600 scale-105' : 'border-slate-300 dark:border-slate-700'
                          }`}
                          style={{ backgroundColor: mat.colorHex }}
                        />
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB: FLOORS & SCENE OBJECTS */}
        {tab === 'floors' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onAddFloor}
                className="flex-1 min-h-9 px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                + {t.editor.addFloor}
              </button>
              <button
                type="button"
                onClick={onDuplicateFloor}
                className="flex-1 min-h-9 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                {t.editor.duplicateFloor}
              </button>
            </div>

            <div className="space-y-1.5">
              {[...floors].reverse().map((fl) => {
                const active = fl.id === activeFloorId;
                const count = elements.filter((e) => e.floorId === fl.id).length;
                return (
                  <div
                    key={fl.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-md border ${
                      active
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectFloor(fl.id)}
                      className="flex-1 text-start min-w-0"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate">{fl.name}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        +{fl.elevation.toFixed(1)}m · {count} obj
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFloorVisibility(fl.id)}
                      aria-label={fl.visible ? 'Hide floor' : 'Show floor'}
                      className="min-h-8 min-w-8 flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    >
                      {fl.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                {t.editor.allObjects} ({elements.length})
              </h4>
              <div className="space-y-1 max-h-60 overflow-y-auto studio-scroll">
                {elements.slice(0, 60).map((el) => {
                  const sel = selectedIds.includes(el.id);
                  return (
                    <button
                      key={el.id}
                      type="button"
                      onClick={() => {
                        onSelectElement([el.id]);
                        onTabChange('properties');
                      }}
                      className={`w-full px-2 py-1.5 rounded text-start text-xs flex items-center justify-between gap-2 ${
                        sel
                          ? 'bg-blue-600 text-white'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{el.name}</span>
                      <span className={`text-[10px] font-mono shrink-0 ${sel ? 'text-blue-100' : 'text-slate-400'}`}>
                        {el.locked ? 'L' : el.hidden ? 'H' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
