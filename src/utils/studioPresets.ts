/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  CameraBookmark,
  RenderSettings,
  StudioHdriPreset,
  StudioPedestalStyle,
} from '../types/voxel';

export interface StudioLightingPreset {
  id: string;
  name: string;
  subtitle: string;
  swatch: [string, string];
  hdri: StudioHdriPreset;
  patch: Partial<RenderSettings>;
}

/**
 * 1-Click Studio Lighting & HDRI Rigs for Render Studio & Lighttracer-Style Showcase.
 * Every rig configures sun angle, key/fill/rim colors, HDRI dome, backdrop, floor, and bloom.
 */
export const STUDIO_LIGHTING_PRESETS: StudioLightingPreset[] = [
  {
    id: 'softbox-studio',
    name: 'Softbox Studio',
    subtitle: 'Clean overhead softboxes',
    swatch: ['#2d3544', '#f2f6ff'],
    hdri: 'softbox',
    patch: {
      studioHdriPreset: 'softbox',
      sunAzimuth: 38,
      sunElevation: 56,
      keyLightIntensity: 1.95,
      keyLightColor: '#fffcf5',
      fillLightIntensity: 0.95,
      fillLightColor: '#c9dcff',
      rimLightIntensity: 1.05,
      rimLightColor: '#e4f0ff',
      ambientIntensity: 0.78,
      envIntensity: 0.72,
      ptSunSoftness: 9.0,
      ptExposure: 1.08,
      backdropMode: 'gradient',
      backdropGradientStyle: 'radial',
      backdropColor: '#12151c',
      backdropColor2: '#29303f',
      studioFloorMode: 'reflective',
      studioFloorColor: '#1c202a',
      studioFloorRoughness: 0.22,
      fogEnabled: false,
      bloomGlow: true,
      bloomIntensity: 0.28,
    },
  },
  {
    id: 'rim-drama',
    name: 'Rim Light Drama',
    subtitle: 'High-contrast silhouette',
    swatch: ['#0c0f15', '#5aa7ff'],
    hdri: 'rim',
    patch: {
      studioHdriPreset: 'rim',
      sunAzimuth: 148,
      sunElevation: 32,
      keyLightIntensity: 2.35,
      keyLightColor: '#eef5ff',
      fillLightIntensity: 0.24,
      fillLightColor: '#4c6fa8',
      rimLightIntensity: 2.1,
      rimLightColor: '#76c1ff',
      ambientIntensity: 0.34,
      envIntensity: 0.38,
      ptSunSoftness: 3.5,
      ptExposure: 1.12,
      backdropMode: 'gradient',
      backdropGradientStyle: 'radial',
      backdropColor: '#090b10',
      backdropColor2: '#1b2333',
      studioFloorMode: 'reflective',
      studioFloorColor: '#11141c',
      studioFloorRoughness: 0.14,
      fogEnabled: false,
      bloomGlow: true,
      bloomIntensity: 0.45,
    },
  },
  {
    id: 'golden-hour',
    name: 'Golden Hour',
    subtitle: 'Low amber sunset key',
    swatch: ['#2d1b18', '#ffb364'],
    hdri: 'golden',
    patch: {
      studioHdriPreset: 'golden',
      sunAzimuth: 64,
      sunElevation: 19,
      keyLightIntensity: 2.5,
      keyLightColor: '#ffba73',
      fillLightIntensity: 0.62,
      fillLightColor: '#7c9ed4',
      rimLightIntensity: 1.35,
      rimLightColor: '#ffd499',
      ambientIntensity: 0.54,
      envIntensity: 0.65,
      ptSunSoftness: 7.5,
      ptExposure: 1.12,
      backdropMode: 'gradient',
      backdropGradientStyle: 'vertical',
      backdropColor: '#19141d',
      backdropColor2: '#4b2d26',
      studioFloorMode: 'matte',
      studioFloorColor: '#221b1d',
      studioFloorRoughness: 0.36,
      fogEnabled: true,
      fogDensity: 0.0035,
      bloomGlow: true,
      bloomIntensity: 0.48,
    },
  },
  {
    id: 'cyberpunk-neon',
    name: 'Cyberpunk Neon',
    subtitle: 'Magenta & cyan rim rig',
    swatch: ['#ff3b9a', '#2de2e6'],
    hdri: 'cyberpunk',
    patch: {
      studioHdriPreset: 'cyberpunk',
      sunAzimuth: 225,
      sunElevation: 28,
      keyLightIntensity: 1.75,
      keyLightColor: '#ff66b8',
      fillLightIntensity: 1.15,
      fillLightColor: '#2de2e6',
      rimLightIntensity: 2.0,
      rimLightColor: '#3ef4ff',
      ambientIntensity: 0.36,
      envIntensity: 0.62,
      ptSunSoftness: 6.0,
      ptExposure: 1.16,
      backdropMode: 'gradient',
      backdropGradientStyle: 'radial',
      backdropColor: '#090714',
      backdropColor2: '#231338',
      studioFloorMode: 'reflective',
      studioFloorColor: '#100d1d',
      studioFloorRoughness: 0.12,
      fogEnabled: true,
      fogDensity: 0.004,
      bloomGlow: true,
      bloomIntensity: 0.65,
    },
  },
  {
    id: 'arctic-hdri',
    name: 'Arctic HDRI',
    subtitle: 'Crisp glacier daylight',
    swatch: ['#9ec8e8', '#f5f9ff'],
    hdri: 'arctic',
    patch: {
      studioHdriPreset: 'arctic',
      sunAzimuth: 28,
      sunElevation: 48,
      keyLightIntensity: 2.05,
      keyLightColor: '#f5faff',
      fillLightIntensity: 1.05,
      fillLightColor: '#a6d2ff',
      rimLightIntensity: 0.95,
      rimLightColor: '#e2f4ff',
      ambientIntensity: 0.86,
      envIntensity: 0.88,
      ptSunSoftness: 11.0,
      ptExposure: 1.04,
      backdropMode: 'gradient',
      backdropGradientStyle: 'vertical',
      backdropColor: '#2c3d52',
      backdropColor2: '#b8d1e8',
      studioFloorMode: 'matte',
      studioFloorColor: '#cbd8e6',
      studioFloorRoughness: 0.32,
      fogEnabled: false,
      bloomGlow: false,
      bloomIntensity: 0.22,
    },
  },
  {
    id: 'shadow-cyclorama',
    name: 'Shadow Cyclorama',
    subtitle: 'Invisible shadow-catcher',
    swatch: ['#dce2ec', '#eef2f8'],
    hdri: 'softbox',
    patch: {
      studioHdriPreset: 'softbox',
      sunAzimuth: 44,
      sunElevation: 58,
      keyLightIntensity: 2.1,
      keyLightColor: '#ffffff',
      fillLightIntensity: 0.92,
      fillLightColor: '#d9e7ff',
      rimLightIntensity: 0.85,
      rimLightColor: '#ffffff',
      ambientIntensity: 0.88,
      envIntensity: 0.78,
      ptSunSoftness: 10.5,
      ptExposure: 1.06,
      backdropMode: 'gradient',
      backdropGradientStyle: 'radial',
      backdropColor: '#cfd7e3',
      backdropColor2: '#eef2f8',
      studioFloorMode: 'shadow',
      studioFloorColor: '#e2e7f0',
      studioFloorRoughness: 0.45,
      fogEnabled: false,
      bloomGlow: false,
      bloomIntensity: 0.18,
    },
  },
];

