import type { BuildingElement, Dimensions, FloorLevel, UnitSystem, Vec3 } from '../types/studio';

export function makeId(prefix = 'el'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

export function snapValue(value: number, step: number, enabled = true): number {
  if (!enabled || step <= 0) return Math.round(value * 1000) / 1000;
  return Math.round(value / step) * step;
}

export function snapPosition(pos: Vec3, step: number, enabled = true, lockY = false): Vec3 {
  return {
    x: snapValue(pos.x, step, enabled),
    y: lockY ? Math.round(pos.y * 1000) / 1000 : snapValue(pos.y, step, enabled),
    z: snapValue(pos.z, step, enabled),
  };
}

export function formatLength(meters: number, units: UnitSystem, decimals = 2): string {
  if (units === 'cm') return `${(meters * 100).toFixed(0)} cm`;
  if (units === 'ft') return `${(meters * 3.28084).toFixed(decimals)} ft`;
  return `${meters.toFixed(decimals)} m`;
}

export function formatArea(sqMeters: number, units: UnitSystem): string {
  if (units === 'ft') return `${(sqMeters * 10.7639).toFixed(1)} ft²`;
  return `${sqMeters.toFixed(1)} m²`;
}

export function formatVolume(cuMeters: number, units: UnitSystem): string {
  if (units === 'ft') return `${(cuMeters * 35.3147).toFixed(2)} ft³`;
  return `${cuMeters.toFixed(2)} m³`;
}

/**
 * Clamp element dimensions within sensible architectural bounds.
 */
export function clampDimensions(dim: Dimensions): Dimensions {
  return {
    width: Math.max(0.08, Math.min(80, Math.round(dim.width * 100) / 100)),
    height: Math.max(0.06, Math.min(40, Math.round(dim.height * 100) / 100)),
    depth: Math.max(0.08, Math.min(80, Math.round(dim.depth * 100) / 100)),
  };
}

/**
 * Compute world-aligned footprint extents accounting for Y rotation.
 */
export function getFootprintExtents(el: BuildingElement): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const cos = Math.abs(Math.cos(el.rotation.y));
  const sin = Math.abs(Math.sin(el.rotation.y));
  const halfX = (el.dimensions.width * cos + el.dimensions.depth * sin) / 2;
  const halfZ = (el.dimensions.width * sin + el.dimensions.depth * cos) / 2;
  return {
    minX: el.position.x - halfX,
    maxX: el.position.x + halfX,
    minZ: el.position.z - halfZ,
    maxZ: el.position.z + halfZ,
  };
}

/**
 * Smart automatic placement & snapping: aligns walls to nearby column/wall endpoints,
 * beams to nearby column tops, and seats elements cleanly on the active floor elevation.
 */
