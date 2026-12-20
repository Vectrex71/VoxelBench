/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BoxToolSettings,
  PrimitiveAction,
  SphereToolSettings,
  TerrainToolSettings,
  VoxelCoord,
} from '../types/voxel';

/**
 * 3D Bresenham line algorithm connecting p0 to p1
 */
export function bresenham3D(p0: VoxelCoord, p1: VoxelCoord): VoxelCoord[] {
  const points: VoxelCoord[] = [];
  let x0 = p0.x, y0 = p0.y, z0 = p0.z;
  const x1 = p1.x, y1 = p1.y, z1 = p1.z;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const dz = Math.abs(z1 - z0);

  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  const sz = z0 < z1 ? 1 : -1;

  let dm = Math.max(dx, dy, dz);
  let i = dm;
  let ax = 0, ay = 0, az = 0;

  while (i >= 0) {
    points.push({ x: x0, y: y0, z: z0 });
    ax += dx;
    ay += dy;
    az += dz;
    if (ax >= dm) { ax -= dm; x0 += sx; }
    if (ay >= dm) { ay -= dm; y0 += sy; }
    if (az >= dm) { az -= dm; z0 += sz; }
    i--;
  }

  return points;
}

/**
 * 3D Box / 2D Rectangle generator connecting corner p0 to corner p1.
 * Supports hollow 3D box shells AND hollow 2D 1-voxel rectangular outlines.
 */
export function getBoxVoxels(p0: VoxelCoord, p1: VoxelCoord, hollow: boolean = false): VoxelCoord[] {
  const points: VoxelCoord[] = [];
  const minX = Math.min(p0.x, p1.x);
  const maxX = Math.max(p0.x, p1.x);
  const minY = Math.min(p0.y, p1.y);
  const maxY = Math.max(p0.y, p1.y);
  const minZ = Math.min(p0.z, p1.z);
  const maxZ = Math.max(p0.z, p1.z);

  const nonFlatAxes =
    (maxX - minX >= 2 ? 1 : 0) +
    (maxY - minY >= 2 ? 1 : 0) +
    (maxZ - minZ >= 2 ? 1 : 0);
  const canHollow = hollow && nonFlatAxes >= 2;

  for (let z = minZ; z <= maxZ; z++) {
    const inZ = minZ === maxZ ? true : z > minZ && z < maxZ;
    for (let y = minY; y <= maxY; y++) {
      const inY = minY === maxY ? true : y > minY && y < maxY;
      for (let x = minX; x <= maxX; x++) {
        if (canHollow) {
          const inX = minX === maxX ? true : x > minX && x < maxX;
          if (inX && inY && inZ) continue;
        }
        points.push({ x, y, z });
      }
    }
  }

  return points;
}

/**
 * 3D Sphere / Ellipsoid & 2D Circle / Ellipse generator bounded by corners p0..p1.
 * Automatically produces:
 *  - 1 single voxel when p0 === p1
 *  - Perfect symmetric 3D Sphere when W === H === D
 *  - 3D Ellipsoid / Dome when dimensions differ
 *  - Flat 1-voxel 2D Circle / Ellipse when any axis has thickness 1 (with 1-voxel ring when hollow=true)
 */
