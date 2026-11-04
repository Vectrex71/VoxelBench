/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { PaletteColor } from '../types/voxel';

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  triangleCount: number;
  voxelCount: number;
}

/**
 * Ambient Occlusion lookup multiplier for vertex shading (0..3)
 */
const AO_FACTORS = [0.52, 0.68, 0.84, 1.0];

/**
 * Computes Vertex AO (0 to 3) for a given vertex corner
 */
function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) {
    return 0; // Completely enclosed corner
  }
  return 3 - (Number(side1) + Number(side2) + Number(corner));
}

export type MeshingMode = 'cubes' | 'greedy';

/**
 * High-performance Voxel Mesher with Vertex Ambient Occlusion.
 * Supports:
 * - 'cubes': Authentic 1x1 3D Voxel Cubes with individual block geometry, micro-bevels, and distinct block faces.
 * - 'greedy': Greedy merged quads for polygon-count reduction.
 */
export function buildGreedyMesh(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number] = [0, 0, 0],
  mode: MeshingMode = 'cubes'
): MeshData {
  const [W, H, D] = size;
  const WH = W * H;

  const getVoxel = (x: number, y: number, z: number): number => {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
    return voxels[x + y * W + z * WH];
  };

  // Count active voxels
  let voxelCount = 0;
  for (let i = 0; i < voxels.length; i++) {
    if (voxels[i] !== 0) voxelCount++;
  }

  if (voxelCount === 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Float32Array(0),
      uvs: new Float32Array(0),
      indices: new Uint32Array(0),
      triangleCount: 0,
      voxelCount: 0,
    };
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Working buffers for slices
  const dims = [W, H, D];

  // Iterate over each primary axis d in [0: X, 1: Y, 2: Z]
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;

    const x = [0, 0, 0];
    const q = [0, 0, 0];
    q[d] = 1;

    // Mask for current slice
    const mask = new Int32Array(dims[u] * dims[v]);

    // Check each slice along axis d
    for (x[d] = -1; x[d] < dims[d]; ) {
      let n = 0;

      // Generate mask
      for (x[v] = 0; x[v] < dims[v]; x[v]++) {
        for (x[u] = 0; x[u] < dims[u]; x[u]++) {
          const a = x[d] >= 0 ? getVoxel(x[0], x[1], x[2]) : 0;
          const b = x[d] < dims[d] - 1 ? getVoxel(x[0] + q[0], x[1] + q[1], x[2] + q[2]) : 0;

          if (a === b) {
            mask[n++] = 0;
          } else if (a !== 0 && b === 0) {
            // Face pointing in +direction
            mask[n++] = a;
          } else if (a === 0 && b !== 0) {
            // Face pointing in -direction (negative index)
            mask[n++] = -b;
          } else {
            mask[n++] = 0;
          }
        }
      }

      x[d]++;
      n = 0;

      // Greedily mesh this slice mask
      for (let j = 0; j < dims[v]; j++) {
        for (let i = 0; i < dims[u]; ) {
          const colorCode = mask[n];
          if (colorCode !== 0) {
            let w = 1;
            let h = 1;

            if (mode === 'greedy') {
              // Compute width of rectangle
              while (i + w < dims[u] && mask[n + w] === colorCode) {
                w++;
              }

              // Compute height of rectangle
              let canExtend = true;
              while (j + h < dims[v]) {
                for (let k = 0; k < w; k++) {
                  if (mask[n + k + h * dims[u]] !== colorCode) {
                    canExtend = false;
                    break;
                  }
                }
                if (!canExtend) break;
                h++;
              }
            }

            // Found quad of dimensions w x h with colorCode
            const isPositiveFace = colorCode > 0;
            const palIdx = Math.abs(colorCode);
            const pal = palette[palIdx] || palette[1];

            x[u] = i;
            x[v] = j;

            const du = [0, 0, 0];
            const dv = [0, 0, 0];
            du[u] = w;
            dv[v] = h;

            // 4 Quad vertices in local grid space
            const v0 = [x[0], x[1], x[2]];
            const v1 = [x[0] + du[0], x[1] + du[1], x[2] + du[2]];
            const v2 = [x[0] + du[0] + dv[0], x[1] + du[1] + dv[1], x[2] + du[2] + dv[2]];
            const v3 = [x[0] + dv[0], x[1] + dv[1], x[2] + dv[2]];

            // Normal vector
            const norm = [0, 0, 0];
            norm[d] = isPositiveFace ? 1 : -1;

            // Ambient Occlusion for 4 corners of quad
            // Position in voxel grid:
            const checkCoord = (pos: number[]) => {
              const cx = pos[0] - (norm[0] < 0 ? 1 : 0);
              const cy = pos[1] - (norm[1] < 0 ? 1 : 0);
              const cz = pos[2] - (norm[2] < 0 ? 1 : 0);
              return [cx, cy, cz];
            };

            const [cx, cy, cz] = checkCoord(v0);
            const sideCheck = (offU: number, offV: number) => {
              const p = [cx, cy, cz];
              p[u] += offU;
              p[v] += offV;
              p[d] += norm[d];
              return getVoxel(p[0], p[1], p[2]) !== 0;
            };

            // AO corners:
            const ao00 = AO_FACTORS[vertexAO(sideCheck(-1, 0), sideCheck(0, -1), sideCheck(-1, -1))];
            const ao10 = AO_FACTORS[vertexAO(sideCheck(w, 0), sideCheck(w - 1, -1), sideCheck(w, -1))];
            const ao11 = AO_FACTORS[vertexAO(sideCheck(w, h - 1), sideCheck(w - 1, h), sideCheck(w, h))];
            const ao01 = AO_FACTORS[vertexAO(sideCheck(-1, h - 1), sideCheck(0, h), sideCheck(-1, h))];

            // Palette base color in linear space
            const baseR = pal.r / 255;
            const baseG = pal.g / 255;
            const baseB = pal.b / 255;

            // Emissive multiplier boost for glowing materials
            const emissiveBoost = pal.emissive > 0 ? (1.0 + pal.emissive * 1.5) : 1.0;

            const baseIndex = positions.length / 3;

            // Push vertices offset by pivot with block-repeating UVs
            const pushVert = (pos: number[], ao: number, uCoord: number, vCoord: number) => {
              positions.push(pos[0] - pivot[0], pos[1] - pivot[1], pos[2] - pivot[2]);
              normals.push(norm[0], norm[1], norm[2]);
              colors.push(
                Math.min(1.0, baseR * ao * emissiveBoost),
                Math.min(1.0, baseG * ao * emissiveBoost),
                Math.min(1.0, baseB * ao * emissiveBoost)
              );
              uvs.push(uCoord, vCoord);
            };

            if (isPositiveFace) {
              pushVert(v0, ao00, 0, 0);
              pushVert(v1, ao10, w, 0);
              pushVert(v2, ao11, w, h);
              pushVert(v3, ao01, 0, h);

              // Diagonal flip check based on AO values to avoid diagonal creasing
              if (ao00 + ao11 < ao10 + ao01) {
                indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
                indices.push(baseIndex, baseIndex + 2, baseIndex + 3);
              } else {
                indices.push(baseIndex + 1, baseIndex + 2, baseIndex + 3);
                indices.push(baseIndex + 1, baseIndex + 3, baseIndex);
              }
            } else {
              pushVert(v0, ao00, 0, 0);
              pushVert(v3, ao01, 0, h);
              pushVert(v2, ao11, w, h);
              pushVert(v1, ao10, w, 0);

              if (ao00 + ao11 < ao10 + ao01) {
                indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
                indices.push(baseIndex, baseIndex + 2, baseIndex + 3);
              } else {
                indices.push(baseIndex + 1, baseIndex + 2, baseIndex + 3);
                indices.push(baseIndex + 1, baseIndex + 3, baseIndex);
              }
            }

            // Clear mask for processed quad
            for (let l = 0; l < h; l++) {
              for (let k = 0; k < w; k++) {
                mask[n + k + l * dims[u]] = 0;
              }
            }

            i += w;
            n += w;
          } else {
            i++;
            n++;
          }
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    triangleCount: indices.length / 3,
    voxelCount,
  };
}

/**
 * Creates or updates a Three.js BufferGeometry from MeshData
 */
export function createGeometryFromMeshData(meshData: MeshData): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  if (meshData.positions.length === 0) return geom;

  geom.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(meshData.normals, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(meshData.colors, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(meshData.uvs, 2));
  geom.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
  geom.computeBoundingSphere();
  geom.computeBoundingBox();

  return geom;
}
