/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  CameraEasingPreset,
  CameraPath,
  CameraWaypoint,
  CubicBezierPoints,
} from '../types/voxel';

export const CAMERA_EASING_BEZIERS: Record<Exclude<CameraEasingPreset, 'custom'>, CubicBezierPoints> = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
};

export const CAMERA_EASING_OPTIONS: {
  id: CameraEasingPreset;
  short: string;
  label: string;
}[] = [
  { id: 'linear', short: 'Lin', label: 'Linear (Constant Speed)' },
  { id: 'easeIn', short: 'In', label: 'Ease In (Accelerate)' },
  { id: 'easeOut', short: 'Out', label: 'Ease Out (Decelerate)' },
  { id: 'easeInOut', short: 'InOut', label: 'Ease In-Out (Smooth)' },
  { id: 'custom', short: 'Curve', label: 'Custom Bézier Speed Curve' },
];

export function getWaypointBezier(wp: Pick<CameraWaypoint, 'easing' | 'bezier'>): CubicBezierPoints {
  if (wp.easing === 'custom' && wp.bezier && wp.bezier.length === 4) {
    return wp.bezier;
  }
  return CAMERA_EASING_BEZIERS[wp.easing === 'custom' ? 'easeInOut' : wp.easing];
}

function cubicBezierAxis(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function cubicBezierDerivative(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

/**
 * Evaluates a standard CSS/animation cubic-bezier(x1, y1, x2, y2) curve at normalized time t in [0, 1].
 * Uses Newton-Raphson iteration with bisection fallback for exact monotonic inversion.
 */
export function evaluateCubicBezier(t: number, bezier: CubicBezierPoints): number {
  const x = Math.max(0, Math.min(1, t));
  const [x1, y1, x2, y2] = bezier;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (Math.abs(x1 - y1) < 1e-4 && Math.abs(x2 - y2) < 1e-4) return x;

  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = cubicBezierAxis(u, x1, x2) - x;
    if (Math.abs(err) < 1e-5) break;
    const d = cubicBezierDerivative(u, x1, x2);
    if (Math.abs(d) < 1e-6) break;
    u = Math.max(0, Math.min(1, u - err / d));
  }

  // Bisection polish if Newton didn't fully converge
  if (Math.abs(cubicBezierAxis(u, x1, x2) - x) > 1e-4) {
    let lo = 0;
    let hi = 1;
    u = x;
    for (let i = 0; i < 12; i++) {
      const val = cubicBezierAxis(u, x1, x2);
      if (Math.abs(val - x) < 1e-5) break;
      if (val < x) lo = u;
      else hi = u;
      u = (lo + hi) * 0.5;
    }
  }

  return cubicBezierAxis(u, y1, y2);
}

export function applyCameraEasing(
  t: number,
  easing: CameraEasingPreset = 'easeInOut',
  bezier?: CubicBezierPoints
): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (easing === 'linear') return clamped;
  const pts = easing === 'custom' && bezier ? bezier : CAMERA_EASING_BEZIERS[easing === 'custom' ? 'easeInOut' : easing];
  return evaluateCubicBezier(clamped, pts);
}

/**
 * Evaluates a centripetal Catmull-Rom segment between p1 and p2 given neighbors p0, p3.
 * Alpha = 0.5 prevents cusps and overshoot loops around tight voxel corners.
 */
function evalCatmullRomVec3(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  u: number
): [number, number, number] {
  const distPow = (a: [number, number, number], b: [number, number, number]) => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    return Math.pow(Math.max(d, 1e-4), 0.5);
  };

  const t0 = 0;
  const t1 = t0 + distPow(p0, p1);
  const t2 = t1 + distPow(p1, p2);
  const t3 = t2 + distPow(p2, p3);
  const t = t1 + (t2 - t1) * Math.max(0, Math.min(1, u));

  const lerp3 = (
    a: [number, number, number],
    b: [number, number, number],
    ta: number,
    tb: number
  ): [number, number, number] => {
    const denom = tb - ta;
    if (Math.abs(denom) < 1e-6) return a;
    const w1 = (tb - t) / denom;
    const w2 = (t - ta) / denom;
    return [
      a[0] * w1 + b[0] * w2,
      a[1] * w1 + b[1] * w2,
      a[2] * w1 + b[2] * w2,
    ];
  };

  const A1 = lerp3(p0, p1, t0, t1);
  const A2 = lerp3(p1, p2, t1, t2);
  const A3 = lerp3(p2, p3, t2, t3);
  const B1 = lerp3(A1, A2, t0, t2);
  const B2 = lerp3(A2, A3, t1, t3);
  return lerp3(B1, B2, t1, t2);
}

