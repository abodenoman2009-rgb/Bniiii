import test from 'node:test';
import assert from 'node:assert/strict';
import {
  snapValue,
  computeSmartPlacement,
  duplicateFloorElements,
  createHistory,
  pushHistory,
  undoHistory,
  redoHistory,
  formatLength,
} from './geometryMath';
import type { BuildingElement, FloorLevel } from '../types/studio';

const baseFloor: FloorLevel = {
  id: 'fl_0',
  index: 0,
  name: 'Ground Floor',
  elevation: 0,
  height: 3.2,
  visible: true,
};

test('snapValue rounds to grid increment when enabled', () => {
  assert.equal(snapValue(1.23, 0.5, true), 1.0);
  assert.equal(snapValue(1.28, 0.5, true), 1.5);
  assert.equal(snapValue(1.2345, 0.5, false), 1.235);
});

test('formatLength converts units cleanly', () => {
  assert.equal(formatLength(3.5, 'm', 2), '3.50 m');
  assert.equal(formatLength(3.5, 'cm'), '350 cm');
  assert.equal(formatLength(1, 'ft', 2), '3.28 ft');
});

test('computeSmartPlacement seats columns on floor and aligns to nearby column axis', () => {
  const existingCol: BuildingElement = {
    id: 'c1',
    type: 'concrete_column',
    category: 'columns',
    name: 'Col',
    floorId: 'fl_0',
    position: { x: 4, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 0.35, height: 3.2, depth: 0.35 },
    materialId: 'concrete',
  };

  const placed = computeSmartPlacement(
    { x: 4.2, y: 1.5, z: 3.9 },
    'concrete_column',
    'columns',
    baseFloor,
    [existingCol],
    0.5,
    true,
    true,
  );

  assert.equal(placed.x, 4);
  assert.equal(placed.y, 0);
  assert.equal(placed.z, 4);
});

test('duplicateFloorElements elevates non-foundation/roof elements to next story', () => {
  const els: BuildingElement[] = [
    {
      id: 'f1',
      type: 'raft_foundation',
      category: 'foundations',
      name: 'Raft',
      floorId: 'fl_0',
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      dimensions: { width: 10, height: 0.4, depth: 8 },
      materialId: 'concrete_dark',
    },
    {
      id: 'w1',
      type: 'external_wall',
      category: 'walls',
      name: 'Wall',
      floorId: 'fl_0',
      position: { x: 0, y: 0.4, z: 4 },
      rotation: { x: 0, y: 0, z: 0 },
      dimensions: { width: 10, height: 3.0, depth: 0.25 },
      materialId: 'stucco_white',
    },
  ];

  const { newFloor, clonedElements } = duplicateFloorElements(baseFloor, [baseFloor], els);
  assert.equal(newFloor.index, 1);
  assert.equal(newFloor.elevation, 3.2);
  assert.equal(clonedElements.length, 1);
  assert.equal(clonedElements[0].floorId, newFloor.id);
  assert.equal(clonedElements[0].position.y, 3.6);
});

test('undo/redo history stack works across multiple edits', () => {
  let h = createHistory(0);
  h = pushHistory(h, 1);
  h = pushHistory(h, 2);
  assert.equal(h.present, 2);
  h = undoHistory(h);
  assert.equal(h.present, 1);
  h = undoHistory(h);
  assert.equal(h.present, 0);
  h = redoHistory(h);
  assert.equal(h.present, 1);
  h = pushHistory(h, 99);
  assert.equal(h.present, 99);
  assert.equal(h.future.length, 0);
});
