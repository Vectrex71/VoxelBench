/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { NodeBooleanOp, SceneNode, VolumeOpType } from '../types/voxel';
import type { VolumeWorkerRequest, VolumeWorkerResponse } from '../workers/volumeWorker';
import {
  booleanNodesOperation,
  flipVolume,
  hollowVolume,
  rotateVolume90,
  scaleVolume2x,
  scaleVolumeHalf,
  type VolumeResult,
} from './volumeOperations';

let workerInstance: Worker | null = null;
let workerFailed = false;
let nextRequestId = 1;
const pendingRequests = new Map<
  number,
  { resolve: (res: VolumeResult) => void; reject: (err: Error) => void }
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
        entry.resolve(msg.result);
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
      pendingRequests.set(id, { resolve, reject });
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
      pendingRequests.set(id, { resolve, reject });
      worker.postMessage(req, [targetCopy.voxels.buffer, partnerCopy.voxels.buffer]);
    });
  } catch {
    return booleanNodesOperation(targetNode, partnerNode, allNodes, op);
  }
}