export function getEllipsoidVoxels(
  p0: VoxelCoord,
  p1: VoxelCoord,
  hollow: boolean = false
): VoxelCoord[] {
  const minX = Math.min(p0.x, p1.x);
  const maxX = Math.max(p0.x, p1.x);
  const minY = Math.min(p0.y, p1.y);
  const maxY = Math.max(p0.y, p1.y);
  const minZ = Math.min(p0.z, p1.z);
  const maxZ = Math.max(p0.z, p1.z);

  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const d = maxZ - minZ + 1;

  if (w === 1 && h === 1 && d === 1) {
    return [{ x: minX, y: minY, z: minZ }];
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const rx = w * 0.5;
  const ry = h * 0.5;
  const rz = d * 0.5;

  const invRx2 = w > 1 ? 1 / (rx * rx) : 0;
  const invRy2 = h > 1 ? 1 / (ry * ry) : 0;
  const invRz2 = d > 1 ? 1 / (rz * rz) : 0;

  const isInside = (x: number, y: number, z: number): boolean => {
    if (x < minX || x > maxX || y < minY || y > maxY || z < minZ || z > maxZ) {
      return false;
    }
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    return dx * dx * invRx2 + dy * dy * invRy2 + dz * dz * invRz2 <= 1.0001;
  };

  const checkX = w > 1;
  const checkY = h > 1;
  const checkZ = d > 1;
  const nonFlatAxes = (w >= 3 ? 1 : 0) + (h >= 3 ? 1 : 0) + (d >= 3 ? 1 : 0);
  const canHollow = hollow && nonFlatAxes >= 2;

  const points: VoxelCoord[] = [];
  for (let z = minZ; z <= maxZ; z++) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!isInside(x, y, z)) continue;
        if (canHollow) {
          const allNeighborsInside =
            (!checkX || (isInside(x + 1, y, z) && isInside(x - 1, y, z))) &&
            (!checkY || (isInside(x, y + 1, z) && isInside(x, y - 1, z))) &&
            (!checkZ || (isInside(x, y, z + 1) && isInside(x, y, z - 1)));
          if (allNeighborsInside) continue;
        }
        points.push({ x, y, z });
      }
    }
  }

  return points;
}

function getAlignedSpan(anchor: number, length: number, normalAxis: number, centered: boolean): [number, number] {
  if (centered || normalAxis === 0) {
    const min = anchor - Math.floor((length - 1) / 2);
    return [min, min + length - 1];
  }
  if (normalAxis > 0) {
    return [anchor, anchor + length - 1];
  }
  return [anchor - length + 1, anchor];
}

/**
 * 1-Click Box / Rectangle Stamp generator: flush-aligned to hovered face on Add, centered on Carve.
 */
export function getBoxStampVoxels(
  anchor: VoxelCoord,
  normal: [number, number, number],
  settings: BoxToolSettings,
  overrideAction?: PrimitiveAction
): VoxelCoord[] {
  const action = overrideAction ?? settings.action;
  const isCarve = action === 'carve';
  const isFlat = settings.shape === 'rectangle';

  const rawW = Math.max(1, Math.min(64, Math.round(settings.width)));
  const rawH = Math.max(1, Math.min(64, Math.round(settings.height)));
  const rawD = Math.max(1, Math.min(64, Math.round(settings.depth)));

  const hasNormal = normal[0] !== 0 || normal[1] !== 0 || normal[2] !== 0;
  const nx = hasNormal ? normal[0] : 0;
  const ny = hasNormal ? normal[1] : 1;
  const nz = hasNormal ? normal[2] : 0;

  const w = isFlat && nx !== 0 ? 1 : rawW;
  const h = isFlat && ny !== 0 ? 1 : rawH;
  const d = isFlat && nz !== 0 ? 1 : rawD;

  const [minX, maxX] = getAlignedSpan(anchor.x, w, nx, isCarve);
  const [minY, maxY] = getAlignedSpan(anchor.y, h, ny, isCarve);
  const [minZ, maxZ] = getAlignedSpan(anchor.z, d, nz, isCarve);

  return getBoxVoxels(
    { x: minX, y: minY, z: minZ },
    { x: maxX, y: maxY, z: maxZ },
    settings.hollow
  );
}

/**
 * 1-Click Sphere / Circle Stamp generator: exact symmetric voxel sphere or 1-voxel-thick circle
 * for diameters 1..64, flush-aligned to hovered face on Add, centered on Carve.
 */
