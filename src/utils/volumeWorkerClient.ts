/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { NodeBooleanOp, PaletteColor, SceneNode, VolumeOpType } from '../types/voxel';
import type {
  MeshChunkWorkerEntry,
  VolumeWorkerRequest,
  VolumeWorkerResponse,
} from '../workers/volumeWorker';
import {
  booleanNodesOperation,
  flipVolume,
  hollowVolume,
  rotateVolume90,
  scaleVolume2x,
  scaleVolumeHalf,
  type VolumeResult,
} from './volumeOperations';
import {
  buildVoxelChunkMeshes,
  CHUNK_SIZE,
  getChunkKey,
  type MeshingMode,
} from './mesher';

let workerInstance: Worker | null = null;
let workerFailed = false;
let nextRequestId = 1;
const pendingRequests = new Map<
  number,
  { resolve: (res: unknown) => void; reject: (err: Error) => void }
>();

function getVolumeWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    const w = new Worker(new URL('../workers/volumeWorker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (e: MessageEvent<VolumeWorkerResponse>) => {
      const msg = e.data;
      const entry = pendingRequests.get(msg.id);
      if (!entry) return;
      pendingRequests.delete(msg.id);
      if (msg.ok) {
        if (msg.kind === 'meshChunks') {
          entry.resolve(msg.chunks);
        } else {
          entry.resolve(msg.result);
        }
      } else {
        entry.reject(new Error(msg.error));
      }
    };
    w.onerror = () => {
      workerFailed = true;
      workerInstance = null;
      pendingRequests.forEach(({ reject }) => reject(new Error('Volume worker failed')));
      pendingRequests.clear();
    };
    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

function runVolumeOpSync(
  op: Exclude<VolumeOpType, 'crop'>,
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  selection?: number[]
): VolumeResult {
  switch (op) {
    case 'rotateX':
      return rotateVolume90(voxels, size, pivot, 'x', selection);
    case 'rotateY':
      return rotateVolume90(voxels, size, pivot, 'y', selection);
    case 'rotateZ':
      return rotateVolume90(voxels, size, pivot, 'z', selection);
    case 'flipX':
      return flipVolume(voxels, size, pivot, 'x', selection);
    case 'flipY':
      return flipVolume(voxels, size, pivot, 'y', selection);
    case 'flipZ':
      return flipVolume(voxels, size, pivot, 'z', selection);
    case 'hollow':
      return hollowVolume(voxels, size, pivot, selection);
    case 'scale2x':
      return scaleVolume2x(voxels, size, pivot);
    case 'scaleHalf':
      return scaleVolumeHalf(voxels, size, pivot);
  }
}

function runMeshChunksSync(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number],
  mode: MeshingMode,
  chunks: [number, number, number][],
  chunkSize: number = CHUNK_SIZE
): MeshChunkWorkerEntry[] {
  const results: MeshChunkWorkerEntry[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const [cx, cy, cz] = chunks[i];
    results.push({
      key: getChunkKey(cx, cy, cz),
      mesh: buildVoxelChunkMeshes(voxels, size, palette, pivot, mode, cx, cy, cz, chunkSize),
    });
  }
  return results;
}

/**
 * Runs heavy volume transforms off-thread in a Web Worker for medium/large grids
 * so the UI never freezes, with automatic main-thread fallback for small grids or worker failures.
 */
export async function runVolumeOpAsync(
  op: Exclude<VolumeOpType, 'crop'>,
  voxels: Uint8Array,
  size: [number, number, number],
  pivot: [number, number, number],
  selection?: number[]
): Promise<VolumeResult> {
  const shouldOffload = voxels.length >= 32768 || op === 'scale2x' || op === 'hollow';
  const worker = shouldOffload ? getVolumeWorker() : null;
  if (!worker) {
    return runVolumeOpSync(op, voxels, size, pivot, selection);
  }

  try {
    const id = nextRequestId++;
    const copy = new Uint8Array(voxels);
    const req: VolumeWorkerRequest = {
      id,
      kind: 'volumeOp',
      op,
      voxels: copy,
      size: [...size] as [number, number, number],
      pivot: [...pivot] as [number, number, number],
      selection,
    };
    return await new Promise<VolumeResult>((resolve, reject) => {
      pendingRequests.set(id, {
        resolve: (val) => resolve(val as VolumeResult),
        reject,
      });
      worker.postMessage(req, [copy.buffer]);
    });
  } catch {
    return runVolumeOpSync(op, voxels, size, pivot, selection);
  }
}

