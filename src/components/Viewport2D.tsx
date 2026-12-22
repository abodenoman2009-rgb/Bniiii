import { useRef, useState } from 'react';
import { getMaterialSpec } from '../data/catalog';
import { formatLength, snapValue } from '../engine/geometryMath';
import type { BuildingElement, ElementType, FloorLevel, LandConfig, StudioSettings, ViewMode } from '../types/studio';

interface Viewport2DProps {
  viewMode: Exclude<ViewMode, '3d'>;
  elements: BuildingElement[];
  floors: FloorLevel[];
  activeFloorId: string;
  land: LandConfig;
  selectedIds: string[];
  settings: StudioSettings;
  onSelect: (ids: string[]) => void;
  onUpdateElement: (id: string, patch: Partial<BuildingElement>, recordHistory?: boolean) => void;
  onQuickAdd: (type: ElementType) => void;
}

export function Viewport2D({
  viewMode,
  elements,
  floors,
  activeFloorId,
  land,
  selectedIds,
  settings,
  onSelect,
  onUpdateElement,
  onQuickAdd,
}: Viewport2DProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragState, setDragState] = useState<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origZ: number;
  } | null>(null);

  const isDark = settings.theme === 'dark';
  const viewW = Math.max(16, land.width + 8);
  const viewH = Math.max(14, land.depth + 8);
  const maxHeight = Math.max(
    8,
    ...floors.map((f) => f.elevation + f.height + 3.5),
  );

  // Determine which elements show in this 2D projection
  const visibleFloorIds = new Set(floors.filter((f) => f.visible).map((f) => f.id));
  const filtered = elements.filter((el) => {
    if (el.hidden) return false;
    if (viewMode === 'plan2d') {
      return el.floorId === activeFloorId || el.category === 'foundations';
    }
    if (viewMode === 'section') {
      // Section cut plane at Z <= 0.5 shows interior slice
      return visibleFloorIds.has(el.floorId) && el.position.z <= 0.8;
    }
    return visibleFloorIds.has(el.floorId);
  });

  function screenToWorldDelta(dxPx: number, dyPx: number): { dx: number; dz: number } {
    const svg = svgRef.current;
    if (!svg) return { dx: 0, dz: 0 };
    const rect = svg.getBoundingClientRect();
    const scaleX = viewW / Math.max(1, rect.width);
    const scaleZ = viewH / Math.max(1, rect.height);
    const scale = Math.max(scaleX, scaleZ);
    return { dx: dxPx * scale, dz: dyPx * scale };
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragState || viewMode !== 'plan2d') return;
    const { dx, dz } = screenToWorldDelta(
      e.clientX - dragState.startClientX,
      e.clientY - dragState.startClientY,
    );
    const nx = snapValue(dragState.origX + dx, settings.snapSize, settings.snapEnabled);
    const nz = snapValue(dragState.origZ + dz, settings.snapSize, settings.snapEnabled);
    onUpdateElement(
      dragState.id,
      { position: { x: nx, y: elements.find((i) => i.id === dragState.id)?.position.y || 0, z: nz } },
      false,
    );
  }

  function handlePointerUp() {
    if (dragState) {
      const el = elements.find((i) => i.id === dragState.id);
      if (el) {
        onUpdateElement(el.id, { position: { ...el.position } }, true);
      }
      setDragState(null);
    }
  }

  const label =
    viewMode === 'plan2d'
      ? `2D Floor Plan · ${floors.find((f) => f.id === activeFloorId)?.name || ''}`
      : viewMode === 'elevation_front'
        ? 'Front Elevation (X–Y)'
        : viewMode === 'elevation_side'
          ? 'Side Elevation (Z–Y)'
          : 'Section Cut (Z ≤ 0.8m)';

  return (
    <div className={`relative w-full h-full flex flex-col ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-[#F1F5F9] text-slate-900'}`}>
      {/* Subtle 2D header strip */}
      <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b text-xs ${isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'}`}>
        <div className="flex items-center gap-2 font-medium">
          <span>{label}</span>
          <span className="text-slate-400">·</span>
          <span className="font-mono tabular-nums text-slate-500">
            {formatLength(land.width, settings.units, 1)} × {formatLength(land.depth, settings.units, 1)}
          </span>
        </div>
        {viewMode === 'plan2d' && (
          <div className="flex items-center gap-1.5">
            <button onClick={() => onQuickAdd('external_wall')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap">
              + Wall
            </button>
            <button onClick={() => onQuickAdd('concrete_column')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap">
              + Column
            </button>
            <button onClick={() => onQuickAdd('single_door')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap">
              + Door
            </button>
            <button onClick={() => onQuickAdd('window_standard')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-slate-800 font-medium whitespace-nowrap">
              + Window
            </button>
          </div>
        )}
      </div>

      {/* SVG CAD Canvas */}
      <div className="flex-1 overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={
            viewMode === 'plan2d'
              ? `${-viewW / 2} ${-viewH / 2} ${viewW} ${viewH}`
              : `${-viewW / 2} ${-maxHeight} ${viewW} ${maxHeight + 2}`
          }
          className="w-full h-full touch-canvas cursor-crosshair"
          preserveAspectRatio="xMidYMid meet"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onClick={(e) => {
            if (e.target === e.currentTarget) onSelect([]);
          }}
        >
          <defs>
            <pattern id="cad-grid" width="1" height="1" patternUnits="userSpaceOnUse">
              <path
                d="M 1 0 L 0 0 0 1"
                fill="none"
                stroke={isDark ? '#1E293B' : '#CBD5E1'}
                strokeWidth="0.03"
              />
            </pattern>
            <pattern id="cad-grid-major" width="5" height="5" patternUnits="userSpaceOnUse">
              <rect width="5" height="5" fill="url(#cad-grid)" />
              <path
                d="M 5 0 L 0 0 0 5"
                fill="none"
                stroke={isDark ? '#334155' : '#94A3B8'}
                strokeWidth="0.06"
              />
            </pattern>
          </defs>

          {/* Grid background */}
          {viewMode === 'plan2d' ? (
            <>
              <rect x={-viewW} y={-viewH} width={viewW * 2} height={viewH * 2} fill="url(#cad-grid-major)" />
              {/* Land boundary */}
              <rect
                x={-land.width / 2}
                y={-land.depth / 2}
                width={land.width}
                height={land.depth}
                fill={isDark ? 'rgba(30,41,59,0.28)' : 'rgba(255,255,255,0.65)'}
                stroke="#2563EB"
                strokeWidth="0.08"
                strokeDasharray="0.45 0.25"
              />
              {/* Dimension labels */}
              <text
                x={0}
                y={-land.depth / 2 - 0.5}
                textAnchor="middle"
                fontSize="0.55"
                fill="#2563EB"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatLength(land.width, settings.units, 1)}
              </text>
              <text
                x={-land.width / 2 - 0.5}
                y={0}
                textAnchor="middle"
                fontSize="0.55"
                fill="#2563EB"
                fontFamily="JetBrains Mono, monospace"
                transform={`rotate(-90 ${-land.width / 2 - 0.5} 0)`}
              >
                {formatLength(land.depth, settings.units, 1)}
              </text>
            </>
          ) : (
            <>
              <rect x={-viewW} y={-maxHeight} width={viewW * 2} height={maxHeight + 4} fill="url(#cad-grid-major)" />
              {/* Ground datum line */}
              <line x1={-viewW} y1={0} x2={viewW} y2={0} stroke={isDark ? '#64748B' : '#0F172A'} strokeWidth="0.1" />
              {/* Story level datum lines */}
              {floors.map((fl) => (
                <g key={fl.id}>
                  <line
                    x1={-viewW / 2 + 1}
                    y1={-fl.elevation}
                    x2={viewW / 2 - 1}
                    y2={-fl.elevation}
                    stroke="#2563EB"
                    strokeWidth="0.04"
                    strokeDasharray="0.35 0.25"
                  />
                  <text
                    x={-viewW / 2 + 1.2}
                    y={-fl.elevation - 0.22}
                    fontSize="0.45"
                    fill="#2563EB"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {fl.name} ({fl.elevation.toFixed(1)}m)
                  </text>
                </g>
              ))}
            </>
          )}

          {/* Render elements */}
          {filtered.map((el) => {
            const isSel = selectedIds.includes(el.id);
            const mat = getMaterialSpec(el.materialId);
            const baseFill = el.colorOverride || mat.colorHex;
            const strokeColor = isSel ? '#2563EB' : isDark ? '#CBD5E1' : '#0F172A';
            const strokeW = isSel ? 0.14 : 0.045;

            if (viewMode === 'plan2d') {
              const rotDeg = (-el.rotation.y * 180) / Math.PI;
              const isOpening = el.category === 'openings';
              const isCol = el.category === 'columns';
              const isSlab = el.category === 'slabs' || el.category === 'foundations' || el.category === 'landscape';
              return (
                <g
                  key={el.id}
                  transform={`translate(${el.position.x} ${el.position.z}) rotate(${rotDeg})`}
                  className={el.locked ? 'cursor-not-allowed' : 'cursor-move'}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelect([el.id]);
                    if (!el.locked) {
                      setDragState({
                        id: el.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origX: el.position.x,
                        origZ: el.position.z,
                      });
                    }
                  }}
                >
                  <rect
                    x={-el.dimensions.width / 2}
                    y={-el.dimensions.depth / 2}
                    width={el.dimensions.width}
                    height={el.dimensions.depth}
                    fill={
                      isOpening
                        ? '#38BDF8'
                        : isCol
                          ? isDark ? '#E2E8F0' : '#0F172A'
                          : isSlab
                            ? isDark ? 'rgba(100,116,139,0.18)' : 'rgba(203,213,225,0.35)'
                            : baseFill
                    }
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    opacity={isSlab ? 0.55 : 0.92}
                  />
                  {isSel && (
                    <text
                      x={0}
                      y={-el.dimensions.depth / 2 - 0.3}
                      textAnchor="middle"
                      fontSize="0.44"
                      fill="#2563EB"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {el.dimensions.width.toFixed(1)}×{el.dimensions.depth.toFixed(1)}m
                    </text>
                  )}
                </g>
              );
            }

            // Elevation / Section projections
            const isSide = viewMode === 'elevation_side';
            const horizPos = isSide ? el.position.z : el.position.x;
            const cos = Math.abs(Math.cos(el.rotation.y));
            const sin = Math.abs(Math.sin(el.rotation.y));
            const horizSpan = isSide
              ? el.dimensions.width * sin + el.dimensions.depth * cos
              : el.dimensions.width * cos + el.dimensions.depth * sin;
            const topY = -(el.position.y + el.dimensions.height);

            return (
              <g
                key={el.id}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect([el.id]);
                }}
              >
                {el.type === 'gable_roof' ? (
                  <polygon
                    points={`${horizPos - horizSpan / 2},${-el.position.y} ${horizPos},${topY} ${horizPos + horizSpan / 2},${-el.position.y}`}
                    fill={baseFill}
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                  />
                ) : (
                  <rect
                    x={horizPos - horizSpan / 2}
                    y={topY}
                    width={Math.max(0.08, horizSpan)}
                    height={Math.max(0.08, el.dimensions.height)}
                    fill={el.category === 'openings' ? 'rgba(56,189,248,0.55)' : baseFill}
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    opacity={el.category === 'landscape' ? 0.5 : 0.92}
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
