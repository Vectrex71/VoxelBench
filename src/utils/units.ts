/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SceneNode, UnitScalePreset } from '../types/voxel';

export interface UnitScaleConfig {
  id: UnitScalePreset;
  label: string;
  shortLabel: string;
  voxelsPerMeter: number | null; // null = abstract voxels only (MagicaVoxel style)
  description: string;
}

export const UNIT_SCALE_PRESETS: UnitScaleConfig[] = [
  {
    id: 'none',
    label: 'Voxels (Free)',
    shortLabel: 'Voxels',
    voxelsPerMeter: null,
    description: 'MagicaVoxel style — 1 voxel = 1 unit',
  },
  {
    id: 'voxedit32',
    label: 'VoxEdit (32 vx = 1m)',
    shortLabel: '32 vx = 1m',
    voxelsPerMeter: 32,
    description: '1 vx = 3.125 cm · Props & Sandbox assets',
  },
  {
    id: 'block16',
    label: 'Block (16 vx = 1m)',
    shortLabel: '16 vx = 1m',
    voxelsPerMeter: 16,
    description: '1 vx = 6.25 cm · Classic voxel games',
  },
  {
    id: 'metric10',
    label: 'Metric (10 vx = 1m)',
    shortLabel: '10 vx = 1m',
    voxelsPerMeter: 10,
    description: '1 vx = 10 cm · Decimal game scale',
  },
  {
    id: 'world1',
    label: 'World (1 vx = 1m)',
    shortLabel: '1 vx = 1m',
    voxelsPerMeter: 1,
    description: '1 vx = 1.00 m · Architecture & terrain',
  },
];

export function getUnitScaleConfig(preset?: UnitScalePreset): UnitScaleConfig {
  return UNIT_SCALE_PRESETS.find(p => p.id === preset) || UNIT_SCALE_PRESETS[1];
}

export function getVoxelsPerMeter(preset?: UnitScalePreset): number | null {
  return getUnitScaleConfig(preset).voxelsPerMeter;
}

/**
 * Formats a voxel distance in meters with 2 decimals (e.g. "1.00m", "0.50m").
 */
export function formatMetersFixed(voxels: number, voxelsPerMeter: number): string {
  return `${(voxels / voxelsPerMeter).toFixed(2)}m`;
}

/**
 * Formats a voxel distance concisely for UI badges & tool sliders:
 * - >= 0.1m or 0: meters with trimmed trailing zeros ("1m", "2m", "1.5m", "0.25m")
 * - < 0.1m: centimeters ("3.1cm", "6.3cm")
 */
export function formatMetricCompact(voxels: number, voxelsPerMeter: number): string {
  if (Math.abs(voxels) < 1e-6) return '0m';
  const meters = voxels / voxelsPerMeter;
  if (Math.abs(meters) < 0.1) {
    const cm = Math.round(meters * 1000) / 10;
    return `${cm}cm`;
  }
  const rounded = Math.round(meters * 100) / 100;
  return `${Number(rounded.toFixed(2))}m`;
}

/**
 * Formats a 3D voxel size tuple into a compact metric string (e.g. "1×1×1m" or "8×2×8m").
 */
export function formatMetricDimensions(
  size: [number, number, number],
  voxelsPerMeter: number
): string {
  const fmt = (v: number) => {
    const m = Math.round((v / voxelsPerMeter) * 100) / 100;
    return `${Number(m.toFixed(2))}`;
  };
  return `${fmt(size[0])}×${fmt(size[1])}×${fmt(size[2])}m`;
}

export interface OccupiedVoxelBounds {
  width: number;
  height: number;
  depth: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Computes the tight bounding box of non-empty voxels inside a node's voxel grid.
 * Returns null if the node has no placed voxels.
 */
export function computeOccupiedVoxelBounds(
  voxels: Uint8Array,
  size: [number, number, number]
): OccupiedVoxelBounds | null {
  const [sx, sy, sz] = size;
  const total = sx * sy * sz;
  if (!voxels || voxels.length === 0 || total === 0) return null;

  let minX = sx;
  let maxX = -1;
  let minY = sy;
  let maxY = -1;
  let minZ = sz;
  let maxZ = -1;

  const xyStride = sx * sy;
  const limit = Math.min(voxels.length, total);

  for (let idx = 0; idx < limit; idx++) {
    if (voxels[idx] === 0) continue;
    const z = Math.floor(idx / xyStride);
    const rem = idx - z * xyStride;
    const y = Math.floor(rem / sx);
    const x = rem - y * sx;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  if (maxX < minX) return null;

  return {
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    depth: maxZ - minZ + 1,
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
  };
}

/**
 * Computes approximate scene-wide occupied voxel span (width, height, depth in voxels)
 * across all visible voxel nodes for live Export Size preview.
 */
export function computeSceneVoxelSpan(nodes: SceneNode[]): [number, number, number] {
  const nodeMap = new Map<string, SceneNode>();
  nodes.forEach(n => nodeMap.set(n.id, n));

  const getWorldPos = (node: SceneNode): [number, number, number] => {
    let x = node.position[0];
    let y = node.position[1];
    let z = node.position[2];
    let cur = node.parentId ? nodeMap.get(node.parentId) : undefined;
    let guard = 0;
    while (cur && guard < 32) {
      x += cur.position[0];
      y += cur.position[1];
      z += cur.position[2];
      cur = cur.parentId ? nodeMap.get(cur.parentId) : undefined;
      guard++;
    }
    return [x, y, z];
  };

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let hasAny = false;

  for (const node of nodes) {
    if (node.isController || !node.visible || node.voxels.length === 0) continue;
    const bounds = computeOccupiedVoxelBounds(node.voxels, node.size);
    if (!bounds) continue;
    hasAny = true;
    const [wx, wy, wz] = getWorldPos(node);
    const x0 = wx + bounds.minX - node.pivot[0];
    const x1 = wx + bounds.maxX + 1 - node.pivot[0];
    const y0 = wy + bounds.minY - node.pivot[1];
    const y1 = wy + bounds.maxY + 1 - node.pivot[1];
    const z0 = wz + bounds.minZ - node.pivot[2];
    const z1 = wz + bounds.maxZ + 1 - node.pivot[2];
    if (x0 < minX) minX = x0;
    if (x1 > maxX) maxX = x1;
    if (y0 < minY) minY = y0;
    if (y1 > maxY) maxY = y1;
    if (z0 < minZ) minZ = z0;
    if (z1 > maxZ) maxZ = z1;
  }

  if (!hasAny) {
    const first = nodes.find(n => !n.isController) || nodes[0];
    return first ? [...first.size] : [32, 32, 32];
  }

  return [
    Math.max(1, Math.round(maxX - minX)),
    Math.max(1, Math.round(maxY - minY)),
    Math.max(1, Math.round(maxZ - minZ)),
  ];
}
