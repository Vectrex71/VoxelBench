/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ArrayCloneConfig,
  PaletteColor,
  SceneNode,
  WorldBuilderSettings,
} from '../types/voxel';
import { computeOccupiedVoxelBounds } from './units';

export interface WorldNodeBounds {
  nodeId: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  width: number;
  height: number;
  depth: number;
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Computes accumulated world-space position of a node (translation-only hierarchy sum,
 * matching city-block placement and controller grouping).
 */
export function getNodeWorldOrigin(
  node: SceneNode,
  nodeMap: Map<string, SceneNode>
): [number, number, number] {
  let x = node.position[0];
  let y = node.position[1];
  let z = node.position[2];
  let cur = node.parentId;
  const visited = new Set<string>([node.id]);
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const parent = nodeMap.get(cur);
    if (!parent) break;
    x += parent.position[0];
    y += parent.position[1];
    z += parent.position[2];
    cur = parent.parentId;
  }
  return [x, y, z];
}

/**
 * Computes tight world-space AABB for a single voxel node (using occupied voxels when non-empty).
 */
export function computeWorldNodeBounds(
  node: SceneNode,
  nodeMap: Map<string, SceneNode>,
  overrideLocalPos?: [number, number, number]
): WorldNodeBounds | null {
  if (node.isController || node.voxels.length === 0) return null;
  const occ = computeOccupiedVoxelBounds(node.voxels, node.size);
  const [sx, sy, sz] = node.size;
  const bMinX = occ ? occ.minX : 0;
  const bMaxX = occ ? occ.maxX + 1 : sx;
  const bMinY = occ ? occ.minY : 0;
  const bMaxY = occ ? occ.maxY + 1 : sy;
  const bMinZ = occ ? occ.minZ : 0;
  const bMaxZ = occ ? occ.maxZ + 1 : sz;

  const baseOrigin = getNodeWorldOrigin(node, nodeMap);
  const ox = overrideLocalPos
    ? baseOrigin[0] - node.position[0] + overrideLocalPos[0]
    : baseOrigin[0];
  const oy = overrideLocalPos
    ? baseOrigin[1] - node.position[1] + overrideLocalPos[1]
    : baseOrigin[1];
  const oz = overrideLocalPos
    ? baseOrigin[2] - node.position[2] + overrideLocalPos[2]
    : baseOrigin[2];

  const minX = ox + bMinX - node.pivot[0];
  const maxX = ox + bMaxX - node.pivot[0];
  const minY = oy + bMinY - node.pivot[1];
  const maxY = oy + bMaxY - node.pivot[1];
  const minZ = oz + bMinZ - node.pivot[2];
  const maxZ = oz + bMaxZ - node.pivot[2];

  return {
    nodeId: node.id,
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    depth: Math.max(1, maxZ - minZ),
  };
}

/**
 * Computes combined world-space bounds for a node AND all of its visible descendants.
 */
export function computeSubtreeWorldBounds(
  rootId: string,
  nodes: SceneNode[],
  overrideRootLocalPos?: [number, number, number]
): WorldNodeBounds | null {
  const nodeMap = new Map<string, SceneNode>();
  nodes.forEach((n) => nodeMap.set(n.id, n));
  const root = nodeMap.get(rootId);
  if (!root) return null;

  const subtreeIds = collectSubtreeIds(rootId, nodes);
  const dx = overrideRootLocalPos ? overrideRootLocalPos[0] - root.position[0] : 0;
  const dy = overrideRootLocalPos ? overrideRootLocalPos[1] - root.position[1] : 0;
  const dz = overrideRootLocalPos ? overrideRootLocalPos[2] - root.position[2] : 0;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const id of subtreeIds) {
    const n = nodeMap.get(id);
    if (!n || n.isController) continue;
    const b = computeWorldNodeBounds(n, nodeMap);
    if (!b) continue;
    if (b.minX + dx < minX) minX = b.minX + dx;
    if (b.maxX + dx > maxX) maxX = b.maxX + dx;
    if (b.minY + dy < minY) minY = b.minY + dy;
    if (b.maxY + dy > maxY) maxY = b.maxY + dy;
    if (b.minZ + dz < minZ) minZ = b.minZ + dz;
    if (b.maxZ + dz > maxZ) maxZ = b.maxZ + dz;
  }

  if (!Number.isFinite(minX)) return null;
  return {
    nodeId: rootId,
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    depth: Math.max(1, maxZ - minZ),
  };
}

export function collectSubtreeIds(rootId: string, nodes: SceneNode[]): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const n of nodes) {
      if (n.parentId && result.has(n.parentId) && !result.has(n.id)) {
        result.add(n.id);
        added = true;
      }
    }
  }
  return result;
}

/**
 * Applies Tile-Grid Snapping (16/32/64/128/256 vx) and Magnetic Edge-to-Edge Snapping
 * during 3D TransformControls gizmo dragging.
 */
