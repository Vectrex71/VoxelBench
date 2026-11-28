/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { KeyframeEasing, NodeKeyframe, SceneNode } from '../types/voxel';

export const KEYFRAME_EASING_OPTIONS: { id: KeyframeEasing; label: string; short: string }[] = [
  { id: 'linear', label: 'Linear', short: 'Lin' },
  { id: 'easeIn', label: 'Ease In', short: 'In' },
  { id: 'easeOut', label: 'Ease Out', short: 'Out' },
  { id: 'easeInOut', label: 'Ease In-Out', short: 'InOut' },
  { id: 'step', label: 'Step (Hold)', short: 'Step' },
];

/**
 * Maps linear progress t in [0..1] through the requested keyframe easing curve.
 */
export function applyKeyframeEasing(t: number, easing?: KeyframeEasing): number {
  const c = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'easeIn':
      return c * c * c;
    case 'easeOut': {
      const inv = 1 - c;
      return 1 - inv * inv * inv;
    }
    case 'easeInOut':
      return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
    case 'step':
      return c >= 1 ? 1 : 0;
    case 'linear':
    default:
      return c;
  }
}

/**
 * Evaluates a node's interpolated position & Euler rotation (degrees) at timestamp `time`,
 * honoring per-keyframe easing curves.
 */
export function sampleKeyframesAtTime(
  keyframes: NodeKeyframe[],
  time: number,
  fallbackPos: [number, number, number],
  fallbackRot: [number, number, number]
): { position: [number, number, number]; rotation: [number, number, number] } {
  if (!keyframes || keyframes.length === 0) {
    return {
      position: [...fallbackPos] as [number, number, number],
      rotation: [...fallbackRot] as [number, number, number],
    };
  }
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  let prev = sorted[0];
  let next = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].time <= time) prev = sorted[i];
    if (sorted[i].time >= time) {
      next = sorted[i];
      break;
    }
  }
  const span = next.time - prev.time;
  if (prev === next || span <= 1e-6) {
    return {
      position: [...prev.position] as [number, number, number],
      rotation: [...prev.rotation] as [number, number, number],
    };
  }
  const rawT = Math.max(0, Math.min(1, (time - prev.time) / span));
  const t = applyKeyframeEasing(rawT, prev.easing);
  return {
    position: [
      parseFloat((prev.position[0] + (next.position[0] - prev.position[0]) * t).toFixed(2)),
      parseFloat((prev.position[1] + (next.position[1] - prev.position[1]) * t).toFixed(2)),
      parseFloat((prev.position[2] + (next.position[2] - prev.position[2]) * t).toFixed(2)),
    ],
    rotation: [
      Math.round(prev.rotation[0] + (next.rotation[0] - prev.rotation[0]) * t),
      Math.round(prev.rotation[1] + (next.rotation[1] - prev.rotation[1]) * t),
      Math.round(prev.rotation[2] + (next.rotation[2] - prev.rotation[2]) * t),
    ],
  };
}

/**
 * Finds the opposite symmetric rig bone (Left <-> Right, L <-> R, FL <-> FR, BL <-> BR)
 * for one-click Mirror Pose in the animation timeline.
 */
export function findSymmetricCounterpart(node: SceneNode, allNodes: SceneNode[]): SceneNode | null {
  const name = node.name.trim();
  const candidates: string[] = [];

  const swapPairs: [RegExp, string][] = [
    [/\bLeft\b/g, 'Right'],
    [/\bRight\b/g, 'Left'],
    [/\bleft\b/g, 'right'],
    [/\bright\b/g, 'left'],
    [/^L([_\s-])/, 'R$1'],
    [/^R([_\s-])/, 'L$1'],
    [/([_\s-])L$/, '$1R'],
    [/([_\s-])R$/, '$1L'],
    [/\bFL\b/g, 'FR'],
    [/\bFR\b/g, 'FL'],
    [/\bBL\b/g, 'BR'],
    [/\bBR\b/g, 'BL'],
    [/\bFront Left\b/gi, 'Front Right'],
    [/\bFront Right\b/gi, 'Front Left'],
    [/\bBack Left\b/gi, 'Back Right'],
    [/\bBack Right\b/gi, 'Back Left'],
  ];

  for (const [regex, replacement] of swapPairs) {
    if (regex.test(name)) {
      const swapped = name.replace(regex, replacement);
      if (swapped !== name) candidates.push(swapped.toLowerCase());
    }
  }

  for (const cand of candidates) {
    const match = allNodes.find(n => n.id !== node.id && n.name.trim().toLowerCase() === cand);
    if (match) return match;
  }

  return null;
}

/**
 * Mirrors a bone's local rotation across the YZ symmetry plane (inverts Y and Z angles; keeps X pitch).
 */
export function mirrorRotationAcrossX(rot: [number, number, number]): [number, number, number] {
  return [rot[0], -rot[1], -rot[2]];
}
