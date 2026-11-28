/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  AtmosphereKeyframe,
  CameraPath,
  DirectorCameraTrack,
  DirectorCutClip,
  DirectorProject,
  RenderSettings,
  TimeRemapKeyframe,
} from '../types/voxel';
import {
  createStarterCameraPath,
  sampleCameraPath,
  SampledCameraPose,
} from './cameraPath';

export const DIRECTOR_CAMERA_COLORS = [
  '#4da3ff', // Studio Sky
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#a855f7', // Violet
  '#f43f5e', // Rose
  '#06b6d4', // Cyan
];

let dirUidCounter = 1;
export function makeDirectorId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(dirUidCounter++).toString(36)}`;
}

export function getActiveDirectorCamera(director: DirectorProject): DirectorCameraTrack {
  return (
    director.cameras.find((c) => c.id === director.activeCameraId) ||
    director.cameras[0]
  );
}

export function sortAtmosphereKeyframes(kfs: AtmosphereKeyframe[]): AtmosphereKeyframe[] {
  return [...kfs].sort((a, b) => a.time - b.time);
}

export function sortTimeRemapKeyframes(kfs: TimeRemapKeyframe[]): TimeRemapKeyframe[] {
  return [...kfs].sort((a, b) => a.time - b.time);
}

export function sortDirectorCuts(cuts: DirectorCutClip[]): DirectorCutClip[] {
  return [...cuts].sort((a, b) => a.startTime - b.startTime);
}

/**
 * Smoothly interpolates hex colors in sRGB space without GC churn.
 */
const _colA = new THREE.Color();
const _colB = new THREE.Color();
function lerpHexColor(hexA: string, hexB: string, t: number): string {
  _colA.set(hexA || '#ffffff');
  _colB.set(hexB || '#ffffff');
  _colA.lerp(_colB, Math.max(0, Math.min(1, t)));
  return `#${_colA.getHexString()}`;
}

/**
 * Shortest-arc angular interpolation for sun azimuth in degrees [0..360).
 */
function lerpAngleDeg(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  const raw = a + diff * Math.max(0, Math.min(1, t));
  return ((raw % 360) + 360) % 360;
}

/**
 * Smoothstep easing for natural lighting & speed transitions.
 */
function smoothstep01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Samples the Time Remapping speed multiplier (0.15x .. 4.0x) at master movie time t.
 */
export function sampleTimeRemapSpeed(keyframes: TimeRemapKeyframe[], t: number): number {
  if (!keyframes || keyframes.length === 0) return 1.0;
  const sorted = sortTimeRemapKeyframes(keyframes);
  if (sorted.length === 1) return Math.max(0.1, Math.min(4.0, sorted[0].speed));
  if (t <= sorted[0].time) return Math.max(0.1, Math.min(4.0, sorted[0].speed));
  if (t >= sorted[sorted.length - 1].time) {
    return Math.max(0.1, Math.min(4.0, sorted[sorted.length - 1].speed));
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = Math.max(1e-5, b.time - a.time);
      const u = smoothstep01((t - a.time) / span);
      return Math.max(0.1, Math.min(4.0, THREE.MathUtils.lerp(a.speed, b.speed, u)));
    }
  }
  return 1.0;
}

/**
 * Integrates speed(tau) dtau from 0 to masterTime so slow-mo (0.25x) and timelapse (3x)
 * smoothly warp rig animations & camera travel without jumps or reversals.
 */
export function integrateRemappedTime(
  keyframes: TimeRemapKeyframe[],
  masterTime: number
): number {
  const t = Math.max(0, masterTime);
  if (!keyframes || keyframes.length === 0 || t <= 1e-6) return t;
  const steps = Math.max(24, Math.min(96, Math.ceil(t * 16)));
  const dt = t / steps;
  let acc = 0;
  let prevSpeed = sampleTimeRemapSpeed(keyframes, 0);
  for (let i = 1; i <= steps; i++) {
    const curSpeed = sampleTimeRemapSpeed(keyframes, i * dt);
    acc += 0.5 * (prevSpeed + curSpeed) * dt;
    prevSpeed = curSpeed;
  }
  return acc;
}

