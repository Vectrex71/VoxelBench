/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { PaletteColor } from '../types/voxel';
import { resolveMaterialType } from './palette';

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  uvs: Float32Array;
  pbr: Float32Array; // vec4 per vertex: [roughness, metalness, emissive, matFlag]
  indices: Uint32Array;
  triangleCount: number;
  voxelCount: number;
}

export interface DualMeshData {
  opaque: MeshData;
  transmissive: MeshData;
  triangleCount: number;
  voxelCount: number;
}

/**
 * Ambient Occlusion lookup multiplier for vertex shading (0..3)
 */
const AO_FACTORS = [0.5, 0.68, 0.85, 1.0];

function vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return 0;
  return 3 - (Number(side1) + Number(side2) + Number(corner));
}

export type MeshingMode = 'cubes' | 'greedy';

const _tempColor = new THREE.Color();

function emptyMeshData(voxelCount = 0): MeshData {
  return {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    colors: new Float32Array(0),
    uvs: new Float32Array(0),
    pbr: new Float32Array(0),
    indices: new Uint32Array(0),
    triangleCount: 0,
    voxelCount,
  };
}

/**
 * Builds separated Opaque (Diffuse/Metal/Emissive) and Transmissive (Glass/Water)
 * voxel meshes with per-vertex PBR material attributes and Vertex AO.
 */
