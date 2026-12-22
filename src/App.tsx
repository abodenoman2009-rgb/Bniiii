import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Compass,
  Download,
  FileText,
  Grid3x3,
  Images,
  Magnet,
  PanelLeft,
  Upload,
} from 'lucide-react';
import { BlueprintImportView } from './components/BlueprintImportView';
import { ConfirmModal } from './components/ConfirmModal';
import { EditorBottomDock } from './components/EditorBottomDock';
import { EditorSidebar, type SidebarTab } from './components/EditorSidebar';
import { GalleryView } from './components/GalleryView';
import { GuidedWizard } from './components/GuidedWizard';
import { HeaderNav } from './components/HeaderNav';
import { HomeView } from './components/HomeView';
import { MaterialsView } from './components/MaterialsView';
import { NewProjectView } from './components/NewProjectView';
import { QuantitiesView } from './components/QuantitiesView';
import { SettingsView } from './components/SettingsView';
import { TemplatesView } from './components/TemplatesView';
import { ComponentsView } from './components/ComponentsView';
import { Viewport2D } from './components/Viewport2D';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import { DEFAULT_PRICES, getComponentSpec } from './data/catalog';
import { getTranslations } from './data/i18n';
import {
  downloadBlueprintAsset,
  exportElementsToGLB,
  exportElementsToGLTF,
  exportElementsToOBJ,
  exportElementsToSTL,
  exportFloorPlanPDF,
  importModelFileToElements,
} from './engine/exporters';
import {
  computeSmartPlacement,
  createHistory,
  duplicateFloorElements,
  makeId,
  pushHistory,
  redoHistory,
  undoHistory,
} from './engine/geometryMath';
import { syncBlueprintIntoElements } from './engine/blueprintAnalyzer';
import { calculateQuantities } from './engine/quantities';
import { getTemplateById } from './engine/templates';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  appendRecoveryVersion,
  createProjectFromTemplate,
  createSeedProjects,
  loadActiveProjectId,
  loadProjects,
  loadSettings,
  saveActiveProjectId,
  saveProjects,
  saveSettings,
} from './utils/storage';
import type {
  AppSection,
  BlueprintAsset,
  BlueprintFloorPlan,
  BuildingElement,
  CameraPreset,
  ElementType,
  FloorLevel,
  LandConfig,
  MaterialId,
  MaterialPrices,
  Project,
  ProjectSnapshotVersion,
  StudioSettings,
  TransformTool,
  ViewMode,
} from './types/studio';

