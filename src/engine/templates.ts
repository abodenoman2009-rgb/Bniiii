import type { BuildingElement, ElementCategory, ElementType, FloorLevel, LandConfig, MaterialId, TemplateSpec } from '../types/studio';
import { getComponentSpec } from '../data/catalog';

let seq = 0;
function el(
  type: ElementType,
  floorId: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  options?: {
    ry?: number;
    mat?: MaterialId;
    name?: string;
    color?: string;
  },
): BuildingElement {
  seq += 1;
  const spec = getComponentSpec(type);
  return {
    id: `tpl_${type}_${seq}`,
    type,
    category: spec.category as ElementCategory,
    name: options?.name || spec.nameEn,
    floorId,
    position: { x, y, z },
    rotation: { x: 0, y: options?.ry ?? 0, z: 0 },
    dimensions: { width: w, height: h, depth: d },
    materialId: options?.mat || spec.defaultMaterial,
    colorOverride: options?.color,
  };
}

function makeFloors(count: number, height = 3.2): FloorLevel[] {
  const names = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];
  return Array.from({ length: count }, (_, i) => ({
    id: `fl_${i}`,
    index: i,
    name: names[i] || `Floor ${i + 1}`,
    elevation: Math.round(i * height * 100) / 100,
    height,
    visible: true,
  }));
}

function buildPerimeterWallsAndCols(
  floorId: string,
  y: number,
  w: number,
  d: number,
  h: number,
  wallType: ElementType,
  wallMat: MaterialId,
  colMat: MaterialId,
  colType: ElementType = 'concrete_column',
  wallT = 0.25,
): BuildingElement[] {
  const items: BuildingElement[] = [];
  const hw = w / 2;
  const hd = d / 2;

  // Front & back walls
  items.push(el(wallType, floorId, 0, y, hd, w, h, wallT, { mat: wallMat, name: 'South Wall' }));
  items.push(el(wallType, floorId, 0, y, -hd, w, h, wallT, { mat: wallMat, name: 'North Wall' }));
  // Left & right walls (rotated 90 deg)
  items.push(el(wallType, floorId, -hw, y, 0, d, h, wallT, { ry: Math.PI / 2, mat: wallMat, name: 'West Wall' }));
  items.push(el(wallType, floorId, hw, y, 0, d, h, wallT, { ry: Math.PI / 2, mat: wallMat, name: 'East Wall' }));

  // Corner & mid columns
  const xs = w > 9 ? [-hw, 0, hw] : [-hw, hw];
  const zs = [-hd, hd];
  for (const cx of xs) {
    for (const cz of zs) {
      items.push(el(colType, floorId, cx, y, cz, 0.34, h, 0.34, { mat: colMat }));
    }
  }
  return items;
}

