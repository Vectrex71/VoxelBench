/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PaletteColor, SceneNode, VoxelMaterialType } from '../types/voxel';
import { generateDefaultPalette, hexToRgb } from './palette';

export type KitbashCategory = 'nature' | 'buildings' | 'props' | 'vehicles';

export interface KitbashItemMeta {
  id: string;
  name: string;
  category: KitbashCategory;
  sizeLabel: string;
  accentHex: string;
  description: string;
}

export const KITBASH_CATEGORIES: { id: KitbashCategory; label: string }[] = [
  { id: 'nature', label: 'Nature' },
  { id: 'buildings', label: 'Buildings' },
  { id: 'props', label: 'Props' },
  { id: 'vehicles', label: 'Vehicles' },
];

export const KITBASH_ITEMS: KitbashItemMeta[] = [
  {
    id: 'kb-oak-tree',
    name: 'Oak Tree',
    category: 'nature',
    sizeLabel: '16×22×16',
    accentHex: '#4f9a45',
    description: 'Layered deciduous canopy with gnarled bark roots',
  },
  {
    id: 'kb-nordic-pine',
    name: 'Nordic Pine',
    category: 'nature',
    sizeLabel: '14×26×14',
    accentHex: '#2f6f52',
    description: 'Tiered conifer spire with snow-dusted tips',
  },
  {
    id: 'kb-mossy-rocks',
    name: 'Mossy Boulders',
    category: 'nature',
    sizeLabel: '16×10×14',
    accentHex: '#7c848c',
    description: 'Weathered rock cluster with emerald moss & crystal',
  },
  {
    id: 'kb-cottage',
    name: 'Timber Cottage',
    category: 'buildings',
    sizeLabel: '22×20×20',
    accentHex: '#c87c4b',
    description: 'Half-timber house with pitched roof, chimney & warm glow windows',
  },
  {
    id: 'kb-watchtower',
    name: 'Stone Watchtower',
    category: 'buildings',
    sizeLabel: '16×30×16',
    accentHex: '#8d929c',
    description: 'Crenellated stone tower with glowing beacon brazier',
  },
  {
    id: 'kb-stone-arch',
    name: 'Stone Archway',
    category: 'buildings',
    sizeLabel: '20×18×8',
    accentHex: '#9c968b',
    description: 'Ruined masonry gate with hanging lantern',
  },
  {
    id: 'kb-street-lamp',
    name: 'Street Lamp',
    category: 'props',
    sizeLabel: '8×20×8',
    accentHex: '#ffb84d',
    description: 'Wrought-iron street lantern with emissive warm amber glass',
  },
  {
    id: 'kb-crate-barrel',
    name: 'Crate & Barrel',
    category: 'props',
    sizeLabel: '14×9×10',
    accentHex: '#a87442',
    description: 'Cargo crate beside iron-banded oak barrel',
  },
  {
    id: 'kb-park-bench',
    name: 'Park Bench',
    category: 'props',
    sizeLabel: '16×9×8',
    accentHex: '#8f5f3b',
    description: 'Slatted timber bench with cast-iron frame',
  },
  {
    id: 'kb-stone-well',
    name: 'Village Well',
    category: 'props',
    sizeLabel: '14×18×14',
    accentHex: '#4ea8d6',
    description: 'Cobblestone water well with shingled roof & water surface',
  },
  {
    id: 'kb-market-stall',
    name: 'Market Stall',
    category: 'props',
    sizeLabel: '18×16×12',
    accentHex: '#d94c4c',
    description: 'Striped awning stall stocked with produce crates',
  },
  {
    id: 'kb-hover-van',
    name: 'Cyber Hover-Van',
    category: 'vehicles',
    sizeLabel: '16×12×26',
    accentHex: '#4da3ff',
    description: 'Armored cargo hover-van with glowing headlights & blue thrusters',
  },
];

interface BuilderCtx {
  size: [number, number, number];
  voxels: Uint8Array;
  palette: PaletteColor[];
  nextSlot: number;
  addColor: (
    hex: string,
    opts?: {
      materialType?: VoxelMaterialType;
      roughness?: number;
      metalness?: number;
      emissive?: number;
      transparency?: number;
      ior?: number;
    }
  ) => number;
  set: (x: number, y: number, z: number, c: number) => void;
  fillBox: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number) => void;
  fillSphere: (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, c: number, jitter?: (x: number, y: number, z: number) => number) => void;
}