export interface SampledAtmosphere {
  sunAzimuth: number;
  sunElevation: number;
  keyLightIntensity: number;
  keyLightColor: string;
  ambientIntensity: number;
  fogEnabled: boolean;
  fogDensity: number;
  fogColor: string;
  emissiveMultiplier: number;
  backdropColor: string;
}

/**
 * Captures the current RenderSettings as a snapshot AtmosphereKeyframe at the given timestamp.
 */
export function captureAtmosphereKeyframeFromSettings(
  rs: RenderSettings,
  time: number,
  label?: string
): AtmosphereKeyframe {
  return {
    id: makeDirectorId('atmo'),
    time: Math.round(Math.max(0, time) * 100) / 100,
    label,
    sunAzimuth: Math.round(rs.sunAzimuth ?? 42),
    sunElevation: Math.round(rs.sunElevation ?? 54),
    keyLightIntensity: Number((rs.keyLightIntensity ?? 1.9).toFixed(2)),
    keyLightColor: rs.keyLightColor || '#ffffff',
    ambientIntensity: Number((rs.ambientIntensity ?? 0.7).toFixed(2)),
    fogEnabled: Boolean(rs.fogEnabled),
    fogDensity: Number((rs.fogDensity ?? 0.008).toFixed(4)),
    fogColor: rs.backdropColor || '#111317',
    emissiveMultiplier: Number((rs.emissiveMultiplier ?? 1.0).toFixed(2)),
    backdropColor: rs.backdropColor || '#111317',
  };
}

/**
 * Smoothly interpolates animated Sun, Fog, Sky Backdrop & Emissive Lights at master time t.
 * Returns null if no atmosphere keyframes are defined (so base RenderSettings stay untouched).
 */
export function sampleDirectorAtmosphere(
  keyframes: AtmosphereKeyframe[],
  t: number
): SampledAtmosphere | null {
  if (!keyframes || keyframes.length === 0) return null;
  const sorted = sortAtmosphereKeyframes(keyframes);
  const toResult = (k: AtmosphereKeyframe): SampledAtmosphere => ({
    sunAzimuth: k.sunAzimuth,
    sunElevation: k.sunElevation,
    keyLightIntensity: k.keyLightIntensity,
    keyLightColor: k.keyLightColor,
    ambientIntensity: k.ambientIntensity,
    fogEnabled: k.fogEnabled,
    fogDensity: k.fogDensity,
    fogColor: k.fogColor,
    emissiveMultiplier: k.emissiveMultiplier,
    backdropColor: k.backdropColor,
  });

  if (sorted.length === 1 || t <= sorted[0].time) return toResult(sorted[0]);
  if (t >= sorted[sorted.length - 1].time) return toResult(sorted[sorted.length - 1]);

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = Math.max(1e-5, b.time - a.time);
      const u = smoothstep01((t - a.time) / span);
      const fogA = a.fogEnabled ? a.fogDensity : 0;
      const fogB = b.fogEnabled ? b.fogDensity : 0;
      const fogDensity = THREE.MathUtils.lerp(fogA, fogB, u);
      return {
        sunAzimuth: lerpAngleDeg(a.sunAzimuth, b.sunAzimuth, u),
        sunElevation: THREE.MathUtils.lerp(a.sunElevation, b.sunElevation, u),
        keyLightIntensity: THREE.MathUtils.lerp(a.keyLightIntensity, b.keyLightIntensity, u),
        keyLightColor: lerpHexColor(a.keyLightColor, b.keyLightColor, u),
        ambientIntensity: THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, u),
        fogEnabled: fogDensity > 0.0004 || (a.fogEnabled && b.fogEnabled),
        fogDensity,
        fogColor: lerpHexColor(a.fogColor, b.fogColor, u),
        emissiveMultiplier: THREE.MathUtils.lerp(a.emissiveMultiplier, b.emissiveMultiplier, u),
        backdropColor: lerpHexColor(a.backdropColor, b.backdropColor, u),
      };
    }
  }
  return toResult(sorted[0]);
}

