import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { jsPDF } from 'jspdf';
import type { BuildingElement, Project, QuantityReport } from '../types/studio';
import { StudioMaterialLibrary } from './materials';
import { buildElementMesh, disposeGroupGeometries } from './meshFactory';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildExportScene(elements: BuildingElement[]): { group: THREE.Group; matLib: StudioMaterialLibrary } {
  const matLib = new StudioMaterialLibrary(1, true);
  const group = new THREE.Group();
  for (const el of elements) {
    if (el.hidden) continue;
    const mesh = buildElementMesh(el, matLib);
    mesh.position.set(el.position.x, el.position.y, el.position.z);
    mesh.rotation.set(el.rotation.x, el.rotation.y, el.rotation.z);
    group.add(mesh);
  }
  return { group, matLib };
}

export async function exportElementsToGLB(elements: BuildingElement[], projectName: string): Promise<void> {
  const { group, matLib } = buildExportScene(elements);
  const exporter = new GLTFExporter();
  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'building';

  await new Promise<void>((resolve, reject) => {
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          triggerDownload(new Blob([result], { type: 'model/gltf-binary' }), `${safeName}.glb`);
        } else {
          triggerDownload(
            new Blob([JSON.stringify(result, null, 2)], { type: 'model/gltf+json' }),
            `${safeName}.gltf`,
          );
        }
        resolve();
      },
      (err) => reject(err),
      { binary: true },
    );
  });

  disposeGroupGeometries(group);
  matLib.dispose();
}

export async function exportElementsToGLTF(elements: BuildingElement[], projectName: string): Promise<void> {
  const { group, matLib } = buildExportScene(elements);
  const exporter = new GLTFExporter();
  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'building';

  await new Promise<void>((resolve, reject) => {
    exporter.parse(
      group,
      (result) => {
        triggerDownload(
          new Blob([JSON.stringify(result, null, 2)], { type: 'model/gltf+json' }),
          `${safeName}.gltf`,
        );
        resolve();
      },
      (err) => reject(err),
      { binary: false },
    );
  });

  disposeGroupGeometries(group);
  matLib.dispose();
}

export function exportElementsToOBJ(elements: BuildingElement[], projectName: string): void {
  const { group, matLib } = buildExportScene(elements);
  const exporter = new OBJExporter();
  const objText = exporter.parse(group);
  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'building';
  triggerDownload(new Blob([objText], { type: 'text/plain' }), `${safeName}.obj`);
  disposeGroupGeometries(group);
  matLib.dispose();
}

export function exportElementsToSTL(elements: BuildingElement[], projectName: string): void {
  const { group, matLib } = buildExportScene(elements);
  const exporter = new STLExporter();
  const stlBuffer = exporter.parse(group, { binary: true });
  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'building';
  triggerDownload(new Blob([stlBuffer], { type: 'model/stl' }), `${safeName}.stl`);
  disposeGroupGeometries(group);
  matLib.dispose();
}

export function downloadBlueprintAsset(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Parse an uploaded .glb/.gltf/.obj file into editable bounding BuildingElements
 * so imported models participate immediately in the editor workspace.
 */
export async function importModelFileToElements(file: File, floorId: string): Promise<BuildingElement[]> {
  const ext = file.name.split('.').pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();
  let root: THREE.Object3D;

  if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    root = new OBJLoader().parse(text);
  } else {
    root = await new Promise<THREE.Object3D>((resolve, reject) => {
      new GLTFLoader().parse(
        buffer,
        '',
        (gltf) => resolve(gltf.scene),
        (err) => reject(err),
      );
    });
  }

  root.updateMatrixWorld(true);
  const elements: BuildingElement[] = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();

  let count = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && count < 120) {
      box.setFromObject(obj);
      if (box.isEmpty()) return;
      box.getSize(size);
      box.getCenter(center);
      if (size.x < 0.05 && size.y < 0.05 && size.z < 0.05) return;

      count++;
      elements.push({
        id: `imp_${Date.now().toString(36)}_${count}`,
        type: size.y < 0.35 ? 'concrete_slab' : 'external_wall',
        category: size.y < 0.35 ? 'slabs' : 'walls',
        name: obj.name || `Imported Part ${count}`,
        floorId,
        position: {
          x: Math.round(center.x * 100) / 100,
          y: Math.max(0, Math.round(box.min.y * 100) / 100),
          z: Math.round(center.z * 100) / 100,
        },
        rotation: { x: 0, y: 0, z: 0 },
        dimensions: {
          width: Math.max(0.1, Math.round(size.x * 100) / 100),
          height: Math.max(0.1, Math.round(size.y * 100) / 100),
          depth: Math.max(0.1, Math.round(size.z * 100) / 100),
        },
        materialId: 'concrete',
      });
    }
  });

  disposeGroupGeometries(root);
  return elements;
}