export const STUDIO_PEDESTAL_OPTIONS: {
  id: StudioPedestalStyle;
  label: string;
  desc: string;
}[] = [
  { id: 'none', label: 'None', desc: 'Floor only' },
  { id: 'cylinder', label: 'Turntable', desc: 'Circular studio disc' },
  { id: 'bevel', label: 'Beveled Slab', desc: 'Stepped showcase plinth' },
  { id: 'museum', label: 'Museum Column', desc: 'Tall gallery pedestal' },
  { id: 'ring', label: 'Halo Ring', desc: 'Lit studio turntable' },
];

export const STUDIO_PEDESTAL_SWATCHES: { hex: string; label: string }[] = [
  { hex: '#1e222b', label: 'Obsidian' },
  { hex: '#313744', label: 'Graphite' },
  { hex: '#d9dde4', label: 'Gallery White' },
  { hex: '#c8b598', label: 'Travertine' },
  { hex: '#4a3525', label: 'Walnut' },
  { hex: '#1d3247', label: 'Slate Blue' },
];

export function hdriPresetToIndex(preset?: StudioHdriPreset): number {
  switch (preset) {
    case 'softbox':
      return 1;
    case 'rim':
      return 2;
    case 'golden':
      return 3;
    case 'cyberpunk':
      return 4;
    case 'arctic':
      return 5;
    case 'studio':
    default:
      return 0;
  }
}

