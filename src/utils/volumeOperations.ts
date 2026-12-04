/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  NodeBooleanOp,
  PaletteColor,
  SceneNode,
  SliceSettings,
  VoxelClipboard,
  VoxelCoord,
  VoxelStamp,
} from '../types/voxel';

export interface VolumeResult {
  voxels: Uint8Array;
  size: [number, number, number];
  pivot: [number, number, number];
  changed: boolean;
  nextSelection?: number[];
  info?: string;
}

const MAX_SCALE_AXIS = 192;

/**
 * Select all non-zero voxels inside the 3D axis-aligned box [p0..p1].
 */
export function selectBoxVoxels(
  voxels: Uint8Array,
  size: [number, number, number],
  p0: VoxelCoord,
  p1: VoxelCoord
): number[] {
  const [W, H, D] = size;
  const WH = W * H;
  const minX = Math.max(0, Math.min(p0.x, p1.x));
  const maxX = Math.min(W - 1, Math.max(p0.x, p1.x));
  const minY = Math.max(0, Math.min(p0.y, p1.y));
  const maxY = Math.min(H - 1, Math.max(p0.y, p1.y));
  const minZ = Math.max(0, Math.min(p0.z, p1.z));
  const maxZ = Math.min(D - 1, Math.max(p0.z, p1.z));

  const out: number[] = [];
  for (let z = minZ; z <= maxZ; z++) {
    const zOff = z * WH;
    for (let y = minY; y <= maxY; y++) {
      const yzOff = zOff + y * W;
      for (let x = minX; x <= maxX; x++) {
        const idx = yzOff + x;
        if (voxels[idx] > 0) out.push(idx);
      }
    }
  }
  return out;
}

/**
 * 6-connected 3D Magic Wand selection of voxels matching the clicked voxel's color.
 */
export function selectMagicWand(
  voxels: Uint8Array,
  size: [number, number, number],
  start: VoxelCoord
): number[] {
  const [W, H, D] = size;
  const WH = W * H;
  if (
    start.x < 0 || start.x >= W ||
    start.y < 0 || start.y >= H ||
    start.z < 0 || start.z >= D
  ) {
    return [];
  }

  const startIdx = start.x + start.y * W + start.z * WH;
  const targetColor = voxels[startIdx];
  if (targetColor === 0) return [];

  const visited = new Uint8Array(W * H * D);
  visited[startIdx] = 1;
  const stack: number[] = [startIdx];
  const out: number[] = [];

  while (stack.length > 0) {
    const idx = stack.pop()!;
    out.push(idx);

    const z = Math.floor(idx / WH);
    const rem = idx - z * WH;
    const y = Math.floor(rem / W);
    const x = rem - y * W;

    if (x > 0) {
      const n = idx - 1;
      if (!visited[n] && voxels[n] === targetColor) { visited[n] = 1; stack.push(n); }
    }
    if (x < W - 1) {
      const n = idx + 1;
      if (!visited[n] && voxels[n] === targetColor) { visited[n] = 1; stack.push(n); }
    }
    if (y > 0) {
      const n = idx - W;
      if (!visited[n] && voxels[n] === targetColor) { visited[n] = 1; stack.push(n); }
    }
    if (y < H - 1) {
      const n = idx + W;
      if (!visited[n] && voxels[n] === targetColor) { visited[n] = 1; stack.push(n); }
    }
    if (z > 0) {
      const n = idx - WH;
      if (!visited[n] && voxels[n] === targetColor) { visited[n] = 1; stack.push(n); }
    }
    if (z < D - 1) {
      const n = idx + WH;
      if (!visited[n] && voxels[n] === targetColor) { visited[n] = 1; stack.push(n); }
    }
  }

  return out;
}

/**
 * Select all voxels in the node matching a specific palette color index.
 */
export function selectByColor(voxels: Uint8Array, colorIndex: number): number[] {
  if (colorIndex <= 0) return [];
  const out: number[] = [];
  for (let i = 0; i < voxels.length; i++) {
    if (voxels[i] === colorIndex) out.push(i);
  }
  return out;
}

/**
 * Select all non-zero voxels in the node.
 */
export function selectAllVoxels(voxels: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < voxels.length; i++) {
    if (voxels[i] > 0) out.push(i);
  }
  return out;
}

/**
 * Invert current selection across all occupied voxels in the node.
 */
export function invertSelection(voxels: Uint8Array, currentIndices: number[]): number[] {
  const selected = new Uint8Array(voxels.length);
  for (let i = 0; i < currentIndices.length; i++) {
    const idx = currentIndices[i];
    if (idx >= 0 && idx < voxels.length) selected[idx] = 1;
  }
  const out: number[] = [];
  for (let i = 0; i < voxels.length; i++) {
    if (voxels[i] > 0 && !selected[i]) out.push(i);
  }
  return out;
}

/**
 * Combine two selection index lists ('replace' | 'add' | 'subtract').
 */
export function mergeSelectionIndices(
  existing: number[],
  incoming: number[],
  mode: 'replace' | 'add' | 'subtract'
): number[] {
  if (mode === 'replace') return incoming;
  const set = new Set<number>(existing);
  if (mode === 'add') {
    for (let i = 0; i < incoming.length; i++) set.add(incoming[i]);
  } else {
    for (let i = 0; i < incoming.length; i++) set.delete(incoming[i]);
  }
  return Array.from(set);
}

/**
 * Copy selected voxels to a sparse relative-coordinate clipboard.
 */
export function copySelectionToClipboard(
  voxels: Uint8Array,
  size: [number, number, number],
  indices: number[]
): VoxelClipboard | null {
  if (indices.length === 0) return null;
  const [W, H] = size;
  const WH = W * H;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const entries: { x: number; y: number; z: number; color: number }[] = [];

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    if (idx < 0 || idx >= voxels.length) continue;
    const color = voxels[idx];
    if (color === 0) continue;
    const z = Math.floor(idx / WH);
    const rem = idx - z * WH;
    const y = Math.floor(rem / W);
    const x = rem - y * W;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    entries.push({ x, y, z, color });
  }

  if (entries.length === 0) return null;

  return {
    size: [maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1],
    origin: [minX, minY, minZ],
    voxels: entries.map(e => ({
      x: e.x - minX,
      y: e.y - minY,
      z: e.z - minZ,
      color: e.color,
    })),
  };
}

/**
 * Paste a clipboard buffer into a node, auto-expanding grid bounds & pivot if needed.
 */
export function pasteClipboardIntoNode(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  clipboard: VoxelClipboard,
  offset: [number, number, number] = [0, 0, 0]
): VolumeResult {
  const [W, H, D] = size;
  const [pX, pY, pZ] = pivot;
  if (clipboard.voxels.length === 0) {
    return { voxels, size, pivot, changed: false };
  }

  let minX = 0, minY = 0, minZ = 0;
  let maxX = W - 1, maxY = H - 1, maxZ = D - 1;

  const ox = clipboard.origin[0] + offset[0];
  const oy = clipboard.origin[1] + offset[1];
  const oz = clipboard.origin[2] + offset[2];

  for (let i = 0; i < clipboard.voxels.length; i++) {
    const v = clipboard.voxels[i];
    const tx = ox + v.x;
    const ty = oy + v.y;
    const tz = oz + v.z;
    if (tx < minX) minX = tx;
    if (ty < minY) minY = ty;
    if (tz < minZ) minZ = tz;
    if (tx > maxX) maxX = tx;
    if (ty > maxY) maxY = ty;
    if (tz > maxZ) maxZ = tz;
  }

  const padL = minX < 0 ? -minX : 0;
  const padB = minY < 0 ? -minY : 0;
  const padK = minZ < 0 ? -minZ : 0;
  const padR = maxX >= W ? maxX - W + 1 : 0;
  const padT = maxY >= H ? maxY - H + 1 : 0;
  const padF = maxZ >= D ? maxZ - D + 1 : 0;

  const newW = W + padL + padR;
  const newH = H + padB + padT;
  const newD = D + padK + padF;
  const newPivot: [number, number, number] = [pX + padL, pY + padB, pZ + padK];
  const newVoxels = new Uint8Array(newW * newH * newD);

  const oldWH = W * H;
  const newWH = newW * newH;
  for (let z = 0; z < D; z++) {
    const zOld = z * oldWH;
    const zNew = (z + padK) * newWH;
    for (let y = 0; y < H; y++) {
      const yzOld = zOld + y * W;
      const yzNew = zNew + (y + padB) * newW;
      for (let x = 0; x < W; x++) {
        const val = voxels[yzOld + x];
        if (val > 0) newVoxels[yzNew + x + padL] = val;
      }
    }
  }

  const nextSelection: number[] = [];
  for (let i = 0; i < clipboard.voxels.length; i++) {
    const v = clipboard.voxels[i];
    const nx = ox + v.x + padL;
    const ny = oy + v.y + padB;
    const nz = oz + v.z + padK;
    const idx = nx + ny * newW + nz * newWH;
    newVoxels[idx] = v.color;
    nextSelection.push(idx);
  }

  return {
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: newPivot,
    changed: true,
    nextSelection,
    info: `Pasted ${nextSelection.length} vx`,
  };
}