export function getSphereVoxels(
  anchor: VoxelCoord,
  normal: [number, number, number],
  settings: SphereToolSettings,
  overrideAction?: PrimitiveAction
): VoxelCoord[] {
  const action = overrideAction ?? settings.action;
  const isCarve = action === 'carve';
  const isCircle = settings.shape === 'circle';
  const diameter = Math.max(1, Math.min(64, Math.round(settings.diameter)));

  const hasNormal = normal[0] !== 0 || normal[1] !== 0 || normal[2] !== 0;
  const nx = hasNormal ? normal[0] : 0;
  const ny = hasNormal ? normal[1] : 1;
  const nz = hasNormal ? normal[2] : 0;

  const w = isCircle && nx !== 0 ? 1 : diameter;
  const h = isCircle && ny !== 0 ? 1 : diameter;
  const d = isCircle && nz !== 0 ? 1 : diameter;

  const [minX, maxX] = getAlignedSpan(anchor.x, w, nx, isCarve);
  const [minY, maxY] = getAlignedSpan(anchor.y, h, ny, isCarve);
  const [minZ, maxZ] = getAlignedSpan(anchor.z, d, nz, isCarve);

  return getEllipsoidVoxels(
    { x: minX, y: minY, z: minZ },
    { x: maxX, y: maxY, z: maxZ },
    settings.hollow
  );
}

/**
 * 3D Floodfill algorithm for recoloring connected voxels of the target color
 */
export function floodFill3D(
  voxels: Uint8Array,
  size: [number, number, number],
  start: VoxelCoord,
  newColor: number
): boolean {
  const [W, H, D] = size;
  const WH = W * H;

  const getIdx = (x: number, y: number, z: number) => x + y * W + z * WH;
  const targetColor = voxels[getIdx(start.x, start.y, start.z)];

  if (targetColor === 0 || targetColor === newColor) return false;

  const queue: [number, number, number][] = [[start.x, start.y, start.z]];
  const visited = new Uint8Array(W * H * D);
  visited[getIdx(start.x, start.y, start.z)] = 1;

  const neighbors = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];

  while (queue.length > 0) {
    const [cx, cy, cz] = queue.pop()!;
    const idx = getIdx(cx, cy, cz);
    voxels[idx] = newColor;

    for (const [dx, dy, dz] of neighbors) {
      const nx = cx + dx;
      const ny = cy + dy;
      const nz = cz + dz;

      if (nx >= 0 && nx < W && ny >= 0 && ny < H && nz >= 0 && nz < D) {
        const nIdx = getIdx(nx, ny, nz);
        if (!visited[nIdx] && voxels[nIdx] === targetColor) {
          visited[nIdx] = 1;
          queue.push([nx, ny, nz]);
        }
      }
    }
  }

  return true;
}

/**
 * Fast 2D tangent-plane coplanar exposed face flood-fill.
 * Allocates only a 2D (U × V) visited mask instead of a full 3D (W × H × D) volume mask.
 */
