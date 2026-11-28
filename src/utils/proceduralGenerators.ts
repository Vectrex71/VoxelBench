/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  PaletteColor,
  ProceduralGeneratorKind,
  ProceduralGeneratorParams,
  SceneNode,
  VoxelMaterialType,
} from '../types/voxel';
import { generateDefaultPalette, hexToRgb } from './palette';

export interface ProceduralGeneratorMeta {
  kind: ProceduralGeneratorKind;
  label: string;
  scaleLabel: string;
  minScale: number;
  maxScale: number;
  styles: { id: string; label: string; accentHex: string }[];
}

export const PROCEDURAL_GENERATORS: ProceduralGeneratorMeta[] = [
  {
    kind: 'tree',
    label: 'Tree',
    scaleLabel: 'Height',
    minScale: 1,
    maxScale: 3,
    styles: [
      { id: 'oak', label: 'Oak', accentHex: '#3f8f45' },
      { id: 'pine', label: 'Pine', accentHex: '#256144' },
      { id: 'blossom', label: 'Blossom', accentHex: '#f29bc0' },
      { id: 'autumn', label: 'Autumn', accentHex: '#de6b2c' },
    ],
  },
  {
    kind: 'rock',
    label: 'Rock',
    scaleLabel: 'Mass',
    minScale: 1,
    maxScale: 3,
    styles: [
      { id: 'granite', label: 'Granite', accentHex: '#7d8690' },
      { id: 'mossy', label: 'Mossy', accentHex: '#5a8f49' },
      { id: 'sandstone', label: 'Desert', accentHex: '#c9945d' },
      { id: 'crystal', label: 'Geode', accentHex: '#55d8ff' },
    ],
  },
  {
    kind: 'cloud',
    label: 'Cloud',
    scaleLabel: 'Span',
    minScale: 1,
    maxScale: 3,
    styles: [
      { id: 'fluffy', label: 'Day', accentHex: '#eef4ff' },
      { id: 'sunset', label: 'Sunset', accentHex: '#ffad78' },
      { id: 'storm', label: 'Storm', accentHex: '#5f6c82' },
    ],
  },
  {
    kind: 'road',
    label: 'Road',
    scaleLabel: 'Length',
    minScale: 1,
    maxScale: 3,
    styles: [
      { id: 'asphalt', label: 'City', accentHex: '#4b5260' },
      { id: 'cobble', label: 'Cobble', accentHex: '#938b7d' },
      { id: 'cyber', label: 'Cyber', accentHex: '#38c8ff' },
    ],
  },
  {
    kind: 'facade',
    label: 'Facade',
    scaleLabel: 'Floors',
    minScale: 2,
    maxScale: 5,
    styles: [
      { id: 'timber', label: 'Timber', accentHex: '#b77f52' },
      { id: 'modern', label: 'Modern', accentHex: '#7fb5d8' },
      { id: 'cyber', label: 'Neon', accentHex: '#ff49a8' },
    ],
  },
];

// Deterministic seeded PRNG (Mulberry32)
function mulberry32(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x: number, y: number, z: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1597334677) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface ProcBuilder {
  size: [number, number, number];
  voxels: Uint8Array;
  palette: PaletteColor[];
  addColor: (
    hex: string,
    opts?: {
      materialType?: VoxelMaterialType;
      roughness?: number;
      metalness?: number;
      emissive?: number;
      opacity?: number;
      ior?: number;
    }
  ) => number;
  set: (x: number, y: number, z: number, c: number) => void;
  get: (x: number, y: number, z: number) => number;
  fillBox: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number) => void;
  fillBlob: (
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    colorFn: (x: number, y: number, z: number, distSq: number) => number
  ) => void;
}