export function snapNodePositionInWorld(
  nodeId: string,
  candidateLocalPos: [number, number, number],
  nodes: SceneNode[],
  settings: WorldBuilderSettings
): { position: [number, number, number]; snapLabel: string | null } {
  let px = candidateLocalPos[0];
  let py = candidateLocalPos[1];
  let pz = candidateLocalPos[2];
  const labels: string[] = [];

  // 1. Tile-Grid Snapping (X / Z on tile grid, Y grounded or tile-snapped)
  const grid = settings.tileGridSize;
  if (grid > 0) {
    px = Math.round(px / grid) * grid;
    pz = Math.round(pz / grid) * grid;
    py = grid >= 16 ? Math.max(0, Math.round(py / 4) * 4) : Math.round(py / grid) * grid;
    labels.push(`TILE ${grid}vx`);
  }

  // 2. Magnetic Edge-to-Edge Snapping against neighboring blocks
  if (settings.edgeSnapEnabled) {
    const subtreeIds = collectSubtreeIds(nodeId, nodes);
    const activeBounds = computeSubtreeWorldBounds(nodeId, nodes, [px, py, pz]);
    if (activeBounds) {
      const nodeMap = new Map<string, SceneNode>();
      nodes.forEach((n) => nodeMap.set(n.id, n));

      const threshold = grid >= 16 ? Math.min(6, grid * 0.2) : 3.2;
      let bestDx = Infinity;
      let bestDy = Infinity;
      let bestDz = Infinity;
      let hitX = false;
      let hitY = false;
      let hitZ = false;

      // Ground snap to Y = 0 if bottom is close to 0
      if (Math.abs(activeBounds.minY) <= 2.2) {
        bestDy = -activeBounds.minY;
        hitY = true;
      }

      for (const other of nodes) {
        if (other.isController || !other.visible || subtreeIds.has(other.id)) continue;
        const ob = computeWorldNodeBounds(other, nodeMap);
        if (!ob) continue;

        // Check broad proximity so distant blocks across a huge city don't attract
        const pad = threshold + 24;
        if (
          activeBounds.maxX + pad < ob.minX ||
          activeBounds.minX - pad > ob.maxX ||
          activeBounds.maxY + pad < ob.minY ||
          activeBounds.minY - pad > ob.maxY ||
          activeBounds.maxZ + pad < ob.minZ ||
          activeBounds.minZ - pad > ob.maxZ
        ) {
          continue;
        }

        // X edge-to-edge (left-to-right, right-to-left, flush min, flush max)
        const candX = [
          ob.maxX - activeBounds.minX,
          ob.minX - activeBounds.maxX,
          ob.minX - activeBounds.minX,
          ob.maxX - activeBounds.maxX,
        ];
        for (const d of candX) {
          if (Math.abs(d) <= threshold && Math.abs(d) < Math.abs(bestDx)) {
            bestDx = d;
            hitX = true;
          }
        }

        // Y edge-to-edge (stack on top, attach below, flush base)
        const candY = [
          ob.maxY - activeBounds.minY,
          ob.minY - activeBounds.maxY,
          ob.minY - activeBounds.minY,
        ];
        for (const d of candY) {
          if (Math.abs(d) <= threshold && Math.abs(d) < Math.abs(bestDy)) {
            bestDy = d;
            hitY = true;
          }
        }

        // Z edge-to-edge (front-to-back, back-to-front, flush min, flush max)
        const candZ = [
          ob.maxZ - activeBounds.minZ,
          ob.minZ - activeBounds.maxZ,
          ob.minZ - activeBounds.minZ,
          ob.maxZ - activeBounds.maxZ,
        ];
        for (const d of candZ) {
          if (Math.abs(d) <= threshold && Math.abs(d) < Math.abs(bestDz)) {
            bestDz = d;
            hitZ = true;
          }
        }
      }

      if (hitX) {
        px = Math.round((px + bestDx) * 100) / 100;
        labels.push('SNAP X');
      }
      if (hitY) {
        py = Math.round((py + bestDy) * 100) / 100;
        labels.push('SNAP Y');
      }
      if (hitZ) {
        pz = Math.round((pz + bestDz) * 100) / 100;
        labels.push('SNAP Z');
      }
    }
  }

  return {
    position: [px, py, pz],
    snapLabel: labels.length > 0 ? labels.join(' · ') : null,
  };
}

/**
 * Moves active node/subtree so its lowest occupied voxel rests flush on Y = 0.
 */
export function computeGroundedPosition(
  nodeId: string,
  nodes: SceneNode[]
): [number, number, number] | null {
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const b = computeSubtreeWorldBounds(nodeId, nodes);
  if (!b) return [node.position[0], 0, node.position[2]];
  return [
    node.position[0],
    Math.round((node.position[1] - b.minY) * 100) / 100,
    node.position[2],
  ];
}

