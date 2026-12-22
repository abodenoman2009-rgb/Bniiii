export type Language = 'en' | 'ar';
export type OperatingMode = 'beginner' | 'pro';
export type UnitSystem = 'm' | 'cm' | 'ft';
export type ThemeMode = 'light' | 'dark';

export type AppSection =
  | 'home'
  | 'new_project'
  | 'editor'
  | 'blueprint'
  | 'components'
  | 'templates'
  | 'materials'
  | 'quantities'
  | 'gallery'
  | 'settings';

export type ViewMode =
  | '3d'
  | 'plan2d'
  | 'elevation_front'
  | 'elevation_side'
  | 'section';

export type CameraPreset =
  | 'perspective'
  | 'top'
  | 'front'
  | 'rear'
  | 'left'
  | 'right'
  | 'walkthrough';

export type TransformTool = 'select' | 'move' | 'rotate' | 'scale';

export type ElementCategory =
  | 'foundations'
  | 'columns'
  | 'walls'
  | 'beams'
  | 'slabs'
  | 'roofs'
  | 'stairs'
  | 'openings'
  | 'steel'
  | 'mep'
  | 'exterior'
  | 'landscape';

export type ElementType =
  // Foundations
  | 'isolated_footing'
  | 'strip_foundation'
  | 'raft_foundation'
  // Columns
  | 'concrete_column'
  | 'steel_column'
  | 'circular_column'
  // Walls
  | 'external_wall'
  | 'internal_wall'
  | 'brick_wall'
  | 'block_wall'
  | 'concrete_wall'
  // Beams & Frames
  | 'concrete_beam'
  | 'steel_girder'
  | 'portal_frame'
  // Slabs
  | 'concrete_slab'
  | 'flat_slab'
  | 'ribbed_slab'
  // Roofs & Ceilings
  | 'flat_roof'
  | 'gable_roof'
  | 'hip_roof'
  | 'ceiling_panel'
  // Staircases
  | 'straight_stair'
  | 'curved_stair'
  | 'spiral_stair'
  // Doors, Windows & Openings
  | 'single_door'
  | 'double_door'
  | 'sliding_door'
  | 'window_standard'
  | 'window_panoramic'
  | 'opening_arch'
  // Reinforcement & Structural Steel
  | 'rebar_cage'
  | 'rebar_mesh'
  | 'steel_truss'
  | 'steel_brace'
  // MEP (Plumbing, Drainage, Electrical)
  | 'water_tank'
  | 'drain_pipe'
  | 'septic_chamber'
  | 'electrical_panel'
  | 'light_fixture'
  | 'hvac_unit'
  // Exterior, Facades, Fences, Roads
  | 'facade_panel'
  | 'balcony_railing'
  | 'fence_section'
  | 'road_segment'
  | 'sidewalk'
  // Landscaping
  | 'tree_broadleaf'
  | 'tree_palm'
  | 'hedge_row'
  | 'lawn_patch'
  | 'patio_deck';

export type MaterialId =
  | 'concrete'
  | 'concrete_dark'
  | 'brick_red'
  | 'block_cmu'
  | 'stucco_white'
  | 'stucco_sand'
  | 'limestone'
  | 'granite'
  | 'marble_cream'
  | 'wood_oak'
  | 'wood_walnut'
  | 'steel_brushed'
  | 'steel_dark'
  | 'aluminum'
  | 'glass_clear'
  | 'glass_tinted'
  | 'roof_terracotta'
  | 'roof_slate'
  | 'asphalt'
  | 'grass'
  | 'pvc_pipe'
  | 'rebar_rust';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Dimensions {
  width: number;  // X size in meters
  height: number; // Y size in meters
  depth: number;  // Z size in meters
}

export interface BuildingElement {
  id: string;
  type: ElementType;
  category: ElementCategory;
  name: string;
  floorId: string;
  position: Vec3;       // Bottom-center pivot in world meters
  rotation: Vec3;       // Euler radians (primarily Y)
  dimensions: Dimensions;
  materialId: MaterialId;
  colorOverride?: string;
  locked?: boolean;
  hidden?: boolean;
  metadata?: Record<string, string | number | boolean>;
}

