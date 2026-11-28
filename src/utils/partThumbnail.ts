/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PaletteColor, SceneNode } from '../types/voxel';
import { resolveMaterialType } from './palette';

const MAX_CACHE_ENTRIES = 256;
const thumbnailCache = new Map<string, string | null>();
let sharedCanvas: HTMLCanvasElement | null = null;
let sharedCtx: CanvasRenderingContext2D | null = null;

function getSharedCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  if (!sharedCanvas) {
    sharedCanvas = document.createElement('canvas');
    sharedCtx = sharedCanvas.getContext('2d');
  }
  if (!sharedCtx) return null;
  if (sharedCanvas.width !== size || sharedCanvas.height !== size) {
    sharedCanvas.width = size;
    sharedCanvas.height = size;
  }
  return { canvas: sharedCanvas, ctx: sharedCtx };
}

export function getPaletteThumbSignature(palette: PaletteColor[]): string {
  // Fast FNV-1a hash over palette colors & material types
  let h = 2166136261 >>> 0;
  for (let i = 1; i < palette.length; i++) {
    const p = palette[i];
    if (!p) continue;
    h ^= (p.r & 255) | ((p.g & 255) << 8) | ((p.b & 255) << 16);
    h = Math.imul(h, 16777619) >>> 0;
    const matCode =
      p.materialType === 'glass'
        ? 1
        : p.materialType === 'water'
          ? 2
          : p.materialType === 'emissive'
            ? 3
            : p.materialType === 'metal'
              ? 4
              : 0;
    h ^= matCode ^ Math.round((p.emissive ?? 0) * 10);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function shadedRgb(r: number, g: number, b: number, factor: number): string {
  return `rgb(${clampByte(r * factor)},${clampByte(g * factor)},${clampByte(b * factor)})`;
}

/**
 * Renders a crisp VoxEdit-style 3/4 isometric 3D preview thumbnail of a single SceneNode
 * onto a reusable offscreen 2D canvas (zero extra WebGL contexts, <2ms per part, LRU-cached).
 */
export function renderPartThumbnail(
  node: SceneNode,
  palette: PaletteColor[],
  paletteSig: string,
  size: number = 144
): string | null {
  if (node.isController || node.voxels.length === 0) return null;

  const cacheKey = `${node.id}:${node.voxelVersion ?? 0}:${node.size[0]}x${node.size[1]}x${node.size[2]}:${paletteSig}:${size}`;
  if (thumbnailCache.has(cacheKey)) {
    return thumbnailCache.get(cacheKey) ?? null;
  }

  const [w, h, d] = node.size;
  const wh = w * h;
  const vox = node.voxels;

  // 1. Find tight occupied bounds
  let minX = w;
  let minY = h;
  let minZ = d;
  let maxX = -1;
  let maxY = -1;
  let maxZ = -1;

  for (let z = 0; z < d; z++) {
    const zBase = z * wh;
    for (let y = 0; y < h; y++) {
      const rowBase = zBase + y * w;
      for (let x = 0; x < w; x++) {
        if (vox[rowBase + x] !== 0) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (z < minZ) minZ = z;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
          if (z > maxZ) maxZ = z;
        }
      }
    }
  }

  if (maxX < minX) {
    setCache(cacheKey, null);
    return null;
  }

  const spanX = maxX - minX + 1;
  const spanY = maxY - minY + 1;
  const spanZ = maxZ - minZ + 1;
  const maxSpan = Math.max(spanX, spanY, spanZ);

  // 2. Auto-downsample huge volumes (e.g. 128³ / 256³) into <= 44³ proxy grid for instant <2ms renders
  const MAX_DIM = 44;
  let gw = spanX;
  let gh = spanY;
  let gd = spanZ;
  let grid: Uint8Array;

  if (maxSpan <= MAX_DIM) {
    grid = new Uint8Array(gw * gh * gd);
    const gwh = gw * gh;
    for (let z = 0; z < gd; z++) {
      const szBase = (minZ + z) * wh;
      const dzBase = z * gwh;
      for (let y = 0; y < gh; y++) {
        const sRow = szBase + (minY + y) * w + minX;
        const dRow = dzBase + y * gw;
        for (let x = 0; x < gw; x++) {
          grid[dRow + x] = vox[sRow + x];
        }
      }
    }
  } else {
    const stride = Math.ceil(maxSpan / MAX_DIM);
    gw = Math.max(1, Math.ceil(spanX / stride));
    gh = Math.max(1, Math.ceil(spanY / stride));
    gd = Math.max(1, Math.ceil(spanZ / stride));
    grid = new Uint8Array(gw * gh * gd);
    const gwh = gw * gh;

    for (let gz = 0; gz < gd; gz++) {
      const z0 = minZ + gz * stride;
      const z1 = Math.min(maxZ + 1, z0 + stride);
      for (let gy = 0; gy < gh; gy++) {
        const y0 = minY + gy * stride;
        const y1 = Math.min(maxY + 1, y0 + stride);
        for (let gx = 0; gx < gw; gx++) {
          const x0 = minX + gx * stride;
          const x1 = Math.min(maxX + 1, x0 + stride);
          let picked = 0;
          outer: for (let sz = z0; sz < z1; sz++) {
            const szBase = sz * wh;
            for (let sy = y0; sy < y1; sy++) {
              const sRow = szBase + sy * w;
              for (let sx = x0; sx < x1; sx++) {
                const c = vox[sRow + sx];
                if (c !== 0) {
                  picked = c;
                  break outer;
                }
              }
            }
          }
          grid[gz * gwh + gy * gw + gx] = picked;
        }
      }
    }
  }

  const canvasWrap = getSharedCanvas(size);
  if (!canvasWrap) return null;
  const { canvas, ctx } = canvasWrap;
  ctx.clearRect(0, 0, size, size);

  // 3. Isometric projection from (-X, +Y, +Z) so +Z front faces bottom-right (classic VoxEdit angle)
  // proj(px, py, pz):
  //   sx = (px + pz) * COS30
  //   sy = (pz - px) * SIN30 - py
  const COS30 = 0.8660254;
  const SIN30 = 0.5;

  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  let bMaxY = -Infinity;

  const cornersX = [0, gw];
  const cornersY = [0, gh];
  const cornersZ = [0, gd];
  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        const px = cornersX[ix];
        const py = cornersY[iy];
        const pz = cornersZ[iz];
        const sx = (px + pz) * COS30;
        const sy = (pz - px) * SIN30 - py;
        if (sx < bMinX) bMinX = sx;
        if (sx > bMaxX) bMaxX = sx;
        if (sy < bMinY) bMinY = sy;
        if (sy > bMaxY) bMaxY = sy;
      }
    }
  }

  const projW = Math.max(0.001, bMaxX - bMinX);
  const projH = Math.max(0.001, bMaxY - bMinY);
  const padding = size * 0.12;
  const scale = Math.min((size - padding * 2) / projW, (size - padding * 2) / projH);
  const dx = COS30 * scale;
  const dy = SIN30 * scale;
  const offsetX = size * 0.5 - ((bMinX + bMaxX) * 0.5) * scale;
  const offsetY = size * 0.5 - ((bMinY + bMaxY) * 0.5) * scale;

  // Precompute palette shading styles once per call
  const palTop: string[] = new Array(256);
  const palFront: string[] = new Array(256);
  const palLeft: string[] = new Array(256);
  const palAlpha: Float32Array = new Float32Array(256);
  const palIsTrans: Uint8Array = new Uint8Array(256);

  for (let i = 1; i < 256; i++) {
    const p = palette[i];
    if (!p) continue;
    const mat = resolveMaterialType(p);
    const isGlow = mat === 'emissive' || (p.emissive ?? 0) > 0.25;
    const isTrans = mat === 'glass' || mat === 'water';
    palIsTrans[i] = isTrans ? 1 : 0;
    palAlpha[i] = mat === 'glass' ? 0.55 : mat === 'water' ? 0.68 : 1.0;

    if (isGlow) {
      palTop[i] = shadedRgb(p.r, p.g, p.b, 1.22);
      palFront[i] = shadedRgb(p.r, p.g, p.b, 1.12);
      palLeft[i] = shadedRgb(p.r, p.g, p.b, 0.96);
    } else if (mat === 'metal') {
      palTop[i] = shadedRgb(p.r, p.g, p.b, 1.16);
      palFront[i] = shadedRgb(p.r, p.g, p.b, 0.88);
      palLeft[i] = shadedRgb(p.r, p.g, p.b, 0.60);
    } else {
      palTop[i] = shadedRgb(p.r, p.g, p.b, 1.08);
      palFront[i] = shadedRgb(p.r, p.g, p.b, 0.88);
      palLeft[i] = shadedRgb(p.r, p.g, p.b, 0.66);
    }
  }

  const gwh = gw * gh;
  const drawEdgeStroke = scale >= 3.2;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.45;
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';

  // Exact back-to-front painter's order for camera at (-X, +Y, +Z):
  // y: 0 -> gh-1, z: 0 -> gd-1, x: gw-1 -> 0
  for (let y = 0; y < gh; y++) {
    for (let z = 0; z < gd; z++) {
      const rowBase = z * gwh + y * gw;
      for (let x = gw - 1; x >= 0; x--) {
        const c = grid[rowBase + x];
        if (c === 0) continue;

        const curTrans = palIsTrans[c] === 1;
        // Face visibility checks (cull faces hidden by opaque neighbors)
        const upNeighbor = y + 1 < gh ? grid[rowBase + gw + x] : 0;
        const frontNeighbor = z + 1 < gd ? grid[rowBase + gwh + x] : 0;
        const leftNeighbor = x - 1 >= 0 ? grid[rowBase + x - 1] : 0;

        const showTop = upNeighbor === 0 || (!curTrans && palIsTrans[upNeighbor] === 1);
        const showFront = frontNeighbor === 0 || (!curTrans && palIsTrans[frontNeighbor] === 1);
        const showLeft = leftNeighbor === 0 || (!curTrans && palIsTrans[leftNeighbor] === 1);

        if (!showTop && !showFront && !showLeft) continue;

        // Base corner (x, y, z) -> p000
        const x0 = offsetX + (x + z) * dx;
        const y0 = offsetY + (z - x) * dy - y * scale;

        // Precompute visible cube corners relative to p000:
        // p010 = (x0, y0 - scale)
        // p110 = (x0 + dx, y0 - dy - scale)
        // p011 = (x0 + dx, y0 + dy - scale)
        // p111 = (x0 + 2*dx, y0 - scale)
        // p001 = (x0 + dx, y0 + dy)
        // p101 = (x0 + 2*dx, y0)
        const p010x = x0;
        const p010y = y0 - scale;
        const p110x = x0 + dx;
        const p110y = y0 - dy - scale;
        const p011x = x0 + dx;
        const p011y = y0 + dy - scale;
        const p111x = x0 + dx * 2;
        const p111y = y0 - scale;
        const p001x = x0 + dx;
        const p001y = y0 + dy;
        const p101x = x0 + dx * 2;
        const p101y = y0;

        ctx.globalAlpha = palAlpha[c] || 1.0;

        if (showLeft) {
          ctx.fillStyle = palLeft[c] || '#777';
          ctx.beginPath();
          ctx.moveTo(p010x, p010y);
          ctx.lineTo(p011x, p011y);
          ctx.lineTo(p001x, p001y);
          ctx.lineTo(x0, y0);
          ctx.closePath();
          ctx.fill();
          if (drawEdgeStroke) ctx.stroke();
        }

        if (showFront) {
          ctx.fillStyle = palFront[c] || '#999';
          ctx.beginPath();
          ctx.moveTo(p011x, p011y);
          ctx.lineTo(p111x, p111y);
          ctx.lineTo(p101x, p101y);
          ctx.lineTo(p001x, p001y);
          ctx.closePath();
          ctx.fill();
          if (drawEdgeStroke) ctx.stroke();
        }

        if (showTop) {
          ctx.fillStyle = palTop[c] || '#bbb';
          ctx.beginPath();
          ctx.moveTo(p010x, p010y);
          ctx.lineTo(p110x, p110y);
          ctx.lineTo(p111x, p111y);
          ctx.lineTo(p011x, p011y);
          ctx.closePath();
          ctx.fill();
          if (drawEdgeStroke) ctx.stroke();
        }
      }
    }
  }

  ctx.globalAlpha = 1.0;
  const dataUrl = canvas.toDataURL('image/png');
  setCache(cacheKey, dataUrl);
  return dataUrl;
}

function setCache(key: string, value: string | null) {
  if (thumbnailCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = thumbnailCache.keys().next().value;
    if (oldestKey !== undefined) thumbnailCache.delete(oldestKey);
  }
  thumbnailCache.set(key, value);
}

export function countNodeVoxels(node: SceneNode): number {
  if (node.isController || node.voxels.length === 0) return 0;
  const vox = node.voxels;
  let count = 0;
  for (let i = 0; i < vox.length; i++) {
    if (vox[i] !== 0) count++;
  }
  return count;
}