/**
 * Delete selected voxels.
 */
export function deleteSelectedVoxels(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  indices: number[]
): VolumeResult {
  if (indices.length === 0) return { voxels, size, pivot, changed: false };
  const next = new Uint8Array(voxels);
  let removed = 0;
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    if (idx >= 0 && idx < next.length && next[idx] > 0) {
      next[idx] = 0;
      removed++;
    }
  }
  return {
    voxels: next,
    size,
    pivot,
    changed: removed > 0,
    nextSelection: [],
    info: `Deleted ${removed} vx`,
  };
}

/**
 * Fill selected voxels with a palette color.
 */
export function fillSelectedVoxels(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  indices: number[],
  colorIndex: number
): VolumeResult {
  if (indices.length === 0 || colorIndex <= 0) return { voxels, size, pivot, changed: false };
  const next = new Uint8Array(voxels);
  let painted = 0;
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    if (idx >= 0 && idx < next.length && next[idx] > 0 && next[idx] !== colorIndex) {
      next[idx] = colorIndex;
      painted++;
    }
  }
  return {
    voxels: next,
    size,
    pivot,
    changed: painted > 0,
    nextSelection: indices,
    info: `Filled ${painted} vx`,
  };
}

/**
 * Nudge/move selected voxels by (dx, dy, dz), auto-expanding node bounds if moved past edge.
 */
export function nudgeSelectedVoxels(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  indices: number[],
  dx: number,
  dy: number,
  dz: number
): VolumeResult {
  if (indices.length === 0 || (dx === 0 && dy === 0 && dz === 0)) {
    return { voxels, size, pivot, changed: false };
  }

  const [W, H, D] = size;
  const [pX, pY, pZ] = pivot;
  const WH = W * H;

  const movedEntries: { x: number; y: number; z: number; color: number }[] = [];
  const selectedMask = new Uint8Array(voxels.length);

  let minX = 0, minY = 0, minZ = 0;
  let maxX = W - 1, maxY = H - 1, maxZ = D - 1;

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    if (idx < 0 || idx >= voxels.length || selectedMask[idx]) continue;
    const color = voxels[idx];
    if (color === 0) continue;
    selectedMask[idx] = 1;
    const z = Math.floor(idx / WH);
    const rem = idx - z * WH;
    const y = Math.floor(rem / W);
    const x = rem - y * W;
    const nx = x + dx;
    const ny = y + dy;
    const nz = z + dz;
    if (nx < minX) minX = nx;
    if (ny < minY) minY = ny;
    if (nz < minZ) minZ = nz;
    if (nx > maxX) maxX = nx;
    if (ny > maxY) maxY = ny;
    if (nz > maxZ) maxZ = nz;
    movedEntries.push({ x: nx, y: ny, z: nz, color });
  }

  if (movedEntries.length === 0) {
    return { voxels, size, pivot, changed: false };
  }

  const padL = minX < 0 ? -minX : 0;
  const padB = minY < 0 ? -minY : 0;
  const padK = minZ < 0 ? -minZ : 0;
  const padR = maxX >= W ? maxX - W + 1 : 0;
  const padT = maxY >= H ? maxY - H + 1 : 0;
  const padF = maxZ >= D ? maxZ - D + 1 : 0;

  const newW = W + padL + padR;
  const newH = H + padB + padT;
  const newD = D + padK + padF;
  const newPivot: [number, number, number] = [pX + padL, pY + padB, pZ + padK];
  const newVoxels = new Uint8Array(newW * newH * newD);
  const newWH = newW * newH;

  // Copy non-selected voxels
  for (let z = 0; z < D; z++) {
    const zOld = z * WH;
    const zNew = (z + padK) * newWH;
    for (let y = 0; y < H; y++) {
      const yzOld = zOld + y * W;
      const yzNew = zNew + (y + padB) * newW;
      for (let x = 0; x < W; x++) {
        const oldIdx = yzOld + x;
        if (!selectedMask[oldIdx] && voxels[oldIdx] > 0) {
          newVoxels[yzNew + x + padL] = voxels[oldIdx];
        }
      }
    }
  }

  // Write shifted selection
  const nextSelection: number[] = [];
  for (let i = 0; i < movedEntries.length; i++) {
    const e = movedEntries[i];
    const nx = e.x + padL;
    const ny = e.y + padB;
    const nz = e.z + padK;
    const nIdx = nx + ny * newW + nz * newWH;
    newVoxels[nIdx] = e.color;
    nextSelection.push(nIdx);
  }

  return {
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: newPivot,
    changed: true,
    nextSelection,
  };
}

/**
 * Rotate 90 degrees clockwise around X, Y, or Z axis.
 * When selectionIndices is provided and non-empty, rotates ONLY the selected voxels around their bounding box center.
 */
export function rotateVolume90(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  axis: 'x' | 'y' | 'z',
  selectionIndices?: number[]
): VolumeResult {
  const [W, H, D] = size;
  const [pX, pY, pZ] = pivot;
  const WH = W * H;

  // Selection-scoped 90-degree rotation around selection bounding center
  if (selectionIndices && selectionIndices.length > 0) {
    const mask = new Uint8Array(voxels.length);
    const items: { x: number; y: number; z: number; color: number }[] = [];
    let sMinX = Infinity, sMinY = Infinity, sMinZ = Infinity;
    let sMaxX = -Infinity, sMaxY = -Infinity, sMaxZ = -Infinity;

    for (let i = 0; i < selectionIndices.length; i++) {
      const idx = selectionIndices[i];
      if (idx < 0 || idx >= voxels.length || mask[idx]) continue;
      const col = voxels[idx];
      if (col === 0) continue;
      mask[idx] = 1;
      const z = Math.floor(idx / WH);
      const rem = idx - z * WH;
      const y = Math.floor(rem / W);
      const x = rem - y * W;
      if (x < sMinX) sMinX = x;
      if (y < sMinY) sMinY = y;
      if (z < sMinZ) sMinZ = z;
      if (x > sMaxX) sMaxX = x;
      if (y > sMaxY) sMaxY = y;
      if (z > sMaxZ) sMaxZ = z;
      items.push({ x, y, z, color: col });
    }
    if (items.length === 0) return { voxels, size, pivot, changed: false };

    const cx = (sMinX + sMaxX) * 0.5;
    const cy = (sMinY + sMaxY) * 0.5;
    const cz = (sMinZ + sMaxZ) * 0.5;

    let minX = 0, minY = 0, minZ = 0;
    let maxX = W - 1, maxY = H - 1, maxZ = D - 1;
    const rotated = items.map(it => {
      const rx = it.x - cx;
      const ry = it.y - cy;
      const rz = it.z - cz;
      let nx = it.x, ny = it.y, nz = it.z;
      if (axis === 'y') {
        nx = Math.round(cx + rz);
        ny = it.y;
        nz = Math.round(cz - rx);
      } else if (axis === 'x') {
        nx = it.x;
        ny = Math.round(cy - rz);
        nz = Math.round(cz + ry);
      } else {
        nx = Math.round(cx + ry);
        ny = Math.round(cy - rx);
        nz = it.z;
      }
      if (nx < minX) minX = nx;
      if (ny < minY) minY = ny;
      if (nz < minZ) minZ = nz;
      if (nx > maxX) maxX = nx;
      if (ny > maxY) maxY = ny;
      if (nz > maxZ) maxZ = nz;
      return { x: nx, y: ny, z: nz, color: it.color };
    });

    const padL = minX < 0 ? -minX : 0;
    const padB = minY < 0 ? -minY : 0;
    const padK = minZ < 0 ? -minZ : 0;
    const padR = maxX >= W ? maxX - W + 1 : 0;
    const padT = maxY >= H ? maxY - H + 1 : 0;
    const padF = maxZ >= D ? maxZ - D + 1 : 0;

    const newW = W + padL + padR;
    const newH = H + padB + padT;
    const newD = D + padK + padF;
    const newPivot: [number, number, number] = [pX + padL, pY + padB, pZ + padK];
    const newVoxels = new Uint8Array(newW * newH * newD);
    const newWH = newW * newH;

    for (let z = 0; z < D; z++) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const oldIdx = x + y * W + z * WH;
          if (!mask[oldIdx] && voxels[oldIdx] > 0) {
            newVoxels[(x + padL) + (y + padB) * newW + (z + padK) * newWH] = voxels[oldIdx];
          }
        }
      }
    }

    const nextSelection: number[] = [];
    for (let i = 0; i < rotated.length; i++) {
      const r = rotated[i];
      const nIdx = (r.x + padL) + (r.y + padB) * newW + (r.z + padK) * newWH;
      newVoxels[nIdx] = r.color;
      nextSelection.push(nIdx);
    }

    return {
      voxels: newVoxels,
      size: [newW, newH, newD],
      pivot: newPivot,
      changed: true,
      nextSelection,
      info: `Rotated selection 90° ${axis.toUpperCase()}`,
    };
  }

  // Whole-node 90-degree rotation
  let newW = W, newH = H, newD = D;
  let newPivot: [number, number, number] = [pX, pY, pZ];

  if (axis === 'y') {
    newW = D; newH = H; newD = W;
    newPivot = [pZ, pY, W - pX];
  } else if (axis === 'x') {
    newW = W; newH = D; newD = H;
    newPivot = [pX, Math.min(D, Math.max(0, pY)), Math.floor(H * 0.5)];
  } else {
    newW = H; newH = W; newD = D;
    newPivot = [Math.floor(H * 0.5), Math.min(W, Math.max(0, pY)), pZ];
  }

  const newVoxels = new Uint8Array(newW * newH * newD);
  const newWH = newW * newH;
  let count = 0;

  for (let z = 0; z < D; z++) {
    const zOff = z * WH;
    for (let y = 0; y < H; y++) {
      const yzOff = zOff + y * W;
      for (let x = 0; x < W; x++) {
        const val = voxels[yzOff + x];
        if (val === 0) continue;
        count++;
        let nx = x, ny = y, nz = z;
        if (axis === 'y') {
          nx = z;
          ny = y;
          nz = W - 1 - x;
        } else if (axis === 'x') {
          nx = x;
          ny = D - 1 - z;
          nz = y;
        } else {
          nx = y;
          ny = W - 1 - x;
          nz = z;
        }
        newVoxels[nx + ny * newW + nz * newWH] = val;
      }
    }
  }

  return {
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: newPivot,
    changed: count > 0,
    info: `Rotated 90° ${axis.toUpperCase()}`,
  };
}