function createBuilder(sx: number, sy: number, sz: number): BuilderCtx {
  const palette = generateDefaultPalette();
  const voxels = new Uint8Array(sx * sy * sz);
  let nextSlot = 200;

  const ctx: BuilderCtx = {
    size: [sx, sy, sz],
    voxels,
    palette,
    nextSlot,
    addColor(hex, opts = {}) {
      const idx = Math.min(254, nextSlot++);
      ctx.nextSlot = nextSlot;
      const mat: VoxelMaterialType = opts.materialType || 'diffuse';
      const rgb = hexToRgb(hex);
      const opacity =
        opts.transparency !== undefined
          ? Math.max(0.05, Math.min(1, 1 - opts.transparency))
          : mat === 'glass'
            ? 0.32
            : mat === 'water'
              ? 0.42
              : 1;
      palette[idx] = {
        r: rgb.r,
        g: rgb.g,
        b: rgb.b,
        a: 255,
        hex,
        materialType: mat,
        roughness: opts.roughness ?? (mat === 'metal' ? 0.28 : mat === 'glass' ? 0.08 : mat === 'water' ? 0.06 : mat === 'emissive' ? 0.15 : 0.78),
        metalness: opts.metalness ?? (mat === 'metal' ? 0.85 : 0),
        emissive: opts.emissive ?? (mat === 'emissive' ? 1.8 : 0),
        opacity,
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
    fillSphere(cx, cy, cz, rx, ry, rz, c, jitter) {
      const x0 = Math.max(0, Math.floor(cx - rx));
      const x1 = Math.min(sx - 1, Math.ceil(cx + rx));
      const y0 = Math.max(0, Math.floor(cy - ry));
      const y1 = Math.min(sy - 1, Math.ceil(cy + ry));
      const z0 = Math.max(0, Math.floor(cz - rz));
      const z1 = Math.min(sz - 1, Math.ceil(cz + rz));
      for (let z = z0; z <= z1; z++) {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const dx = (x - cx) / rx;
            const dy = (y - cy) / ry;
            const dz = (z - cz) / rz;
            if (dx * dx + dy * dy + dz * dz <= 1.0) {
              voxels[x + y * sx + z * sx * sy] = jitter ? jitter(x, y, z) : c;
            }
          }
        }
      }
    },
  };
  return ctx;
}

const hash3 = (x: number, y: number, z: number) =>
  Math.abs((Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) % 100);

function buildNode(id: string, name: string, ctx: BuilderCtx): { nodes: SceneNode[]; palette: PaletteColor[]; name: string } {
  const [sx, , sz] = ctx.size;
  const node: SceneNode = {
    id: `${id}-${Date.now().toString(36)}`,
    name,
    parentId: null,
    children: [],
    size: ctx.size,
    voxels: ctx.voxels,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [Math.floor(sx / 2), 0, Math.floor(sz / 2)],
    visible: true,
    locked: false,
    keyframes: [],
  };
  return { nodes: [node], palette: ctx.palette, name };
}