/**
 * Merges a sampled atmosphere state cleanly into a base RenderSettings snapshot.
 */
export function applyAtmosphereToRenderSettings(
  base: RenderSettings,
  atmo: SampledAtmosphere | null
): RenderSettings {
  if (!atmo) return base;
  return {
    ...base,
    sunAzimuth: atmo.sunAzimuth,
    sunElevation: atmo.sunElevation,
    keyLightIntensity: atmo.keyLightIntensity,
    keyLightColor: atmo.keyLightColor,
    ambientIntensity: atmo.ambientIntensity,
    fogEnabled: atmo.fogEnabled,
    fogDensity: atmo.fogDensity,
    emissiveMultiplier: atmo.emissiveMultiplier,
    backdropColor: atmo.backdropColor,
  };
}

export interface EvaluatedDirectorFrame {
  activeClip: DirectorCutClip | null;
  activeCamera: DirectorCameraTrack | null;
  primaryPose: SampledCameraPose | null;
  outgoingPose: SampledCameraPose | null;
  crossfadeAlpha: number; // 0 = 100% outgoing, 1 = 100% incoming primaryPose
  fadeBlackAlpha: number; // 0 = clear, 1 = full black screen
  atmosphere: SampledAtmosphere | null;
  remappedTime: number;
  currentSpeed: number;
}

/**
 * Evaluates a single frame of the Multi-Camera Director timeline at masterTime (sec):
 * - Selects the active camera cut clip
 * - Computes hard Cut, Fade-to-Black, or Crossfade dual-camera blend
 * - Evaluates Time Remapping (slow-mo / timelapse)
 * - Evaluates Animated Atmosphere (sun, fog, sky, emissive lights)
 */