export function getCoplanarFaceVoxels(
  voxels: Uint8Array,
  size: [number, number, number],
  start: VoxelCoord,
  normal: [number, number, number],
  options?: { matchColor?: boolean; maxVoxels?: number }
): VoxelCoord[] {
  const [W, H, D] = size;
  const WH = W * H;
  if (
    start.x < 0 || start.x >= W ||
    start.y < 0 || start.y >= H ||
    start.z < 0 || start.z >= D
  ) {
    return [];
  }

  const getIdx = (x: number, y: number, z: number) => x + y * W + z * WH;
  const [nx, ny, nz] = normal;
  if (nx === 0 && ny === 0 && nz === 0) return [];

  const targetColor = voxels[getIdx(start.x, start.y, start.z)];
  if (targetColor === 0) return [];

  const matchColor = options?.matchColor ?? true;
  const maxVoxels = options?.maxVoxels ?? Infinity;

  // Check if the start face itself is exposed along normal
  const sfx = start.x + nx;
  const sfy = start.y + ny;
  const sfz = start.z + nz;
  const startExposed =
    sfx < 0 || sfx >= W || sfy < 0 || sfy >= H || sfz < 0 || sfz >= D ||
    voxels[getIdx(sfx, sfy, sfz)] === 0;
  if (!startExposed) return [];

  // Map 2D plane coordinates (u, v) to 3D voxel coordinates with fixed normal-axis plane coordinate
  let uSize = W;
  let vSize = H;
  let startU = start.x;
  let startV = start.y;
  const fixedCoord = nx !== 0 ? start.x : ny !== 0 ? start.y : start.z;

  if (nx !== 0) {
    uSize = H;
    vSize = D;
    startU = start.y;
    startV = start.z;
  } else if (ny !== 0) {
    uSize = W;
    vSize = D;
    startU = start.x;
    startV = start.z;
  } else {
    uSize = W;
    vSize = H;
    startU = start.x;
    startV = start.y;
  }

  const visited = new Uint8Array(uSize * vSize);
  const stack: number[] = [startU + startV * uSize];
  visited[startU + startV * uSize] = 1;

  const result: VoxelCoord[] = [];
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  while (stack.length > 0 && result.length < maxVoxels) {
    const key = stack.pop()!;
    const v = Math.floor(key / uSize);
    const u = key - v * uSize;

    const x = nx !== 0 ? fixedCoord : u;
    const y = nx !== 0 ? u : ny !== 0 ? fixedCoord : v;
    const z = nz !== 0 ? fixedCoord : v;

    result.push({ x, y, z });

    for (let d = 0; d < 4; d++) {
      const nu = u + dirs[d][0];
      const nv = v + dirs[d][1];
      if (nu < 0 || nu >= uSize || nv < 0 || nv >= vSize) continue;

      const nKey = nu + nv * uSize;
      if (visited[nKey]) continue;

      const tx = nx !== 0 ? fixedCoord : nu;
      const ty = nx !== 0 ? nu : ny !== 0 ? fixedCoord : nv;
      const tz = nz !== 0 ? fixedCoord : nv;

      const c = voxels[getIdx(tx, ty, tz)];
      if (c === 0 || (matchColor && c !== targetColor)) continue;

      const frontX = tx + nx;
      const frontY = ty + ny;
      const frontZ = tz + nz;
      const isExposed =
        frontX < 0 || frontX >= W || frontY < 0 || frontY >= H || frontZ < 0 || frontZ >= D ||
        voxels[getIdx(frontX, frontY, frontZ)] === 0;
      if (!isExposed) continue;

      visited[nKey] = 1;
      stack.push(nKey);
    }
  }

  return result;
}

/**
 * Generates deduplicated symmetric (coord, normal) seed pairs for X / Y / Z mirror planes.
 */
export function getSymmetricFaceSeeds(
  size: [number, number, number],
  start: VoxelCoord,
  normal: [number, number, number],
  mirrorX: boolean,
  mirrorY: boolean,
  mirrorZ: boolean
): Array<{ coord: VoxelCoord; normal: [number, number, number] }> {
  let seeds: Array<{ coord: VoxelCoord; normal: [number, number, number] }> = [
    { coord: { ...start }, normal: [normal[0], normal[1], normal[2]] },
  ];

  if (mirrorX) {
    seeds = seeds.concat(
      seeds.map((s) => ({
        coord: { x: size[0] - 1 - s.coord.x, y: s.coord.y, z: s.coord.z },
        normal: [-s.normal[0], s.normal[1], s.normal[2]] as [number, number, number],
      }))
    );
  }
  if (mirrorY) {
    seeds = seeds.concat(
      seeds.map((s) => ({
        coord: { x: s.coord.x, y: size[1] - 1 - s.coord.y, z: s.coord.z },
        normal: [s.normal[0], -s.normal[1], s.normal[2]] as [number, number, number],
      }))
    );
  }
  if (mirrorZ) {
    seeds = seeds.concat(
      seeds.map((s) => ({
        coord: { x: s.coord.x, y: s.coord.y, z: size[2] - 1 - s.coord.z },
        normal: [s.normal[0], s.normal[1], -s.normal[2]] as [number, number, number],
      }))
    );
  }

  const seen = new Set<string>();
  const unique: Array<{ coord: VoxelCoord; normal: [number, number, number] }> = [];
  for (const s of seeds) {
    const k = `${s.coord.x},${s.coord.y},${s.coord.z}|${s.normal[0]},${s.normal[1]},${s.normal[2]}`;
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(s);
    }
  }
  return unique;
}