export function generateKitbashAsset(id: string): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  name: string;
} {
  switch (id) {
    case 'kb-oak-tree': {
      const b = createBuilder(16, 22, 16);
      const barkDark = b.addColor('#513928', { roughness: 0.9 });
      const barkMid = b.addColor('#6d4d36', { roughness: 0.85 });
      const leafDeep = b.addColor('#2e6b34', { roughness: 0.82 });
      const leafMid = b.addColor('#488c42', { roughness: 0.78 });
      const leafBright = b.addColor('#6db054', { roughness: 0.75 });

      // Roots & trunk
      b.fillBox(6, 0, 7, 9, 1, 8, barkDark);
      b.fillBox(7, 0, 6, 8, 1, 9, barkDark);
      b.fillBox(7, 0, 7, 8, 10, 8, barkMid);
      b.set(6, 2, 7, barkDark);
      b.set(9, 1, 8, barkDark);
      b.set(7, 9, 6, barkMid);
      b.set(8, 10, 9, barkMid);

      const pickLeaf = (x: number, y: number, z: number) => {
        const h = hash3(x, y, z);
        if (y >= 16 || h > 72) return leafBright;
        if (y <= 11 || h < 28) return leafDeep;
        return leafMid;
      };
      b.fillSphere(8, 14, 8, 6.2, 4.6, 6.2, leafMid, pickLeaf);
      b.fillSphere(5, 13, 6, 3.6, 3.2, 3.6, leafMid, pickLeaf);
      b.fillSphere(11, 13, 10, 3.6, 3.0, 3.6, leafMid, pickLeaf);
      b.fillSphere(8, 18, 8, 4.2, 3.0, 4.2, leafBright, pickLeaf);
      return buildNode(id, 'Oak Tree', b);
    }

    case 'kb-nordic-pine': {
      const b = createBuilder(14, 26, 14);
      const trunk = b.addColor('#593b29', { roughness: 0.9 });
      const pineDark = b.addColor('#1e4d3a', { roughness: 0.84 });
      const pineMid = b.addColor('#2f6f52', { roughness: 0.8 });
      const snow = b.addColor('#e8eff5', { roughness: 0.65 });

      b.fillBox(6, 0, 6, 7, 7, 7, trunk);
      const tiers = [
        { y: 5, r: 5.5, h: 4 },
        { y: 9, r: 4.8, h: 4 },
        { y: 13, r: 4.0, h: 4 },
        { y: 17, r: 3.1, h: 4 },
        { y: 21, r: 2.0, h: 4 },
      ];
      for (const tier of tiers) {
        for (let dy = 0; dy < tier.h; dy++) {
          const rad = Math.max(0.7, tier.r * (1 - dy / (tier.h + 0.6)));
          const iy = tier.y + dy;
          for (let z = 0; z < 14; z++) {
            for (let x = 0; x < 14; x++) {
              const dist = Math.hypot(x - 6.5, z - 6.5);
              if (dist <= rad) {
                const isTip = dy >= tier.h - 1 && dist >= rad - 1.1 && hash3(x, iy, z) > 42;
                b.set(x, iy, z, isTip ? snow : hash3(x, iy, z) > 50 ? pineMid : pineDark);
              }
            }
          }
        }
      }
      b.set(6, 25, 6, snow);
      b.set(7, 25, 7, snow);
      return buildNode(id, 'Nordic Pine', b);
    }

    case 'kb-mossy-rocks': {
      const b = createBuilder(16, 10, 14);
      const rockDark = b.addColor('#585f68', { roughness: 0.92 });
      const rockMid = b.addColor('#78808a', { roughness: 0.86 });
      const rockLight = b.addColor('#969fa8', { roughness: 0.82 });
      const moss = b.addColor('#4d8d44', { roughness: 0.8 });
      const crystal = b.addColor('#5ce1ff', { materialType: 'emissive', emissive: 1.6 });

      const pickRock = (x: number, y: number, z: number) => {
        const h = hash3(x, y, z);
        if (y >= 6 && h > 40) return moss;
        if (h > 68) return rockLight;
        if (h < 28) return rockDark;
        return rockMid;
      };
      b.fillSphere(7, 3, 7, 5.4, 4.5, 4.8, rockMid, pickRock);
      b.fillSphere(11, 2, 5, 3.6, 3.2, 3.4, rockMid, pickRock);
      b.fillSphere(4, 2, 10, 3.2, 2.6, 3.0, rockDark, pickRock);
      // Glowing crystal shard poking out
      b.fillBox(11, 4, 5, 11, 7, 5, crystal);
      b.set(12, 5, 5, crystal);
      return buildNode(id, 'Mossy Boulders', b);
    }

    case 'kb-cottage': {
      const b = createBuilder(22, 20, 20);
      const stone = b.addColor('#7d8087', { roughness: 0.9 });
      const plaster = b.addColor('#e6dcc8', { roughness: 0.85 });
      const timber = b.addColor('#5c3c26', { roughness: 0.82 });
      const roof = b.addColor('#9d4436', { roughness: 0.78 });
      const roofDark = b.addColor('#7b3328', { roughness: 0.82 });
      const glowWin = b.addColor('#ffcb6b', { materialType: 'emissive', emissive: 1.9 });
      const door = b.addColor('#6f472c', { roughness: 0.8 });
      const knob = b.addColor('#d9b04c', { materialType: 'metal', roughness: 0.25, metalness: 0.9 });

      // Stone foundation
      b.fillBox(2, 0, 3, 19, 2, 16, stone);
      // Plaster walls
      b.fillBox(3, 3, 4, 18, 11, 15, plaster);
      // Timber framing corners & beams
      for (const tx of [3, 18]) {
        for (const tz of [4, 15]) {
          b.fillBox(tx, 3, tz, tx, 11, tz, timber);
        }
      }
      b.fillBox(3, 7, 4, 18, 7, 4, timber);
      b.fillBox(3, 7, 15, 18, 7, 15, timber);
      b.fillBox(3, 11, 4, 18, 11, 15, timber);
      // Door & steps
      b.fillBox(9, 3, 15, 12, 8, 15, door);
      b.set(11, 5, 16, knob);
      b.fillBox(9, 0, 16, 12, 1, 17, stone);
      // Glowing windows
      b.fillBox(5, 5, 15, 7, 6, 15, glowWin);
      b.fillBox(14, 5, 15, 16, 6, 15, glowWin);
      b.fillBox(5, 5, 4, 7, 6, 4, glowWin);
      b.fillBox(14, 5, 4, 16, 6, 4, glowWin);
      b.fillBox(3, 5, 8, 3, 7, 11, glowWin);
      b.fillBox(18, 5, 8, 18, 7, 11, glowWin);
      // Pitched gable roof
      for (let step = 0; step < 8; step++) {
        const y = 11 + step;
        const z0 = 2 + step;
        const z1 = 17 - step;
        if (z0 > z1) break;
        // Gable plaster fill
        if (step > 0 && z0 + 1 <= z1 - 1) {
          b.fillBox(3, y, z0 + 1, 18, y, z1 - 1, plaster);
        }
        b.fillBox(1, y, z0, 20, y, z0, step % 2 === 0 ? roof : roofDark);
        b.fillBox(1, y, z1, 20, y, z1, step % 2 === 0 ? roof : roofDark);
      }
      b.fillBox(1, 18, 9, 20, 18, 10, timber);
      // Chimney
      b.fillBox(15, 13, 5, 17, 19, 7, stone);
      return buildNode(id, 'Timber Cottage', b);
    }

    case 'kb-watchtower': {
      const b = createBuilder(16, 30, 16);
      const stoneDark = b.addColor('#5f6570', { roughness: 0.92 });
      const stoneMid = b.addColor('#818894', { roughness: 0.86 });
      const stoneLight = b.addColor('#a4acb8', { roughness: 0.82 });
      const wood = b.addColor('#6b472d', { roughness: 0.82 });
      const iron = b.addColor('#393e46', { materialType: 'metal', roughness: 0.35, metalness: 0.85 });
      const fire = b.addColor('#ff8c2e', { materialType: 'emissive', emissive: 2.3 });
      const fireCore = b.addColor('#ffe484', { materialType: 'emissive', emissive: 2.6 });

      // Wide plinth
      b.fillBox(2, 0, 2, 13, 3, 13, stoneDark);
      // Tower shaft with stone texture
      for (let y = 4; y <= 21; y++) {
        for (let z = 3; z <= 12; z++) {
          for (let x = 3; x <= 12; x++) {
            if (x === 3 || x === 12 || z === 3 || z === 12) {
              const h = hash3(x, y, z);
              b.set(x, y, z, h > 72 ? stoneLight : h < 26 ? stoneDark : stoneMid);
            }
          }
        }
      }
      // Door & arrow slits
      b.fillBox(6, 1, 12, 9, 6, 13, wood);
      b.fillBox(7, 11, 12, 8, 14, 12, 0);
      b.fillBox(7, 11, 3, 8, 14, 3, 0);
      b.fillBox(3, 11, 7, 3, 14, 8, 0);
      b.fillBox(12, 11, 7, 12, 14, 8, 0);
      // Overhanging battlement deck
      b.fillBox(2, 22, 2, 13, 23, 13, stoneDark);
      b.fillBox(3, 24, 3, 12, 24, 12, wood);
      // Crenellations
      for (let i = 2; i <= 13; i++) {
        const isMerlon = i % 3 !== 0;
        b.set(i, 24, 2, stoneMid);
        b.set(i, 24, 13, stoneMid);
        b.set(2, 24, i, stoneMid);
        b.set(13, 24, i, stoneMid);
        if (isMerlon) {
          b.set(i, 25, 2, stoneLight);
          b.set(i, 25, 13, stoneLight);
          b.set(2, 25, i, stoneLight);
          b.set(13, 25, i, stoneLight);
        }
      }
      // Beacon brazier
      b.fillBox(6, 25, 6, 9, 26, 9, iron);
      b.fillBox(7, 27, 7, 8, 28, 8, fire);
      b.set(7, 29, 7, fireCore);
      b.set(8, 28, 8, fireCore);
      return buildNode(id, 'Stone Watchtower', b);
    }

    case 'kb-stone-arch': {
      const b = createBuilder(20, 18, 8);
      const stoneDark = b.addColor('#68645d', { roughness: 0.9 });
      const stoneMid = b.addColor('#918b80', { roughness: 0.85 });
      const moss = b.addColor('#4f8f47', { roughness: 0.8 });
      const iron = b.addColor('#363a40', { materialType: 'metal', roughness: 0.3, metalness: 0.9 });
      const glow = b.addColor('#ffbf59', { materialType: 'emissive', emissive: 2.0 });

      // Pillars
      for (let y = 0; y < 14; y++) {
        for (let z = 1; z <= 6; z++) {
          for (const px of [1, 2, 3, 4, 15, 16, 17, 18]) {
            b.set(px, y, z, hash3(px, y, z) < 35 ? stoneDark : stoneMid);
          }
        }
      }
      // Base plinths
      b.fillBox(0, 0, 0, 5, 1, 7, stoneDark);
      b.fillBox(14, 0, 0, 19, 1, 7, stoneDark);
      // Arch bridge
      for (let x = 1; x <= 18; x++) {
        for (let y = 10; y <= 16; y++) {
          const dist = Math.hypot(x - 9.5, y - 9.5);
          if (dist >= 5.2 && y <= 16) {
            for (let z = 1; z <= 6; z++) {
              const isMoss = y === 16 && hash3(x, y, z) > 58;
              b.set(x, y, z, isMoss ? moss : hash3(x, y, z) < 30 ? stoneDark : stoneMid);
            }
          }
        }
      }
      // Hanging lantern
      b.fillBox(9, 12, 3, 10, 14, 4, iron);
      b.fillBox(9, 10, 3, 10, 11, 4, glow);
      return buildNode(id, 'Stone Archway', b);
    }

    case 'kb-street-lamp': {
      const b = createBuilder(8, 20, 8);
      const iron = b.addColor('#2e333b', { materialType: 'metal', roughness: 0.34, metalness: 0.88 });
      const ironAccent = b.addColor('#4b5360', { materialType: 'metal', roughness: 0.28, metalness: 0.9 });
      const amber = b.addColor('#ffc966', { materialType: 'emissive', emissive: 2.4 });

      b.fillBox(2, 0, 2, 5, 1, 5, iron);
      b.fillBox(3, 2, 3, 4, 15, 4, iron);
      b.fillBox(2, 4, 2, 5, 4, 5, ironAccent);
      b.fillBox(2, 14, 2, 5, 14, 5, ironAccent);
      // Lantern head
      b.fillBox(2, 15, 2, 5, 17, 5, amber);
      b.set(2, 15, 2, iron);
      b.set(5, 15, 2, iron);
      b.set(2, 15, 5, iron);
      b.set(5, 15, 5, iron);
      b.set(2, 17, 2, iron);
      b.set(5, 17, 2, iron);
      b.set(2, 17, 5, iron);
      b.set(5, 17, 5, iron);
      // Cap
      b.fillBox(1, 18, 1, 6, 18, 6, iron);
      b.fillBox(3, 19, 3, 4, 19, 4, ironAccent);
      return buildNode(id, 'Street Lamp', b);
    }

    case 'kb-crate-barrel': {
      const b = createBuilder(14, 9, 10);
      const woodLight = b.addColor('#b8854e', { roughness: 0.82 });
      const woodDark = b.addColor('#7c522c', { roughness: 0.85 });
      const barrelWood = b.addColor('#8f5932', { roughness: 0.82 });
      const ironBand = b.addColor('#3c4149', { materialType: 'metal', roughness: 0.35, metalness: 0.88 });

      // Wooden crate (0..6, 0..6, 1..7)
      b.fillBox(0, 0, 1, 6, 6, 7, woodLight);
      for (let i = 0; i <= 6; i++) {
        b.set(i, 0, 1, woodDark); b.set(i, 6, 1, woodDark);
        b.set(i, 0, 7, woodDark); b.set(i, 6, 7, woodDark);
        b.set(0, i, 1, woodDark); b.set(6, i, 1, woodDark);
        b.set(0, i, 7, woodDark); b.set(6, i, 7, woodDark);
        b.set(0, 0, 1 + i, woodDark); b.set(6, 0, 1 + i, woodDark);
        b.set(0, 6, 1 + i, woodDark); b.set(6, 6, 1 + i, woodDark);
      }
      // Diagonal brace
      for (let i = 1; i <= 5; i++) {
        b.set(i, i, 1, woodDark);
        b.set(i, i, 7, woodDark);
      }
      // Barrel (cx=10.5, cz=4.5, h=8)
      for (let y = 0; y <= 7; y++) {
        const rad = y === 0 || y === 7 ? 2.1 : 2.6;
        for (let z = 1; z <= 8; z++) {
          for (let x = 7; x <= 13; x++) {
            const d = Math.hypot(x - 10.5, z - 4.5);
            if (d <= rad) {
              const isBand = (y === 1 || y === 6) && d >= rad - 0.8;
              b.set(x, y, z, isBand ? ironBand : barrelWood);
            }
          }
        }
      }
      return buildNode(id, 'Crate & Barrel', b);
    }

    case 'kb-park-bench': {
      const b = createBuilder(16, 9, 8);
      const iron = b.addColor('#2c3038', { materialType: 'metal', roughness: 0.35, metalness: 0.85 });
      const plankA = b.addColor('#96633d', { roughness: 0.8 });
      const plankB = b.addColor('#7c4e2e', { roughness: 0.84 });

      // Iron legs & armrests
      for (const lx of [1, 14]) {
        b.fillBox(lx, 0, 1, lx, 3, 2, iron);
        b.fillBox(lx, 0, 5, lx, 7, 6, iron);
        b.fillBox(lx, 5, 1, lx, 5, 5, iron);
        b.fillBox(lx, 3, 2, lx, 3, 5, iron);
      }
      // Seat slats
      b.fillBox(0, 3, 1, 15, 3, 2, plankA);
      b.fillBox(0, 3, 4, 15, 3, 5, plankB);
      // Backrest slats
      b.fillBox(0, 5, 6, 15, 6, 6, plankA);
      b.fillBox(0, 8, 6, 15, 8, 6, plankB);
      return buildNode(id, 'Park Bench', b);
    }

    case 'kb-stone-well': {
      const b = createBuilder(14, 18, 14);
      const stoneA = b.addColor('#787e88', { roughness: 0.88 });
      const stoneB = b.addColor('#5a6069', { roughness: 0.92 });
      const water = b.addColor('#2e9bd6', { materialType: 'water', transparency: 0.74, roughness: 0.05 });
      const wood = b.addColor('#6e482b', { roughness: 0.82 });
      const roof = b.addColor('#8f3f33', { roughness: 0.78 });

      // Circular stone ring
      for (let y = 0; y <= 5; y++) {
        for (let z = 2; z <= 11; z++) {
          for (let x = 2; x <= 11; x++) {
            const d = Math.hypot(x - 6.5, z - 6.5);
            if (d <= 4.7 && d >= 2.7) {
              b.set(x, y, z, hash3(x, y, z) > 48 ? stoneA : stoneB);
            } else if (d < 2.7 && y <= 3) {
              b.set(x, y, z, y === 3 ? water : stoneB);
            }
          }
        }
      }
      // Roof support posts & crossbeam
      b.fillBox(2, 5, 6, 2, 13, 7, wood);
      b.fillBox(11, 5, 6, 11, 13, 7, wood);
      b.fillBox(3, 9, 6, 10, 9, 6, wood);
      // Shingled roof
      for (let step = 0; step < 5; step++) {
        const y = 13 + step;
        b.fillBox(1, y, 2 + step, 12, y, 2 + step, roof);
        b.fillBox(1, y, 11 - step, 12, y, 11 - step, roof);
      }
      b.fillBox(1, 17, 6, 12, 17, 7, wood);
      return buildNode(id, 'Village Well', b);
    }

    case 'kb-market-stall': {
      const b = createBuilder(18, 16, 12);
      const wood = b.addColor('#7b5030', { roughness: 0.84 });
      const woodLight = b.addColor('#a87448', { roughness: 0.8 });
      const clothRed = b.addColor('#cf3e3e', { roughness: 0.85 });
      const clothCream = b.addColor('#f0e8d8', { roughness: 0.85 });
      const apple = b.addColor('#e64848', { roughness: 0.6 });
      const citrus = b.addColor('#f2a530', { roughness: 0.6 });
      const greens = b.addColor('#58a846', { roughness: 0.68 });

      // Counter & posts
      b.fillBox(1, 0, 2, 16, 4, 9, wood);
      b.fillBox(1, 5, 2, 16, 5, 9, woodLight);
      for (const px of [1, 16]) {
        b.fillBox(px, 0, 2, px, 13, 2, wood);
        b.fillBox(px, 0, 9, px, 11, 9, wood);
      }
      // Produce display
      b.fillBox(3, 6, 4, 6, 7, 7, apple);
      b.fillBox(8, 6, 4, 10, 7, 7, citrus);
      b.fillBox(12, 6, 4, 14, 7, 7, greens);
      // Striped sloped awning
      for (let z = 1; z <= 10; z++) {
        const y = 14 - Math.floor((z - 1) / 3);
        for (let x = 0; x <= 17; x++) {
          const isRed = Math.floor(x / 3) % 2 === 0;
          b.set(x, y, z, isRed ? clothRed : clothCream);
        }
      }
      return buildNode(id, 'Market Stall', b);
    }

    case 'kb-hover-van':
    default: {
      const b = createBuilder(16, 12, 26);
      const hullDark = b.addColor('#2c3442', { materialType: 'metal', roughness: 0.36, metalness: 0.72 });
      const hullLight = b.addColor('#c8d2de', { materialType: 'metal', roughness: 0.3, metalness: 0.55 });
      const stripe = b.addColor('#e05d38', { roughness: 0.45 });
      const glass = b.addColor('#68b8e8', { materialType: 'glass', transparency: 0.72, roughness: 0.08 });
      const thruster = b.addColor('#48c8ff', { materialType: 'emissive', emissive: 2.5 });
      const headlight = b.addColor('#fff0b5', { materialType: 'emissive', emissive: 2.3 });
      const tailLight = b.addColor('#ff3d47', { materialType: 'emissive', emissive: 2.1 });

      // Hover chassis & pods (grounded at Y=0 via landing skids, hover body starts at Y=2)
      b.fillBox(3, 0, 4, 4, 1, 21, hullDark);
      b.fillBox(11, 0, 4, 12, 1, 21, hullDark);
      // Lower chassis
      b.fillBox(2, 2, 2, 13, 4, 23, hullDark);
      // Side hover thruster pods
      for (const tz of [5, 19]) {
        b.fillBox(0, 2, tz, 1, 4, tz + 3, hullDark);
        b.fillBox(14, 2, tz, 15, 4, tz + 3, hullDark);
        b.fillBox(0, 1, tz + 1, 1, 1, tz + 2, thruster);
        b.fillBox(14, 1, tz + 1, 15, 1, tz + 2, thruster);
      }
      // Main cargo cabin
      b.fillBox(2, 5, 3, 13, 9, 22, hullLight);
      b.fillBox(3, 10, 5, 12, 10, 21, hullLight);
      // Accent stripe
      b.fillBox(2, 5, 3, 13, 5, 22, stripe);
      // Windshield & side windows
      b.fillBox(3, 6, 22, 12, 8, 22, glass);
      b.fillBox(2, 6, 17, 2, 8, 21, glass);
      b.fillBox(13, 6, 17, 13, 8, 21, glass);
      // Headlights & rear tail/thrusters
      b.fillBox(3, 3, 23, 5, 4, 23, headlight);
      b.fillBox(10, 3, 23, 12, 4, 23, headlight);
      b.fillBox(3, 5, 2, 4, 7, 2, tailLight);
      b.fillBox(11, 5, 2, 12, 7, 2, tailLight);
      b.fillBox(6, 3, 1, 9, 4, 2, thruster);
      return buildNode(id, 'Cyber Hover-Van', b);
    }
  }
}
