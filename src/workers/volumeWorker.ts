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
import type { NodeBooleanOp, SceneNode, VolumeOpType } from '../types/voxel';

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
    };

export type VolumeWorkerResponse =
  | {
      id: number;
      ok: true;
      result: VolumeResult;
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

self.onmessage = (event: MessageEvent<VolumeWorkerRequest>) => {
  const msg = event.data;
  try {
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
