import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Crop,
  DoorOpen,
  Download,
  FileText,
  Images,
  Info,
  Layers,
  Link2,
  Loader2,
  MousePointer2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Ruler,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { getTranslations } from '../data/i18n';
import {
  analyzeBlueprintPixels,
  assessImageQuality,
  computeBlueprintDiffMetrics,
  convertBlueprintToElements,
  detectContentCropBox,
  formatDistanceInUnit,
  snapAndJoinWallCorners,
  unitToMetersFactor,
  validateBlueprintFile,
  validateBlueprintGeometry,
} from '../engine/blueprintAnalyzer';
import {
  DEFAULT_BLUEPRINT_EDIT,
  compressBlueprintForStorage,
  detectImageSkew,
  loadDataUrlImage,
  loadImageFileToDataUrl,
  loadPdfFileToPages,
  renderBlueprintDiffDataUrl,
  renderEditedBlueprintCanvas,
  type BlueprintEditOptions,
} from '../engine/blueprintImageUtils';
import {
  downloadBlueprintAsset,
  exportElementsToGLB,
  exportElementsToGLTF,
  exportElementsToOBJ,
  exportElementsToSTL,
} from '../engine/exporters';
import { makeId } from '../engine/geometryMath';
import type {
  BlueprintAnalysisResult,
  BlueprintAsset,
  BlueprintColumn,
  BlueprintDimensionAnnotation,
  BlueprintDoorSwing,
  BlueprintFloorPlan,
  BlueprintOpening,
  BlueprintOpeningKind,
  BlueprintQualityMetrics,
  BlueprintRoomKind,
  BlueprintScaleCalibration,
  BlueprintScaleUnit,
  BlueprintStair,
  BlueprintWallKind,
  BlueprintWallSegment,
  BuildingElement,
  FloorLevel,
  LandConfig,
  Language,
  Project,
  UnitSystem,
} from '../types/studio';
import {
  computeAutoCalibration,
  computeManualTwoPointCalibration,
  evaluateCalibrationConsistency,
  formatScaleFactorLabel,
  unitToMeters,
} from '../engine/blueprintCalibration';
import {
  buildDigitalPlanMap,
  buildScanReport,
  compareAndCorrectBlueprintScan,
  convertAIScanToAnalysis,
  type AIScanPayload,
} from '../engine/blueprintReconstruction';
import {
  AutoScanProgressStepper,
  AutoScanReportPanel,
  BlueprintComparisonCard,
  DigitalPlanMapPanel,
  type AutoScanStage,
} from './AutoPlanScanPanels';
import { BlueprintPreview3D } from './BlueprintPreview3D';
import { CalibrationPanel } from './CalibrationPanel';

interface BlueprintDraftItem {
  id: string;
  name: string;
  sourceType: 'image' | 'pdf';
  originalDataUrl: string; // untouched original source of truth
  width: number;
  height: number;
  floorIndex: number;
  floorHeightM: number;
  offsetX: number;
  offsetZ: number;
  edit: BlueprintEditOptions;
  dimensions: BlueprintDimensionAnnotation[];
  // Per-floor reconstruction state preserved across floor tabs!
  enhancedDataUrl?: string;
  analysis?: BlueprintAnalysisResult;
  calibration?: BlueprintScaleCalibration;
  sensitivity: number;
  includeSlab: boolean;
  includeFoundations: boolean;
  includeCeiling: boolean;
  useMeasuredThickness: boolean;
  savedBlueprintId?: string;
}

type Step3Tool =
  | 'inspect'
  | 'calibrate'
  | 'draw_wall'
  | 'add_column'
  | 'add_door'
  | 'add_window'
  | 'add_stair';

type CompareMode = 'side_by_side' | 'overlay' | 'diff' | 'original_3d';

type SelectedFeature =
  | { kind: 'wall'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'column'; id: string }
  | { kind: 'stair'; id: string };

interface BlueprintImportViewProps {
  language: Language;
  units: UnitSystem;
  currentProject: Project;
  initialFiles?: File[] | null;
  onConsumedInitialFiles?: () => void;
  onCreateProjectFromBlueprint: (payload: {
    name: string;
    elements: BuildingElement[];
    land: LandConfig;
    floors: FloorLevel[];
    blueprintAsset: BlueprintAsset;
    blueprintPlans: BlueprintFloorPlan[];
  }) => void;
  onAddBlueprintToCurrent: (payload: {
    elements: BuildingElement[];
    blueprintAsset: BlueprintAsset;
    blueprintPlans: BlueprintFloorPlan[];
    syncSourceId?: string;
  }) => void;
}

function defaultScaleUnit(units: UnitSystem): BlueprintScaleUnit {
  if (units === 'ft') return 'ft';
  if (units === 'cm') return 'cm';
  return 'm';
}