export function evaluateDirectorFrame(
  director: DirectorProject,
  masterTime: number
): EvaluatedDirectorFrame {
  const duration = Math.max(0.5, director.duration);
  const t = Math.max(0, Math.min(duration, masterTime));
  const currentSpeed = sampleTimeRemapSpeed(director.timeRemapKeyframes, t);
  const remappedTime = integrateRemappedTime(director.timeRemapKeyframes, t);
  const totalRemapped = Math.max(
    0.1,
    integrateRemappedTime(director.timeRemapKeyframes, duration)
  );
  const atmosphere = sampleDirectorAtmosphere(director.atmosphereKeyframes, t);

  const sortedCuts = sortDirectorCuts(director.cuts);
  if (sortedCuts.length === 0) {
    const cam = getActiveDirectorCamera(director);
    const localT = cam
      ? (remappedTime / totalRemapped) * Math.max(0.1, cam.path.duration)
      : 0;
    return {
      activeClip: null,
      activeCamera: cam || null,
      primaryPose: cam ? sampleCameraPath(cam.path, localT) : null,
      outgoingPose: null,
      crossfadeAlpha: 1,
      fadeBlackAlpha: 0,
      atmosphere,
      remappedTime,
      currentSpeed,
    };
  }

  let clipIdx = sortedCuts.length - 1;
  for (let i = 0; i < sortedCuts.length; i++) {
    if (t >= sortedCuts[i].startTime && t <= sortedCuts[i].endTime) {
      clipIdx = i;
      break;
    }
    if (t < sortedCuts[i].startTime) {
      clipIdx = Math.max(0, i - 1);
      break;
    }
  }

  const activeClip = sortedCuts[clipIdx];
  const prevClip = clipIdx > 0 ? sortedCuts[clipIdx - 1] : null;
  const nextClip = clipIdx < sortedCuts.length - 1 ? sortedCuts[clipIdx + 1] : null;

  const sampleClipCamera = (clip: DirectorCutClip, evalMasterTime: number): SampledCameraPose | null => {
    const cam =
      director.cameras.find((c) => c.id === clip.cameraId) || director.cameras[0];
    if (!cam || cam.path.waypoints.length === 0) return null;
    const remappedStart = integrateRemappedTime(director.timeRemapKeyframes, clip.startTime);
    const remappedEnd = integrateRemappedTime(director.timeRemapKeyframes, clip.endTime);
    const remappedSpan = Math.max(0.05, remappedEnd - remappedStart);
    const remappedCur = integrateRemappedTime(director.timeRemapKeyframes, evalMasterTime);
    const frac = Math.max(0, Math.min(1, (remappedCur - remappedStart) / remappedSpan));
    const camDur = Math.max(0.1, cam.path.duration);
    return sampleCameraPath(cam.path, cam.path.waypoints.length === 1 ? 0 : frac * camDur);
  };

  const activeCamera =
    director.cameras.find((c) => c.id === activeClip.cameraId) || director.cameras[0] || null;
  const primaryPose = sampleClipCamera(activeClip, t);

  let outgoingPose: SampledCameraPose | null = null;
  let crossfadeAlpha = 1;
  let fadeBlackAlpha = 0;

  // Transition INTO activeClip at activeClip.startTime
  const transDur = Math.max(0, Math.min(2.0, activeClip.transitionDuration || 0));
  if (transDur > 0.01) {
    const elapsedInClip = t - activeClip.startTime;
    if (activeClip.transition === 'crossfade' && prevClip && elapsedInClip >= 0 && elapsedInClip < transDur) {
      outgoingPose = sampleClipCamera(prevClip, t);
      crossfadeAlpha = smoothstep01(elapsedInClip / transDur);
    } else if (activeClip.transition === 'fadeBlack') {
      const half = transDur * 0.5;
      if (clipIdx === 0) {
        // Fade in from black at movie start
        if (elapsedInClip >= 0 && elapsedInClip < transDur) {
          fadeBlackAlpha = 1 - smoothstep01(elapsedInClip / transDur);
        }
      } else if (elapsedInClip >= 0 && elapsedInClip < half) {
        // Second half of fade-through-black dip (emerging into new shot)
        fadeBlackAlpha = 1 - smoothstep01(elapsedInClip / half);
      }
    }
  }

  // First half of fade-through-black dip approaching the NEXT clip
  if (nextClip && nextClip.transition === 'fadeBlack') {
    const nextTrans = Math.max(0, Math.min(2.0, nextClip.transitionDuration || 0));
    const half = nextTrans * 0.5;
    const distToNext = nextClip.startTime - t;
    if (half > 0.01 && distToNext >= 0 && distToNext < half) {
      fadeBlackAlpha = Math.max(fadeBlackAlpha, 1 - smoothstep01(distToNext / half));
    }
  }

  return {
    activeClip,
    activeCamera,
    primaryPose,
    outgoingPose,
    crossfadeAlpha,
    fadeBlackAlpha,
    atmosphere,
    remappedTime,
    currentSpeed,
  };
}

/**
 * 1-Click Atmosphere Preset: Daylight -> Golden Sunset -> Night Streetlights!
 */
export function createDayToNightAtmospherePreset(duration: number): AtmosphereKeyframe[] {
  const dur = Math.max(2, duration);
  return [
    {
      id: makeDirectorId('atmo'),
      time: 0,
      label: 'Daylight',
      sunAzimuth: 38,
      sunElevation: 58,
      keyLightIntensity: 2.1,
      keyLightColor: '#fff9ed',
      ambientIntensity: 0.78,
      fogEnabled: false,
      fogDensity: 0.002,
      fogColor: '#8eb6d8',
      emissiveMultiplier: 0.25,
      backdropColor: '#25364a',
    },
    {
      id: makeDirectorId('atmo'),
      time: Math.round(dur * 0.5 * 100) / 100,
      label: 'Sunset',
      sunAzimuth: 118,
      sunElevation: 15,
      keyLightIntensity: 1.65,
      keyLightColor: '#ff8a47',
      ambientIntensity: 0.42,
      fogEnabled: true,
      fogDensity: 0.011,
      fogColor: '#3d2431',
      emissiveMultiplier: 1.35,
      backdropColor: '#241825',
    },
    {
      id: makeDirectorId('atmo'),
      time: dur,
      label: 'Night Lights',
      sunAzimuth: 205,
      sunElevation: 9,
      keyLightIntensity: 0.45,
      keyLightColor: '#6d92e8',
      ambientIntensity: 0.2,
      fogEnabled: true,
      fogDensity: 0.016,
      fogColor: '#0b0e18',
      emissiveMultiplier: 2.6,
      backdropColor: '#090c14',
    },
  ];
}