export const BUILDING_TEMPLATES: TemplateSpec[] = [
  // 1. MODERN VILLA
  {
    id: 'modern_villa',
    category: 'residential',
    nameEn: 'Modern Villa',
    nameAr: 'فيلا عصرية',
    descEn: 'Contemporary two-story villa with panoramic glass, cantilevered terrace, louvered facade, garden deck, and palm landscaping.',
    descAr: 'فيلا حديثة من طابقين مع واجهات زجاجية بانورامية وتراس وكاسرات شمسية وحديقة ونخيل.',
    floors: 2,
    footprintWidth: 12,
    footprintDepth: 9,
    difficulty: 'intermediate',
    accentColor: '#2563EB',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 22, depth: 18, showBoundary: true };
      const floors = makeFloors(2, 3.2);
      const els: BuildingElement[] = [];

      // Site lawn, walkway & road
      els.push(el('lawn_patch', 'fl_0', 0, 0, 0, 21.6, 0.08, 17.6, { mat: 'grass', name: 'Villa Garden' }));
      els.push(el('patio_deck', 'fl_0', 0, 0.02, 5.8, 7.0, 0.18, 3.2, { mat: 'wood_oak', name: 'Front Deck' }));
      els.push(el('sidewalk', 'fl_0', 0, 0.02, 7.6, 1.8, 0.12, 2.6, { mat: 'limestone', name: 'Entry Path' }));
      els.push(el('road_segment', 'fl_0', 0, 0, 10.6, 24, 0.14, 3.8, { mat: 'asphalt', name: 'Access Road' }));

      // Foundation
      els.push(el('raft_foundation', 'fl_0', 0, 0, -0.5, 12.6, 0.4, 9.6, { mat: 'concrete_dark' }));

      // Ground floor
      const y0 = 0.4;
      els.push(el('concrete_slab', 'fl_0', 0, y0, -0.5, 12.2, 0.18, 9.2, { mat: 'marble_cream', name: 'Ground Finish' }));
      els.push(...buildPerimeterWallsAndCols('fl_0', y0, 11.8, 8.8, 3.2, 'external_wall', 'stucco_white', 'concrete_dark'));
      els.push(el('internal_wall', 'fl_0', -1.8, y0, -0.5, 8.4, 3.0, 0.16, { ry: Math.PI / 2, mat: 'stucco_sand' }));
      els.push(el('internal_wall', 'fl_0', 2.2, y0, -1.6, 7.2, 3.0, 0.16, { mat: 'stucco_sand' }));

      // Ground openings
      els.push(el('double_door', 'fl_0', -0.1, y0, 4.44, 1.9, 2.4, 0.3, { mat: 'wood_walnut', name: 'Main Entrance' }));
      els.push(el('sliding_door', 'fl_0', 3.4, y0, 4.44, 3.4, 2.35, 0.28, { mat: 'glass_tinted', name: 'Patio Slider' }));
      els.push(el('window_panoramic', 'fl_0', -3.8, y0 + 0.65, 4.44, 3.0, 2.1, 0.28, { mat: 'glass_tinted' }));
      els.push(el('window_standard', 'fl_0', 5.94, y0 + 0.9, 0.5, 2.2, 1.4, 0.28, { ry: Math.PI / 2 }));
      els.push(el('window_standard', 'fl_0', -5.94, y0 + 0.9, -0.5, 2.4, 1.4, 0.28, { ry: Math.PI / 2 }));
      els.push(el('window_standard', 'fl_0', 0, y0 + 0.9, -4.44, 2.8, 1.4, 0.28));

      // Interior stair
      els.push(el('straight_stair', 'fl_0', 3.5, y0 + 0.18, -2.5, 1.15, 3.2, 4.0, { ry: Math.PI / 2, mat: 'marble_cream' }));

      // Mid slab (cantilevered terrace on south-front)
      els.push(el('concrete_slab', 'fl_0', 0, y0 + 3.2, 0.3, 12.8, 0.26, 10.6, { mat: 'concrete', name: 'First Floor Slab' }));

      // Upper floor
      const y1 = y0 + 3.46;
      els.push(...buildPerimeterWallsAndCols('fl_1', y1, 9.6, 8.2, 3.0, 'external_wall', 'stucco_sand', 'stucco_white'));
      // Wood louver accent facade
      els.push(el('facade_panel', 'fl_1', -3.2, y1, 4.25, 3.0, 3.0, 0.26, { mat: 'wood_oak', name: 'Sunscreen Louvers' }));
      els.push(el('window_panoramic', 'fl_1', 1.4, y1 + 0.35, 4.14, 4.4, 2.25, 0.28, { mat: 'glass_tinted', name: 'Upper Glass Wall' }));
      els.push(el('window_standard', 'fl_1', 4.84, y1 + 0.85, -0.2, 2.4, 1.35, 0.28, { ry: Math.PI / 2 }));
      els.push(el('window_standard', 'fl_1', -4.84, y1 + 0.85, -0.2, 2.0, 1.35, 0.28, { ry: Math.PI / 2 }));
      // Balcony glass railings
      els.push(el('balcony_railing', 'fl_1', 0, y1, 5.45, 12.4, 1.05, 0.14, { mat: 'glass_clear' }));
      els.push(el('balcony_railing', 'fl_1', 6.25, y1, 2.2, 6.2, 1.05, 0.14, { ry: Math.PI / 2, mat: 'glass_clear' }));
      // Flat roof with parapet
      els.push(el('flat_roof', 'fl_1', 0, y1 + 3.0, 0.0, 10.6, 0.8, 9.2, { mat: 'stucco_white' }));
      // Roof MEP units
      els.push(el('water_tank', 'fl_1', -3.2, y1 + 3.25, -2.5, 1.6, 2.0, 1.6, { mat: 'stucco_white' }));
      els.push(el('hvac_unit', 'fl_1', 3.1, y1 + 3.25, -2.8, 1.2, 0.85, 0.55, { mat: 'aluminum' }));

      // Landscaping & perimeter fence
      els.push(el('tree_palm', 'fl_0', -8.0, 0.05, 5.2, 3.0, 6.2, 3.0));
      els.push(el('tree_palm', 'fl_0', 8.2, 0.05, 5.0, 2.8, 5.6, 2.8));
      els.push(el('tree_broadleaf', 'fl_0', -8.6, 0.05, -5.2, 3.6, 5.4, 3.6));
      els.push(el('hedge_row', 'fl_0', -5.6, 0.05, 6.4, 4.0, 0.85, 0.7));
      els.push(el('hedge_row', 'fl_0', 5.6, 0.05, 6.4, 4.0, 0.85, 0.7));
      els.push(el('fence_section', 'fl_0', -6.8, 0, 8.7, 7.6, 1.8, 0.25, { mat: 'stucco_sand' }));
      els.push(el('fence_section', 'fl_0', 6.8, 0, 8.7, 7.6, 1.8, 0.25, { mat: 'stucco_sand' }));

      return { land, floors, elements: els };
    },
  },

  // 2. SMALL HOUSE
  {
    id: 'small_house',
    category: 'residential',
    nameEn: 'Small House',
    nameAr: 'منزل صغير',
    descEn: 'Starter single-story brick and stucco cottage with pitched terracotta gable roof, front porch, and windows.',
    descAr: 'منزل صغير من طابق واحد بسقف جملوني من القرميد وشرفة أمامية ونوافذ.',
    floors: 1,
    footprintWidth: 9,
    footprintDepth: 7,
    difficulty: 'easy',
    accentColor: '#B45338',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 16, depth: 14, showBoundary: true };
      const floors = makeFloors(1, 3.0);
      const els: BuildingElement[] = [];

      els.push(el('lawn_patch', 'fl_0', 0, 0, 0, 15.6, 0.08, 13.6, { mat: 'grass' }));
      els.push(el('raft_foundation', 'fl_0', 0, 0, 0, 9.4, 0.35, 7.4, { mat: 'concrete_dark' }));
      const y0 = 0.35;
      els.push(el('concrete_slab', 'fl_0', 0, y0, 0, 9.0, 0.16, 7.0, { mat: 'limestone' }));
      els.push(...buildPerimeterWallsAndCols('fl_0', y0, 8.8, 6.8, 3.0, 'brick_wall', 'brick_red', 'concrete'));
      els.push(el('internal_wall', 'fl_0', -0.4, y0, 0, 6.6, 2.85, 0.15, { ry: Math.PI / 2, mat: 'stucco_white' }));

      els.push(el('single_door', 'fl_0', 0, y0, 3.44, 1.05, 2.2, 0.28, { mat: 'wood_walnut' }));
      els.push(el('window_standard', 'fl_0', -2.4, y0 + 0.9, 3.44, 1.5, 1.3, 0.28));
      els.push(el('window_standard', 'fl_0', 2.4, y0 + 0.9, 3.44, 1.5, 1.3, 0.28));
      els.push(el('window_standard', 'fl_0', -2.0, y0 + 0.9, -3.44, 1.6, 1.3, 0.28));
      els.push(el('window_standard', 'fl_0', 4.44, y0 + 0.9, 0, 1.6, 1.3, 0.28, { ry: Math.PI / 2 }));
      els.push(el('window_standard', 'fl_0', -4.44, y0 + 0.9, 0, 1.6, 1.3, 0.28, { ry: Math.PI / 2 }));

      els.push(el('gable_roof', 'fl_0', 0, y0 + 3.0, 0, 9.8, 2.1, 7.8, { mat: 'roof_terracotta' }));
      els.push(el('sidewalk', 'fl_0', 0, 0.02, 5.1, 1.6, 0.12, 3.0, { mat: 'limestone' }));
      els.push(el('tree_broadleaf', 'fl_0', -6.0, 0.05, 2.4, 2.8, 4.4, 2.8));
      els.push(el('hedge_row', 'fl_0', 2.9, 0.05, 4.2, 2.8, 0.8, 0.65));

      return { land, floors, elements: els };
    },
  },

  // 3. TWO-STORY FAMILY HOUSE
  {
    id: 'two_story_house',
    category: 'residential',
    nameEn: 'Two-Story House',
    nameAr: 'منزل من طابقين',
    descEn: 'Balanced two-story family residence with hip slate roof, column frame, balcony, and enclosed courtyard.',
    descAr: 'منزل عائلي متكامل من طابقين بسقف هرمي مائل وشرفة وإطار أعمدة خرساني.',
    floors: 2,
    footprintWidth: 10,
    footprintDepth: 8,
    difficulty: 'easy',
    accentColor: '#334155',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 18, depth: 16, showBoundary: true };
      const floors = makeFloors(2, 3.1);
      const els: BuildingElement[] = [];

      els.push(el('lawn_patch', 'fl_0', 0, 0, 0, 17.6, 0.08, 15.6, { mat: 'grass' }));
      els.push(el('raft_foundation', 'fl_0', 0, 0, 0, 10.6, 0.4, 8.6, { mat: 'concrete_dark' }));
      const y0 = 0.4;
      els.push(...buildPerimeterWallsAndCols('fl_0', y0, 10, 8, 3.1, 'external_wall', 'stucco_sand', 'limestone'));
      els.push(el('double_door', 'fl_0', 0, y0, 4.04, 1.8, 2.35, 0.3, { mat: 'wood_walnut' }));
      els.push(el('window_standard', 'fl_0', -3.0, y0 + 0.9, 4.04, 1.7, 1.35, 0.28));
      els.push(el('window_standard', 'fl_0', 3.0, y0 + 0.9, 4.04, 1.7, 1.35, 0.28));
      els.push(el('window_standard', 'fl_0', -3.0, y0 + 0.9, -4.04, 1.7, 1.35, 0.28));
      els.push(el('window_standard', 'fl_0', 3.0, y0 + 0.9, -4.04, 1.7, 1.35, 0.28));
      els.push(el('straight_stair', 'fl_0', 3.2, y0, -1.6, 1.1, 3.1, 3.9, { mat: 'concrete' }));

      els.push(el('concrete_slab', 'fl_0', 0, y0 + 3.1, 0.4, 10.6, 0.24, 9.2, { mat: 'concrete' }));
      const y1 = y0 + 3.34;
      els.push(...buildPerimeterWallsAndCols('fl_1', y1, 10, 8, 3.0, 'external_wall', 'stucco_white', 'limestone'));
      els.push(el('sliding_door', 'fl_1', 0, y1, 4.04, 2.4, 2.25, 0.26, { mat: 'glass_tinted' }));
      els.push(el('balcony_railing', 'fl_1', 0, y1, 4.95, 5.2, 1.0, 0.14, { mat: 'glass_clear' }));
      els.push(el('window_standard', 'fl_1', -3.0, y1 + 0.85, 4.04, 1.7, 1.35, 0.28));
      els.push(el('window_standard', 'fl_1', 3.0, y1 + 0.85, 4.04, 1.7, 1.35, 0.28));
      els.push(el('hip_roof', 'fl_1', 0, y1 + 3.0, 0, 11.2, 2.2, 9.2, { mat: 'roof_slate' }));

      els.push(el('tree_broadleaf', 'fl_0', -6.8, 0.05, 3.0, 3.2, 5.0, 3.2));
      els.push(el('tree_broadleaf', 'fl_0', 6.8, 0.05, -2.5, 3.0, 4.8, 3.0));
      els.push(el('sidewalk', 'fl_0', 0, 0.02, 5.9, 2.0, 0.12, 3.6, { mat: 'limestone' }));

      return { land, floors, elements: els };
    },
  },

  // 4. APARTMENT BUILDING
  {
    id: 'apartment_building',
    category: 'residential',
    nameEn: 'Apartment Building',
    nameAr: 'عمارة سكنية',
    descEn: 'Four-story residential apartment block with repeating balconies, stair core, rooftop parapet, and water tanks.',
    descAr: 'عمارة سكنية من 4 طوابق مع شرفات متكررة وقلب درج وخزانات مياه علوية.',
    floors: 4,
    footprintWidth: 14,
    footprintDepth: 10,
    difficulty: 'advanced',
    accentColor: '#0284C7',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 22, depth: 18, showBoundary: true };
      const floors = makeFloors(4, 3.1);
      const els: BuildingElement[] = [];

      els.push(el('raft_foundation', 'fl_0', 0, 0, 0, 14.8, 0.55, 10.8, { mat: 'concrete_dark' }));
      for (let f = 0; f < 4; f++) {
        const y = 0.55 + f * 3.32;
        const fid = `fl_${f}`;
        els.push(
          ...buildPerimeterWallsAndCols(
            fid,
            y,
            14,
            10,
            3.1,
            'external_wall',
            f === 0 ? 'limestone' : 'stucco_white',
            'concrete_dark',
          ),
        );
        if (f === 0) {
          els.push(el('double_door', 'fl_0', 0, y, 5.04, 2.2, 2.5, 0.3, { mat: 'wood_walnut' }));
        } else {
          els.push(el('balcony_railing', fid, -4.0, y, 5.8, 4.2, 1.05, 0.14, { mat: 'glass_clear' }));
          els.push(el('balcony_railing', fid, 4.0, y, 5.8, 4.2, 1.05, 0.14, { mat: 'glass_clear' }));
          els.push(el('sliding_door', fid, -4.0, y, 5.04, 2.4, 2.25, 0.26, { mat: 'glass_tinted' }));
          els.push(el('sliding_door', fid, 4.0, y, 5.04, 2.4, 2.25, 0.26, { mat: 'glass_tinted' }));
          els.push(el('window_panoramic', fid, 0, y + 0.5, 5.04, 2.2, 2.1, 0.26, { mat: 'glass_clear' }));
        }
        els.push(el('window_standard', fid, -4.2, y + 0.85, -5.04, 2.0, 1.35, 0.28));
        els.push(el('window_standard', fid, 0, y + 0.85, -5.04, 2.0, 1.35, 0.28));
        els.push(el('window_standard', fid, 4.2, y + 0.85, -5.04, 2.0, 1.35, 0.28));
        els.push(el('straight_stair', fid, 0, y, -1.8, 1.3, 3.1, 4.0, { mat: 'concrete' }));
        els.push(el('concrete_slab', fid, 0, y + 3.1, f >= 0 ? 0.45 : 0, 14.5, 0.22, 11.4, { mat: 'concrete' }));
      }
      const roofY = 0.55 + 4 * 3.32;
      els.push(el('flat_roof', 'fl_3', 0, roofY, 0, 14.6, 0.95, 10.6, { mat: 'stucco_sand' }));
      els.push(el('water_tank', 'fl_3', -4.2, roofY + 0.24, -2.2, 1.8, 2.2, 1.8, { mat: 'stucco_white' }));
      els.push(el('water_tank', 'fl_3', -1.8, roofY + 0.24, -2.2, 1.8, 2.2, 1.8, { mat: 'stucco_white' }));
      els.push(el('road_segment', 'fl_0', 0, 0, 7.6, 22, 0.14, 4.0, { mat: 'asphalt' }));

      return { land, floors, elements: els };
    },
  },

  // 5. COMMERCIAL BUILDING
  {
    id: 'commercial_building',
    category: 'commercial',
    nameEn: 'Commercial Office',
    nameAr: 'مبنى تجاري ومكاتب',
    descEn: 'Three-story glass-curtain commercial building with steel columns, shaded fins, entrance plaza, and rooftop HVAC.',
    descAr: 'مبنى تجاري وإداري من 3 طوابق بواجهات زجاجية عاكسة وأعمدة فولاذية وتكييف علوي.',
    floors: 3,
    footprintWidth: 16,
    footprintDepth: 11,
    difficulty: 'advanced',
    accentColor: '#0F766E',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 24, depth: 20, showBoundary: true };
      const floors = makeFloors(3, 3.6);
      const els: BuildingElement[] = [];

      els.push(el('sidewalk', 'fl_0', 0, 0, 1.0, 22, 0.14, 16, { mat: 'limestone' }));
      els.push(el('raft_foundation', 'fl_0', 0, 0, 0, 16.6, 0.5, 11.6, { mat: 'concrete_dark' }));

      for (let f = 0; f < 3; f++) {
        const y = 0.5 + f * 3.85;
        const fid = `fl_${f}`;
        els.push(...buildPerimeterWallsAndCols(fid, y, 16, 11, 3.6, 'concrete_wall', 'granite', 'steel_dark', 'steel_column', 0.24));
        // Wide curtain glass front & sides
        els.push(el('window_panoramic', fid, -4.6, y + 0.35, 5.56, 5.2, 2.9, 0.28, { mat: 'glass_tinted' }));
        els.push(el('window_panoramic', fid, 4.6, y + 0.35, 5.56, 5.2, 2.9, 0.28, { mat: 'glass_tinted' }));
        if (f === 0) {
          els.push(el('sliding_door', fid, 0, y, 5.56, 3.2, 2.7, 0.3, { mat: 'glass_tinted' }));
        } else {
          els.push(el('facade_panel', fid, 0, y + 0.2, 5.65, 3.0, 3.2, 0.32, { mat: 'wood_oak' }));
        }
        els.push(el('window_panoramic', fid, 8.06, y + 0.35, 0, 7.6, 2.9, 0.28, { ry: Math.PI / 2, mat: 'glass_tinted' }));
        els.push(el('window_panoramic', fid, -8.06, y + 0.35, 0, 7.6, 2.9, 0.28, { ry: Math.PI / 2, mat: 'glass_tinted' }));
        els.push(el('concrete_slab', fid, 0, y + 3.6, 0.25, 16.6, 0.25, 12.1, { mat: 'concrete' }));
      }

      const roofY = 0.5 + 3 * 3.85;
      els.push(el('flat_roof', 'fl_2', 0, roofY, 0, 16.8, 0.9, 11.8, { mat: 'concrete_dark' }));
      els.push(el('hvac_unit', 'fl_2', -3.5, roofY + 0.24, -1.5, 2.0, 1.3, 1.1, { mat: 'aluminum' }));
      els.push(el('hvac_unit', 'fl_2', 0.0, roofY + 0.24, -1.5, 2.0, 1.3, 1.1, { mat: 'aluminum' }));
      els.push(el('road_segment', 'fl_0', 0, 0, 8.6, 24, 0.14, 4.2, { mat: 'asphalt' }));
      els.push(el('light_fixture', 'fl_0', -6.2, 0.12, 6.4, 0.24, 1.2, 0.24));
      els.push(el('light_fixture', 'fl_0', 6.2, 0.12, 6.4, 0.24, 1.2, 0.24));

      return { land, floors, elements: els };
    },
  },

  // 6. WAREHOUSE
  {
    id: 'warehouse',
    category: 'industrial',
    nameEn: 'Steel Warehouse',
    nameAr: 'مستودع فولاذي',
    descEn: 'Clear-span portal frame logistics warehouse with steel trusses, ribbed gable roof, block apron walls, and loading bays.',
    descAr: 'مستودع لوجستي بهيكل فولاذي وإطارات بوابية وأبواب تحميل وجدران بلوك.',
    floors: 1,
    footprintWidth: 18,
    footprintDepth: 12,
    difficulty: 'intermediate',
    accentColor: '#475569',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 26, depth: 20, showBoundary: true };
      const floors = makeFloors(1, 6.0);
      const els: BuildingElement[] = [];

      els.push(el('raft_foundation', 'fl_0', 0, 0, 0, 18.6, 0.35, 12.6, { mat: 'concrete_dark' }));
      const y0 = 0.35;
      // 4 repeating portal frames
      for (const pz of [-5.8, -1.9, 1.9, 5.8]) {
        els.push(el('portal_frame', 'fl_0', 0, y0, pz, 17.8, 7.2, 0.45, { mat: 'steel_dark' }));
      }
      // Low CMU block perimeter walls
      els.push(el('block_wall', 'fl_0', -8.9, y0, 0, 12.0, 5.1, 0.25, { ry: Math.PI / 2, mat: 'block_cmu' }));
      els.push(el('block_wall', 'fl_0', 8.9, y0, 0, 12.0, 5.1, 0.25, { ry: Math.PI / 2, mat: 'block_cmu' }));
      els.push(el('block_wall', 'fl_0', 0, y0, -6.0, 17.8, 5.1, 0.25, { mat: 'block_cmu' }));
      els.push(el('block_wall', 'fl_0', -6.0, y0, 6.0, 5.8, 5.1, 0.25, { mat: 'block_cmu' }));
      els.push(el('block_wall', 'fl_0', 6.0, y0, 6.0, 5.8, 5.1, 0.25, { mat: 'block_cmu' }));
      // Loading doors
      els.push(el('sliding_door', 'fl_0', -2.0, y0, 6.0, 3.4, 3.8, 0.28, { mat: 'steel_brushed', name: 'Loading Bay 1' }));
      els.push(el('sliding_door', 'fl_0', 2.0, y0, 6.0, 3.4, 3.8, 0.28, { mat: 'steel_brushed', name: 'Loading Bay 2' }));
      // Gable roof shell
      els.push(el('gable_roof', 'fl_0', 0, y0 + 5.1, 0, 18.6, 2.3, 12.8, { mat: 'roof_slate' }));
      // Asphalt yard
      els.push(el('road_segment', 'fl_0', 0, 0, 8.8, 24, 0.14, 4.8, { mat: 'asphalt' }));

      return { land, floors, elements: els };
    },
  },

  // 7. INDUSTRIAL BUILDING
  {
    id: 'industrial_building',
    category: 'industrial',
    nameEn: 'Industrial Plant',
    nameAr: 'مبنى صناعي ومصنع',
    descEn: 'Heavy-duty industrial hall combining steel trusses, cross bracing, inspection chamber, drainage run, and HVAC.',
    descAr: 'منشأة صناعية بهيكل جملونات فولاذية وتكتيف X وغرفة تفتيش ومواسير صرف.',
    floors: 1,
    footprintWidth: 16,
    footprintDepth: 12,
    difficulty: 'advanced',
    accentColor: '#D97706',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 24, depth: 20, showBoundary: true };
      const floors = makeFloors(1, 5.6);
      const els: BuildingElement[] = [];

      els.push(el('raft_foundation', 'fl_0', 0, 0, 0, 16.6, 0.45, 12.6, { mat: 'concrete_dark' }));
      const y0 = 0.45;
      for (const x of [-7.6, -2.5, 2.5, 7.6]) {
        for (const z of [-5.6, 5.6]) {
          els.push(el('steel_column', 'fl_0', x, y0, z, 0.4, 5.6, 0.4, { mat: 'steel_dark' }));
        }
      }
      for (const x of [-7.6, -2.5, 2.5, 7.6]) {
        els.push(el('steel_truss', 'fl_0', x, y0 + 5.6, 0, 11.4, 1.4, 0.3, { ry: Math.PI / 2, mat: 'steel_brushed' }));
      }
      els.push(el('steel_brace', 'fl_0', -5.05, y0, 5.6, 4.9, 5.6, 0.16, { mat: 'steel_dark' }));
      els.push(el('steel_brace', 'fl_0', 5.05, y0, -5.6, 4.9, 5.6, 0.16, { mat: 'steel_dark' }));
      els.push(el('block_wall', 'fl_0', 0, y0, -5.8, 15.6, 5.4, 0.28, { mat: 'concrete' }));
      els.push(el('block_wall', 'fl_0', -7.8, y0, 0, 11.6, 5.4, 0.28, { ry: Math.PI / 2, mat: 'concrete' }));
      els.push(el('steel_girder', 'fl_0', 0, y0 + 5.2, 5.6, 15.6, 0.45, 0.3, { mat: 'steel_brushed' }));
      els.push(el('water_tank', 'fl_0', 9.6, 0, -4.0, 2.0, 2.8, 2.0, { mat: 'stucco_white' }));
      els.push(el('hvac_unit', 'fl_0', 9.6, 0, 1.0, 1.8, 1.2, 1.0, { mat: 'aluminum' }));
      els.push(el('drain_pipe', 'fl_0', 0, 0, 7.4, 14.0, 0.3, 0.3, { mat: 'pvc_pipe' }));
      els.push(el('septic_chamber', 'fl_0', -8.0, 0, 7.4, 1.2, 0.9, 1.2, { mat: 'concrete_dark' }));

      return { land, floors, elements: els };
    },
  },

  // 8. STRUCTURAL BUILDING FRAME
  {
    id: 'structural_frame',
    category: 'structural',
    nameEn: 'RC Structural Frame',
    nameAr: 'هيكل خرساني إنشائي',
    descEn: 'Exposed two-story reinforced concrete skeleton with isolated footings, columns, beams, ribbed slab, rebar cage, and stair.',
    descAr: 'هيكل خرساني مسلح من طابقين مع قواعد منفصلة وأعمدة وكمرات وبلاطة هوردي وقفص تسليح.',
    floors: 2,
    footprintWidth: 12,
    footprintDepth: 8,
    difficulty: 'intermediate',
    accentColor: '#1D4ED8',
    build: () => {
      seq = 0;
      const land: LandConfig = { width: 18, depth: 14, showBoundary: true };
      const floors = makeFloors(2, 3.2);
      const els: BuildingElement[] = [];

      const xs = [-5.5, 0, 5.5];
      const zs = [-3.5, 3.5];

      // Footings + ground columns
      for (const x of xs) {
        for (const z of zs) {
          els.push(el('isolated_footing', 'fl_0', x, 0, z, 1.9, 0.55, 1.9, { mat: 'concrete_dark' }));
          els.push(el('concrete_column', 'fl_0', x, 0.55, z, 0.38, 3.2, 0.38, { mat: 'concrete' }));
          els.push(el('concrete_column', 'fl_1', x, 3.75, z, 0.38, 3.2, 0.38, { mat: 'concrete' }));
        }
      }

      // Beams along X & Z for both levels
      for (const [fid, y] of [['fl_0', 3.3], ['fl_1', 6.5]] as const) {
        for (const z of zs) {
          els.push(el('concrete_beam', fid, -2.75, y, z, 5.5, 0.45, 0.3, { mat: 'concrete' }));
          els.push(el('concrete_beam', fid, 2.75, y, z, 5.5, 0.45, 0.3, { mat: 'concrete' }));
        }
        for (const x of xs) {
          els.push(el('concrete_beam', fid, x, y, 0, 7.0, 0.45, 0.3, { ry: Math.PI / 2, mat: 'concrete' }));
        }
      }

      // Exposed ribbed slab on half bay + rebar mesh & column cage for educational inspection
      els.push(el('ribbed_slab', 'fl_0', -2.75, 3.75, 0, 5.6, 0.3, 7.2, { mat: 'concrete' }));
      els.push(el('rebar_mesh', 'fl_0', 2.75, 3.78, 0, 5.2, 0.12, 6.8, { mat: 'rebar_rust' }));
      els.push(el('rebar_cage', 'fl_1', 5.5, 3.75, 3.5, 0.32, 3.2, 0.32, { mat: 'rebar_rust', name: 'Exposed Rebar Cage' }));
      els.push(el('straight_stair', 'fl_0', -0.2, 0.55, -0.5, 1.2, 3.2, 4.2, { mat: 'concrete' }));

      return { land, floors, elements: els };
    },
  },
];

export function getTemplateById(id: string): TemplateSpec | undefined {
  return BUILDING_TEMPLATES.find((t) => t.id === id);
}