function createProcBuilder(sx: number, sy: number, sz: number): ProcBuilder {
  const palette = generateDefaultPalette();
  const voxels = new Uint8Array(sx * sy * sz);
  let nextSlot = 200;

  return {
    size: [sx, sy, sz],
    voxels,
    palette,
    addColor(hex, opts = {}) {
      const idx = Math.min(254, nextSlot++);
      const mat: VoxelMaterialType = opts.materialType || 'diffuse';
      const rgb = hexToRgb(hex);
      palette[idx] = {
        r: rgb.r,
        g: rgb.g,
        b: rgb.b,
        a: 255,
        hex,
        materialType: mat,
        roughness:
          opts.roughness ??
          (mat === 'metal' ? 0.28 : mat === 'glass' ? 0.08 : mat === 'water' ? 0.06 : mat === 'emissive' ? 0.15 : 0.78),
        metalness: opts.metalness ?? (mat === 'metal' ? 0.85 : 0),
        emissive: opts.emissive ?? (mat === 'emissive' ? 2.0 : 0),
        opacity: opts.opacity ?? (mat === 'glass' ? 0.34 : mat === 'water' ? 0.42 : 1),
        ior: opts.ior ?? (mat === 'glass' ? 1.5 : mat === 'water' ? 1.33 : 1.45),
      };
      return idx;
    },
    set(x, y, z, c) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      const iz = Math.round(z);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= sx || iy >= sy || iz >= sz) return;
      voxels[ix + iy * sx + iz * sx * sy] = c;
    },
    get(x, y, z) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      const iz = Math.round(z);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= sx || iy >= sy || iz >= sz) return 0;
      return voxels[ix + iy * sx + iz * sx * sy];
    },
    fillBox(x0, y0, z0, x1, y1, z1, c) {
      const a0 = Math.max(0, Math.min(x0, x1));
      const a1 = Math.min(sx - 1, Math.max(x0, x1));
      const b0 = Math.max(0, Math.min(y0, y1));
      const b1 = Math.min(sy - 1, Math.max(y0, y1));
      const c0 = Math.max(0, Math.min(z0, z1));
      const c1 = Math.min(sz - 1, Math.max(z0, z1));
      for (let z = c0; z <= c1; z++) {
        for (let y = b0; y <= b1; y++) {
          for (let x = a0; x <= a1; x++) {
            voxels[x + y * sx + z * sx * sy] = c;
          }
        }
      }
    },
    fillBlob(cx, cy, cz, rx, ry, rz, colorFn) {
      const x0 = Math.max(0, Math.floor(cx - rx));
      const x1 = Math.min(sx - 1, Math.ceil(cx + rx));
      const y0 = Math.max(0, Math.floor(cy - ry));
      const y1 = Math.min(sy - 1, Math.ceil(cy + ry));
      const z0 = Math.max(0, Math.floor(cz - rz));
      const z1 = Math.min(sz - 1, Math.ceil(cz + rz));
      for (let z = z0; z <= z1; z++) {
        const dz = (z - cz) / Math.max(0.5, rz);
        for (let y = y0; y <= y1; y++) {
          const dy = (y - cy) / Math.max(0.5, ry);
          for (let x = x0; x <= x1; x++) {
            const dx = (x - cx) / Math.max(0.5, rx);
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 <= 1.0) {
              const c = colorFn(x, y, z, d2);
              if (c > 0) voxels[x + y * sx + z * sx * sy] = c;
            }
          }
        }
      }
    },
  };
}