/**
 * Runs CSG node boolean operations off-thread in a Web Worker when grids are large.
 */
export async function runBooleanOpAsync(
  targetNode: SceneNode,
  partnerNode: SceneNode,
  allNodes: SceneNode[],
  op: NodeBooleanOp
): Promise<VolumeResult> {
  const shouldOffload = targetNode.voxels.length + partnerNode.voxels.length >= 32768;
  const worker = shouldOffload ? getVolumeWorker() : null;
  if (!worker) {
    return booleanNodesOperation(targetNode, partnerNode, allNodes, op);
  }

  try {
    const id = nextRequestId++;
    const targetCopy: SceneNode = { ...targetNode, voxels: new Uint8Array(targetNode.voxels), dirtyChunks: undefined };
    const partnerCopy: SceneNode = { ...partnerNode, voxels: new Uint8Array(partnerNode.voxels), dirtyChunks: undefined };
    // Only send lightweight transform hierarchy metadata for other nodes (zero unnecessary voxel copying)
    const lightNodes: SceneNode[] = allNodes.map(n =>
      n.id === targetNode.id
        ? targetCopy
        : n.id === partnerNode.id
          ? partnerCopy
          : { ...n, voxels: new Uint8Array(0), dirtyChunks: undefined }
    );
    const req: VolumeWorkerRequest = {
      id,
      kind: 'booleanOp',
      targetNode: targetCopy,
      partnerNode: partnerCopy,
      allNodes: lightNodes,
      op,
    };
    return await new Promise<VolumeResult>((resolve, reject) => {
      pendingRequests.set(id, {
        resolve: (val) => resolve(val as VolumeResult),
        reject,
      });
      worker.postMessage(req, [targetCopy.voxels.buffer, partnerCopy.voxels.buffer]);
    });
  } catch {
    return booleanNodesOperation(targetNode, partnerNode, allNodes, op);
  }
}

/**
 * Runs full-node chunked greedy/cube meshing off-thread in a Web Worker for large grids (64³–256³)
 * with automatic main-thread fallback if Web Workers are unavailable.
 */
export async function runMeshChunksAsync(
  voxels: Uint8Array,
  size: [number, number, number],
  palette: PaletteColor[],
  pivot: [number, number, number],
  mode: MeshingMode,
  chunks: [number, number, number][],
  chunkSize: number = CHUNK_SIZE
): Promise<MeshChunkWorkerEntry[]> {
  if (chunks.length === 0) return [];
  const worker = getVolumeWorker();
  if (!worker) {
    return runMeshChunksSync(voxels, size, palette, pivot, mode, chunks, chunkSize);
  }

  try {
    const id = nextRequestId++;
    const copy = new Uint8Array(voxels);
    const req: VolumeWorkerRequest = {
      id,
      kind: 'meshChunks',
      voxels: copy,
      size: [...size] as [number, number, number],
      palette,
      pivot: [...pivot] as [number, number, number],
      mode,
      chunks,
      chunkSize,
    };
    return await new Promise<MeshChunkWorkerEntry[]>((resolve, reject) => {
      pendingRequests.set(id, {
        resolve: (val) => resolve(val as MeshChunkWorkerEntry[]),
        reject,
      });
      worker.postMessage(req, [copy.buffer]);
    });
  } catch {
    return runMeshChunksSync(voxels, size, palette, pivot, mode, chunks, chunkSize);
  }
}
