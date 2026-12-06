/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  booleanNodesOperation,
  flipVolume,
  hollowVolume,
  rotateVolume90,
  scaleVolume2x,
  scaleVolumeHalf,
  type VolumeResult,
} from '../utils/volumeOperations';
import {
  buildVoxelChunkMeshes,
  getChunkKey,
  type DualMeshData,
  type MeshingMode,
} from '../utils/mesher';
import type { NodeBooleanOp, PaletteColor, SceneNode, VolumeOpType } from '../types/voxel';

export interface MeshChunkWorkerEntry {
  key: string;
  mesh: DualMeshData;
}

export type VolumeWorkerRequest =
  | {
      id: number;
      kind: 'volumeOp';
      op: Exclude<VolumeOpType, 'crop'>;
      voxels: Uint8Array;
      size: [number, number, number];
      pivot: [number, number, number];
      selection?: number[];
    }
  | {
      id: number;
      kind: 'booleanOp';
      targetNode: SceneNode;
      partnerNode: SceneNode;
      allNodes: SceneNode[];
      op: NodeBooleanOp;
    }
  | {
      id: number;
      kind: 'meshChunks';
      voxels: Uint8Array;
      size: [number, number, number];
      palette: PaletteColor[];
      pivot: [number, number, number];
      mode: MeshingMode;
      chunks: [number, number, number][];
      chunkSize: number;
    };

export type VolumeWorkerResponse =
  | {
      id: number;
      ok: true;
      kind: 'volume';
      result: VolumeResult;
    }
  | {
      id: number;
      ok: true;
      kind: 'meshChunks';
      chunks: MeshChunkWorkerEntry[];
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

function collectMeshTransferables(mesh: DualMeshData, set: Set<ArrayBuffer>) {
  const passes = [mesh.opaque, mesh.transmissive];
  for (let i = 0; i < passes.length; i++) {
    const p = passes[i];
    if (p.positions.byteLength > 0 && p.positions.buffer instanceof ArrayBuffer) set.add(p.positions.buffer);
    if (p.normals.byteLength > 0 && p.normals.buffer instanceof ArrayBuffer) set.add(p.normals.buffer);
    if (p.colors.byteLength > 0 && p.colors.buffer instanceof ArrayBuffer) set.add(p.colors.buffer);
    if (p.uvs.byteLength > 0 && p.uvs.buffer instanceof ArrayBuffer) set.add(p.uvs.buffer);
    if (p.pbr.byteLength > 0 && p.pbr.buffer instanceof ArrayBuffer) set.add(p.pbr.buffer);
    if (p.indices.byteLength > 0 && p.indices.buffer instanceof ArrayBuffer) set.add(p.indices.buffer);
  }
}

self.onmessage = (event: MessageEvent<VolumeWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.kind === 'meshChunks') {
      const results: MeshChunkWorkerEntry[] = [];
      const transferables = new Set<ArrayBuffer>();
      for (let i = 0; i < msg.chunks.length; i++) {
        const [cx, cy, cz] = msg.chunks[i];
        const mesh = buildVoxelChunkMeshes(
          msg.voxels,
          msg.size,
          msg.palette,
          msg.pivot,
          msg.mode,
          cx,
          cy,
          cz,
          msg.chunkSize
        );
        collectMeshTransferables(mesh, transferables);
        results.push({ key: getChunkKey(cx, cy, cz), mesh });
      }
      const payload: VolumeWorkerResponse = {
        id: msg.id,
        ok: true,
        kind: 'meshChunks',
        chunks: results,
      };
      (self as unknown as Worker).postMessage(payload, Array.from(transferables));
      return;
    }

    let res: VolumeResult;

    if (msg.kind === 'booleanOp') {
      res = booleanNodesOperation(msg.targetNode, msg.partnerNode, msg.allNodes, msg.op);
    } else {
      switch (msg.op) {
        case 'rotateX':
          res = rotateVolume90(msg.voxels, msg.size, msg.pivot, 'x', msg.selection);
          break;
        case 'rotateY':
          res = rotateVolume90(msg.voxels, msg.size, msg.pivot, 'y', msg.selection);
          break;
        case 'rotateZ':
          res = rotateVolume90(msg.voxels, msg.size, msg.pivot, 'z', msg.selection);
          break;
        case 'flipX':
          res = flipVolume(msg.voxels, msg.size, msg.pivot, 'x', msg.selection);
          break;
        case 'flipY':
          res = flipVolume(msg.voxels, msg.size, msg.pivot, 'y', msg.selection);
          break;
        case 'flipZ':
          res = flipVolume(msg.voxels, msg.size, msg.pivot, 'z', msg.selection);
          break;
        case 'hollow':
          res = hollowVolume(msg.voxels, msg.size, msg.pivot, msg.selection);
          break;
        case 'scale2x':
          res = scaleVolume2x(msg.voxels, msg.size, msg.pivot);
          break;
        case 'scaleHalf':
          res = scaleVolumeHalf(msg.voxels, msg.size, msg.pivot);
          break;
      }
    }

    const payload: VolumeWorkerResponse = {
      id: msg.id,
      ok: true,
      kind: 'volume',
      result: res,
    };
    (self as unknown as Worker).postMessage(payload, [res.voxels.buffer]);
  } catch (err) {
    const payload: VolumeWorkerResponse = {
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    (self as unknown as Worker).postMessage(payload);
  }
};