/**
 * Snaps active node flush edge-to-edge next to the closest neighboring block along +X or +Z.
 */
export function computeSnapAdjacentPosition(
  nodeId: string,
  nodes: SceneNode[],
  axis: 'x' | 'z' = 'x'
): [number, number, number] | null {
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) return null;
  const subtreeIds = collectSubtreeIds(nodeId, nodes);
  const activeBounds = computeSubtreeWorldBounds(nodeId, nodes);
  if (!activeBounds) return null;

  const nodeMap = new Map<string, SceneNode>();
  nodes.forEach((n) => nodeMap.set(n.id, n));

  const acx = (activeBounds.minX + activeBounds.maxX) * 0.5;
  const acz = (activeBounds.minZ + activeBounds.maxZ) * 0.5;

  let nearest: WorldNodeBounds | null = null;
  let bestDistSq = Infinity;

  for (const other of nodes) {
    if (other.isController || !other.visible || subtreeIds.has(other.id)) continue;
    const ob = computeWorldNodeBounds(other, nodeMap);
    if (!ob) continue;
    const ocx = (ob.minX + ob.maxX) * 0.5;
    const ocz = (ob.minZ + ob.maxZ) * 0.5;
    const dSq = (ocx - acx) * (ocx - acx) + (ocz - acz) * (ocz - acz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      nearest = ob;
    }
  }

  if (!nearest) return null;

  if (axis === 'x') {
    const dx = nearest.maxX - activeBounds.minX;
    const dz = nearest.minZ - activeBounds.minZ;
    const dy = nearest.minY - activeBounds.minY;
    return [
      Math.round((node.position[0] + dx) * 100) / 100,
      Math.round((node.position[1] + dy) * 100) / 100,
      Math.round((node.position[2] + dz) * 100) / 100,
    ];
  } else {
    const dx = nearest.minX - activeBounds.minX;
    const dz = nearest.maxZ - activeBounds.minZ;
    const dy = nearest.minY - activeBounds.minY;
    return [
      Math.round((node.position[0] + dx) * 100) / 100,
      Math.round((node.position[1] + dy) * 100) / 100,
      Math.round((node.position[2] + dz) * 100) / 100,
    ];
  }
}

/**
 * Merges an imported asset (nodes + palette) directly INTO the existing scene without
 * clobbering existing colors or overlapping existing geometry.
 */