export interface FloorLevel {
  id: string;
  index: number;
  name: string;
  elevation: number; // Base Y in meters
  height: number;    // Story height in meters
  visible: boolean;
}

export interface LandConfig {
  width: number;  // meters (X)
  depth: number;  // meters (Z)
  showBoundary: boolean;
}

export interface MaterialPrices {
  concretePerM3: number;
  brickPerUnit: number;
  blockPerUnit: number;
  rebarPerKg: number;
  paintPerM2: number;
  flooringPerM2: number;
  roofingPerM2: number;
  steelRatioKgPerM3: number; // User-provided ratio for estimation; 0 means omit rebar estimate
  currency: string;
}

export interface ProjectSnapshotVersion {
  id: string;
  savedAt: string;
  label: string;
  elementCount: number;
  elements: BuildingElement[];
  floors: FloorLevel[];
  land: LandConfig;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  templateId?: string;
  createdAt: string;
  updatedAt: string;
  thumbnailDataUrl?: string;
  land: LandConfig;
  floors: FloorLevel[];
  elements: BuildingElement[];
  prices: MaterialPrices;
  versions?: ProjectSnapshotVersion[];
  blueprints?: BlueprintAsset[];
  blueprintPlans?: BlueprintFloorPlan[];
}

export type BlueprintScaleUnit = 'mm' | 'cm' | 'm' | 'ft';
export type BlueprintWallKind = 'external_wall' | 'internal_wall' | 'structural_wall';
export type BlueprintOpeningKind = 'single_door' | 'double_door' | 'sliding_door' | 'window_standard' | 'window_panoramic';
export type BlueprintDoorSwing = 'in_left' | 'in_right' | 'out_left' | 'out_right';

export interface BlueprintAsset {
  id: string;
  name: string;
  sourceType: 'image' | 'pdf';
  dataUrl: string;
  originalDataUrl?: string;
  width: number;
  height: number;
  floorIndex: number;
  addedAt: string;
  metersPerPixel?: number;
  scaleUnit?: BlueprintScaleUnit;
}

export interface BlueprintWallSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thicknessPx: number;
  orientation: 'h' | 'v' | 'diag';
  kind: BlueprintWallKind;
  confidence?: number; // 0..1
  source?: 'auto' | 'double_line' | 'diagonal' | 'manual';
  /** Optional explicit thickness override in meters */
  thicknessMetersOverride?: number;
}

export interface BlueprintOpening {
  id: string;
  x: number;
  y: number;
  widthPx: number;
  orientation: 'h' | 'v' | 'diag';
  angleRad?: number;
  kind: BlueprintOpeningKind;
  swing?: BlueprintDoorSwing;
  sillHeightM?: number;
  openingHeightM?: number;
  wallId?: string;
  confidence?: number;
  source?: 'auto' | 'manual';
}

export interface BlueprintColumn {
  id: string;
  x: number;
  y: number;
  widthPx: number;
  heightPx: number;
  shape: 'rect' | 'round';
  confidence?: number;
  source?: 'auto' | 'manual';
}

export interface BlueprintStair {
  id: string;
  x: number;
  y: number;
  widthPx: number;
  heightPx: number;
  orientation: 'h' | 'v';
  stepsEstimate: number;
  confidence?: number;
  source?: 'auto' | 'manual';
}

export type BlueprintRoomKind =
  | 'room'
  | 'living'
  | 'majlis'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'corridor'
  | 'entrance'
  | 'stair_hall'
  | 'storage';

export type BlueprintSymbolKind =
  | 'wc'
  | 'sink'
  | 'shower'
  | 'bathtub'
  | 'stove'
  | 'fridge'
  | 'counter'
  | 'bed'
  | 'sofa'
  | 'dining_table'
  | 'void_opening'
  | 'elevator'
  | 'shaft'
  | 'door_swing'
  | 'other';