export function computeSmartPlacement(
  candidatePos: Vec3,
  elementType: BuildingElement['type'],
  elementCategory: BuildingElement['category'],
  floor: FloorLevel,
  existing: BuildingElement[],
  snapSize: number,
  snapEnabled: boolean,
  autoAlign: boolean,
): Vec3 {
  let x = snapValue(candidatePos.x, snapSize, snapEnabled);
  let z = snapValue(candidatePos.z, snapSize, snapEnabled);
  let y = floor.elevation;

  // Roofs & beams sit at the top of the current floor
  if (
    elementCategory === 'beams' ||
    elementCategory === 'roofs' ||
    elementType === 'ceiling_panel' ||
    elementType === 'steel_truss'
  ) {
    y = floor.elevation + floor.height;
    if (elementCategory === 'beams') {
      y = Math.max(floor.elevation, floor.elevation + floor.height - 0.45);
    }
  } else if (elementCategory === 'foundations') {
    y = 0;
  } else if (elementType === 'window_standard' || elementType === 'window_panoramic') {
    y = floor.elevation + 0.9;
  } else if (elementType === 'electrical_panel') {
    y = floor.elevation + 1.1;
  } else if (elementCategory === 'landscape' || elementType === 'road_segment' || elementType === 'sidewalk') {
    y = 0;
  }

  if (autoAlign && existing.length > 0) {
    const threshold = Math.max(0.6, snapSize * 1.25);

    if (elementCategory === 'walls') {
      // Snap toward nearest column center or wall endpoint on same floor
      const refs = existing.filter(
        (e) =>
          e.floorId === floor.id &&
          (e.category === 'columns' || e.category === 'walls'),
      );
      let bestDist = threshold;
      let snapX = x;
      let snapZ = z;
      for (const r of refs) {
        const dx = Math.abs(x - r.position.x);
        const dz = Math.abs(z - r.position.z);
        if (dx < bestDist && dx < dz) {
          bestDist = dx;
          snapX = r.position.x;
        }
        if (dz < bestDist && dz <= dx) {
          bestDist = dz;
          snapZ = r.position.z;
        }
      }
      x = snapX;
      z = snapZ;
    } else if (elementCategory === 'columns') {
      // Align column directly to nearby foundation or existing column grid axis
      const refs = existing.filter(
        (e) => e.category === 'foundations' || e.category === 'columns',
      );
      let bestDx = threshold;
      let bestDz = threshold;
      for (const r of refs) {
        const dx = Math.abs(x - r.position.x);
        const dz = Math.abs(z - r.position.z);
        if (dx < bestDx) {
          bestDx = dx;
          x = r.position.x;
        }
        if (dz < bestDz) {
          bestDz = dz;
          z = r.position.z;
        }
      }
    } else if (elementCategory === 'beams') {
      // Snap beam midpoint between two nearest columns if close
      const cols = existing.filter((e) => e.floorId === floor.id && e.category === 'columns');
      if (cols.length >= 2) {
        const sorted = [...cols].sort(
          (a, b) =>
            Math.hypot(a.position.x - x, a.position.z - z) -
            Math.hypot(b.position.x - x, b.position.z - z),
        );
        const a = sorted[0];
        const b = sorted[1];
        const midX = (a.position.x + b.position.x) / 2;
        const midZ = (a.position.z + b.position.z) / 2;
        if (Math.hypot(midX - x, midZ - z) < threshold * 2.5) {
          x = Math.round(midX * 100) / 100;
          z = Math.round(midZ * 100) / 100;
        }
      }
    } else if (elementCategory === 'openings') {
      // Snap door/window flush onto the closest wall on same floor
      const walls = existing.filter((e) => e.floorId === floor.id && e.category === 'walls');
      let best = threshold * 2.5;
      for (const w of walls) {
        const d = Math.hypot(x - w.position.x, z - w.position.z);
        if (d < best) {
          best = d;
          const cos = Math.cos(-w.rotation.y);
          const sin = Math.sin(-w.rotation.y);
          const relX = (x - w.position.x) * cos - (z - w.position.z) * sin;
          const clampedX = Math.max(-w.dimensions.width / 2 + 0.6, Math.min(w.dimensions.width / 2 - 0.6, relX));
          const backCos = Math.cos(w.rotation.y);
          const backSin = Math.sin(w.rotation.y);
          x = w.position.x + clampedX * backCos;
          z = w.position.z + clampedX * backSin;
        }
      }
    }
  }

  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    z: Math.round(z * 1000) / 1000,
  };
}

/**
 * Duplicate a floor and all its structural/architectural elements to the story immediately above.
 */
export function duplicateFloorElements(
  sourceFloor: FloorLevel,
  existingFloors: FloorLevel[],
  existingElements: BuildingElement[],
): { newFloor: FloorLevel; clonedElements: BuildingElement[] } {
  const maxIndex = existingFloors.reduce((acc, f) => Math.max(acc, f.index), 0);
  const topElevation = existingFloors.reduce(
    (acc, f) => Math.max(acc, f.elevation + f.height),
    0,
  );
  const newFloor: FloorLevel = {
    id: makeId('fl'),
    index: maxIndex + 1,
    name: `Floor ${maxIndex + 1}`,
    elevation: Math.round(topElevation * 100) / 100,
    height: sourceFloor.height,
    visible: true,
  };

  const skipCategories = new Set(['foundations', 'landscape', 'roofs']);
  const sourceEls = existingElements.filter(
    (e) => e.floorId === sourceFloor.id && !skipCategories.has(e.category),
  );

  const deltaY = newFloor.elevation - sourceFloor.elevation;
  const clonedElements: BuildingElement[] = sourceEls.map((e) => ({
    ...e,
    id: makeId('el'),
    floorId: newFloor.id,
    position: {
      x: e.position.x,
      y: Math.round((e.position.y + deltaY) * 1000) / 1000,
      z: e.position.z,
    },
    rotation: { ...e.rotation },
    dimensions: { ...e.dimensions },
    metadata: e.metadata ? { ...e.metadata } : undefined,
  }));

  return { newFloor, clonedElements };
}

/**
 * Generic bounded undo/redo history stack.
 */
export interface HistoryStack<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistory<T>(initial: T): HistoryStack<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(stack: HistoryStack<T>, next: T, maxDepth = 100): HistoryStack<T> {
  const past = [...stack.past, stack.present];
  if (past.length > maxDepth) {
    past.shift();
  }
  return { past, present: next, future: [] };
}

export function undoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}