export function buildVoxelMeshes(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number] = [0, 0, 0],
  mode: MeshingMode = 'cubes'
): DualMeshData {
  const [W, H, D] = size;
  const WH = W * H;

  let voxelCount = 0;
  for (let i = 0; i < voxels.length; i++) {
    if (voxels[i] !== 0) voxelCount++;
  }

  if (voxelCount === 0) {
    return {
      opaque: emptyMeshData(0),
      transmissive: emptyMeshData(0),
      triangleCount: 0,
      voxelCount: 0,
    };
  }

  // Precompute classification table for all 256 palette slots
  const isSlotTransmissive = new Uint8Array(256);
  const isSlotWater = new Uint8Array(256);
  for (let i = 1; i < 256; i++) {
    const pal = palette[i];
    const mType = resolveMaterialType(pal);
    if (mType === 'glass' || mType === 'water') {
      isSlotTransmissive[i] = 1;
      if (mType === 'water') {
        isSlotWater[i] = 1;
      }
    }
  }

  const getVoxel = (x: number, y: number, z: number): number => {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
    return voxels[x + y * W + z * WH];
  };

  const isOpaqueAt = (x: number, y: number, z: number): boolean => {
    const v = getVoxel(x, y, z);
    return v !== 0 && isSlotTransmissive[v] === 0;
  };

  const runPass = (passKind: 'opaque' | 'transmissive'): MeshData => {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const pbr: number[] = [];
    const indices: number[] = [];

    const dims = [W, H, D];

    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3;
      const v = (d + 2) % 3;

      const x = [0, 0, 0];
      const q = [0, 0, 0];
      q[d] = 1;

      const mask = new Int32Array(dims[u] * dims[v]);

      for (x[d] = -1; x[d] < dims[d]; ) {
        let n = 0;

        for (x[v] = 0; x[v] < dims[v]; x[v]++) {
          for (x[u] = 0; x[u] < dims[u]; x[u]++) {
            const a = x[d] >= 0 ? getVoxel(x[0], x[1], x[2]) : 0;
            const b = x[d] < dims[d] - 1 ? getVoxel(x[0] + q[0], x[1] + q[1], x[2] + q[2]) : 0;

            if (passKind === 'opaque') {
              const aOp = a !== 0 && isSlotTransmissive[a] === 0;
              const bOp = b !== 0 && isSlotTransmissive[b] === 0;
              if (aOp === bOp) {
                mask[n++] = 0;
              } else if (aOp) {
                mask[n++] = a;
              } else {
                mask[n++] = -b;
              }
            } else {
              // Transmissive pass: render faces between water/glass and Air,
              // or between water and glass. Skip faces touching opaque solids to prevent z-fighting.
              const aTr = a !== 0 && isSlotTransmissive[a] === 1;
              const bTr = b !== 0 && isSlotTransmissive[b] === 1;
              if (aTr && b === 0) {
                mask[n++] = a;
              } else if (bTr && a === 0) {
                mask[n++] = -b;
              } else if (aTr && bTr && isSlotWater[a] !== isSlotWater[b]) {
                // Render boundary between water and glass cleanly from water side or glass side
                mask[n++] = isSlotWater[a] ? a : -b;
              } else {
                mask[n++] = 0;
              }
            }
          }
        }

        x[d]++;
        n = 0;

        for (let j = 0; j < dims[v]; j++) {
          for (let i = 0; i < dims[u]; ) {
            const colorCode = mask[n];
            if (colorCode !== 0) {
              let w = 1;
              let h = 1;

              // For transmissive volumes (or greedy mode), merge coplanar identical water/glass faces
              // so water pools and glass panes look clean without noisy internal seams.
              if (mode === 'greedy' || passKind === 'transmissive') {
                while (i + w < dims[u] && mask[n + w] === colorCode) {
                  w++;
                }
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

              const isPositiveFace = colorCode > 0;
              const palIdx = Math.abs(colorCode);
              const pal = palette[palIdx] || palette[1];
              const mType = resolveMaterialType(pal);

              x[u] = i;
              x[v] = j;

              const du = [0, 0, 0];
              const dv = [0, 0, 0];
              du[u] = w;
              dv[v] = h;

              const v0 = [x[0], x[1], x[2]];
              const v1 = [x[0] + du[0], x[1] + du[1], x[2] + du[2]];
              const v2 = [x[0] + du[0] + dv[0], x[1] + du[1] + dv[1], x[2] + du[2] + dv[2]];
              const v3 = [x[0] + dv[0], x[1] + dv[1], x[2] + dv[2]];

              const norm = [0, 0, 0];
              norm[d] = isPositiveFace ? 1 : -1;

              let ao00 = 1.0, ao10 = 1.0, ao11 = 1.0, ao01 = 1.0;
              if (passKind === 'opaque') {
                const cx = v0[0] - (norm[0] < 0 ? 1 : 0);
                const cy = v0[1] - (norm[1] < 0 ? 1 : 0);
                const cz = v0[2] - (norm[2] < 0 ? 1 : 0);
                const sideCheck = (offU: number, offV: number) => {
                  const p = [cx, cy, cz];
                  p[u] += offU;
                  p[v] += offV;
                  p[d] += norm[d];
                  return isOpaqueAt(p[0], p[1], p[2]);
                };
                ao00 = AO_FACTORS[vertexAO(sideCheck(-1, 0), sideCheck(0, -1), sideCheck(-1, -1))];
                ao10 = AO_FACTORS[vertexAO(sideCheck(w, 0), sideCheck(w - 1, -1), sideCheck(w, -1))];
                ao11 = AO_FACTORS[vertexAO(sideCheck(w, h - 1), sideCheck(w - 1, h), sideCheck(w, h))];
                ao01 = AO_FACTORS[vertexAO(sideCheck(-1, h - 1), sideCheck(0, h), sideCheck(-1, h))];
              }

              // Convert sRGB palette color to Linear space for PBR rendering
              _tempColor.setRGB(pal.r / 255, pal.g / 255, pal.b / 255, THREE.SRGBColorSpace);
              const baseR = _tempColor.r;
              const baseG = _tempColor.g;
              const baseB = _tempColor.b;

              // Resolve PBR channel pack:
              // Opaque: [roughness, metalness, emissive, 0]
              // Transmissive: [roughness, opacity, ior, isWater(1|0)]
              let p0 = pal.roughness ?? 0.6;
              let p1 = pal.metalness ?? 0.0;
              let p2 = mType === 'emissive' ? Math.max(0.4, pal.emissive ?? 1.0) : (pal.emissive ?? 0.0);
              let p3 = 0.0;

              if (mType === 'metal') {
                p1 = Math.max(0.5, pal.metalness ?? 0.88);
              }
              if (passKind === 'transmissive') {
                p0 = pal.roughness ?? (mType === 'water' ? 0.05 : 0.04);
                p1 = pal.opacity ?? (pal.a !== undefined && pal.a < 255 ? pal.a / 255 : (mType === 'water' ? 0.65 : 0.42));
                p2 = pal.ior ?? (mType === 'water' ? 1.33 : 1.52);
                p3 = mType === 'water' ? 1.0 : 0.0;
              }

              const baseIndex = positions.length / 3;

              const pushVert = (pos: number[], ao: number, uCoord: number, vCoord: number) => {
                positions.push(pos[0] - pivot[0], pos[1] - pivot[1], pos[2] - pivot[2]);
                normals.push(norm[0], norm[1], norm[2]);
                colors.push(baseR * ao, baseG * ao, baseB * ao);
                uvs.push(uCoord, vCoord);
                pbr.push(p0, p1, p2, p3);
              };

              if (isPositiveFace) {
                pushVert(v0, ao00, 0, 0);
                pushVert(v1, ao10, w, 0);
                pushVert(v2, ao11, w, h);
                pushVert(v3, ao01, 0, h);
              } else {
                pushVert(v0, ao00, 0, 0);
                pushVert(v3, ao01, 0, h);
                pushVert(v2, ao11, w, h);
                pushVert(v1, ao10, w, 0);
              }

              if (ao00 + ao11 < ao10 + ao01) {
                indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
                indices.push(baseIndex, baseIndex + 2, baseIndex + 3);
              } else {
                indices.push(baseIndex + 1, baseIndex + 2, baseIndex + 3);
                indices.push(baseIndex + 1, baseIndex + 3, baseIndex);
              }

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
      pbr: new Float32Array(pbr),
      indices: new Uint32Array(indices),
      triangleCount: indices.length / 3,
      voxelCount,
    };
  };

  const opaque = runPass('opaque');
  const transmissive = runPass('transmissive');

  return {
    opaque,
    transmissive,
    triangleCount: opaque.triangleCount + transmissive.triangleCount,
    voxelCount,
  };
}

/**
 * Legacy single-mesh helper used by GLTF exporter
 */
export function buildGreedyMesh(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number] = [0, 0, 0],
  mode: MeshingMode = 'cubes'
): MeshData {
  return buildVoxelMeshes(voxels, size, palette, pivot, mode).opaque;
}

/**
 * Creates a Three.js BufferGeometry from MeshData (including per-vertex aPbr attribute)
 */
export function createGeometryFromMeshData(meshData: MeshData): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  if (meshData.positions.length === 0) return geom;

  geom.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(meshData.normals, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(meshData.colors, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(meshData.uvs, 2));
  if (meshData.pbr && meshData.pbr.length > 0) {
    geom.setAttribute('aPbr', new THREE.BufferAttribute(meshData.pbr, 4));
  }
  geom.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
  geom.computeBoundingSphere();
  geom.computeBoundingBox();

  return geom;
}