export interface BlueprintSymbol {
  id: string;
  kind: BlueprintSymbolKind;
  label: string;
  x: number;
  y: number;
  widthPx: number;
  heightPx: number;
  roomId?: string;
  confidence?: number;
  source?: 'ai' | 'auto' | 'manual';
}

export interface BlueprintRoomRelationship {
  roomId: string;
  roomLabel: string;
  adjacentRoomIds: string[];
  wallIds: string[];
  openingIds: string[];
}

export interface BlueprintUncertainItem {
  id: string;
  category: 'scale' | 'wall' | 'door' | 'window' | 'room' | 'symbol' | 'dimension' | 'boundary';
  title: string;
  description: string;
  suggestedAction?: string;
  x?: number;
  y?: number;
  targetId?: string;
  confidence: number;
  confirmed?: boolean;
  dismissed?: boolean;
}

export interface BlueprintComparisonItem {
  id: string;
  kind: 'boundary' | 'wall' | 'room_dim' | 'opening' | 'ink_coverage' | 'missing_or_extra';
  status: 'match' | 'corrected' | 'warning' | 'missing';
  label: string;
  detail: string;
  discrepancyPct?: number;
  x?: number;
  y?: number;
}

export interface BlueprintComparisonSummary {
  overallMatchPct: number;
  inkCoveragePct: number;
  boundaryMatchPct: number;
  wallAlignmentPct: number;
  openingMatchPct: number;
  roomDimMatchPct: number;
  autoCorrections: string[];
  items: BlueprintComparisonItem[];
}

export interface BlueprintDigitalMapWall {
  id: string;
  kind: BlueprintWallKind;
  orientation: 'h' | 'v' | 'diag';
  x1M: number;
  y1M: number;
  x2M: number;
  y2M: number;
  lengthM: number;
  thicknessM: number;
  confidence: number;
}

export interface BlueprintDigitalMapRoom {
  id: string;
  label: string;
  kind: BlueprintRoomKind;
  xM: number;
  yM: number;
  widthM: number;
  depthM: number;
  areaM2: number;
  perimeterM: number;
  printedWidthM?: number;
  printedDepthM?: number;
  printedAreaM2?: number;
  adjacentRoomIds: string[];
  wallIds: string[];
  openingIds: string[];
}

export interface BlueprintDigitalMapOpening {
  id: string;
  kind: BlueprintOpeningKind;
  xM: number;
  yM: number;
  widthM: number;
  orientation: 'h' | 'v' | 'diag';
  swing?: BlueprintDoorSwing;
  wallId?: string;
}

export interface BlueprintDigitalMap {
  version: '1.0';
  generatedAt: string;
  scanMethod: 'gemini_vision' | 'local_pixel';
  unit: BlueprintScaleUnit;
  metersPerPixel: number;
  building: {
    widthM: number;
    depthM: number;
    totalAreaM2: number;
    externalWallThicknessM: number;
    internalWallThicknessM: number;
    boundaryPolygonM: Array<{ xM: number; yM: number }>;
  };
  walls: BlueprintDigitalMapWall[];
  rooms: BlueprintDigitalMapRoom[];
  openings: BlueprintDigitalMapOpening[];
  columns: Array<{ id: string; xM: number; yM: number; widthM: number; depthM: number; shape: 'rect' | 'round' }>;
  stairs: Array<{ id: string; xM: number; yM: number; widthM: number; depthM: number; orientation: 'h' | 'v'; stepsEstimate: number }>;
  symbols: Array<{ id: string; kind: BlueprintSymbolKind; label: string; xM: number; yM: number; widthM: number; depthM: number }>;
  printedDimensions: Array<{ text: string; valueMeters: number; unit: BlueprintScaleUnit; xM: number; yM: number }>;
}

