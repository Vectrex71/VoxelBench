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

export const CHUNK_SIZE = 32;

export function getChunkKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

export function parseChunkKey(key: string): [number, number, number] {
  const [cx, cy, cz] = key.split(',').map(Number);
  return [cx, cy, cz];
}

/**
 * Computes all chunk keys affected by a set of modified voxel coordinates,
 * including neighbor chunks within 1 voxel of a chunk boundary for seamless cross-chunk AO & culling.
 */
export function collectDirtyChunksForCoords(
  coords: { x: number; y: number; z: number }[],
  size: [number, number, number],
  chunkSize: number = CHUNK_SIZE
): string[] {
  const [W, H, D] = size;
  if (W <= 0 || H <= 0 || D <= 0) return [];
  const maxCx = Math.floor((W - 1) / chunkSize);
  const maxCy = Math.floor((H - 1) / chunkSize);
  const maxCz = Math.floor((D - 1) / chunkSize);
  const set = new Set<string>();

  for (let i = 0; i < coords.length; i++) {
    const { x, y, z } = coords[i];
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) continue;
    const cx0 = Math.max(0, Math.floor((x - 1) / chunkSize));
    const cx1 = Math.min(maxCx, Math.floor((x + 1) / chunkSize));
    const cy0 = Math.max(0, Math.floor((y - 1) / chunkSize));
    const cy1 = Math.min(maxCy, Math.floor((y + 1) / chunkSize));
    const cz0 = Math.max(0, Math.floor((z - 1) / chunkSize));
    const cz1 = Math.min(maxCz, Math.floor((z + 1) / chunkSize));
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          set.add(`${cx},${cy},${cz}`);
        }
      }
    }
  }
  return Array.from(set);
}

/**
 * Computes all chunk keys affected by flat voxel array indices (used by Delta Undo/Redo).
 */
export function collectDirtyChunksForIndices(
  indices: Uint32Array | number[],
  size: [number, number, number],
  chunkSize: number = CHUNK_SIZE
): string[] {
  const [W, H, D] = size;
  if (W <= 0 || H <= 0 || D <= 0) return [];
  const WH = W * H;
  const maxCx = Math.floor((W - 1) / chunkSize);
  const maxCy = Math.floor((H - 1) / chunkSize);
  const maxCz = Math.floor((D - 1) / chunkSize);
  const set = new Set<string>();

  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i];
    const z = Math.floor(idx / WH);
    const rem = idx - z * WH;
    const y = Math.floor(rem / W);
    const x = rem - y * W;
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) continue;

    const cx0 = Math.max(0, Math.floor((x - 1) / chunkSize));
    const cx1 = Math.min(maxCx, Math.floor((x + 1) / chunkSize));
    const cy0 = Math.max(0, Math.floor((y - 1) / chunkSize));
    const cy1 = Math.min(maxCy, Math.floor((y + 1) / chunkSize));
    const cz0 = Math.max(0, Math.floor((z - 1) / chunkSize));
    const cz1 = Math.min(maxCz, Math.floor((z + 1) / chunkSize));
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          set.add(`${cx},${cy},${cz}`);
        }
      }
    }
  }
  return Array.from(set);
}

/**
 * Internal sub-volume mesher used by both chunked viewport rendering and full-volume export.
 * Samples neighbors across the full `voxels` grid so chunk boundaries have zero seams,
 * zero internal faces, and 100% seamless cross-chunk Ambient Occlusion.
 */