/**
 * 1-Click Time Remap Preset: Dramatic Slow-Mo dip in the middle of the shot.
 */
export function createSlowMoDipPreset(duration: number): TimeRemapKeyframe[] {
  const dur = Math.max(2, duration);
  return [
    { id: makeDirectorId('tr'), time: 0, speed: 1.0 },
    { id: makeDirectorId('tr'), time: Math.round(dur * 0.35 * 100) / 100, speed: 1.0 },
    { id: makeDirectorId('tr'), time: Math.round(dur * 0.52 * 100) / 100, speed: 0.3 },
    { id: makeDirectorId('tr'), time: Math.round(dur * 0.72 * 100) / 100, speed: 1.35 },
    { id: makeDirectorId('tr'), time: dur, speed: 1.0 },
  ];
}

/**
 * 1-Click Time Remap Preset: Sunrise-to-Night Timelapse (2.4x acceleration).
 */
export function createTimelapsePreset(duration: number): TimeRemapKeyframe[] {
  const dur = Math.max(2, duration);
  return [
    { id: makeDirectorId('tr'), time: 0, speed: 1.2 },
    { id: makeDirectorId('tr'), time: Math.round(dur * 0.5 * 100) / 100, speed: 2.8 },
    { id: makeDirectorId('tr'), time: dur, speed: 1.2 },
  ];
}

/**
 * Generates a ready-to-play 3-Camera Director Short Film around the current voxel scene
 * complete with Cut / Crossfade / Fade transitions and a Daylight -> Sunset -> Night mood arc!
 */
export function createAutoMultiCamSequence(
  center: [number, number, number],
  radius: number,
  duration = 12
): DirectorProject {
  const dur = Math.max(6, duration);
  const seg = Math.round((dur / 3) * 100) / 100;

  const cam1Path = createStarterCameraPath('orbit', center, radius);
  cam1Path.duration = seg;
  cam1Path.closed = false;

  const cam2Path = createStarterCameraPath('dolly', center, radius);
  cam2Path.duration = seg;

  const cam3Path = createStarterCameraPath('flyover', center, radius);
  cam3Path.duration = Math.max(1, dur - seg * 2);

  const cam1Id = 'cam-1';
  const cam2Id = makeDirectorId('cam');
  const cam3Id = makeDirectorId('cam');

  return {
    enabled: true,
    duration: dur,
    cameras: [
      { id: cam1Id, name: 'Cam 1 · Orbit', color: DIRECTOR_CAMERA_COLORS[0], path: cam1Path },
      { id: cam2Id, name: 'Cam 2 · Dolly', color: DIRECTOR_CAMERA_COLORS[1], path: cam2Path },
      { id: cam3Id, name: 'Cam 3 · Flyover', color: DIRECTOR_CAMERA_COLORS[2], path: cam3Path },
    ],
    activeCameraId: cam1Id,
    cuts: [
      {
        id: makeDirectorId('cut'),
        cameraId: cam1Id,
        startTime: 0,
        endTime: seg,
        transition: 'fadeBlack',
        transitionDuration: 0.6,
      },
      {
        id: makeDirectorId('cut'),
        cameraId: cam2Id,
        startTime: seg,
        endTime: Math.round(seg * 2 * 100) / 100,
        transition: 'crossfade',
        transitionDuration: 0.7,
      },
      {
        id: makeDirectorId('cut'),
        cameraId: cam3Id,
        startTime: Math.round(seg * 2 * 100) / 100,
        endTime: dur,
        transition: 'cut',
        transitionDuration: 0.3,
      },
    ],
    atmosphereKeyframes: createDayToNightAtmospherePreset(dur),
    timeRemapKeyframes: [],
  };
}