export function mergeSceneAssetsIntoCurrent(
  existingNodes: SceneNode[],
  existingPalette: PaletteColor[],
  incomingNodes: SceneNode[],
  incomingPalette: PaletteColor[],
  assetName: string,
  tileGridSize = 0
): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  addedRootId: string;
  addedCount: number;
} {
  // 1. Track which palette slots are currently used in existingNodes
  const usedSlots = new Uint8Array(256);
  for (const n of existingNodes) {
    if (n.isController) continue;
    const v = n.voxels;
    for (let i = 0; i < v.length; i++) {
      if (v[i] > 0) usedSlots[v[i]] = 1;
    }
  }

  // Clone palette safely (ensure 256 entries)
  const mergedPalette: PaletteColor[] = existingPalette.map((p) => ({ ...p }));
  while (mergedPalette.length < 256) {
    mergedPalette.push({
      hex: '#888888',
      r: 136,
      g: 136,
      b: 136,
      a: 255,
      roughness: 0.65,
      metalness: 0,
      emissive: 0,
      opacity: 1,
      materialType: 'diffuse',
    });
  }

  // 2. Discover used color indices in incomingNodes
  const incomingUsed = new Set<number>();
  for (const n of incomingNodes) {
    if (n.isController) continue;
    const v = n.voxels;
    for (let i = 0; i < v.length; i++) {
      if (v[i] > 0) incomingUsed.add(v[i]);
    }
  }

  // 3. Build color index remap table (incomingIdx -> mergedPaletteIdx)
  const colorRemap = new Uint8Array(256);
  const colorDist = (a: PaletteColor, b: PaletteColor) => {
    const dr = a.r - b.r;
    const dg = a.g - b.g;
    const db = a.b - b.b;
    const matPenalty = (a.materialType || 'diffuse') !== (b.materialType || 'diffuse') ? 9000 : 0;
    const emPenalty = Math.abs((a.emissive ?? 0) - (b.emissive ?? 0)) * 2000;
    return dr * dr + dg * dg + db * db + matPenalty + emPenalty;
  };

  let nextFreeSlot = 1;
  const allocateFreeSlot = (): number => {
    while (nextFreeSlot < 256 && usedSlots[nextFreeSlot] === 1) {
      nextFreeSlot++;
    }
    if (nextFreeSlot < 256) {
      const slot = nextFreeSlot;
      usedSlots[slot] = 1;
      nextFreeSlot++;
      return slot;
    }
    return -1;
  };

  for (const srcIdx of incomingUsed) {
    const srcCol = incomingPalette[srcIdx];
    if (!srcCol) {
      colorRemap[srcIdx] = srcIdx;
      continue;
    }

    // First look for an almost exact existing match among already-used slots
    let bestExisting = -1;
    let bestDist = Infinity;
    for (let i = 1; i < 256; i++) {
      if (!usedSlots[i]) continue;
      const d = colorDist(srcCol, mergedPalette[i]);
      if (d < bestDist) {
        bestDist = d;
        bestExisting = i;
      }
    }

    if (bestExisting > 0 && bestDist <= 36) {
      colorRemap[srcIdx] = bestExisting;
      continue;
    }

    // Otherwise allocate a free slot in the merged palette
    const free = allocateFreeSlot();
    if (free > 0) {
      mergedPalette[free] = { ...srcCol };
      colorRemap[srcIdx] = free;
    } else if (bestExisting > 0) {
      // Palette completely full (all 255 colors used) — fall back to closest match
      colorRemap[srcIdx] = bestExisting;
    } else {
      colorRemap[srcIdx] = 1;
    }
  }

  // 4. Compute existing scene's maxX and incoming scene's minX/minY so the new asset lands cleanly beside it!
  const existingMap = new Map<string, SceneNode>();
  existingNodes.forEach((n) => existingMap.set(n.id, n));
  let sceneMaxX = -Infinity;
  let sceneMinZ = Infinity;
  let sceneMaxZ = -Infinity;
  for (const n of existingNodes) {
    if (n.isController || !n.visible) continue;
    const b = computeWorldNodeBounds(n, existingMap);
    if (!b) continue;
    if (b.maxX > sceneMaxX) sceneMaxX = b.maxX;
    if (b.minZ < sceneMinZ) sceneMinZ = b.minZ;
    if (b.maxZ > sceneMaxZ) sceneMaxZ = b.maxZ;
  }

  const incomingMap = new Map<string, SceneNode>();
  incomingNodes.forEach((n) => incomingMap.set(n.id, n));
  let incMinX = Infinity;
  let incMinY = Infinity;
  let incMinZ = Infinity;
  let incMaxZ = -Infinity;
  for (const n of incomingNodes) {
    if (n.isController) continue;
    const b = computeWorldNodeBounds(n, incomingMap);
    if (!b) continue;
    if (b.minX < incMinX) incMinX = b.minX;
    if (b.minY < incMinY) incMinY = b.minY;
    if (b.minZ < incMinZ) incMinZ = b.minZ;
    if (b.maxZ > incMaxZ) incMaxZ = b.maxZ;
  }

  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;
  if (Number.isFinite(sceneMaxX) && Number.isFinite(incMinX)) {
    const gap = tileGridSize >= 16 ? 0 : 4;
    offsetX = Math.round(sceneMaxX - incMinX + gap);
    if (tileGridSize >= 16) {
      offsetX = Math.ceil(offsetX / tileGridSize) * tileGridSize;
    }
    offsetY = Number.isFinite(incMinY) ? Math.round(-incMinY) : 0;
    const sceneCenterZ = (sceneMinZ + sceneMaxZ) * 0.5;
    const incCenterZ = (incMinZ + incMaxZ) * 0.5;
    offsetZ = Math.round(sceneCenterZ - incCenterZ);
    if (tileGridSize >= 16) {
      offsetZ = Math.round(offsetZ / tileGridSize) * tileGridSize;
    }
  }

  // 5. Remap IDs, linkedGroupIds, and voxels
  const idMap = new Map<string, string>();
  const linkMap = new Map<string, string>();
  for (const n of incomingNodes) {
    idMap.set(n.id, makeUid('kit'));
    if (n.linkedGroupId && !linkMap.has(n.linkedGroupId)) {
      linkMap.set(n.linkedGroupId, makeUid('link'));
    }
  }

  const rootIncoming = incomingNodes.filter((n) => !n.parentId || !idMap.has(n.parentId));
  const needsWrapperGroup = rootIncoming.length > 1;
  const wrapperId = needsWrapperGroup ? makeUid('grp') : idMap.get(rootIncoming[0]?.id || incomingNodes[0].id)!;

  const addedNodes: SceneNode[] = [];
  if (needsWrapperGroup) {
    addedNodes.push({
      id: wrapperId,
      name: assetName || 'Imported Asset',
      parentId: null,
      children: [],
      visible: true,
      locked: false,
      isController: true,
      position: [offsetX, offsetY, offsetZ],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      voxelVersion: 1,
      keyframes: [],
    });
  }

  for (const n of incomingNodes) {
    const newId = idMap.get(n.id)!;
    const isTopLevel = !n.parentId || !idMap.has(n.parentId);
    const nextParentId = isTopLevel ? (needsWrapperGroup ? wrapperId : null) : idMap.get(n.parentId!)!;

    const remappedVoxels = new Uint8Array(n.voxels.length);
    if (!n.isController) {
      for (let i = 0; i < n.voxels.length; i++) {
        const c = n.voxels[i];
        remappedVoxels[i] = c > 0 ? colorRemap[c] : 0;
      }
    }

    const nextPos: [number, number, number] =
      isTopLevel && !needsWrapperGroup
        ? [
            Math.round((n.position[0] + offsetX) * 100) / 100,
            Math.round((n.position[1] + offsetY) * 100) / 100,
            Math.round((n.position[2] + offsetZ) * 100) / 100,
          ]
        : [...n.position];

    addedNodes.push({
      ...n,
      id: newId,
      name:
        !needsWrapperGroup && incomingNodes.length === 1 && assetName
          ? assetName
          : n.name,
      parentId: nextParentId,
      linkedGroupId: n.linkedGroupId ? linkMap.get(n.linkedGroupId) : undefined,
      position: nextPos,
      rotation: [...n.rotation],
      pivot: [...n.pivot],
      size: [...n.size],
      voxels: remappedVoxels,
      voxelVersion: 1,
      keyframes: [],
    });
  }

  return {
    nodes: [...existingNodes, ...addedNodes],
    palette: mergedPalette,
    addedRootId: wrapperId,
    addedCount: addedNodes.length,
  };
}