/**
 * Flip/mirror voxels along X, Y, or Z within their occupied bounding box (so position stays grounded).
 */
export function flipVolume(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  axis: 'x' | 'y' | 'z',
  selectionIndices?: number[]
): VolumeResult {
  const [W, H, D] = size;
  const WH = W * H;

  if (selectionIndices && selectionIndices.length > 0) {
    const mask = new Uint8Array(voxels.length);
    const items: { x: number; y: number; z: number; color: number }[] = [];
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let i = 0; i < selectionIndices.length; i++) {
      const idx = selectionIndices[i];
      if (idx < 0 || idx >= voxels.length || mask[idx]) continue;
      const col = voxels[idx];
      if (col === 0) continue;
      mask[idx] = 1;
      const z = Math.floor(idx / WH);
      const rem = idx - z * WH;
      const y = Math.floor(rem / W);
      const x = rem - y * W;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
      items.push({ x, y, z, color: col });
    }
    if (items.length === 0) return { voxels, size, pivot, changed: false };

    const next = new Uint8Array(voxels);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      next[it.x + it.y * W + it.z * WH] = 0;
    }

    const nextSelection: number[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const nx = axis === 'x' ? minX + maxX - it.x : it.x;
      const ny = axis === 'y' ? minY + maxY - it.y : it.y;
      const nz = axis === 'z' ? minZ + maxZ - it.z : it.z;
      const nIdx = nx + ny * W + nz * WH;
      next[nIdx] = it.color;
      nextSelection.push(nIdx);
    }

    return {
      voxels: next,
      size,
      pivot,
      changed: true,
      nextSelection,
      info: `Flipped selection ${axis.toUpperCase()}`,
    };
  }

  // Whole-node flip within occupied bounding box
  let minX = W, minY = H, minZ = D;
  let maxX = -1, maxY = -1, maxZ = -1;
  for (let z = 0; z < D; z++) {
    const zOff = z * WH;
    for (let y = 0; y < H; y++) {
      const yzOff = zOff + y * W;
      for (let x = 0; x < W; x++) {
        if (voxels[yzOff + x] > 0) {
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
  if (maxX < 0) return { voxels, size, pivot, changed: false };

  const next = new Uint8Array(voxels.length);
  for (let z = minZ; z <= maxZ; z++) {
    const zOff = z * WH;
    for (let y = minY; y <= maxY; y++) {
      const yzOff = zOff + y * W;
      for (let x = minX; x <= maxX; x++) {
        const val = voxels[yzOff + x];
        if (val === 0) continue;
        const nx = axis === 'x' ? minX + maxX - x : x;
        const ny = axis === 'y' ? minY + maxY - y : y;
        const nz = axis === 'z' ? minZ + maxZ - z : z;
        next[nx + ny * W + nz * WH] = val;
      }
    }
  }

  return {
    voxels: next,
    size,
    pivot,
    changed: true,
    info: `Flipped ${axis.toUpperCase()}`,
  };
}

/**
 * Hollow out completely enclosed interior voxels (all 6 face-neighbors occupied).
 */
export function hollowVolume(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  selectionIndices?: number[]
): VolumeResult {
  const [W, H, D] = size;
  const WH = W * H;
  const next = new Uint8Array(voxels);
  let removed = 0;

  if (selectionIndices && selectionIndices.length > 0) {
    const keptSelection: number[] = [];
    for (let i = 0; i < selectionIndices.length; i++) {
      const idx = selectionIndices[i];
      if (idx < 0 || idx >= voxels.length || voxels[idx] === 0) continue;
      const z = Math.floor(idx / WH);
      const rem = idx - z * WH;
      const y = Math.floor(rem / W);
      const x = rem - y * W;
      const enclosed =
        x > 0 && x < W - 1 &&
        y > 0 && y < H - 1 &&
        z > 0 && z < D - 1 &&
        voxels[idx - 1] > 0 && voxels[idx + 1] > 0 &&
        voxels[idx - W] > 0 && voxels[idx + W] > 0 &&
        voxels[idx - WH] > 0 && voxels[idx + WH] > 0;
      if (enclosed) {
        next[idx] = 0;
        removed++;
      } else {
        keptSelection.push(idx);
      }
    }
    return {
      voxels: next,
      size,
      pivot,
      changed: removed > 0,
      nextSelection: keptSelection,
      info: removed > 0 ? `Hollowed -${removed} vx` : 'Already hollow',
    };
  }

  for (let z = 1; z < D - 1; z++) {
    const zOff = z * WH;
    for (let y = 1; y < H - 1; y++) {
      const yzOff = zOff + y * W;
      for (let x = 1; x < W - 1; x++) {
        const idx = yzOff + x;
        if (voxels[idx] === 0) continue;
        if (
          voxels[idx - 1] > 0 && voxels[idx + 1] > 0 &&
          voxels[idx - W] > 0 && voxels[idx + W] > 0 &&
          voxels[idx - WH] > 0 && voxels[idx + WH] > 0
        ) {
          next[idx] = 0;
          removed++;
        }
      }
    }
  }

  return {
    voxels: next,
    size,
    pivot,
    changed: removed > 0,
    info: removed > 0 ? `Hollowed -${removed} vx` : 'Already hollow',
  };
}

/**
 * Crop node bounds tightly to occupied voxels while keeping world placement identical via pivot adjustment.
 */
export function cropVolume(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number]
): VolumeResult {
  const [W, H, D] = size;
  const [pX, pY, pZ] = pivot;
  const WH = W * H;

  let minX = W, minY = H, minZ = D;
  let maxX = -1, maxY = -1, maxZ = -1;

  for (let z = 0; z < D; z++) {
    const zOff = z * WH;
    for (let y = 0; y < H; y++) {
      const yzOff = zOff + y * W;
      for (let x = 0; x < W; x++) {
        if (voxels[yzOff + x] > 0) {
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

  if (maxX < 0) return { voxels, size, pivot, changed: false, info: 'Empty node' };

  const newW = maxX - minX + 1;
  const newH = maxY - minY + 1;
  const newD = maxZ - minZ + 1;
  if (newW === W && newH === H && newD === D) {
    return { voxels, size, pivot, changed: false, info: `Already tight (${W}×${H}×${D})` };
  }

  const newVoxels = new Uint8Array(newW * newH * newD);
  const newWH = newW * newH;
  for (let z = minZ; z <= maxZ; z++) {
    const zOld = z * WH;
    const zNew = (z - minZ) * newWH;
    for (let y = minY; y <= maxY; y++) {
      const yzOld = zOld + y * W;
      const yzNew = zNew + (y - minY) * newW;
      for (let x = minX; x <= maxX; x++) {
        newVoxels[yzNew + (x - minX)] = voxels[yzOld + x];
      }
    }
  }

  return {
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: [pX - minX, pY - minY, pZ - minZ],
    changed: true,
    nextSelection: [],
    info: `Cropped to ${newW}×${newH}×${newD}`,
  };
}

export interface SmartTrimResult {
  changed: boolean;
  voxels: Uint8Array;
  size: [number, number, number];
  pivot: [number, number, number];
  position: [number, number, number];
  /** Local-space shift applied when clamping an out-of-bounds pivot onto the trimmed box */
  pivotDeltaLocal: [number, number, number];
  /** Parent-space position shift compensating pivotDeltaLocal (0 if pivot was already inside) */
  posDeltaParent: [number, number, number];
  /** Raw trim offset [minX, minY, minZ] stripped from the grid origin */
  trimMin: [number, number, number];
  info: string;
}

/**
 * Auto-trims a part's voxel grid tightly to its occupied voxels while keeping every voxel
 * locked at its exact world-space position. If the existing pivot fell outside the trimmed
 * bounds (common when sculpting inside an oversized 64³ box), clamps the pivot cleanly onto
 * the trimmed part bounds with exact rotation-aware position compensation.
 */
export function trimNodeToOccupiedBounds(node: SceneNode): SmartTrimResult {
  const [W, H, D] = node.size;
  const [pX, pY, pZ] = node.pivot;
  const WH = W * H;

  let minX = W, minY = H, minZ = D;
  let maxX = -1, maxY = -1, maxZ = -1;

  for (let z = 0; z < D; z++) {
    const zOff = z * WH;
    for (let y = 0; y < H; y++) {
      const yzOff = zOff + y * W;
      for (let x = 0; x < W; x++) {
        if (node.voxels[yzOff + x] > 0) {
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

  if (maxX < 0) {
    return {
      changed: false,
      voxels: node.voxels,
      size: node.size,
      pivot: node.pivot,
      position: node.position,
      pivotDeltaLocal: [0, 0, 0],
      posDeltaParent: [0, 0, 0],
      trimMin: [0, 0, 0],
      info: 'Part is empty',
    };
  }

  const newW = maxX - minX + 1;
  const newH = maxY - minY + 1;
  const newD = maxZ - minZ + 1;
  const gridShrunk = newW !== W || newH !== H || newD !== D;

  const shiftedPivot: [number, number, number] = [
    parseFloat((pX - minX).toFixed(2)),
    parseFloat((pY - minY).toFixed(2)),
    parseFloat((pZ - minZ).toFixed(2)),
  ];

  const clampedPivot: [number, number, number] = [
    parseFloat(Math.max(0, Math.min(newW, shiftedPivot[0])).toFixed(2)),
    parseFloat(Math.max(0, Math.min(newH, shiftedPivot[1])).toFixed(2)),
    parseFloat(Math.max(0, Math.min(newD, shiftedPivot[2])).toFixed(2)),
  ];

  const pivotWasOutside =
    Math.abs(clampedPivot[0] - shiftedPivot[0]) > 1e-4 ||
    Math.abs(clampedPivot[1] - shiftedPivot[1]) > 1e-4 ||
    Math.abs(clampedPivot[2] - shiftedPivot[2]) > 1e-4;

  if (!gridShrunk && !pivotWasOutside) {
    return {
      changed: false,
      voxels: node.voxels,
      size: node.size,
      pivot: node.pivot,
      position: node.position,
      pivotDeltaLocal: [0, 0, 0],
      posDeltaParent: [0, 0, 0],
      trimMin: [0, 0, 0],
      info: `Already tight (${W}×${H}×${D})`,
    };
  }

  let newVoxels = node.voxels;
  if (gridShrunk) {
    newVoxels = new Uint8Array(newW * newH * newD);
    const newWH = newW * newH;
    for (let z = minZ; z <= maxZ; z++) {
      const zOld = z * WH;
      const zNew = (z - minZ) * newWH;
      for (let y = minY; y <= maxY; y++) {
        const yzOld = zOld + y * W;
        const yzNew = zNew + (y - minY) * newW;
        for (let x = minX; x <= maxX; x++) {
          newVoxels[yzNew + (x - minX)] = node.voxels[yzOld + x];
        }
      }
    }
  }

  let finalPosition: [number, number, number] = node.position;
  let finalPivot: [number, number, number] = shiftedPivot;
  let pivotDeltaLocal: [number, number, number] = [0, 0, 0];
  let posDeltaParent: [number, number, number] = [0, 0, 0];

  if (pivotWasOutside) {
    const comp = computePivotWithCompensation(
      node.position,
      node.rotation,
      shiftedPivot,
      clampedPivot
    );
    finalPosition = comp.position;
    finalPivot = comp.pivot;
    pivotDeltaLocal = [
      parseFloat((finalPivot[0] - shiftedPivot[0]).toFixed(2)),
      parseFloat((finalPivot[1] - shiftedPivot[1]).toFixed(2)),
      parseFloat((finalPivot[2] - shiftedPivot[2]).toFixed(2)),
    ];
    posDeltaParent = [
      parseFloat((finalPosition[0] - node.position[0]).toFixed(2)),
      parseFloat((finalPosition[1] - node.position[1]).toFixed(2)),
      parseFloat((finalPosition[2] - node.position[2]).toFixed(2)),
    ];
  }

  return {
    changed: true,
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: finalPivot,
    position: finalPosition,
    pivotDeltaLocal,
    posDeltaParent,
    trimMin: [minX, minY, minZ],
    info: gridShrunk
      ? `Fit Bounds: ${W}×${H}×${D} → ${newW}×${newH}×${newD}`
      : `Pivot snapped inside ${newW}×${newH}×${newD}`,
  };
}

/**
 * Upscale occupied volume 2x (each voxel becomes a 2x2x2 block) for high-detail passes.
 * Auto-crops empty padding first so memory stays lean and stays within MAX_SCALE_AXIS.
 */
export function scaleVolume2x(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number]
): VolumeResult {
  const cropped = cropVolume(voxels, size, pivot);
  const srcVox = cropped.changed ? cropped.voxels : voxels;
  const [W, H, D] = cropped.changed ? cropped.size : size;
  const [pX, pY, pZ] = cropped.changed ? cropped.pivot : pivot;

  const newW = W * 2;
  const newH = H * 2;
  const newD = D * 2;
  if (newW > MAX_SCALE_AXIS || newH > MAX_SCALE_AXIS || newD > MAX_SCALE_AXIS) {
    return {
      voxels,
      size,
      pivot,
      changed: false,
      info: `Exceeds max ${MAX_SCALE_AXIS}³ limit`,
    };
  }

  const newVoxels = new Uint8Array(newW * newH * newD);
  const oldWH = W * H;
  const newWH = newW * newH;
  let any = false;

  for (let z = 0; z < D; z++) {
    const zOff = z * oldWH;
    const nz0 = z * 2;
    for (let y = 0; y < H; y++) {
      const yzOff = zOff + y * W;
      const ny0 = y * 2;
      for (let x = 0; x < W; x++) {
        const col = srcVox[yzOff + x];
        if (col === 0) continue;
        any = true;
        const nx0 = x * 2;
        for (let dz = 0; dz < 2; dz++) {
          const zBase = (nz0 + dz) * newWH;
          for (let dy = 0; dy < 2; dy++) {
            const yzBase = zBase + (ny0 + dy) * newW;
            newVoxels[yzBase + nx0] = col;
            newVoxels[yzBase + nx0 + 1] = col;
          }
        }
      }
    }
  }

  if (!any) return { voxels, size, pivot, changed: false, info: 'Empty node' };

  return {
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: [pX * 2, pY * 2, pZ * 2],
    changed: true,
    nextSelection: [],
    info: `Scaled 2× (${newW}×${newH}×${newD})`,
  };
}

/**
 * Downscale volume 0.5x (2x2x2 blocks merged via majority non-zero color) for rapid blockout.
 */
export function scaleVolumeHalf(
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number]
): VolumeResult {
  const [W, H, D] = size;
  const [pX, pY, pZ] = pivot;
  if (W <= 1 && H <= 1 && D <= 1) {
    return { voxels, size, pivot, changed: false, info: 'Minimum size 1³' };
  }

  const newW = Math.max(1, Math.ceil(W / 2));
  const newH = Math.max(1, Math.ceil(H / 2));
  const newD = Math.max(1, Math.ceil(D / 2));
  const newVoxels = new Uint8Array(newW * newH * newD);
  const oldWH = W * H;
  const newWH = newW * newH;
  const colorCounts = new Map<number, number>();
  let any = false;

  for (let nz = 0; nz < newD; nz++) {
    const z0 = nz * 2;
    const z1 = Math.min(D - 1, z0 + 1);
    for (let ny = 0; ny < newH; ny++) {
      const y0 = ny * 2;
      const y1 = Math.min(H - 1, y0 + 1);
      for (let nx = 0; nx < newW; nx++) {
        const x0 = nx * 2;
        const x1 = Math.min(W - 1, x0 + 1);
        colorCounts.clear();
        let bestColor = 0;
        let bestCount = 0;

        for (let z = z0; z <= z1; z++) {
          const zOff = z * oldWH;
          for (let y = y0; y <= y1; y++) {
            const yzOff = zOff + y * W;
            for (let x = x0; x <= x1; x++) {
              const col = voxels[yzOff + x];
              if (col > 0) {
                const c = (colorCounts.get(col) || 0) + 1;
                colorCounts.set(col, c);
                if (c > bestCount) {
                  bestCount = c;
                  bestColor = col;
                }
              }
            }
          }
        }

        if (bestColor > 0) {
          any = true;
          newVoxels[nx + ny * newW + nz * newWH] = bestColor;
        }
      }
    }
  }

  if (!any) return { voxels, size, pivot, changed: false, info: 'Empty node' };

  return {
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: [Math.round(pX / 2), Math.round(pY / 2), Math.round(pZ / 2)],
    changed: true,
    nextSelection: [],
    info: `Scaled ½× (${newW}×${newH}×${newD})`,
  };
}

/**
 * Captures a reusable 3D Pattern Stamp from either a selection or a full node (trimmed to occupied bounds).
 */
export function captureVoxelStamp(
  voxels: Uint8Array,
  size: [number, number, number],
  name: string,
  selectionIndices?: number[]
): VoxelStamp | null {
  const [W, H, D] = size;
  const WH = W * H;
  const raw: { x: number; y: number; z: number; color: number }[] = [];

  if (selectionIndices && selectionIndices.length > 0) {
    const seen = new Set<number>();
    for (let i = 0; i < selectionIndices.length; i++) {
      const idx = selectionIndices[i];
      if (idx < 0 || idx >= voxels.length || seen.has(idx)) continue;
      seen.add(idx);
      const color = voxels[idx];
      if (color === 0) continue;
      const z = Math.floor(idx / WH);
      const rem = idx - z * WH;
      const y = Math.floor(rem / W);
      const x = rem - y * W;
      raw.push({ x, y, z, color });
    }
  } else {
    for (let z = 0; z < D; z++) {
      const zOff = z * WH;
      for (let y = 0; y < H; y++) {
        const yzOff = zOff + y * W;
        for (let x = 0; x < W; x++) {
          const color = voxels[yzOff + x];
          if (color > 0) raw.push({ x, y, z, color });
        }
      }
    }
  }

  if (raw.length === 0) return null;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  }

  const sW = maxX - minX + 1;
  const sH = maxY - minY + 1;
  const sD = maxZ - minZ + 1;

  return {
    id: `stamp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: name.trim() || 'Stamp',
    size: [sW, sH, sD],
    voxels: raw.map(v => ({
      x: v.x - minX,
      y: v.y - minY,
      z: v.z - minZ,
      color: v.color,
    })),
  };
}

/**
 * Rotates a 3D Stamp's local voxel coordinates around Y by quarterTurns * 90° (0..3)
 * and centers X/Z around the stamp's footprint with Y starting at 0 (bottom-aligned for placement).
 */
export function getRotatedStampOffsets(
  stamp: VoxelStamp,
  quarterTurns: number
): { dx: number; dy: number; dz: number; color: number }[] {
  const turns = ((quarterTurns % 4) + 4) % 4;
  const [W, , D] = stamp.size;
  const rW = turns % 2 === 0 ? W : D;
  const rD = turns % 2 === 0 ? D : W;
  const halfX = Math.floor(rW / 2);
  const halfZ = Math.floor(rD / 2);

  return stamp.voxels.map(v => {
    let rx = v.x;
    let rz = v.z;
    if (turns === 1) {
      rx = v.z;
      rz = W - 1 - v.x;
    } else if (turns === 2) {
      rx = W - 1 - v.x;
      rz = D - 1 - v.z;
    } else if (turns === 3) {
      rx = D - 1 - v.z;
      rz = v.x;
    }
    return {
      dx: rx - halfX,
      dy: v.y,
      dz: rz - halfZ,
      color: v.color,
    };
  });
}

/**
 * Returns a masked copy of voxels where coordinates strictly greater than slice.layer
 * along the active slice axis are zeroed out (for 2D Slice / Layer Editing).
 */
export function buildSlicedVoxels(
  voxels: Uint8Array,
  size: [number, number, number],
  slice: SliceSettings
): Uint8Array {
  if (slice.axis === 'off' || voxels.length === 0) return voxels;
  const [W, H, D] = size;
  const WH = W * H;
  const out = new Uint8Array(voxels.length);
  const maxLayer = slice.layer;

  if (slice.axis === 'y') {
    const yLim = Math.min(H - 1, Math.max(0, maxLayer));
    for (let z = 0; z < D; z++) {
      const zOff = z * WH;
      for (let y = 0; y <= yLim; y++) {
        const rowStart = zOff + y * W;
        out.set(voxels.subarray(rowStart, rowStart + W), rowStart);
      }
    }
  } else if (slice.axis === 'z') {
    const zLim = Math.min(D - 1, Math.max(0, maxLayer));
    const copyLen = (zLim + 1) * WH;
    out.set(voxels.subarray(0, Math.min(voxels.length, copyLen)), 0);
  } else {
    const xLim = Math.min(W - 1, Math.max(0, maxLayer));
    for (let z = 0; z < D; z++) {
      const zOff = z * WH;
      for (let y = 0; y < H; y++) {
        const rowStart = zOff + y * W;
        for (let x = 0; x <= xLim; x++) {
          out[rowStart + x] = voxels[rowStart + x];
        }
      }
    }
  }
  return out;
}

/**
 * Computes a new node.position when changing node.pivot so the voxel mesh stays visually
 * stationary in world/parent space regardless of the node's current Euler rotation.
 */
export function computePivotWithCompensation(
  currentPos: [number, number, number],
  currentRotDeg: [number, number, number],
  currentPivot: [number, number, number],
  nextPivot: [number, number, number]
): { position: [number, number, number]; pivot: [number, number, number] } {
  const deltaLocal = new THREE.Vector3(
    nextPivot[0] - currentPivot[0],
    nextPivot[1] - currentPivot[1],
    nextPivot[2] - currentPivot[2]
  );
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(currentRotDeg[0]),
    THREE.MathUtils.degToRad(currentRotDeg[1]),
    THREE.MathUtils.degToRad(currentRotDeg[2]),
    'XYZ'
  );
  deltaLocal.applyEuler(euler);

  return {
    position: [
      parseFloat((currentPos[0] + deltaLocal.x).toFixed(2)),
      parseFloat((currentPos[1] + deltaLocal.y).toFixed(2)),
      parseFloat((currentPos[2] + deltaLocal.z).toFixed(2)),
    ],
    pivot: [
      parseFloat(nextPivot[0].toFixed(2)),
      parseFloat(nextPivot[1].toFixed(2)),
      parseFloat(nextPivot[2].toFixed(2)),
    ],
  };
}

export interface AutoPivotOriginResult {
  changed: boolean;
  position: [number, number, number];
  pivot: [number, number, number];
  /** Local-space shift applied to the node's pivot (direct children shift by -pivotDeltaLocal) */
  pivotDeltaLocal: [number, number, number];
  /** Parent-space position shift applied to the node (keyframes shift by posDeltaParent) */
  posDeltaParent: [number, number, number];
}

/**
 * Automatically snaps a part's 3D pivot point to World Origin (0, 0, 0) while keeping
 * its voxel geometry (and any direct children via inverse pivotDeltaLocal) completely stationary.
 * Handles arbitrary Euler rotations and nested parent-child hierarchies accurately.
 */
export function computePivotToWorldOrigin(
  node: SceneNode,
  allNodes: SceneNode[]
): AutoPivotOriginResult {
  const byId = new Map<string, SceneNode>();
  for (const n of allNodes) byId.set(n.id, n);

  const buildLocalMatrix = (n: SceneNode): THREE.Matrix4 => {
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(n.rotation[0]),
      THREE.MathUtils.degToRad(n.rotation[1]),
      THREE.MathUtils.degToRad(n.rotation[2]),
      'XYZ'
    );
    const quat = new THREE.Quaternion().setFromEuler(euler);
    return new THREE.Matrix4().compose(
      new THREE.Vector3(n.position[0], n.position[1], n.position[2]),
      quat,
      new THREE.Vector3(1, 1, 1)
    );
  };

  // Walk ancestor chain (with cycle guard) to compute parent world matrix
  const ancestors: SceneNode[] = [];
  const visited = new Set<string>([node.id]);
  let curParentId = node.parentId;
  while (curParentId && !visited.has(curParentId)) {
    visited.add(curParentId);
    const parentNode = byId.get(curParentId);
    if (!parentNode) break;
    ancestors.push(parentNode);
    curParentId = parentNode.parentId;
  }

  const parentWorldMat = new THREE.Matrix4();
  for (let i = ancestors.length - 1; i >= 0; i--) {
    parentWorldMat.multiply(buildLocalMatrix(ancestors[i]));
  }

  const nodeLocalMat = buildLocalMatrix(node);
  const nodeWorldMat = parentWorldMat.clone().multiply(nodeLocalMat);

  // World origin (0,0,0) expressed in node's local space = shift to apply to node.pivot
  const invNodeWorld = nodeWorldMat.clone().invert();
  const deltaLocalVec = new THREE.Vector3(0, 0, 0).applyMatrix4(invNodeWorld);

  // World origin (0,0,0) expressed in parent's local space = new node.position (exact [0,0,0] for root parts)
  const invParentWorld = parentWorldMat.clone().invert();
  const nextPosVec = node.parentId
    ? new THREE.Vector3(0, 0, 0).applyMatrix4(invParentWorld)
    : new THREE.Vector3(0, 0, 0);

  const clean = (v: number): number => {
    const r = parseFloat(v.toFixed(2));
    return Object.is(r, -0) ? 0 : r;
  };

  const nextPosition: [number, number, number] = [
    clean(nextPosVec.x),
    clean(nextPosVec.y),
    clean(nextPosVec.z),
  ];
  const nextPivot: [number, number, number] = [
    clean(node.pivot[0] + deltaLocalVec.x),
    clean(node.pivot[1] + deltaLocalVec.y),
    clean(node.pivot[2] + deltaLocalVec.z),
  ];
  const pivotDeltaLocal: [number, number, number] = [
    clean(nextPivot[0] - node.pivot[0]),
    clean(nextPivot[1] - node.pivot[1]),
    clean(nextPivot[2] - node.pivot[2]),
  ];
  const posDeltaParent: [number, number, number] = [
    clean(nextPosition[0] - node.position[0]),
    clean(nextPosition[1] - node.position[1]),
    clean(nextPosition[2] - node.position[2]),
  ];

  const changed =
    Math.abs(posDeltaParent[0]) > 1e-4 ||
    Math.abs(posDeltaParent[1]) > 1e-4 ||
    Math.abs(posDeltaParent[2]) > 1e-4 ||
    Math.abs(pivotDeltaLocal[0]) > 1e-4 ||
    Math.abs(pivotDeltaLocal[1]) > 1e-4 ||
    Math.abs(pivotDeltaLocal[2]) > 1e-4;

  return {
    changed,
    position: nextPosition,
    pivot: nextPivot,
    pivotDeltaLocal,
    posDeltaParent,
  };
}

export type AutoPivotMode = 'center' | 'bottom' | 'top' | 'origin';

/**
 * Automatically snaps a part's 3D pivot point to:
 * - 'center': exact 3D geometric center of occupied voxels (or children for controllers)
 * - 'bottom': horizontal center (X/Z) + bottom Y of occupied voxels
 * - 'top':    horizontal center (X/Z) + top Y of occupied voxels
 * - 'origin': World Origin (0, 0, 0)
 * Voxels, direct children, and animations stay completely stationary in world space.
 */
export function computeAutoPivot(
  node: SceneNode,
  allNodes: SceneNode[],
  mode: AutoPivotMode = 'center'
): AutoPivotOriginResult {
  if (mode === 'origin') {
    return computePivotToWorldOrigin(node, allNodes);
  }

  const clean = (v: number): number => {
    const r = parseFloat(v.toFixed(2));
    return Object.is(r, -0) ? 0 : r;
  };

  if (node.isController) {
    const directChildren = allNodes.filter(n => n.parentId === node.id);
    if (directChildren.length === 0) {
      return computePivotToWorldOrigin(node, allNodes);
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const c of directChildren) {
      if (c.position[0] < minX) minX = c.position[0];
      if (c.position[0] > maxX) maxX = c.position[0];
      if (c.position[1] < minY) minY = c.position[1];
      if (c.position[1] > maxY) maxY = c.position[1];
      if (c.position[2] < minZ) minZ = c.position[2];
      if (c.position[2] > maxZ) maxZ = c.position[2];
    }
    const dx = clean((minX + maxX) * 0.5);
    const dy = clean(
      mode === 'bottom' ? minY : mode === 'top' ? maxY : (minY + maxY) * 0.5
    );
    const dz = clean((minZ + maxZ) * 0.5);

    const deltaVec = new THREE.Vector3(dx, dy, dz);
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(node.rotation[0]),
      THREE.MathUtils.degToRad(node.rotation[1]),
      THREE.MathUtils.degToRad(node.rotation[2]),
      'XYZ'
    );
    deltaVec.applyEuler(euler);

    const nextPosition: [number, number, number] = [
      clean(node.position[0] + deltaVec.x),
      clean(node.position[1] + deltaVec.y),
      clean(node.position[2] + deltaVec.z),
    ];
    const posDeltaParent: [number, number, number] = [
      clean(nextPosition[0] - node.position[0]),
      clean(nextPosition[1] - node.position[1]),
      clean(nextPosition[2] - node.position[2]),
    ];
    const pivotDeltaLocal: [number, number, number] = [dx, dy, dz];
    const changed =
      Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4;

    return {
      changed,
      position: nextPosition,
      pivot: [...node.pivot] as [number, number, number],
      pivotDeltaLocal,
      posDeltaParent,
    };
  }

  const [W, H, D] = node.size;
  const WH = W * H;
  let minX = W;
  let maxX = -1;
  let minY = H;
  let maxY = -1;
  let minZ = D;
  let maxZ = -1;

  for (let z = 0; z < D; z++) {
    const zOff = z * WH;
    for (let y = 0; y < H; y++) {
      const yzOff = zOff + y * W;
      for (let x = 0; x < W; x++) {
        if (node.voxels[yzOff + x] !== 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }
    }
  }

  const hasVoxels = maxX >= 0;
  const targetX = hasVoxels ? (minX + maxX + 1) * 0.5 : W * 0.5;
  const targetZ = hasVoxels ? (minZ + maxZ + 1) * 0.5 : D * 0.5;
  const targetY =
    mode === 'bottom'
      ? hasVoxels
        ? minY
        : 0
      : mode === 'top'
        ? hasVoxels
          ? maxY + 1
          : H
        : hasVoxels
          ? (minY + maxY + 1) * 0.5
          : H * 0.5;

  const comp = computePivotWithCompensation(
    node.position,
    node.rotation,
    node.pivot,
    [targetX, targetY, targetZ]
  );

  const nextPosition: [number, number, number] = [
    clean(comp.position[0]),
    clean(comp.position[1]),
    clean(comp.position[2]),
  ];
  const nextPivot: [number, number, number] = [
    clean(comp.pivot[0]),
    clean(comp.pivot[1]),
    clean(comp.pivot[2]),
  ];
  const pivotDeltaLocal: [number, number, number] = [
    clean(nextPivot[0] - node.pivot[0]),
    clean(nextPivot[1] - node.pivot[1]),
    clean(nextPivot[2] - node.pivot[2]),
  ];
  const posDeltaParent: [number, number, number] = [
    clean(nextPosition[0] - node.position[0]),
    clean(nextPosition[1] - node.position[1]),
    clean(nextPosition[2] - node.position[2]),
  ];

  const changed =
    Math.abs(posDeltaParent[0]) > 1e-4 ||
    Math.abs(posDeltaParent[1]) > 1e-4 ||
    Math.abs(posDeltaParent[2]) > 1e-4 ||
    Math.abs(pivotDeltaLocal[0]) > 1e-4 ||
    Math.abs(pivotDeltaLocal[1]) > 1e-4 ||
    Math.abs(pivotDeltaLocal[2]) > 1e-4;

  return {
    changed,
    position: nextPosition,
    pivot: nextPivot,
    pivotDeltaLocal,
    posDeltaParent,
  };
}

/**
 * Picks a slightly jittered shade from the active palette (matching closest lightness-shifted RGB)
 * so Paint Color Jitter adds organic micro-variation without creating new palette entries.
 */
export function findJitteredPaletteColor(
  baseColorIdx: number,
  jitterPercent: number,
  palette: PaletteColor[]
): number {
  if (jitterPercent <= 0) return baseColorIdx;
  const base = palette[baseColorIdx];
  if (!base) return baseColorIdx;

  const strength = (jitterPercent / 100) * 44; // up to ±44 RGB shift at 100%
  const lumaShift = (Math.random() * 2 - 1) * strength;
  const tintR = (Math.random() * 2 - 1) * strength * 0.25;
  const tintG = (Math.random() * 2 - 1) * strength * 0.25;
  const tintB = (Math.random() * 2 - 1) * strength * 0.25;

  const tr = Math.max(0, Math.min(255, base.r + lumaShift + tintR));
  const tg = Math.max(0, Math.min(255, base.g + lumaShift + tintG));
  const tb = Math.max(0, Math.min(255, base.b + lumaShift + tintB));

  let bestIdx = baseColorIdx;
  let bestDist = Infinity;
  for (let i = 1; i < palette.length; i++) {
    const c = palette[i];
    if (!c || (c.r === 0 && c.g === 0 && c.b === 0 && c.a === 0)) continue;
    // Keep same material category (don't accidentally jitter matte into glass/emissive)
    if ((c.materialType || 'diffuse') !== (base.materialType || 'diffuse')) continue;
    const dr = c.r - tr;
    const dg = c.g - tg;
    const db = c.b - tb;
    const d = dr * dr + dg * dg + db * db;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function buildNodeWorldMatrix(node: SceneNode, allNodes: SceneNode[]): THREE.Matrix4 {
  const chain: SceneNode[] = [];
  let cur: SceneNode | undefined = node;
  const guard = new Set<string>();
  while (cur && !guard.has(cur.id)) {
    guard.add(cur.id);
    chain.push(cur);
    cur = cur.parentId ? allNodes.find(n => n.id === cur!.parentId) : undefined;
  }
  const world = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3(1, 1, 1);

  for (let i = chain.length - 1; i >= 0; i--) {
    const n = chain[i];
    pos.set(n.position[0], n.position[1], n.position[2]);
    euler.set(
      THREE.MathUtils.degToRad(n.rotation[0]),
      THREE.MathUtils.degToRad(n.rotation[1]),
      THREE.MathUtils.degToRad(n.rotation[2]),
      'XYZ'
    );
    quat.setFromEuler(euler);
    local.compose(pos, quat, scale);
    world.multiply(local);
  }
  return world;
}

/**
 * Performs a 3D CSG Boolean operation (Union / Subtract / Intersect) between `targetNode` and `toolNode`,
 * transforming `toolNode`'s voxels into `targetNode`'s local grid space (honoring hierarchy, rotation, and pivot).
 */
export function booleanNodesOperation(
  targetNode: SceneNode,
  toolNode: SceneNode,
  allNodes: SceneNode[],
  op: NodeBooleanOp
): VolumeResult {
  const [tW, tH, tD] = targetNode.size;
  const [oW, oH, oD] = toolNode.size;
  if (tW <= 0 || tH <= 0 || tD <= 0 || oW <= 0 || oH <= 0 || oD <= 0) {
    return { voxels: targetNode.voxels, size: targetNode.size, pivot: targetNode.pivot, changed: false };
  }

  const targetWorld = buildNodeWorldMatrix(targetNode, allNodes);
  const targetInv = targetWorld.clone().invert();
  const toolWorld = buildNodeWorldMatrix(toolNode, allNodes);
  const toolToTarget = new THREE.Matrix4().multiplyMatrices(targetInv, toolWorld);

  const [tPx, tPy, tPz] = targetNode.pivot;
  const [oPx, oPy, oPz] = toolNode.pivot;
  const oWH = oW * oH;

  // Map every solid voxel in toolNode to targetNode integer voxel coordinates
  const mappedTool: { x: number; y: number; z: number; color: number }[] = [];
  const pt = new THREE.Vector3();
  let minX = 0, minY = 0, minZ = 0;
  let maxX = tW - 1, maxY = tH - 1, maxZ = tD - 1;

  for (let z = 0; z < oD; z++) {
    const zOff = z * oWH;
    for (let y = 0; y < oH; y++) {
      const yzOff = zOff + y * oW;
      for (let x = 0; x < oW; x++) {
        const col = toolNode.voxels[yzOff + x];
        if (col === 0) continue;
        pt.set(x - oPx + 0.5, y - oPy + 0.5, z - oPz + 0.5);
        pt.applyMatrix4(toolToTarget);
        const tx = Math.floor(pt.x + tPx);
        const ty = Math.floor(pt.y + tPy);
        const tz = Math.floor(pt.z + tPz);
        mappedTool.push({ x: tx, y: ty, z: tz, color: col });
        if (op === 'union') {
          if (tx < minX) minX = tx;
          if (ty < minY) minY = ty;
          if (tz < minZ) minZ = tz;
          if (tx > maxX) maxX = tx;
          if (ty > maxY) maxY = ty;
          if (tz > maxZ) maxZ = tz;
        }
      }
    }
  }

  if (mappedTool.length === 0) {
    if (op === 'intersect') {
      return {
        voxels: new Uint8Array(targetNode.voxels.length),
        size: [...targetNode.size] as [number, number, number],
        pivot: [...targetNode.pivot] as [number, number, number],
        changed: true,
        info: 'Intersect cleared (empty partner)',
      };
    }
    return { voxels: targetNode.voxels, size: targetNode.size, pivot: targetNode.pivot, changed: false };
  }

  if (op === 'union') {
    const padL = minX < 0 ? -minX : 0;
    const padB = minY < 0 ? -minY : 0;
    const padK = minZ < 0 ? -minZ : 0;
    const newW = Math.min(256, maxX - minX + 1);
    const newH = Math.min(256, maxY - minY + 1);
    const newD = Math.min(256, maxZ - minZ + 1);
    const newWH = newW * newH;
    const out = new Uint8Array(newW * newH * newD);
    const tWH = tW * tH;

    for (let z = 0; z < tD; z++) {
      for (let y = 0; y < tH; y++) {
        for (let x = 0; x < tW; x++) {
          const val = targetNode.voxels[x + y * tW + z * tWH];
          if (val === 0) continue;
          const nx = x + padL;
          const ny = y + padB;
          const nz = z + padK;
          if (nx >= 0 && nx < newW && ny >= 0 && ny < newH && nz >= 0 && nz < newD) {
            out[nx + ny * newW + nz * newWH] = val;
          }
        }
      }
    }

    let added = 0;
    for (let i = 0; i < mappedTool.length; i++) {
      const m = mappedTool[i];
      const nx = m.x + padL;
      const ny = m.y + padB;
      const nz = m.z + padK;
      if (nx >= 0 && nx < newW && ny >= 0 && ny < newH && nz >= 0 && nz < newD) {
        const idx = nx + ny * newW + nz * newWH;
        if (out[idx] === 0) added++;
        out[idx] = m.color;
      }
    }

    return {
      voxels: out,
      size: [newW, newH, newD],
      pivot: [tPx + padL, tPy + padB, tPz + padK],
      changed: true,
      info: `Union merged +${added} vx from ${toolNode.name}`,
    };
  }

  const tWH = tW * tH;
  const out = new Uint8Array(targetNode.voxels);

  if (op === 'subtract') {
    let removed = 0;
    for (let i = 0; i < mappedTool.length; i++) {
      const m = mappedTool[i];
      if (m.x < 0 || m.x >= tW || m.y < 0 || m.y >= tH || m.z < 0 || m.z >= tD) continue;
      const idx = m.x + m.y * tW + m.z * tWH;
      if (out[idx] > 0) {
        out[idx] = 0;
        removed++;
      }
    }
    return {
      voxels: out,
      size: [...targetNode.size] as [number, number, number],
      pivot: [...targetNode.pivot] as [number, number, number],
      changed: removed > 0,
      info: removed > 0 ? `Subtracted ${removed} vx (${toolNode.name})` : 'No overlap to subtract',
    };
  }

  // Intersect: keep ONLY target voxels that also exist in toolNode
  const toolMask = new Uint8Array(tW * tH * tD);
  for (let i = 0; i < mappedTool.length; i++) {
    const m = mappedTool[i];
    if (m.x < 0 || m.x >= tW || m.y < 0 || m.y >= tH || m.z < 0 || m.z >= tD) continue;
    toolMask[m.x + m.y * tW + m.z * tWH] = 1;
  }

  let kept = 0;
  let removed = 0;
  for (let i = 0; i < out.length; i++) {
    if (out[i] > 0) {
      if (toolMask[i]) {
        kept++;
      } else {
        out[i] = 0;
        removed++;
      }
    }
  }

  return {
    voxels: out,
    size: [...targetNode.size] as [number, number, number],
    pivot: [...targetNode.pivot] as [number, number, number],
    changed: removed > 0,
    info: `Intersect kept ${kept} vx`,
  };
}

/**
 * Resize a Part's voxel grid to custom [W, H, D] dimensions (4–256 per axis).
 * - Empty parts cleanly recenter their pivot to [round(W/2), 0, round(D/2)] while keeping world position.
 * - Occupied parts preserve existing voxels bottom-aligned (Y=0) & horizontally centered (X/Z),
 *   shifting pivot to lock world coordinates and clamping offsets so voxels are preserved whenever they fit.
 */
export function resizeNodeVolume(
  node: SceneNode,
  targetSize: [number, number, number]
): SmartTrimResult {
  const [W, H, D] = node.size;
  const clampAxis = (v: number, fallback: number) =>
    Math.max(4, Math.min(256, Math.round(Number.isFinite(v) ? v : fallback)));

  const newW = clampAxis(targetSize[0], W);
  const newH = clampAxis(targetSize[1], H);
  const newD = clampAxis(targetSize[2], D);

  if (newW === W && newH === H && newD === D) {
    return {
      changed: false,
      voxels: node.voxels,
      size: node.size,
      pivot: node.pivot,
      position: node.position,
      pivotDeltaLocal: [0, 0, 0],
      posDeltaParent: [0, 0, 0],
      trimMin: [0, 0, 0],
      info: `Already ${W}×${H}×${D}`,
    };
  }

  let minX = W, minY = H, minZ = D;
  let maxX = -1, maxY = -1, maxZ = -1;
  const scanWH = W * H;
  for (let z = 0; z < D; z++) {
    const zOff = z * scanWH;
    for (let y = 0; y < H; y++) {
      const yzOff = zOff + y * W;
      for (let x = 0; x < W; x++) {
        if (node.voxels[yzOff + x] > 0) {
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
  const occupied =
    maxX >= 0
      ? {
          minX,
          minY,
          minZ,
          maxX,
          maxY,
          maxZ,
          width: maxX - minX + 1,
          height: maxY - minY + 1,
          depth: maxZ - minZ + 1,
        }
      : null;

  const newVoxels = new Uint8Array(newW * newH * newD);

  if (!occupied) {
    const nextPivot: [number, number, number] = [
      Math.round(newW / 2),
      0,
      Math.round(newD / 2),
    ];
    return {
      changed: true,
      voxels: newVoxels,
      size: [newW, newH, newD],
      pivot: nextPivot,
      position: node.position,
      pivotDeltaLocal: [0, 0, 0],
      posDeltaParent: [0, 0, 0],
      trimMin: [0, 0, 0],
      info: `Resized ${W}×${H}×${D} → ${newW}×${newH}×${newD}`,
    };
  }

  // Default anchor: center X & Z, bottom-align Y so objects resting on floors stay grounded
  let offsetX = Math.floor((newW - W) / 2);
  let offsetY = 0;
  let offsetZ = Math.floor((newD - D) / 2);

  // If occupied voxels fit inside the new axis size, clamp offset so zero voxels are clipped
  if (occupied.width <= newW) {
    offsetX = Math.max(-occupied.minX, Math.min(newW - 1 - occupied.maxX, offsetX));
  }
  if (occupied.height <= newH) {
    offsetY = Math.max(-occupied.minY, Math.min(newH - 1 - occupied.maxY, offsetY));
  }
  if (occupied.depth <= newD) {
    offsetZ = Math.max(-occupied.minZ, Math.min(newD - 1 - occupied.maxZ, offsetZ));
  }

  const oldWH = W * H;
  const newWH = newW * newH;
  let clippedCount = 0;

  for (let z = occupied.minZ; z <= occupied.maxZ; z++) {
    const nz = z + offsetZ;
    const zOld = z * oldWH;
    const zNew = nz * newWH;
    for (let y = occupied.minY; y <= occupied.maxY; y++) {
      const ny = y + offsetY;
      const yzOld = zOld + y * W;
      const yzNew = zNew + ny * newW;
      for (let x = occupied.minX; x <= occupied.maxX; x++) {
        const col = node.voxels[yzOld + x];
        if (col === 0) continue;
        const nx = x + offsetX;
        if (nx >= 0 && nx < newW && ny >= 0 && ny < newH && nz >= 0 && nz < newD) {
          newVoxels[yzNew + nx] = col;
        } else {
          clippedCount++;
        }
      }
    }
  }

  const shiftedPivot: [number, number, number] = [
    parseFloat((node.pivot[0] + offsetX).toFixed(2)),
    parseFloat((node.pivot[1] + offsetY).toFixed(2)),
    parseFloat((node.pivot[2] + offsetZ).toFixed(2)),
  ];

  const clampedPivot: [number, number, number] = [
    parseFloat(Math.max(0, Math.min(newW, shiftedPivot[0])).toFixed(2)),
    parseFloat(Math.max(0, Math.min(newH, shiftedPivot[1])).toFixed(2)),
    parseFloat(Math.max(0, Math.min(newD, shiftedPivot[2])).toFixed(2)),
  ];

  const pivotWasOutside =
    Math.abs(clampedPivot[0] - shiftedPivot[0]) > 1e-4 ||
    Math.abs(clampedPivot[1] - shiftedPivot[1]) > 1e-4 ||
    Math.abs(clampedPivot[2] - shiftedPivot[2]) > 1e-4;

  let finalPosition: [number, number, number] = node.position;
  let finalPivot: [number, number, number] = shiftedPivot;
  let pivotDeltaLocal: [number, number, number] = [0, 0, 0];
  let posDeltaParent: [number, number, number] = [0, 0, 0];

  if (pivotWasOutside) {
    const comp = computePivotWithCompensation(
      node.position,
      node.rotation,
      shiftedPivot,
      clampedPivot
    );
    finalPosition = comp.position;
    finalPivot = comp.pivot;
    pivotDeltaLocal = [
      parseFloat((finalPivot[0] - shiftedPivot[0]).toFixed(2)),
      parseFloat((finalPivot[1] - shiftedPivot[1]).toFixed(2)),
      parseFloat((finalPivot[2] - shiftedPivot[2]).toFixed(2)),
    ];
    posDeltaParent = [
      parseFloat((finalPosition[0] - node.position[0]).toFixed(2)),
      parseFloat((finalPosition[1] - node.position[1]).toFixed(2)),
      parseFloat((finalPosition[2] - node.position[2]).toFixed(2)),
    ];
  }

  return {
    changed: true,
    voxels: newVoxels,
    size: [newW, newH, newD],
    pivot: finalPivot,
    position: finalPosition,
    pivotDeltaLocal,
    posDeltaParent,
    trimMin: [-offsetX, -offsetY, -offsetZ],
    info:
      clippedCount > 0
        ? `Resized ${W}×${H}×${D} → ${newW}×${newH}×${newD} (${clippedCount} vx clipped)`
        : `Resized ${W}×${H}×${D} → ${newW}×${newH}×${newD}`,
  };
}



