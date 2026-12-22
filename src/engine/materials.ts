import * as THREE from 'three';
import { getMaterialSpec } from '../data/catalog';
import type { MaterialId, MaterialSpec } from '../types/studio';

function makeSeededRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawPattern(
  ctx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D,
  spec: MaterialSpec,
  size: number,
  colorHex: string,
) {
  const rand = makeSeededRand(spec.id.length * 997 + colorHex.charCodeAt(1));
  ctx.fillStyle = colorHex;
  ctx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, size, size);

  switch (spec.pattern) {
    case 'concrete': {
      // Subtle aggregate mottling & formwork tie-holes
      for (let i = 0; i < 650; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 1 + rand() * 3.5;
        const shade = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,25,35,0.07)';
        ctx.fillStyle = shade;
        ctx.fillRect(x, y, r, r);
        bumpCtx.fillStyle = rand() > 0.5 ? '#8e8e8e' : '#707070';
        bumpCtx.fillRect(x, y, r, r);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0, 0, size, size / 2);
      ctx.strokeRect(0, size / 2, size, size / 2);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      for (const py of [size * 0.25, size * 0.75]) {
        for (const px of [size * 0.25, size * 0.75]) {
          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'brick': {
      ctx.fillStyle = '#C9C2B8'; // mortar
      ctx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#404040';
      bumpCtx.fillRect(0, 0, size, size);
      const rows = 8;
      const cols = 4;
      const bh = size / rows;
      const bw = size / cols;
      const base = new THREE.Color(colorHex);
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (bw / 2);
        for (let c = -1; c <= cols; c++) {
          const x = c * bw + offset + 2;
          const y = r * bh + 2;
          const vary = (rand() - 0.5) * 0.14;
          const brickCol = base.clone().offsetHSL(vary * 0.05, vary * 0.2, vary);
          ctx.fillStyle = `#${brickCol.getHexString()}`;
          ctx.fillRect(x, y, bw - 4, bh - 4);
          bumpCtx.fillStyle = `rgb(${155 + Math.floor(rand() * 35)},${155 + Math.floor(rand() * 35)},${155 + Math.floor(rand() * 35)})`;
          bumpCtx.fillRect(x, y, bw - 4, bh - 4);
        }
      }
      break;
    }

    case 'block': {
      ctx.fillStyle = '#70767E'; // mortar
      ctx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#3c3c3c';
      bumpCtx.fillRect(0, 0, size, size);
      const rows = 4;
      const cols = 2;
      const bh = size / rows;
      const bw = size / cols;
      const base = new THREE.Color(colorHex);
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (bw / 2);
        for (let c = -1; c <= cols; c++) {
          const x = c * bw + offset + 3;
          const y = r * bh + 3;
          const vary = (rand() - 0.5) * 0.08;
          const col = base.clone().offsetHSL(0, 0, vary);
          ctx.fillStyle = `#${col.getHexString()}`;
          ctx.fillRect(x, y, bw - 6, bh - 6);
          bumpCtx.fillStyle = '#a8a8a8';
          bumpCtx.fillRect(x, y, bw - 6, bh - 6);
          for (let g = 0; g < 18; g++) {
            ctx.fillStyle = 'rgba(0,0,0,0.05)';
            ctx.fillRect(x + rand() * (bw - 8), y + rand() * (bh - 8), 2, 2);
          }
        }
      }
      break;
    }

    case 'plaster': {
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)';
        ctx.fillRect(rand() * size, rand() * size, 2, 2);
        bumpCtx.fillStyle = rand() > 0.5 ? '#888' : '#777';
        bumpCtx.fillRect(rand() * size, rand() * size, 2, 2);
      }
      break;
    }

    case 'stone': {
      const base = new THREE.Color(colorHex);
      const rows = 4;
      const cols = 2;
      const bh = size / rows;
      const bw = size / cols;
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, 0, size, size);
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (bw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * bw + offset + 1.5;
          const y = r * bh + 1.5;
          const v = (rand() - 0.5) * 0.09;
          ctx.fillStyle = `#${base.clone().offsetHSL(0, 0, v).getHexString()}`;
          ctx.fillRect(x, y, bw - 3, bh - 3);
          bumpCtx.fillStyle = '#999999';
          bumpCtx.fillRect(x, y, bw - 3, bh - 3);
        }
      }
      // subtle mineral veining for marble/granite
      for (let v = 0; v < 6; v++) {
        ctx.strokeStyle = spec.id === 'granite' ? 'rgba(255,255,255,0.08)' : 'rgba(120,105,90,0.09)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, rand() * size);
        ctx.bezierCurveTo(size * 0.3, rand() * size, size * 0.7, rand() * size, size, rand() * size);
        ctx.stroke();
      }
      break;
    }

    case 'wood': {
      const planks = 6;
      const pw = size / planks;
      const base = new THREE.Color(colorHex);
      for (let i = 0; i < planks; i++) {
        const v = (rand() - 0.5) * 0.08;
        ctx.fillStyle = `#${base.clone().offsetHSL(0, 0, v).getHexString()}`;
        ctx.fillRect(i * pw, 0, pw - 1.5, size);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect((i + 1) * pw - 1.5, 0, 1.5, size);
        for (let g = 0; g < 16; g++) {
          ctx.strokeStyle = 'rgba(40,20,5,0.11)';
          ctx.lineWidth = 0.8 + rand();
          ctx.beginPath();
          const gx = i * pw + rand() * (pw - 3);
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx + (rand() - 0.5) * 6, size);
          ctx.stroke();
        }
        bumpCtx.fillStyle = '#909090';
        bumpCtx.fillRect(i * pw, 0, pw - 2, size);
        bumpCtx.fillStyle = '#404040';
        bumpCtx.fillRect((i + 1) * pw - 2, 0, 2, size);
      }
      break;
    }

    case 'metal': {
      for (let y = 0; y < size; y += 2) {
        const alpha = 0.02 + rand() * 0.04;
        ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
        ctx.fillRect(0, y, size, 1.2);
      }
      break;
    }

    case 'tile': {
      const base = new THREE.Color(colorHex);
      const rows = 8;
      const cols = 6;
      const th = size / rows;
      const tw = size / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = (rand() - 0.5) * 0.1;
          ctx.fillStyle = `#${base.clone().offsetHSL(0, 0, v).getHexString()}`;
          ctx.fillRect(c * tw + 1, r * th + 1, tw - 2, th - 2);
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(c * tw, (r + 1) * th - 2, tw, 2);
          bumpCtx.fillStyle = '#b4b4b4';
          bumpCtx.fillRect(c * tw + 1, r * th + 1, tw - 2, th - 4);
          bumpCtx.fillStyle = '#404040';
          bumpCtx.fillRect(c * tw, (r + 1) * th - 3, tw, 3);
        }
      }
      break;
    }

    case 'asphalt': {
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.16)';
        ctx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
        bumpCtx.fillStyle = rand() > 0.5 ? '#9c9c9c' : '#646464';
        bumpCtx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
      }
      break;
    }

    case 'grass': {
      const base = new THREE.Color(colorHex);
      for (let i = 0; i < 1200; i++) {
        const v = (rand() - 0.5) * 0.15;
        ctx.fillStyle = `#${base.clone().offsetHSL(v * 0.08, v * 0.2, v).getHexString()}`;
        ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 4);
        bumpCtx.fillStyle = rand() > 0.5 ? '#a2a2a2' : '#606060';
        bumpCtx.fillRect(rand() * size, rand() * size, 2, 3);
      }
      break;
    }

    default:
      break;
  }
}