export function pedestalStyleToIndex(style?: StudioPedestalStyle): number {
  switch (style) {
    case 'cylinder':
      return 1;
    case 'bevel':
      return 2;
    case 'museum':
      return 3;
    case 'ring':
      return 4;
    case 'none':
    default:
      return 0;
  }
}

export interface PedestalDimensions {
  radius: number;
  height: number;
  topY: number;
  bottomY: number;
}

/**
 * Computes consistent 3D pedestal geometry shared identically between the
 * Realtime PBR Three.js mesh and the GPU Path Tracer analytic ray intersection.
 */
export function computePedestalDimensions(
  style: StudioPedestalStyle,
  sceneRadius: number
): PedestalDimensions {
  const safeR = Math.max(10, Math.min(240, Number.isFinite(sceneRadius) ? sceneRadius : 24));
  if (style === 'none') {
    return { radius: safeR, height: 0, topY: 0, bottomY: 0 };
  }
  const radius = Math.max(14, safeR * 1.18 + 3);
  const height =
    style === 'museum'
      ? Math.max(12, Math.min(44, safeR * 0.42))
      : style === 'bevel'
        ? Math.max(4.0, Math.min(14, safeR * 0.14))
        : Math.max(3.2, Math.min(11, safeR * 0.11));
  return {
    radius,
    height,
    topY: 0,
    bottomY: -height,
  };
}

/**
 * Builds starter Showcase Camera Bookmarks framed automatically around the active scene bounds.
 */
export function createDefaultCameraBookmarks(
  center: [number, number, number],
  radius: number
): CameraBookmark[] {
  const [cx, cy, cz] = center;
  const dist = Math.max(26, radius * 2.35);
  return [
    {
      id: 'bm-hero',
      name: 'Hero 3/4',
      position: [
        +(cx + dist * 0.72).toFixed(2),
        +(cy + dist * 0.48).toFixed(2),
        +(cz + dist * 0.74).toFixed(2),
      ],
      target: [cx, cy, cz],
      fov: 40,
    },
    {
      id: 'bm-front',
      name: 'Front',
      position: [cx, +(cy + dist * 0.16).toFixed(2), +(cz + dist * 1.05).toFixed(2)],
      target: [cx, cy, cz],
      fov: 38,
    },
    {
      id: 'bm-side',
      name: 'Profile',
      position: [+(cx + dist * 1.05).toFixed(2), +(cy + dist * 0.22).toFixed(2), cz],
      target: [cx, cy, cz],
      fov: 38,
    },
    {
      id: 'bm-low',
      name: 'Low Drama',
      position: [
        +(cx - dist * 0.62).toFixed(2),
        +(Math.max(4, cy - radius * 0.12)).toFixed(2),
        +(cz + dist * 0.78).toFixed(2),
      ],
      target: [cx, +(cy + radius * 0.16).toFixed(2), cz],
      fov: 45,
    },
    {
      id: 'bm-top',
      name: 'Aerial',
      position: [
        +(cx + dist * 0.34).toFixed(2),
        +(cy + dist * 1.08).toFixed(2),
        +(cz + dist * 0.46).toFixed(2),
      ],
      target: [cx, cy, cz],
      fov: 40,
    },
  ];
}

/**
 * Synthesizes a procedural equirectangular Studio HDRI Environment Map via Three.js PMREMGenerator.
 * Zero external network calls; gives realistic metallic/glass studio softbox reflections in Realtime PBR.
 */