function buildVoxelRegionMeshes(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number],
  mode: MeshingMode,
  boundsMin: [number, number, number],
  boundsMax: [number, number, number],
  bakeAoInColors: boolean = true,
  usePaletteAtlasUv: boolean = false
): DualMeshData {
  const [W, H, D] = size;
  const WH = W * H;
  const [x0, y0, z0] = boundsMin;
  const [x1, y1, z1] = boundsMax;

  if (x0 >= x1 || y0 >= y1 || z0 >= z1 || voxels.length === 0) {
    return {
      opaque: emptyMeshData(0),
      transmissive: emptyMeshData(0),
      triangleCount: 0,
      voxelCount: 0,
    };
  }

  // Fast empty-region scan: empty chunks exit in ~0.02ms!
  let voxelCount = 0;
  let hasTransmissiveVoxel = false;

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

  for (let z = z0; z < z1; z++) {
    const zBase = z * WH;
    for (let y = y0; y < y1; y++) {
      const rowBase = zBase + y * W;
      for (let x = x0; x < x1; x++) {
        const v = voxels[rowBase + x];
        if (v !== 0) {
          voxelCount++;
          if (isSlotTransmissive[v] === 1) hasTransmissiveVoxel = true;
        }
      }
    }
  }

  if (voxelCount === 0) {
    return {
      opaque: emptyMeshData(0),
      transmissive: emptyMeshData(0),
      triangleCount: 0,
      voxelCount: 0,
    };
  }

  const getVoxel = (x: number, y: number, z: number): number => {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return 0;
    return voxels[x + y * W + z * WH];
  };

  const isOpaqueAt = (x: number, y: number, z: number): boolean => {
    const v = getVoxel(x, y, z);
    return v !== 0 && isSlotTransmissive[v] === 0;
  };

  const bMin = [x0, y0, z0];
  const bMax = [x1, y1, z1];

  const runPass = (passKind: 'opaque' | 'transmissive'): MeshData => {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const pbr: number[] = [];
    const indices: number[] = [];

    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3;
      const v = (d + 2) % 3;

      const uStart = bMin[u];
      const vStart = bMin[v];
      const uLen = bMax[u] - uStart;
      const vLen = bMax[v] - vStart;
      const dStart = bMin[d];
      const dEnd = bMax[d];

      const x = [0, 0, 0];
      const q = [0, 0, 0];
      q[d] = 1;

      const mask = new Int32Array(uLen * vLen);
      const aoMask = new Uint8Array(uLen * vLen);

      for (x[d] = dStart - 1; x[d] < dEnd; ) {
        let n = 0;
        const aInChunk = x[d] >= dStart;
        const bInChunk = x[d] + 1 < dEnd;

        for (let lv = 0; lv < vLen; lv++) {
          x[v] = vStart + lv;
          for (let lu = 0; lu < uLen; lu++) {
            x[u] = uStart + lu;

            const a = getVoxel(x[0], x[1], x[2]);
            const b = getVoxel(x[0] + q[0], x[1] + q[1], x[2] + q[2]);

            if (passKind === 'opaque') {
              const aOp = a !== 0 && isSlotTransmissive[a] === 0;
              const bOp = b !== 0 && isSlotTransmissive[b] === 0;
              // Emit each face strictly once, owned by whichever chunk contains the solid voxel
              const emitA = aOp && !bOp && aInChunk;
              const emitB = bOp && !aOp && bInChunk;

              if (!emitA && !emitB) {
                mask[n] = 0;
                aoMask[n] = 0xff;
              } else {
                const faceCode = emitA ? a : -b;
                mask[n] = faceCode;

                // Exact air-layer coordinate directly facing this quad (samples globally across chunks!)
                const airD = emitA ? x[d] + 1 : x[d];
                const sampleAir = (duOff: number, dvOff: number) => {
                  const p = [0, 0, 0];
                  p[d] = airD;
                  p[u] = x[u] + duOff;
                  p[v] = x[v] + dvOff;
                  return isOpaqueAt(p[0], p[1], p[2]);
                };

                const sU0 = sampleAir(-1, 0);
                const sU1 = sampleAir(1, 0);
                const sV0 = sampleAir(0, -1);
                const sV1 = sampleAir(0, 1);

                const ao0 = vertexAO(sU0, sV0, sampleAir(-1, -1));
                const ao1 = vertexAO(sU1, sV0, sampleAir(1, -1));
                const ao2 = vertexAO(sU1, sV1, sampleAir(1, 1));
                const ao3 = vertexAO(sU0, sV1, sampleAir(-1, 1));

                aoMask[n] = ao0 | (ao1 << 2) | (ao2 << 4) | (ao3 << 6);
              }
              n++;
            } else {
              // Transmissive pass: render faces between water/glass and Air,
              // or between water and glass. Each face owned strictly by one chunk.
              const aTr = a !== 0 && isSlotTransmissive[a] === 1;
              const bTr = b !== 0 && isSlotTransmissive[b] === 1;
              aoMask[n] = 0xff;
              if (aTr && b === 0 && aInChunk) {
                mask[n++] = a;
              } else if (bTr && a === 0 && bInChunk) {
                mask[n++] = -b;
              } else if (aTr && bTr && isSlotWater[a] !== isSlotWater[b]) {
                if (isSlotWater[a] && aInChunk) {
                  mask[n++] = a;
                } else if (!isSlotWater[a] && bInChunk) {
                  mask[n++] = -b;
                } else {
                  mask[n++] = 0;
                }
              } else {
                mask[n++] = 0;
              }
            }
          }
        }

        x[d]++;
        n = 0;

        for (let j = 0; j < vLen; j++) {
          for (let i = 0; i < uLen; ) {
            const colorCode = mask[n];
            if (colorCode !== 0) {
              const aoKey = aoMask[n];
              const qAo00 = aoKey & 3;
              const qAo10 = (aoKey >> 2) & 3;
              const qAo11 = (aoKey >> 4) & 3;
              const qAo01 = (aoKey >> 6) & 3;

              let w = 1;
              let h = 1;

              // AO-aware Greedy Meshing
              if (mode === 'greedy' || passKind === 'transmissive') {
                const canMergeU = passKind === 'transmissive' || (qAo00 === qAo10 && qAo01 === qAo11);
                if (canMergeU) {
                  while (
                    i + w < uLen &&
                    mask[n + w] === colorCode &&
                    (passKind === 'transmissive' || aoMask[n + w] === aoKey)
                  ) {
                    w++;
                  }
                }

                const canMergeV = passKind === 'transmissive' || (qAo00 === qAo01 && qAo10 === qAo11);
                if (canMergeV) {
                  let canExtend = true;
                  while (j + h < vLen) {
                    for (let k = 0; k < w; k++) {
                      const checkIdx = n + k + h * uLen;
                      if (
                        mask[checkIdx] !== colorCode ||
                        (passKind === 'opaque' && aoMask[checkIdx] !== aoKey)
                      ) {
                        canExtend = false;
                        break;
                      }
                    }
                    if (!canExtend) break;
                    h++;
                  }
                }
              }

              const isPositiveFace = colorCode > 0;
              const palIdx = Math.abs(colorCode);
              const pal = palette[palIdx] || palette[1];
              const mType = resolveMaterialType(pal);

              x[u] = uStart + i;
              x[v] = vStart + j;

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

              const ao00 = passKind === 'opaque' ? AO_FACTORS[qAo00] : 1.0;
              const ao10 = passKind === 'opaque' ? AO_FACTORS[qAo10] : 1.0;
              const ao11 = passKind === 'opaque' ? AO_FACTORS[qAo11] : 1.0;
              const ao01 = passKind === 'opaque' ? AO_FACTORS[qAo01] : 1.0;

              // Normalized 0..1 AO factor stored in aPbr.w for live GPU AO slider control
              const aoNorm00 = passKind === 'opaque' ? qAo00 / 3.0 : 1.0;
              const aoNorm10 = passKind === 'opaque' ? qAo10 / 3.0 : 1.0;
              const aoNorm11 = passKind === 'opaque' ? qAo11 / 3.0 : 1.0;
              const aoNorm01 = passKind === 'opaque' ? qAo01 / 3.0 : 1.0;

              _tempColor.setRGB(pal.r / 255, pal.g / 255, pal.b / 255, THREE.SRGBColorSpace);
              const baseR = _tempColor.r;
              const baseG = _tempColor.g;
              const baseB = _tempColor.b;

              let p0 = pal.roughness ?? 0.6;
              let p1 = pal.metalness ?? 0.0;
              let p2 = mType === 'emissive' ? Math.max(0.4, pal.emissive ?? 1.0) : (pal.emissive ?? 0.0);
              let p3 = 1.0;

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
              const atlasU = (Math.min(255, Math.max(0, palIdx)) + 0.5) / 256;

              const pushVert = (pos: number[], ao: number, aoNorm: number, uCoord: number, vCoord: number) => {
                positions.push(pos[0] - pivot[0], pos[1] - pivot[1], pos[2] - pivot[2]);
                normals.push(norm[0], norm[1], norm[2]);
                const colorAo = bakeAoInColors ? ao : 1.0;
                if (usePaletteAtlasUv) {
                  colors.push(colorAo, colorAo, colorAo);
                  uvs.push(atlasU, 0.5);
                } else {
                  colors.push(baseR * colorAo, baseG * colorAo, baseB * colorAo);
                  uvs.push(uCoord, vCoord);
                }
                pbr.push(p0, p1, p2, passKind === 'opaque' ? aoNorm : p3);
              };

              if (isPositiveFace) {
                pushVert(v0, ao00, aoNorm00, 0, 0);
                pushVert(v1, ao10, aoNorm10, w, 0);
                pushVert(v2, ao11, aoNorm11, w, h);
                pushVert(v3, ao01, aoNorm01, 0, h);
              } else {
                pushVert(v0, ao00, aoNorm00, 0, 0);
                pushVert(v3, ao01, aoNorm01, 0, h);
                pushVert(v2, ao11, aoNorm11, w, h);
                pushVert(v1, ao10, aoNorm10, w, 0);
              }

              // Connect the brighter diagonal to prevent pinched AO shadow anisotropy in concave corners
              if (ao00 + ao11 > ao10 + ao01) {
                indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
                indices.push(baseIndex, baseIndex + 2, baseIndex + 3);
              } else {
                indices.push(baseIndex + 1, baseIndex + 2, baseIndex + 3);
                indices.push(baseIndex + 1, baseIndex + 3, baseIndex);
              }

              for (let l = 0; l < h; l++) {
                for (let k = 0; k < w; k++) {
                  mask[n + k + l * uLen] = 0;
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
  const transmissive = hasTransmissiveVoxel ? runPass('transmissive') : emptyMeshData(0);

  return {
    opaque,
    transmissive,
    triangleCount: opaque.triangleCount + transmissive.triangleCount,
    voxelCount,
  };
}

/**
 * Builds meshes for a single 32x32x32 chunk (cx, cy, cz) with seamless cross-chunk AO and face culling.
 */
export function buildVoxelChunkMeshes(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number],
  mode: MeshingMode,
  cx: number,
  cy: number,
  cz: number,
  chunkSize: number = CHUNK_SIZE,
  bakeAoInColors: boolean = false
): DualMeshData {
  const [W, H, D] = size;
  const x0 = cx * chunkSize;
  const y0 = cy * chunkSize;
  const z0 = cz * chunkSize;
  const x1 = Math.min(W, x0 + chunkSize);
  const y1 = Math.min(H, y0 + chunkSize);
  const z1 = Math.min(D, z0 + chunkSize);
  return buildVoxelRegionMeshes(voxels, size, palette, pivot, mode, [x0, y0, z0], [x1, y1, z1], bakeAoInColors);
}

/**
 * Builds separated Opaque (Diffuse/Metal/Emissive) and Transmissive (Glass/Water)
 * voxel meshes across the full volume (used for exports and small models).
 */
export function buildVoxelMeshes(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number] = [0, 0, 0],
  mode: MeshingMode = 'greedy',
  bakeAoInColors: boolean = false,
  usePaletteAtlasUv: boolean = false
): DualMeshData {
  return buildVoxelRegionMeshes(
    voxels,
    size,
    palette,
    pivot,
    mode,
    [0, 0, 0],
    size,
    bakeAoInColors,
    usePaletteAtlasUv
  );
}

/**
 * Legacy single-mesh helper used by GLTF exporter
 */
export function buildGreedyMesh(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number] = [0, 0, 0],
  mode: MeshingMode = 'cubes',
  bakeAoInColors: boolean = false,
  usePaletteAtlasUv: boolean = false
): MeshData {
  return buildVoxelMeshes(voxels, size, palette, pivot, mode, bakeAoInColors, usePaletteAtlasUv).opaque;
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
