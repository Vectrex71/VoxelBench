import * as THREE from 'three';
import { RenderSettings } from '../types/voxel';

export interface AtmosphereSunMoonState {
  /** Physical sun direction (can be below horizon at night) */
  trueSunDir: THREE.Vector3;
  /** Physical moon direction (opposite arc, above horizon at night) */
  moonDir: THREE.Vector3;
  /** Active shadow-casting directional light direction (sun by day, moon by night) */
  activeLightDir: THREE.Vector3;
  /** Active directional light color hex */
  activeLightColorHex: string;
  /** Active directional light intensity multiplier (relative to user keyLightIntensity) */
  activeLightIntensityScale: number;
  /** True sun elevation in degrees (-45..78) */
  sunElevationDeg: number;
  /** 0 = day, 1 = night */
  nightFactor: number;
  /** 0..1 golden hour / sunset intensity */
  sunsetFactor: number;
  /** 0..1 moon visibility & intensity */
  moonIntensity: number;
  /** Sky gradient colors (sRGB hex) for Realtime PBR backdrop & PBR fog sync */
  zenithHex: string;
  horizonHex: string;
  groundHex: string;
  /** Human-readable time label e.g. "17:30 · Golden Hour" */
  phaseLabel: string;
}

export interface TimeOfDayPreset {
  id: string;
  label: string;
  hours: number;
  cloudCoverage: number;
  cloudDensity: number;
  swatch: string;
}

export const TIME_OF_DAY_PRESETS: TimeOfDayPreset[] = [
  {
    id: 'dawn',
    label: 'Dawn',
    hours: 6.2,
    cloudCoverage: 0.44,
    cloudDensity: 0.62,
    swatch: 'linear-gradient(to bottom, #243b6b, #e88c67)',
  },
  {
    id: 'noon',
    label: 'Day',
    hours: 13.0,
    cloudCoverage: 0.42,
    cloudDensity: 0.65,
    swatch: 'linear-gradient(to bottom, #1e5ec7, #95c5f5)',
  },
  {
    id: 'golden',
    label: 'Golden',
    hours: 17.65,
    cloudCoverage: 0.52,
    cloudDensity: 0.72,
    swatch: 'linear-gradient(to bottom, #26366e, #f58a3d)',
  },
  {
    id: 'dusk',
    label: 'Dusk',
    hours: 18.75,
    cloudCoverage: 0.38,
    cloudDensity: 0.58,
    swatch: 'linear-gradient(to bottom, #141938, #9c4a6b)',
  },
  {
    id: 'night',
    label: 'Night',
    hours: 23.0,
    cloudCoverage: 0.28,
    cloudDensity: 0.50,
    swatch: 'linear-gradient(to bottom, #070b1a, #19294d)',
  },
];

export interface VolumetricFogPreset {
  id: string;
  label: string;
  volFogDensity: number;
  volFogAnisotropy: number;
  volFogHeight: number;
  volFogGodRays: number;
  volFogColor: string;
}