/**
 * Recolors a connected coplanar exposed face in one click without spilling around corners.
 * Returns the number of voxels actually modified.
 */
export function facePaint(
  voxels: Uint8Array,
  size: [number, number, number],
  start: VoxelCoord,
  normal: [number, number, number],
  newColor: number,
  matchColor: boolean = true
): number {
  const [W, H] = size;
  const WH = W * H;
  const getIdx = (x: number, y: number, z: number) => x + y * W + z * WH;
  const planePoints = getCoplanarFaceVoxels(voxels, size, start, normal, { matchColor });
  let changed = 0;
  for (let i = 0; i < planePoints.length; i++) {
    const p = planePoints[i];
    const idx = getIdx(p.x, p.y, p.z);
    if (voxels[idx] !== newColor) {
      voxels[idx] = newColor;
      changed++;
    }
  }
  return changed;
}

/**
 * 3D Face Extrude algorithm: Extrudes connected coplanar voxels along the normal
 */
export function faceExtrude(
  voxels: Uint8Array,
  size: [number, number, number],
  start: VoxelCoord,
  normal: [number, number, number],
  newColor: number,
  pushInward: boolean = false
): boolean {
  const [W, H, D] = size;
  const WH = W * H;
  const getIdx = (x: number, y: number, z: number) => x + y * W + z * WH;
  const [nx, ny, nz] = normal;

  const planePoints = getCoplanarFaceVoxels(voxels, size, start, normal, { matchColor: true });
  if (planePoints.length === 0) return false;

  if (pushInward) {
    for (let i = 0; i < planePoints.length; i++) {
      const p = planePoints[i];
      voxels[getIdx(p.x, p.y, p.z)] = 0;
    }
  } else {
    for (let i = 0; i < planePoints.length; i++) {
      const p = planePoints[i];
      const tx = p.x + nx;
      const ty = p.y + ny;
      const tz = p.z + nz;
      if (tx >= 0 && tx < W && ty >= 0 && ty < H && tz >= 0 && tz < D) {
        voxels[getIdx(tx, ty, tz)] = newColor;
      }
    }
  }

  return true;
}

/**
 * Column-based Terrain Sculpting Algorithm (Preview & Commit share identical output).
 * Operates vertically per (x, z) column so mountains/valleys stay grounded and controllable.
 */