function finalizeNode(b: ProcBuilder, name: string, baseY = 0): { nodes: SceneNode[]; palette: PaletteColor[]; name: string } {
  const [sx, , sz] = b.size;
  return {
    name,
    palette: b.palette,
    nodes: [
      {
        id: `proc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        parentId: null,
        children: [],
        size: b.size,
        voxels: b.voxels,
        position: [0, baseY, 0],
        rotation: [0, 0, 0],
        pivot: [Math.floor(sx / 2), 0, Math.floor(sz / 2)],
        visible: true,
        locked: false,
        keyframes: [],
      },
    ],
  };
}

export function generateProceduralAsset(
  params: ProceduralGeneratorParams
): { nodes: SceneNode[]; palette: PaletteColor[]; name: string } {
  const rng = mulberry32(params.seed);
  const scale = Math.max(1, Math.min(5, Math.round(params.scale || 2)));
  const detail = Math.max(0.5, Math.min(1.5, params.detail || 1.0));

  if (params.kind === 'tree') {
    const style = params.style || 'oak';
    const w = 14 + scale * 6;
    const h = 18 + scale * 9;
    const b = createProcBuilder(w, h, w);
    const cx = Math.floor(w / 2);
    const cz = Math.floor(w / 2);

    const barkDark = b.addColor(style === 'blossom' ? '#4a3536' : '#573926', { roughness: 0.9 });
    const barkLight = b.addColor(style === 'blossom' ? '#634748' : '#734e34', { roughness: 0.86 });

    let leafPalette: number[];
    if (style === 'pine') {
      leafPalette = [
        b.addColor('#1c4a35', { roughness: 0.82 }),
        b.addColor('#266346', { roughness: 0.78 }),
        b.addColor('#36805a', { roughness: 0.75 }),
      ];
    } else if (style === 'blossom') {
      leafPalette = [
        b.addColor('#d979a8', { roughness: 0.72 }),
        b.addColor('#f2a0c5', { roughness: 0.68 }),
        b.addColor('#ffd1e6', { roughness: 0.65 }),
      ];
    } else if (style === 'autumn') {
      leafPalette = [
        b.addColor('#b83e22', { roughness: 0.78 }),
        b.addColor('#de6d26', { roughness: 0.75 }),
        b.addColor('#f0a630', { roughness: 0.72 }),
      ];
    } else {
      leafPalette = [
        b.addColor('#2c6b33', { roughness: 0.8 }),
        b.addColor('#3f8f45', { roughness: 0.76 }),
        b.addColor('#63b257', { roughness: 0.74 }),
      ];
    }

    // Roots
    for (let r = 0; r < 4; r++) {
      const ang = (r * Math.PI) / 2 + rng() * 0.5;
      const len = 2 + Math.floor(rng() * (scale + 1));
      for (let d = 1; d <= len; d++) {
        b.set(cx + Math.cos(ang) * d, 0, cz + Math.sin(ang) * d, barkDark);
        if (d <= 2) b.set(cx + Math.cos(ang) * d, 1, cz + Math.sin(ang) * d, barkLight);
      }
    }

    const trunkH = style === 'pine' ? Math.floor(h * 0.78) : Math.floor(h * 0.54);
    let tx = cx;
    let tz = cz;
    for (let y = 0; y < trunkH; y++) {
      if (style !== 'pine' && y > 3 && rng() < 0.25) {
        tx += rng() < 0.5 ? -0.45 : 0.45;
        tz += rng() < 0.5 ? -0.45 : 0.45;
      }
      const rad = y < 3 ? (scale >= 3 ? 1.7 : 1.3) : scale >= 3 ? 1.2 : 0.9;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (dx * dx + dz * dz <= rad * rad) {
            b.set(tx + dx, y, tz + dz, hash3(dx, y, dz, params.seed) > 0.45 ? barkDark : barkLight);
          }
        }
      }
    }

    if (style === 'pine') {
      const tiers = 3 + scale * 2;
      for (let t = 0; t < tiers; t++) {
        const ty = Math.floor(trunkH * 0.28) + Math.floor((t / tiers) * (h - Math.floor(trunkH * 0.28) - 2));
        const rad = Math.max(1.5, (1 - t / (tiers + 0.5)) * (w * 0.44) * (0.85 + detail * 0.15));
        for (let dy = 0; dy <= 2; dy++) {
          const rLayer = Math.max(1, rad - dy * 0.9);
          for (let z = 0; z < w; z++) {
            for (let x = 0; x < w; x++) {
              const dist = Math.hypot(x - cx, z - cz);
              const n = (hash3(x, ty + dy, z, params.seed) - 0.5) * 1.4;
              if (dist + n <= rLayer) {
                const cIdx = dist < rLayer * 0.5 ? 0 : dy === 2 ? 2 : 1;
                b.set(x, ty + dy, z, leafPalette[cIdx]);
              }
            }
          }
        }
      }
      b.set(cx, h - 2, cz, leafPalette[2]);
      b.set(cx, h - 1, cz, leafPalette[2]);
    } else {
      const clusters = Math.round((4 + scale * 2) * detail);
      const crownY = trunkH + Math.floor(scale * 1.5);
      const baseRad = 3.2 + scale * 1.6;
      for (let c = 0; c < clusters; c++) {
        const ang = (c / clusters) * Math.PI * 2 + rng() * 0.6;
        const dist = c === 0 ? 0 : (0.35 + rng() * 0.65) * baseRad * 0.85;
        const px = tx + Math.cos(ang) * dist;
        const py = crownY + (c === 0 ? 1.5 : (rng() - 0.35) * baseRad * 0.8);
        const pz = tz + Math.sin(ang) * dist;
        const rx = baseRad * (0.58 + rng() * 0.42);
        const ry = baseRad * (0.48 + rng() * 0.36);
        const rz = baseRad * (0.58 + rng() * 0.42);

        b.fillBlob(px, py, pz, rx, ry, rz, (x, y, z, d2) => {
          const hVal = hash3(x, y, z, params.seed + c * 13);
          if (d2 > 0.78 && hVal < 0.38) return 0;
          if (y > py + ry * 0.25 && hVal > 0.35) return leafPalette[2];
          if (y < py - ry * 0.2) return leafPalette[0];
          return leafPalette[hVal > 0.55 ? 2 : hVal > 0.2 ? 1 : 0];
        });
      }
    }

    const label = style.charAt(0).toUpperCase() + style.slice(1);
    return finalizeNode(b, `${label} Tree #${params.seed}`);
  }

  if (params.kind === 'rock') {
    const style = params.style || 'granite';
    const w = 12 + scale * 6;
    const h = 10 + scale * 5;
    const b = createProcBuilder(w, h, w);

    const palettes: Record<string, [string, string, string]> = {
      granite: ['#4c545e', '#727b86', '#9aa4b0'],
      mossy: ['#525960', '#737c84', '#949ea6'],
      sandstone: ['#9c653a', '#c48952', '#e0ac72'],
      crystal: ['#3d4152', '#5b6178', '#7c84a1'],
    };
    const pal = palettes[style] || palettes.granite;
    const rDark = b.addColor(pal[0], { roughness: 0.9 });
    const rMid = b.addColor(pal[1], { roughness: 0.85 });
    const rLight = b.addColor(pal[2], { roughness: 0.82 });
    const moss = style === 'mossy' ? b.addColor('#4d9142', { roughness: 0.8 }) : 0;
    const crystal =
      style === 'crystal' ? b.addColor('#58dcff', { materialType: 'emissive', emissive: 2.0 }) : 0;

    const boulderCount = Math.max(2, Math.round((2 + scale) * detail));
    for (let i = 0; i < boulderCount; i++) {
      const cx = i === 0 ? w * 0.5 : w * (0.25 + rng() * 0.5);
      const cz = i === 0 ? w * 0.5 : w * (0.25 + rng() * 0.5);
      const rx = (i === 0 ? 0.34 : 0.18 + rng() * 0.16) * w;
      const ry = (i === 0 ? 0.52 : 0.28 + rng() * 0.25) * h;
      const rz = (i === 0 ? 0.34 : 0.18 + rng() * 0.16) * w;
      const cy = ry * 0.55;

      b.fillBlob(cx, cy, cz, rx, ry, rz, (x, y, z, d2) => {
        const n = hash3(x, y, z, params.seed + i * 29);
        const strata = Math.sin(y * 0.65 + n * 1.4);
        if (d2 + (n - 0.5) * 0.45 > 0.95) return 0;
        if (strata > 0.42) return rLight;
        if (strata < -0.35) return rDark;
        return rMid;
      });
    }

    if (style === 'mossy' && moss) {
      for (let z = 0; z < w; z++) {
        for (let x = 0; x < w; x++) {
          for (let y = h - 1; y >= 1; y--) {
            if (b.get(x, y, z) !== 0) {
              if (hash3(x, y, z, params.seed + 7) > 0.32) {
                b.set(x, y, z, moss);
              }
              break;
            }
          }
        }
      }
    }

    if (style === 'crystal' && crystal) {
      const shards = Math.max(3, Math.round(4 * detail));
      for (let s = 0; s < shards; s++) {
        const sx = Math.floor(w * (0.3 + rng() * 0.4));
        const sz = Math.floor(w * (0.3 + rng() * 0.4));
        const sh = 3 + Math.floor(rng() * (scale * 2 + 2));
        let baseY = 1;
        for (let y = h - 1; y >= 0; y--) {
          if (b.get(sx, y, sz) !== 0) {
            baseY = y;
            break;
          }
        }
        for (let dy = 0; dy < sh; dy++) {
          b.set(sx, baseY + dy, sz, crystal);
          if (dy < sh - 2) {
            b.set(sx + 1, baseY + dy, sz, crystal);
          }
        }
      }
    }

    return finalizeNode(b, `${style.charAt(0).toUpperCase() + style.slice(1)} Rock #${params.seed}`);
  }

  if (params.kind === 'cloud') {
    const style = params.style || 'fluffy';
    const w = 18 + scale * 8;
    const h = 10 + scale * 3;
    const d = 14 + scale * 5;
    const b = createProcBuilder(w, h, d);

    const topHex = style === 'sunset' ? '#ffe5c7' : style === 'storm' ? '#7a879e' : '#f8fbff';
    const midHex = style === 'sunset' ? '#ffa978' : style === 'storm' ? '#566278' : '#e2ebf7';
    const botHex = style === 'sunset' ? '#d46b72' : style === 'storm' ? '#3a4354' : '#c4d3e8';

    const cTop = b.addColor(topHex, { roughness: 0.92 });
    const cMid = b.addColor(midHex, { roughness: 0.92 });
    const cBot = b.addColor(botHex, { roughness: 0.95 });
    const cBolt =
      style === 'storm' ? b.addColor('#8ce2ff', { materialType: 'emissive', emissive: 2.3 }) : 0;

    const puffs = Math.max(4, Math.round((4 + scale * 2) * detail));
    for (let i = 0; i < puffs; i++) {
      const px = w * (0.22 + (i / Math.max(1, puffs - 1)) * 0.56) + (rng() - 0.5) * 3;
      const pz = d * (0.35 + rng() * 0.3);
      const rx = (2.8 + rng() * 2.6) * (0.7 + scale * 0.25);
      const ry = (2.2 + rng() * 2.2) * (0.7 + scale * 0.22);
      const rz = (2.6 + rng() * 2.4) * (0.7 + scale * 0.24);
      const py = 2.4 + ry * 0.55 + (i % 2 === 0 ? 1.2 : 0);

      b.fillBlob(px, py, pz, rx, ry, rz, (x, y, z, d2) => {
        if (y < 2) return 0; // Crisp flat cumulus cloud base
        const n = hash3(x, y, z, params.seed + i * 19);
        if (d2 > 0.8 && n < 0.35) return 0;
        if (y <= 3) return cBot;
        if (y >= py + ry * 0.2) return cTop;
        return cMid;
      });
    }

    if (style === 'storm' && cBolt) {
      let lx = Math.floor(w * 0.5);
      const lz = Math.floor(d * 0.5);
      for (let y = 3; y >= 0; y--) {
        b.set(lx, y, lz, cBolt);
        if (rng() < 0.6) lx += rng() < 0.5 ? -1 : 1;
      }
    }

    return finalizeNode(b, `${style.charAt(0).toUpperCase() + style.slice(1)} Cloud #${params.seed}`, 18);
  }

  if (params.kind === 'road') {
    const style = params.style || 'asphalt';
    const w = 16;
    const len = scale === 1 ? 16 : scale === 2 ? 32 : 48;
    const h = 4;
    const b = createProcBuilder(w, h, len);

    if (style === 'cobble') {
      const c1 = b.addColor('#787268', { roughness: 0.9 });
      const c2 = b.addColor('#968e80', { roughness: 0.86 });
      const c3 = b.addColor('#b3aa9a', { roughness: 0.84 });
      const curb = b.addColor('#635e56', { roughness: 0.9 });
      const grass = b.addColor('#498442', { roughness: 0.82 });

      for (let z = 0; z < len; z++) {
        for (let x = 0; x < w; x++) {
          if (x < 2 || x >= w - 2) {
            b.set(x, 0, z, curb);
            b.set(x, 1, z, hash3(x, 1, z, params.seed) > 0.2 ? grass : c2);
          } else if (x === 2 || x === w - 3) {
            b.set(x, 0, z, curb);
            b.set(x, 1, z, curb);
          } else {
            const hVal = hash3(Math.floor(x / 2), 0, Math.floor(z / 2), params.seed);
            b.set(x, 0, z, hVal < 0.33 ? c1 : hVal < 0.72 ? c2 : c3);
          }
        }
      }
    } else if (style === 'cyber') {
      const deck = b.addColor('#1d222c', { materialType: 'metal', roughness: 0.42, metalness: 0.6 });
      const lane = b.addColor('#2a3140', { roughness: 0.65 });
      const neonCyan = b.addColor('#38d4ff', { materialType: 'emissive', emissive: 2.2 });
      const neonPink = b.addColor('#ff49a8', { materialType: 'emissive', emissive: 2.0 });
      const sidewalk = b.addColor('#394152', { roughness: 0.72 });

      for (let z = 0; z < len; z++) {
        for (let x = 0; x < w; x++) {
          if (x <= 2 || x >= w - 3) {
            b.set(x, 0, z, deck);
            b.set(x, 1, z, x === 2 || x === w - 3 ? neonCyan : sidewalk);
          } else {
            b.set(x, 0, z, (x === 7 || x === 8) && z % 6 < 3 ? neonPink : z % 4 === 0 ? lane : deck);
          }
        }
      }
    } else {
      const asphalt1 = b.addColor('#2f333b', { roughness: 0.88 });
      const asphalt2 = b.addColor('#3a3f4a', { roughness: 0.86 });
      const lineYellow = b.addColor('#f0c446', { roughness: 0.7 });
      const lineWhite = b.addColor('#e6ebf2', { roughness: 0.7 });
      const sidewalk = b.addColor('#9ca3af', { roughness: 0.82 });
      const curb = b.addColor('#78808c', { roughness: 0.85 });

      for (let z = 0; z < len; z++) {
        for (let x = 0; x < w; x++) {
          if (x < 2 || x >= w - 2) {
            b.set(x, 0, z, curb);
            b.set(x, 1, z, sidewalk);
          } else if (x === 2 || x === w - 3) {
            b.set(x, 0, z, curb);
            b.set(x, 1, z, curb);
          } else {
            const isCenter = x === 7 || x === 8;
            const isDash = z % 6 < 3;
            const isCrosswalk = detail > 1.05 && (z === 2 || z === 3 || z === len - 3 || z === len - 4) && x % 2 === 0;
            if (isCrosswalk) {
              b.set(x, 0, z, lineWhite);
            } else if (isCenter && isDash) {
              b.set(x, 0, z, lineYellow);
            } else {
              b.set(x, 0, z, hash3(x, 0, z, params.seed) > 0.55 ? asphalt2 : asphalt1);
            }
          }
        }
      }
    }

    return finalizeNode(b, `${style.charAt(0).toUpperCase() + style.slice(1)} Road (${w}×${len})`);
  }

  // Facade generator
  const style = params.style || 'timber';
  const floors = Math.max(2, Math.min(5, scale));
  const floorH = 6;
  const w = 18;
  const h = floors * floorH + 5;
  const d = 10;
  const b = createProcBuilder(w, h, d);

  if (style === 'modern') {
    const concrete = b.addColor('#d5dbe3', { roughness: 0.74 });
    const concreteDark = b.addColor('#8c96a6', { roughness: 0.78 });
    const mullion = b.addColor('#2c3340', { materialType: 'metal', roughness: 0.35, metalness: 0.85 });
    const glass = b.addColor('#7cc2e8', { materialType: 'glass', opacity: 0.36, roughness: 0.08 });
    const litWin = b.addColor('#ffe3a1', { materialType: 'emissive', emissive: 1.55 });
    const planter = b.addColor('#48914a', { roughness: 0.8 });

    b.fillBox(0, 0, 1, w - 1, h - 4, d - 1, concrete);
    b.fillBox(0, 0, 1, w - 1, 1, d - 1, concreteDark);

    for (let fl = 0; fl < floors; fl++) {
      const y0 = fl * floorH + 2;
      // Floor slab ledge
      b.fillBox(0, y0 - 1, 0, w - 1, y0 - 1, 1, concreteDark);
      for (let col = 0; col < 3; col++) {
        const wx0 = 2 + col * 5;
        const isLit = rng() < 0.45 * detail;
        b.fillBox(wx0, y0, 1, wx0 + 3, y0 + 3, 1, isLit ? litWin : glass);
        b.fillBox(wx0, y0, 0, wx0, y0 + 3, 0, mullion);
        b.fillBox(wx0 + 3, y0, 0, wx0 + 3, y0 + 3, 0, mullion);
        // Optional balcony planter
        if (fl > 0 && rng() < 0.45) {
          b.fillBox(wx0, y0, 0, wx0 + 3, y0, 0, planter);
        }
      }
    }
    // Rooftop parapet & AC unit
    b.fillBox(0, h - 3, 1, w - 1, h - 2, d - 1, concreteDark);
    b.fillBox(1, h - 2, 2, w - 2, h - 2, d - 2, 0);
    b.fillBox(4, h - 2, 4, 8, h - 1, 7, mullion);
  } else if (style === 'cyber') {
    const hull = b.addColor('#20242e', { materialType: 'metal', roughness: 0.48, metalness: 0.65 });
    const trim = b.addColor('#353c4d', { materialType: 'metal', roughness: 0.36, metalness: 0.8 });
    const winDark = b.addColor('#161b26', { roughness: 0.25 });
    const neonA = b.addColor(rng() < 0.5 ? '#ff3d9a' : '#38d8ff', { materialType: 'emissive', emissive: 2.3 });
    const neonB = b.addColor(rng() < 0.5 ? '#38d8ff' : '#ffb438', { materialType: 'emissive', emissive: 2.1 });

    b.fillBox(0, 0, 1, w - 1, h - 4, d - 1, hull);
    // Vertical ribbed armor columns
    for (const cx of [0, 5, 12, w - 1]) {
      b.fillBox(cx, 0, 0, cx, h - 4, 1, trim);
    }
    for (let fl = 0; fl < floors; fl++) {
      const y0 = fl * floorH + 2;
      b.fillBox(1, y0, 1, w - 2, y0 + 2, 1, winDark);
      for (let x = 2; x < w - 2; x += 3) {
        if (rng() < 0.55 * detail) {
          b.fillBox(x, y0 + 1, 1, x + 1, y0 + 1, 1, rng() < 0.65 ? neonB : neonA);
        }
      }
    }
    // Hanging vertical neon sign
    const signX = rng() < 0.5 ? 1 : w - 2;
    b.fillBox(signX, 6, 0, signX, h - 6, 0, neonA);
    // Roof antenna & beacon
    b.fillBox(8, h - 3, 5, 8, h - 1, 5, trim);
    b.set(8, h - 1, 5, neonB);
  } else {
    // Medieval Timber Facade
    const stone = b.addColor('#787e85', { roughness: 0.88 });
    const plaster = b.addColor('#e3d8c3', { roughness: 0.82 });
    const timber = b.addColor('#5c3c24', { roughness: 0.84 });
    const roof = b.addColor('#8f3d32', { roughness: 0.8 });
    const glowWin = b.addColor('#ffc96b', { materialType: 'emissive', emissive: 1.75 });
    const door = b.addColor('#4d301d', { roughness: 0.85 });

    // Stone ground floor
    b.fillBox(0, 0, 1, w - 1, floorH, d - 1, stone);
    // Timber-framed upper floors (slight overhang!)
    b.fillBox(0, floorH + 1, 0, w - 1, h - 5, d - 1, plaster);

    // Timber beams
    for (let fl = 1; fl <= floors; fl++) {
      const yBeam = fl * floorH;
      b.fillBox(0, yBeam, 0, w - 1, yBeam, 0, timber);
    }
    for (const bx of [0, 6, 11, w - 1]) {
      b.fillBox(bx, floorH, 0, bx, h - 5, 0, timber);
    }

    // Ground floor doorway
    b.fillBox(7, 0, 1, 10, 4, 1, door);
    // Windows per upper floor
    for (let fl = 1; fl < floors; fl++) {
      const wy = fl * floorH + 2;
      for (const wx of [2, 8, 13]) {
        const lit = rng() < 0.72;
        b.fillBox(wx, wy, 0, wx + 2, wy + 2, 0, lit ? glowWin : stone);
      }
    }
    // Pitched gable roof
    for (let ry = 0; ry < 4; ry++) {
      b.fillBox(0, h - 4 + ry, ry, w - 1, h - 4 + ry, d - 1 - ry, roof);
    }
  }

  return finalizeNode(b, `${style.charAt(0).toUpperCase() + style.slice(1)} Facade (${floors}F #${params.seed})`);
}