export interface BlueprintScanReport {
  totalRooms: number;
  roomBreakdown: Record<string, number>;
  totalWalls: number;
  externalWalls: number;
  internalWalls: number;
  structuralWalls: number;
  totalDoors: number;
  totalWindows: number;
  totalColumns: number;
  totalStairs: number;
  totalSymbols: number;
  totalAreaM2: number;
  outerWidthM: number;
  outerDepthM: number;
  scaleSource: 'printed_dimension' | 'ai_estimate' | 'manual' | 'approximate';
  scaleConfidence: number;
  scanMethod: 'gemini_vision' | 'local_pixel';
  matchPct: number;
  uncertainItems: BlueprintUncertainItem[];
  autoCorrections: string[];
}

export interface BlueprintRoom {
  id: string;
  label: string;
  kind?: BlueprintRoomKind;
  x: number;
  y: number;
  widthPx: number;
  heightPx: number;
  areaPx: number;
  /** Simplified contour polygon in image pixel coordinates */
  polygon?: Array<{ x: number; y: number }>;
  confidence?: number;
  printedWidthM?: number;
  printedDepthM?: number;
  printedAreaM2?: number;
  adjacentRoomIds?: string[];
}

export interface BlueprintDimensionAnnotation {
  id: string;
  text: string;
  valueMeters: number;
  unit: BlueprintScaleUnit;
  x: number;
  y: number;
  widthPx?: number;
  orientation?: 'h' | 'v';
}

export interface BlueprintQualityMetrics {
  sharpness: number; // 0..100
  contrast: number;  // 0..100
  noiseLevel: number; // 0..100 (higher = noisier)
  resolutionOk: boolean;
  isBlurry: boolean;
  isLowContrast: boolean;
  isInverted: boolean;
  detectedSkewDeg: number;
  hasUnevenLighting: boolean;
}

export type BlueprintIssueSeverity = 'error' | 'warning' | 'info';
export type BlueprintIssueCode =
  | 'uncalibrated_scale'
  | 'unconnected_endpoint'
  | 'overlapping_walls'
  | 'short_wall_fragment'
  | 'opening_outside_wall'
  | 'angle_off_axis'
  | 'missing_exterior_closure'
  | 'thickness_outlier'
  | 'column_outside_footprint'
  | 'blurry_or_low_contrast'
  | 'scale_dimension_mismatch'
  | 'no_walls_detected';

export interface BlueprintValidationIssue {
  id: string;
  code: BlueprintIssueCode;
  severity: BlueprintIssueSeverity;
  x?: number;
  y?: number;
  featureId?: string;
  detail: string;
}

export type BlueprintCalibrationMode =
  | 'auto_dimensions'
  | 'auto_outer'
  | 'auto_rooms'
  | 'manual_two_point'
  | 'approximate';

export interface BlueprintVerifiedDimension {
  label: string;
  expectedM: number;
  measuredM: number;
  diffPct: number;
  orientation: 'h' | 'v' | 'diag';
}

export interface BlueprintScaleCalibration {
  calibrated: boolean;
  metersPerPixel: number;
  unit: BlueprintScaleUnit;
  p1?: { x: number; y: number };
  p2?: { x: number; y: number };
  realDistance?: number;
  overrideAccepted?: boolean;
  mode?: BlueprintCalibrationMode;
  accuracyPct?: number;
  distortionPct?: number;
  distortionWarning?: boolean;
  horizontalMetersPerPixel?: number;
  verticalMetersPerPixel?: number;
  sampleCount?: number;
  verifiedDimensions?: BlueprintVerifiedDimension[];
  consistencyWarnings?: string[];
  updatedAt?: string;
}

