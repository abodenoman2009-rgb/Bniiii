import type { BuildingElement, ElementCategory, MaterialPrices, QuantityReport } from '../types/studio';

const EMPTY_COUNTS: Record<ElementCategory, number> = {
  foundations: 0,
  columns: 0,
  walls: 0,
  beams: 0,
  slabs: 0,
  roofs: 0,
  stairs: 0,
  openings: 0,
  steel: 0,
  mep: 0,
  exterior: 0,
  landscape: 0,
};

const BLOCKS_PER_M2 = 12.5; // Standard 40x20cm CMU block including mortar
const BRICKS_PER_M2 = 58;   // Standard clay brick course estimate per m2

/**
 * Computes model-based preliminary quantity estimates directly from 3D building geometry.
 * NOTE: Rebar weight is ONLY computed when the user supplies a steelRatioKgPerM3 > 0.
 */
export function calculateQuantities(
  elements: BuildingElement[],
  prices: MaterialPrices,
): QuantityReport {
  const counts: Record<ElementCategory, number> = { ...EMPTY_COUNTS };

  let foundationConcreteM3 = 0;
  let columnConcreteM3 = 0;
  let beamConcreteM3 = 0;
  let slabConcreteM3 = 0;
  let wallVolumeM3 = 0;
  let grossWallAreaM2 = 0;
  let openingDeductionM2 = 0;
  let floorAreaM2 = 0;
  let roofAreaM2 = 0;
  let blockWallAreaM2 = 0;
  let brickWallAreaM2 = 0;
  let doorCount = 0;
  let windowCount = 0;
  let columnCount = 0;
  let beamCount = 0;
  let stairCount = 0;

  for (const el of elements) {
    counts[el.category] = (counts[el.category] || 0) + 1;
    const { width: w, height: h, depth: d } = el.dimensions;
    const boxVol = w * h * d;

    switch (el.type) {
      // Foundations
      case 'isolated_footing':
        // Stepped footing uses ~85% of bounding box volume
        foundationConcreteM3 += boxVol * 0.85;
        break;
      case 'strip_foundation':
        foundationConcreteM3 += boxVol;
        break;
      case 'raft_foundation':
        foundationConcreteM3 += boxVol;
        break;

      // Columns
      case 'concrete_column':
        columnCount += 1;
        columnConcreteM3 += boxVol;
        break;
      case 'circular_column': {
        columnCount += 1;
        const r = Math.min(w, d) / 2;
        columnConcreteM3 += Math.PI * r * r * h;
        break;
      }
      case 'steel_column':
        columnCount += 1;
        break;

      // Beams
      case 'concrete_beam':
        beamCount += 1;
        beamConcreteM3 += boxVol;
        break;
      case 'steel_girder':
      case 'portal_frame':
        beamCount += 1;
        break;

      // Slabs
      case 'concrete_slab':
      case 'flat_slab':
        slabConcreteM3 += boxVol;
        floorAreaM2 += w * d;
        break;
      case 'ribbed_slab':
        // Ribbed/hollow-block slab averages ~72% solid concrete volume
        slabConcreteM3 += boxVol * 0.72;
        floorAreaM2 += w * d;
        break;

      // Roofs
      case 'flat_roof':
        roofAreaM2 += w * d;
        slabConcreteM3 += w * d * 0.18; // roof slab portion
        break;
      case 'gable_roof': {
        const slopeLen = Math.hypot(d / 2, h);
        roofAreaM2 += 2 * w * slopeLen;
        break;
      }
      case 'hip_roof': {
        const slopeFactor = Math.hypot(Math.min(w, d) / 2, h) / Math.max(0.1, Math.min(w, d) / 2);
        roofAreaM2 += w * d * slopeFactor;
        break;
      }
      case 'ceiling_panel':
        floorAreaM2 += w * d * 0; // suspended ceiling not structural slab
        break;

      // Walls
      case 'external_wall':
      case 'internal_wall':
      case 'block_wall': {
        const faceArea = w * h;
        grossWallAreaM2 += faceArea;
        wallVolumeM3 += boxVol;
        blockWallAreaM2 += faceArea;
        break;
      }
      case 'brick_wall': {
        const faceArea = w * h;
        grossWallAreaM2 += faceArea;
        wallVolumeM3 += boxVol;
        brickWallAreaM2 += faceArea;
        break;
      }
      case 'concrete_wall': {
        const faceArea = w * h;
        grossWallAreaM2 += faceArea;
        wallVolumeM3 += boxVol;
        columnConcreteM3 += boxVol; // structural concrete wall counts toward concrete
        break;
      }

      // Openings (deduct from gross wall & paint area)
      case 'single_door':
      case 'double_door':
      case 'sliding_door':
        doorCount += 1;
        openingDeductionM2 += w * h;
        break;
      case 'window_standard':
      case 'window_panoramic':
      case 'opening_arch':
        windowCount += 1;
        openingDeductionM2 += w * h;
        break;

      // Stairs
      case 'straight_stair':
      case 'curved_stair':
      case 'spiral_stair':
        stairCount += 1;
        if (el.materialId === 'concrete' || el.materialId === 'concrete_dark') {
          slabConcreteM3 += w * Math.hypot(h, d) * 0.18;
        }
        break;

      default:
        break;
    }
  }

  const netWallAreaM2 = Math.max(0, grossWallAreaM2 - openingDeductionM2);
  const ratio = grossWallAreaM2 > 0 ? netWallAreaM2 / grossWallAreaM2 : 1;

  const estimatedBlocks = Math.ceil(blockWallAreaM2 * ratio * BLOCKS_PER_M2);
  const estimatedBricks = Math.ceil(brickWallAreaM2 * ratio * BRICKS_PER_M2);

  // Two-sided plaster/paint estimate on net wall area
  const finishingPaintAreaM2 = netWallAreaM2 * 2;
  const concreteVolumeM3 =
    foundationConcreteM3 + columnConcreteM3 + beamConcreteM3 + slabConcreteM3;

  const hasUserRebarRatio =
    typeof prices.steelRatioKgPerM3 === 'number' && prices.steelRatioKgPerM3 > 0;
  const rebarKg = hasUserRebarRatio ? concreteVolumeM3 * prices.steelRatioKgPerM3 : null;

  const concreteCost = concreteVolumeM3 * Math.max(0, prices.concretePerM3);
  const masonryCost =
    estimatedBlocks * Math.max(0, prices.blockPerUnit) +
    estimatedBricks * Math.max(0, prices.brickPerUnit);
  const rebarCost = rebarKg !== null ? rebarKg * Math.max(0, prices.rebarPerKg) : null;
  const paintCost = finishingPaintAreaM2 * Math.max(0, prices.paintPerM2);
  const flooringCost = floorAreaM2 * Math.max(0, prices.flooringPerM2);
  const roofingCost = roofAreaM2 * Math.max(0, prices.roofingPerM2);
  const total =
    concreteCost + masonryCost + (rebarCost ?? 0) + paintCost + flooringCost + roofingCost;

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    concreteVolumeM3: round2(concreteVolumeM3),
    foundationConcreteM3: round2(foundationConcreteM3),
    columnConcreteM3: round2(columnConcreteM3),
    beamConcreteM3: round2(beamConcreteM3),
    slabConcreteM3: round2(slabConcreteM3),
    wallVolumeM3: round2(wallVolumeM3),
    grossWallAreaM2: round2(grossWallAreaM2),
    openingDeductionM2: round2(openingDeductionM2),
    netWallAreaM2: round2(netWallAreaM2),
    estimatedBlocks,
    estimatedBricks,
    floorAreaM2: round2(floorAreaM2),
    roofAreaM2: round2(roofAreaM2),
    finishingPaintAreaM2: round2(finishingPaintAreaM2),
    doorCount,
    windowCount,
    columnCount,
    beamCount,
    stairCount,
    rebarKg: rebarKg !== null ? round2(rebarKg) : null,
    costs: {
      concrete: round2(concreteCost),
      masonry: round2(masonryCost),
      rebar: rebarCost !== null ? round2(rebarCost) : null,
      paint: round2(paintCost),
      flooring: round2(flooringCost),
      roofing: round2(roofingCost),
      total: round2(total),
    },
    elementCountsByCategory: counts,
  };
}
