/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { VoxelCoord } from '../types/voxel';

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
 * 3D Box generator connecting corner p0 to corner p1
 */
export function getBoxVoxels(p0: VoxelCoord, p1: VoxelCoord): VoxelCoord[] {
  const points: VoxelCoord[] = [];
  const minX = Math.min(p0.x, p1.x);
  const maxX = Math.max(p0.x, p1.x);
  const minY = Math.min(p0.y, p1.y);
  const maxY = Math.max(p0.y, p1.y);
  const minZ = Math.min(p0.z, p1.z);
  const maxZ = Math.max(p0.z, p1.z);

  for (let z = minZ; z <= maxZ; z++) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        points.push({ x, y, z });
      }
    }
  }

  return points;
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
  const targetColor = voxels[getIdx(start.x, start.y, start.z)];
  if (targetColor === 0) return false;

  // Find all coplanar connected voxels along the face plane
  const planePoints: [number, number, number][] = [];
  const visited = new Uint8Array(W * H * D);
  const queue: [number, number, number][] = [[start.x, start.y, start.z]];
  visited[getIdx(start.x, start.y, start.z)] = 1;

  // Directions on face plane (perpendicular to normal)
  const planeDirs: [number, number, number][] = [];
  if (nx !== 0) {
    planeDirs.push([0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]);
  } else if (ny !== 0) {
    planeDirs.push([1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]);
  } else {
    planeDirs.push([1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]);
  }

  while (queue.length > 0) {
    const [cx, cy, cz] = queue.pop()!;
    planePoints.push([cx, cy, cz]);

    for (const [pdx, pdy, pdz] of planeDirs) {
      const tx = cx + pdx;
      const ty = cy + pdy;
      const tz = cz + pdz;

      if (tx >= 0 && tx < W && ty >= 0 && ty < H && tz >= 0 && tz < D) {
        const tIdx = getIdx(tx, ty, tz);
        // Must match color and face must be exposed in normal direction
        const frontX = tx + nx;
        const frontY = ty + ny;
        const frontZ = tz + nz;
        const isExposed = frontX < 0 || frontX >= W || frontY < 0 || frontY >= H || frontZ < 0 || frontZ >= D
          || voxels[getIdx(frontX, frontY, frontZ)] === 0;

        if (!visited[tIdx] && voxels[tIdx] === targetColor && isExposed) {
          visited[tIdx] = 1;
          queue.push([tx, ty, tz]);
        }
      }
    }
  }

  // Perform Extrude (forward or push inward)
  if (pushInward) {
    // Delete face voxels
    for (const [px, py, pz] of planePoints) {
      voxels[getIdx(px, py, pz)] = 0;
    }
  } else {
    // Add new voxels in normal direction
    for (const [px, py, pz] of planePoints) {
      const tx = px + nx;
      const ty = py + ny;
      const tz = pz + nz;
      if (tx >= 0 && tx < W && ty >= 0 && ty < H && tz >= 0 && tz < D) {
        voxels[getIdx(tx, ty, tz)] = newColor;
      }
    }
  }

  return true;
}