interface SceneState {
  elements: BuildingElement[];
  floors: FloorLevel[];
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [settings, setSettings] = useState<StudioSettings>(() => loadSettings());
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    const saved = loadActiveProjectId();
    const list = loadProjects();
    return list.some((p) => p.id === saved) ? (saved as string) : list[0].id;
  });

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId],
  );

  // Respect ?autostart=1 to jump directly to the 3D Editor
  const [section, setSection] = useState<AppSection>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      return 'editor';
    }
    return 'home';
  });

  const [history, setHistory] = useState(() =>
    createHistory<SceneState>({
      elements: activeProject.elements,
      floors: activeProject.floors,
    }),
  );

  const [activeFloorId, setActiveFloorId] = useState<string>(() => activeProject.floors[0]?.id || 'fl_0');
  const [viewMode, setViewMode] = useState<ViewMode>('3d');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('perspective');
  const [isWalkthrough, setIsWalkthrough] = useState(false);
  const [tool, setTool] = useState<TransformTool>('move');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<BuildingElement[]>([]);
  const [pendingPlacementType, setPendingPlacementType] = useState<ElementType | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true,
  );
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('add');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingBlueprintFiles, setPendingBlueprintFiles] = useState<File[] | null>(null);

  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const editCounterRef = useRef(0);
  const t = getTranslations(settings.language);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Apply RTL/LTR language and Light/Dark theme to <html>
  useEffect(() => {
    document.documentElement.lang = settings.language;
    document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    saveSettings(settings);
  }, [settings]);

  // Persist projects automatically to localStorage
  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveActiveProjectId(activeProjectId);
  }, [activeProjectId]);

  // Sync current history scene back into active project record
  const commitScene = useCallback(
    (next: SceneState, recordHistory = true, versionLabel?: string) => {
      setHistory((prev) =>
        recordHistory
          ? pushHistory(prev, next)
          : { ...prev, present: next },
      );

      editCounterRef.current += 1;
      const shouldSnapshot = Boolean(versionLabel) || editCounterRef.current % 10 === 0;

      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProjectId) return p;
          const updated: Project = {
            ...p,
            elements: next.elements,
            floors: next.floors,
            updatedAt: new Date().toISOString(),
          };
          return shouldSnapshot
            ? appendRecoveryVersion(updated, versionLabel || 'Auto-save')
            : updated;
        }),
      );
    },
    [activeProjectId],
  );

  // Switch active project cleanly
  const openProject = useCallback(
    (projectId: string, listOverride?: Project[]) => {
      const list = listOverride || projects;
      const target = list.find((p) => p.id === projectId);
      if (!target) return;
      setActiveProjectId(target.id);
      setHistory(
        createHistory<SceneState>({
          elements: target.elements,
          floors: target.floors,
        }),
      );
      setActiveFloorId(target.floors[0]?.id || 'fl_0');
      setSelectedIds([]);
      setPendingPlacementType(null);
      setSection('editor');
      setViewMode('3d');
      setCameraPreset('perspective');
      setIsWalkthrough(false);
    },
    [projects],
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      const undone = undoHistory(prev);
      setProjects((ps) =>
        ps.map((p) =>
          p.id === activeProjectId
            ? { ...p, elements: undone.present.elements, floors: undone.present.floors, updatedAt: new Date().toISOString() }
            : p,
        ),
      );
      return undone;
    });
  }, [activeProjectId]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      const redone = redoHistory(prev);
      setProjects((ps) =>
        ps.map((p) =>
          p.id === activeProjectId
            ? { ...p, elements: redone.present.elements, floors: redone.present.floors, updatedAt: new Date().toISOString() }
            : p,
        ),
      );
      return redone;
    });
  }, [activeProjectId]);

  const updateElement = useCallback(
    (id: string, patch: Partial<BuildingElement>, recordHistory = true) => {
      const nextElements = history.present.elements.map((el) =>
        el.id === id ? { ...el, ...patch } : el,
      );
      commitScene({ ...history.present, elements: nextElements }, recordHistory);
    },
    [history.present, commitScene],
  );

  const placeElement = useCallback(
    (type: ElementType, position?: { x: number; y: number; z: number }) => {
      const spec = getComponentSpec(type);
      const fl =
        history.present.floors.find((f) => f.id === activeFloorId) ||
        history.present.floors[0];
      const computedPos =
        position ||
        computeSmartPlacement(
          {
            x: (Math.random() - 0.5) * 2.5,
            y: fl.elevation,
            z: (Math.random() - 0.5) * 2.5,
          },
          type,
          spec.category,
          fl,
          history.present.elements,
          settings.snapSize,
          settings.snapEnabled,
          settings.autoAlignWalls,
        );

      const newEl: BuildingElement = {
        id: makeId('el'),
        type,
        category: spec.category,
        name: settings.language === 'ar' ? spec.nameAr : spec.nameEn,
        floorId: fl.id,
        position: computedPos,
        rotation: { x: 0, y: 0, z: 0 },
        dimensions: { ...spec.defaultDimensions },
        materialId: spec.defaultMaterial,
      };
      commitScene(
        {
          ...history.present,
          elements: [...history.present.elements, newEl],
        },
        true,
      );
      setSelectedIds([newEl.id]);
      setPendingPlacementType(null);
      if (sidebarOpen) setSidebarTab('properties');
    },
    [history.present, activeFloorId, settings, commitScene, sidebarOpen],
  );

  const duplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const clones: BuildingElement[] = [];
    for (const id of selectedIds) {
      const orig = history.present.elements.find((e) => e.id === id);
      if (!orig) continue;
      clones.push({
        ...orig,
        id: makeId('el'),
        name: `${orig.name} Copy`,
        position: {
          x: orig.position.x + 1.0,
          y: orig.position.y,
          z: orig.position.z + 1.0,
        },
        rotation: { ...orig.rotation },
        dimensions: { ...orig.dimensions },
        locked: false,
      });
    }
    if (clones.length > 0) {
      commitScene(
        { ...history.present, elements: [...history.present.elements, ...clones] },
        true,
      );
      setSelectedIds(clones.map((c) => c.id));
    }
  }, [selectedIds, history.present, commitScene]);

  const performDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const toRemove = new Set(selectedIds);
    const nextElements = history.present.elements.filter((e) => !toRemove.has(e.id));
    commitScene({ ...history.present, elements: nextElements }, true);
    setSelectedIds([]);
    setConfirmDeleteOpen(false);
  }, [selectedIds, history.present, commitScene]);

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && section === 'editor') {
        e.preventDefault();
        duplicateSelected();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && section === 'editor') {
        const copied = history.present.elements.filter((el) => selectedIds.includes(el.id));
        if (copied.length > 0) setClipboard(copied);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && section === 'editor') {
        if (clipboard.length > 0) {
          const pasted = clipboard.map((orig) => ({
            ...orig,
            id: makeId('el'),
            position: { x: orig.position.x + 1, y: orig.position.y, z: orig.position.z + 1 },
          }));
          commitScene({ ...history.present, elements: [...history.present.elements, ...pasted] }, true);
          setSelectedIds(pasted.map((p) => p.id));
        }
      } else if (e.key === 'Delete' && section === 'editor' && selectedIds.length > 0) {
        setConfirmDeleteOpen(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo, duplicateSelected, section, selectedIds, clipboard, history.present, commitScene]);

  // Floor management
  const handleAddFloor = () => {
    const fls = history.present.floors;
    const maxIdx = fls.reduce((a, f) => Math.max(a, f.index), 0);
    const topElev = fls.reduce((a, f) => Math.max(a, f.elevation + f.height), 0);
    const newFl: FloorLevel = {
      id: makeId('fl'),
      index: maxIdx + 1,
      name: `Floor ${maxIdx + 1}`,
      elevation: Math.round(topElev * 100) / 100,
      height: 3.2,
      visible: true,
    };
    commitScene({ ...history.present, floors: [...fls, newFl] }, true, 'Added floor');
    setActiveFloorId(newFl.id);
  };

  const handleDuplicateFloor = () => {
    const source =
      history.present.floors.find((f) => f.id === activeFloorId) ||
      history.present.floors[0];
    const { newFloor, clonedElements } = duplicateFloorElements(
      source,
      history.present.floors,
      history.present.elements,
    );
    commitScene(
      {
        floors: [...history.present.floors, newFloor],
        elements: [...history.present.elements, ...clonedElements],
      },
      true,
      'Duplicated floor',
    );
    setActiveFloorId(newFloor.id);
  };

  // Guided Wizard auto-build step helpers
  const handleWizardAutoBuild = (step: number) => {
    const fl0 = history.present.floors[0];
    const cur = [...history.present.elements];
    const add = (
      type: ElementType,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      ry = 0,
    ) => {
      const spec = getComponentSpec(type);
      cur.push({
        id: makeId('wiz'),
        type,
        category: spec.category,
        name: spec.nameEn,
        floorId: fl0.id,
        position: { x, y, z },
        rotation: { x: 0, y: ry, z: 0 },
        dimensions: { width: w, height: h, depth: d },
        materialId: spec.defaultMaterial,
      });
    };

    if (step === 2) {
      // Raft foundation
      add('raft_foundation', 0, 0, 0, 10.6, 0.4, 8.6);
    } else if (step === 3) {
      // 6 perimeter columns
      for (const x of [-4.8, 0, 4.8]) {
        for (const z of [-3.8, 3.8]) {
          add('concrete_column', x, 0.4, z, 0.35, 3.2, 0.35);
        }
      }
    } else if (step === 4) {
      // Connecting beams
      add('concrete_beam', 0, 3.15, -3.8, 9.8, 0.45, 0.3);
      add('concrete_beam', 0, 3.15, 3.8, 9.8, 0.45, 0.3);
      add('concrete_beam', -4.8, 3.15, 0, 7.8, 0.45, 0.3, Math.PI / 2);
      add('concrete_beam', 4.8, 3.15, 0, 7.8, 0.45, 0.3, Math.PI / 2);
    } else if (step === 5) {
      // Exterior walls
      add('external_wall', 0, 0.4, 3.8, 9.8, 3.2, 0.25);
      add('external_wall', 0, 0.4, -3.8, 9.8, 3.2, 0.25);
      add('external_wall', -4.8, 0.4, 0, 7.8, 3.2, 0.25, Math.PI / 2);
      add('external_wall', 4.8, 0.4, 0, 7.8, 3.2, 0.25, Math.PI / 2);
    } else if (step === 6) {
      // Slab + gable roof
      add('concrete_slab', 0, 3.6, 0, 10.2, 0.22, 8.2);
      add('gable_roof', 0, 3.82, 0, 10.8, 2.0, 8.8);
    } else if (step === 7) {
      // Door + windows
      add('double_door', 0, 0.4, 3.92, 1.8, 2.35, 0.3);
      add('window_standard', -2.8, 1.3, 3.92, 1.6, 1.35, 0.28);
      add('window_standard', 2.8, 1.3, 3.92, 1.6, 1.35, 0.28);
      add('window_standard', 0, 1.3, -3.92, 2.0, 1.35, 0.28);
    }

    commitScene({ ...history.present, elements: cur }, true, `Wizard step ${step + 1}`);
    showToast(language === 'ar' ? 'تمت إضافة عناصر الخطوة بنجاح' : 'Step components placed');
  };

  const language = settings.language;

  // Create new project handler
  const handleCreateNewProject = (cfg: {
    name: string;
    description: string;
    landWidth: number;
    landDepth: number;
    floorCount: number;
    floorHeight: number;
    templateId: string;
  }) => {
    let proj: Project;
    if (cfg.templateId !== 'blank' && cfg.templateId !== 'guided') {
      proj = createProjectFromTemplate(cfg.templateId, cfg.name);
      proj.description = cfg.description || proj.description;
      proj.land.width = cfg.landWidth;
      proj.land.depth = cfg.landDepth;
    } else {
      const floors: FloorLevel[] = Array.from({ length: cfg.floorCount }, (_, i) => ({
        id: `fl_${i}`,
        index: i,
        name: i === 0 ? 'Ground Floor' : `Floor ${i}`,
        elevation: Math.round(i * cfg.floorHeight * 100) / 100,
        height: cfg.floorHeight,
        visible: true,
      }));
      proj = {
        id: makeId('proj'),
        name: cfg.name,
        description: cfg.description,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        land: { width: cfg.landWidth, depth: cfg.landDepth, showBoundary: true },
        floors,
        elements: [],
        prices: { ...DEFAULT_PRICES },
        versions: [],
      };
    }
    const nextList = [proj, ...projects];
    setProjects(nextList);
    openProject(proj.id, nextList);
    if (cfg.templateId === 'guided') {
      setWizardOpen(true);
      setWizardStep(2);
    }
  };

  const handleOpenTemplate = (templateId: string) => {
    const proj = createProjectFromTemplate(templateId);
    const nextList = [proj, ...projects];
    setProjects(nextList);
    openProject(proj.id, nextList);
    showToast(language === 'ar' ? 'تم تحميل القالب القابل للتعديل' : 'Editable 3D template loaded');
  };

  const handleInsertTemplateIntoCurrent = (templateId: string) => {
    const tpl = getTemplateById(templateId);
    if (!tpl) return;
    const built = tpl.build();
    const offset = Math.max(12, activeProject.land.width * 0.6);
    const shifted = built.elements.map((el) => ({
      ...el,
      id: makeId('ins'),
      floorId: history.present.floors[0]?.id || 'fl_0',
      position: { x: el.position.x + offset, y: el.position.y, z: el.position.z },
    }));
    commitScene(
      { ...history.present, elements: [...history.present.elements, ...shifted] },
      true,
      `Inserted ${tpl.nameEn}`,
    );
    setSection('editor');
    showToast(language === 'ar' ? 'تم إدراج القالب في المشهد' : 'Template inserted into scene');
  };

  const handleCaptureSnapshot = () => {
    const dataUrl = viewportRef.current?.captureSnapshot();
    if (dataUrl) {
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProjectId ? { ...p, thumbnailDataUrl: dataUrl } : p)),
      );
      showToast(language === 'ar' ? 'تم حفظ لقطة المشروع' : 'Project snapshot saved');
    }
    return dataUrl;
  };

  const handleImport3DFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await importModelFileToElements(file, activeFloorId);
      if (imported.length === 0) {
        showToast('No mesh geometry found in file.');
        return;
      }
      commitScene(
        { ...history.present, elements: [...history.present.elements, ...imported] },
        true,
        `Imported ${file.name}`,
      );
      showToast(`Imported ${imported.length} part(s) from ${file.name}`);
    } catch {
      showToast('Failed to import 3D file. Supported: .glb, .gltf, .obj');
    } finally {
      e.target.value = '';
    }
  };

  const handleUpdatePrices = (prices: MaterialPrices) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProjectId ? { ...p, prices } : p)),
    );
  };

  const handleApplyMaterialToSelected = (matId: MaterialId) => {
    if (selectedIds.length === 0) return;
    const nextEls = history.present.elements.map((e) =>
      selectedIds.includes(e.id) ? { ...e, materialId: matId, colorOverride: undefined } : e,
    );
    commitScene({ ...history.present, elements: nextEls }, true);
    showToast(language === 'ar' ? 'تم تطبيق المادة' : 'Material applied');
  };

  const handleRestoreVersion = (projectId: string, version: ProjectSnapshotVersion) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              elements: JSON.parse(JSON.stringify(version.elements)),
              floors: JSON.parse(JSON.stringify(version.floors)),
              land: { ...version.land },
              updatedAt: new Date().toISOString(),
            }
          : p,
      ),
    );
    if (projectId === activeProjectId) {
      setHistory(
        createHistory<SceneState>({
          elements: JSON.parse(JSON.stringify(version.elements)),
          floors: JSON.parse(JSON.stringify(version.floors)),
        }),
      );
    }
    showToast(language === 'ar' ? 'تمت استعادة النسخة السابقة' : 'Previous version restored');
  };

  const handleResetAllData = () => {
    const seeds = createSeedProjects();
    setProjects(seeds);
    openProject(seeds[0].id, seeds);
    showToast(language === 'ar' ? 'تمت إعادة ضبط المشاريع' : 'Demo projects restored');
  };

  const handleCreateProjectFromBlueprint = (payload: {
    name: string;
    elements: BuildingElement[];
    land: LandConfig;
    floors: FloorLevel[];
    blueprintAsset: BlueprintAsset;
    blueprintPlans: BlueprintFloorPlan[];
  }) => {
    const proj: Project = {
      id: makeId('proj'),
      name: payload.name,
      description:
        language === 'ar'
          ? `مبنى مستورد من مخطط: ${payload.blueprintAsset.name}`
          : `Building generated from blueprint: ${payload.blueprintAsset.name}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      land: payload.land,
      floors: payload.floors,
      elements: payload.elements,
      prices: { ...DEFAULT_PRICES },
      versions: [],
      blueprints: [payload.blueprintAsset],
      blueprintPlans: payload.blueprintPlans,
    };
    const nextList = [proj, ...projects];
    setProjects(nextList);
    openProject(proj.id, nextList);
    showToast(t.blueprint.convertedToast);
  };

  const handleAddBlueprintToCurrent = (payload: {
    elements: BuildingElement[];
    blueprintAsset: BlueprintAsset;
    blueprintPlans: BlueprintFloorPlan[];
    syncSourceId?: string;
  }) => {
    const nextElements = payload.syncSourceId
      ? syncBlueprintIntoElements(history.present.elements, payload.elements, payload.syncSourceId)
      : [...history.present.elements, ...payload.elements];

    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== activeProjectId) return p;
        const keptBlueprints = payload.syncSourceId
          ? (p.blueprints || []).filter((b) => b.id !== payload.syncSourceId)
          : p.blueprints || [];
        const keptPlans = payload.syncSourceId
          ? (p.blueprintPlans || []).filter((pl) => pl.blueprintId !== payload.syncSourceId)
          : p.blueprintPlans || [];
        return {
          ...p,
          blueprints: [payload.blueprintAsset, ...keptBlueprints],
          blueprintPlans: [...payload.blueprintPlans, ...keptPlans],
          updatedAt: new Date().toISOString(),
        };
      }),
    );
    commitScene(
      { ...history.present, elements: nextElements },
      true,
      `Blueprint: ${payload.blueprintAsset.name}`,
    );
    setSection('editor');
    showToast(t.blueprint.convertedToast);
  };

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <HeaderNav
        section={section}
        language={settings.language}
        mode={settings.mode}
        onNavigate={setSection}
        onToggleLanguage={() =>
          setSettings((s) => ({ ...s, language: s.language === 'en' ? 'ar' : 'en' }))
        }
        onToggleMode={(mode) => setSettings((s) => ({ ...s, mode }))}
      />

      <div className="flex-1 min-h-0 relative overflow-hidden">
        {section === 'home' && (
          <HomeView
            language={settings.language}
            mode={settings.mode}
            projects={projects}
            activeProjectId={activeProjectId}
            onNavigate={setSection}
            onOpenProject={(id) => openProject(id)}
            onStartWizard={() => {
              setSection('editor');
              setWizardOpen(true);
              setWizardStep(0);
            }}
            onOpenTemplate={handleOpenTemplate}
            onSetMode={(mode) => setSettings((s) => ({ ...s, mode }))}
            onPickGalleryFiles={(files) => {
              setPendingBlueprintFiles(files);
              setSection('blueprint');
            }}
          />
        )}

        {section === 'blueprint' && (
          <BlueprintImportView
            language={settings.language}
            units={settings.units}
            currentProject={activeProject}
            initialFiles={pendingBlueprintFiles}
            onConsumedInitialFiles={() => setPendingBlueprintFiles(null)}
            onCreateProjectFromBlueprint={handleCreateProjectFromBlueprint}
            onAddBlueprintToCurrent={handleAddBlueprintToCurrent}
          />
        )}

        {section === 'new_project' && (
          <NewProjectView language={settings.language} onCreate={handleCreateNewProject} />
        )}

        {section === 'templates' && (
          <TemplatesView
            language={settings.language}
            onOpenAsNewProject={handleOpenTemplate}
            onInsertIntoCurrent={handleInsertTemplateIntoCurrent}
          />
        )}

        {section === 'components' && (
          <ComponentsView
            language={settings.language}
            onPlaceInEditor={(type) => {
              setSection('editor');
              setPendingPlacementType(type);
              showToast(t.editor.tapToPlace);
            }}
          />
        )}

        {section === 'materials' && (
          <MaterialsView
            language={settings.language}
            defaultMaterial={settings.defaultMaterial}
            hasSelection={selectedIds.length > 0}
            onSetDefault={(id) => setSettings((s) => ({ ...s, defaultMaterial: id }))}
            onApplyToSelected={(id) => {
              handleApplyMaterialToSelected(id);
              setSection('editor');
            }}
          />
        )}

        {section === 'quantities' && (
          <QuantitiesView
            language={settings.language}
            project={activeProject}
            onUpdatePrices={handleUpdatePrices}
            onCaptureSnapshot={() => viewportRef.current?.captureSnapshot()}
          />
        )}

        {section === 'gallery' && (
          <GalleryView
            language={settings.language}
            projects={projects}
            activeProjectId={activeProjectId}
            onCreateNew={() => setSection('new_project')}
            onOpenProject={(id) => openProject(id)}
            onRenameProject={(id, name) =>
              setProjects((prev) =>
                prev.map((p) => (p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p)),
              )
            }
            onDuplicateProject={(id) => {
              const orig = projects.find((p) => p.id === id);
              if (!orig) return;
              const copy: Project = {
                ...JSON.parse(JSON.stringify(orig)),
                id: makeId('proj'),
                name: `${orig.name} (Copy)`,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              setProjects((prev) => [copy, ...prev]);
            }}
            onDeleteProject={(id) => {
              const remaining = projects.filter((p) => p.id !== id);
              if (remaining.length === 0) return;
              setProjects(remaining);
              if (id === activeProjectId) {
                openProject(remaining[0].id, remaining);
              }
            }}
            onImportProjectJSON={(imported) => {
              const fresh: Project = {
                ...imported,
                id: makeId('proj'),
                updatedAt: new Date().toISOString(),
              };
              const next = [fresh, ...projects];
              setProjects(next);
              openProject(fresh.id, next);
            }}
            onRestoreVersion={handleRestoreVersion}
          />
        )}

        {section === 'settings' && (
          <SettingsView
            settings={settings}
            onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
            onResetAllData={handleResetAllData}
          />
        )}

        {/* 3D & SYNCHRONIZED 2D EDITOR */}
        {section === 'editor' && (
          <div className="relative w-full h-full flex flex-col">
            {/* Compact Top Editor Toolbar */}
            <div className="shrink-0 z-20 px-2 sm:px-3 py-1.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 overflow-x-auto studio-scroll">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSidebarOpen((v) => !v)}
                  aria-label="Toggle tools sidebar"
                  className={`min-h-8 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 border whitespace-nowrap ${
                    sidebarOpen
                      ? 'bg-slate-900 dark:bg-blue-600 text-white border-transparent'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.editor.addComponent}</span>
                </button>

                <span className="hidden md:inline text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-44 truncate ps-1">
                  {activeProject.name}
                </span>
              </div>

              {/* Synchronized 2D / 3D View Switcher */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                {([
                  ['3d', t.editor.view3d],
                  ['plan2d', t.editor.plan2d],
                  ['elevation_front', t.editor.elevFront],
                  ['elevation_side', t.editor.elevSide],
                  ['section', t.editor.section],
                ] as const).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setViewMode(v)}
                    className={`min-h-7 px-2.5 rounded text-xs font-medium whitespace-nowrap ${
                      viewMode === v
                        ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Right Quick Toggles */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, snapEnabled: !s.snapEnabled }))}
                  title={t.editor.snap}
                  aria-label={t.editor.snap}
                  className={`min-h-8 px-2 rounded-md border text-xs font-medium flex items-center gap-1 ${
                    settings.snapEnabled
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Magnet className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">{t.editor.snap}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettings((s) => ({ ...s, showGrid: !s.showGrid }))}
                  title={t.editor.grid}
                  aria-label={t.editor.grid}
                  className={`min-h-8 px-2 rounded-md border text-xs font-medium flex items-center gap-1 ${
                    settings.showGrid
                      ? 'border-slate-400 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <Grid3x3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSection('blueprint')}
                  title={t.blueprint.importGalleryBtn}
                  aria-label={t.blueprint.importGalleryBtn}
                  className="min-h-8 px-2.5 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                >
                  <Images className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">{t.blueprint.navShort}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWizardOpen((v) => !v)}
                  className={`min-h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1 whitespace-nowrap ${
                    wizardOpen
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.editor.wizard}</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setExportMenuOpen((v) => !v)}
                    className="min-h-8 px-2.5 rounded-md bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Export</span>
                  </button>
                  {exportMenuOpen && (
                    <div
                      onMouseLeave={() => setExportMenuOpen(false)}
                      className="fixed top-[100px] end-3 z-50 w-44 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1 text-xs"
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          setExportMenuOpen(false);
                          await exportElementsToGLB(history.present.elements, activeProject.name);
                          showToast('GLB exported');
                        }}
                        className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t.editor.exportGLB}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setExportMenuOpen(false);
                          await exportElementsToGLTF(history.present.elements, activeProject.name);
                          showToast('glTF exported');
                        }}
                        className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t.editor.exportGLTF}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          exportElementsToOBJ(history.present.elements, activeProject.name);
                          showToast('OBJ exported');
                        }}
                        className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t.editor.exportOBJ}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="export-stl-btn"
                        onClick={() => {
                          setExportMenuOpen(false);
                          exportElementsToSTL(history.present.elements, activeProject.name);
                          showToast('STL exported');
                        }}
                        className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t.blueprint.exportStl}</span>
                      </button>
                      {(activeProject.blueprintPlans?.length || activeProject.blueprints?.length) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setExportMenuOpen(false);
                            const plan = activeProject.blueprintPlans?.[0];
                            const asset = activeProject.blueprints?.[0];
                            const url = plan?.originalDataUrl || asset?.originalDataUrl || asset?.dataUrl;
                            if (url) {
                              downloadBlueprintAsset(url, `${(plan?.name || asset?.name || 'blueprint').replace(/\s+/g, '_')}.png`);
                              showToast(t.blueprint.downloadOriginal);
                            }
                          }}
                          className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{t.blueprint.downloadOriginal}</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          const report = calculateQuantities(history.present.elements, activeProject.prices);
                          exportFloorPlanPDF(activeProject, report, viewportRef.current?.captureSnapshot());
                          showToast('PDF exported');
                        }}
                        className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{t.editor.exportPDF}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          handleCaptureSnapshot();
                        }}
                        className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{t.editor.snapshot}</span>
                      </button>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          importInputRef.current?.click();
                        }}
                        className="w-full px-3 py-2 text-start hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{t.editor.import3D}</span>
                      </button>
                    </div>
                  )}
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".glb,.gltf,.obj"
                    onChange={handleImport3DFile}
                    className="hidden"
                  />
                </div>
              </div>
            </div>

            {/* Viewport Area (Docked sidebar on desktop, overlay drawer on mobile) */}
            <div className="flex-1 min-h-0 flex relative overflow-hidden">
              <EditorSidebar
                open={sidebarOpen}
                tab={sidebarTab}
                language={settings.language}
                mode={settings.mode}
                units={settings.units}
                floors={history.present.floors}
                activeFloorId={activeFloorId}
                elements={history.present.elements}
                selectedIds={selectedIds}
                pendingPlacementType={pendingPlacementType}
                onTabChange={setSidebarTab}
                onClose={() => setSidebarOpen(false)}
                onStartPlace={(type) => {
                  setPendingPlacementType(type);
                  if (window.innerWidth < 768) setSidebarOpen(false);
                }}
                onQuickDrop={(type) => placeElement(type)}
                onUpdateElement={updateElement}
                onDuplicateSelected={duplicateSelected}
                onDeleteSelected={() => setConfirmDeleteOpen(true)}
                onSelectFloor={setActiveFloorId}
                onToggleFloorVisibility={(fid) =>
                  commitScene(
                    {
                      ...history.present,
                      floors: history.present.floors.map((f) =>
                        f.id === fid ? { ...f, visible: !f.visible } : f,
                      ),
                    },
                    false,
                  )
                }
                onAddFloor={handleAddFloor}
                onDuplicateFloor={handleDuplicateFloor}
                onSelectElement={setSelectedIds}
              />

              <div className="flex-1 min-w-0 h-full relative overflow-hidden">
                {/* Placement / Walkthrough Inline Hints */}
                {pendingPlacementType && (
                  <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded-md bg-blue-600 text-white px-4 py-1.5 text-xs font-medium shadow-md flex items-center gap-3 whitespace-nowrap">
                    <span>{t.editor.tapToPlace}</span>
                    <button
                      type="button"
                      onClick={() => setPendingPlacementType(null)}
                      className="pointer-events-auto underline"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                )}
                {isWalkthrough && viewMode === '3d' && (
                  <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded-md bg-emerald-700 text-white px-4 py-1.5 text-xs font-medium shadow-md whitespace-nowrap">
                    {t.editor.walkHint}
                  </div>
                )}

                {viewMode === '3d' ? (
                  <Viewport3D
                    ref={viewportRef}
                    elements={history.present.elements}
                    floors={history.present.floors}
                    activeFloorId={activeFloorId}
                    land={activeProject.land}
                    selectedIds={selectedIds}
                    tool={tool}
                    pendingPlacementType={pendingPlacementType}
                    cameraPreset={cameraPreset}
                    settings={settings}
                    onSelect={(ids) => {
                      setSelectedIds(ids);
                      if (ids.length === 1 && sidebarOpen) {
                        setSidebarTab('properties');
                      }
                    }}
                    onUpdateElement={updateElement}
                    onPlaceElement={placeElement}
                    onCancelPlacement={() => setPendingPlacementType(null)}
                  />
                ) : (
                  <Viewport2D
                    viewMode={viewMode}
                    elements={history.present.elements}
                    floors={history.present.floors}
                    activeFloorId={activeFloorId}
                    land={activeProject.land}
                    selectedIds={selectedIds}
                    settings={settings}
                    onSelect={setSelectedIds}
                    onUpdateElement={updateElement}
                    onQuickAdd={(type) => placeElement(type)}
                  />
                )}

                <GuidedWizard
                  open={wizardOpen}
                  step={wizardStep}
                  language={settings.language}
                  onStepChange={setWizardStep}
                  onAutoBuildStep={handleWizardAutoBuild}
                  onClose={() => setWizardOpen(false)}
                />

                <EditorBottomDock
                  language={settings.language}
                  collapsed={dockCollapsed}
                  tool={tool}
                  hasSelection={selectedIds.length > 0}
                  canUndo={history.past.length > 0}
                  canRedo={history.future.length > 0}
                  isWalkthrough={isWalkthrough}
                  onToggleCollapse={() => setDockCollapsed((v) => !v)}
                  onSetTool={setTool}
                  onDuplicate={duplicateSelected}
                  onDelete={() => setConfirmDeleteOpen(true)}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  onCameraPreset={(preset) => {
                    setViewMode('3d');
                    setCameraPreset(preset);
                    setIsWalkthrough(preset === 'walkthrough');
                    viewportRef.current?.setCameraPreset(preset);
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Offline PWA Notice */}
      {!isOnline && (
        <div className="fixed bottom-4 start-4 z-50 rounded-md bg-amber-600 text-white px-3 py-1.5 text-xs font-medium shadow-md">
          {t.common.offlineNotice}
        </div>
      )}

      {/* Subtle Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-md bg-slate-900 dark:bg-slate-800 text-white px-4 py-2 text-xs font-medium shadow-lg border border-slate-700 whitespace-nowrap"
        >
          {toast}
        </div>
      )}

      <ConfirmModal
        open={confirmDeleteOpen}
        title={t.editor.deleteConfirmTitle}
        message={t.editor.deleteConfirmMsg}
        confirmLabel={t.editor.delete}
        cancelLabel={t.common.cancel}
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={performDeleteSelected}
      />
    </div>
  );
}