export interface SampledCameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  roll: number;
}

export function sortCameraWaypoints(waypoints: CameraWaypoint[]): CameraWaypoint[] {
  return [...waypoints].sort((a, b) => a.time - b.time);
}

/**
 * Samples the 3D camera path (position, look-at target, FOV, roll) at a given time in seconds.
 */
export function sampleCameraPath(path: CameraPath, timeSec: number): SampledCameraPose | null {
  const sorted = sortCameraWaypoints(path.waypoints);
  const count = sorted.length;
  if (count === 0) return null;
  if (count === 1) {
    const w = sorted[0];
    return {
      position: [...w.position] as [number, number, number],
      target: [...w.target] as [number, number, number],
      fov: w.fov,
      roll: w.roll,
    };
  }

  const duration = Math.max(0.1, path.duration);
  let t = timeSec;
  if (path.closed) {
    t = ((t % duration) + duration) % duration;
  } else {
    t = Math.max(0, Math.min(duration, t));
  }

  // Locate active segment [i0 -> i1]
  let i0 = 0;
  let i1 = 1;
  let segT = 0;

  if (!path.closed) {
    if (t <= sorted[0].time) {
      const w = sorted[0];
      return {
        position: [...w.position] as [number, number, number],
        target: [...w.target] as [number, number, number],
        fov: w.fov,
        roll: w.roll,
      };
    }
    if (t >= sorted[count - 1].time) {
      const w = sorted[count - 1];
      return {
        position: [...w.position] as [number, number, number],
        target: [...w.target] as [number, number, number],
        fov: w.fov,
        roll: w.roll,
      };
    }
    for (let i = 0; i < count - 1; i++) {
      if (t >= sorted[i].time && t <= sorted[i + 1].time) {
        i0 = i;
        i1 = i + 1;
        const span = Math.max(1e-5, sorted[i1].time - sorted[i0].time);
        segT = (t - sorted[i0].time) / span;
        break;
      }
    }
  } else {
    // Closed loop: wrap segment from last waypoint back to first waypoint across duration boundary
    const firstT = sorted[0].time;
    const lastT = sorted[count - 1].time;
    if (t < firstT || t >= lastT) {
      i0 = count - 1;
      i1 = 0;
      const wrapSpan = Math.max(1e-4, duration - lastT + firstT);
      const elapsed = t >= lastT ? t - lastT : duration - lastT + t;
      segT = elapsed / wrapSpan;
    } else {
      for (let i = 0; i < count - 1; i++) {
        if (t >= sorted[i].time && t <= sorted[i + 1].time) {
          i0 = i;
          i1 = i + 1;
          const span = Math.max(1e-5, sorted[i1].time - sorted[i0].time);
          segT = (t - sorted[i0].time) / span;
          break;
        }
      }
    }
  }

  const w1 = sorted[i0];
  const w2 = sorted[i1];
  const easedU = applyCameraEasing(segT, w1.easing, w1.bezier);

  const getIdx = (idx: number) => {
    if (path.closed) {
      return ((idx % count) + count) % count;
    }
    return Math.max(0, Math.min(count - 1, idx));
  };

  const w0 = sorted[getIdx(i0 - 1)];
  const w3 = sorted[getIdx(i1 + 1)];

  // Extrapolate virtual endpoints cleanly for open splines so endpoints stay C1 smooth
  const p0: [number, number, number] =
    !path.closed && i0 === 0
      ? [
          w1.position[0] * 2 - w2.position[0],
          w1.position[1] * 2 - w2.position[1],
          w1.position[2] * 2 - w2.position[2],
        ]
      : w0.position;
  const p3: [number, number, number] =
    !path.closed && i1 === count - 1
      ? [
          w2.position[0] * 2 - w1.position[0],
          w2.position[1] * 2 - w1.position[1],
          w2.position[2] * 2 - w1.position[2],
        ]
      : w3.position;

  const t0: [number, number, number] =
    !path.closed && i0 === 0
      ? [
          w1.target[0] * 2 - w2.target[0],
          w1.target[1] * 2 - w2.target[1],
          w1.target[2] * 2 - w2.target[2],
        ]
      : w0.target;
  const t3: [number, number, number] =
    !path.closed && i1 === count - 1
      ? [
          w2.target[0] * 2 - w1.target[0],
          w2.target[1] * 2 - w1.target[1],
          w2.target[2] * 2 - w1.target[2],
        ]
      : w3.target;

  const position = evalCatmullRomVec3(p0, w1.position, w2.position, p3, easedU);
  const target = evalCatmullRomVec3(t0, w1.target, w2.target, t3, easedU);
  const fov = THREE.MathUtils.lerp(w1.fov, w2.fov, easedU);
  const roll = THREE.MathUtils.lerp(w1.roll, w2.roll, easedU);

  return { position, target, fov, roll };
}