export function BlueprintImportView({
  language,
  units,
  currentProject,
  initialFiles,
  onConsumedInitialFiles,
  onCreateProjectFromBlueprint,
  onAddBlueprintToCurrent,
}: BlueprintImportViewProps) {
  const t = getTranslations(language);
  const bp = t.blueprint;

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cancelRef = useRef(false);
  const scanRequestIdRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const draggingEndRef = useRef<{ wallId: string; end: 1 | 2 } | null>(null);
  const draggingCalibIdxRef = useRef<0 | 1 | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [items, setItems] = useState<BlueprintDraftItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scanFallbackReady, setScanFallbackReady] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [autoScanStage, setAutoScanStage] = useState<AutoScanStage>('idle');
  const [autoScanDetail, setAutoScanDetail] = useState<string>('');
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);

  const [activeImg, setActiveImg] = useState<HTMLImageElement | null>(null);
  const [step2Quality, setStep2Quality] = useState<BlueprintQualityMetrics | null>(null);
  const [enhancedCanvasCache, setEnhancedCanvasCache] = useState<HTMLCanvasElement | null>(null);

  // Step 3 comparison, editor, and validation state
  const [compareMode, setCompareMode] = useState<CompareMode>('original_3d');
  const [overlayOpacity, setOverlayOpacity] = useState(0.65);
  const [showGhostGround, setShowGhostGround] = useState(false);
  const [diffDataUrl, setDiffDataUrl] = useState<string>('');
  const [coveragePct, setCoveragePct] = useState<number | null>(null);
  const [highlightedIssue, setHighlightedIssue] = useState<{ x: number; y: number } | null>(null);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [scaleWarningAccepted, setScaleWarningAccepted] = useState(false);

  const [showWalls, setShowWalls] = useState(true);
  const [showOpenings, setShowOpenings] = useState(true);
  const [showColumns, setShowColumns] = useState(true);
  const [showStairs, setShowStairs] = useState(true);
  const [showRooms, setShowRooms] = useState(true);
  const [showSymbols, setShowSymbols] = useState(true);

  const [tool, setTool] = useState<Step3Tool>('inspect');
  const [selectedFeature, setSelectedFeature] = useState<SelectedFeature | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [firstPoint, setFirstPoint] = useState<{ x: number; y: number } | null>(null);
  const [calibPoints, setCalibPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [calibRealDist, setCalibRealDist] = useState('10');
  const [calibUnit, setCalibUnit] = useState<BlueprintScaleUnit>(defaultScaleUnit(units));

  const [extThickness, setExtThickness] = useState(0.25);
  const [intThickness, setIntThickness] = useState(0.15);
  const [convertTarget, setConvertTarget] = useState<'new' | 'current'>('new');
  const [projectName, setProjectName] = useState('');

  const activeItem = useMemo(
    () => items.find((i) => i.id === activeId) || items[0] || null,
    [items, activeId],
  );

  const groundItem = useMemo(
    () => items.find((i) => i.floorIndex === 0 && i.id !== activeItem?.id && i.analysis) || null,
    [items, activeItem?.id],
  );

  const activeAnalysis = activeItem?.analysis || null;
  const activeCalib: BlueprintScaleCalibration = activeItem?.calibration || {
    calibrated: false,
    metersPerPixel: activeAnalysis ? 12 / Math.max(120, activeAnalysis.boundsPx.width) : 0.02,
    unit: defaultScaleUnit(units),
    overrideAccepted: false,
  };

  // Ingest files immediately when picked from the Dashboard's synchronous native photo picker
  useEffect(() => {
    if (initialFiles && initialFiles.length > 0) {
      const batch = initialFiles;
      onConsumedInitialFiles?.();
      void handleGalleryFiles(batch, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  // Load original HTMLImageElement whenever active item changes
  useEffect(() => {
    if (!activeItem) {
      setActiveImg(null);
      setStep2Quality(null);
      return;
    }
    let cancelled = false;
    loadDataUrlImage(activeItem.originalDataUrl)
      .then((img) => {
        if (!cancelled) setActiveImg(img);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg(bp.errCorrupt);
      });
    return () => {
      cancelled = true;
    };
  }, [activeItem?.id, activeItem?.originalDataUrl, bp.errCorrupt]);

  // Render live enhanced preview canvas on Step 2 and measure image quality
  useEffect(() => {
    if (step !== 2 || !activeItem || !activeImg || !previewCanvasRef.current) return;
    const resultCanvas = renderEditedBlueprintCanvas(activeImg, activeItem.edit, 1100);
    const dst = previewCanvasRef.current;
    dst.width = resultCanvas.width;
    dst.height = resultCanvas.height;
    const ctx = dst.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(resultCanvas, 0, 0);
      const data = ctx.getImageData(0, 0, dst.width, dst.height);
      const q = assessImageQuality(data.data, dst.width, dst.height, activeItem.edit.tiltDeg);
      setStep2Quality(q);
    }
  }, [step, activeImg, activeItem?.id, activeItem?.edit]);

  // Compute live validation issues whenever walls/openings/columns/calibration change
  const validationIssues = useMemo(() => {
    if (!activeAnalysis) return [];
    return validateBlueprintGeometry(activeAnalysis, activeCalib);
  }, [activeAnalysis, activeCalib]);

  const blockingScaleError =
    !activeCalib.calibrated && !activeCalib.overrideAccepted;

  // Build live diff overlay when user selects Diff Highlight mode
  useEffect(() => {
    if (!activeAnalysis || !enhancedCanvasCache) return;
    const ctx = enhancedCanvasCache.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      const imgData = ctx.getImageData(0, 0, enhancedCanvasCache.width, enhancedCanvasCache.height);
      const stats = computeBlueprintDiffMetrics(
        imgData.data,
        enhancedCanvasCache.width,
        enhancedCanvasCache.height,
        activeAnalysis.walls,
        activeAnalysis.columns,
        activeAnalysis.thresholdUsed,
      );
      setCoveragePct(stats.inkCoveragePct);
    }
    if (compareMode === 'diff') {
      const diffUrl = renderBlueprintDiffDataUrl(
        enhancedCanvasCache,
        activeAnalysis.walls,
        activeAnalysis.columns,
        activeAnalysis.thresholdUsed,
      );
      setDiffDataUrl(diffUrl);
    }
  }, [compareMode, activeAnalysis, enhancedCanvasCache]);

  // Live 3D preview elements combining ALL analyzed floors!
  const preview3DElements = useMemo(() => {
    const out: BuildingElement[] = [];
    const analyzedItems = items.filter((it) => it.analysis && it.analysis.walls.length > 0);
    if (analyzedItems.length === 0) return out;

    const sorted = [...analyzedItems].sort((a, b) => a.floorIndex - b.floorIndex);
    let elev = 0;
    const elevByFloor = new Map<number, number>();
    for (const it of sorted) {
      if (!elevByFloor.has(it.floorIndex)) {
        elevByFloor.set(it.floorIndex, elev);
        elev += it.floorHeightM;
      }
    }

    for (const it of sorted) {
      if (!it.analysis) continue;
      const mpp = it.calibration?.metersPerPixel || 12 / Math.max(120, it.analysis.boundsPx.width);
      const fl: FloorLevel = {
        id: `pv_fl_${it.floorIndex}`,
        index: it.floorIndex,
        name: it.floorIndex === 0 ? 'Ground Floor' : `Floor ${it.floorIndex}`,
        elevation: elevByFloor.get(it.floorIndex) || 0,
        height: it.floorHeightM,
        visible: true,
      };
      const built = convertBlueprintToElements(it.analysis, {
        floor: fl,
        metersPerPixel: mpp,
        wallHeight: it.floorHeightM,
        externalThickness: extThickness,
        internalThickness: intThickness,
        includeSlab: it.includeSlab,
        includeFoundations: it.includeFoundations,
        includeCeiling: it.includeCeiling,
        useMeasuredThickness: it.useMeasuredThickness,
        originOffsetX: it.offsetX,
        originOffsetZ: it.offsetZ,
        sourceBlueprintId: it.id,
      });
      out.push(...built.elements);
    }
    return out;
  }, [items, extThickness, intThickness]);

  function mapValidationError(code?: string): string {
    if (code === 'file_too_large') return bp.errTooLarge;
    if (code === 'empty_file') return bp.errCorrupt;
    return bp.errUnsupported;
  }

  function updateItem(id: string, patch: Partial<BlueprintDraftItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function updateActiveEdit(patch: Partial<BlueprintEditOptions>) {
    if (!activeItem) return;
    updateItem(activeItem.id, { edit: { ...activeItem.edit, ...patch } });
  }

  function updateActiveAnalysis(updater: (prev: BlueprintAnalysisResult) => BlueprintAnalysisResult) {
    if (!activeItem?.analysis) return;
    const next = updater(activeItem.analysis);
    updateItem(activeItem.id, { analysis: next });
    setReviewConfirmed(false);
  }

  async function handleGalleryFiles(fileList: FileList | File[] | null, replaceCurrent = false) {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    const files = Array.isArray(fileList) ? fileList : Array.from(fileList);
    const loaded: BlueprintDraftItem[] = [];
    let skippedErr: string | null = null;

    setProgress({ label: bp.loadingFile, pct: 10 });
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const check = validateBlueprintFile(file, 'image');
      if (!check.valid) {
        skippedErr = mapValidationError(check.errorCode);
        continue;
      }
      try {
        const res = await loadImageFileToDataUrl(file, 2200);
        loaded.push({
          id: makeId('bp'),
          name: file.name,
          sourceType: 'image',
          originalDataUrl: res.dataUrl,
          width: res.width,
          height: res.height,
          floorIndex: items.length + loaded.length,
          floorHeightM: 3.0,
          offsetX: 0,
          offsetZ: 0,
          edit: { ...DEFAULT_BLUEPRINT_EDIT, crop: { ...DEFAULT_BLUEPRINT_EDIT.crop } },
          dimensions: [],
          sensitivity: 0,
          includeSlab: false,
          includeFoundations: false,
          includeCeiling: false,
          useMeasuredThickness: true,
        });
      } catch {
        skippedErr = bp.errCorrupt;
      }
      setProgress({ label: bp.loadingFile, pct: Math.round(((i + 1) / files.length) * 100) });
    }
    setProgress(null);

    if (skippedErr && loaded.length === 0) {
      setErrorMsg(skippedErr);
      return;
    }
    if (skippedErr) setErrorMsg(skippedErr);

    if (loaded.length > 0) {
      if (replaceCurrent && activeItem) {
        const replacement = { ...loaded[0], floorIndex: activeItem.floorIndex };
        setItems((prev) => prev.map((it) => (it.id === activeItem.id ? replacement : it)));
        setActiveId(replacement.id);
        void runAutoPlanScan(replacement);
      } else {
        setItems((prev) => [...prev, ...loaded]);
        setActiveId(loaded[0].id);
        setProjectName(loaded[0].name.replace(/\.[^.]+$/, '') || 'Blueprint Building');
        void runAutoPlanScan(loaded[0]);
      }
    }
  }

  async function handlePdfFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    const files = Array.from(fileList);
    const loaded: BlueprintDraftItem[] = [];
    let skippedErr: string | null = null;

    setProgress({ label: bp.renderingPdf, pct: 10 });
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const check = validateBlueprintFile(file, 'pdf');
      if (!check.valid) {
        skippedErr = mapValidationError(check.errorCode);
        continue;
      }
      try {
        const pages = await loadPdfFileToPages(file, 5, (pct) => {
          setProgress({ label: `${bp.renderingPdf} (${file.name})`, pct });
        });
        pages.forEach((p) => {
          loaded.push({
            id: makeId('bp'),
            name: pages.length > 1 ? `${file.name} (P${p.pageNum})` : file.name,
            sourceType: 'pdf',
            originalDataUrl: p.dataUrl,
            width: p.width,
            height: p.height,
            floorIndex: items.length + loaded.length,
            floorHeightM: 3.0,
            offsetX: 0,
            offsetZ: 0,
            edit: { ...DEFAULT_BLUEPRINT_EDIT, crop: { ...DEFAULT_BLUEPRINT_EDIT.crop } },
            dimensions: p.dimensions,
            sensitivity: 0,
            includeSlab: false,
            includeFoundations: false,
            includeCeiling: false,
            useMeasuredThickness: true,
          });
        });
      } catch {
        skippedErr = bp.errCorrupt;
      }
    }
    setProgress(null);

    if (skippedErr && loaded.length === 0) {
      setErrorMsg(skippedErr);
      return;
    }
    if (skippedErr) setErrorMsg(skippedErr);

    if (loaded.length > 0) {
      setItems((prev) => [...prev, ...loaded]);
      setActiveId(loaded[0].id);
      setProjectName(loaded[0].name.replace(/\.[^.]+$/, '') || 'PDF Blueprint');
      void runAutoPlanScan(loaded[0]);
    }
  }

  function handleAutoTrimMargins() {
    if (!activeItem || !activeImg) return;
    const full = renderEditedBlueprintCanvas(
      activeImg,
      { ...activeItem.edit, crop: { x: 0, y: 0, w: 1, h: 1 } },
      900,
    );
    const ctx = full.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const data = ctx.getImageData(0, 0, full.width, full.height);
    const crop = detectContentCropBox(data.data, full.width, full.height);
    updateActiveEdit({ crop });
  }

  function handleAutoDeskew() {
    if (!activeItem || !activeImg) return;
    const skew = detectImageSkew(activeImg, activeItem.edit.rotation90);
    updateActiveEdit({ tiltDeg: Math.max(-15, Math.min(15, Math.round(skew * 2) / 2)) });
  }

  async function runAutoPlanScan(targetItem?: BlueprintDraftItem) {
    const item = targetItem || activeItem;
    if (!item) return;

    // Cancel any previous in-flight AI scan so Retry AI Scan always runs cleanly without races
    scanAbortRef.current?.abort();
    const abortCtrl = new AbortController();
    scanAbortRef.current = abortCtrl;
    const reqId = ++scanRequestIdRef.current;
    const isStale = () => cancelRef.current || reqId !== scanRequestIdRef.current || abortCtrl.signal.aborted;

    cancelRef.current = false;
    setIsScanning(true);
    setErrorMsg(null);
    setScanFallbackReady(false);
    setAutoScanStage('scan');
    setAutoScanDetail(
      language === 'ar'
        ? 'المرحلة 1/6: جاري الفحص الذكي للمخطط وقراءة الجدران والغرف والأبعاد والرموز...'
        : 'Stage 1/6: Scanning blueprint walls, rooms, dimensions, doors, windows & symbols...',
    );

    try {
      const img = await loadDataUrlImage(item.originalDataUrl);
      if (isStale()) return;
      setActiveImg(img);

      // Prepare a crisp normalized canvas (<= 1600px) so pixel comparison & API payload share exact coordinate space
      const finalCanvas = renderEditedBlueprintCanvas(img, item.edit, 1600);
      const ctx = finalCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas_unavailable');
      const imgData = ctx.getImageData(0, 0, finalCanvas.width, finalCanvas.height);

      // Encode as high-clarity JPEG; fall back to 0.8 if large so upload stays under server limit
      let uploadDataUrl = finalCanvas.toDataURL('image/jpeg', 0.92);
      let uploadBase64 = uploadDataUrl.replace(/^data:image\/jpeg;base64,/, '');
      if (uploadBase64.length > 8 * 1024 * 1024) {
        uploadDataUrl = finalCanvas.toDataURL('image/jpeg', 0.8);
        uploadBase64 = uploadDataUrl.replace(/^data:image\/jpeg;base64,/, '');
      }

      const response = await fetch('/api/blueprint/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortCtrl.signal,
        body: JSON.stringify({
          imageBase64: uploadBase64,
          mimeType: 'image/jpeg',
          imageWidth: finalCanvas.width,
          imageHeight: finalCanvas.height,
          language,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        scan?: AIScanPayload;
        error?: string;
        code?: string;
      };

      if (isStale()) return;

      if (!response.ok || !payload.scan) {
        setAutoScanStage('idle');
        setScanFallbackReady(true);
        setStep(2);
        setErrorMsg(
          payload.error ||
            (language === 'ar'
              ? 'تعذّر إكمال الفحص الذكي حالياً. يمكنك إعادة المحاولة أو تشغيل التحليل المحلي للبكسل.'
              : 'Could not complete Vision Scan right now. You can retry or run Local Offline Pixel Scan.'),
        );
        return;
      }

      // Stage 2: Build Digital Map from real vision geometry
      setAutoScanStage('digital_map');
      setAutoScanDetail(
        language === 'ar'
          ? 'المرحلة 2/6: جاري إنشاء الخريطة الهندسية الرقمية وإحداثيات كل جدار وغرفة...'
          : 'Stage 2/6: Creating structured Digital Plan Map with coordinates & relationships...',
      );
      await new Promise((r) => window.setTimeout(r, 120));
      if (isStale()) return;

      const { analysis: rawAnalysis, calibration: nextCalib } = convertAIScanToAnalysis(
        payload.scan,
        finalCanvas.width,
        finalCanvas.height,
        language,
      );

      // Preserve PDF-extracted dimensions if image scan missed any
      if (item.dimensions.length > 0 && rawAnalysis.dimensions.length === 0) {
        rawAnalysis.dimensions = item.dimensions;
      }

      if (rawAnalysis.walls.length === 0) {
        setAutoScanStage('idle');
        setScanFallbackReady(true);
        setStep(2);
        setErrorMsg(
          language === 'ar'
            ? 'لم يتم اكتشاف جدران واضحة في المخطط. حسّن التباين أو القص ثم اضغط «إعادة الفحص الذكي» أو استخدم التحليل المحلي.'
            : 'No clear walls were detected in the blueprint. Adjust crop/contrast and click Retry AI Scan, or use Local Offline Pixel Scan.',
        );
        return;
      }

      // Stage 3: Prepare Automatic 3D Build (slab + ceiling enabled by default so full building appears)
      setAutoScanStage('build_3d');
      setAutoScanDetail(
        language === 'ar'
          ? 'المرحلة 3/6: جاري بناء الجدران والأبواب والنوافذ والأرضيات والأسقف ثلاثية الأبعاد...'
          : 'Stage 3/6: Constructing 3D walls, doors, windows, floor slab & ceiling...',
      );
      await new Promise((r) => window.setTimeout(r, 120));
      if (isStale()) return;

      // Stage 4: Smart Comparison & Automatic High-Confidence Corrections
      setAutoScanStage('compare');
      setAutoScanDetail(
        language === 'ar'
          ? 'المرحلة 4/6: جاري مقارنة النموذج بالمخطط الأصلي وتصحيح المحاذاة تلقائياً...'
          : 'Stage 4/6: Comparing model vs. original blueprint & auto-correcting alignments...',
      );
      await new Promise((r) => window.setTimeout(r, 120));
      if (isStale()) return;

      const { analysis: correctedAnalysis, comparison } = compareAndCorrectBlueprintScan(
        rawAnalysis,
        nextCalib,
        language,
        imgData.data,
      );

      // Finalize Digital Plan Map after auto-corrections so JSON matches 3D exactly
      const digitalMap = buildDigitalPlanMap(correctedAnalysis, nextCalib);

      // Stage 5: Generate Comprehensive Scan Report
      setAutoScanStage('report');
      setAutoScanDetail(
        language === 'ar'
          ? 'المرحلة 5/6: جاري إعداد تقرير الفحص الشامل وتحديد العناصر التي تحتاج تأكيدك...'
          : 'Stage 5/6: Generating inspection report & uncertain items list...',
      );
      await new Promise((r) => window.setTimeout(r, 100));
      if (isStale()) return;

      const scanReport = buildScanReport(correctedAnalysis, digitalMap, comparison, nextCalib);
      const finalAnalysis: BlueprintAnalysisResult = {
        ...correctedAnalysis,
        digitalMap,
        comparison,
        scanReport,
      };

      const enhUrl = finalCanvas.toDataURL('image/png');
      setEnhancedCanvasCache(finalCanvas);
      updateItem(item.id, {
        enhancedDataUrl: enhUrl,
        analysis: finalAnalysis,
        calibration: nextCalib,
        includeSlab: true,
        includeCeiling: true,
      });

      setSelectedFeature(null);
      setSelectedRoomId(null);
      setFirstPoint(null);
      setCalibPoints([]);
      setHighlightedIssue(null);
      setReviewConfirmed(false);
      setCompareMode('original_3d');
      setAutoScanStage('done');
      setAutoScanDetail(
        language === 'ar'
          ? `اكتمل الفحص وإعادة البناء! تم اكتشاف ${scanReport.totalRooms} غرف و${scanReport.totalWalls} جدران (مطابقة ${scanReport.matchPct}%).`
          : `Auto reconstruction complete! Found ${scanReport.totalRooms} rooms & ${scanReport.totalWalls} walls (${scanReport.matchPct}% match).`,
      );
      setStep(3);
      window.setTimeout(() => {
        if (reqId === scanRequestIdRef.current) setAutoScanStage('idle');
      }, 3500);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || reqId !== scanRequestIdRef.current) return;
      setAutoScanStage('idle');
      setScanFallbackReady(true);
      setStep(2);
      setErrorMsg(
        language === 'ar'
          ? 'تعذّر الاتصال بخدمة الفحص الذكي (تحقق من الاتصال بالإنترنت أو إعدادات الخادم). يمكنك إعادة المحاولة أو تشغيل التحليل المحلي للبكسل.'
          : 'Unable to reach the Vision Scan service. Please check your connection, click Retry AI Scan, or run Local Offline Pixel Scan.',
      );
    } finally {
      if (reqId === scanRequestIdRef.current) {
        setIsScanning(false);
      }
    }
  }

  async function runAnalysis(sensOverride?: number) {
    if (!activeItem || !activeImg) return;
    cancelRef.current = false;
    setErrorMsg(null);
    setScanFallbackReady(false);
    setProgress({ label: bp.analyzing, pct: 25 });

    await new Promise((r) => window.setTimeout(r, 40));
    if (cancelRef.current) {
      setProgress(null);
      return;
    }

    try {
      const finalCanvas = renderEditedBlueprintCanvas(activeImg, activeItem.edit, 1500);
      const ctx = finalCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas_unavailable');
      setProgress({ label: bp.analyzing, pct: 55 });
      await new Promise((r) => window.setTimeout(r, 20));
      if (cancelRef.current) {
        setProgress(null);
        return;
      }

      const imgData = ctx.getImageData(0, 0, finalCanvas.width, finalCanvas.height);
      const useSens = sensOverride ?? activeItem.sensitivity;
      const existingCalib = activeItem.calibration;
      const rawResult = analyzeBlueprintPixels(imgData.data, finalCanvas.width, finalCanvas.height, {
        sensitivity: useSens,
        backgroundCleanup: activeItem.edit.backgroundCleanup,
        denoise: activeItem.edit.denoise,
        filterThinLines: true,
        dimensions: activeItem.dimensions,
        calibration: existingCalib,
        abortCheck: () => cancelRef.current,
      });
      rawResult.scanMethod = 'local_pixel';

      const nextCalib: BlueprintScaleCalibration =
        existingCalib?.mode === 'manual_two_point' && existingCalib.calibrated
          ? existingCalib
          : computeAutoCalibration(rawResult, calibUnit, language);

      const { analysis: corrected, comparison } = compareAndCorrectBlueprintScan(
        rawResult,
        nextCalib,
        language,
        imgData.data,
      );
      const digitalMap = buildDigitalPlanMap(corrected, nextCalib);
      const scanReport = buildScanReport(corrected, digitalMap, comparison, nextCalib);
      const result: BlueprintAnalysisResult = {
        ...corrected,
        digitalMap,
        comparison,
        scanReport,
      };

      const enhUrl = finalCanvas.toDataURL('image/png');
      setEnhancedCanvasCache(finalCanvas);
      updateItem(activeItem.id, {
        sensitivity: useSens,
        enhancedDataUrl: enhUrl,
        analysis: result,
        calibration: nextCalib,
        includeSlab: true,
        includeCeiling: true,
      });
      setSelectedFeature(null);
      setFirstPoint(null);
      setCalibPoints([]);
      setReviewConfirmed(false);
      setHighlightedIssue(null);
      setCompareMode('original_3d');
      setProgress({ label: bp.analyzing, pct: 100 });
      window.setTimeout(() => setProgress(null), 180);
      setStep(3);

      if (result.walls.length === 0) setErrorMsg(bp.errNoWalls);
    } catch (err) {
      setProgress(null);
      if ((err as Error)?.message !== 'analysis_cancelled') {
        setErrorMsg(bp.errCorrupt);
      }
    }
  }

  function getSvgPoint(e: React.PointerEvent<SVGSVGElement>): { x: number; y: number } | null {
    const svg = svgRef.current;
    if (!svg || !activeAnalysis) return null;
    let x: number;
    let y: number;
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const local = pt.matrixTransform(ctm.inverse());
      x = local.x;
      y = local.y;
    } else {
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      x = ((e.clientX - rect.left) / rect.width) * activeAnalysis.imageWidth;
      y = ((e.clientY - rect.top) / rect.height) * activeAnalysis.imageHeight;
    }
    return {
      x: Math.max(0, Math.min(activeAnalysis.imageWidth, x)),
      y: Math.max(0, Math.min(activeAnalysis.imageHeight, y)),
    };
  }

  function handleCanvasPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (!activeAnalysis || !activeItem) return;
    const pt = getSvgPoint(e);
    if (!pt) return;

    if (tool === 'calibrate') {
      setCalibPoints((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
      return;
    }

    if (tool === 'draw_wall') {
      if (!firstPoint) {
        setFirstPoint(pt);
      } else {
        const dx = Math.abs(pt.x - firstPoint.x);
        const dy = Math.abs(pt.y - firstPoint.y);
        const isH = dx >= dy * 2.2;
        const isV = dy >= dx * 2.2;
        const endPt = isH ? { x: pt.x, y: firstPoint.y } : isV ? { x: firstPoint.x, y: pt.y } : pt;
        if (Math.hypot(endPt.x - firstPoint.x, endPt.y - firstPoint.y) >= 12) {
          const newWall: BlueprintWallSegment = {
            id: makeId('bw_m'),
            x1: firstPoint.x,
            y1: firstPoint.y,
            x2: endPt.x,
            y2: endPt.y,
            thicknessPx: activeAnalysis.medianWallThicknessPx || 10,
            orientation: isH ? 'h' : isV ? 'v' : 'diag',
            kind: 'external_wall',
            confidence: 1,
            source: 'manual',
          };
          updateActiveAnalysis((prev) => ({
            ...prev,
            walls: snapAndJoinWallCorners([...prev.walls, newWall], 14),
          }));
          setSelectedFeature({ kind: 'wall', id: newWall.id });
        }
        setFirstPoint(null);
      }
      return;
    }

    if (tool === 'add_column') {
      const colSide = Math.max(16, (activeAnalysis.medianWallThicknessPx || 12) * 1.4);
      const col: BlueprintColumn = {
        id: makeId('bc_m'),
        x: pt.x,
        y: pt.y,
        widthPx: colSide,
        heightPx: colSide,
        shape: 'rect',
        confidence: 1,
        source: 'manual',
      };
      updateActiveAnalysis((prev) => ({ ...prev, columns: [...prev.columns, col] }));
      setSelectedFeature({ kind: 'column', id: col.id });
      return;
    }

    if (tool === 'add_stair') {
      const stW = Math.max(50, activeAnalysis.imageWidth * 0.08);
      const stH = Math.max(90, activeAnalysis.imageHeight * 0.16);
      const stair: BlueprintStair = {
        id: makeId('bs_m'),
        x: pt.x - stW / 2,
        y: pt.y - stH / 2,
        widthPx: stW,
        heightPx: stH,
        orientation: 'v',
        stepsEstimate: 14,
        confidence: 1,
        source: 'manual',
      };
      updateActiveAnalysis((prev) => ({ ...prev, stairs: [...prev.stairs, stair] }));
      setSelectedFeature({ kind: 'stair', id: stair.id });
      return;
    }

    if (tool === 'add_door' || tool === 'add_window') {
      // Snap automatically onto nearest wall orientation when within tolerance
      let snapX = pt.x;
      let snapY = pt.y;
      let orient: 'h' | 'v' = 'h';
      let hostWallId: string | undefined;
      let bestDist = 36;
      for (const w of activeAnalysis.walls) {
        const dx = w.x2 - w.x1;
        const dy = w.y2 - w.y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 1) continue;
        const t = Math.max(0, Math.min(1, ((pt.x - w.x1) * dx + (pt.y - w.y1) * dy) / lenSq));
        const px = w.x1 + t * dx;
        const py = w.y1 + t * dy;
        const d = Math.hypot(pt.x - px, pt.y - py);
        if (d < bestDist) {
          bestDist = d;
          snapX = px;
          snapY = py;
          orient = w.orientation === 'v' ? 'v' : 'h';
          hostWallId = w.id;
        }
      }
      const mpp = activeCalib.metersPerPixel || 0.02;
      const defaultW = tool === 'add_door' ? 0.95 / mpp : 1.4 / mpp;
      const op: BlueprintOpening = {
        id: makeId('bo_m'),
        x: snapX,
        y: snapY,
        widthPx: Math.max(22, Math.min(180, defaultW)),
        orientation: orient,
        kind: tool === 'add_door' ? 'single_door' : 'window_standard',
        swing: 'in_left',
        wallId: hostWallId,
        confidence: 1,
        source: 'manual',
      };
      updateActiveAnalysis((prev) => ({ ...prev, openings: [...prev.openings, op] }));
      setSelectedFeature({ kind: 'opening', id: op.id });
      return;
    }

    setSelectedFeature(null);
    setHighlightedIssue(null);
  }

  function handleSvgPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!activeAnalysis) return;
    const pt = getSvgPoint(e);
    if (!pt) return;

    // Smooth dragging of calibration P1/P2 handles with light ortho snapping
    if (draggingCalibIdxRef.current !== null && calibPoints.length === 2) {
      const idx = draggingCalibIdxRef.current;
      const other = calibPoints[idx === 0 ? 1 : 0];
      let nx = pt.x;
      let ny = pt.y;
      if (Math.abs(pt.y - other.y) < 10 && Math.abs(pt.x - other.x) > 15) ny = other.y;
      else if (Math.abs(pt.x - other.x) < 10 && Math.abs(pt.y - other.y) > 15) nx = other.x;
      setCalibPoints((prev) =>
        idx === 0 ? [{ x: nx, y: ny }, prev[1]] : [prev[0], { x: nx, y: ny }],
      );
      return;
    }

    if (!draggingEndRef.current) return;
    const { wallId, end } = draggingEndRef.current;

    updateActiveAnalysis((prev) => ({
      ...prev,
      walls: prev.walls.map((w) => {
        if (w.id !== wallId) return w;
        const ox = end === 1 ? w.x2 : w.x1;
        const oy = end === 1 ? w.y2 : w.y1;
        const dx = Math.abs(pt.x - ox);
        const dy = Math.abs(pt.y - oy);
        // Light ortho snapping when close to horizontal/vertical
        let nx = pt.x;
        let ny = pt.y;
        if (dy < 10 && dx > 15) ny = oy;
        else if (dx < 10 && dy > 15) nx = ox;

        const next = end === 1 ? { ...w, x1: nx, y1: ny } : { ...w, x2: nx, y2: ny };
        const nDx = Math.abs(next.x2 - next.x1);
        const nDy = Math.abs(next.y2 - next.y1);
        next.orientation = nDy < 3 ? 'h' : nDx < 3 ? 'v' : 'diag';
        return next;
      }),
    }));
  }

  function handleSvgPointerUp() {
    if (draggingCalibIdxRef.current !== null) {
      draggingCalibIdxRef.current = null;
    }
    if (draggingEndRef.current) {
      draggingEndRef.current = null;
    }
  }

  function syncCalibrationIntoItem(
    item: BlueprintDraftItem,
    nextCalib: BlueprintScaleCalibration,
  ) {
    if (!item.analysis) {
      updateItem(item.id, { calibration: nextCalib });
      return;
    }
    const digitalMap = buildDigitalPlanMap(item.analysis, nextCalib);
    const comparison = item.analysis.comparison || {
      overallMatchPct: nextCalib.accuracyPct ?? 85,
      inkCoveragePct: coveragePct ?? 75,
      boundaryMatchPct: 90,
      wallAlignmentPct: 95,
      openingMatchPct: 90,
      roomDimMatchPct: nextCalib.accuracyPct ?? 90,
      autoCorrections: [],
      items: [],
    };
    const scanReport = buildScanReport(item.analysis, digitalMap, comparison, nextCalib);
    updateItem(item.id, {
      calibration: nextCalib,
      analysis: {
        ...item.analysis,
        digitalMap,
        scanReport,
      },
    });
    setScaleWarningAccepted(false);
  }

  function handleStartManualCalibration() {
    setTool('calibrate');
    setFirstPoint(null);
    if (activeCalib.p1 && activeCalib.p2) {
      setCalibPoints([activeCalib.p1, activeCalib.p2]);
      if (activeCalib.realDistance && activeCalib.realDistance > 0) {
        setCalibRealDist(String(activeCalib.realDistance));
      } else {
        const px = Math.hypot(
          activeCalib.p2.x - activeCalib.p1.x,
          activeCalib.p2.y - activeCalib.p1.y,
        );
        const est = (px * activeCalib.metersPerPixel) / unitToMeters(activeCalib.unit);
        setCalibRealDist(String(Math.round(est * 100) / 100));
      }
      setCalibUnit(activeCalib.unit);
    } else {
      setCalibPoints([]);
    }
  }

  function handleApplyCalibration() {
    if (!activeItem || !activeAnalysis || calibPoints.length !== 2) return;
    const val = parseFloat(calibRealDist);
    const nextCalib = computeManualTwoPointCalibration(
      calibPoints[0],
      calibPoints[1],
      val,
      calibUnit,
      activeAnalysis,
      language,
    );
    if (!nextCalib) return;
    syncCalibrationIntoItem(activeItem, nextCalib);
    setCalibPoints([nextCalib.p1!, nextCalib.p2!]);
    setTool('inspect');
  }

  function handleRunAutoCalibrate() {
    if (!activeItem || !activeAnalysis) return;
    const nextCalib = computeAutoCalibration(activeAnalysis, calibUnit, language);
    syncCalibrationIntoItem(activeItem, nextCalib);
    if (nextCalib.p1 && nextCalib.p2) {
      setCalibPoints([nextCalib.p1, nextCalib.p2]);
    } else {
      setCalibPoints([]);
    }
    setTool(nextCalib.calibrated ? 'inspect' : 'calibrate');
  }

  function handleResetCalibration() {
    if (!activeItem || !activeAnalysis) return;
    const defaultScale = 12 / Math.max(120, activeAnalysis.boundsPx.width);
    const resetCalib: BlueprintScaleCalibration = {
      calibrated: false,
      metersPerPixel: Math.round(defaultScale * 10000) / 10000,
      unit: calibUnit,
      overrideAccepted: false,
      mode: 'approximate',
      accuracyPct: 0,
      distortionPct: 0,
      distortionWarning: false,
      verifiedDimensions: [],
      consistencyWarnings: [],
      updatedAt: new Date().toISOString(),
    };
    syncCalibrationIntoItem(activeItem, resetCalib);
    setCalibPoints([]);
    setTool('calibrate');
  }

  function handleAutoJoinCorners() {
    if (!activeAnalysis) return;
    updateActiveAnalysis((prev) => ({
      ...prev,
      walls: snapAndJoinWallCorners(prev.walls, Math.max(16, Math.min(prev.imageWidth, prev.imageHeight) * 0.03)),
    }));
  }

  function handleDeleteSelectedFeature() {
    if (!selectedFeature) return;
    updateActiveAnalysis((prev) => {
      if (selectedFeature.kind === 'wall') {
        return { ...prev, walls: prev.walls.filter((w) => w.id !== selectedFeature.id) };
      }
      if (selectedFeature.kind === 'opening') {
        return { ...prev, openings: prev.openings.filter((o) => o.id !== selectedFeature.id) };
      }
      if (selectedFeature.kind === 'column') {
        return { ...prev, columns: prev.columns.filter((c) => c.id !== selectedFeature.id) };
      }
      return { ...prev, stairs: prev.stairs.filter((s) => s.id !== selectedFeature.id) };
    });
    setSelectedFeature(null);
  }

  function handleRestoreSavedPlan(plan: BlueprintFloorPlan) {
    const restored: BlueprintDraftItem = {
      id: makeId('bp'),
      name: plan.name,
      sourceType: 'image',
      originalDataUrl: plan.originalDataUrl,
      enhancedDataUrl: plan.enhancedDataUrl || plan.originalDataUrl,
      width: plan.analysis.imageWidth,
      height: plan.analysis.imageHeight,
      floorIndex: plan.floorIndex,
      floorHeightM: plan.floorHeightM,
      offsetX: plan.offsetX,
      offsetZ: plan.offsetZ,
      edit: { ...DEFAULT_BLUEPRINT_EDIT, crop: { ...DEFAULT_BLUEPRINT_EDIT.crop } },
      dimensions: plan.analysis.dimensions || [],
      analysis: JSON.parse(JSON.stringify(plan.analysis)),
      calibration: { ...plan.calibration },
      sensitivity: 0,
      includeSlab: plan.includeSlab,
      includeFoundations: plan.includeFoundations,
      includeCeiling: Boolean(plan.includeCeiling),
      useMeasuredThickness: true,
      savedBlueprintId: plan.blueprintId,
    };
    setItems((prev) => [restored, ...prev]);
    setActiveId(restored.id);
    setCalibUnit(plan.calibration.unit);
    setConvertTarget('current');
    setStep(3);
  }

  function handleConvertTo3D() {
    if (!activeItem || !activeAnalysis || !reviewConfirmed) return;
    if (blockingScaleError) return;
    if (validationIssues.some((i) => i.severity === 'error')) return;
    const hasScaleWarnings =
      Boolean(activeCalib.distortionWarning) ||
      (activeCalib.consistencyWarnings?.length ?? 0) > 0;
    if (hasScaleWarnings && !scaleWarningAccepted) return;

    const readyItems = items.filter((it) => it.analysis && it.analysis.walls.length > 0);
    if (readyItems.length === 0) return;
    const sorted = [...readyItems].sort((a, b) => a.floorIndex - b.floorIndex);

    const floorLevels: FloorLevel[] = [];
    const seenFloors = new Set<number>();
    let accumElev = 0;
    for (const it of sorted) {
      if (seenFloors.has(it.floorIndex)) continue;
      seenFloors.add(it.floorIndex);
      floorLevels.push({
        id: `fl_${it.floorIndex}`,
        index: it.floorIndex,
        name: it.floorIndex === 0 ? 'Ground Floor' : `Floor ${it.floorIndex}`,
        elevation: Math.round(accumElev * 100) / 100,
        height: it.floorHeightM,
        visible: true,
      });
      accumElev += it.floorHeightM;
    }

    const allElements: BuildingElement[] = [];
    let maxLandW = 14;
    let maxLandD = 12;
    const blueprintPlans: BlueprintFloorPlan[] = [];
    const sourceId = activeItem.savedBlueprintId || makeId('bpsrc');

    for (const it of sorted) {
      if (!it.analysis) continue;
      const cal = it.calibration || activeCalib;
      const fl =
        convertTarget === 'current'
          ? currentProject.floors[Math.min(it.floorIndex, currentProject.floors.length - 1)] ||
            currentProject.floors[0]
          : floorLevels.find((f) => f.index === it.floorIndex) || floorLevels[0];

      const { elements, land } = convertBlueprintToElements(it.analysis, {
        floor: fl,
        metersPerPixel: cal.metersPerPixel,
        wallHeight: it.floorHeightM,
        externalThickness: extThickness,
        internalThickness: intThickness,
        includeSlab: it.includeSlab,
        includeFoundations: it.includeFoundations,
        includeCeiling: it.includeCeiling,
        useMeasuredThickness: it.useMeasuredThickness,
        originOffsetX: it.offsetX,
        originOffsetZ: it.offsetZ,
        sourceBlueprintId: sourceId,
      });
      allElements.push(...elements);
      maxLandW = Math.max(maxLandW, land.width);
      maxLandD = Math.max(maxLandD, land.depth);

      blueprintPlans.push({
        id: makeId('bpl'),
        blueprintId: sourceId,
        name: it.name,
        floorIndex: it.floorIndex,
        floorHeightM: it.floorHeightM,
        offsetX: it.offsetX,
        offsetZ: it.offsetZ,
        analysis: it.analysis,
        calibration: cal,
        includeSlab: it.includeSlab,
        includeFoundations: it.includeFoundations,
        includeCeiling: it.includeCeiling,
        originalDataUrl: it.originalDataUrl,
        enhancedDataUrl: it.enhancedDataUrl,
        confirmedAt: new Date().toISOString(),
      });
    }

    const compressedUrl = enhancedCanvasCache
      ? compressBlueprintForStorage(enhancedCanvasCache, 900)
      : activeItem.enhancedDataUrl || activeItem.originalDataUrl;

    const blueprintAsset: BlueprintAsset = {
      id: sourceId,
      name: activeItem.name,
      sourceType: activeItem.sourceType,
      dataUrl: compressedUrl,
      originalDataUrl: activeItem.originalDataUrl,
      width: activeAnalysis.imageWidth,
      height: activeAnalysis.imageHeight,
      floorIndex: activeItem.floorIndex,
      addedAt: new Date().toISOString(),
      metersPerPixel: activeCalib.metersPerPixel,
      scaleUnit: activeCalib.unit,
    };

    if (convertTarget === 'current') {
      onAddBlueprintToCurrent({
        elements: allElements,
        blueprintAsset,
        blueprintPlans,
        syncSourceId: activeItem.savedBlueprintId,
      });
    } else {
      onCreateProjectFromBlueprint({
        name: projectName.trim() || activeItem.name.replace(/\.[^.]+$/, '') || 'Blueprint Building',
        elements: allElements,
        land: { width: maxLandW, depth: maxLandD, showBoundary: true },
        floors: floorLevels,
        blueprintAsset,
        blueprintPlans,
      });
    }
  }

  const doorsCount = activeAnalysis
    ? activeAnalysis.openings.filter((o) => o.kind !== 'window_standard' && o.kind !== 'window_panoramic').length
    : 0;
  const windowsCount = activeAnalysis
    ? activeAnalysis.openings.filter((o) => o.kind === 'window_standard' || o.kind === 'window_panoramic').length
    : 0;
  const footprintW = activeAnalysis ? (activeAnalysis.boundsPx.width * activeCalib.metersPerPixel) : 0;
  const footprintD = activeAnalysis ? (activeAnalysis.boundsPx.height * activeCalib.metersPerPixel) : 0;
  const calibDistPx =
    calibPoints.length === 2
      ? Math.hypot(calibPoints[1].x - calibPoints[0].x, calibPoints[1].y - calibPoints[0].y)
      : 0;

  const selectedWall =
    selectedFeature?.kind === 'wall'
      ? activeAnalysis?.walls.find((w) => w.id === selectedFeature.id) || null
      : null;
  const selectedOpening =
    selectedFeature?.kind === 'opening'
      ? activeAnalysis?.openings.find((o) => o.id === selectedFeature.id) || null
      : null;
  const selectedColumn =
    selectedFeature?.kind === 'column'
      ? activeAnalysis?.columns.find((c) => c.id === selectedFeature.id) || null
      : null;
  const selectedStair =
    selectedFeature?.kind === 'stair'
      ? activeAnalysis?.stairs.find((s) => s.id === selectedFeature.id) || null
      : null;
  const selectedRoom =
    selectedRoomId ? activeAnalysis?.rooms.find((r) => r.id === selectedRoomId) || null : null;

  return (
    <main className="h-full overflow-y-auto studio-scroll bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Real native file pickers — NO capture attribute so iOS/Android open the Photo Library directly */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        multiple
        data-testid="blueprint-gallery-input"
        aria-label={bp.importGalleryBtn}
        onChange={(e) => {
          void handleGalleryFiles(e.target.files, false);
          e.target.value = '';
        }}
        className="sr-only"
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        aria-label={bp.replaceBtn}
        onChange={(e) => {
          void handleGalleryFiles(e.target.files, true);
          e.target.value = '';
        }}
        className="sr-only"
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        data-testid="blueprint-pdf-input"
        aria-label={bp.importPdfBtn}
        onChange={(e) => {
          void handlePdfFiles(e.target.files);
          e.target.value = '';
        }}
        className="sr-only"
      />

      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-5">
        {/* Header & 3-Step Workflow Bar */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3.5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Images className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 shrink-0" />
              <span>{bp.title}</span>
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {bp.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {([
              [1, bp.step1Title],
              [2, bp.step2Title],
              [3, bp.step3Title],
            ] as const).map(([num, label]) => {
              const active = step === num;
              const done = step > num;
              const disabled = (num === 2 && !activeItem) || (num === 3 && !activeAnalysis);
              return (
                <button
                  key={num}
                  type="button"
                  disabled={disabled}
                  onClick={() => setStep(num)}
                  className={`min-h-9 px-3 py-1.5 rounded-md font-medium whitespace-nowrap flex items-center gap-1.5 border transition-colors disabled:opacity-40 ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : done
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {done && <Check className="w-3.5 h-3.5 shrink-0" />}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 6-Stage Auto Plan Scan Progress Stepper */}
        <AutoScanProgressStepper
          stage={autoScanStage}
          language={language}
          detail={autoScanDetail}
          onCancel={() => {
            cancelRef.current = true;
            scanAbortRef.current?.abort();
            setIsScanning(false);
            setAutoScanStage('idle');
          }}
        />

        {/* Progress Bar with Cancel (Local Pixel Engine) */}
        {progress && (
          <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs font-medium text-blue-800 dark:text-blue-200">
              <span>{progress.label}</span>
              <div className="flex items-center gap-3">
                <span className="font-mono tabular-nums">{progress.pct}%</span>
                <button
                  type="button"
                  onClick={() => {
                    cancelRef.current = true;
                    setProgress(null);
                  }}
                  className="underline text-red-600 dark:text-red-400"
                >
                  {bp.cancelBtn}
                </button>
              </div>
            </div>
            <div className="h-2 rounded-full bg-blue-100 dark:bg-blue-900 overflow-hidden">
              <div className="h-full bg-blue-600 transition-all duration-200" style={{ width: `${progress.pct}%` }} />
            </div>
          </div>
        )}

        {/* Error Alert with explicit local fallback trigger */}
        {errorMsg && (
          <div role="alert" className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 flex flex-wrap items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 min-w-[200px]">{errorMsg}</span>
            {scanFallbackReady && activeItem && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isScanning}
                  data-testid="retry-ai-scan-btn"
                  onClick={() => void runAutoPlanScan(activeItem)}
                  className="min-h-7 px-2.5 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5"
                >
                  {isScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>{language === 'ar' ? 'إعادة الفحص الذكي' : 'Retry AI Scan'}</span>
                </button>
                <button
                  type="button"
                  disabled={isScanning}
                  data-testid="run-local-fallback-btn"
                  onClick={() => void runAnalysis()}
                  className="min-h-7 px-2.5 rounded border border-slate-400 bg-white dark:bg-slate-900 disabled:opacity-50 text-slate-800 dark:text-slate-100 font-semibold"
                >
                  {bp.localScanFallbackBtn}
                </button>
              </div>
            )}
            <button type="button" onClick={() => setErrorMsg(null)} className="underline shrink-0">
              {t.common.close}
            </button>
          </div>
        )}

        {/* ── STEP 1: SELECT FROM GALLERY OR PDF + MULTI-FLOOR ASSIGNMENT ── */}
        {step === 1 && (
          <div className="space-y-6">
            <section className="rounded-xl bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 p-8 sm:p-12 text-center space-y-5">
              <div className="mx-auto w-14 h-14 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
                <Images className="w-7 h-7 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="space-y-2 max-w-xl mx-auto">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">{bp.dropOrTapTitle}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">{bp.dropOrTapDesc}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-12 px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2.5 shadow-sm transition-colors"
                >
                  <Images className="w-5 h-5 shrink-0" />
                  <span>{bp.importGalleryBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  className="min-h-12 px-5 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>{bp.importPdfBtn}</span>
                </button>
              </div>
              <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <p>{bp.supportedFormats}</p>
                <p className="text-emerald-700 dark:text-emerald-400 font-medium">{bp.privacyNote}</p>
              </div>
            </section>

            {/* Selected Floor Plans Strip */}
            {items.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {bp.selectedPages} ({items.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="min-h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{bp.addMoreBtn}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {items.map((it) => (
                    <article
                      key={it.id}
                      className={`rounded-lg bg-white dark:bg-slate-900 border overflow-hidden flex flex-col ${
                        it.id === activeItem?.id ? 'border-blue-600' : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(it.id);
                          setStep(it.analysis ? 3 : 2);
                        }}
                        className="h-36 bg-slate-100 dark:bg-slate-800 overflow-hidden"
                      >
                        <img src={it.originalDataUrl} alt={it.name} className="w-full h-full object-contain" />
                      </button>
                      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-xs font-semibold truncate">{it.name}</p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                            {it.width}×{it.height}px · {it.sourceType.toUpperCase()}
                            {it.dimensions.length > 0 ? ` · ${it.dimensions.length} dims` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={it.floorIndex}
                            aria-label={bp.floorLabel}
                            onChange={(e) => updateItem(it.id, { floorIndex: Number(e.target.value) })}
                            className="flex-1 min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                          >
                            <option value={0}>{bp.floorLabel} 0 (Ground)</option>
                            <option value={1}>{bp.floorLabel} 1</option>
                            <option value={2}>{bp.floorLabel} 2</option>
                            <option value={3}>{bp.floorLabel} 3</option>
                            <option value={4}>Roof Plan</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveId(it.id);
                              setStep(it.analysis ? 3 : 2);
                            }}
                            className="min-h-8 px-2.5 rounded bg-blue-600 text-white text-xs font-medium"
                          >
                            {it.analysis ? bp.step3Title.replace(/^3\.\s*/, '') : bp.step2Title.replace(/^2\.\s*/, '')}
                          </button>
                          <button
                            type="button"
                            aria-label={bp.removeBtn}
                            onClick={() => {
                              setItems((prev) => prev.filter((p) => p.id !== it.id));
                              if (activeId === it.id) setActiveId(null);
                            }}
                            className="min-h-8 min-w-8 flex items-center justify-center rounded border border-red-200 dark:border-red-900 text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* Saved Reconstructable Plans for 2D ↔ 3D Sync */}
            {currentProject.blueprintPlans && currentProject.blueprintPlans.length > 0 && (
              <section className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold">{bp.savedInProject} ({currentProject.blueprintPlans.length})</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {currentProject.blueprintPlans.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => handleRestoreSavedPlan(plan)}
                      className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden text-start hover:border-blue-500 transition-colors"
                    >
                      <div className="h-24 bg-slate-100 dark:bg-slate-800">
                        <img src={plan.enhancedDataUrl || plan.originalDataUrl} alt={plan.name} className="w-full h-full object-contain" />
                      </div>
                      <div className="p-2">
                        <p className="text-xs font-medium truncate">{plan.name}</p>
                        <p className="text-[10px] text-slate-500 font-mono tabular-nums">
                          {plan.analysis.walls.length} walls · F{plan.floorIndex}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ── STEP 2: ORIGINAL VS ENHANCED PREPROCESSING & QUALITY CHECK ── */}
        {step === 2 && activeItem && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold truncate max-w-xs">{bp.originalVsEnhanced}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => replaceInputRef.current?.click()}
                      className="min-h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 font-medium flex items-center gap-1"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{bp.replaceBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateActiveEdit({ ...DEFAULT_BLUEPRINT_EDIT, crop: { x: 0, y: 0, w: 1, h: 1 } })}
                      className="min-h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 font-medium"
                    >
                      {bp.resetEdits}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-100 dark:bg-slate-950">
                  <div className="p-3 flex flex-col gap-1.5 items-center">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">{bp.originalLabel}</span>
                    <img
                      src={activeItem.originalDataUrl}
                      alt={bp.originalLabel}
                      className="max-w-full max-h-[54vh] object-contain rounded bg-white shadow-sm"
                    />
                  </div>
                  <div className="p-3 flex flex-col gap-1.5 items-center">
                    <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">{bp.enhancedLabel}</span>
                    <canvas
                      ref={previewCanvasRef}
                      className="max-w-full max-h-[54vh] object-contain rounded bg-white shadow-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Image Quality Assessment Bar */}
              {step2Quality && (
                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">{bp.qualityTitle}: Sharpness</p>
                    <p className={`font-mono font-bold tabular-nums ${step2Quality.isBlurry ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {step2Quality.sharpness}/100
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Contrast</p>
                    <p className={`font-mono font-bold tabular-nums ${step2Quality.isLowContrast ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {step2Quality.contrast}/100
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Noise</p>
                    <p className="font-mono font-bold tabular-nums">{step2Quality.noiseLevel}/100</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Lighting</p>
                    <p className={`font-semibold ${step2Quality.hasUnevenLighting ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {step2Quality.hasUnevenLighting ? 'Uneven (enable cleanup)' : 'Even'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Preprocessing Controls */}
            <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateActiveEdit({ rotation90: activeItem.edit.rotation90 - 90 })}
                  className="min-h-9 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 font-medium flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{bp.rotateLeft}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateActiveEdit({ rotation90: activeItem.edit.rotation90 + 90 })}
                  className="min-h-9 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 font-medium flex items-center justify-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>{bp.rotateRight}</span>
                </button>
                <button
                  type="button"
                  onClick={handleAutoDeskew}
                  className="min-h-9 px-2.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-medium flex items-center justify-center gap-1"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>{bp.autoDeskew}</span>
                </button>
                <button
                  type="button"
                  onClick={handleAutoTrimMargins}
                  className="min-h-9 px-2.5 rounded-md bg-slate-900 dark:bg-slate-700 text-white font-medium flex items-center justify-center gap-1"
                >
                  <Crop className="w-3.5 h-3.5" />
                  <span>{bp.autoTrim}</span>
                </button>
              </div>

              {/* Photo Cleanup Toggles */}
              <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <label className="flex items-center justify-between cursor-pointer">
                  <span>{bp.bgCleanup}</span>
                  <input
                    type="checkbox"
                    checked={activeItem.edit.backgroundCleanup}
                    onChange={(e) => updateActiveEdit({ backgroundCleanup: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>{bp.denoise}</span>
                  <input
                    type="checkbox"
                    checked={activeItem.edit.denoise}
                    onChange={(e) => updateActiveEdit({ denoise: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span>{bp.grayscale}</span>
                  <input
                    type="checkbox"
                    checked={activeItem.edit.grayscale}
                    onChange={(e) => updateActiveEdit({ grayscale: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
              </div>

              {/* Crop Margins */}
              <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <label className="space-y-1">
                  <span>{bp.cropLeft}</span>
                  <input type="range" min={0} max={0.4} step={0.01} value={activeItem.edit.crop.x} onChange={(e) => { const x = Number(e.target.value); const r = activeItem.edit.crop.x + activeItem.edit.crop.w; updateActiveEdit({ crop: { ...activeItem.edit.crop, x, w: Math.max(0.15, r - x) } }); }} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>{bp.cropRight}</span>
                  <input type="range" min={0} max={0.4} step={0.01} value={Math.max(0, 1 - (activeItem.edit.crop.x + activeItem.edit.crop.w))} onChange={(e) => { const r = Number(e.target.value); updateActiveEdit({ crop: { ...activeItem.edit.crop, w: Math.max(0.15, 1 - activeItem.edit.crop.x - r) } }); }} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>{bp.cropTop}</span>
                  <input type="range" min={0} max={0.4} step={0.01} value={activeItem.edit.crop.y} onChange={(e) => { const y = Number(e.target.value); const b = activeItem.edit.crop.y + activeItem.edit.crop.h; updateActiveEdit({ crop: { ...activeItem.edit.crop, y, h: Math.max(0.15, b - y) } }); }} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>{bp.cropBottom}</span>
                  <input type="range" min={0} max={0.4} step={0.01} value={Math.max(0, 1 - (activeItem.edit.crop.y + activeItem.edit.crop.h))} onChange={(e) => { const b = Number(e.target.value); updateActiveEdit({ crop: { ...activeItem.edit.crop, h: Math.max(0.15, 1 - activeItem.edit.crop.y - b) } }); }} className="w-full" />
                </label>
              </div>

              {/* Geometry & Enhancement Sliders */}
              <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <label className="block space-y-0.5">
                  <div className="flex justify-between"><span>{bp.fineTilt}</span><span className="font-mono tabular-nums">{activeItem.edit.tiltDeg.toFixed(1)}°</span></div>
                  <input type="range" min={-15} max={15} step={0.5} value={activeItem.edit.tiltDeg} onChange={(e) => updateActiveEdit({ tiltDeg: Number(e.target.value) })} className="w-full" />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between"><span>{bp.perspectiveX}</span><span className="font-mono tabular-nums">{Math.round(activeItem.edit.perspectiveX * 100)}%</span></div>
                  <input type="range" min={-0.24} max={0.24} step={0.02} value={activeItem.edit.perspectiveX} onChange={(e) => updateActiveEdit({ perspectiveX: Number(e.target.value) })} className="w-full" />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between"><span>{bp.perspectiveY}</span><span className="font-mono tabular-nums">{Math.round(activeItem.edit.perspectiveY * 100)}%</span></div>
                  <input type="range" min={-0.24} max={0.24} step={0.02} value={activeItem.edit.perspectiveY} onChange={(e) => updateActiveEdit({ perspectiveY: Number(e.target.value) })} className="w-full" />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between"><span>{bp.contrast}</span><span className="font-mono tabular-nums">{activeItem.edit.contrast}</span></div>
                  <input type="range" min={-40} max={80} step={2} value={activeItem.edit.contrast} onChange={(e) => updateActiveEdit({ contrast: Number(e.target.value) })} className="w-full" />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between"><span>{bp.clarity}</span><span className="font-mono tabular-nums">{activeItem.edit.clarity}%</span></div>
                  <input type="range" min={0} max={100} step={5} value={activeItem.edit.clarity} onChange={(e) => updateActiveEdit({ clarity: Number(e.target.value) })} className="w-full" />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between"><span>{bp.sharpen}</span><span className="font-mono tabular-nums">{activeItem.edit.sharpen}%</span></div>
                  <input type="range" min={0} max={100} step={5} value={activeItem.edit.sharpen} onChange={(e) => updateActiveEdit({ sharpen: Number(e.target.value) })} className="w-full" />
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => void runAutoPlanScan(activeItem)}
                  data-testid="blueprint-auto-ai-scan-btn"
                  className="w-full min-h-11 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  {isScanning ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <Sparkles className="w-4 h-4 shrink-0" />}
                  <span>{isScanning ? (language === 'ar' ? 'جاري الفحص الذكي...' : 'Scanning...') : bp.autoScanBtn}</span>
                  {!isScanning && <ChevronRight className="w-4 h-4 shrink-0 rtl:rotate-180" />}
                </button>
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => void runAnalysis()}
                  data-testid="blueprint-analyze-btn"
                  className="w-full min-h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{bp.localScanFallbackBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="w-full min-h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 font-medium flex items-center justify-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                  <span>{bp.backToSelect}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── STEP 3: ADVANCED 2D EDITOR, MANDATORY CALIBRATION, VALIDATION, COMPARISON & LIVE 3D ── */}
        {step === 3 && activeItem && activeAnalysis && (
          <div className="space-y-5">
            {/* Phase 5: Comprehensive Scan Report + Uncertain Items Confirmation */}
            {activeAnalysis.scanReport && (
              <AutoScanReportPanel
                report={activeAnalysis.scanReport}
                unit={activeCalib.unit}
                language={language}
                roomTypeLabels={bp.roomTypes}
                onConfirmUncertain={(uncId) => {
                  updateActiveAnalysis((prev) => {
                    const nextUnc = (prev.uncertainItems || []).map((u) =>
                      u.id === uncId ? { ...u, confirmed: true } : u,
                    );
                    const nextReport = prev.scanReport
                      ? { ...prev.scanReport, uncertainItems: nextUnc }
                      : undefined;
                    return { ...prev, uncertainItems: nextUnc, scanReport: nextReport };
                  });
                }}
                onDismissUncertain={(uncId) => {
                  updateActiveAnalysis((prev) => {
                    const nextUnc = (prev.uncertainItems || []).map((u) =>
                      u.id === uncId ? { ...u, dismissed: true } : u,
                    );
                    const nextReport = prev.scanReport
                      ? { ...prev.scanReport, uncertainItems: nextUnc }
                      : undefined;
                    return { ...prev, uncertainItems: nextUnc, scanReport: nextReport };
                  });
                }}
                onFocusPoint={(x, y) => {
                  setHighlightedIssue({ x, y });
                  setCompareMode('side_by_side');
                }}
                onOpenCalibration={() => {
                  setCompareMode('side_by_side');
                  setTool('calibrate');
                  setCalibPoints([]);
                }}
              />
            )}

            {/* Multi-Floor Tabs Bar (when 1+ drawings exist) */}
            {items.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 text-xs">
                {items.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setActiveId(it.id);
                      if (!it.analysis) setStep(2);
                    }}
                    className={`min-h-8 px-3 rounded-md font-medium whitespace-nowrap ${
                      it.id === activeItem.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    F{it.floorIndex}: {it.name.slice(0, 18)}
                    {it.analysis ? ' ✓' : ' (pending)'}
                  </button>
                ))}
                {groundItem && (
                  <label className="ms-auto flex items-center gap-1.5 cursor-pointer px-2">
                    <input type="checkbox" checked={showGhostGround} onChange={(e) => setShowGhostGround(e.target.checked)} className="accent-purple-600" />
                    <span>{bp.ghostGroundFloor}</span>
                  </label>
                )}
              </div>
            )}

            {/* Mandatory Scale Calibration Warning Banner */}
            {blockingScaleError && (
              <div role="alert" className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{bp.scaleRequiredBanner}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="banner-calibrate-btn"
                    onClick={() => {
                      setTool('calibrate');
                      setCalibPoints([]);
                    }}
                    className="min-h-8 px-3 rounded-md bg-blue-600 text-white font-semibold"
                  >
                    {bp.calibrateBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateItem(activeItem.id, {
                        calibration: { ...activeCalib, overrideAccepted: true },
                      })
                    }
                    className="min-h-8 px-3 rounded-md border border-amber-400 text-amber-900 dark:text-amber-200 font-medium"
                  >
                    {bp.overrideScaleBtn}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* LEFT + RIGHT VISUAL ACCURACY COMPARISON & INTERACTIVE 2D EDITOR */}
              <div className="xl:col-span-8 space-y-3">
                {/* Editor Toolbar */}
                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1">
                    {([
                      ['inspect', MousePointer2, bp.toolInspect],
                      ['calibrate', Ruler, bp.calibrateBtn],
                      ['draw_wall', Layers, bp.toolAddWall],
                      ['add_column', Columns3, bp.toolAddColumn],
                      ['add_door', DoorOpen, bp.toolAddDoor],
                      ['add_window', Plus, bp.toolAddWindow],
                      ['add_stair', SlidersHorizontal, bp.toolAddStair],
                    ] as const).map(([id, Icon, label]) => (
                      <button
                        key={id}
                        type="button"
                        data-testid={`tool-${id}-btn`}
                        onClick={() => {
                          if (id === 'calibrate') {
                            handleStartManualCalibration();
                          } else {
                            setTool(id);
                            setFirstPoint(null);
                          }
                        }}
                        className={`min-h-8 px-2.5 rounded-md font-medium flex items-center gap-1 whitespace-nowrap ${
                          tool === id
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleAutoJoinCorners}
                      className="min-h-8 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 font-medium flex items-center gap-1 whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{bp.autoJoinCorners}</span>
                    </button>
                  </div>

                  {/* Comparison Mode Switcher */}
                  <div className="flex flex-wrap items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {([
                      ['side_by_side', bp.compareSideBySide],
                      ['original_3d', bp.compareOriginal3d],
                      ['overlay', bp.compareOverlay],
                      ['diff', bp.compareDiff],
                    ] as const).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        data-testid={`compare-mode-${m}`}
                        onClick={() => setCompareMode(m)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
                          compareMode === m ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-sm' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Contextual Calibration Bar with Live Scale Preview & Accuracy */}
                {tool === 'calibrate' && (() => {
                  const previewDistVal = parseFloat(calibRealDist);
                  const previewMpp =
                    calibPoints.length === 2 && Number.isFinite(previewDistVal) && previewDistVal > 0 && calibDistPx >= 8
                      ? (previewDistVal * unitToMeters(calibUnit)) / calibDistPx
                      : null;
                  const previewEval =
                    previewMpp && activeAnalysis
                      ? evaluateCalibrationConsistency(previewMpp, activeAnalysis, language)
                      : null;

                  return (
                    <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-3 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-blue-900 dark:text-blue-200 font-medium">
                          {calibPoints.length === 2
                            ? language === 'ar'
                              ? 'اسحب النقطتين (1 أو 2) لتعديل خط المعايرة، ثم أدخل المسافة الحقيقية واضغط تطبيق.'
                              : 'Drag points (1 or 2) to fine-tune the line, enter the real distance, then click Apply.'
                            : `${bp.calibrateHint} (${calibPoints.length}/2)`}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {calibPoints.length === 2 && (
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">{Math.round(calibDistPx)}px =</span>
                          )}
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={calibRealDist}
                            onChange={(e) => setCalibRealDist(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && calibPoints.length === 2) handleApplyCalibration();
                            }}
                            data-testid="calib-distance-input"
                            className="w-20 min-h-8 px-2 rounded border border-blue-400 bg-white dark:bg-slate-900 font-mono tabular-nums text-center"
                          />
                          <select
                            value={calibUnit}
                            onChange={(e) => setCalibUnit(e.target.value as BlueprintScaleUnit)}
                            className="min-h-8 px-2 rounded border border-blue-400 bg-white dark:bg-slate-900 font-mono"
                          >
                            <option value="mm">mm</option>
                            <option value="cm">cm</option>
                            <option value="m">m</option>
                            <option value="ft">ft</option>
                          </select>
                          <button
                            type="button"
                            disabled={calibPoints.length !== 2}
                            onClick={handleApplyCalibration}
                            data-testid="calib-apply-btn"
                            className="min-h-8 px-3 rounded bg-blue-600 disabled:opacity-45 text-white font-semibold"
                          >
                            {bp.applyScale}
                          </button>
                          {calibPoints.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setCalibPoints([])}
                              className="min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium"
                            >
                              {language === 'ar' ? 'مسح' : 'Clear'}
                            </button>
                          )}
                        </div>
                      </div>

                      {previewMpp && previewEval && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1.5 border-t border-blue-200/80 dark:border-blue-800/70">
                          <span className="font-mono font-semibold text-blue-900 dark:text-blue-200">
                            {formatScaleFactorLabel(previewMpp, calibUnit)}
                          </span>
                          {previewEval.verifiedDimensions.length > 0 && (
                            <span
                              className={`font-semibold ${
                                previewEval.accuracyPct >= 85
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {language === 'ar' ? `الدقة: ${previewEval.accuracyPct}%` : `Accuracy: ${previewEval.accuracyPct}%`}
                            </span>
                          )}
                          <span
                            className={`font-semibold ${
                              previewEval.distortionWarning
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {language === 'ar' ? `التشوّه: ${previewEval.distortionPct}%` : `Distortion: ${previewEval.distortionPct}%`}
                          </span>
                          {previewEval.warnings[0] && (
                            <span className="text-amber-800 dark:text-amber-300 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {previewEval.warnings[0]}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Selected Feature Precision Editor */}
                {selectedFeature && tool === 'inspect' && (
                  <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    {selectedWall && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">Wall</span>
                        <select
                          value={selectedWall.kind}
                          onChange={(e) =>
                            updateActiveAnalysis((prev) => ({
                              ...prev,
                              walls: prev.walls.map((w) =>
                                w.id === selectedWall.id ? { ...w, kind: e.target.value as BlueprintWallKind } : w,
                              ),
                            }))
                          }
                          className="min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="external_wall">External</option>
                          <option value="structural_wall">Structural</option>
                          <option value="internal_wall">Internal</option>
                        </select>
                        <span className="font-mono tabular-nums text-slate-500">
                          L: {formatDistanceInUnit(Math.hypot(selectedWall.x2 - selectedWall.x1, selectedWall.y2 - selectedWall.y1) * activeCalib.metersPerPixel, activeCalib.unit)}
                        </span>
                        <label className="flex items-center gap-1">
                          <span>Thick (m):</span>
                          <input
                            type="number"
                            step="0.02"
                            min="0.08"
                            max="0.8"
                            value={selectedWall.thicknessMetersOverride ?? Number((selectedWall.thicknessPx * activeCalib.metersPerPixel).toFixed(2))}
                            onChange={(e) => {
                              const val = Math.max(0.08, Math.min(0.8, Number(e.target.value) || 0.2));
                              updateActiveAnalysis((prev) => ({
                                ...prev,
                                walls: prev.walls.map((w) =>
                                  w.id === selectedWall.id ? { ...w, thicknessMetersOverride: val } : w,
                                ),
                              }));
                            }}
                            className="w-16 min-h-8 px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums"
                          />
                        </label>
                      </div>
                    )}
                    {selectedOpening && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">Opening</span>
                        <select
                          value={selectedOpening.kind}
                          onChange={(e) =>
                            updateActiveAnalysis((prev) => ({
                              ...prev,
                              openings: prev.openings.map((o) =>
                                o.id === selectedOpening.id ? { ...o, kind: e.target.value as BlueprintOpeningKind } : o,
                              ),
                            }))
                          }
                          className="min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="single_door">Single Door</option>
                          <option value="double_door">Double Door</option>
                          <option value="sliding_door">Sliding Door</option>
                          <option value="window_standard">Window</option>
                          <option value="window_panoramic">Panoramic Window</option>
                        </select>
                        {!selectedOpening.kind.startsWith('window') && (
                          <select
                            value={selectedOpening.swing || 'in_left'}
                            onChange={(e) =>
                              updateActiveAnalysis((prev) => ({
                                ...prev,
                                openings: prev.openings.map((o) =>
                                  o.id === selectedOpening.id ? { ...o, swing: e.target.value as BlueprintDoorSwing } : o,
                                ),
                              }))
                            }
                            className="min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                          >
                            <option value="in_left">In Left</option>
                            <option value="in_right">In Right</option>
                            <option value="out_left">Out Left</option>
                            <option value="out_right">Out Right</option>
                          </select>
                        )}
                      </div>
                    )}
                    {selectedColumn && (
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">Column</span>
                        <select
                          value={selectedColumn.shape}
                          onChange={(e) =>
                            updateActiveAnalysis((prev) => ({
                              ...prev,
                              columns: prev.columns.map((c) =>
                                c.id === selectedColumn.id ? { ...c, shape: e.target.value as 'rect' | 'round' } : c,
                              ),
                            }))
                          }
                          className="min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="rect">Rectangular</option>
                          <option value="round">Circular</option>
                        </select>
                      </div>
                    )}
                    {selectedStair && (
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">Stair</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveAnalysis((prev) => ({
                              ...prev,
                              stairs: prev.stairs.map((s) =>
                                s.id === selectedStair.id ? { ...s, orientation: s.orientation === 'h' ? 'v' : 'h' } : s,
                              ),
                            }))
                          }
                          className="min-h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700"
                        >
                          Flip Direction
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleDeleteSelectedFeature}
                      className="min-h-8 px-3 rounded bg-red-600 text-white font-medium flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{bp.deleteSelected}</span>
                    </button>
                  </div>
                )}

                {/* Layer Visibility + Overlay Opacity */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-medium">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showWalls} onChange={(e) => setShowWalls(e.target.checked)} className="accent-blue-600" /><span>{bp.layerWalls}</span></label>
                    <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showOpenings} onChange={(e) => setShowOpenings(e.target.checked)} className="accent-amber-600" /><span>{bp.layerOpenings}</span></label>
                    <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showColumns} onChange={(e) => setShowColumns(e.target.checked)} className="accent-purple-600" /><span>{bp.layerColumns}</span></label>
                    <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showStairs} onChange={(e) => setShowStairs(e.target.checked)} className="accent-slate-600" /><span>{bp.layerStairs}</span></label>
                    <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showRooms} onChange={(e) => setShowRooms(e.target.checked)} className="accent-emerald-600" /><span>{bp.layerRooms}</span></label>
                    <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showSymbols} onChange={(e) => setShowSymbols(e.target.checked)} className="accent-indigo-600" /><span>{bp.layerSymbols}</span></label>
                  </div>
                  {compareMode === 'overlay' && (
                    <label className="flex items-center gap-2">
                      <span>Opacity</span>
                      <input type="range" min={0.1} max={1} step={0.05} value={overlayOpacity} onChange={(e) => setOverlayOpacity(Number(e.target.value))} className="w-24" />
                    </label>
                  )}
                  {coveragePct !== null && (
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {bp.coverageLabel}: {coveragePct}%
                    </span>
                  )}
                </div>

                {/* Comparison Grid: LEFT Original | RIGHT Reconstructed Editable 2D OR Live 3D */}
                <div className={`grid gap-3 ${compareMode === 'side_by_side' || compareMode === 'original_3d' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                  {(compareMode === 'side_by_side' || compareMode === 'original_3d') && (
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {bp.originalLabel}
                      </div>
                      <div className="flex-1 bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-2">
                        <img
                          src={activeItem.originalDataUrl}
                          alt={bp.originalLabel}
                          className="w-full h-auto max-h-[52vh] object-contain bg-white rounded"
                        />
                      </div>
                    </div>
                  )}

                  {compareMode === 'original_3d' ? (
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col p-2.5 gap-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-blue-700 dark:text-blue-300">{bp.live3dPreview}</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {formatDistanceInUnit(footprintW, activeCalib.unit)} × {formatDistanceInUnit(footprintD, activeCalib.unit)}
                        </span>
                      </div>
                      <BlueprintPreview3D
                        elements={preview3DElements}
                        rooms={activeAnalysis.rooms}
                        walls={activeAnalysis.walls}
                        boundsPx={activeAnalysis.boundsPx}
                        metersPerPixel={activeCalib.metersPerPixel}
                        unit={activeCalib.unit}
                        selectedRoomId={selectedRoomId}
                        onSelectRoom={setSelectedRoomId}
                        heightClass="h-80 sm:h-96"
                        emptyLabel={bp.errNoWalls}
                        labels={{
                          viewOrbit: bp.viewOrbit,
                          viewTop: bp.viewTop,
                          viewFront: bp.viewFront,
                          viewBack: bp.viewBack,
                          viewLeft: bp.viewLeft,
                          viewRight: bp.viewRight,
                          viewSide: bp.viewSide,
                          viewInterior: bp.viewInterior,
                          toggleWalls: bp.toggleWalls,
                          toggleCeilings: bp.toggleCeilings,
                          toggleDimensions: bp.toggleDimensions,
                          separateRooms: bp.separateRooms,
                        }}
                      />
                    </div>
                  ) : (

                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
                    <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300 flex items-center justify-between gap-2">
                      <span>{bp.reconstructedLabel}</span>
                      {compareMode === 'diff' && <span className="text-[10px] font-normal text-slate-500">{bp.diffLegend}</span>}
                    </div>
                    <svg
                      ref={svgRef}
                      data-testid="blueprint-editor-svg"
                      viewBox={`0 0 ${activeAnalysis.imageWidth} ${activeAnalysis.imageHeight}`}
                      onPointerDown={handleCanvasPointerDown}
                      onPointerMove={handleSvgPointerMove}
                      onPointerUp={handleSvgPointerUp}
                      onPointerLeave={handleSvgPointerUp}
                      className="w-full h-auto max-h-[52vh] block bg-white select-none cursor-crosshair touch-canvas"
                    >
                      {/* Background Layer: Enhanced Blueprint or Diff Highlight */}
                      {compareMode === 'diff' && diffDataUrl ? (
                        <image href={diffDataUrl} x={0} y={0} width={activeAnalysis.imageWidth} height={activeAnalysis.imageHeight} />
                      ) : (
                        activeItem.enhancedDataUrl && (
                          <image
                            href={activeItem.enhancedDataUrl}
                            x={0}
                            y={0}
                            width={activeAnalysis.imageWidth}
                            height={activeAnalysis.imageHeight}
                            opacity={compareMode === 'overlay' ? 1 - overlayOpacity * 0.45 : 0.25}
                          />
                        )
                      )}

                      {/* Ground Floor Ghost Guide for Multi-Floor Alignment */}
                      {showGhostGround && groundItem?.analysis &&
                        groundItem.analysis.walls.map((gw) => (
                          <line
                            key={`ghost_${gw.id}`}
                            x1={gw.x1}
                            y1={gw.y1}
                            x2={gw.x2}
                            y2={gw.y2}
                            stroke="#A855F7"
                            strokeWidth={6}
                            strokeDasharray="10 6"
                            strokeOpacity={0.55}
                          />
                        ))}

                      {/* Detected Room Polygons (clickable to inspect & label) */}
                      {showRooms &&
                        activeAnalysis.rooms.map((rm) => {
                          const areaM2 = rm.areaPx * activeCalib.metersPerPixel * activeCalib.metersPerPixel;
                          const polyPts = rm.polygon?.map((p) => `${p.x},${p.y}`).join(' ');
                          const isRoomSel = rm.id === selectedRoomId;
                          const roomFill = isRoomSel ? '#2563EB' : rm.kind === 'corridor' ? '#0EA5E9' : rm.kind === 'stair_hall' ? '#64748B' : '#10B981';
                          const roomStroke = isRoomSel ? '#1D4ED8' : rm.kind === 'corridor' ? '#0284C7' : rm.kind === 'stair_hall' ? '#334155' : '#059669';
                          return (
                            <g
                              key={rm.id}
                              className="cursor-pointer"
                              onPointerDown={(e) => {
                                if (tool === 'inspect') {
                                  e.stopPropagation();
                                  setSelectedRoomId(rm.id);
                                  setSelectedFeature(null);
                                }
                              }}
                            >
                              {polyPts ? (
                                <polygon
                                  points={polyPts}
                                  fill={roomFill}
                                  fillOpacity={isRoomSel ? 0.3 : 0.14}
                                  stroke={roomStroke}
                                  strokeWidth={isRoomSel ? 4 : 2}
                                  strokeDasharray={isRoomSel ? undefined : '6 4'}
                                />
                              ) : (
                                <rect
                                  x={rm.x}
                                  y={rm.y}
                                  width={rm.widthPx}
                                  height={rm.heightPx}
                                  fill={roomFill}
                                  fillOpacity={isRoomSel ? 0.3 : 0.14}
                                  stroke={roomStroke}
                                  strokeWidth={isRoomSel ? 4 : 2}
                                />
                              )}
                              <text
                                x={rm.x + rm.widthPx / 2}
                                y={rm.y + rm.heightPx / 2 - 4}
                                textAnchor="middle"
                                fontSize={Math.max(12, activeAnalysis.imageWidth * 0.017)}
                                fontWeight="700"
                                fill={isRoomSel ? '#1E3A8A' : '#065F46'}
                              >
                                {rm.label}
                              </text>
                              <text
                                x={rm.x + rm.widthPx / 2}
                                y={rm.y + rm.heightPx / 2 + Math.max(13, activeAnalysis.imageWidth * 0.018)}
                                textAnchor="middle"
                                fontSize={Math.max(11, activeAnalysis.imageWidth * 0.015)}
                                fontWeight="600"
                                fill={isRoomSel ? '#1D4ED8' : '#047857'}
                              >
                                {areaM2.toFixed(1)} m²
                              </text>
                            </g>
                          );
                        })}

                      {/* Detected Staircases */}
                      {showStairs &&
                        activeAnalysis.stairs.map((st) => {
                          const isSel = selectedFeature?.kind === 'stair' && selectedFeature.id === st.id;
                          return (
                            <g
                              key={st.id}
                              onPointerDown={(e) => {
                                if (tool === 'inspect') {
                                  e.stopPropagation();
                                  setSelectedFeature({ kind: 'stair', id: st.id });
                                }
                              }}
                              className="cursor-pointer"
                            >
                              <rect
                                x={st.x}
                                y={st.y}
                                width={st.widthPx}
                                height={st.heightPx}
                                fill={isSel ? '#EF4444' : '#64748B'}
                                fillOpacity={0.25}
                                stroke={isSel ? '#DC2626' : '#334155'}
                                strokeWidth={3}
                              />
                              <text x={st.x + st.widthPx / 2} y={st.y + st.heightPx / 2} textAnchor="middle" fontSize={14} fontWeight="700" fill="#1E293B">
                                STAIR ({st.stepsEstimate})
                              </text>
                            </g>
                          );
                        })}

                      {/* Detected Walls with Draggable Endpoint Handles */}
                      {showWalls &&
                        activeAnalysis.walls.map((w) => {
                          const isSel = selectedFeature?.kind === 'wall' && selectedFeature.id === w.id;
                          const color = isSel
                            ? '#EF4444'
                            : w.kind === 'external_wall'
                              ? '#1D4ED8'
                              : w.kind === 'structural_wall'
                                ? '#0F172A'
                                : '#475569';
                          return (
                            <g key={w.id}>
                              <line
                                x1={w.x1}
                                y1={w.y1}
                                x2={w.x2}
                                y2={w.y2}
                                stroke={color}
                                strokeWidth={Math.max(8, w.thicknessPx)}
                                strokeLinecap="square"
                                strokeOpacity={compareMode === 'overlay' ? overlayOpacity : 0.85}
                                onPointerDown={(e) => {
                                  if (tool === 'inspect') {
                                    e.stopPropagation();
                                    setSelectedFeature({ kind: 'wall', id: w.id });
                                  }
                                }}
                                className={tool === 'inspect' ? 'cursor-pointer' : ''}
                              />
                              {isSel && tool === 'inspect' && (
                                <>
                                  <circle
                                    cx={w.x1}
                                    cy={w.y1}
                                    r={11}
                                    fill="#FFFFFF"
                                    stroke="#DC2626"
                                    strokeWidth={3}
                                    className="cursor-grab"
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      draggingEndRef.current = { wallId: w.id, end: 1 };
                                    }}
                                  />
                                  <circle
                                    cx={w.x2}
                                    cy={w.y2}
                                    r={11}
                                    fill="#FFFFFF"
                                    stroke="#DC2626"
                                    strokeWidth={3}
                                    className="cursor-grab"
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      draggingEndRef.current = { wallId: w.id, end: 2 };
                                    }}
                                  />
                                </>
                              )}
                            </g>
                          );
                        })}

                      {/* Structural Columns */}
                      {showColumns &&
                        activeAnalysis.columns.map((col) => {
                          const isSel = selectedFeature?.kind === 'column' && selectedFeature.id === col.id;
                          return col.shape === 'round' ? (
                            <ellipse
                              key={col.id}
                              cx={col.x}
                              cy={col.y}
                              rx={col.widthPx / 2}
                              ry={col.heightPx / 2}
                              fill={isSel ? '#EF4444' : '#7C3AED'}
                              stroke="#1E1B4B"
                              strokeWidth={2}
                              onPointerDown={(e) => {
                                if (tool === 'inspect') {
                                  e.stopPropagation();
                                  setSelectedFeature({ kind: 'column', id: col.id });
                                }
                              }}
                              className="cursor-pointer"
                            />
                          ) : (
                            <rect
                              key={col.id}
                              x={col.x - col.widthPx / 2}
                              y={col.y - col.heightPx / 2}
                              width={col.widthPx}
                              height={col.heightPx}
                              fill={isSel ? '#EF4444' : '#7C3AED'}
                              stroke="#1E1B4B"
                              strokeWidth={2}
                              onPointerDown={(e) => {
                                if (tool === 'inspect') {
                                  e.stopPropagation();
                                  setSelectedFeature({ kind: 'column', id: col.id });
                                }
                              }}
                              className="cursor-pointer"
                            />
                          );
                        })}

                      {/* Doors & Windows */}
                      {showOpenings &&
                        activeAnalysis.openings.map((op) => {
                          const isSel = selectedFeature?.kind === 'opening' && selectedFeature.id === op.id;
                          const isWin = op.kind === 'window_standard' || op.kind === 'window_panoramic';
                          const w = op.orientation === 'h' ? op.widthPx : 14;
                          const h = op.orientation === 'v' ? op.widthPx : 14;
                          return (
                            <rect
                              key={op.id}
                              x={op.x - w / 2}
                              y={op.y - h / 2}
                              width={w}
                              height={h}
                              rx={2}
                              fill={isSel ? '#EF4444' : isWin ? '#06B6D4' : '#F59E0B'}
                              fillOpacity={0.92}
                              stroke="#0F172A"
                              strokeWidth={2}
                              onPointerDown={(e) => {
                                if (tool === 'inspect') {
                                  e.stopPropagation();
                                  setSelectedFeature({ kind: 'opening', id: op.id });
                                }
                              }}
                              className="cursor-pointer"
                            />
                          );
                        })}

                      {/* Detected Architectural Symbols & Fixtures */}
                      {showSymbols &&
                        (activeAnalysis.symbols || []).map((sym) => (
                          <g key={sym.id} className="pointer-events-none">
                            <rect
                              x={sym.x - sym.widthPx / 2}
                              y={sym.y - sym.heightPx / 2}
                              width={sym.widthPx}
                              height={sym.heightPx}
                              rx={3}
                              fill="#4F46E5"
                              fillOpacity={0.18}
                              stroke="#4338CA"
                              strokeWidth={2}
                              strokeDasharray="4 3"
                            />
                            <text
                              x={sym.x}
                              y={sym.y + 4}
                              textAnchor="middle"
                              fontSize={Math.max(9, activeAnalysis.imageWidth * 0.011)}
                              fontWeight="600"
                              fill="#312E81"
                            >
                              {sym.label}
                            </text>
                          </g>
                        ))}

                      {/* Draw Wall Start Marker */}
                      {firstPoint && <circle cx={firstPoint.x} cy={firstPoint.y} r={9} fill="#2563EB" stroke="#FFFFFF" strokeWidth={3} />}

                      {/* Highlighted Validation Issue Pin */}
                      {highlightedIssue && (
                        <circle
                          cx={highlightedIssue.x}
                          cy={highlightedIssue.y}
                          r={22}
                          fill="none"
                          stroke="#DC2626"
                          strokeWidth={5}
                          strokeDasharray="6 4"
                        />
                      )}

                      {/* Saved Calibration Reference Line (visible even outside calibrate tool) */}
                      {tool !== 'calibrate' && activeCalib.p1 && activeCalib.p2 && (
                        <g className="pointer-events-none" opacity={0.78}>
                          <line
                            x1={activeCalib.p1.x}
                            y1={activeCalib.p1.y}
                            x2={activeCalib.p2.x}
                            y2={activeCalib.p2.y}
                            stroke={activeCalib.distortionWarning ? '#DC2626' : '#2563EB'}
                            strokeWidth={3}
                            strokeDasharray="10 6"
                          />
                          <circle cx={activeCalib.p1.x} cy={activeCalib.p1.y} r={7} fill="#2563EB" stroke="#FFFFFF" strokeWidth={2} />
                          <circle cx={activeCalib.p2.x} cy={activeCalib.p2.y} r={7} fill="#2563EB" stroke="#FFFFFF" strokeWidth={2} />
                          <rect
                            x={(activeCalib.p1.x + activeCalib.p2.x) / 2 - 44}
                            y={(activeCalib.p1.y + activeCalib.p2.y) / 2 - 14}
                            width={88}
                            height={22}
                            rx={5}
                            fill="#0F172A"
                            fillOpacity={0.85}
                          />
                          <text
                            x={(activeCalib.p1.x + activeCalib.p2.x) / 2}
                            y={(activeCalib.p1.y + activeCalib.p2.y) / 2 + 1}
                            textAnchor="middle"
                            fontSize={12}
                            fontWeight="700"
                            fill="#FFFFFF"
                          >
                            {activeCalib.realDistance
                              ? `${activeCalib.realDistance} ${activeCalib.unit}`
                              : formatDistanceInUnit(
                                  Math.hypot(activeCalib.p2.x - activeCalib.p1.x, activeCalib.p2.y - activeCalib.p1.y) *
                                    activeCalib.metersPerPixel,
                                  activeCalib.unit,
                                )}
                          </text>
                        </g>
                      )}

                      {/* Active Interactive Calibration Line & Draggable Handles (P1 / P2) */}
                      {tool === 'calibrate' && calibPoints.length === 2 && (
                        <g>
                          <line
                            x1={calibPoints[0].x}
                            y1={calibPoints[0].y}
                            x2={calibPoints[1].x}
                            y2={calibPoints[1].y}
                            stroke="#2563EB"
                            strokeWidth={5}
                            strokeDasharray="10 6"
                          />
                          <rect
                            x={(calibPoints[0].x + calibPoints[1].x) / 2 - 58}
                            y={(calibPoints[0].y + calibPoints[1].y) / 2 - 18}
                            width={116}
                            height={26}
                            rx={6}
                            fill="#1D4ED8"
                            stroke="#FFFFFF"
                            strokeWidth={2}
                          />
                          <text
                            x={(calibPoints[0].x + calibPoints[1].x) / 2}
                            y={(calibPoints[0].y + calibPoints[1].y) / 2}
                            textAnchor="middle"
                            fontSize={13}
                            fontWeight="700"
                            fill="#FFFFFF"
                          >
                            {`${Math.round(calibDistPx)}px → ${calibRealDist || '?'} ${calibUnit}`}
                          </text>
                        </g>
                      )}
                      {tool === 'calibrate' &&
                        calibPoints.map((pt, i) => (
                          <g
                            key={i}
                            className="cursor-grab active:cursor-grabbing"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              draggingCalibIdxRef.current = i as 0 | 1;
                            }}
                          >
                            <circle cx={pt.x} cy={pt.y} r={16} fill="#EF4444" fillOpacity={0.22} />
                            <circle cx={pt.x} cy={pt.y} r={11} fill="#EF4444" stroke="#FFFFFF" strokeWidth={3} />
                            <text
                              x={pt.x}
                              y={pt.y + 4}
                              textAnchor="middle"
                              fontSize={12}
                              fontWeight="700"
                              fill="#FFFFFF"
                              className="pointer-events-none"
                            >
                              {i + 1}
                            </text>
                          </g>
                        ))}
                    </svg>
                    </div>
                  )}
                </div>

                {/* Selected Room Inspector Card (synced between 2D SVG and 3D Preview) */}
                {activeAnalysis.rooms.length > 0 && (
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {selectedRoom ? `${bp.roomDetailsTitle}: ${selectedRoom.label}` : bp.roomDetailsTitle}
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {activeAnalysis.rooms.map((rm) => (
                          <button
                            key={rm.id}
                            type="button"
                            onClick={() => setSelectedRoomId(rm.id)}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                              selectedRoomId === rm.id
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                            }`}
                          >
                            {rm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedRoom ? (
                      (() => {
                        const rwM = selectedRoom.widthPx * activeCalib.metersPerPixel;
                        const rdM = selectedRoom.heightPx * activeCalib.metersPerPixel;
                        const areaM2 = selectedRoom.areaPx * activeCalib.metersPerPixel * activeCalib.metersPerPixel;
                        const perimM = 2 * (rwM + rdM);
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 items-end">
                            <label className="sm:col-span-4 space-y-1">
                              <span className="text-[11px] text-slate-500">{bp.roomNameLabel}</span>
                              <input
                                type="text"
                                value={selectedRoom.label}
                                onChange={(e) =>
                                  updateActiveAnalysis((prev) => ({
                                    ...prev,
                                    rooms: prev.rooms.map((r) =>
                                      r.id === selectedRoom.id ? { ...r, label: e.target.value } : r,
                                    ),
                                  }))
                                }
                                className="w-full min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                              />
                            </label>
                            <label className="sm:col-span-3 space-y-1">
                              <span className="text-[11px] text-slate-500">{bp.roomTypeLabel}</span>
                              <select
                                value={selectedRoom.kind || 'room'}
                                onChange={(e) => {
                                  const nextKind = e.target.value as BlueprintRoomKind;
                                  const typeLabel = bp.roomTypes[nextKind];
                                  updateActiveAnalysis((prev) => ({
                                    ...prev,
                                    rooms: prev.rooms.map((r) =>
                                      r.id === selectedRoom.id ? { ...r, kind: nextKind, label: typeLabel } : r,
                                    ),
                                  }));
                                }}
                                className="w-full min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                              >
                                {(Object.keys(bp.roomTypes) as BlueprintRoomKind[]).map((k) => (
                                  <option key={k} value={k}>
                                    {bp.roomTypes[k]}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <div className="sm:col-span-5 grid grid-cols-3 gap-1.5 text-center">
                              <div className="rounded bg-slate-50 dark:bg-slate-800 p-1.5">
                                <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                  {formatDistanceInUnit(rwM, activeCalib.unit)} × {formatDistanceInUnit(rdM, activeCalib.unit)}
                                </p>
                                <p className="text-[10px] text-slate-500">{bp.roomSizeLabel}</p>
                              </div>
                              <div className="rounded bg-emerald-50 dark:bg-emerald-950/40 p-1.5">
                                <p className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                                  {areaM2.toFixed(1)} m²
                                </p>
                                <p className="text-[10px] text-slate-500">{bp.roomAreaLabel}</p>
                              </div>
                              <div className="rounded bg-blue-50 dark:bg-blue-950/40 p-1.5">
                                <p className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-300">
                                  {formatDistanceInUnit(perimM, activeCalib.unit)}
                                </p>
                                <p className="text-[10px] text-slate-500">{bp.roomPerimeterLabel}</p>
                              </div>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <p className="text-[11px] text-slate-500">{bp.roomClickHint}</p>
                    )}
                  </div>
                )}

                {/* BOTTOM: LIVE GENERATED 3D BUILDING PREVIEW (when not already shown side-by-side) */}
                {compareMode !== 'original_3d' && (
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{bp.live3dPreview}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatDistanceInUnit(footprintW, activeCalib.unit)} × {formatDistanceInUnit(footprintD, activeCalib.unit)}
                      </span>
                    </div>
                    <BlueprintPreview3D
                      elements={preview3DElements}
                      rooms={activeAnalysis.rooms}
                      walls={activeAnalysis.walls}
                      boundsPx={activeAnalysis.boundsPx}
                      metersPerPixel={activeCalib.metersPerPixel}
                      unit={activeCalib.unit}
                      selectedRoomId={selectedRoomId}
                      onSelectRoom={setSelectedRoomId}
                      heightClass="h-72 sm:h-80"
                      emptyLabel={bp.errNoWalls}
                      labels={{
                        viewOrbit: bp.viewOrbit,
                        viewTop: bp.viewTop,
                        viewFront: bp.viewFront,
                        viewBack: bp.viewBack,
                        viewLeft: bp.viewLeft,
                        viewRight: bp.viewRight,
                        viewSide: bp.viewSide,
                        viewInterior: bp.viewInterior,
                        toggleWalls: bp.toggleWalls,
                        toggleCeilings: bp.toggleCeilings,
                        toggleDimensions: bp.toggleDimensions,
                        separateRooms: bp.separateRooms,
                      }}
                    />
                  </div>
                )}
              </div>

              {/* RIGHT SIDEBAR: STATS, VALIDATION REPORT, PARAMETERS & CONFIRMATION */}
              <div className="xl:col-span-4 space-y-4">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">{bp.detectedSummary}</h2>
                    {activeCalib.calibrated && (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                        {bp.scaleCalibratedBadge}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded bg-blue-50 dark:bg-blue-950/40 p-2"><p className="text-sm font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">{activeAnalysis.walls.length}</p><p className="text-[10px]">{bp.wallsCount}</p></div>
                    <div className="rounded bg-amber-50 dark:bg-amber-950/40 p-2"><p className="text-sm font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">{doorsCount}</p><p className="text-[10px]">{bp.doorsCount}</p></div>
                    <div className="rounded bg-cyan-50 dark:bg-cyan-950/40 p-2"><p className="text-sm font-bold font-mono tabular-nums text-cyan-700 dark:text-cyan-300">{windowsCount}</p><p className="text-[10px]">{bp.windowsCount}</p></div>
                    <div className="rounded bg-purple-50 dark:bg-purple-950/40 p-2"><p className="text-sm font-bold font-mono tabular-nums text-purple-700 dark:text-purple-300">{activeAnalysis.columns.length}</p><p className="text-[10px]">{bp.columnsCount}</p></div>
                    <div className="rounded bg-slate-100 dark:bg-slate-800 p-2"><p className="text-sm font-bold font-mono tabular-nums">{activeAnalysis.stairs.length}</p><p className="text-[10px]">{bp.stairsCount}</p></div>
                    <div className="rounded bg-emerald-50 dark:bg-emerald-950/40 p-2"><p className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">{activeAnalysis.rooms.length}</p><p className="text-[10px]">{bp.roomsCount}</p></div>
                  </div>

                  {typeof activeAnalysis.filteredNoiseLines === 'number' && activeAnalysis.filteredNoiseLines > 0 && (
                    <p className="text-[11px] text-slate-500">
                      {bp.filteredThinLabel}: <strong className="font-mono tabular-nums">{activeAnalysis.filteredNoiseLines}</strong>
                    </p>
                  )}

                  {/* Printed PDF Dimensions */}
                  {activeItem.dimensions.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                      <p className="font-semibold text-[11px]">{bp.printedDimsFound} ({activeItem.dimensions.length})</p>
                      <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                        {activeItem.dimensions.slice(0, 12).map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setTool('calibrate');
                              setCalibRealDist(String(d.text.replace(/[^\d.]/g, '') || d.valueMeters.toFixed(2)));
                              setCalibUnit(d.unit);
                            }}
                            className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px] hover:border-blue-500"
                          >
                            {d.text}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Sensitivity Re-analyze */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex justify-between">
                      <span>{bp.sensitivityLabel}</span>
                      <span className="font-mono tabular-nums">{activeItem.sensitivity}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input type="range" min={-40} max={40} step={4} value={activeItem.sensitivity} onChange={(e) => updateItem(activeItem.id, { sensitivity: Number(e.target.value) })} className="flex-1" />
                      <button type="button" onClick={() => void runAnalysis(activeItem.sensitivity)} className="min-h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 font-medium flex items-center gap-1 whitespace-nowrap">
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{bp.reAnalyzeBtn}</span>
                      </button>
                    </div>
                  </div>

                  {/* Floor Height, Thickness & Optional Slab/Foundation */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-1">
                        <span className="block truncate">{bp.wallHeightLabel}</span>
                        <input type="number" step="0.1" min="2" max="6" value={activeItem.floorHeightM} onChange={(e) => updateItem(activeItem.id, { floorHeightM: Math.max(2, Number(e.target.value) || 3) })} className="w-full min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums" />
                      </label>
                      <label className="space-y-1">
                        <span className="block truncate">{bp.extWallLabel}</span>
                        <input type="number" step="0.05" min="0.1" max="0.6" value={extThickness} onChange={(e) => setExtThickness(Math.max(0.1, Number(e.target.value) || 0.25))} className="w-full min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums" />
                      </label>
                      <label className="space-y-1">
                        <span className="block truncate">{bp.intWallLabel}</span>
                        <input type="number" step="0.05" min="0.08" max="0.4" value={intThickness} onChange={(e) => setIntThickness(Math.max(0.08, Number(e.target.value) || 0.15))} className="w-full min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums" />
                      </label>
                    </div>

                    {items.length > 1 && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="block truncate">{bp.floorAlignX}</span>
                          <input type="number" step="0.1" value={activeItem.offsetX} onChange={(e) => updateItem(activeItem.id, { offsetX: Number(e.target.value) || 0 })} className="w-full min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums" />
                        </label>
                        <label className="space-y-1">
                          <span className="block truncate">{bp.floorAlignZ}</span>
                          <input type="number" step="0.1" value={activeItem.offsetZ} onChange={(e) => updateItem(activeItem.id, { offsetZ: Number(e.target.value) || 0 })} className="w-full min-h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono tabular-nums" />
                        </label>
                      </div>
                    )}

                    <label className="flex items-center justify-between cursor-pointer">
                      <span>{bp.useMeasuredThick}</span>
                      <input type="checkbox" checked={activeItem.useMeasuredThickness} onChange={(e) => updateItem(activeItem.id, { useMeasuredThickness: e.target.checked })} className="w-4 h-4 accent-blue-600" />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>{bp.includeSlab}</span>
                      <input type="checkbox" checked={activeItem.includeSlab} onChange={(e) => updateItem(activeItem.id, { includeSlab: e.target.checked })} className="w-4 h-4 accent-blue-600" />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>{bp.includeFoundations}</span>
                      <input type="checkbox" checked={activeItem.includeFoundations} onChange={(e) => updateItem(activeItem.id, { includeFoundations: e.target.checked })} className="w-4 h-4 accent-blue-600" />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>{bp.includeCeiling}</span>
                      <input type="checkbox" data-testid="include-ceiling-checkbox" checked={activeItem.includeCeiling} onChange={(e) => updateItem(activeItem.id, { includeCeiling: e.target.checked })} className="w-4 h-4 accent-blue-600" />
                    </label>
                  </div>
                </div>

                {/* Calibration Status, Accuracy, Distortion & Adjust Controls */}
                <CalibrationPanel
                  calibration={activeCalib}
                  language={language}
                  hasPrintedDimensions={
                    activeAnalysis.dimensions.length > 0 ||
                    Boolean(activeAnalysis.aiEstimatedBuildingWidthM || activeAnalysis.aiEstimatedBuildingDepthM) ||
                    activeAnalysis.rooms.some((r) => r.printedWidthM || r.printedDepthM)
                  }
                  isCalibratingTool={tool === 'calibrate'}
                  onStartManualEdit={handleStartManualCalibration}
                  onRunAutoCalibrate={handleRunAutoCalibrate}
                  onResetCalibration={handleResetCalibration}
                />

                {/* Phase 4: Smart Model vs Blueprint Comparison Card */}
                {activeAnalysis.comparison && (
                  <BlueprintComparisonCard
                    comparison={activeAnalysis.comparison}
                    language={language}
                    onFocusPoint={(x, y) => {
                      setHighlightedIssue({ x, y });
                      setCompareMode('side_by_side');
                    }}
                  />
                )}

                {/* Phase 2: Digital Plan Map JSON Viewer & Export */}
                {activeAnalysis.digitalMap && (
                  <DigitalPlanMapPanel
                    digitalMap={activeAnalysis.digitalMap}
                    projectName={projectName || activeItem.name}
                    language={language}
                  />
                )}

                {/* Automatic Error Detection & Validation Panel */}
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                  <h3 className="text-sm font-semibold flex items-center justify-between">
                    <span>{bp.validationTitle}</span>
                    <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{validationIssues.length}</span>
                  </h3>
                  {validationIssues.length === 0 ? (
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{bp.noIssues}</span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto studio-scroll pe-1">
                      {validationIssues.map((iss) => {
                        const Icon = iss.severity === 'error' ? AlertCircle : iss.severity === 'warning' ? AlertTriangle : Info;
                        const cls =
                          iss.severity === 'error'
                            ? 'border-red-200 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                            : iss.severity === 'warning'
                              ? 'border-amber-200 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                              : 'border-slate-200 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
                        return (
                          <button
                            key={iss.id}
                            type="button"
                            onClick={() => {
                              if (typeof iss.x === 'number' && typeof iss.y === 'number') {
                                setHighlightedIssue({ x: iss.x, y: iss.y });
                              }
                              if (iss.code === 'uncalibrated_scale') setTool('calibrate');
                            }}
                            className={`w-full text-start p-2 rounded border flex items-start gap-2 ${cls}`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{iss.detail}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Mandatory Review Gate & Convert / Sync Action */}
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConvertTarget('new')}
                      className={`min-h-9 rounded-md border font-medium ${convertTarget === 'new' ? 'bg-slate-900 dark:bg-blue-600 text-white border-transparent' : 'border-slate-300 dark:border-slate-700'}`}
                    >
                      {bp.createAsNew}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConvertTarget('current')}
                      className={`min-h-9 rounded-md border font-medium ${convertTarget === 'current' ? 'bg-slate-900 dark:bg-blue-600 text-white border-transparent' : 'border-slate-300 dark:border-slate-700'}`}
                    >
                      {activeItem.savedBlueprintId ? bp.syncToProject : bp.addToCurrent}
                    </button>
                  </div>
                  {convertTarget === 'new' && (
                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      placeholder={t.newProject.projectName}
                      className="w-full min-h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  )}
                  {/* Pre-3D Verification Checklist */}
                  {(() => {
                    const hasWalls = activeAnalysis.walls.length > 0;
                    const scaleOk = !blockingScaleError;
                    const scaleWarnings = activeCalib.consistencyWarnings || [];
                    const hasScaleWarnings = Boolean(activeCalib.distortionWarning) || scaleWarnings.length > 0;
                    const pendingUncertain = (activeAnalysis.uncertainItems || []).filter(
                      (u) => !u.dismissed && !u.confirmed,
                    ).length;
                    const errorIssues = validationIssues.filter((i) => i.severity === 'error').length;
                    const canConvert =
                      hasWalls &&
                      scaleOk &&
                      reviewConfirmed &&
                      errorIssues === 0 &&
                      (!hasScaleWarnings || scaleWarningAccepted);

                    return (
                      <>
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-2.5 space-y-1 text-[11px]">
                          <p className="font-semibold text-slate-700 dark:text-slate-200">
                            {language === 'ar' ? 'التحقق قبل التحويل إلى 3D:' : 'Pre-3D Verification:'}
                          </p>
                          <div className={`flex items-center gap-1.5 ${hasWalls ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                            {hasWalls ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
                            <span>
                              {language === 'ar'
                                ? hasWalls
                                  ? `تم التحقق من ${activeAnalysis.walls.length} جدار و${activeAnalysis.rooms.length} غرف`
                                  : 'لا توجد جدران مكتشفة بعد'
                                : hasWalls
                                  ? `${activeAnalysis.walls.length} walls & ${activeAnalysis.rooms.length} rooms detected`
                                  : 'No walls detected yet'}
                            </span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${scaleOk && !hasScaleWarnings ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                            {scaleOk && !hasScaleWarnings ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                            <span>
                              {language === 'ar'
                                ? scaleOk
                                  ? `مقياس الرسم معتمد (${formatScaleFactorLabel(activeCalib.metersPerPixel, activeCalib.unit)})`
                                  : 'يرجى معايرة مقياس الرسم بنقطتين قبل التحويل'
                                : scaleOk
                                  ? `Scale calibrated (${formatScaleFactorLabel(activeCalib.metersPerPixel, activeCalib.unit)})`
                                  : 'Please calibrate scale with 2 points first'}
                            </span>
                          </div>
                          {hasScaleWarnings && (
                            <div className="rounded bg-amber-100/80 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 p-2 space-y-1 text-amber-900 dark:text-amber-200">
                              <p className="font-semibold flex items-center gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                {language === 'ar'
                                  ? 'تحذير: عدم تناسق أو تشوّه في الأبعاد'
                                  : 'Warning: Inconsistent or distorted dimensions'}
                              </p>
                              <p className="text-[10px]">{scaleWarnings[0]}</p>
                            </div>
                          )}
                          {pendingUncertain > 0 && (
                            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {language === 'ar'
                                  ? `${pendingUncertain} عنصر غير مؤكد بانتظار المراجعة في تقرير الفحص`
                                  : `${pendingUncertain} uncertain item(s) pending confirmation in scan report`}
                              </span>
                            </div>
                          )}
                          {errorIssues > 0 && (
                            <div className="flex items-center gap-1.5 text-red-600 dark:text-red-400">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {language === 'ar'
                                  ? `يوجد ${errorIssues} خطأ هندسي يجب إصلاحه قبل التحويل`
                                  : `${errorIssues} validation error(s) must be resolved first`}
                              </span>
                            </div>
                          )}
                        </div>

                        {hasScaleWarnings && (
                          <label className="flex items-start gap-2 cursor-pointer text-[11px] font-medium text-amber-800 dark:text-amber-300">
                            <input
                              type="checkbox"
                              checked={scaleWarningAccepted}
                              onChange={(e) => setScaleWarningAccepted(e.target.checked)}
                              data-testid="blueprint-accept-scale-warning-checkbox"
                              className="w-4 h-4 mt-0.5 accent-amber-600 shrink-0"
                            />
                            <span>
                              {language === 'ar'
                                ? 'أؤكد مراجعة تحذير تناسق الأبعاد وأرغب بالمتابعة إلى 3D.'
                                : 'I acknowledge the dimension warning and want to continue to 3D.'}
                            </span>
                          </label>
                        )}

                        <label className="flex items-start gap-2 cursor-pointer text-[11px] font-medium text-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={reviewConfirmed}
                            onChange={(e) => setReviewConfirmed(e.target.checked)}
                            data-testid="blueprint-confirm-review-checkbox"
                            className="w-4 h-4 mt-0.5 accent-blue-600 shrink-0"
                          />
                          <span>{bp.confirmReviewCheck}</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleConvertTo3D}
                          disabled={!canConvert}
                          data-testid="blueprint-convert-btn"
                          className="w-full min-h-12 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                        >
                          <Sparkles className="w-4 h-4 shrink-0" />
                          <span>{activeItem.savedBlueprintId && convertTarget === 'current' ? bp.syncToProject : bp.convertBtn}</span>
                        </button>
                      </>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="w-full min-h-9 px-3 rounded-md border border-slate-300 dark:border-slate-700 font-medium flex items-center justify-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                    <span>{bp.backToEdit}</span>
                  </button>

                  {/* Direct 3D Export & Original Blueprint Download */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        disabled={preview3DElements.length === 0}
                        onClick={() => void exportElementsToGLB(preview3DElements, projectName || activeItem.name)}
                        className="min-h-8 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px] font-semibold hover:border-blue-500 disabled:opacity-40"
                      >
                        GLB
                      </button>
                      <button
                        type="button"
                        disabled={preview3DElements.length === 0}
                        onClick={() => void exportElementsToGLTF(preview3DElements, projectName || activeItem.name)}
                        className="min-h-8 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px] font-semibold hover:border-blue-500 disabled:opacity-40"
                      >
                        GLTF
                      </button>
                      <button
                        type="button"
                        disabled={preview3DElements.length === 0}
                        onClick={() => exportElementsToOBJ(preview3DElements, projectName || activeItem.name)}
                        className="min-h-8 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px] font-semibold hover:border-blue-500 disabled:opacity-40"
                      >
                        OBJ
                      </button>
                      <button
                        type="button"
                        data-testid="bp-export-stl-btn"
                        disabled={preview3DElements.length === 0}
                        onClick={() => exportElementsToSTL(preview3DElements, projectName || activeItem.name)}
                        className="min-h-8 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px] font-semibold hover:border-blue-500 disabled:opacity-40"
                      >
                        STL
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadBlueprintAsset(activeItem.originalDataUrl, `${(activeItem.name || 'blueprint').replace(/\s+/g, '_')}.png`)}
                      className="w-full min-h-8 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium flex items-center justify-center gap-1 hover:border-blue-500"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{bp.downloadOriginal}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