export function computeTerrainSculpt(
  voxels: Uint8Array,
  size: [number, number, number],
  center: VoxelCoord,
  settings: TerrainToolSettings,
  overrideMode?: TerrainToolSettings['mode']
): { addCoords: VoxelCoord[]; removeCoords: VoxelCoord[] } {
  const [W, H, D] = size;
  const WH = W * H;
  const mode = overrideMode || settings.mode;
  const radius = Math.max(1, Math.min(10, Math.round(settings.radius)));
  const maxStep = Math.max(1, Math.min(8, Math.round(settings.height)));
  const roughness = Math.max(0, Math.min(100, settings.roughness)) / 100;

  const addCoords: VoxelCoord[] = [];
  const removeCoords: VoxelCoord[] = [];
  const maxR = radius + 0.25;

  const getColumnTopY = (x: number, z: number): number => {
    if (x < 0 || x >= W || z < 0 || z >= D) return -1;
    for (let y = H - 1; y >= 0; y--) {
      if (voxels[x + y * W + z * WH] !== 0) return y;
    }
    return -1;
  };

  // Precompute local column heights inside brush + 2-voxel margin for Smooth & Erode modes
  const needsNeighborhood = mode === 'smooth' || mode === 'erode';
  const margin = needsNeighborhood ? 2 : 0;
  const minX = Math.max(0, center.x - radius - margin);
  const maxX = Math.min(W - 1, center.x + radius + margin);
  const minZ = Math.max(0, center.z - radius - margin);
  const maxZ = Math.min(D - 1, center.z + radius + margin);
  const spanX = Math.max(1, maxX - minX + 1);
  const spanZ = Math.max(1, maxZ - minZ + 1);
  let heightMap: Int16Array | null = null;
  if (needsNeighborhood) {
    heightMap = new Int16Array(spanX * spanZ);
    for (let z = minZ; z <= maxZ; z++) {
      const rowOff = (z - minZ) * spanX;
      for (let x = minX; x <= maxX; x++) {
        heightMap[rowOff + (x - minX)] = getColumnTopY(x, z);
      }
    }
  }
  const sampleH = (x: number, z: number): number => {
    if (heightMap && x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      return heightMap[(z - minZ) * spanX + (x - minX)];
    }
    return getColumnTopY(x, z);
  };

  const maxTerrainY = Math.max(256, H);

  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const wx = center.x + dx;
      const wz = center.z + dz;
      if (wx < 0 || wx >= W || wz < 0 || wz >= D) continue;

      const dist = Math.hypot(dx, dz);
      if (dist > maxR) continue;

      const u = Math.min(1, dist / maxR);
      let weight = 1;
      if (settings.falloff === 'peak') {
        weight = Math.max(0, 1 - u);
      } else if (settings.falloff === 'dome') {
        weight = (Math.cos(u * Math.PI) + 1) * 0.5;
      } else {
        // 'plateau'
        weight = u <= 0.62 ? 1 : Math.max(0, 1 - (u - 0.62) / 0.38);
      }

      // Deterministic terrain rockiness modulation based on world (x, z)
      let noiseFactor = 1;
      if (roughness > 0.01) {
        const s = Math.sin(wx * 12.9898 + wz * 78.233) * 43758.5453;
        const frac = (s - Math.floor(s)) * 2 - 1; // -1 .. +1
        noiseFactor = Math.max(0.25, 1 + frac * roughness * 0.6);
      }

      const topY = sampleH(wx, wz);

      if (mode === 'raise') {
        const rawSteps = maxStep * weight * noiseFactor;
        const steps = dist <= 0.5 ? Math.max(1, Math.round(rawSteps)) : Math.round(rawSteps);
        if (steps <= 0) continue;

        const baseY = topY >= 0 ? topY + 1 : Math.max(0, center.y);
        for (let s = 0; s < steps; s++) {
          const ty = baseY + s;
          if (ty >= 0 && ty < maxTerrainY) {
            addCoords.push({ x: wx, y: ty, z: wz });
          }
        }
      } else if (mode === 'carve') {
        if (topY < 0) continue;
        const rawSteps = maxStep * weight * noiseFactor;
        const steps = dist <= 0.5 ? Math.max(1, Math.round(rawSteps)) : Math.round(rawSteps);
        for (let s = 0; s < steps; s++) {
          const ty = topY - s;
          if (ty >= 0) {
            removeCoords.push({ x: wx, y: ty, z: wz });
          }
        }
      } else if (mode === 'smooth') {
        if (topY < 0) continue;
        // Gaussian-weighted 5x5 neighborhood average height
        let sum = 0;
        let wSum = 0;
        const kernelR = radius >= 4 ? 2 : 1;
        for (let kz = -kernelR; kz <= kernelR; kz++) {
          for (let kx = -kernelR; kx <= kernelR; kx++) {
            const nh = sampleH(wx + kx, wz + kz);
            if (nh < 0) continue;
            const d2 = kx * kx + kz * kz;
            const kw = Math.exp(-d2 / (kernelR === 2 ? 2.4 : 1.5));
            sum += nh * kw;
            wSum += kw;
          }
        }
        if (wSum <= 0) continue;
        const avgY = sum / wSum;
        const strength = Math.min(1, (0.28 + (maxStep / 8) * 0.65) * weight);
        const blendedY = Math.round(topY + (avgY - topY) * strength);
        const diff = blendedY - topY;
        if (diff > 0) {
          for (let s = 1; s <= diff; s++) {
            const ty = topY + s;
            if (ty >= 0 && ty < maxTerrainY) addCoords.push({ x: wx, y: ty, z: wz });
          }
        } else if (diff < 0) {
          for (let s = 0; s < -diff; s++) {
            const ty = topY - s;
            if (ty >= 0) removeCoords.push({ x: wx, y: ty, z: wz });
          }
        }
      } else if (mode === 'erode') {
        if (topY < 0) continue;
        // Hydraulic / thermal erosion: steep upper slopes lose material to channels & valleys,
        // while lower concave basins catch deposited talus sediment.
        const nOffsets = [
          [-1, 0], [1, 0], [0, -1], [0, 1],
          [-1, -1], [1, -1], [-1, 1], [1, 1],
        ];
        let minNeighbor = topY;
        let maxNeighbor = topY;
        let avgNeighbor = 0;
        let nCount = 0;
        for (let i = 0; i < nOffsets.length; i++) {
          const nh = sampleH(wx + nOffsets[i][0], wz + nOffsets[i][1]);
          if (nh < 0) continue;
          if (nh < minNeighbor) minNeighbor = nh;
          if (nh > maxNeighbor) maxNeighbor = nh;
          avgNeighbor += nh;
          nCount++;
        }
        if (nCount === 0) continue;
        avgNeighbor /= nCount;

        const drop = topY - minNeighbor;
        const rise = maxNeighbor - topY;
        const talusThreshold = 1.05 + (1 - roughness) * 0.75;
        // Multi-frequency channel hash for realistic carved gullies/ravines
        const gullyWave =
          Math.sin(wx * 0.68 + Math.cos(wz * 0.52) * 1.8) * 0.5 +
          Math.cos(wz * 0.74 - Math.sin(wx * 0.41) * 1.5) * 0.5;
        const isGully = gullyWave > 0.15 - roughness * 0.35;

        if (drop >= talusThreshold && (topY >= avgNeighbor || isGully)) {
          const erodeAmount = Math.max(
            1,
            Math.min(maxStep, Math.round((drop - talusThreshold * 0.5) * weight * (0.55 + roughness * 0.55)))
          );
          for (let s = 0; s < erodeAmount; s++) {
            const ty = topY - s;
            if (ty > 0) removeCoords.push({ x: wx, y: ty, z: wz });
          }
        } else if (rise >= talusThreshold + 0.9 && topY < avgNeighbor - 0.55) {
          // Deposit eroded talus sediment into concave basin troughs
          const deposit = Math.max(
            1,
            Math.min(Math.max(1, Math.floor(maxStep * 0.5)), Math.round((avgNeighbor - topY) * 0.45 * weight))
          );
          for (let s = 1; s <= deposit; s++) {
            const ty = topY + s;
            if (ty >= 0 && ty < maxTerrainY) addCoords.push({ x: wx, y: ty, z: wz });
          }
        }
      } else {
        // 'flatten': blend columns smoothly toward clicked center.y
        const targetY = Math.max(0, center.y);
        const curY = topY;
        const diff = targetY - curY;
        if (diff === 0) continue;
        const stepLimit = Math.max(1, Math.round(maxStep * weight));
        if (diff > 0) {
          const fillCount = Math.min(diff, stepLimit);
          for (let s = 1; s <= fillCount; s++) {
            const ty = curY + s;
            if (ty >= 0 && ty < maxTerrainY) {
              addCoords.push({ x: wx, y: ty, z: wz });
            }
          }
        } else {
          const cutCount = Math.min(-diff, stepLimit);
          for (let s = 0; s < cutCount; s++) {
            const ty = curY - s;
            if (ty >= 0) {
              removeCoords.push({ x: wx, y: ty, z: wz });
            }
          }
        }
      }
    }
  }

  return { addCoords, removeCoords };
}