/**
 * Generates an X × Y × Z Array / Grid Clone of the active node (or full controller subtree),
 * using GPU-instanced linked prefabs by default for huge city blocks.
 */
export function generateArrayCloneNodes(
  sourceRootId: string,
  nodes: SceneNode[],
  config: ArrayCloneConfig
): {
  nodes: SceneNode[];
  createdCount: number;
  firstCreatedId: string | null;
} {
  const cx = Math.max(1, Math.min(8, Math.round(config.countX)));
  const cy = Math.max(1, Math.min(8, Math.round(config.countY)));
  const cz = Math.max(1, Math.min(8, Math.round(config.countZ)));
  const totalCells = cx * cy * cz;
  if (totalCells <= 1) {
    return { nodes, createdCount: 0, firstCreatedId: null };
  }

  const subtreeIds = collectSubtreeIds(sourceRootId, nodes);
  const subtreeNodes = nodes.filter((n) => subtreeIds.has(n.id));
  const sourceRoot = nodes.find((n) => n.id === sourceRootId);
  if (!sourceRoot || subtreeNodes.length === 0) {
    return { nodes, createdCount: 0, firstCreatedId: null };
  }

  const bounds = computeSubtreeWorldBounds(sourceRootId, nodes);
  const stepX = (bounds ? bounds.width : Math.max(8, sourceRoot.size[0])) + config.gapX;
  const stepY = (bounds ? bounds.height : Math.max(8, sourceRoot.size[1])) + config.gapY;
  const stepZ = (bounds ? bounds.depth : Math.max(8, sourceRoot.size[2])) + config.gapZ;

  // Assign linkedGroupId to source nodes if linked mode is enabled
  const assignedLinkIds = new Map<string, string>();
  if (config.linked) {
    for (const n of subtreeNodes) {
      if (n.isController) continue;
      assignedLinkIds.set(n.id, n.linkedGroupId || makeUid('prefab'));
    }
  }

  const updatedExisting = config.linked
    ? nodes.map((n) => {
        const lid = assignedLinkIds.get(n.id);
        return lid && !n.linkedGroupId ? { ...n, linkedGroupId: lid } : n;
      })
    : nodes;

  const added: SceneNode[] = [];
  let firstCreatedId: string | null = null;
  let instanceIndex = 1;
  const MAX_INSTANCES = 64;

  for (let ix = 0; ix < cx; ix++) {
    for (let iy = 0; iy < cy; iy++) {
      for (let iz = 0; iz < cz; iz++) {
        if (ix === 0 && iy === 0 && iz === 0) continue;
        if (instanceIndex >= MAX_INSTANCES) break;

        const idMap = new Map<string, string>();
        for (const src of subtreeNodes) {
          idMap.set(src.id, makeUid('arr'));
        }

        const dx = ix * stepX;
        const dy = iy * stepY;
        const dz = iz * stepZ;

        for (const src of subtreeNodes) {
          const newId = idMap.get(src.id)!;
          const isRoot = src.id === sourceRootId;
          if (isRoot && !firstCreatedId) firstCreatedId = newId;

          const nextParentId = isRoot
            ? src.parentId
            : src.parentId && idMap.has(src.parentId)
              ? idMap.get(src.parentId)!
              : src.parentId;

          const linkId = config.linked && !src.isController ? assignedLinkIds.get(src.id) : undefined;

          added.push({
            ...src,
            id: newId,
            name: isRoot ? `${src.name} [${ix + 1},${iy + 1},${iz + 1}]` : src.name,
            parentId: nextParentId,
            linkedGroupId: linkId,
            position: isRoot
              ? [
                  Math.round((src.position[0] + dx) * 100) / 100,
                  Math.round((src.position[1] + dy) * 100) / 100,
                  Math.round((src.position[2] + dz) * 100) / 100,
                ]
              : [...src.position],
            rotation: [...src.rotation],
            pivot: [...src.pivot],
            size: [...src.size],
            voxels: new Uint8Array(src.voxels),
            voxelVersion: src.voxelVersion ?? 1,
            keyframes: [],
          });
        }
        instanceIndex++;
      }
    }
  }

  return {
    nodes: [...updatedExisting, ...added],
    createdCount: instanceIndex - 1,
    firstCreatedId,
  };
}