export function createProceduralStudioEnvMap(
  renderer: THREE.WebGLRenderer,
  preset: StudioHdriPreset
): THREE.Texture {
  const width = 256;
  const height = 128;
  const data = new Uint8Array(width * height * 4);

  // Palette per studio dome
  let zenith: [number, number, number] = [0.22, 0.27, 0.36];
  let horizon: [number, number, number] = [0.46, 0.50, 0.58];
  let ground: [number, number, number] = [0.09, 0.10, 0.13];
  let box1Dir: [number, number, number] = [0.55, 0.72, 0.42];
  let box1Col: [number, number, number] = [1.0, 0.98, 0.94];
  let box2Dir: [number, number, number] = [-0.68, 0.46, -0.56];
  let box2Col: [number, number, number] = [0.68, 0.84, 1.0];

  if (preset === 'softbox') {
    zenith = [0.55, 0.60, 0.68];
    horizon = [0.76, 0.79, 0.84];
    ground = [0.16, 0.18, 0.22];
    box1Dir = [0.22, 0.94, 0.25];
    box1Col = [1.0, 1.0, 0.98];
    box2Dir = [-0.72, 0.52, 0.45];
    box2Col = [0.92, 0.96, 1.0];
  } else if (preset === 'rim') {
    zenith = [0.06, 0.08, 0.14];
    horizon = [0.12, 0.16, 0.24];
    ground = [0.03, 0.04, 0.06];
    box1Dir = [-0.45, 0.52, -0.72];
    box1Col = [0.88, 0.95, 1.0];
    box2Dir = [0.80, 0.36, -0.45];
    box2Col = [0.45, 0.76, 1.0];
  } else if (preset === 'golden') {
    zenith = [0.18, 0.24, 0.42];
    horizon = [0.85, 0.48, 0.26];
    ground = [0.14, 0.09, 0.08];
    box1Dir = [0.78, 0.28, 0.55];
    box1Col = [1.0, 0.78, 0.44];
    box2Dir = [-0.62, 0.58, -0.52];
    box2Col = [0.55, 0.72, 0.98];
  } else if (preset === 'cyberpunk') {
    zenith = [0.09, 0.05, 0.19];
    horizon = [0.24, 0.10, 0.34];
    ground = [0.05, 0.04, 0.10];
    box1Dir = [-0.72, 0.42, 0.55];
    box1Col = [1.0, 0.25, 0.68];
    box2Dir = [0.74, 0.46, -0.48];
    box2Col = [0.18, 0.94, 1.0];
  } else if (preset === 'arctic') {
    zenith = [0.46, 0.68, 0.94];
    horizon = [0.82, 0.90, 0.98];
    ground = [0.58, 0.66, 0.75];
    box1Dir = [0.42, 0.76, 0.48];
    box1Col = [0.98, 1.0, 1.0];
    box2Dir = [-0.65, 0.45, -0.60];
    box2Col = [0.75, 0.92, 1.0];
  }

  const normalize3 = (v: [number, number, number]): [number, number, number] => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  box1Dir = normalize3(box1Dir);
  box2Dir = normalize3(box2Dir);

  for (let y = 0; y < height; y++) {
    const v = 1.0 - (y + 0.5) / height; // 1 = zenith, 0 = nadir
    const theta = (1.0 - v) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const phi = u * Math.PI * 2;
      const dx = sinT * Math.cos(phi);
      const dy = cosT;
      const dz = sinT * Math.sin(phi);

      let r: number;
      let g: number;
      let b: number;
      if (dy >= 0) {
        const t = Math.pow(dy, 0.65);
        r = horizon[0] + (zenith[0] - horizon[0]) * t;
        g = horizon[1] + (zenith[1] - horizon[1]) * t;
        b = horizon[2] + (zenith[2] - horizon[2]) * t;
      } else {
        const t = Math.pow(-dy, 0.55);
        r = horizon[0] * 0.55 + (ground[0] - horizon[0] * 0.55) * t;
        g = horizon[1] * 0.55 + (ground[1] - horizon[1] * 0.55) * t;
        b = horizon[2] * 0.55 + (ground[2] - horizon[2] * 0.55) * t;
      }

      // Softbox specular highlights
      const d1 = Math.max(0, dx * box1Dir[0] + dy * box1Dir[1] + dz * box1Dir[2]);
      const d2 = Math.max(0, dx * box2Dir[0] + dy * box2Dir[1] + dz * box2Dir[2]);
      const p1 = Math.pow(d1, preset === 'softbox' ? 7 : 14) * 1.15;
      const p2 = Math.pow(d2, preset === 'cyberpunk' ? 9 : 14) * 0.95;

      r = Math.min(1, r + box1Col[0] * p1 + box2Col[0] * p2);
      g = Math.min(1, g + box1Col[1] * p1 + box2Col[1] * p2);
      b = Math.min(1, b + box1Col[2] * p1 + box2Col[2] * p2);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round(Math.pow(r, 1 / 2.2) * 255);
      data[idx + 1] = Math.round(Math.pow(g, 1 / 2.2) * 255);
      data[idx + 2] = Math.round(Math.pow(b, 1 / 2.2) * 255);
      data[idx + 3] = 255;
    }
  }

  const equirectTex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  equirectTex.mapping = THREE.EquirectangularReflectionMapping;
  equirectTex.colorSpace = THREE.SRGBColorSpace;
  equirectTex.magFilter = THREE.LinearFilter;
  equirectTex.minFilter = THREE.LinearFilter;
  equirectTex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirectTex);
  equirectTex.dispose();
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Cleanly disposes all geometries & materials inside a Three.js Group.
 */