export const VOLUMETRIC_FOG_PRESETS: VolumetricFogPreset[] = [
  {
    id: 'morning-mist',
    label: 'Morning Mist',
    volFogDensity: 0.012,
    volFogAnisotropy: 0.68,
    volFogHeight: 18,
    volFogGodRays: 1.35,
    volFogColor: '#c8def6',
  },
  {
    id: 'cathedral-rays',
    label: 'God-Rays',
    volFogDensity: 0.017,
    volFogAnisotropy: 0.82,
    volFogHeight: 36,
    volFogGodRays: 2.15,
    volFogColor: '#ffe0b2',
  },
  {
    id: 'mystic-valley',
    label: 'Valley Fog',
    volFogDensity: 0.026,
    volFogAnisotropy: 0.58,
    volFogHeight: 14,
    volFogGodRays: 1.15,
    volFogColor: '#8eb2d9',
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function formatTimeOfDay(hoursRaw: number): string {
  const hNorm = ((hoursRaw % 24) + 24) % 24;
  const hh = Math.floor(hNorm);
  const mm = Math.floor((hNorm - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getTimeOfDayPhaseLabel(hoursRaw: number): string {
  const h = ((hoursRaw % 24) + 24) % 24;
  if (h >= 5.2 && h < 7.5) return 'Dawn';
  if (h >= 7.5 && h < 16.4) return 'Day';
  if (h >= 16.4 && h < 18.2) return 'Golden Hour';
  if (h >= 18.2 && h < 20.4) return 'Dusk';
  return 'Night';
}

/**
 * Evaluates physically coherent Sun, Moon, Sky Gradient, and Active Key Light state
 * from RenderSettings (shared 1:1 between GPU Path Tracer and Realtime PBR viewport).
 */
export function evaluateAtmosphereState(rs: RenderSettings): AtmosphereSunMoonState {
  const isSkyMode = rs.backdropMode === 'sky';
  const syncSun = isSkyMode && rs.skySyncSun !== false;
  const hours = ((rs.skyTimeOfDay ?? 15.5) % 24 + 24) % 24;

  // Base user azimuth lets user rotate the entire sun/moon arc around their scene!
  const userAzDeg = rs.sunAzimuth ?? 42;

  let sunElDeg: number;
  let sunAzDeg: number;

  if (syncSun) {
    // Solar arc: 6:00 sunrise (~3°), 12:30 zenith (~68°), 18:30 sunset (~2°), 0:30 nadir (-42°)
    const solarAngle = ((hours - 6.0) / 24.0) * Math.PI * 2.0;
    const sinEl = Math.sin(solarAngle);
    sunElDeg = sinEl >= 0 ? sinEl * 68.0 : sinEl * 44.0;
    // Sweep azimuth gently from east to west around the user's preferred azimuth offset
    sunAzDeg = userAzDeg + Math.cos(solarAngle) * -58.0;
  } else {
    sunElDeg = rs.sunElevation ?? 54;
    sunAzDeg = userAzDeg;
  }

  const azRad = THREE.MathUtils.degToRad(sunAzDeg);
  const elRad = THREE.MathUtils.degToRad(sunElDeg);
  const trueSunDir = new THREE.Vector3(
    Math.cos(elRad) * Math.sin(azRad),
    Math.sin(elRad),
    Math.cos(elRad) * Math.cos(azRad)
  ).normalize();

  // Moon sits high on the opposite hemisphere at night
  const moonAzRad = azRad + Math.PI * 0.88;
  const moonElDeg = Math.max(18, Math.min(62, -sunElDeg * 0.95 + 24));
  const moonElRad = THREE.MathUtils.degToRad(moonElDeg);
  const moonDir = new THREE.Vector3(
    Math.cos(moonElRad) * Math.sin(moonAzRad),
    Math.sin(moonElRad),
    Math.cos(moonElRad) * Math.cos(moonAzRad)
  ).normalize();

  const sunY = trueSunDir.y;
  const nightFactor = 1.0 - smoothstep(-0.30, -0.04, sunY);
  const sunsetFactor = smoothstep(-0.08, 0.04, sunY) * (1.0 - smoothstep(0.09, 0.36, sunY));
  const duskFactor = smoothstep(-0.32, -0.13, sunY) * (1.0 - smoothstep(-0.09, 0.04, sunY));
  const moonIntensity = smoothstep(-0.10, -0.34, sunY) * 0.85 + nightFactor * 0.15;

  // Color ramp for PBR sky dome & fog synchronization (distinct Dawn / Day / Golden / Dusk / Night)
  const dayZenith = new THREE.Color('#1d4ed8');
  const dayHorizon = new THREE.Color('#9bc7f5');
  const dayGround = new THREE.Color('#3b4a5e');

  const sunsetZenith = new THREE.Color('#1e2859');
  const sunsetHorizon = new THREE.Color('#f07d42');
  const sunsetGround = new THREE.Color('#2b2024');

  const duskZenith = new THREE.Color('#161b40');
  const duskHorizon = new THREE.Color('#a44b72');
  const duskGround = new THREE.Color('#1e1528');

  const nightZenith = new THREE.Color('#050916');
  const nightHorizon = new THREE.Color('#12203d');
  const nightGround = new THREE.Color('#070a12');

  const zenith = dayZenith
    .clone()
    .lerp(sunsetZenith, sunsetFactor)
    .lerp(nightZenith, nightFactor)
    .lerp(duskZenith, duskFactor);
  const horizon = dayHorizon
    .clone()
    .lerp(sunsetHorizon, sunsetFactor)
    .lerp(nightHorizon, nightFactor)
    .lerp(duskHorizon, duskFactor);
  const ground = dayGround
    .clone()
    .lerp(sunsetGround, sunsetFactor)
    .lerp(nightGround, nightFactor)
    .lerp(duskGround, duskFactor);

  // Active key light: smooth physical sun color by day/sunset, rose-violet twilight at dusk, silver-blue moon at night
  const activeLightDir = trueSunDir.clone();
  let activeLightColor = new THREE.Color(rs.keyLightColor || '#ffffff');
  let activeLightIntensityScale = 1.0;

  if (syncSun) {
    const noonSunCol = new THREE.Color('#fff9f0');
    const goldenSunCol = new THREE.Color('#ff9d52');
    const duskCol = new THREE.Color('#cf84b0');
    const moonCol = new THREE.Color('#8fbaff');

    if (sunY < -0.02) {
      // Blend from rose-lavender twilight rim light at Dusk into crisp silver-blue moonlight at Night
      activeLightDir.copy(moonDir);
      activeLightColor = moonCol.clone().lerp(duskCol, duskFactor);
      activeLightIntensityScale = 0.38 + duskFactor * 0.22;
    } else {
      activeLightColor = noonSunCol
        .clone()
        .lerp(goldenSunCol, Math.min(1, sunsetFactor * 1.15))
        .lerp(duskCol, duskFactor * 0.6);
      // Blend toward warm low-sun dip near horizon
      const horizonDim = smoothstep(-0.02, 0.16, sunY);
      activeLightIntensityScale = 0.48 + horizonDim * 0.62;
    }
  }

  return {
    trueSunDir,
    moonDir,
    activeLightDir,
    activeLightColorHex: `#${activeLightColor.getHexString()}`,
    activeLightIntensityScale,
    sunElevationDeg: sunElDeg,
    nightFactor,
    sunsetFactor,
    moonIntensity: Math.min(1, moonIntensity),
    zenithHex: `#${zenith.getHexString()}`,
    horizonHex: `#${horizon.getHexString()}`,
    groundHex: `#${ground.getHexString()}`,
    phaseLabel: getTimeOfDayPhaseLabel(hours),
  };
}