export interface BlueprintAnalysisResult {
  walls: BlueprintWallSegment[];
  openings: BlueprintOpening[];
  columns: BlueprintColumn[];
  stairs: BlueprintStair[];
  rooms: BlueprintRoom[];
  dimensions: BlueprintDimensionAnnotation[];
  boundsPx: { x: number; y: number; width: number; height: number };
  thresholdUsed: number;
  imageWidth: number;
  imageHeight: number;
  medianWallThicknessPx?: number;
  filteredNoiseLines?: number;
  quality?: BlueprintQualityMetrics;
  validationIssues?: BlueprintValidationIssue[];
  boundaryPolygon?: Array<{ x: number; y: number }>;
  symbols?: BlueprintSymbol[];
  roomRelationships?: BlueprintRoomRelationship[];
  uncertainItems?: BlueprintUncertainItem[];
  scanMethod?: 'gemini_vision' | 'local_pixel';
  scaleConfidence?: number;
  scaleNote?: string;
  aiEstimatedBuildingWidthM?: number;
  aiEstimatedBuildingDepthM?: number;
  digitalMap?: BlueprintDigitalMap;
  comparison?: BlueprintComparisonSummary;
  scanReport?: BlueprintScanReport;
}

export interface BlueprintFloorPlan {
  id: string;
  blueprintId: string;
  name: string;
  floorIndex: number;
  floorHeightM: number;
  offsetX: number; // meters relative to project origin for multi-floor alignment
  offsetZ: number;
  analysis: BlueprintAnalysisResult;
  calibration: BlueprintScaleCalibration;
  includeSlab: boolean;
  includeFoundations: boolean;
  includeCeiling?: boolean;
  originalDataUrl: string;
  enhancedDataUrl?: string;
  confirmedAt: string;
}

export interface StudioSettings {
  language: Language;
  mode: OperatingMode;
  units: UnitSystem;
  theme: ThemeMode;
  snapEnabled: boolean;
  snapSize: number; // meters
  autoAlignWalls: boolean;
  showGrid: boolean;
  showDimensions: boolean;
  showShadows: boolean;
  defaultMaterial: MaterialId;
  activeSectionPreset?: string;
}

export interface ComponentSpec {
  type: ElementType;
  category: ElementCategory;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  defaultDimensions: Dimensions;
  defaultMaterial: MaterialId;
  beginnerFeatured?: boolean;
  presets?: Array<{ label: string; dimensions: Dimensions }>;
  snapMode?: 'ground' | 'floor' | 'beam' | 'wall' | 'free';
}

export interface MaterialSpec {
  id: MaterialId;
  nameEn: string;
  nameAr: string;
  category: 'structural' | 'masonry' | 'finishing' | 'metal' | 'glass' | 'roof' | 'site';
  colorHex: string;
  roughness: number;
  metalness: number;
  descEn: string;
  descAr: string;
  pattern: 'concrete' | 'brick' | 'block' | 'plaster' | 'stone' | 'wood' | 'metal' | 'glass' | 'tile' | 'asphalt' | 'grass' | 'plain';
}

export interface TemplateSpec {
  id: string;
  category: 'residential' | 'commercial' | 'industrial' | 'structural';
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  floors: number;
  footprintWidth: number;
  footprintDepth: number;
  difficulty: 'easy' | 'intermediate' | 'advanced';
  accentColor: string;
  build: () => {
    land: LandConfig;
    floors: FloorLevel[];
    elements: BuildingElement[];
  };
}

export interface QuantityReport {
  concreteVolumeM3: number;
  foundationConcreteM3: number;
  columnConcreteM3: number;
  beamConcreteM3: number;
  slabConcreteM3: number;
  wallVolumeM3: number;
  grossWallAreaM2: number;
  openingDeductionM2: number;
  netWallAreaM2: number;
  estimatedBlocks: number;
  estimatedBricks: number;
  floorAreaM2: number;
  roofAreaM2: number;
  finishingPaintAreaM2: number;
  doorCount: number;
  windowCount: number;
  columnCount: number;
  beamCount: number;
  stairCount: number;
  rebarKg: number | null; // null unless user provides steelRatioKgPerM3 > 0
  costs: {
    concrete: number;
    masonry: number;
    rebar: number | null;
    paint: number;
    flooring: number;
    roofing: number;
    total: number;
  };
  elementCountsByCategory: Record<ElementCategory, number>;
}