export interface SpeedSplineSample {
  position: [number, number, number];
  target: [number, number, number];
  speedNorm: number; // 0 (slow/hover) .. 1 (fast)
}

/**
 * Generates dense samples along the camera spline with normalized velocity for speed color-coding.
 */
export function sampleSpeedColoredSpline(path: CameraPath, steps = 96): SpeedSplineSample[] {
  if (path.waypoints.length < 2) return [];
  const duration = Math.max(0.1, path.duration);
  const raw: { pos: [number, number, number]; tgt: [number, number, number] }[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * duration;
    const pose = sampleCameraPath(path, t);
    if (pose) {
      raw.push({ pos: pose.position, tgt: pose.target });
    }
  }
  if (raw.length < 2) return [];

  const speeds: number[] = new Array(raw.length).fill(0);
  let minS = Infinity;
  let maxS = 0;
  const dt = duration / steps;

  for (let i = 0; i < raw.length; i++) {
    const a = raw[Math.max(0, i - 1)].pos;
    const b = raw[Math.min(raw.length - 1, i + 1)].pos;
    const span = (i === 0 || i === raw.length - 1) ? dt : dt * 2;
    const v = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / Math.max(span, 1e-4);
    speeds[i] = v;
    if (v < minS) minS = v;
    if (v > maxS) maxS = v;
  }

  const range = maxS - minS;
  return raw.map((item, i) => ({
    position: item.pos,
    target: item.tgt,
    speedNorm: range < 1e-3 ? 0.45 : Math.max(0, Math.min(1, (speeds[i] - minS) / range)),
  }));
}

/**
 * Maps normalized speed [0..1] to an intuitive studio color ramp:
 * Slow/Hover (cool blue) -> Cruise (emerald/cyan) -> Fast (amber/coral).
 */
export function speedToColor(norm: number, out: THREE.Color): THREE.Color {
  const n = Math.max(0, Math.min(1, norm));
  if (n < 0.5) {
    const k = n * 2;
    // #3b82f6 -> #10b981
    out.setRGB(
      THREE.MathUtils.lerp(0.23, 0.06, k),
      THREE.MathUtils.lerp(0.51, 0.73, k),
      THREE.MathUtils.lerp(0.96, 0.51, k)
    );
  } else {
    const k = (n - 0.5) * 2;
    // #10b981 -> #f59e0b -> #ef4444
    out.setRGB(
      THREE.MathUtils.lerp(0.06, 0.96, k),
      THREE.MathUtils.lerp(0.73, 0.42, k),
      THREE.MathUtils.lerp(0.51, 0.14, k)
    );
  }
  return out;
}

const _camFwd = new THREE.Vector3();
const _rollQuat = new THREE.Quaternion();
const _targetVec = new THREE.Vector3();

/**
 * Applies a sampled camera pose (position, look-at target, FOV, roll) cleanly to a Three.js PerspectiveCamera.
 */