export function exportQuantitiesToCSV(project: Project, report: QuantityReport): void {
  const rows = [
    ['Item', 'Quantity', 'Unit', `Estimated Cost (${project.prices.currency})`],
    ['Total Concrete Volume', report.concreteVolumeM3.toFixed(2), 'm3', report.costs.concrete.toFixed(2)],
    ['Foundations Concrete', report.foundationConcreteM3.toFixed(2), 'm3', ''],
    ['Columns Concrete', report.columnConcreteM3.toFixed(2), 'm3', ''],
    ['Beams Concrete', report.beamConcreteM3.toFixed(2), 'm3', ''],
    ['Slabs Concrete', report.slabConcreteM3.toFixed(2), 'm3', ''],
    ['Gross Wall Area', report.grossWallAreaM2.toFixed(2), 'm2', ''],
    ['Openings Deduction', report.openingDeductionM2.toFixed(2), 'm2', ''],
    ['Net Wall Area', report.netWallAreaM2.toFixed(2), 'm2', ''],
    ['Wall Volume', report.wallVolumeM3.toFixed(2), 'm3', ''],
    ['Estimated CMU Blocks', String(report.estimatedBlocks), 'units', ''],
    ['Estimated Clay Bricks', String(report.estimatedBricks), 'units', ''],
    ['Masonry Total', '', '', report.costs.masonry.toFixed(2)],
    ['Floor / Slab Area', report.floorAreaM2.toFixed(2), 'm2', report.costs.flooring.toFixed(2)],
    ['Roof Area', report.roofAreaM2.toFixed(2), 'm2', report.costs.roofing.toFixed(2)],
    ['Est. Paint / Plaster (2 sides)', report.finishingPaintAreaM2.toFixed(2), 'm2', report.costs.paint.toFixed(2)],
    [
      'Estimated Rebar Weight',
      report.rebarKg !== null ? report.rebarKg.toFixed(1) : 'Not provided',
      'kg',
      report.costs.rebar !== null ? report.costs.rebar.toFixed(2) : '',
    ],
    ['Total Estimated Cost', '', '', report.costs.total.toFixed(2)],
    [],
    ['Notice', 'Preliminary model-based estimates only. Not verified structural engineering calculations.'],
  ];

  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'quantities';
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${safeName}_boq.csv`);
}

export function exportFloorPlanPDF(project: Project, report: QuantityReport, snapshotDataUrl?: string): void {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  // Header
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageW, 22, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(14);
  pdf.text('3D BUILDING STUDIO — Drawing & Quantity Sheet', 14, 10);
  pdf.setFontSize(9);
  pdf.text(`Project: ${project.name}   |   Plot: ${project.land.width}m x ${project.land.depth}m   |   Floors: ${project.floors.length}`, 14, 16.5);

  // 2D Floor Plan Schematic on left half
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(11);
  pdf.text('2D Ground Floor Plan (Schematic)', 14, 32);

  const planBox = { x: 14, y: 36, w: 132, h: 112 };
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(planBox.x, planBox.y, planBox.w, planBox.h);

  const scaleX = (planBox.w - 16) / Math.max(4, project.land.width);
  const scaleZ = (planBox.h - 16) / Math.max(4, project.land.depth);
  const sc = Math.min(scaleX, scaleZ);
  const cx = planBox.x + planBox.w / 2;
  const cy = planBox.y + planBox.h / 2;

  // Land boundary
  pdf.setDrawColor(37, 99, 235);
  pdf.setLineDashPattern([2, 2], 0);
  pdf.rect(
    cx - (project.land.width * sc) / 2,
    cy - (project.land.depth * sc) / 2,
    project.land.width * sc,
    project.land.depth * sc,
  );
  pdf.setLineDashPattern([], 0);

  // Draw elements from base floor
  const baseFloorId = project.floors[0]?.id;
  for (const el of project.elements) {
    if (el.hidden || (baseFloorId && el.floorId !== baseFloorId && el.category !== 'foundations')) continue;
    if (el.category === 'landscape') continue;
    const ew = el.dimensions.width * sc;
    const ed = el.dimensions.depth * sc;
    const ex = cx + el.position.x * sc - ew / 2;
    const ey = cy + el.position.z * sc - ed / 2;
    if (el.category === 'walls') {
      pdf.setFillColor(51, 65, 85);
      pdf.rect(ex, ey, Math.max(0.8, ew), Math.max(0.8, ed), 'F');
    } else if (el.category === 'columns') {
      pdf.setFillColor(15, 23, 42);
      pdf.rect(ex, ey, Math.max(1.2, ew), Math.max(1.2, ed), 'F');
    } else if (el.category === 'foundations' || el.category === 'slabs') {
      pdf.setDrawColor(148, 163, 184);
      pdf.rect(ex, ey, ew, ed, 'S');
    } else if (el.category === 'openings') {
      pdf.setFillColor(59, 130, 246);
      pdf.rect(ex, ey, Math.max(1, ew), Math.max(1, ed), 'F');
    }
  }

  // Right side: 3D snapshot or BOQ summary
  let tableStartY = 36;
  if (snapshotDataUrl) {
    pdf.text('3D Perspective View', 156, 32);
    try {
      pdf.addImage(snapshotDataUrl, 'PNG', 156, 36, 126, 72);
      tableStartY = 118;
    } catch {
      tableStartY = 36;
    }
  }

  pdf.setFontSize(11);
  pdf.text('Preliminary Quantities Summary', 156, tableStartY - 3);
  pdf.setFontSize(8.5);
  const items = [
    ['Concrete Total', `${report.concreteVolumeM3.toFixed(2)} m³`],
    ['Net Wall Area', `${report.netWallAreaM2.toFixed(2)} m²`],
    ['Est. Blocks (CMU)', `${report.estimatedBlocks} units`],
    ['Est. Bricks', `${report.estimatedBricks} units`],
    ['Floor / Slab Area', `${report.floorAreaM2.toFixed(2)} m²`],
    ['Roof Area', `${report.roofAreaM2.toFixed(2)} m²`],
    ['Est. Paint (2 sides)', `${report.finishingPaintAreaM2.toFixed(2)} m²`],
    ['Doors / Windows', `${report.doorCount} / ${report.windowCount}`],
    ['Est. Rebar', report.rebarKg !== null ? `${report.rebarKg.toFixed(1)} kg` : 'Ratio not set'],
    [`Total Est. (${project.prices.currency})`, report.costs.total.toFixed(2)],
  ];
  items.forEach(([label, val], idx) => {
    const y = tableStartY + 5 + idx * 6.5;
    if (y > pageH - 22) return;
    pdf.setTextColor(71, 85, 105);
    pdf.text(label, 156, y);
    pdf.setTextColor(15, 23, 42);
    pdf.text(val, 225, y);
  });

  // Engineering integrity disclaimer footer
  pdf.setDrawColor(217, 119, 6);
  pdf.line(14, pageH - 18, pageW - 14, pageH - 18);
  pdf.setFontSize(7.5);
  pdf.setTextColor(146, 64, 14);
  pdf.text(
    'ENGINEERING NOTICE: Preliminary quantities generated from 3D geometry only. Not verified structural engineering calculations. All foundations, columns, beams, and reinforcement require review by a licensed engineer.',
    14,
    pageH - 12,
  );

  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'drawing';
  pdf.save(`${safeName}_sheet.pdf`);
}

export function exportProjectJSON(project: Project): void {
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'project';
  triggerDownload(
    new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }),
    `${safeName}_project.json`,
  );
}