export function disposeGroupChildren(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  }
}

/**
 * Builds procedural Three.js Studio Pedestal meshes matching the Path Tracer's
 * analytic pedestal intersection 1:1 (top sits flush at Y = 0, bottom at Y = -height).
 */
export function populateStudioPedestalGroup(
  group: THREE.Group,
  style: StudioPedestalStyle,
  colorHex: string,
  sceneRadius: number,
  roughness: number
): PedestalDimensions {
  disposeGroupChildren(group);
  const dims = computePedestalDimensions(style, sceneRadius);
  if (style === 'none') {
    group.visible = false;
    return dims;
  }

  group.visible = true;
  const baseColor = new THREE.Color(colorHex || '#1e222b');
  const trimColor = baseColor.clone().offsetHSL(0, 0, baseColor.getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 ? -0.1 : 0.1);
  const clampedRough = Math.max(0.08, Math.min(0.95, roughness ?? 0.28));

  const mainMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: clampedRough,
    metalness: 0.14,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: Math.max(0.06, clampedRough * 0.72),
    metalness: 0.32,
  });

  if (style === 'cylinder') {
    const h = dims.height;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(dims.radius, dims.radius * 1.03, h, 72), mainMat);
    disc.position.y = -h * 0.5;
    disc.receiveShadow = true;
    disc.castShadow = true;
    group.add(disc);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(dims.radius * 1.01, dims.radius * 1.01, h * 0.16, 72),
      trimMat
    );
    rim.position.y = -h * 0.14;
    rim.receiveShadow = true;
    group.add(rim);
  } else if (style === 'bevel') {
    const h = dims.height;
    const upperH = h * 0.58;
    const lowerH = h * 0.42;
    const size = dims.radius * 1.72;
    const topSlab = new THREE.Mesh(new THREE.BoxGeometry(size, upperH, size), mainMat);
    topSlab.position.y = -upperH * 0.5;
    topSlab.receiveShadow = true;
    topSlab.castShadow = true;
    group.add(topSlab);

    const footSlab = new THREE.Mesh(
      new THREE.BoxGeometry(size * 1.08, lowerH, size * 1.08),
      trimMat
    );
    footSlab.position.y = -upperH - lowerH * 0.5;
    footSlab.receiveShadow = true;
    footSlab.castShadow = true;
    group.add(footSlab);
  } else if (style === 'museum') {
    const h = dims.height;
    const capH = Math.max(1.2, h * 0.12);
    const footH = Math.max(1.4, h * 0.14);
    const shaftH = Math.max(2.0, h - capH - footH);
    const w = dims.radius * 1.62;

    const cap = new THREE.Mesh(new THREE.BoxGeometry(w, capH, w), trimMat);
    cap.position.y = -capH * 0.5;
    cap.receiveShadow = true;
    cap.castShadow = true;
    group.add(cap);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, shaftH, w * 0.86), mainMat);
    shaft.position.y = -capH - shaftH * 0.5;
    shaft.receiveShadow = true;
    shaft.castShadow = true;
    group.add(shaft);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(w * 1.08, footH, w * 1.08), trimMat);
    foot.position.y = -capH - shaftH - footH * 0.5;
    foot.receiveShadow = true;
    foot.castShadow = true;
    group.add(foot);
  } else if (style === 'ring') {
    const h = dims.height;
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(dims.radius * 0.96, dims.radius, h, 72), mainMat);
    inner.position.y = -h * 0.5;
    inner.receiveShadow = true;
    inner.castShadow = true;
    group.add(inner);

    const glowMat = new THREE.MeshStandardMaterial({
      color: '#7cd0ff',
      emissive: new THREE.Color('#4da3ff'),
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.1,
    });
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(dims.radius * 0.985, Math.max(0.24, h * 0.085), 16, 72),
      glowMat
    );
    halo.rotation.x = Math.PI * 0.5;
    halo.position.y = -h * 0.12;
    group.add(halo);
  }

  return dims;
}