export function applyCameraPoseToThree(camera: THREE.PerspectiveCamera, pose: SampledCameraPose): void {
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  _targetVec.set(pose.target[0], pose.target[1], pose.target[2]);
  camera.up.set(0, 1, 0);
  camera.lookAt(_targetVec);

  if (Math.abs(pose.roll) > 1e-3) {
    _camFwd.subVectors(_targetVec, camera.position).normalize();
    _rollQuat.setFromAxisAngle(_camFwd, THREE.MathUtils.degToRad(pose.roll));
    camera.quaternion.premultiply(_rollQuat);
  }

  if (Math.abs(camera.fov - pose.fov) > 1e-3) {
    camera.fov = Math.max(15, Math.min(110, pose.fov));
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld(true);
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export type StarterCameraPreset = 'orbit' | 'dolly' | 'flyover';

/**
 * Creates a ready-to-play cinematic camera path sized automatically to the active voxel scene bounds.
 */
export function createStarterCameraPath(
  preset: StarterCameraPreset,
  center: [number, number, number],
  radius: number
): CameraPath {
  const [cx, cy, cz] = center;
  const r = Math.max(14, radius * 2.1);
  const mkId = (idx: number) => `cam-wp-${Date.now().toString(36)}-${idx}`;

  if (preset === 'orbit') {
    const duration = 8;
    const pts: CameraWaypoint[] = [0, 1, 2, 3].map((i) => {
      const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const elev = cy + r * (i % 2 === 0 ? 0.36 : 0.56);
      return {
        id: mkId(i),
        time: (i / 4) * duration,
        position: [r1(cx + Math.cos(ang) * r), r1(elev), r1(cz + Math.sin(ang) * r)],
        target: [r1(cx), r1(cy), r1(cz)],
        fov: 45,
        roll: 0,
        easing: 'linear',
      };
    });
    return {
      enabled: true,
      closed: true,
      duration,
      waypoints: pts,
    };
  }

  if (preset === 'dolly') {
    const duration = 6;
    return {
      enabled: true,
      closed: false,
      duration,
      waypoints: [
        {
          id: mkId(0),
          time: 0,
          position: [r1(cx + r * 1.25), r1(cy + r * 0.65), r1(cz + r * 1.15)],
          target: [r1(cx), r1(cy + radius * 0.15), r1(cz)],
          fov: 42,
          roll: 0,
          easing: 'easeInOut',
        },
        {
          id: mkId(1),
          time: 2.6,
          position: [r1(cx + r * 0.48), r1(cy + r * 0.2), r1(cz + r * 0.72)],
          target: [r1(cx), r1(cy + radius * 0.2), r1(cz)],
          fov: 48,
          roll: -3,
          easing: 'easeOut',
        },
        {
          id: mkId(2),
          time: duration,
          position: [r1(cx - r * 0.72), r1(cy + r * 0.42), r1(cz + r * 0.65)],
          target: [r1(cx), r1(cy), r1(cz)],
          fov: 45,
          roll: 0,
          easing: 'easeOut',
        },
      ],
    };
  }

  // 'flyover' — sweeping drone pass
  const duration = 7;
  return {
    enabled: true,
    closed: false,
    duration,
    waypoints: [
      {
        id: mkId(0),
        time: 0,
        position: [r1(cx - r * 1.35), r1(cy + r * 0.75), r1(cz + r * 0.95)],
        target: [r1(cx - radius * 0.2), r1(cy), r1(cz)],
        fov: 50,
        roll: 4,
        easing: 'easeInOut',
      },
      {
        id: mkId(1),
        time: 2.5,
        position: [r1(cx - r * 0.1), r1(cy + r * 0.42), r1(cz + r * 0.55)],
        target: [r1(cx), r1(cy + radius * 0.1), r1(cz - radius * 0.1)],
        fov: 54,
        roll: -4,
        easing: 'easeInOut',
      },
      {
        id: mkId(2),
        time: 5.0,
        position: [r1(cx + r * 0.85), r1(cy + r * 0.35), r1(cz - r * 0.45)],
        target: [r1(cx + radius * 0.15), r1(cy), r1(cz)],
        fov: 48,
        roll: 2,
        easing: 'easeOut',
      },
      {
        id: mkId(3),
        time: duration,
        position: [r1(cx + r * 1.3), r1(cy + r * 0.85), r1(cz - r * 1.05)],
        target: [r1(cx), r1(cy), r1(cz)],
        fov: 45,
        roll: 0,
        easing: 'easeOut',
      },
    ],
  };
}
