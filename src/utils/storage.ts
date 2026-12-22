import { DEFAULT_PRICES, DEFAULT_SETTINGS } from '../data/catalog';
import { BUILDING_TEMPLATES } from '../engine/templates';
import { makeId } from '../engine/geometryMath';
import type { Project, ProjectSnapshotVersion, StudioSettings } from '../types/studio';

const PROJECTS_KEY = '3d_building_studio_projects_v1';
const SETTINGS_KEY = '3d_building_studio_settings_v1';
const ACTIVE_PROJECT_KEY = '3d_building_studio_active_id_v1';

export function createProjectFromTemplate(templateId: string, customName?: string): Project {
  const tpl = BUILDING_TEMPLATES.find((t) => t.id === templateId) || BUILDING_TEMPLATES[0];
  const built = tpl.build();
  const now = new Date().toISOString();
  return {
    id: makeId('proj'),
    name: customName || tpl.nameEn,
    description: tpl.descEn,
    templateId: tpl.id,
    createdAt: now,
    updatedAt: now,
    land: built.land,
    floors: built.floors,
    elements: built.elements,
    prices: { ...DEFAULT_PRICES },
    versions: [],
  };
}

export function createSeedProjects(): Project[] {
  const villa = createProjectFromTemplate('modern_villa', 'Sunset Modern Villa');
  const frame = createProjectFromTemplate('structural_frame', 'RC Frame Study');
  return [villa, frame];
}

export function loadProjects(): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) {
      const seeds = createSeedProjects();
      saveProjects(seeds);
      return seeds;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    const seeds = createSeedProjects();
    saveProjects(seeds);
    return seeds;
  } catch {
    return createSeedProjects();
  }
}

export function saveProjects(projects: Project[]): void {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // Storage quota exceeded — trim version histories to keep core projects safe
    try {
      const trimmed = projects.map((p) => ({
        ...p,
        versions: (p.versions || []).slice(0, 2),
      }));
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore unrecoverable storage errors
    }
  }
}

export function loadSettings(): StudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: StudioSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage error
  }
}

export function loadActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function saveActiveProjectId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // Ignore
  }
}

export function appendRecoveryVersion(project: Project, label = 'Auto-save'): Project {
  const snapshot: ProjectSnapshotVersion = {
    id: makeId('ver'),
    savedAt: new Date().toISOString(),
    label,
    elementCount: project.elements.length,
    elements: JSON.parse(JSON.stringify(project.elements)),
    floors: JSON.parse(JSON.stringify(project.floors)),
    land: { ...project.land },
  };
  const existing = project.versions || [];
  return {
    ...project,
    versions: [snapshot, ...existing].slice(0, 8),
  };
}
