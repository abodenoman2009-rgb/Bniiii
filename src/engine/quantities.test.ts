import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateQuantities } from './quantities';
import { DEFAULT_PRICES } from '../data/catalog';
import type { BuildingElement } from '../types/studio';

const sampleElements: BuildingElement[] = [
  {
    id: 'f1',
    type: 'raft_foundation',
    category: 'foundations',
    name: 'Raft',
    floorId: 'fl_0',
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 10, height: 0.5, depth: 8 },
    materialId: 'concrete_dark',
  },
  {
    id: 'c1',
    type: 'concrete_column',
    category: 'columns',
    name: 'Col',
    floorId: 'fl_0',
    position: { x: 0, y: 0.5, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 0.4, height: 3.0, depth: 0.4 },
    materialId: 'concrete',
  },
  {
    id: 'w1',
    type: 'brick_wall',
    category: 'walls',
    name: 'Brick Wall',
    floorId: 'fl_0',
    position: { x: 0, y: 0.5, z: 4 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 5, height: 3, depth: 0.2 },
    materialId: 'brick_red',
  },
  {
    id: 'd1',
    type: 'single_door',
    category: 'openings',
    name: 'Door',
    floorId: 'fl_0',
    position: { x: 0, y: 0.5, z: 4 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 1, height: 2, depth: 0.25 },
    materialId: 'wood_walnut',
  },
  {
    id: 's1',
    type: 'concrete_slab',
    category: 'slabs',
    name: 'Slab',
    floorId: 'fl_0',
    position: { x: 0, y: 3.5, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    dimensions: { width: 10, height: 0.2, depth: 8 },
    materialId: 'concrete',
  },
];

test('calculateQuantities computes concrete, net wall area, bricks, and omits rebar when ratio is 0', () => {
  const report = calculateQuantities(sampleElements, { ...DEFAULT_PRICES, steelRatioKgPerM3: 0 });
  assert.equal(report.foundationConcreteM3, 40);
  assert.equal(report.columnConcreteM3, 0.48);
  assert.equal(report.slabConcreteM3, 16);
  assert.equal(report.concreteVolumeM3, 56.48);
  assert.equal(report.grossWallAreaM2, 15);
  assert.equal(report.openingDeductionM2, 2);
  assert.equal(report.netWallAreaM2, 13);
  assert.equal(report.estimatedBricks, Math.ceil(13 * 58));
  assert.equal(report.floorAreaM2, 80);
  assert.equal(report.rebarKg, null);
  assert.equal(report.costs.rebar, null);
  assert.equal(report.doorCount, 1);
});

test('calculateQuantities includes rebar weight and cost when user specifies steelRatioKgPerM3', () => {
  const report = calculateQuantities(sampleElements, {
    ...DEFAULT_PRICES,
    steelRatioKgPerM3: 100,
    rebarPerKg: 2,
  });
  assert.equal(report.rebarKg, 5648);
  assert.equal(report.costs.rebar, 11296);
  assert.ok(report.costs.total > report.costs.rebar);
});