/**
 * Wraps the active node (or all top-level scene nodes) into a clean City Block Controller group.
 */
export function groupNodesIntoController(
  nodes: SceneNode[],
  targetNodeIds: string[],
  groupName = 'City Block Group'
): { nodes: SceneNode[]; groupId: string } {
  const targetSet = new Set(targetNodeIds);
  const groupId = makeUid('grp');
  const groupNode: SceneNode = {
    id: groupId,
    name: groupName,
    parentId: null,
    children: [],
    visible: true,
    locked: false,
    isController: true,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [0, 0, 0],
    size: [1, 1, 1],
    voxels: new Uint8Array(0),
    voxelVersion: 1,
    keyframes: [],
  };

  const nextNodes = nodes.map((n) => {
    if (!targetSet.has(n.id)) return n;
    // Only reparent nodes whose parent is NOT already inside targetSet
    if (n.parentId && targetSet.has(n.parentId)) return n;
    return { ...n, parentId: groupId };
  });

  return {
    nodes: [groupNode, ...nextNodes],
    groupId,
  };
}

/**
 * Losslessly splits a voxel node into seamless edge-to-edge tiles (32³ / 64³ / 128³ / 256³)
 * under a parent Controller node, skipping completely empty tiles.
 */
export function autoSplitNodeIntoTiles(
  nodeId: string,
  nodes: SceneNode[],
  tileSize: 32 | 64 | 128 | 256 = 64
): {
  nodes: SceneNode[];
  groupId: string;
  tileCount: number;
} | null {
  const source = nodes.find((n) => n.id === nodeId);
  if (!source || source.isController || source.voxels.length === 0) return null;

  const occ = computeOccupiedVoxelBounds(source.voxels, source.size);
  if (!occ) return null;

  const [sx, sy] = source.size;
  const xy = sx * sy;

  const minTx = Math.floor(occ.minX / tileSize);
  const maxTx = Math.floor(occ.maxX / tileSize);
  const minTy = Math.floor(occ.minY / tileSize);
  const maxTy = Math.floor(occ.maxY / tileSize);
  const minTz = Math.floor(occ.minZ / tileSize);
  const maxTz = Math.floor(occ.maxZ / tileSize);

  const totalTileCandidates =
    (maxTx - minTx + 1) * (maxTy - minTy + 1) * (maxTz - minTz + 1);
  if (totalTileCandidates <= 1) return null;

  const groupId = makeUid('tiles');
  const groupNode: SceneNode = {
    id: groupId,
    name: `${source.name} (${tileSize}³ Tiles)`,
    parentId: source.parentId,
    children: [],
    visible: source.visible,
    locked: false,
    isController: true,
    position: [...source.position],
    rotation: [...source.rotation],
    pivot: [0, 0, 0],
    size: [1, 1, 1],
    voxels: new Uint8Array(0),
    voxelVersion: 1,
    keyframes: [],
  };

  const tileNodes: SceneNode[] = [];

  for (let tz = minTz; tz <= maxTz; tz++) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const startX = tx * tileSize;
        const startY = ty * tileSize;
        const startZ = tz * tileSize;
        const endX = Math.min(source.size[0], startX + tileSize);
        const endY = Math.min(source.size[1], startY + tileSize);
        const endZ = Math.min(source.size[2], startZ + tileSize);

        const tw = endX - startX;
        const th = endY - startY;
        const td = endZ - startZ;
        if (tw <= 0 || th <= 0 || td <= 0) continue;

        const tileVoxels = new Uint8Array(tw * th * td);
        let nonZero = 0;
        const tXY = tw * th;

        for (let z = 0; z < td; z++) {
          const srcZBase = (startZ + z) * xy;
          const dstZBase = z * tXY;
          for (let y = 0; y < th; y++) {
            const srcRow = srcZBase + (startY + y) * sx + startX;
            const dstRow = dstZBase + y * tw;
            for (let x = 0; x < tw; x++) {
              const c = source.voxels[srcRow + x];
              if (c > 0) {
                tileVoxels[dstRow + x] = c;
                nonZero++;
              }
            }
          }
        }

        if (nonZero === 0) continue;

        const localPivot: [number, number, number] = [Math.floor(tw / 2), 0, Math.floor(td / 2)];
        tileNodes.push({
          id: makeUid('tile'),
          name: `${source.name} [${tx - minTx},${ty - minTy},${tz - minTz}]`,
          parentId: groupId,
          children: [],
          visible: true,
          locked: false,
          position: [
            startX - source.pivot[0] + localPivot[0],
            startY - source.pivot[1] + localPivot[1],
            startZ - source.pivot[2] + localPivot[2],
          ],
          rotation: [0, 0, 0],
          pivot: localPivot,
          size: [tw, th, td],
          voxels: tileVoxels,
          voxelVersion: 1,
          keyframes: [],
        });
      }
    }
  }

  if (tileNodes.length <= 1) return null;

  const remaining = nodes
    .filter((n) => n.id !== nodeId)
    .map((n) => (n.parentId === nodeId ? { ...n, parentId: groupId } : n));

  return {
    nodes: [...remaining, groupNode, ...tileNodes],
    groupId,
    tileCount: tileNodes.length,
  };
}