export class StudioMaterialLibrary {
  private cache = new Map<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>();
  private textures: THREE.Texture[] = [];
  private maxAnisotropy: number;
  private isSoftwareGl: boolean;

  constructor(maxAnisotropy = 4, isSoftwareGl = false) {
    this.maxAnisotropy = maxAnisotropy;
    this.isSoftwareGl = isSoftwareGl;
  }

  getMaterial(materialId: MaterialId, colorOverride?: string, repeatX = 1, repeatY = 1): THREE.Material {
    const rx = Math.max(1, Math.round(repeatX * 2) / 2);
    const ry = Math.max(1, Math.round(repeatY * 2) / 2);
    const key = `${materialId}_${colorOverride || 'def'}_${rx}_${ry}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const spec = getMaterialSpec(materialId);
    const effectiveColor = colorOverride || spec.colorHex;

    if (spec.pattern === 'glass') {
      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(effectiveColor),
        roughness: spec.roughness,
        metalness: spec.metalness,
        transparent: true,
        opacity: this.isSoftwareGl ? 0.42 : 0.48,
        ior: 1.52,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.cache.set(key, mat);
      return mat;
    }

    const size = 256;
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const ctx = colorCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bumpCtx = bumpCanvas.getContext('2d')!;

    drawPattern(ctx, bumpCtx, spec, size, effectiveColor);

    const map = new THREE.CanvasTexture(colorCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(rx, ry);
    map.anisotropy = this.maxAnisotropy;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(rx, ry);
    bumpMap.anisotropy = this.maxAnisotropy;

    this.textures.push(map, bumpMap);

    // Per PBR safeguard: set material.color to 0xffffff whenever a color map is bound
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      bumpMap,
      bumpScale: spec.pattern === 'brick' || spec.pattern === 'block' || spec.pattern === 'tile' ? 0.035 : 0.015,
      roughness: spec.roughness,
      metalness: spec.metalness,
    });

    this.cache.set(key, mat);
    return mat;
  }

  getSimple(hex: string, roughness = 0.6, metalness = 0.0): THREE.MeshStandardMaterial {
    const key = `simple_${hex}_${roughness}_${metalness}`;
    const existing = this.cache.get(key);
    if (existing) return existing;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness,
      metalness,
    });
    this.cache.set(key, mat);
    return mat;
  }

  dispose() {
    this.cache.forEach((m) => m.dispose());
    this.cache.clear();
    this.textures.forEach((t) => t.dispose());
    this.textures = [];
  }
}