/**
 * Losslessly merges multiple blocks (e.g. a Controller group's children, or all visible blocks)
 * into a single combined voxel volume — and automatically splits into seamless 256³ tiles
 * if the combined city span exceeds 256 voxels on any axis!
 */
export function smartMergeNodesIntoVolume(
  targetIds: string[],
  nodes: SceneNode[],
  mergedName = 'Merged Block',
  maxTileSize: 128 | 256 = 256
): {
  nodes: SceneNode[];
  resultNodeId: string;
  mergedCount: number;
  autoSplitTiles: number;
} | null {
  const nodeMap = new Map<string, SceneNode>();
  nodes.forEach((n) => nodeMap.set(n.id, n));

  const targetSet = new Set<string>(targetIds);
  const voxelNodes = nodes.filter(
    (n) => targetSet.has(n.id) && !n.isController && n.visible && n.voxels.length > 0
  );
  if (voxelNodes.length < 2) return null;

  // Compute exact world integer bounds across all source voxel blocks
  let minWX = Infinity;
  let minWY = Infinity;
  let minWZ = Infinity;
  let maxWX = -Infinity;
  let maxWY = -Infinity;
  let maxWZ = -Infinity;

  const nodeEntries: {
    node: SceneNode;
    originX: number;
    originY: number;
    originZ: number;
  }[] = [];

  for (const n of voxelNodes) {
    const occ = computeOccupiedVoxelBounds(n.voxels, n.size);
    if (!occ) continue;
    const worldOrig = getNodeWorldOrigin(n, nodeMap);
    const ox = Math.round(worldOrig[0] - n.pivot[0]);
    const oy = Math.round(worldOrig[1] - n.pivot[1]);
    const oz = Math.round(worldOrig[2] - n.pivot[2]);
    nodeEntries.push({ node: n, originX: ox, originY: oy, originZ: oz });

    if (ox + occ.minX < minWX) minWX = ox + occ.minX;
    if (oy + occ.minY < minWY) minWY = oy + occ.minY;
    if (oz + occ.minZ < minWZ) minWZ = oz + occ.minZ;
    if (ox + occ.maxX + 1 > maxWX) maxWX = ox + occ.maxX + 1;
    if (oy + occ.maxY + 1 > maxWY) maxWY = oy + occ.maxY + 1;
    if (oz + occ.maxZ + 1 > maxWZ) maxWZ = oz + occ.maxZ + 1;
  }

  if (nodeEntries.length < 2 || !Number.isFinite(minWX)) return null;

  const spanX = maxWX - minWX;
  const spanY = maxWY - minWY;
  const spanZ = maxWZ - minWZ;

  // Case A: Fits within a single 256³ volume (and <= 16M voxels)
  if (spanX <= maxTileSize && spanY <= maxTileSize && spanZ <= maxTileSize && spanX * spanY * spanZ <= 16777216) {
    const outVoxels = new Uint8Array(spanX * spanY * spanZ);
    const outXY = spanX * spanY;

    for (const entry of nodeEntries) {
      const { node, originX, originY, originZ } = entry;
      const [sx, sy, sz] = node.size;
      const srcXY = sx * sy;
      for (let z = 0; z < sz; z++) {
        const wz = originZ + z - minWZ;
        if (wz < 0 || wz >= spanZ) continue;
        const srcZBase = z * srcXY;
        const dstZBase = wz * outXY;
        for (let y = 0; y < sy; y++) {
          const wy = originY + y - minWY;
          if (wy < 0 || wy >= spanY) continue;
          const srcRow = srcZBase + y * sx;
          const dstRow = dstZBase + wy * spanX;
          for (let x = 0; x < sx; x++) {
            const c = node.voxels[srcRow + x];
            if (c === 0) continue;
            const wx = originX + x - minWX;
            if (wx >= 0 && wx < spanX) {
              outVoxels[dstRow + wx] = c;
            }
          }
        }
      }
    }

    const newId = makeUid('merged');
    const pivot: [number, number, number] = [Math.floor(spanX / 2), 0, Math.floor(spanZ / 2)];
    const mergedNode: SceneNode = {
      id: newId,
      name: mergedName,
      parentId: null,
      children: [],
      visible: true,
      locked: false,
      position: [minWX + pivot[0], minWY + pivot[1], minWZ + pivot[2]],
      rotation: [0, 0, 0],
      pivot,
      size: [spanX, spanY, spanZ],
      voxels: outVoxels,
      voxelVersion: 1,
      keyframes: [],
    };

    const consumedIds = new Set(nodeEntries.map((e) => e.node.id));
    const remaining = nodes.filter((n) => !consumedIds.has(n.id));
    return {
      nodes: [...remaining, mergedNode],
      resultNodeId: newId,
      mergedCount: nodeEntries.length,
      autoSplitTiles: 0,
    };
  }

  // Case B: Huge city structure (>256 on any axis) — auto-split seamlessly into maxTileSize³ tiles!
  const tileSize = Math.min(maxTileSize, 128);
  const tilesX = Math.ceil(spanX / tileSize);
  const tilesY = Math.ceil(spanY / tileSize);
  const tilesZ = Math.ceil(spanZ / tileSize);

  const groupId = makeUid('worldgrp');
  const groupNode: SceneNode = {
    id: groupId,
    name: `${mergedName} (${tileSize}³ Tiled)`,
    parentId: null,
    children: [],
    visible: true,
    locked: false,
    isController: true,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [0, 0, 0],
    size: [1, 1, 1],
    voxels: new Uint8Array(0),
    voxelVersion: 1,
    keyframes: [],
  };

  const tileNodes: SceneNode[] = [];

  for (let tz = 0; tz < tilesZ; tz++) {
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const tMinX = minWX + tx * tileSize;
        const tMinY = minWY + ty * tileSize;
        const tMinZ = minWZ + tz * tileSize;
        const tw = Math.min(tileSize, maxWX - tMinX);
        const th = Math.min(tileSize, maxWY - tMinY);
        const td = Math.min(tileSize, maxWZ - tMinZ);
        if (tw <= 0 || th <= 0 || td <= 0) continue;

        let tileVoxels: Uint8Array | null = null;
        const tXY = tw * th;

        for (const entry of nodeEntries) {
          const { node, originX, originY, originZ } = entry;
          const [sx, sy, sz] = node.size;
          if (
            originX + sx <= tMinX ||
            originX >= tMinX + tw ||
            originY + sy <= tMinY ||
            originY >= tMinY + th ||
            originZ + sz <= tMinZ ||
            originZ >= tMinZ + td
          ) {
            continue;
          }

          const srcXY = sx * sy;
          const x0 = Math.max(0, tMinX - originX);
          const x1 = Math.min(sx, tMinX + tw - originX);
          const y0 = Math.max(0, tMinY - originY);
          const y1 = Math.min(sy, tMinY + th - originY);
          const z0 = Math.max(0, tMinZ - originZ);
          const z1 = Math.min(sz, tMinZ + td - originZ);

          for (let z = z0; z < z1; z++) {
            const dz = originZ + z - tMinZ;
            const srcZBase = z * srcXY;
            const dstZBase = dz * tXY;
            for (let y = y0; y < y1; y++) {
              const dy = originY + y - tMinY;
              const srcRow = srcZBase + y * sx;
              const dstRow = dstZBase + dy * tw;
              for (let x = x0; x < x1; x++) {
                const c = node.voxels[srcRow + x];
                if (c === 0) continue;
                if (!tileVoxels) tileVoxels = new Uint8Array(tw * th * td);
                tileVoxels[dstRow + (originX + x - tMinX)] = c;
              }
            }
          }
        }

        if (!tileVoxels) continue;

        const pivot: [number, number, number] = [Math.floor(tw / 2), 0, Math.floor(td / 2)];
        tileNodes.push({
          id: makeUid('wtile'),
          name: `${mergedName} [${tx},${ty},${tz}]`,
          parentId: groupId,
          children: [],
          visible: true,
          locked: false,
          position: [tMinX + pivot[0], tMinY + pivot[1], tMinZ + pivot[2]],
          rotation: [0, 0, 0],
          pivot,
          size: [tw, th, td],
          voxels: tileVoxels,
          voxelVersion: 1,
          keyframes: [],
        });
      }
    }
  }

  if (tileNodes.length === 0) return null;

  const consumedIds = new Set(nodeEntries.map((e) => e.node.id));
  const remaining = nodes.filter((n) => !consumedIds.has(n.id));

  return {
    nodes: [...remaining, groupNode, ...tileNodes],
    resultNodeId: groupId,
    mergedCount: nodeEntries.length,
    autoSplitTiles: tileNodes.length,
  };
}
