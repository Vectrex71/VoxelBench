/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AnimationClip, NodeKeyframe, PaletteColor, SceneNode, VoxelMaterialType } from '../types/voxel';
import { generateDefaultPalette, hexToRgb } from './palette';

export interface PresetSceneResult {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
}

interface CustomSwatch {
  idx: number;
  hex: string;
  materialType?: VoxelMaterialType;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  opacity?: number;
  ior?: number;
}

function buildCuratedPalette(swatches: CustomSwatch[]): PaletteColor[] {
  const palette = generateDefaultPalette();
  for (const sw of swatches) {
    const rgb = hexToRgb(sw.hex);
    const opacity = sw.opacity ?? 1.0;
    palette[sw.idx] = {
      r: rgb.r,
      g: rgb.g,
      b: rgb.b,
      a: Math.round(opacity * 255),
      hex: sw.hex,
      materialType: sw.materialType ?? 'diffuse',
      roughness: sw.roughness ?? 0.72,
      metalness: sw.metalness ?? 0.0,
      emissive: sw.emissive ?? 0.0,
      opacity,
      ior: sw.ior ?? 1.5,
    };
  }
  return palette;
}

/** Deterministic integer hash for authentic weathered voxel variation */
function hash3(x: number, y: number, z: number): number {
  let n = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) % 1000;
}

function createVoxelWriter(size: [number, number, number]) {
  const [W, H, D] = size;
  const WH = W * H;
  const voxels = new Uint8Array(W * H * D);

  const set = (x: number, y: number, z: number, color: number) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (ix < 0 || ix >= W || iy < 0 || iy >= H || iz < 0 || iz >= D) return;
    voxels[ix + iy * W + iz * WH] = color;
  };

  const get = (x: number, y: number, z: number): number => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (ix < 0 || ix >= W || iy < 0 || iy >= H || iz < 0 || iz >= D) return 0;
    return voxels[ix + iy * W + iz * WH];
  };

  const box = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: number | ((x: number, y: number, z: number) => number)
  ) => {
    const minX = Math.max(0, Math.min(x0, x1));
    const maxX = Math.min(W - 1, Math.max(x0, x1));
    const minY = Math.max(0, Math.min(y0, y1));
    const maxY = Math.min(H - 1, Math.max(y0, y1));
    const minZ = Math.max(0, Math.min(z0, z1));
    const maxZ = Math.min(D - 1, Math.max(z0, z1));
    for (let z = minZ; z <= maxZ; z++) {
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const c = typeof color === 'function' ? color(x, y, z) : color;
          voxels[x + y * W + z * WH] = c;
        }
      }
    }
  };

  const cylY = (
    cx: number,
    cz: number,
    y0: number,
    y1: number,
    rBottom: number,
    rTop: number,
    color: number | ((x: number, y: number, z: number, dist: number, rad: number) => number),
    hollowWall?: number
  ) => {
    const span = Math.max(1, y1 - y0);
    for (let y = y0; y <= y1; y++) {
      const t = (y - y0) / span;
      const rad = rBottom + (rTop - rBottom) * t;
      const rCeil = Math.ceil(rad + 1);
      for (let z = Math.floor(cz - rCeil); z <= Math.ceil(cz + rCeil); z++) {
        for (let x = Math.floor(cx - rCeil); x <= Math.ceil(cx + rCeil); x++) {
          const dist = Math.hypot(x - cx, z - cz);
          if (dist <= rad) {
            if (hollowWall !== undefined && dist < rad - hollowWall) continue;
            const c = typeof color === 'function' ? color(x, y, z, dist, rad) : color;
            set(x, y, z, c);
          }
        }
      }
    }
  };

  return { voxels, size, set, get, box, cylY };
}

function kf(
  time: number,
  position: [number, number, number],
  rotation: [number, number, number]
): NodeKeyframe {
  return {
    time,
    position: [...position] as [number, number, number],
    rotation: [...rotation] as [number, number, number],
  };
}

// ============================================================================
// 1. LIGHTHOUSE HARBOR DIORAMA (4x ULTRA-HD 256-SCALE EDITION)
// High-density 224x88x224 coastal island diorama where every former macro-voxel
// is sculpted into 4x4x4 multi-tone textured micro-voxels: running-bond ashlar
// masonry, weathered plank seams, staggered slate shingles, braced timber
// cottages with mullioned windows & shutters, 168-vx Fresnel lighthouse,
// organic 6-tone coastal pines, lacy cove water, and lapstrake harbor rowboat.
// Packed tightly to fit cleanly inside a single 512^3 GPU Path Tracer atlas.
// ============================================================================
export function createLighthouseHarborPreset(): PresetSceneResult {
  // Curated 62-material coastal palette (indices 150..211)
  const PLINTH_ABYSS = 150;
  const PLINTH_DARK = 151;
  const PLINTH_EDGE = 152;
  const PLINTH_TRIM = 153;

  const ROCK_SHADOW = 154;
  const ROCK_DEEP = 155;
  const ROCK_MID = 156;
  const ROCK_LIGHT = 157;
  const ROCK_WARM = 158;
  const ROCK_PALE = 159;
  const ROCK_MORTAR = 160;

  const COBBLE_DARK = 161;
  const COBBLE_MID = 162;
  const COBBLE_WARM = 163;
  const COBBLE_PALE = 164;

  const SAND_DEEP = 165;
  const SAND_WET = 166;
  const SAND_MID = 167;
  const SAND_LIGHT = 168;

  const WATER_ABYSS = 169;
  const WATER_DEEP = 170;
  const WATER_MID = 171;
  const WATER_SHALLOW = 172;
  const WATER_FOAM = 173;
  const WATER_CREST = 174;

  const WOOD_CHAR = 175;
  const WOOD_DARK = 176;
  const WOOD_UMBER = 177;
  const WOOD_MID = 178;
  const WOOD_HONEY = 179;
  const WOOD_LIGHT = 180;

  const SLATE_SHADOW = 181;
  const SLATE_DARK = 182;
  const SLATE_MID = 183;
  const SLATE_BLUE = 184;
  const SLATE_LIGHT = 185;
  const SLATE_MOSS = 186;

  const PLASTER_AGED = 187;
  const PLASTER_WARM = 188;
  const PLASTER_CREAM = 189;
  const PLASTER_BRIGHT = 190;

  const STRIPE_RED_DEEP = 191;
  const STRIPE_RED_DARK = 192;
  const STRIPE_RED = 193;
  const STRIPE_RED_BRIGHT = 194;

  const PINE_ABYSS = 195;
  const PINE_DARK = 196;
  const PINE_DEEP = 197;
  const PINE_MID = 198;
  const PINE_LIGHT = 199;
  const PINE_TIP = 200;

  const MOSS_DARK = 201;
  const MOSS_GREEN = 202;
  const MOSS_LIME = 203;
  const FLOWER_GOLD = 204;

  const IRON_DARK = 205;
  const IRON_MID = 206;
  const COPPER_PATINA = 207;
  const BRASS_DARK = 208;
  const BRASS_METAL = 209;
  const ROPE_TAN = 210;
  const SAIL_CREAM = 211;
  const SAIL_SHADE = 212;

  const GLASS_CLEAR = 213;
  const GLASS_TINT = 214;
  const GLASS_WARM = 215;
  const GLOW_ORANGE = 216;
  const GLOW_AMBER = 217;
  const GLOW_CORE = 218;

  const palette = buildCuratedPalette([
    { idx: PLINTH_ABYSS, hex: '#14171d', roughness: 0.88 },
    { idx: PLINTH_DARK, hex: '#1d222b', roughness: 0.84 },
    { idx: PLINTH_EDGE, hex: '#2a313d', roughness: 0.78 },
    { idx: PLINTH_TRIM, hex: '#394252', roughness: 0.72 },

    { idx: ROCK_SHADOW, hex: '#373c44', roughness: 0.93 },
    { idx: ROCK_DEEP, hex: '#494f58', roughness: 0.91 },
    { idx: ROCK_MID, hex: '#616770', roughness: 0.89 },
    { idx: ROCK_LIGHT, hex: '#7c8188', roughness: 0.86 },
    { idx: ROCK_WARM, hex: '#948f84', roughness: 0.85 },
    { idx: ROCK_PALE, hex: '#ada79a', roughness: 0.84 },
    { idx: ROCK_MORTAR, hex: '#43464b', roughness: 0.94 },

    { idx: COBBLE_DARK, hex: '#54585f', roughness: 0.88 },
    { idx: COBBLE_MID, hex: '#6f7276', roughness: 0.85 },
    { idx: COBBLE_WARM, hex: '#8b857a', roughness: 0.84 },
    { idx: COBBLE_PALE, hex: '#a59e90', roughness: 0.82 },

    { idx: SAND_DEEP, hex: '#7c6d51', roughness: 0.86 },
    { idx: SAND_WET, hex: '#9e8b66', roughness: 0.84 },
    { idx: SAND_MID, hex: '#b9a47c', roughness: 0.90 },
    { idx: SAND_LIGHT, hex: '#d2be96', roughness: 0.92 },

    { idx: WATER_ABYSS, hex: '#0d6d6b', materialType: 'water', roughness: 0.06, opacity: 0.68, ior: 1.33 },
    { idx: WATER_DEEP, hex: '#18928c', materialType: 'water', roughness: 0.06, opacity: 0.62, ior: 1.33 },
    { idx: WATER_MID, hex: '#28b3aa', materialType: 'water', roughness: 0.05, opacity: 0.56, ior: 1.33 },
    { idx: WATER_SHALLOW, hex: '#46d3c7', materialType: 'water', roughness: 0.05, opacity: 0.48, ior: 1.33 },
    { idx: WATER_FOAM, hex: '#bceee9', materialType: 'water', roughness: 0.14, opacity: 0.74, ior: 1.33 },
    { idx: WATER_CREST, hex: '#e2faf7', materialType: 'water', roughness: 0.16, opacity: 0.82, ior: 1.33 },

    { idx: WOOD_CHAR, hex: '#291c13', roughness: 0.90 },
    { idx: WOOD_DARK, hex: '#3d2a1d', roughness: 0.86 },
    { idx: WOOD_UMBER, hex: '#513724', roughness: 0.85 },
    { idx: WOOD_MID, hex: '#684730', roughness: 0.83 },
    { idx: WOOD_HONEY, hex: '#7d573a', roughness: 0.81 },
    { idx: WOOD_LIGHT, hex: '#966d4b', roughness: 0.80 },

    { idx: SLATE_SHADOW, hex: '#1c232e', roughness: 0.78 },
    { idx: SLATE_DARK, hex: '#26303f', roughness: 0.76 },
    { idx: SLATE_MID, hex: '#344155', roughness: 0.74 },
    { idx: SLATE_BLUE, hex: '#415169', roughness: 0.72 },
    { idx: SLATE_LIGHT, hex: '#54647c', roughness: 0.70 },
    { idx: SLATE_MOSS, hex: '#3e534a', roughness: 0.84 },

    { idx: PLASTER_AGED, hex: '#c7c1b4', roughness: 0.82 },
    { idx: PLASTER_WARM, hex: '#d7d1c4', roughness: 0.80 },
    { idx: PLASTER_CREAM, hex: '#e5e1d7', roughness: 0.78 },
    { idx: PLASTER_BRIGHT, hex: '#f1eee6', roughness: 0.76 },

    { idx: STRIPE_RED_DEEP, hex: '#721c1b', roughness: 0.78 },
    { idx: STRIPE_RED_DARK, hex: '#8b2322', roughness: 0.75 },
    { idx: STRIPE_RED, hex: '#ab2e2c', roughness: 0.72 },
    { idx: STRIPE_RED_BRIGHT, hex: '#c23d39', roughness: 0.70 },

    { idx: PINE_ABYSS, hex: '#132a18', roughness: 0.90 },
    { idx: PINE_DARK, hex: '#1c3b22', roughness: 0.88 },
    { idx: PINE_DEEP, hex: '#254a2b', roughness: 0.86 },
    { idx: PINE_MID, hex: '#2f5d34', roughness: 0.84 },
    { idx: PINE_LIGHT, hex: '#417542', roughness: 0.82 },
    { idx: PINE_TIP, hex: '#578c4f', roughness: 0.80 },

    { idx: MOSS_DARK, hex: '#3b5c2c', roughness: 0.90 },
    { idx: MOSS_GREEN, hex: '#507938', roughness: 0.88 },
    { idx: MOSS_LIME, hex: '#699446', roughness: 0.85 },
    { idx: FLOWER_GOLD, hex: '#d8b24c', roughness: 0.82 },

    { idx: IRON_DARK, hex: '#20242b', materialType: 'metal', roughness: 0.44, metalness: 0.86 },
    { idx: IRON_MID, hex: '#383e48', materialType: 'metal', roughness: 0.38, metalness: 0.84 },
    { idx: COPPER_PATINA, hex: '#457b70', materialType: 'metal', roughness: 0.48, metalness: 0.58 },
    { idx: BRASS_DARK, hex: '#9b7734', materialType: 'metal', roughness: 0.30, metalness: 0.88 },
    { idx: BRASS_METAL, hex: '#d2a852', materialType: 'metal', roughness: 0.24, metalness: 0.92 },
    { idx: ROPE_TAN, hex: '#b69767', roughness: 0.92 },
    { idx: SAIL_CREAM, hex: '#e9e1cf', roughness: 0.88 },
    { idx: SAIL_SHADE, hex: '#cdc2ab', roughness: 0.90 },

    { idx: GLASS_CLEAR, hex: '#dceeff', materialType: 'glass', roughness: 0.05, opacity: 0.30, ior: 1.52 },
    { idx: GLASS_TINT, hex: '#b4d6ea', materialType: 'glass', roughness: 0.06, opacity: 0.38, ior: 1.52 },
    { idx: GLASS_WARM, hex: '#f8c872', materialType: 'glass', roughness: 0.08, opacity: 0.44, ior: 1.52 },
    { idx: GLOW_ORANGE, hex: '#f28b30', materialType: 'emissive', roughness: 0.28, emissive: 1.85 },
    { idx: GLOW_AMBER, hex: '#ffbc56', materialType: 'emissive', roughness: 0.24, emissive: 2.35 },
    { idx: GLOW_CORE, hex: '#fff2c4', materialType: 'emissive', roughness: 0.16, emissive: 3.35 },
  ]);

  // --- 4x Micro-Voxel Procedural Texture Shaders ---
  // Every 4x4 macro block breaks into richly variegated individual micro-voxels!

  /** Geological coastal granite cliff strata with per-voxel grain & crevices */
  const cliffStoneTex = (x: number, y: number, z: number): number => {
    const strata = Math.floor((y + Math.sin(x * 0.06 + z * 0.05) * 3.0) / 4);
    const strataH = hash3(strata, 7, 13);
    const micro = hash3(x, y, z);
    const blockH = hash3(x >> 2, y >> 2, z >> 2);
    // Subtle dark horizontal strata seam
    if ((y + ((blockH >> 5) & 3)) % 7 === 0 && micro < 340) return ROCK_SHADOW;
    const score = (strataH * 0.3 + blockH * 0.3 + micro * 0.4) | 0;
    if (score < 165) return ROCK_SHADOW;
    if (score < 355) return ROCK_DEEP;
    if (score < 585) return ROCK_MID;
    if (score < 775) return ROCK_LIGHT;
    if (score < 915) return ROCK_WARM;
    return ROCK_PALE;
  };

  /** Running-bond ashlar masonry (4-vx courses, staggered 8-vx blocks + micro speckles) */
  const ashlarTex = (x: number, y: number, z: number): number => {
    const course = Math.floor(y / 4);
    const inRow = ((y % 4) + 4) % 4;
    const coord = x + z;
    const shifted = coord + (course & 1) * 4;
    const inBlock = ((shifted % 8) + 8) % 8;
    const micro = hash3(x, y, z);
    // Subtle weathered mortar joint lines
    if (inRow === 0 && micro < 580) return ROCK_MORTAR;
    if (inBlock === 0 && micro < 520) return ROCK_MORTAR;
    const blockTone = hash3(shifted >> 3, course, (x - z) >> 3);
    const blend = (blockTone * 0.62 + micro * 0.38) | 0;
    if (blend < 170) return ROCK_DEEP;
    if (blend < 430) return ROCK_MID;
    if (blend < 690) return ROCK_LIGHT;
    if (blend < 880) return ROCK_WARM;
    return ROCK_PALE;
  };

  /** Staggered courtyard cobblestone pavers with dark joints & 4-shade micro grain */
  const cobbleTex = (x: number, y: number, z: number): number => {
    const row = Math.floor(z / 3);
    const rz = ((z % 3) + 3) % 3;
    const sx = x + (row & 1) * 2;
    const rx = ((sx % 4) + 4) % 4;
    const micro = hash3(x, y, z);
    if ((rz === 0 || rx === 0) && micro < 720) return ROCK_MORTAR;
    const stoneH = hash3(sx >> 2, 19, row);
    const mix = (stoneH * 0.65 + micro * 0.35) | 0;
    if (mix < 240) return COBBLE_DARK;
    if (mix < 540) return COBBLE_MID;
    if (mix < 810) return COBBLE_WARM;
    return COBBLE_PALE;
  };

  /** Weathered timber planks (3-vx wide planks along chosen axis with grain & seams) */
  const plankTex = (x: number, y: number, z: number, axis: 'x' | 'z' | 'y' = 'x'): number => {
    const cross = axis === 'x' ? z : axis === 'z' ? x : x + z;
    const along = axis === 'x' ? x : axis === 'z' ? z : y;
    const plankId = Math.floor(cross / 3);
    const inPlank = ((cross % 3) + 3) % 3;
    const micro = hash3(x, y, z);
    // Plank gap seam + occasional dark iron nail head
    if (inPlank === 0 && micro < 620) return WOOD_CHAR;
    if (inPlank === 1 && ((along + plankId * 5) & 15) === 0 && micro < 350) return IRON_DARK;
    const plankTone = hash3(plankId, y >> 1, along >> 3);
    const grain = hash3(along >> 1, plankId * 3, y);
    const v = (plankTone * 0.55 + grain * 0.25 + micro * 0.20) | 0;
    if (v < 180) return WOOD_DARK;
    if (v < 400) return WOOD_UMBER;
    if (v < 650) return WOOD_MID;
    if (v < 850) return WOOD_HONEY;
    return WOOD_LIGHT;
  };

  /** Heavy structural timber beam grain */
  const beamTex = (x: number, y: number, z: number): number => {
    const h = hash3(x, y, z);
    if (h < 220) return WOOD_CHAR;
    if (h < 760) return WOOD_DARK;
    return WOOD_UMBER;
  };

  /** Staggered dark slate roof shingles with blue highlights & faint moss */
  const slateShingleTex = (x: number, y: number, z: number): number => {
    const course = y >> 1;
    const tile = ((x + z) + (course & 1) * 2) >> 2;
    const micro = hash3(x, y, z);
    const tileH = hash3(tile, course, (x - z) >> 2);
    // Shingle shadow line on odd course edges
    if ((y & 1) === 0 && micro < 340) return SLATE_SHADOW;
    if (tileH > 955 && micro < 520) return SLATE_MOSS;
    const v = (tileH * 0.6 + micro * 0.4) | 0;
    if (v < 210) return SLATE_SHADOW;
    if (v < 470) return SLATE_DARK;
    if (v < 730) return SLATE_MID;
    if (v < 900) return SLATE_BLUE;
    return SLATE_LIGHT;
  };

  /** Mottled coastal lime plaster (weathers darker near bottom & seams) */
  const plasterTex = (x: number, y: number, z: number, stainBias = 0): number => {
    const patch = hash3(x >> 2, y >> 2, z >> 2);
    const micro = hash3(x, y, z);
    const v = Math.max(0, Math.min(999, ((patch * 0.55 + micro * 0.45) | 0) - stainBias));
    if (v < 230) return PLASTER_AGED;
    if (v < 540) return PLASTER_WARM;
    if (v < 840) return PLASTER_CREAM;
    return PLASTER_BRIGHT;
  };

  /** Weathered painted crimson masonry band on lighthouse */
  const redBandTex = (x: number, y: number, z: number): number => {
    const course = Math.floor(y / 3);
    const inRow = ((y % 3) + 3) % 3;
    const brick = ((x + z) + (course & 1) * 3) >> 2;
    const micro = hash3(x, y, z);
    if (inRow === 0 && micro < 320) return STRIPE_RED_DEEP;
    const bH = hash3(brick, course, (x - z) >> 2);
    const v = (bH * 0.55 + micro * 0.45) | 0;
    if (v < 190) return STRIPE_RED_DEEP;
    if (v < 450) return STRIPE_RED_DARK;
    if (v < 820) return STRIPE_RED;
    return STRIPE_RED_BRIGHT;
  };

  /** Weathered mossy cliff turf with occasional coastal golden heather */
  const mossTurfTex = (x: number, y: number, z: number): number => {
    const clump = hash3(x >> 2, y >> 1, z >> 2);
    const micro = hash3(x, y, z);
    if (clump > 925 && micro > 870) return FLOWER_GOLD;
    const v = (clump * 0.55 + micro * 0.45) | 0;
    if (v < 160) return ROCK_MID;
    if (v < 390) return MOSS_DARK;
    if (v < 740) return MOSS_GREEN;
    return MOSS_LIME;
  };

  // ==========================================================================
  // NODE 1: Coastal Plinth, Cliffs, Seabed & Terrace (224 x 88 x 224)
  // ==========================================================================
  const base = createVoxelWriter([224, 88, 224]);
  const [BW, BH] = base.size;
  const BWH = BW * BH;
  const baseVox = base.voxels;

  // Stepped 3-tier chiseled basalt plinth (Y=0..7)
  for (let z = 0; z < 224; z++) {
    const zBase = z * BWH;
    for (let x = 0; x < 224; x++) {
      const edgeDist = Math.min(x, 223 - x, z, 223 - z);
      // Lower skirt Y=0..3
      for (let y = 0; y <= 3; y++) {
        const h = hash3(x, y, z);
        let col = PLINTH_DARK;
        if (edgeDist === 0) {
          col = y === 2 ? PLINTH_ABYSS : h < 300 ? PLINTH_DARK : PLINTH_EDGE;
        } else if (edgeDist === 1 && y === 3) {
          col = PLINTH_TRIM;
        } else {
          col = h < 350 ? PLINTH_ABYSS : PLINTH_DARK;
        }
        baseVox[x + y * BW + zBase] = col;
      }
      // Beveled upper lip Y=4..7 (inset 4 voxels from edge)
      if (edgeDist >= 4) {
        for (let y = 4; y <= 7; y++) {
          const h = hash3(x, y, z);
          let col = PLINTH_EDGE;
          if (edgeDist === 4 && y === 7) col = PLINTH_TRIM;
          else if (edgeDist === 4) col = h < 400 ? PLINTH_DARK : PLINTH_EDGE;
          else if (edgeDist === 5 && y === 7) col = h < 450 ? PLINTH_EDGE : PLINTH_TRIM;
          else col = h < 500 ? PLINTH_DARK : PLINTH_EDGE;
          baseVox[x + y * BW + zBase] = col;
        }
      }
    }
  }

  // Sculpted 224x224 rocky coastal island headland, sandy cove seabed & flat terraces
  const terrainHeightMap = new Uint8Array(224 * 224);
  for (let z = 8; z <= 215; z++) {
    const mz = z * 0.25;
    const zBase = z * BWH;
    for (let x = 8; x <= 215; x++) {
      const mx = x * 0.25;

      // Macro silhouette matches the beloved original island + high-freq 4x rock crags
      const macroNoise =
        Math.sin(mx * 0.21) * Math.cos(mz * 0.19) * 2.2 +
        Math.sin((mx + mz) * 0.37) * 1.1;
      const cragNoise =
        Math.sin(x * 0.16) * Math.cos(z * 0.14) * 1.6 +
        Math.cos((x - z) * 0.27) * 0.9;

      const distCove = Math.hypot((mx - 26) * 0.92, (mz - 47) * 1.15);
      const distHeadland = Math.hypot(mx - 42, mz - 20);
      const distLeftBluff = Math.hypot(mx - 10, mz - 32);

      let terrainH = 8; // seabed floor

      if (distCove > 19.5 + macroNoise * 0.65) {
        terrainH = 44 + Math.round(cragNoise * 0.8);
        if (mz < 28) terrainH = 52 + Math.round(cragNoise * 0.7);
        if (mz < 14) terrainH = 60 + Math.round(Math.max(0, macroNoise * 4.0) + cragNoise * 1.1);
        if (distHeadland < 11.5) terrainH = 56 + Math.round(cragNoise * 0.5);
        if (distLeftBluff < 9.5) terrainH = 44 + Math.round(Math.max(0, macroNoise * 3.2) + cragNoise);
        const edgeDist = Math.min(mx - 2, 53 - mx, mz - 2, 53 - mz);
        if (edgeDist < 4) {
          terrainH = Math.min(
            terrainH,
            Math.round(28 + edgeDist * 8 + macroNoise * 2.4 + cragNoise * 0.9)
          );
        }
      } else if (distCove > 15.2 + macroNoise * 0.5) {
        // Steep craggy coastal shoreline with boulders
        const t = (distCove - (15.2 + macroNoise * 0.5)) / 4.3;
        terrainH = Math.max(10, Math.round(11 + t * 31 + cragNoise * 1.4));
      } else {
        // Rippled sandy cove floor + occasional underwater boulders
        const ripple = Math.round(Math.sin(x * 0.18 + z * 0.11) * 0.8 + 0.8);
        const boulder = hash3(x >> 2, 3, z >> 2) > 955 ? 5 : hash3(x >> 2, 2, z >> 2) > 895 ? 2 : 0;
        terrainH = 8 + ripple + boulder;
      }

      // Flatten main cottage courtyard plateau (X=40..139, Z=48..131) cleanly at Y=48
      if (x >= 40 && x <= 139 && z >= 48 && z <= 131) {
        terrainH = 48;
      }
      // Flatten lighthouse cliff plateau (X=144..199, Z=48..115) cleanly at Y=56
      if (x >= 144 && x <= 199 && z >= 48 && z <= 115) {
        terrainH = 56;
      }
      // Flatten harbor pier entry quay (X=60..151, Z=132..155) cleanly at Y=28
      if (x >= 60 && x <= 151 && z >= 132 && z <= 155) {
        terrainH = 28;
      }

      terrainH = Math.max(8, Math.min(85, terrainH));
      terrainHeightMap[x + z * 224] = terrainH;

      const inCourtyard = x >= 44 && x <= 141 && z >= 52 && z <= 131;
      const inLhPlaza = x >= 148 && x <= 195 && z >= 52 && z <= 111 && Math.hypot(x - 168, z - 80) <= 26;
      const inQuay = x >= 60 && x <= 151 && z >= 132 && z <= 155;

      for (let y = 8; y <= terrainH; y++) {
        let col: number;
        if (terrainH <= 18) {
          // Seabed sand ripples & dark submerged cobbles
          const h = hash3(x, y, z);
          if (y <= 9) {
            col = h < 220 ? SAND_MID : SAND_LIGHT;
          } else if (y === terrainH && terrainH <= 13) {
            col = h < 300 ? SAND_WET : h < 720 ? SAND_MID : SAND_LIGHT;
          } else {
            col = h < 340 ? SAND_DEEP : h < 660 ? ROCK_SHADOW : ROCK_DEEP;
          }
        } else if (y >= terrainH - 1 && terrainH >= 42 && z < 136) {
          if (inCourtyard || inLhPlaza) {
            col = y === terrainH ? cobbleTex(x, y, z) : ROCK_DEEP;
          } else {
            col = y === terrainH ? mossTurfTex(x, y, z) : hash3(x, y, z) < 500 ? MOSS_DARK : cliffStoneTex(x, y, z);
          }
        } else if (y === terrainH && inQuay) {
          col = cobbleTex(x, y, z);
        } else if (y <= 26 && terrainH > 20) {
          // Wet dark tidal zone right along waterline
          const h = hash3(x, y, z);
          col = y <= 24 ? (h < 580 ? ROCK_SHADOW : ROCK_DEEP) : (h < 380 ? ROCK_DEEP : cliffStoneTex(x, y, z));
        } else {
          col = cliffStoneTex(x, y, z);
        }
        baseVox[x + y * BW + zBase] = col;
      }
    }
  }

  // Carved masonry retaining wall facing the quay (X=60..151, Z=130..133, Y=29..48)
  base.box(60, 29, 130, 151, 48, 133, ashlarTex);
  // Three recessed vaulted stone cargo arches tucked beneath the courtyard!
  for (const archCx of [97, 106, 115]) {
    for (let dy = 0; dy <= 12; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const isArchVoid = dy < 8 || Math.hypot(dx, dy - 8) <= 3.1;
        if (isArchVoid) {
          base.box(archCx + dx, 29 + dy, 131, archCx + dx, 29 + dy, 133, 0);
          base.set(archCx + dx, 29 + dy, 130, ROCK_SHADOW);
        } else if (Math.hypot(dx, dy - 8) <= 4.3 && dy >= 7) {
          // Dressed stone voussoir arch ring
          base.set(archCx + dx, 29 + dy, 133, (dx + dy) % 2 === 0 ? ROCK_WARM : ROCK_PALE);
        }
      }
    }
  }

  // Twin 20-step stone harbor staircases connecting Courtyard (Y=48, Z=132) -> Quay (Y=28, Z=152)
  for (let step = 0; step < 20; step++) {
    const sy = 48 - step;
    const sz = 132 + step;
    // Left grand staircase (X=68..87)
    base.box(68, 28, sz, 87, sy, sz, (x, y, z) =>
      y === sy ? cobbleTex(x, y, z) : ashlarTex(x, y, z)
    );
    // Stepped stone cheek parapets + light capstones
    base.box(65, 28, sz, 67, sy + 3, sz, ashlarTex);
    base.box(65, sy + 4, sz, 67, sy + 4, sz, (x, y, z) => (hash3(x, y, z) < 500 ? ROCK_WARM : ROCK_PALE));
    base.box(88, 28, sz, 90, sy + 3, sz, ashlarTex);
    base.box(88, sy + 4, sz, 90, sy + 4, sz, (x, y, z) => (hash3(x, y, z) < 500 ? ROCK_WARM : ROCK_PALE));

    // Right grand staircase (X=120..139)
    base.box(120, 28, sz, 139, sy, sz, (x, y, z) =>
      y === sy ? cobbleTex(x, y, z) : ashlarTex(x, y, z)
    );
    base.box(117, 28, sz, 119, sy + 3, sz, ashlarTex);
    base.box(117, sy + 4, sz, 119, sy + 4, sz, (x, y, z) => (hash3(x, y, z) < 500 ? ROCK_WARM : ROCK_PALE));
    base.box(140, 28, sz, 142, sy + 3, sz, ashlarTex);
    base.box(140, sy + 4, sz, 142, sy + 4, sz, (x, y, z) => (hash3(x, y, z) < 500 ? ROCK_WARM : ROCK_PALE));
  }

  // Ornate stone courtyard balustrade between staircases (X=91..116, Z=128..130, Y=49..54)
  base.box(91, 49, 129, 116, 49, 130, ROCK_LIGHT);
  for (let bx = 92; bx <= 115; bx += 4) {
    base.box(bx, 50, 129, bx + 1, 53, 130, ashlarTex);
  }
  base.box(90, 54, 128, 117, 54, 131, (x, y, z) => (hash3(x, y, z) < 520 ? ROCK_WARM : ROCK_PALE));

  // Stone stairway from courtyard (Y=48) up to Lighthouse headland plateau (Y=56)
  for (let s = 0; s < 8; s++) {
    const sx = 138 + s;
    const sy = 49 + s;
    base.box(sx, 48, 88, sx, sy, 103, (x, y, z) =>
      y === sy ? cobbleTex(x, y, z) : ashlarTex(x, y, z)
    );
    base.box(sx, sy + 1, 86, sx, sy + 3, 87, ashlarTex);
    base.box(sx, sy + 1, 104, sx, sy + 3, 105, ashlarTex);
  }

  // ==========================================================================
  // NODE 2: Harbor Water, Timber Pier, Pilings & Cargo Props (224 x 56 x 224)
  // ==========================================================================
  const harbor = createVoxelWriter([224, 56, 224]);
  const [HW, HH] = harbor.size;
  const HWH = HW * HH;
  const harborVox = harbor.voxels;

  // Translucent multi-tone turquoise cove water (Y=10..24) with depth shading & lacy seafoam
  for (let z = 8; z <= 215; z++) {
    const zBaseH = z * HWH;
    const zBaseB = z * BWH;
    for (let x = 8; x <= 215; x++) {
      const th = terrainHeightMap[x + z * 224];
      if (th >= 24) continue;

      // Measure shoreline proximity at 1..4 voxel radii for smooth coastal foam bands
      let shoreDist = 9;
      for (let r = 1; r <= 5; r++) {
        const hitShore =
          (x + r < 224 && terrainHeightMap[x + r + z * 224] >= 24) ||
          (x - r >= 0 && terrainHeightMap[x - r + z * 224] >= 24) ||
          (z + r < 224 && terrainHeightMap[x + (z + r) * 224] >= 24) ||
          (z - r >= 0 && terrainHeightMap[x + (z - r) * 224] >= 24);
        if (hitShore) {
          shoreDist = r;
          break;
        }
      }

      const wave = Math.sin(x * 0.14 + z * 0.19) * 0.5 + Math.cos(x * 0.09 - z * 0.22) * 0.5;
      const startY = Math.max(10, th + 1);
      for (let y = startY; y <= 24; y++) {
        if (baseVox[x + y * BW + zBaseB] !== 0) continue;
        const h = hash3(x, y, z);
        let col: number;
        if (y === 24) {
          // Surface ripples, lacy seafoam collar & crystal crests
          if (shoreDist <= 2 && h < 740) {
            col = h < 280 ? WATER_CREST : WATER_FOAM;
          } else if (shoreDist <= 4 && h < 340 + wave * 180) {
            col = WATER_FOAM;
          } else if (wave > 0.58 && h < 420) {
            col = WATER_SHALLOW;
          } else if (th > 12 || shoreDist <= 6) {
            col = h < 520 ? WATER_SHALLOW : WATER_MID;
          } else {
            col = h < 340 ? WATER_MID : h < 820 ? WATER_DEEP : WATER_ABYSS;
          }
        } else if (y >= 21) {
          col = shoreDist <= 4 || th > 13 ? WATER_SHALLOW : h < 460 ? WATER_MID : WATER_DEEP;
        } else if (y >= 16) {
          col = h < 380 ? WATER_MID : WATER_DEEP;
        } else {
          col = h < 450 ? WATER_DEEP : WATER_ABYSS;
        }
        harborVox[x + y * HW + zBaseH] = col;
      }
    }
  }

  // Timber Harbor Dock: cross-joists at Y=26..27, planked boardwalk deck at Y=28..29
  // Main waterfront boardwalk (X=56..155, Z=152..167)
  harbor.box(57, 26, 153, 154, 27, 166, (x, y, z) =>
    z === 154 || z === 160 || z === 165 || x % 12 === 0 ? beamTex(x, y, z) : 0
  );
  harbor.box(56, 28, 152, 155, 29, 167, (x, y, z) => plankTex(x, y, z, 'x'));
  // Left finger pier (X=64..83, Z=168..191)
  harbor.box(65, 26, 168, 82, 27, 190, (x, y, z) =>
    x === 66 || x === 74 || x === 81 || z % 10 === 0 ? beamTex(x, y, z) : 0
  );
  harbor.box(64, 28, 168, 83, 29, 191, (x, y, z) => plankTex(x, y, z, 'z'));
  // Right finger pier (X=124..147, Z=168..187)
  harbor.box(125, 26, 168, 146, 27, 186, (x, y, z) =>
    x === 126 || x === 136 || x === 145 || z % 10 === 0 ? beamTex(x, y, z) : 0
  );
  harbor.box(124, 28, 168, 147, 29, 187, (x, y, z) => plankTex(x, y, z, 'z'));

  // Heavy cylindrical timber pilings (3x3) with rope wraps & weathered caps
  const pilings: [number, number][] = [
    [59, 166], [82, 166], [105, 166], [125, 166], [151, 166],
    [65, 189], [82, 189], [125, 185], [146, 185],
    [65, 178], [82, 178], [125, 176], [146, 176],
  ];
  for (const [px, pz] of pilings) {
    harbor.box(px - 1, 8, pz - 1, px + 1, 34, pz + 1, (x, y, z) => {
      if (Math.abs(x - px) === 1 && Math.abs(z - pz) === 1) return 0; // rounded piling
      if (y === 34) return WOOD_LIGHT;
      if (y >= 31 && y <= 32) return ROPE_TAN; // coiled mooring line
      if (y <= 24) return WOOD_CHAR; // wet waterline timber
      return beamTex(x, y, z);
    });
  }

  // Helper: Braced wooden cargo crate (with darker corner frames & lighter plank panels)
  const addCrate = (x0: number, y0: number, z0: number, sz: number) => {
    const x1 = x0 + sz - 1;
    const y1 = y0 + sz - 1;
    const z1 = z0 + sz - 1;
    harbor.box(x0, y0, z0, x1, y1, z1, (x, y, z) => {
      const onEdge =
        (x === x0 || x === x1 ? 1 : 0) +
        (y === y0 || y === y1 ? 1 : 0) +
        (z === z0 || z === z1 ? 1 : 0);
      if (onEdge >= 2) return beamTex(x, y, z);
      // Diagonal brace across crate faces
      if ((x === x0 || x === x1) && Math.abs((y - y0) - (z - z0)) <= 0) return WOOD_UMBER;
      if ((z === z0 || z === z1) && Math.abs((y - y0) - (x - x0)) <= 0) return WOOD_UMBER;
      return plankTex(x, y, z, 'x');
    });
  };

  // Helper: Coopered wooden barrel with dual iron hoops
  const addBarrel = (cx: number, y0: number, cz: number, h: number) => {
    for (let dy = 0; dy < h; dy++) {
      const bulge = dy >= 2 && dy <= h - 3 ? 2.4 : 2.0;
      const isHoop = dy === 2 || dy === h - 3;
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          const d = Math.hypot(dx, dz);
          if (d <= bulge) {
            if (dy === h - 1 && d <= 1.5) {
              harbor.set(cx + dx, y0 + dy, cz + dz, WOOD_DARK);
            } else if (isHoop && d >= bulge - 0.85) {
              harbor.set(cx + dx, y0 + dy, cz + dz, IRON_DARK);
            } else {
              harbor.set(cx + dx, y0 + dy, cz + dz, plankTex(cx + dx, y0 + dy, cz + dz, 'y'));
            }
          }
        }
      }
    }
  };

  // Stacked cargo crates, barrels & coiled ropes along quay and pier
  addCrate(92, 30, 141, 10);
  addCrate(103, 30, 144, 8);
  addCrate(95, 40, 143, 7);
  addBarrel(113, 30, 146, 9);
  addBarrel(119, 30, 148, 9);
  addCrate(61, 30, 155, 8);
  addBarrel(71, 30, 157, 8);
  addBarrel(136, 30, 156, 8);
  addCrate(129, 30, 173, 6);

  // Ornate wrought-iron harbor pier lantern on right finger pier (X=145, Z=169)
  harbor.box(144, 30, 168, 146, 33, 170, IRON_DARK); // cast-iron pedestal base
  harbor.box(145, 34, 169, 145, 46, 169, IRON_MID);  // fluted post
  harbor.box(144, 46, 168, 146, 46, 170, IRON_DARK); // lantern collar
  harbor.box(144, 47, 168, 146, 51, 170, (x, y, z) => {
    const corner = (x === 144 || x === 146) && (z === 168 || z === 170);
    if (corner) return IRON_DARK;
    if (x === 145 && z === 169) return y === 49 ? GLOW_CORE : GLOW_AMBER;
    return GLASS_WARM;
  });
  harbor.box(144, 52, 168, 146, 52, 170, IRON_DARK);
  harbor.set(145, 53, 169, BRASS_METAL);

  // ==========================================================================
  // NODE 3: Timber-Framed Harbor Cottages & Courtyard Lanterns (120 x 88 x 104)
  // Positioned onto courtyard plateau at world [-76, 48, -76]
  // ==========================================================================
  const cottages = createVoxelWriter([120, 88, 104]);

  const buildDetailedCottage = (
    x0: number,
    z0: number,
    w: number,
    d: number,
    wallH: number,
    roofAxis: 'x' | 'z'
  ) => {
    const x1 = x0 + w - 1;
    const z1 = z0 + d - 1;
    const midY = Math.floor(wallH * 0.48);

    // 1. Hollow walls: dressed stone foundation + half-timber frame + diagonal braces + mottled plaster
    for (let y = 0; y < wallH; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const distX = Math.min(x - x0, x1 - x);
          const distZ = Math.min(z - z0, z1 - z);
          if (distX > 1 && distZ > 1) continue; // 2-voxel thick walls for recessed window depth!

          const isOuter = distX === 0 || distZ === 0;
          if (!isOuter) {
            // Solid dark interior backing wall
            cottages.set(x, y, z, WOOD_CHAR);
            continue;
          }

          const onXFace = distX === 0;
          const onZFace = distZ === 0;
          const isCornerQuoin = distX <= 1 && distZ <= 1;

          // Stone foundation base (Y=0..7)
          if (y <= 7) {
            if (isCornerQuoin) {
              cottages.set(x, y, z, (y >> 1) % 2 === 0 ? ROCK_WARM : ROCK_LIGHT);
            } else {
              cottages.set(x, y, z, ashlarTex(x, y, z));
            }
            continue;
          }

          // Half-timber structural beams (2-vx wide posts & stringers)
          const isHorizBeam =
            y === 8 || y === 9 ||
            y === midY || y === midY + 1 ||
            y >= wallH - 2;
          const postPhaseX = (x - x0) % 14;
          const postPhaseZ = (z - z0) % 14;
          const isVertPost =
            isCornerQuoin ||
            (onZFace && (postPhaseX <= 1 || x >= x1 - 1)) ||
            (onXFace && (postPhaseZ <= 1 || z >= z1 - 1));

          // Diagonal medieval knee-braces in upper timber bays!
          const bayY = y > midY ? y - midY : y - 8;
          const diagZ = onZFace && bayY >= 2 && bayY <= 8 && (
            Math.abs(postPhaseX - bayY) <= 0 ||
            Math.abs((14 - postPhaseX) - bayY) <= 0
          );
          const diagX = onXFace && bayY >= 2 && bayY <= 8 && (
            Math.abs(postPhaseZ - bayY) <= 0 ||
            Math.abs((14 - postPhaseZ) - bayY) <= 0
          );

          if (isHorizBeam || isVertPost) {
            cottages.set(x, y, z, beamTex(x, y, z));
          } else if (diagZ || diagX) {
            cottages.set(x, y, z, WOOD_UMBER);
          } else if (y < midY) {
            // Lower story weathered vertical timber cladding + plaster blend
            cottages.set(x, y, z, plankTex(x, y, z, 'y'));
          } else {
            // Upper story lime plaster with subtle weather staining near eaves & stringer
            const stain = y < midY + 5 || y > wallH - 5 ? 180 : 0;
            cottages.set(x, y, z, plasterTex(x, y, z, stain));
          }
        }
      }
    }

    // 2. Recessed multi-pane mullioned windows with sills, shutters & warm amber glow!
    const addWindowZ = (wx: number, wy: number, zFace: number, zIn: number) => {
      // Stone/wood protruding sill (1-vx proud of facade)
      const zOut = zFace + (zFace > zIn ? 1 : -1);
      cottages.box(wx - 1, wy - 1, zOut, wx + 6, wy - 1, zFace, ROCK_WARM);
      cottages.box(wx - 1, wy + 7, zOut, wx + 6, wy + 7, zFace, beamTex);
      // Hinged timber shutters flanking both sides
      cottages.box(wx - 3, wy, zOut, wx - 1, wy + 6, zOut, (x, y, z) =>
        (y - wy) % 2 === 0 ? WOOD_UMBER : WOOD_MID
      );
      cottages.box(wx + 6, wy, zOut, wx + 8, wy + 6, zOut, (x, y, z) =>
        (y - wy) % 2 === 0 ? WOOD_UMBER : WOOD_MID
      );
      // Recessed window opening + wooden cross mullions + glowing amber interior
      for (let dy = 0; dy <= 6; dy++) {
        for (let dx = 0; dx <= 5; dx++) {
          const isFrame = dx === 0 || dx === 5 || dy === 0 || dy === 6;
          const isMullion = dx === 2 || dx === 3 && dy === 3 || dy === 3;
          if (isFrame) {
            cottages.set(wx + dx, wy + dy, zFace, WOOD_DARK);
            cottages.set(wx + dx, wy + dy, zIn, WOOD_DARK);
          } else if (isMullion) {
            cottages.set(wx + dx, wy + dy, zFace, WOOD_MID);
            cottages.set(wx + dx, wy + dy, zIn, GLASS_WARM);
          } else {
            cottages.set(wx + dx, wy + dy, zFace, 0); // recessed pane!
            cottages.set(wx + dx, wy + dy, zIn, GLASS_WARM);
            const zGlow = zIn + (zIn < zFace ? -1 : 1);
            cottages.set(
              wx + dx,
              wy + dy,
              zGlow,
              dy >= 2 && dy <= 4 ? GLOW_AMBER : GLOW_ORANGE
            );
          }
        }
      }
    };

    const addWindowX = (wz: number, wy: number, xFace: number, xIn: number) => {
      const xOut = xFace + (xFace > xIn ? 1 : -1);
      cottages.box(xOut, wy - 1, wz - 1, xFace, wy - 1, wz + 6, ROCK_WARM);
      cottages.box(xOut, wy + 7, wz - 1, xFace, wy + 7, wz + 6, beamTex);
      cottages.box(xOut, wy, wz - 3, xOut, wy + 6, wz - 1, (x, y, z) =>
        (y - wy) % 2 === 0 ? WOOD_UMBER : WOOD_MID
      );
      cottages.box(xOut, wy, wz + 6, xOut, wy + 6, wz + 8, (x, y, z) =>
        (y - wy) % 2 === 0 ? WOOD_UMBER : WOOD_MID
      );
      for (let dy = 0; dy <= 6; dy++) {
        for (let dz = 0; dz <= 5; dz++) {
          const isFrame = dz === 0 || dz === 5 || dy === 0 || dy === 6;
          const isMullion = dz === 2 || dy === 3;
          if (isFrame) {
            cottages.set(xFace, wy + dy, wz + dz, WOOD_DARK);
            cottages.set(xIn, wy + dy, wz + dz, WOOD_DARK);
          } else if (isMullion) {
            cottages.set(xFace, wy + dy, wz + dz, WOOD_MID);
            cottages.set(xIn, wy + dy, wz + dz, GLASS_WARM);
          } else {
            cottages.set(xFace, wy + dy, wz + dz, 0);
            cottages.set(xIn, wy + dy, wz + dz, GLASS_WARM);
            const xGlow = xIn + (xIn < xFace ? -1 : 1);
            cottages.set(xGlow, wy + dy, wz + dz, dy >= 2 && dy <= 4 ? GLOW_AMBER : GLOW_ORANGE);
          }
        }
      }
    };

    // Place windows on front (+Z) and right (+X) bays
    for (let wx = x0 + 5; wx <= x1 - 9; wx += 14) {
      if (10 + 7 < midY) addWindowZ(wx, 10, z1, z1 - 1);
      if (midY + 4 + 7 < wallH) addWindowZ(wx, midY + 4, z1, z1 - 1);
    }
    for (let wz = z0 + 5; wz <= z1 - 9; wz += 14) {
      if (midY + 4 + 7 < wallH) addWindowX(wz, midY + 4, x1, x1 - 1);
    }

    // 3. Pitched overhanging dark-slate shingle gable roof with exposed rafter tails & ridge tiles
    const halfSpan = roofAxis === 'x' ? Math.floor(d / 2) : Math.floor(w / 2);
    for (let step = 0; step <= halfSpan + 3; step++) {
      const ry = wallH - 1 + step;
      if (roofAxis === 'x') {
        const rzMin = z0 - 3 + step;
        const rzMax = z1 + 3 - step;
        if (rzMin > rzMax) break;
        // Half-timber gable end triangles
        if (rzMin + 2 <= rzMax - 2) {
          for (let gz = rzMin + 2; gz <= rzMax - 2; gz++) {
            const isGableStud = (gz - z0) % 10 === 0 || (step % 8 === 0);
            const colL = isGableStud ? WOOD_DARK : plasterTex(x0, ry, gz, 90);
            const colR = isGableStud ? WOOD_DARK : plasterTex(x1, ry, gz, 90);
            cottages.set(x0, ry, gz, colL);
            cottages.set(x0 + 1, ry, gz, WOOD_CHAR);
            cottages.set(x1, ry, gz, colR);
            cottages.set(x1 - 1, ry, gz, WOOD_CHAR);
          }
        }
        // Double-thick staggered slate roof slopes + decorative bargeboards
        for (let rx = x0 - 3; rx <= x1 + 3; rx++) {
          const isBarge = rx === x0 - 3 || rx === x1 + 3;
          const isRafter = step === 0 && (rx - x0) % 5 === 0;
          cottages.set(rx, ry, rzMin, isBarge ? WOOD_DARK : slateShingleTex(rx, ry, rzMin));
          cottages.set(rx, ry, rzMin + 1, isRafter ? WOOD_MID : SLATE_SHADOW);
          cottages.set(rx, ry, rzMax, isBarge ? WOOD_DARK : slateShingleTex(rx, ry, rzMax));
          cottages.set(rx, ry, rzMax - 1, isRafter ? WOOD_MID : SLATE_SHADOW);
          if (rzMax - rzMin <= 2) {
            const ridgeZ = Math.round((rzMin + rzMax) / 2);
            cottages.set(rx, ry + 1, ridgeZ, (rx & 1) === 0 ? SLATE_LIGHT : SLATE_BLUE);
          }
        }
      } else {
        const rxMin = x0 - 3 + step;
        const rxMax = x1 + 3 - step;
        if (rxMin > rxMax) break;
        if (rxMin + 2 <= rxMax - 2) {
          for (let gx = rxMin + 2; gx <= rxMax - 2; gx++) {
            const isGableStud = (gx - x0) % 10 === 0 || (step % 8 === 0);
            const colB = isGableStud ? WOOD_DARK : plasterTex(gx, ry, z0, 90);
            const colF = isGableStud ? WOOD_DARK : plasterTex(gx, ry, z1, 90);
            cottages.set(gx, ry, z0, colB);
            cottages.set(gx, ry, z0 + 1, WOOD_CHAR);
            cottages.set(gx, ry, z1, colF);
            cottages.set(gx, ry, z1 - 1, WOOD_CHAR);
          }
        }
        for (let rz = z0 - 3; rz <= z1 + 3; rz++) {
          const isBarge = rz === z0 - 3 || rz === z1 + 3;
          const isRafter = step === 0 && (rz - z0) % 5 === 0;
          cottages.set(rxMin, ry, rz, isBarge ? WOOD_DARK : slateShingleTex(rxMin, ry, rz));
          cottages.set(rxMin + 1, ry, rz, isRafter ? WOOD_MID : SLATE_SHADOW);
          cottages.set(rxMax, ry, rz, isBarge ? WOOD_DARK : slateShingleTex(rxMax, ry, rz));
          cottages.set(rxMax - 1, ry, rz, isRafter ? WOOD_MID : SLATE_SHADOW);
          if (rxMax - rxMin <= 2) {
            const ridgeX = Math.round((rxMin + rxMax) / 2);
            cottages.set(ridgeX, ry + 1, rz, (rz & 1) === 0 ? SLATE_LIGHT : SLATE_BLUE);
          }
        }
      }
    }
  };

  // Main two-story harbor tavern cottage (left)
  buildDetailedCottage(8, 16, 60, 44, 36, 'x');
  // Intersecting wing cottage (right-back)
  buildDetailedCottage(64, 8, 40, 44, 32, 'z');

  // Rooftop dormer window protruding from front roof slope of main cottage!
  cottages.box(24, 41, 48, 36, 51, 56, (x, y, z) => {
    const onX = x === 24 || x === 36;
    const onFront = z === 56;
    if (onX) return beamTex(x, y, z);
    if (onFront && y >= 43 && y <= 49 && x >= 27 && x <= 33) {
      if (x === 30 || y === 46) return WOOD_MID;
      return GLASS_WARM;
    }
    if (z === 55 && y >= 44 && y <= 48 && x >= 27 && x <= 33) return GLOW_AMBER;
    return onFront ? plasterTex(x, y, z, 60) : 0;
  });
  for (let ds = 0; ds <= 7; ds++) {
    cottages.box(23 + ds, 51 + ds, 46, 23 + ds, 51 + ds, 58, slateShingleTex);
    cottages.box(37 - ds, 51 + ds, 46, 37 - ds, 51 + ds, 58, slateShingleTex);
  }

  // Tall tapering stone tavern chimney with corbel crown & chimney pots
  cottages.box(16, 40, 20, 26, 58, 30, ashlarTex);
  cottages.box(17, 59, 21, 25, 70, 29, ashlarTex);
  cottages.box(16, 71, 20, 26, 72, 30, (x, y, z) => (hash3(x, y, z) < 500 ? ROCK_WARM : ROCK_LIGHT));
  cottages.box(18, 73, 22, 24, 73, 28, ROCK_SHADOW);
  cottages.box(19, 73, 23, 20, 76, 24, ROCK_DEEP);
  cottages.box(22, 73, 26, 23, 76, 27, ROCK_DEEP);

  // Recessed arched oak tavern doorway with iron strap hinges, porch awning & hanging lantern!
  for (let dy = 0; dy <= 14; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      const inArch = dy <= 9 || Math.hypot(dx, dy - 9) <= 5.0;
      const onRim = !inArch && Math.hypot(dx, dy - 9) <= 6.4 && dy >= 8;
      if (inArch) {
        cottages.set(44 + dx, 1 + dy, 59, 0); // recessed reveal
        // Oak plank door with dark iron strap hinges & brass ring handle
        const isStrap = dy === 4 || dy === 10;
        const isHandle = dx === 3 && dy === 6;
        const doorCol = isHandle
          ? BRASS_METAL
          : isStrap
            ? IRON_DARK
            : plankTex(44 + dx, 1 + dy, 58, 'y');
        cottages.set(44 + dx, 1 + dy, 58, doorCol);
        // Warm glowing glass transom fanlight at top of arch
        if (dy >= 11 && Math.abs(dx) <= 2) {
          cottages.set(44 + dx, 1 + dy, 58, GLASS_WARM);
          cottages.set(44 + dx, 1 + dy, 57, GLOW_CORE);
        }
      } else if (onRim) {
        cottages.set(44 + dx, 1 + dy, 60, (dx + dy) % 2 === 0 ? ROCK_WARM : ROCK_PALE);
      }
    }
  }
  // Timber porch awning & hanging tavern lantern above doorway
  cottages.box(37, 16, 60, 51, 17, 65, slateShingleTex);
  cottages.box(38, 1, 64, 39, 15, 65, beamTex);
  cottages.box(49, 1, 64, 50, 15, 65, beamTex);
  cottages.box(44, 13, 63, 44, 15, 63, IRON_DARK);
  cottages.box(43, 10, 62, 45, 12, 64, (x, y, z) =>
    x === 44 && z === 63 ? GLOW_CORE : GLASS_WARM
  );

  // Wooden courtyard benches & mossy flower planters
  const addBench = (bx: number, bz: number) => {
    cottages.box(bx, 1, bz, bx + 1, 3, bz + 2, WOOD_DARK);
    cottages.box(bx + 8, 1, bz, bx + 9, 3, bz + 2, WOOD_DARK);
    cottages.box(bx, 3, bz, bx + 9, 3, bz + 3, (x, y, z) => plankTex(x, y, z, 'x'));
    cottages.box(bx, 4, bz, bx + 9, 6, bz, (x, y, z) => plankTex(x, y, z, 'x'));
  };
  addBench(20, 62);
  addBench(68, 56);

  // 5 ornate wrought-iron courtyard streetlamps (cast rich multi-bounce warm GI!)
  const lanternSpots: [number, number][] = [
    [35, 69],
    [64, 69],
    [88, 60],
    [52, 86],
    [84, 86],
  ];
  for (const [lx, lz] of lanternSpots) {
    cottages.box(lx - 1, 1, lz - 1, lx + 1, 4, lz + 1, (x, y, z) =>
      Math.abs(x - lx) + Math.abs(z - lz) === 2 ? 0 : IRON_DARK
    );
    cottages.box(lx, 5, lz, lx, 15, lz, IRON_MID);
    cottages.box(lx - 1, 15, lz - 1, lx + 1, 15, lz + 1, IRON_DARK);
    cottages.box(lx - 1, 16, lz - 1, lx + 1, 19, lz + 1, (x, y, z) => {
      const corner = Math.abs(x - lx) === 1 && Math.abs(z - lz) === 1;
      if (corner) return IRON_DARK;
      if (x === lx && z === lz) return y === 17 || y === 18 ? GLOW_CORE : GLOW_AMBER;
      return GLASS_WARM;
    });
    cottages.box(lx - 1, 20, lz - 1, lx + 1, 20, lz + 1, IRON_DARK);
    cottages.set(lx, 21, lz, BRASS_METAL);
  }

  // ==========================================================================
  // NODE 4: 168-Voxel Masonry Lighthouse Tower (64 x 168 x 64)
  // Positioned on headland plateau at world [56, 56, -32], pivot [32, 0, 32]
  // ==========================================================================
  const lh = createVoxelWriter([64, 168, 64]);
  const cx = 31.5;
  const cz = 31.5;

  // 1. Heavy tapered ashlar masonry base (Y=0..35) with projecting plinth collar
  lh.cylY(cx, cz, 0, 4, 24.5, 23.5, (x, y, z) => (y === 4 ? ROCK_WARM : ashlarTex(x, y, z)));
  lh.cylY(cx, cz, 5, 35, 23.0, 19.8, (x, y, z) => ashlarTex(x, y, z));
  // Molded stone belt course at Y=35..36
  lh.cylY(cx, cz, 35, 36, 20.5, 20.3, (x, y, z) => (hash3(x, y, z) < 480 ? ROCK_WARM : ROCK_PALE));

  // 2. Lower tapered stone shaft (Y=37..79)
  lh.cylY(cx, cz, 37, 79, 19.2, 16.4, (x, y, z) => ashlarTex(x, y, z));

  // 3. Crisp weathered White Maritime Band (Y=80..95) with subtle masonry courses
  lh.cylY(cx, cz, 80, 95, 16.2, 15.4, (x, y, z) => {
    const seam = y % 4 === 0 && hash3(x, y, z) < 300;
    return seam ? PLASTER_AGED : plasterTex(x, y, z, 35);
  });

  // 4. Crimson Maritime Band (Y=96..111) with weathered brick-course detail
  lh.cylY(cx, cz, 96, 111, 15.4, 14.6, (x, y, z) => redBandTex(x, y, z));

  // 5. Cantilevered stone corbel brackets (Y=112..117) supporting gallery deck (Y=118..120)
  lh.cylY(cx, cz, 112, 117, 15.0, 18.8, (x, y, z, dist, rad) => {
    const ang = Math.atan2(z - cz, x - cx);
    const bracketWave = Math.cos(ang * 16);
    if (dist > rad - 2.4 && bracketWave < 0.15) return 0; // sculpted corbel teeth!
    return ashlarTex(x, y, z);
  });
  lh.cylY(cx, cz, 118, 120, 21.4, 21.6, (x, y, z, dist) =>
    y === 120 && dist < 19.6 ? cobbleTex(x, y, z) : (y === 120 ? ROCK_PALE : ashlarTex(x, y, z))
  );

  // 6. Open wrought-iron gallery balustrade (Y=121..128)
  lh.cylY(cx, cz, 121, 127, 21.0, 21.0, (x, y, z) => {
    const ang = Math.atan2(z - cz, x - cx);
    const post = Math.abs(Math.sin(ang * 16)) < 0.22;
    if (y === 124) return IRON_MID; // mid horizontal safety bar
    return post ? IRON_DARK : 0;
  }, 1.3);
  lh.cylY(cx, cz, 128, 128, 21.2, 21.2, IRON_DARK, 1.5); // solid iron handrail

  // 7. Lantern room parapet wall (Y=121..125) & refractive glass cylinder (Y=126..143)
  lh.cylY(cx, cz, 121, 125, 13.6, 13.6, (x, y, z) => (y === 125 ? IRON_MID : redBandTex(x, y, z)), 2.5);
  lh.cylY(cx, cz, 126, 143, 13.0, 13.0, (x, y, z) => {
    const ang = Math.atan2(z - cz, x - cx);
    const isMullion = Math.abs(Math.sin(ang * 4)) < 0.085;
    const isTransom = y === 134 || y === 143;
    if (isMullion || isTransom) return IRON_DARK;
    return hash3(x, y, z) < 280 ? GLASS_TINT : GLASS_CLEAR;
  }, 1.35);

  // 8. Multi-tiered Brass & Crystal Fresnel Beacon Drum inside Lantern Room!
  lh.cylY(cx, cz, 121, 126, 7.0, 6.2, BRASS_DARK); // brass clockwork pedestal
  lh.cylY(cx, cz, 127, 140, 7.6, 7.6, (x, y, z, dist) => {
    if (y === 127 || y === 133 || y === 140) return BRASS_METAL; // brass lens rings
    if (dist < 4.5) return GLOW_CORE; // blinding incandescent heart
    if (y >= 130 && y <= 137) return (x + y + z) % 3 === 0 ? GLOW_CORE : GLOW_AMBER;
    return GLOW_AMBER;
  });
  lh.cylY(cx, cz, 141, 143, 5.2, 3.0, BRASS_DARK); // upper lamp chimney

  // 9. Conical copper-patina & dark-slate lighthouse dome cap + brass lightning spire (Y=144..167)
  lh.cylY(cx, cz, 144, 145, 15.6, 15.2, IRON_DARK); // overhanging lantern cornice
  lh.cylY(cx, cz, 146, 158, 13.6, 3.8, (x, y, z) => {
    const ang = Math.atan2(z - cz, x - cx);
    const isRib = Math.abs(Math.sin(ang * 8)) < 0.09;
    if (isRib) return IRON_MID;
    return hash3(x, y, z) < 380 ? COPPER_PATINA : slateShingleTex(x, y, z);
  });
  // Brass vent orb & lightning rod finial (Y=159..167)
  lh.cylY(cx, cz, 159, 161, 3.4, 3.4, (x, y, z) => (y === 160 ? BRASS_METAL : BRASS_DARK));
  lh.box(31, 162, 31, 32, 164, 32, BRASS_METAL);
  lh.set(31, 165, 31, BRASS_METAL);
  lh.set(31, 166, 31, BRASS_METAL);
  lh.set(31, 167, 31, BRASS_METAL);

  // 10. Recessed Arched Oak Entrance Door facing courtyard (-X side) + Stone Porch Steps + Brass Sconce
  for (let dy = 0; dy <= 16; dy++) {
    for (let dz = -5; dz <= 5; dz++) {
      const inArch = dy <= 11 || Math.hypot(dz, dy - 11) <= 5.0;
      const onArchRim = !inArch && Math.hypot(dz, dy - 11) <= 6.6 && dy >= 10;
      if (inArch) {
        lh.box(8, 2 + dy, 31 + dz, 11, 2 + dy, 31 + dz, 0);
        const isStrap = dy === 4 || dy === 11;
        lh.box(12, 2 + dy, 31 + dz, 13, 2 + dy, 31 + dz, (x, y, z) =>
          isStrap ? IRON_DARK : plankTex(x, y, z, 'y')
        );
      } else if (onArchRim) {
        lh.box(8, 2 + dy, 31 + dz, 10, 2 + dy, 31 + dz, (dz + dy) % 2 === 0 ? ROCK_WARM : ROCK_PALE);
      }
    }
  }
  // Stone threshold steps & warm brass sconce beside entrance
  lh.box(5, 0, 25, 9, 1, 37, cobbleTex);
  lh.box(7, 2, 26, 10, 2, 36, ROCK_PALE);
  lh.set(8, 16, 24, IRON_DARK);
  lh.set(7, 15, 24, GLOW_AMBER);
  lh.set(8, 16, 38, IRON_DARK);
  lh.set(7, 15, 38, GLOW_AMBER);

  // 11. Narrow recessed spiral-staircase slit windows climbing the tower shaft
  const addTowerSlit = (angDeg: number, wy: number) => {
    const rad = (angDeg * Math.PI) / 180;
    const shaftR = 19.2 - ((wy - 37) / 42) * 2.8;
    const wx = Math.round(cx + Math.cos(rad) * (shaftR - 1));
    const wz = Math.round(cz + Math.sin(rad) * (shaftR - 1));
    const gx = Math.round(cx + Math.cos(rad) * (shaftR - 3));
    const gz = Math.round(cz + Math.sin(rad) * (shaftR - 3));
    lh.box(wx - 1, wy, wz - 1, wx + 1, wy + 7, wz + 1, (x, y, z) =>
      y === wy || y === wy + 7 ? ROCK_PALE : GLASS_WARM
    );
    lh.box(gx, wy + 1, gz, gx, wy + 6, gz, GLOW_AMBER);
  };
  addTowerSlit(180, 44);
  addTowerSlit(120, 56);
  addTowerSlit(65, 68);
  addTowerSlit(230, 84);

  // ==========================================================================
  // NODE 5: Organic 6-Tone Coastal Pine Grove (204 x 80 x 144)
  // Tightly bounded over back/left/headland cliffs at world [-100, 40, -100]
  // ==========================================================================
  const pines = createVoxelWriter([204, 80, 144]);
  const addOrganicPine = (wx: number, wy: number, wz: number, height: number) => {
    // Convert base-grid coords (0..223) into lh-pines local coords (world X -100..104 => base 12..215)
    const tx = wx - 12;
    const ty = wy - 40;
    const tz = wz - 12;

    // Tapered gnarled bark trunk (3x3 at base -> 2x2 mid -> 1x1 upper)
    const trunkH = Math.floor(height * 0.52);
    for (let dy = 0; dy <= trunkH; dy++) {
      const r = dy < 10 ? 1.5 : dy < trunkH * 0.65 ? 1.1 : 0.6;
      const ri = Math.ceil(r);
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dx = -ri; dx <= ri; dx++) {
          if (Math.hypot(dx, dz) <= r) {
            pines.set(tx + dx, ty + dy, tz + dz, (dx + dy + dz) % 3 === 0 ? WOOD_CHAR : WOOD_DARK);
          }
        }
      }
    }

    // Organic scalloped bough tiers with 6-shade directional sunlit pine needles!
    const foliageStart = ty + 7;
    const foliageH = height - 7;
    const phase = (hash3(wx, wy, wz) % 314) * 0.02;
    for (let dy = 0; dy <= foliageH; dy++) {
      const t = dy / Math.max(1, foliageH);
      // Distinct drooping bough skirts every 7 voxels
      const tierPhase = (dy % 7) / 7;
      const tierFlare = (1.0 - tierPhase) * 2.8 - 0.6;
      const baseRad = Math.max(0.7, (1.0 - t) * (height * 0.34) + tierFlare * (1.0 - t * 0.55));
      const rInt = Math.ceil(baseRad + 2.5);
      for (let dz = -rInt; dz <= rInt; dz++) {
        for (let dx = -rInt; dx <= rInt; dx++) {
          const dist = Math.hypot(dx, dz);
          const ang = Math.atan2(dz, dx);
          // 5-7 scalloped branch lobes so silhouettes look naturally wind-swept, not geometric cones
          const lobe = Math.sin(ang * 5.0 + dy * 0.25 + phase) * 1.45 * (1.0 - t * 0.6);
          const maxR = baseRad + lobe;
          if (dist <= maxR) {
            const micro = hash3(tx + dx, foliageStart + dy, tz + dz);
            // Tiny air gaps at outermost needle tips for feathery silhouette
            if (dist > maxR - 0.9 && micro < 260) continue;

            // Sunlit gradient (+X, +Y, +Z warm light vs deep cool underside shadow)
            const sunBias = (dx * 0.14 + dz * 0.08 + tierPhase * 3.0 + t * 3.5);
            const score = Math.max(0, Math.min(999, micro + Math.round(sunBias * 85)));
            let col: number;
            if (tierPhase < 0.22 && dist > maxR * 0.55 && micro < 520) {
              col = PINE_ABYSS;
            } else if (score < 210) {
              col = PINE_DARK;
            } else if (score < 420) {
              col = PINE_DEEP;
            } else if (score < 660) {
              col = PINE_MID;
            } else if (score < 865) {
              col = PINE_LIGHT;
            } else {
              col = PINE_TIP;
            }
            pines.set(tx + dx, foliageStart + dy, tz + dz, col);
          }
        }
      }
    }
  };

  // Coastal bushes & heather shrubs nestled among the cliff boulders
  const addCoastalShrub = (wx: number, wy: number, wz: number, rad: number) => {
    const sx = wx - 12;
    const sy = wy - 40;
    const sz = wz - 12;
    const ri = Math.ceil(rad);
    for (let dy = 0; dy <= ri; dy++) {
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dx = -ri; dx <= ri; dx++) {
          const d = Math.hypot(dx, dy * 1.25, dz);
          const h = hash3(sx + dx, sy + dy, sz + dz);
          if (d <= rad - (h < 300 ? 0.6 : 0)) {
            const col =
              h > 925 && dy >= ri - 1
                ? FLOWER_GOLD
                : dy > ri * 0.55
                  ? MOSS_LIME
                  : h < 380
                    ? PINE_DARK
                    : MOSS_GREEN;
            pines.set(sx + dx, sy + dy, sz + dz, col);
          }
        }
      }
    }
  };

  // 9 rich coastal pines framing the cottages & lighthouse headland
  addOrganicPine(32, 48, 48, 48);
  addOrganicPine(56, 52, 32, 56);
  addOrganicPine(92, 52, 28, 52);
  addOrganicPine(124, 52, 32, 60);
  addOrganicPine(150, 56, 30, 44);
  addOrganicPine(24, 44, 96, 46);
  addOrganicPine(36, 44, 124, 38);
  addOrganicPine(192, 52, 44, 42);
  addOrganicPine(200, 52, 76, 36);

  // Low coastal shrubs along cliff rims
  addCoastalShrub(42, 48, 132, 4.2);
  addCoastalShrub(154, 56, 114, 4.0);
  addCoastalShrub(186, 56, 110, 4.6);
  addCoastalShrub(28, 46, 74, 3.8);

  // ==========================================================================
  // NODE 6: Detailed Lapstrake Harbor Rowboat (48 x 32 x 32)
  // Curved clinker hull, rowing thwarts, wooden oars, furled sail & bow lantern
  // ==========================================================================
  const boat = createVoxelWriter([48, 32, 32]);
  // Sculpted curved wooden lapstrake hull (Y=0..10)
  for (let y = 0; y <= 10; y++) {
    const tY = y / 10;
    const halfLen = 13.5 + tY * 8.5; // pointed bow/stern flare
    const halfBeam = 5.5 + tY * 5.2;
    for (let z = 0; z < 32; z++) {
      for (let x = 0; x < 48; x++) {
        const dx = (x - 23.5) / halfLen;
        const dz = (z - 15.5) / halfBeam;
        // Boat-shaped superellipse profile (pointed at X ends, fuller midships)
        const r = Math.pow(Math.abs(dx), 1.65) + Math.pow(Math.abs(dz), 2.1);
        if (r <= 1.0) {
          const isOuterShell = y <= 2 || r >= 0.72;
          if (!isOuterShell) continue;
          let col: number;
          if (y === 10) {
            col = WOOD_DARK; // protective dark gunwale rubbing strake
          } else if (y === 9) {
            col = STRIPE_RED; // classic maritime red trim stripe along hull!
          } else if (y <= 3) {
            col = WOOD_CHAR; // tarred waterproof keel & lower hull
          } else {
            // Lapstrake clinker strakes
            col = y % 2 === 0 ? plankTex(x, y, z, 'x') : WOOD_UMBER;
          }
          boat.set(x, y, z, col);
        }
      }
    }
  }
  // Curved bow & stern stem posts
  boat.box(2, 7, 15, 4, 12, 16, WOOD_DARK);
  boat.box(43, 7, 15, 45, 12, 16, WOOD_DARK);
  // Interior slatted floorboards (Y=3) + 3 rowing benches (thwarts at Y=7)
  boat.box(12, 3, 11, 35, 3, 20, (x, y, z) => (z % 2 === 0 ? WOOD_UMBER : WOOD_DARK));
  boat.box(15, 7, 9, 18, 7, 22, (x, y, z) => plankTex(x, y, z, 'z'));
  boat.box(24, 7, 8, 27, 7, 23, (x, y, z) => plankTex(x, y, z, 'z'));
  boat.box(33, 7, 10, 36, 7, 21, (x, y, z) => plankTex(x, y, z, 'z'));
  // Coiled mooring rope resting in stern
  boat.box(36, 4, 14, 39, 5, 17, ROPE_TAN);
  // Pair of wooden oars resting neatly along the thwarts
  boat.box(13, 8, 10, 34, 8, 10, WOOD_LIGHT);
  boat.box(34, 8, 9, 38, 8, 11, WOOD_HONEY);
  boat.box(13, 8, 21, 34, 8, 21, WOOD_LIGHT);
  boat.box(34, 8, 20, 38, 8, 22, WOOD_HONEY);
  // Stepped wooden mast + boom + furled cream canvas sail
  boat.box(20, 3, 15, 21, 27, 16, beamTex);
  boat.box(21, 24, 15, 35, 25, 16, WOOD_MID); // spar/yard
  boat.box(22, 21, 14, 34, 23, 17, (x, y, z) =>
    (x % 4 === 0 ? ROPE_TAN : hash3(x, y, z) < 420 ? SAIL_SHADE : SAIL_CREAM)
  );
  // Warm glowing brass bow lantern hanging from stem post
  boat.box(4, 12, 15, 4, 15, 15, IRON_DARK);
  boat.box(5, 15, 15, 6, 15, 15, IRON_DARK);
  boat.box(5, 12, 14, 7, 14, 16, (x, y, z) =>
    x === 6 && z === 15 ? GLOW_CORE : GLASS_WARM
  );
  boat.set(6, 11, 15, BRASS_METAL);

  const boatPos: [number, number, number] = [-8, 24.4, 72];
  const boatTrack: NodeKeyframe[] = [
    kf(0.0, boatPos, [0, -14, 0]),
    kf(0.75, [-8, 25.8, 72.8], [2.4, -12, 2.8]),
    kf(1.5, [-8, 24.0, 72.0], [-1.5, -15, -2.4]),
    kf(2.25, [-8, 25.5, 71.2], [2.0, -13, 2.0]),
    kf(3.0, boatPos, [0, -14, 0]),
  ];

  const nodes: SceneNode[] = [
    {
      id: 'lh-ctrl',
      name: 'Lighthouse Harbor 256 HD (Controller)',
      parentId: null,
      children: ['lh-base', 'lh-water', 'lh-cottages', 'lh-tower', 'lh-pines', 'lh-boat'],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
      isController: true,
    },
    {
      id: 'lh-base',
      name: 'Coastal Cliffs & Plinth (224²)',
      parentId: 'lh-ctrl',
      children: [],
      size: base.size,
      voxels: base.voxels,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [112, 0, 112],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'lh-water',
      name: 'Harbor Water & Pier',
      parentId: 'lh-ctrl',
      children: [],
      size: harbor.size,
      voxels: harbor.voxels,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [112, 0, 112],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'lh-cottages',
      name: 'Harbor Cottages & Lanterns',
      parentId: 'lh-ctrl',
      children: [],
      size: cottages.size,
      voxels: cottages.voxels,
      position: [-76, 48, -76],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'lh-tower',
      name: 'Lighthouse Tower (168vx)',
      parentId: 'lh-ctrl',
      children: [],
      size: lh.size,
      voxels: lh.voxels,
      position: [56, 56, -32],
      rotation: [0, 0, 0],
      pivot: [32, 0, 32],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'lh-pines',
      name: 'Coastal Pine Grove',
      parentId: 'lh-ctrl',
      children: [],
      size: pines.size,
      voxels: pines.voxels,
      position: [-100, 40, -100],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'lh-boat',
      name: 'Harbor Rowboat',
      parentId: 'lh-ctrl',
      children: [],
      size: boat.size,
      voxels: boat.voxels,
      position: [...boatPos],
      rotation: [0, -14, 0],
      pivot: [24, 4, 16],
      visible: true,
      locked: false,
      keyframes: boatTrack,
    },
  ];

  const driftClip: AnimationClip = {
    id: 'clip-harbor-drift',
    name: 'Harbor Drift',
    duration: 3.0,
    tracks: {
      'lh-boat': boatTrack,
    },
  };

  return { nodes, palette, clips: [driftClip] };
}

// ============================================================================
// 2. ARMORED SCOUT RIG (Upgraded default Cyber Mech / Scout Hero Character)
// Articulated ceramic-slate & titanium voxel explorer with tactical backpack,
// glowing blue beacon, amber chest indicator, and 4 smooth game-ready clips.
// ============================================================================
export function createArmoredScoutPreset(
  controllerName = 'Human Template (Controller)'
): PresetSceneResult {
  const ARMOR_LIGHT = 180;
  const ARMOR_MID = 181;
  const ARMOR_DARK = 182;
  const JOINT_CHARCOAL = 183;
  const TITANIUM_METAL = 184;
  const POUCH_OLIVE = 185;
  const POUCH_DARK = 186;
  const BEACON_GLOW = 187;
  const BEACON_GLASS = 188;
  const AMBER_GLOW = 189;
  const EYE_GLOW = 190;
  const BOOT_SOLE = 191;

  const palette = buildCuratedPalette([
    { idx: ARMOR_LIGHT, hex: '#8b939e', roughness: 0.56, metalness: 0.18 },
    { idx: ARMOR_MID, hex: '#5f6773', roughness: 0.62, metalness: 0.16 },
    { idx: ARMOR_DARK, hex: '#3d434d', roughness: 0.68, metalness: 0.15 },
    { idx: JOINT_CHARCOAL, hex: '#23272e', roughness: 0.72, metalness: 0.22 },
    { idx: TITANIUM_METAL, hex: '#b8c1cc', materialType: 'metal', roughness: 0.24, metalness: 0.90 },
    { idx: POUCH_OLIVE, hex: '#585c4e', roughness: 0.85 },
    { idx: POUCH_DARK, hex: '#3c4036', roughness: 0.88 },
    { idx: BEACON_GLOW, hex: '#4dd6ff', materialType: 'emissive', roughness: 0.18, emissive: 2.8 },
    { idx: BEACON_GLASS, hex: '#7dd3fc', materialType: 'glass', roughness: 0.05, opacity: 0.42, ior: 1.52 },
    { idx: AMBER_GLOW, hex: '#ffaa33', materialType: 'emissive', roughness: 0.22, emissive: 2.3 },
    { idx: EYE_GLOW, hex: '#ffe27a', materialType: 'emissive', roughness: 0.20, emissive: 2.4 },
    { idx: BOOT_SOLE, hex: '#1c1f25', roughness: 0.84 },
  ]);

  // 1. Hips & Tactical Utility Belt (12 x 7 x 9)
  const hips = createVoxelWriter([12, 7, 9]);
  hips.box(2, 1, 2, 9, 4, 6, ARMOR_DARK);
  hips.box(3, 0, 3, 8, 1, 5, JOINT_CHARCOAL);
  hips.box(2, 4, 2, 9, 5, 6, POUCH_DARK); // Belt
  // Tactical belt pouches (front & sides)
  hips.box(2, 3, 7, 4, 5, 7, POUCH_OLIVE);
  hips.box(7, 3, 7, 9, 5, 7, POUCH_OLIVE);
  hips.box(5, 4, 7, 6, 5, 7, TITANIUM_METAL); // Belt buckle
  hips.box(1, 3, 3, 1, 5, 5, POUCH_OLIVE);
  hips.box(10, 3, 3, 10, 5, 5, POUCH_OLIVE);

  // 2. Armored Torso + Modular Gear Backpack & Glowing Blue Beacon (16 x 22 x 16)
  const torso = createVoxelWriter([16, 22, 16]);
  // Ribbed mechanical abdomen
  torso.box(5, 0, 6, 10, 3, 10, (_, y) => (y % 2 === 0 ? JOINT_CHARCOAL : ARMOR_DARK));
  // Heavy chest cuirass
  torso.box(3, 4, 5, 12, 12, 11, ARMOR_MID);
  torso.box(4, 5, 11, 11, 11, 12, ARMOR_LIGHT); // Front armor breastplate
  torso.box(5, 6, 12, 10, 10, 12, ARMOR_MID);
  torso.box(4, 12, 6, 11, 13, 10, ARMOR_DARK); // Collar ring
  // Glowing amber chest status indicator
  torso.box(5, 8, 12, 6, 9, 12, AMBER_GLOW);
  // Brushed titanium shoulder mounts
  torso.box(2, 10, 6, 3, 12, 10, TITANIUM_METAL);
  torso.box(12, 10, 6, 13, 12, 10, TITANIUM_METAL);

  // Modular Backpack on -Z side (Z=0..5)
  torso.box(4, 4, 1, 11, 13, 5, ARMOR_LIGHT);
  torso.box(5, 5, 0, 10, 11, 1, ARMOR_MID);
  torso.box(5, 13, 2, 10, 14, 4, ARMOR_DARK);
  // Side mechanical gear wheel detail on backpack
  torso.box(3, 8, 2, 3, 11, 4, JOINT_CHARCOAL);
  torso.set(3, 9, 3, TITANIUM_METAL);
  torso.set(3, 10, 3, TITANIUM_METAL);
  torso.box(12, 8, 2, 12, 11, 4, JOINT_CHARCOAL);
  torso.set(12, 9, 3, TITANIUM_METAL);
  // Top glowing ice-blue glass beacon tower!
  torso.box(6, 14, 2, 9, 14, 4, TITANIUM_METAL);
  torso.box(6, 15, 2, 9, 18, 4, BEACON_GLASS);
  torso.box(7, 15, 3, 8, 17, 3, BEACON_GLOW);
  torso.box(6, 18, 2, 9, 18, 4, TITANIUM_METAL);

  // 3. Articulated Scout Helmet with Antenna & Glowing Eyes (12 x 15 x 12)
  const head = createVoxelWriter([12, 15, 12]);
  head.box(4, 0, 4, 7, 2, 7, JOINT_CHARCOAL); // Neck cylinder
  // Rounded voxel cranium
  head.box(2, 3, 2, 9, 10, 9, ARMOR_MID);
  head.box(3, 11, 3, 8, 11, 8, ARMOR_LIGHT);
  head.box(3, 4, 9, 8, 9, 10, ARMOR_LIGHT); // Faceplate
  head.box(4, 3, 9, 7, 4, 10, ARMOR_DARK);  // Chin guard
  // Warm glowing optical eyes
  head.set(4, 7, 10, EYE_GLOW);
  head.set(7, 7, 10, EYE_GLOW);
  // Brow vent & mouth seam
  head.box(3, 9, 10, 8, 9, 10, ARMOR_DARK);
  head.box(5, 4, 10, 6, 5, 10, JOINT_CHARCOAL);
  // Symmetrical ear comm pods (clean antenna-free silhouette)
  head.box(1, 5, 5, 2, 8, 7, ARMOR_DARK);
  head.box(9, 5, 5, 10, 8, 7, ARMOR_DARK);

  // 4. Upper Arms with Sculpted Pauldrons (7 x 12 x 7)
  const makeUpperArm = (isLeft: boolean) => {
    const w = createVoxelWriter([7, 12, 7]);
    // Layered shoulder pauldron
    w.box(1, 7, 1, 5, 11, 5, ARMOR_LIGHT);
    w.box(isLeft ? 4 : 1, 8, 1, isLeft ? 6 : 2, 10, 5, ARMOR_MID);
    w.box(2, 11, 2, 4, 11, 4, ARMOR_DARK);
    // Upper arm hydraulic + bicep armor
    w.box(2, 2, 2, 4, 7, 4, ARMOR_DARK);
    w.box(2, 3, 2, 4, 6, 4, ARMOR_MID);
    // Metallic elbow rotor
    w.box(2, 1, 2, 4, 2, 4, TITANIUM_METAL);
    return w;
  };

  // 5. Forearms & Articulated Hands (6 x 12 x 6)
  const makeForearm = () => {
    const w = createVoxelWriter([6, 12, 6]);
    w.box(2, 9, 2, 3, 10, 3, JOINT_CHARCOAL); // Elbow pin
    w.box(1, 4, 1, 4, 8, 4, ARMOR_MID);       // Vambrace
    w.box(1, 5, 1, 4, 5, 4, TITANIUM_METAL);  // Wrist cuff
    w.box(1, 0, 1, 4, 3, 4, ARMOR_DARK);      // Gauntlet fist
    w.set(2, 1, 4, JOINT_CHARCOAL);
    return w;
  };

  // 6. Thighs with Side Tactical Pouch & Knee Rotor (7 x 14 x 7)
  const makeThigh = (withPouch: boolean) => {
    const w = createVoxelWriter([7, 14, 7]);
    w.box(2, 11, 2, 4, 12, 4, JOINT_CHARCOAL); // Hip ball
    w.box(1, 3, 1, 5, 11, 5, ARMOR_MID);       // Thigh armor
    w.box(2, 4, 5, 4, 10, 5, ARMOR_LIGHT);     // Front plate
    w.box(2, 0, 2, 4, 2, 4, TITANIUM_METAL);   // Knee joint
    if (withPouch) {
      w.box(0, 5, 2, 1, 9, 4, POUCH_OLIVE);
    }
    return w;
  };

  // 7. Shins & Heavy Armored Boots (7 x 15 x 9)
  const makeShin = () => {
    const w = createVoxelWriter([7, 15, 9]);
    w.box(2, 12, 2, 4, 14, 5, ARMOR_LIGHT); // Knee guard
    w.box(2, 4, 2, 4, 11, 5, ARMOR_MID);    // Greave
    w.box(1, 1, 1, 5, 3, 7, ARMOR_DARK);    // Heavy boot
    w.box(1, 0, 1, 5, 0, 8, BOOT_SOLE);     // Treaded boot sole
    w.box(2, 2, 7, 4, 2, 8, TITANIUM_METAL); // Steel toe cap
    return w;
  };

  const uArmL = makeUpperArm(true);
  const fArmL = makeForearm();
  const uArmR = makeUpperArm(false);
  const fArmR = makeForearm();
  const uLegL = makeThigh(false);
  const lLegL = makeShin();
  const uLegR = makeThigh(true);
  const lLegR = makeShin();

  const P_HIPS: [number, number, number] = [0, 27, 0];
  const P_TORSO: [number, number, number] = [0, 4, 0];
  const P_HEAD: [number, number, number] = [0, 13, 0];
  const P_UARML: [number, number, number] = [7.5, 11, 0];
  const P_UARMR: [number, number, number] = [-7.5, 11, 0];
  const P_FARM: [number, number, number] = [0, -8.5, 0];
  const P_ULEGL: [number, number, number] = [3, -2, 0];
  const P_ULEGR: [number, number, number] = [-3, -2, 0];
  const P_LLEG: [number, number, number] = [0, -11, 0];

  const walkClip: AnimationClip = {
    id: 'clip-scout-walk',
    name: 'Walk',
    duration: 1.2,
    tracks: {
      'scout-hips': [
        kf(0.0, [0, 26.4, 0], [2, 6, 0]),
        kf(0.3, [0, 27.6, 0], [0, 0, 2]),
        kf(0.6, [0, 26.4, 0], [2, -6, 0]),
        kf(0.9, [0, 27.6, 0], [0, 0, -2]),
        kf(1.2, [0, 26.4, 0], [2, 6, 0]),
      ],
      'scout-torso': [
        kf(0.0, P_TORSO, [6, -8, 0]),
        kf(0.3, P_TORSO, [5, 0, 0]),
        kf(0.6, P_TORSO, [6, 8, 0]),
        kf(0.9, P_TORSO, [5, 0, 0]),
        kf(1.2, P_TORSO, [6, -8, 0]),
      ],
      'scout-head': [
        kf(0.0, P_HEAD, [-4, 4, 0]),
        kf(0.6, P_HEAD, [-4, -4, 0]),
        kf(1.2, P_HEAD, [-4, 4, 0]),
      ],
      'scout-uleg-l': [
        kf(0.0, P_ULEGL, [-28, 0, 0]),
        kf(0.3, P_ULEGL, [2, 0, 0]),
        kf(0.6, P_ULEGL, [26, 0, 0]),
        kf(0.9, P_ULEGL, [-14, 0, 0]),
        kf(1.2, P_ULEGL, [-28, 0, 0]),
      ],
      'scout-lleg-l': [
        kf(0.0, P_LLEG, [10, 0, 0]),
        kf(0.3, P_LLEG, [12, 0, 0]),
        kf(0.6, P_LLEG, [22, 0, 0]),
        kf(0.9, P_LLEG, [46, 0, 0]),
        kf(1.2, P_LLEG, [10, 0, 0]),
      ],
      'scout-uleg-r': [
        kf(0.0, P_ULEGR, [26, 0, 0]),
        kf(0.3, P_ULEGR, [-14, 0, 0]),
        kf(0.6, P_ULEGR, [-28, 0, 0]),
        kf(0.9, P_ULEGR, [2, 0, 0]),
        kf(1.2, P_ULEGR, [26, 0, 0]),
      ],
      'scout-lleg-r': [
        kf(0.0, P_LLEG, [22, 0, 0]),
        kf(0.3, P_LLEG, [46, 0, 0]),
        kf(0.6, P_LLEG, [10, 0, 0]),
        kf(0.9, P_LLEG, [12, 0, 0]),
        kf(1.2, P_LLEG, [22, 0, 0]),
      ],
      'scout-uarm-l': [
        kf(0.0, P_UARML, [24, 0, 4]),
        kf(0.6, P_UARML, [-26, 0, 4]),
        kf(1.2, P_UARML, [24, 0, 4]),
      ],
      'scout-farm-l': [
        kf(0.0, P_FARM, [-18, 0, 0]),
        kf(0.6, P_FARM, [-40, 0, 0]),
        kf(1.2, P_FARM, [-18, 0, 0]),
      ],
      'scout-uarm-r': [
        kf(0.0, P_UARMR, [-26, 0, -4]),
        kf(0.6, P_UARMR, [24, 0, -4]),
        kf(1.2, P_UARMR, [-26, 0, -4]),
      ],
      'scout-farm-r': [
        kf(0.0, P_FARM, [-40, 0, 0]),
        kf(0.6, P_FARM, [-18, 0, 0]),
        kf(1.2, P_FARM, [-40, 0, 0]),
      ],
    },
  };

  const idleClip: AnimationClip = {
    id: 'clip-scout-idle',
    name: 'Idle',
    duration: 2.2,
    tracks: {
      'scout-hips': [kf(0, P_HIPS, [0, 0, 0]), kf(2.2, P_HIPS, [0, 0, 0])],
      'scout-torso': [
        kf(0, P_TORSO, [0, 0, 0]),
        kf(1.1, P_TORSO, [-2, 0, 0]),
        kf(2.2, P_TORSO, [0, 0, 0]),
      ],
      'scout-head': [
        kf(0, P_HEAD, [0, 0, 0]),
        kf(0.7, P_HEAD, [-2, 10, 0]),
        kf(1.5, P_HEAD, [1, -8, 0]),
        kf(2.2, P_HEAD, [0, 0, 0]),
      ],
      'scout-uarm-l': [
        kf(0, P_UARML, [2, 0, 3]),
        kf(1.1, P_UARML, [6, 0, 6]),
        kf(2.2, P_UARML, [2, 0, 3]),
      ],
      'scout-farm-l': [
        kf(0, P_FARM, [-12, 0, 0]),
        kf(1.1, P_FARM, [-20, 0, 0]),
        kf(2.2, P_FARM, [-12, 0, 0]),
      ],
      'scout-uarm-r': [
        kf(0, P_UARMR, [2, 0, -3]),
        kf(1.1, P_UARMR, [6, 0, -6]),
        kf(2.2, P_UARMR, [2, 0, -3]),
      ],
      'scout-farm-r': [
        kf(0, P_FARM, [-12, 0, 0]),
        kf(1.1, P_FARM, [-20, 0, 0]),
        kf(2.2, P_FARM, [-12, 0, 0]),
      ],
    },
  };

  const runClip: AnimationClip = {
    id: 'clip-scout-run',
    name: 'Run',
    duration: 0.72,
    tracks: {
      'scout-hips': [
        kf(0.0, [0, 25.6, 0], [4, 10, 0]),
        kf(0.18, [0, 28.0, 0], [2, 0, 3]),
        kf(0.36, [0, 25.6, 0], [4, -10, 0]),
        kf(0.54, [0, 28.0, 0], [2, 0, -3]),
        kf(0.72, [0, 25.6, 0], [4, 10, 0]),
      ],
      'scout-torso': [
        kf(0.0, P_TORSO, [14, -12, 0]),
        kf(0.36, P_TORSO, [14, 12, 0]),
        kf(0.72, P_TORSO, [14, -12, 0]),
      ],
      'scout-head': [
        kf(0.0, P_HEAD, [-10, 6, 0]),
        kf(0.36, P_HEAD, [-10, -6, 0]),
        kf(0.72, P_HEAD, [-10, 6, 0]),
      ],
      'scout-uleg-l': [
        kf(0.0, P_ULEGL, [-44, 0, 0]),
        kf(0.36, P_ULEGL, [38, 0, 0]),
        kf(0.72, P_ULEGL, [-44, 0, 0]),
      ],
      'scout-lleg-l': [
        kf(0.0, P_LLEG, [20, 0, 0]),
        kf(0.36, P_LLEG, [58, 0, 0]),
        kf(0.54, P_LLEG, [76, 0, 0]),
        kf(0.72, P_LLEG, [20, 0, 0]),
      ],
      'scout-uleg-r': [
        kf(0.0, P_ULEGR, [38, 0, 0]),
        kf(0.36, P_ULEGR, [-44, 0, 0]),
        kf(0.72, P_ULEGR, [38, 0, 0]),
      ],
      'scout-lleg-r': [
        kf(0.0, P_LLEG, [58, 0, 0]),
        kf(0.18, P_LLEG, [76, 0, 0]),
        kf(0.36, P_LLEG, [20, 0, 0]),
        kf(0.72, P_LLEG, [58, 0, 0]),
      ],
      'scout-uarm-l': [
        kf(0.0, P_UARML, [38, 0, 6]),
        kf(0.36, P_UARML, [-46, 0, 6]),
        kf(0.72, P_UARML, [38, 0, 6]),
      ],
      'scout-farm-l': [
        kf(0.0, P_FARM, [-62, 0, 0]),
        kf(0.36, P_FARM, [-88, 0, 0]),
        kf(0.72, P_FARM, [-62, 0, 0]),
      ],
      'scout-uarm-r': [
        kf(0.0, P_UARMR, [-46, 0, -6]),
        kf(0.36, P_UARMR, [38, 0, -6]),
        kf(0.72, P_UARMR, [-46, 0, -6]),
      ],
      'scout-farm-r': [
        kf(0.0, P_FARM, [-88, 0, 0]),
        kf(0.36, P_FARM, [-62, 0, 0]),
        kf(0.72, P_FARM, [-88, 0, 0]),
      ],
    },
  };

  const attackClip: AnimationClip = {
    id: 'clip-scout-attack',
    name: 'Attack',
    duration: 0.85,
    tracks: {
      'scout-hips': [
        kf(0.0, P_HIPS, [0, 0, 0]),
        kf(0.22, [0, 26.2, -1], [4, -18, 0]),
        kf(0.42, [0, 25.8, 2], [8, 22, 0]),
        kf(0.85, P_HIPS, [0, 0, 0]),
      ],
      'scout-torso': [
        kf(0.0, P_TORSO, [0, 0, 0]),
        kf(0.22, P_TORSO, [-8, -24, 0]),
        kf(0.42, P_TORSO, [16, 28, 0]),
        kf(0.85, P_TORSO, [0, 0, 0]),
      ],
      'scout-head': [
        kf(0.0, P_HEAD, [0, 0, 0]),
        kf(0.22, P_HEAD, [4, 18, 0]),
        kf(0.42, P_HEAD, [-8, -20, 0]),
        kf(0.85, P_HEAD, [0, 0, 0]),
      ],
      'scout-uarm-r': [
        kf(0.0, P_UARMR, [0, 0, -4]),
        kf(0.22, P_UARMR, [-135, -18, -18]),
        kf(0.42, P_UARMR, [-22, 26, -8]),
        kf(0.85, P_UARMR, [0, 0, -4]),
      ],
      'scout-farm-r': [
        kf(0.0, P_FARM, [-14, 0, 0]),
        kf(0.22, P_FARM, [-42, 0, 0]),
        kf(0.42, P_FARM, [-18, 0, 0]),
        kf(0.85, P_FARM, [-14, 0, 0]),
      ],
      'scout-uarm-l': [
        kf(0.0, P_UARML, [0, 0, 4]),
        kf(0.22, P_UARML, [-30, 0, 14]),
        kf(0.42, P_UARML, [26, 0, 12]),
        kf(0.85, P_UARML, [0, 0, 4]),
      ],
      'scout-farm-l': [
        kf(0.0, P_FARM, [-14, 0, 0]),
        kf(0.22, P_FARM, [-64, 0, 0]),
        kf(0.42, P_FARM, [-32, 0, 0]),
        kf(0.85, P_FARM, [-14, 0, 0]),
      ],
    },
  };

  const hitClip: AnimationClip = {
    id: 'clip-scout-hit',
    name: 'Hit',
    duration: 0.65,
    tracks: {
      'scout-hips': [
        kf(0.0, P_HIPS, [0, 0, 0]),
        kf(0.16, [0, 26.2, -2.5], [-10, -8, 4]),
        kf(0.42, [0, 26.6, -1.0], [-4, -3, 2]),
        kf(0.65, P_HIPS, [0, 0, 0]),
      ],
      'scout-torso': [
        kf(0.0, P_TORSO, [0, 0, 0]),
        kf(0.16, P_TORSO, [-22, -12, 6]),
        kf(0.65, P_TORSO, [0, 0, 0]),
      ],
      'scout-head': [
        kf(0.0, P_HEAD, [0, 0, 0]),
        kf(0.18, P_HEAD, [-24, 10, -8]),
        kf(0.65, P_HEAD, [0, 0, 0]),
      ],
      'scout-uarm-l': [
        kf(0.0, P_UARML, [0, 0, 4]),
        kf(0.16, P_UARML, [-38, 0, 26]),
        kf(0.65, P_UARML, [0, 0, 4]),
      ],
      'scout-uarm-r': [
        kf(0.0, P_UARMR, [0, 0, -4]),
        kf(0.16, P_UARMR, [-32, 0, -24]),
        kf(0.65, P_UARMR, [0, 0, -4]),
      ],
    },
  };

  const deathClip: AnimationClip = {
    id: 'clip-scout-death',
    name: 'Death',
    duration: 1.35,
    tracks: {
      'scout-hips': [
        kf(0.0, P_HIPS, [0, 0, 0]),
        kf(0.35, [0, 22.0, -3], [-24, 0, 4]),
        kf(0.75, [0, 11.0, -10], [-68, 0, 8]),
        kf(1.1, [0, 5.5, -16], [-88, 0, 6]),
        kf(1.35, [0, 5.5, -16], [-88, 0, 6]),
      ],
      'scout-torso': [
        kf(0.0, P_TORSO, [0, 0, 0]),
        kf(0.35, P_TORSO, [-16, 0, 0]),
        kf(0.95, P_TORSO, [-6, 0, 0]),
        kf(1.35, P_TORSO, [-6, 0, 0]),
      ],
      'scout-head': [
        kf(0.0, P_HEAD, [0, 0, 0]),
        kf(0.45, P_HEAD, [-22, 12, -8]),
        kf(1.35, P_HEAD, [-12, 16, -6]),
      ],
      'scout-uarm-l': [
        kf(0.0, P_UARML, [0, 0, 4]),
        kf(0.6, P_UARML, [-36, 0, 34]),
        kf(1.35, P_UARML, [-12, 0, 52]),
      ],
      'scout-uarm-r': [
        kf(0.0, P_UARMR, [0, 0, -4]),
        kf(0.6, P_UARMR, [-28, 0, -30]),
        kf(1.35, P_UARMR, [-10, 0, -48]),
      ],
      'scout-uleg-l': [
        kf(0.0, P_ULEGL, [0, 0, 0]),
        kf(0.5, P_ULEGL, [14, 0, 6]),
        kf(1.35, P_ULEGL, [6, 0, 8]),
      ],
      'scout-uleg-r': [
        kf(0.0, P_ULEGR, [0, 0, 0]),
        kf(0.5, P_ULEGR, [18, 0, -6]),
        kf(1.35, P_ULEGR, [8, 0, -8]),
      ],
    },
  };

  const nodes: SceneNode[] = [
    {
      id: 'scout-ctrl',
      name: controllerName,
      parentId: null,
      children: ['scout-hips'],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
      isController: true,
    },
    {
      id: 'scout-hips',
      name: 'Hips & Utility Belt',
      parentId: 'scout-ctrl',
      children: ['scout-torso', 'scout-uleg-l', 'scout-uleg-r'],
      size: hips.size,
      voxels: hips.voxels,
      position: [...P_HIPS],
      rotation: [0, 0, 0],
      pivot: [6, 2, 4.5],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-hips'] || [],
    },
    {
      id: 'scout-torso',
      name: 'Torso & Beacon Pack',
      parentId: 'scout-hips',
      children: ['scout-head', 'scout-uarm-l', 'scout-uarm-r'],
      size: torso.size,
      voxels: torso.voxels,
      position: [...P_TORSO],
      rotation: [0, 0, 0],
      pivot: [8, 0, 8],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-torso'] || [],
    },
    {
      id: 'scout-head',
      name: 'Scout Helmet',
      parentId: 'scout-torso',
      children: [],
      size: head.size,
      voxels: head.voxels,
      position: [...P_HEAD],
      rotation: [0, 0, 0],
      pivot: [6, 0, 6],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-head'] || [],
    },
    {
      id: 'scout-uarm-l',
      name: 'Left Upper Arm',
      parentId: 'scout-torso',
      children: ['scout-farm-l'],
      size: uArmL.size,
      voxels: uArmL.voxels,
      position: [...P_UARML],
      rotation: [0, 0, 0],
      pivot: [3.5, 9.5, 3.5],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-uarm-l'] || [],
    },
    {
      id: 'scout-farm-l',
      name: 'Left Forearm',
      parentId: 'scout-uarm-l',
      children: [],
      size: fArmL.size,
      voxels: fArmL.voxels,
      position: [...P_FARM],
      rotation: [0, 0, 0],
      pivot: [3, 9.5, 3],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-farm-l'] || [],
    },
    {
      id: 'scout-uarm-r',
      name: 'Right Upper Arm',
      parentId: 'scout-torso',
      children: ['scout-farm-r'],
      size: uArmR.size,
      voxels: uArmR.voxels,
      position: [...P_UARMR],
      rotation: [0, 0, 0],
      pivot: [3.5, 9.5, 3.5],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-uarm-r'] || [],
    },
    {
      id: 'scout-farm-r',
      name: 'Right Forearm',
      parentId: 'scout-uarm-r',
      children: [],
      size: fArmR.size,
      voxels: fArmR.voxels,
      position: [...P_FARM],
      rotation: [0, 0, 0],
      pivot: [3, 9.5, 3],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-farm-r'] || [],
    },
    {
      id: 'scout-uleg-l',
      name: 'Left Thigh',
      parentId: 'scout-hips',
      children: ['scout-lleg-l'],
      size: uLegL.size,
      voxels: uLegL.voxels,
      position: [...P_ULEGL],
      rotation: [0, 0, 0],
      pivot: [3.5, 11.5, 3.5],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-uleg-l'] || [],
    },
    {
      id: 'scout-lleg-l',
      name: 'Left Shin & Boot',
      parentId: 'scout-uleg-l',
      children: [],
      size: lLegL.size,
      voxels: lLegL.voxels,
      position: [...P_LLEG],
      rotation: [0, 0, 0],
      pivot: [3.5, 14, 3.5],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-lleg-l'] || [],
    },
    {
      id: 'scout-uleg-r',
      name: 'Right Thigh',
      parentId: 'scout-hips',
      children: ['scout-lleg-r'],
      size: uLegR.size,
      voxels: uLegR.voxels,
      position: [...P_ULEGR],
      rotation: [0, 0, 0],
      pivot: [3.5, 11.5, 3.5],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-uleg-r'] || [],
    },
    {
      id: 'scout-lleg-r',
      name: 'Right Shin & Boot',
      parentId: 'scout-uleg-r',
      children: [],
      size: lLegR.size,
      voxels: lLegR.voxels,
      position: [...P_LLEG],
      rotation: [0, 0, 0],
      pivot: [3.5, 14, 3.5],
      visible: true,
      locked: false,
      keyframes: walkClip.tracks['scout-lleg-r'] || [],
    },
  ];

  return {
    nodes,
    palette,
    clips: [idleClip, walkClip, runClip, attackClip, hitClip, deathClip],
  };
}

// ============================================================================
// 3. MECH HANGAR BAY DIORAMA — 4× ULTRA-HD 256-SCALE EDITION (192 × 176 × 192)
// High-density industrial hangar bay where every former macro-voxel expands
// into variegated multi-tone riveted steel plating, concrete slabs, hazard
// chevrons, bolted box-truss gantries, grated catwalks, workshop tools, and a
// heavily detailed 4× articulated Vanguard Mech with glowing arc-reactor core.
// ============================================================================
export function createMechHangarPreset(): PresetSceneResult {
  // Curated 52-material industrial palette (indices 150..201)
  // Wood plinth & butcher-block oak bench
  const OAK_DARK = 150;
  const OAK_MID = 151;
  const OAK_LIGHT = 152;
  const OAK_GRAIN = 153;
  const BENCH_DARK = 154;
  const BENCH_MID = 155;
  const BENCH_LIGHT = 156;
  // Industrial concrete deck & oil-stained slabs
  const DECK_DEEP = 157;
  const DECK_DARK = 158;
  const DECK_MID = 159;
  const DECK_DUST = 160;
  const DECK_JOINT = 161;
  // Grating & dark mechanical substructure / cables
  const CABLE_RUBBER = 162;
  const GRATE_DARK = 163;
  const GRATE_MID = 164;
  const GRATE_BRIGHT = 165;
  // Structural gunmetal steel & weathered trusses (6 tones + rust)
  const STEEL_VOID = 166;
  const STEEL_DEEP = 167;
  const STEEL_DARK = 168;
  const STEEL_MID = 169;
  const STEEL_LIGHT = 170;
  const STEEL_PALE = 171;
  const RUST_DARK = 172;
  const RUST_WARM = 173;
  // Brushed titanium, hydraulic pistons & brass fittings
  const TITANIUM_DARK = 174;
  const TITANIUM_MID = 175;
  const TITANIUM_BRIGHT = 176;
  const BRASS_DARK = 177;
  const BRASS_BRIGHT = 178;
  const COPPER_COIL = 179;
  // Safety hazard amber/yellow & dark chevron stripes
  const HAZARD_DARK = 180;
  const HAZARD_ORANGE = 181;
  const HAZARD_AMBER = 182;
  const HAZARD_YELLOW = 183;
  // Military olive supply crates (4 tones)
  const CRATE_DEEP = 184;
  const CRATE_DARK = 185;
  const CRATE_OLIVE = 186;
  const CRATE_LIGHT = 187;
  // Painted tool cabinet & pressurized welding cylinders
  const RED_DEEP = 188;
  const RED_MID = 189;
  const RED_BRIGHT = 190;
  const GREEN_DEEP = 191;
  const GREEN_MID = 192;
  const GREEN_BRIGHT = 193;
  // Refractive industrial glass & high-energy emissives
  const GLASS_VISOR = 194;
  const GLASS_CAGE = 195;
  const LAMP_AMBER = 196;
  const LAMP_WARM = 197;
  const LAMP_CORE = 198;
  const OPTIC_DEEP = 199;
  const OPTIC_CYAN = 200;
  const OPTIC_CORE = 201;
  const STATUS_RED = 202;
  const STATUS_GREEN = 203;

  const palette = buildCuratedPalette([
    { idx: OAK_DARK, hex: '#432e1d', roughness: 0.84 },
    { idx: OAK_MID, hex: '#5c4028', roughness: 0.80 },
    { idx: OAK_LIGHT, hex: '#745335', roughness: 0.78 },
    { idx: OAK_GRAIN, hex: '#342315', roughness: 0.88 },
    { idx: BENCH_DARK, hex: '#63452a', roughness: 0.80 },
    { idx: BENCH_MID, hex: '#7d5a39', roughness: 0.76 },
    { idx: BENCH_LIGHT, hex: '#98724b', roughness: 0.74 },

    { idx: DECK_DEEP, hex: '#14171c', roughness: 0.82 },
    { idx: DECK_DARK, hex: '#1c2027', roughness: 0.78 },
    { idx: DECK_MID, hex: '#252a33', roughness: 0.74 },
    { idx: DECK_DUST, hex: '#2f3540', roughness: 0.76 },
    { idx: DECK_JOINT, hex: '#0f1216', roughness: 0.90 },

    { idx: CABLE_RUBBER, hex: '#181a1e', roughness: 0.74 },
    { idx: GRATE_DARK, hex: '#242933', materialType: 'metal', roughness: 0.52, metalness: 0.68 },
    { idx: GRATE_MID, hex: '#373f4d', materialType: 'metal', roughness: 0.44, metalness: 0.74 },
    { idx: GRATE_BRIGHT, hex: '#4f5a6d', materialType: 'metal', roughness: 0.36, metalness: 0.80 },

    { idx: STEEL_VOID, hex: '#1a1e24', materialType: 'metal', roughness: 0.56, metalness: 0.72 },
    { idx: STEEL_DEEP, hex: '#252a34', materialType: 'metal', roughness: 0.48, metalness: 0.76 },
    { idx: STEEL_DARK, hex: '#333a47', materialType: 'metal', roughness: 0.44, metalness: 0.78 },
    { idx: STEEL_MID, hex: '#495263', materialType: 'metal', roughness: 0.38, metalness: 0.82 },
    { idx: STEEL_LIGHT, hex: '#647084', materialType: 'metal', roughness: 0.32, metalness: 0.85 },
    { idx: STEEL_PALE, hex: '#808da3', materialType: 'metal', roughness: 0.28, metalness: 0.87 },
    { idx: RUST_DARK, hex: '#5b3424', roughness: 0.88, metalness: 0.16 },
    { idx: RUST_WARM, hex: '#7c472d', roughness: 0.84, metalness: 0.18 },

    { idx: TITANIUM_DARK, hex: '#7c8798', materialType: 'metal', roughness: 0.28, metalness: 0.88 },
    { idx: TITANIUM_MID, hex: '#9ea9ba', materialType: 'metal', roughness: 0.22, metalness: 0.92 },
    { idx: TITANIUM_BRIGHT, hex: '#c5d0df', materialType: 'metal', roughness: 0.16, metalness: 0.95 },
    { idx: BRASS_DARK, hex: '#8c6927', materialType: 'metal', roughness: 0.32, metalness: 0.88 },
    { idx: BRASS_BRIGHT, hex: '#cca245', materialType: 'metal', roughness: 0.22, metalness: 0.92 },
    { idx: COPPER_COIL, hex: '#a85a32', materialType: 'metal', roughness: 0.28, metalness: 0.88 },

    { idx: HAZARD_DARK, hex: '#a85316', roughness: 0.58, metalness: 0.14 },
    { idx: HAZARD_ORANGE, hex: '#d9721e', roughness: 0.50, metalness: 0.12 },
    { idx: HAZARD_AMBER, hex: '#eb9028', roughness: 0.46, metalness: 0.10 },
    { idx: HAZARD_YELLOW, hex: '#f2ba36', roughness: 0.44, metalness: 0.08 },

    { idx: CRATE_DEEP, hex: '#2e3522', roughness: 0.88 },
    { idx: CRATE_DARK, hex: '#404a30', roughness: 0.86 },
    { idx: CRATE_OLIVE, hex: '#576442', roughness: 0.82 },
    { idx: CRATE_LIGHT, hex: '#6d7b54', roughness: 0.80 },

    { idx: RED_DEEP, hex: '#6c201d', roughness: 0.44, metalness: 0.40 },
    { idx: RED_MID, hex: '#992f2a', roughness: 0.36, metalness: 0.46 },
    { idx: RED_BRIGHT, hex: '#bd423a', roughness: 0.32, metalness: 0.48 },
    { idx: GREEN_DEEP, hex: '#1d4c31', roughness: 0.44, metalness: 0.40 },
    { idx: GREEN_MID, hex: '#2a6c46', roughness: 0.36, metalness: 0.46 },
    { idx: GREEN_BRIGHT, hex: '#3b8c5c', roughness: 0.32, metalness: 0.48 },

    { idx: GLASS_VISOR, hex: '#8ce0ff', materialType: 'glass', roughness: 0.05, opacity: 0.34, ior: 1.50 },
    { idx: GLASS_CAGE, hex: '#fff0c8', materialType: 'glass', roughness: 0.06, opacity: 0.30, ior: 1.50 },
    { idx: LAMP_AMBER, hex: '#ec8222', materialType: 'emissive', roughness: 0.24, emissive: 2.0 },
    { idx: LAMP_WARM, hex: '#ffba52', materialType: 'emissive', roughness: 0.20, emissive: 2.6 },
    { idx: LAMP_CORE, hex: '#fff4cf', materialType: 'emissive', roughness: 0.14, emissive: 3.5 },
    { idx: OPTIC_DEEP, hex: '#0284c7', materialType: 'emissive', roughness: 0.24, emissive: 1.85 },
    { idx: OPTIC_CYAN, hex: '#38bdf8', materialType: 'emissive', roughness: 0.18, emissive: 2.65 },
    { idx: OPTIC_CORE, hex: '#e0faff', materialType: 'emissive', roughness: 0.14, emissive: 3.45 },
    { idx: STATUS_RED, hex: '#ff4238', materialType: 'emissive', roughness: 0.22, emissive: 2.2 },
    { idx: STATUS_GREEN, hex: '#34e87e', materialType: 'emissive', roughness: 0.22, emissive: 2.1 },
  ]);

  // Deterministic 4× micro-voxel procedural texture shaders
  const hash3 = (x: number, y: number, z: number): number => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) % 1000;
  };

  const oakTrimTex = (x: number, y: number, z: number): number => {
    const h = hash3(x >> 2, y, z >> 2);
    const fine = hash3(x, y, z);
    if ((x + z) % 16 === 0 && fine < 420) return OAK_GRAIN;
    if (y === 0) return fine < 500 ? OAK_GRAIN : OAK_DARK;
    if (fine < 160) return OAK_GRAIN;
    if (h < 320) return OAK_DARK;
    if (h < 760) return OAK_MID;
    return OAK_LIGHT;
  };

  const benchOakTex = (x: number, y: number, z: number): number => {
    const strip = z % 4 === 0;
    const h = hash3(x >> 2, y, z);
    const fine = hash3(x, y, z);
    if (strip && fine < 520) return BENCH_DARK;
    if (fine < 120) return OAK_DARK;
    if (h < 320) return BENCH_DARK;
    if (h < 760) return BENCH_MID;
    return BENCH_LIGHT;
  };

  const concreteDeckTex = (x: number, y: number, z: number): number => {
    // 16x16 industrial poured concrete expansion slabs with subtle oil & dust speckle
    if (x % 16 === 0 || z % 16 === 0) return DECK_JOINT;
    const slabTone = hash3(x >> 4, 3, z >> 4);
    const fine = hash3(x, y, z);
    if (fine < 110) return DECK_DEEP;
    if (fine > 910) return DECK_DUST;
    if (slabTone < 320) return fine < 500 ? DECK_DEEP : DECK_DARK;
    if (slabTone < 760) return fine < 520 ? DECK_DARK : DECK_MID;
    return fine < 440 ? DECK_MID : DECK_DUST;
  };

  const steelPlateTex = (x: number, y: number, z: number, bright = false): number => {
    const seam = x % 8 === 0 || y % 8 === 0 || z % 8 === 0;
    const rivet =
      (x % 8 === 1 || x % 8 === 7) &&
      (y % 8 === 1 || y % 8 === 7) &&
      (z % 8 === 1 || z % 8 === 7);
    const fine = hash3(x, y, z);
    if (rivet) return bright ? TITANIUM_BRIGHT : TITANIUM_MID;
    if (seam) return bright ? STEEL_DARK : STEEL_DEEP;
    if (fine < 65) return RUST_DARK;
    if (bright) {
      if (fine < 260) return STEEL_MID;
      if (fine < 740) return STEEL_LIGHT;
      return STEEL_PALE;
    }
    if (fine < 240) return STEEL_DARK;
    if (fine < 740) return STEEL_MID;
    return STEEL_LIGHT;
  };

  const trussTex = (x: number, y: number, z: number): number => {
    const fine = hash3(x, y, z);
    if (fine < 45) return RUST_DARK;
    if (fine < 75) return RUST_WARM;
    if (y % 6 === 0 && fine < 550) return TITANIUM_DARK;
    if (fine < 320) return STEEL_MID;
    if (fine < 780) return STEEL_LIGHT;
    return STEEL_PALE;
  };

  const hazardStripeTex = (x: number, y: number, z: number): number => {
    const band = (((x + y + z) % 8) + 8) % 8;
    const fine = hash3(x, y, z);
    if (band < 3) return fine < 320 ? STEEL_VOID : STEEL_DEEP;
    if (band === 3 || band === 7) return HAZARD_DARK;
    return fine < 360 ? HAZARD_ORANGE : fine < 760 ? HAZARD_AMBER : HAZARD_YELLOW;
  };

  const armorTex = (
    x: number,
    y: number,
    z: number,
    tier: 'dark' | 'mid' | 'light' | 'titanium'
  ): number => {
    const fine = hash3(x, y, z);
    const panelEdge = x % 8 === 0 || y % 8 === 0 || z % 8 === 0;
    if (tier === 'dark') {
      if (panelEdge) return STEEL_VOID;
      return fine < 350 ? STEEL_DEEP : fine < 800 ? STEEL_DARK : STEEL_MID;
    }
    if (tier === 'mid') {
      if (panelEdge) return STEEL_DEEP;
      if (fine < 90) return STEEL_DARK;
      return fine < 760 ? STEEL_MID : STEEL_LIGHT;
    }
    if (tier === 'light') {
      if (panelEdge) return STEEL_DARK;
      if (fine < 160) return STEEL_MID;
      return fine < 760 ? STEEL_LIGHT : STEEL_PALE;
    }
    // titanium
    if (panelEdge) return TITANIUM_DARK;
    if (fine < 220) return TITANIUM_DARK;
    return fine < 760 ? TITANIUM_MID : TITANIUM_BRIGHT;
  };

  const crateTex = (
    x: number,
    y: number,
    z: number,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number
  ): number => {
    const edgeX = x <= x0 + 1 || x >= x1 - 1;
    const edgeY = y <= y0 + 1 || y >= y1 - 1;
    const edgeZ = z <= z0 + 1 || z >= z1 - 1;
    const cornerCount = (edgeX ? 1 : 0) + (edgeY ? 1 : 0) + (edgeZ ? 1 : 0);
    const fine = hash3(x, y, z);
    // Bolted dark steel corner reinforcement brackets
    if (cornerCount >= 3) return fine < 350 ? STEEL_DEEP : STEEL_DARK;
    if (cornerCount >= 2) return fine < 450 ? CRATE_DEEP : CRATE_DARK;
    // Recessed horizontal slat grooves + subtle stencil band
    if ((y - y0) === Math.floor((y1 - y0) * 0.5) && (x === x0 || x === x1 || z === z0 || z === z1)) {
      return fine < 300 ? HAZARD_DARK : HAZARD_AMBER;
    }
    if ((y - y0) % 4 === 0) return CRATE_DARK;
    return fine < 240 ? CRATE_DARK : fine < 780 ? CRATE_OLIVE : CRATE_LIGHT;
  };

  const redEnamelTex = (x: number, y: number, z: number): number => {
    const fine = hash3(x, y, z);
    if (fine < 220) return RED_DEEP;
    if (fine < 780) return RED_MID;
    return RED_BRIGHT;
  };

  const greenEnamelTex = (x: number, y: number, z: number): number => {
    const fine = hash3(x, y, z);
    if (fine < 220) return GREEN_DEEP;
    if (fine < 780) return GREEN_MID;
    return GREEN_BRIGHT;
  };

  // ==========================================================================
  // NODE 1: Hangar Deck, Central Grated Pad & Workshop Props (192 × 48 × 192)
  // ==========================================================================
  const floor = createVoxelWriter([192, 48, 192]);

  // Stepped oak-bordered architectural plinth (Y=0..3)
  floor.box(0, 0, 0, 191, 2, 191, oakTrimTex);
  floor.box(1, 3, 1, 190, 3, 190, oakTrimTex);

  // Heavy chamfered steel rim & poured concrete hangar slab deck (Y=4..7)
  floor.box(4, 4, 4, 187, 7, 187, (x, y, z) => {
    const onOuterRim = x <= 7 || x >= 184 || z <= 7 || z >= 184;
    if (onOuterRim) {
      if (y === 7 && (x === 4 || x === 187 || z === 4 || z === 187)) return STEEL_LIGHT;
      return steelPlateTex(x, y, z, false);
    }
    return concreteDeckTex(x, y, z);
  });

  // Painted yellow/black safety walkway border around central bay (X=50..141, Z=50..141, Y=7)
  floor.box(50, 7, 50, 141, 7, 52, hazardStripeTex);
  floor.box(50, 7, 139, 141, 7, 141, hazardStripeTex);
  floor.box(50, 7, 50, 52, 7, 141, hazardStripeTex);
  floor.box(139, 7, 50, 141, 7, 141, hazardStripeTex);

  // Central Raised Steel Mech Docking Pad & Perforated Grating Pit (X=56..135, Z=56..135, Y=8..9)
  floor.box(56, 8, 56, 135, 9, 135, (x, y, z) => {
    const border = x < 63 || x > 128 || z < 63 || z > 128;
    if (border) {
      // Corner hazard bumpers
      const inCorner = (x < 68 || x > 123) && (z < 68 || z > 123);
      if (inCorner && y === 9) return hazardStripeTex(x, y, z);
      return steelPlateTex(x, y, z, y === 9);
    }
    // Perforated diamond steel grating with dark recessed pit beneath
    if (y === 8) return DECK_JOINT;
    const crossRib = x % 4 === 0 || z % 4 === 0;
    const fineMesh = (x + z) % 2 === 0;
    if (crossRib) return GRATE_BRIGHT;
    return fineMesh ? GRATE_MID : GRATE_DARK;
  });

  // 4 Recessed glowing docking alignment beacons embedded in pad corners (Y=9)
  for (const [bx, bz] of [
    [60, 60],
    [131, 60],
    [60, 131],
    [131, 131],
  ]) {
    floor.box(bx - 1, 9, bz - 1, bx + 1, 9, bz + 1, STEEL_DEEP);
    floor.set(bx, 9, bz, OPTIC_CYAN);
  }

  // Heavy rubberized umbilical power cables snaking from rear gantry to mech pad (Y=8..9)
  for (let cz = 22; cz <= 58; cz++) {
    const wave1 = Math.round(Math.sin(cz * 0.14) * 3);
    const wave2 = Math.round(Math.cos(cz * 0.12) * 2);
    floor.box(74 + wave1, 8, cz, 76 + wave1, 9, cz, cz % 6 === 0 ? HAZARD_DARK : CABLE_RUBBER);
    floor.box(114 + wave2, 8, cz, 116 + wave2, 9, cz, cz % 8 === 0 ? STEEL_MID : CABLE_RUBBER);
  }

  // --- PROP 1: Stacked Olive Military Supply Crates (front-left, 4× detailed) ---
  const addCrate = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    floor.box(x0, y0, z0, x1, y1, z1, (x, y, z) => crateTex(x, y, z, x0, y0, z0, x1, y1, z1));
    // Metallic latch clasps on front (+Z) and right (+X)
    const midX = Math.floor((x0 + x1) * 0.5);
    const midZ = Math.floor((z0 + z1) * 0.5);
    floor.box(midX - 2, y1 - 3, z1, midX + 2, y1 - 1, z1, TITANIUM_DARK);
    floor.box(x1, y1 - 3, midZ - 2, x1, y1 - 1, midZ + 2, TITANIUM_DARK);
  };
  addCrate(16, 8, 126, 42, 27, 150);
  addCrate(20, 28, 130, 38, 42, 146);
  addCrate(15, 8, 152, 38, 22, 170);

  // --- PROP 2: Rear-Left Rolling Red Mechanic Tool Cabinet + Caged Amber Worklamp ---
  // Heavy caster wheels (Y=8..9)
  for (const [wx, wz] of [
    [25, 58],
    [43, 58],
    [25, 86],
    [43, 86],
  ]) {
    floor.box(wx, 8, wz, wx + 2, 9, wz + 2, CABLE_RUBBER);
  }
  // Enameled red steel cabinet body (X=24..45, Y=10..31, Z=56..89)
  floor.box(24, 10, 56, 45, 31, 89, redEnamelTex);
  // 5 Recessed dark steel drawers on +X face with bright brushed titanium pulls
  for (let d = 0; d < 5; d++) {
    const dy0 = 12 + d * 4;
    floor.box(44, dy0, 59, 45, dy0 + 2, 86, STEEL_DEEP);
    floor.box(45, dy0 + 1, 66, 45, dy0 + 1, 79, TITANIUM_BRIGHT);
  }
  // Side push handle (-Z / +Z)
  floor.box(31, 28, 90, 38, 29, 91, TITANIUM_MID);
  // Butcher-block oak worktop (Y=32..34)
  floor.box(23, 32, 55, 46, 34, 90, benchOakTex);
  // Rear perforated steel tool pegboard + hanging wrenches (X=24..28, Y=35..46)
  floor.box(24, 35, 56, 27, 46, 89, (x, y, z) =>
    x === 27 && y % 2 === 0 && z % 2 === 0 ? STEEL_VOID : steelPlateTex(x, y, z, false)
  );
  // Hanging wrenches on pegboard
  floor.box(28, 37, 63, 28, 43, 64, TITANIUM_MID);
  floor.box(28, 38, 69, 28, 43, 70, TITANIUM_BRIGHT);
  floor.box(28, 36, 76, 28, 42, 77, HAZARD_AMBER);
  // Overhanging steel light hood & glowing warm LED bar (X=28..35, Y=44..47, Z=62..83)
  floor.box(28, 46, 61, 35, 47, 84, STEEL_DARK);
  floor.box(30, 44, 63, 34, 45, 82, (x, _, z) =>
    x >= 31 && x <= 33 && z >= 65 && z <= 80 ? LAMP_CORE : LAMP_WARM
  );

  // --- PROP 3: Front-Right Mechanic Workbench, Bench Vise, Gooseneck Lamp & Holo-Pad ---
  // Heavy flanged steel legs + lower shelf stretcher (Y=8..23)
  for (const [lx, lz] of [
    [112, 148],
    [157, 148],
    [112, 166],
    [157, 166],
  ]) {
    floor.box(lx, 8, lz, lx + 4, 23, lz + 4, (x, y, z) =>
      y <= 9 ? STEEL_LIGHT : steelPlateTex(x, y, z, false)
    );
  }
  floor.box(114, 12, 150, 159, 13, 168, (x, _, z) =>
    (x + z) % 2 === 0 ? GRATE_MID : GRATE_DARK
  );
  // Red steel portable toolbox resting on lower shelf
  floor.box(120, 14, 154, 134, 20, 164, redEnamelTex);
  floor.box(124, 21, 158, 130, 21, 160, TITANIUM_MID);
  // Thick laminated butcher-block oak tabletop (X=108..166, Y=24..27, Z=144..174)
  floor.box(108, 24, 144, 166, 27, 174, benchOakTex);
  // Machined titanium calibration block + caliper on bench
  floor.box(118, 28, 154, 132, 31, 162, (x, y, z) => armorTex(x, y, z, 'titanium'));
  floor.box(122, 32, 156, 128, 32, 160, BRASS_BRIGHT);
  // Glowing cyan diagnostic holo-tablet angled on left corner of bench
  floor.box(136, 28, 155, 146, 29, 165, STEEL_DEEP);
  floor.box(137, 30, 156, 145, 30, 164, (x, _, z) =>
    x === 141 || z === 160 ? OPTIC_CORE : OPTIC_CYAN
  );
  // Cast-iron mechanic bench vise clamped to front-left corner
  floor.box(110, 28, 166, 116, 33, 172, STEEL_DARK);
  floor.box(112, 31, 173, 114, 32, 175, TITANIUM_BRIGHT);
  // Articulated gooseneck steel desk lamp with glowing warm halogen bulb
  floor.box(152, 28, 150, 158, 29, 156, STEEL_DEEP); // weighted base
  floor.box(154, 30, 152, 156, 40, 154, STEEL_LIGHT); // upright arm
  floor.box(148, 40, 152, 156, 42, 154, STEEL_LIGHT); // horizontal boom
  floor.box(146, 38, 150, 152, 41, 156, STEEL_DARK); // lamp reflector hood
  floor.box(147, 36, 151, 151, 38, 155, (x, y, z) =>
    y === 37 && x >= 148 && x <= 150 && z >= 152 && z <= 154 ? LAMP_CORE : LAMP_WARM
  );

  // --- PROP 4: Pressurized Welding Gas Cylinders + Brass Regulators (right wall) ---
  // Steel wall bottle rack (X=174..178, Z=98..128)
  floor.box(174, 8, 98, 178, 30, 128, (x, y, z) =>
    y === 18 || y === 28 || z === 98 || z === 128 ? STEEL_MID : 0
  );
  // Green Oxygen Cylinder (centered X=170, Z=106, Y=8..38)
  floor.cylY(170, 106, 8, 32, 4.4, 4.4, greenEnamelTex);
  floor.cylY(170, 106, 33, 35, 4.2, 2.0, greenEnamelTex);
  floor.cylY(170, 106, 36, 38, 1.5, 1.5, BRASS_BRIGHT);
  floor.box(167, 36, 105, 169, 38, 107, TITANIUM_BRIGHT); // pressure gauge
  // Red Acetylene Cylinder (centered X=170, Z=120, Y=8..38)
  floor.cylY(170, 120, 8, 32, 4.4, 4.4, redEnamelTex);
  floor.cylY(170, 120, 33, 35, 4.2, 2.0, redEnamelTex);
  floor.cylY(170, 120, 36, 38, 1.5, 1.5, BRASS_BRIGHT);
  floor.box(167, 36, 119, 169, 38, 121, TITANIUM_BRIGHT); // pressure gauge

  // ==========================================================================
  // NODE 2: Steel Gantry Truss, Catwalks, Access Ladder & Bridge Crane (192 × 176 × 152)
  // ==========================================================================
  const gantry = createVoxelWriter([192, 176, 152]);

  // Open-lattice bolted box-truss steel column with diagonal X-bracing (10×10 footprint)
  const buildTrussColumn = (cx: number, cz: number, topY: number) => {
    const w = 10;
    // Heavy anchored steel baseplate (Y=8..10)
    gantry.box(cx - 2, 8, cz - 2, cx + w + 2, 10, cz + w + 2, (x, y, z) =>
      steelPlateTex(x, y, z, y === 10)
    );
    gantry.box(cx, 11, cz, cx + w, topY, cz + w, (x, y, z) => {
      const lx = x - cx;
      const lz = z - cz;
      // 4 heavy corner L-angle uprights (2×2 thick)
      const cornerX = lx <= 1 || lx >= w - 1;
      const cornerZ = lz <= 1 || lz >= w - 1;
      if (cornerX && cornerZ) return trussTex(x, y, z);
      // Horizontal gusset crossbars every 12 voxels
      const onFaceX = lx === 0 || lx === w;
      const onFaceZ = lz === 0 || lz === w;
      if ((onFaceX || onFaceZ) && (y % 12 === 0 || y % 12 === 1)) return STEEL_DARK;
      // Diagonal X-brace lattice on all 4 faces
      const by = y % 12;
      if (onFaceZ && (Math.abs(lx - by) <= 0.8 || Math.abs(w - lx - by) <= 0.8)) {
        return STEEL_MID;
      }
      if (onFaceX && (Math.abs(lz - by) <= 0.8 || Math.abs(w - lz - by) <= 0.8)) {
        return STEEL_MID;
      }
      return 0;
    });
    // Top cap plate
    gantry.box(cx - 1, topY + 1, cz - 1, cx + w + 1, topY + 2, cz + w + 1, STEEL_LIGHT);
  };

  buildTrussColumn(16, 16, 112);
  buildTrussColumn(16, 86, 112);
  buildTrussColumn(60, 16, 166);
  buildTrussColumn(120, 16, 166);
  buildTrussColumn(164, 16, 112);
  buildTrussColumn(164, 86, 112);

  // Upper U-Shaped Grated Steel Catwalk Decks (Y=88..91) with I-beam skirt girders
  const addCatwalkDeck = (x0: number, z0: number, x1: number, z1: number) => {
    gantry.box(x0, 86, z0, x1, 90, z1, (x, y, z) => {
      const perimeter = x <= x0 + 1 || x >= x1 - 1 || z <= z0 + 1 || z >= z1 - 1;
      if (y <= 88) {
        // Structural I-beam support rim + cross joists
        if (perimeter || x % 12 === 0 || z % 12 === 0) return steelPlateTex(x, y, z, false);
        return 0;
      }
      if (y === 89) {
        if (perimeter) return hazardStripeTex(x, y, z);
        return (x + z) % 2 === 0 ? GRATE_MID : GRATE_DARK;
      }
      // Y=90 perforated walkway surface
      if (perimeter) return STEEL_LIGHT;
      const rib = x % 4 === 0 || z % 4 === 0;
      if (rib) return GRATE_BRIGHT;
      return (x + z) % 2 === 0 ? GRATE_MID : 0;
    });
  };
  addCatwalkDeck(16, 16, 46, 98);  // Left catwalk
  addCatwalkDeck(46, 16, 174, 42); // Rear catwalk bridge
  addCatwalkDeck(146, 42, 174, 98); // Right catwalk

  // Industrial Safety Handrails with Toe-Kicks, Mid-Bars & Stanchions (Y=91..106)
  const addRailX = (x0: number, x1: number, z: number) => {
    gantry.box(x0, 91, z, x1, 92, z + 1, STEEL_DARK);   // Toe kickplate
    gantry.box(x0, 98, z, x1, 99, z + 1, STEEL_MID);    // Mid bar
    gantry.box(x0, 105, z, x1, 106, z + 1, STEEL_PALE); // Top rail
    for (let rx = x0; rx <= x1; rx += 12) {
      gantry.box(rx, 91, z, rx + 1, 106, z + 1, STEEL_LIGHT);
    }
  };
  const addRailZ = (x: number, z0: number, z1: number) => {
    gantry.box(x, 91, z0, x + 1, 92, z1, STEEL_DARK);
    gantry.box(x, 98, z0, x + 1, 99, z1, STEEL_MID);
    gantry.box(x, 105, z0, x + 1, 106, z1, STEEL_PALE);
    for (let rz = z0; rz <= z1; rz += 12) {
      gantry.box(x, 91, rz, x + 1, 106, rz + 1, STEEL_LIGHT);
    }
  };
  addRailZ(16, 16, 98);
  addRailZ(45, 42, 98);
  addRailX(16, 46, 97);
  addRailX(16, 174, 16);
  addRailZ(173, 16, 98);
  addRailZ(146, 42, 98);
  addRailX(146, 152, 97); // Leaves open gate at X=153..167 for access ladder

  // Towering Overhead Bridge Crane Truss & Rolling Hoist Trolley (X=58..134, Y=150..169, Z=16..58)
  // Twin longitudinal flanged box-truss bridge girders
  gantry.box(58, 160, 16, 134, 168, 24, (x, y, z) => {
    const flange = y <= 161 || y >= 167;
    if (flange) return steelPlateTex(x, y, z, true);
    if (x % 8 === 0 || x % 8 === 1) return STEEL_LIGHT;
    if (z === 16 || z === 24) return Math.abs(((x % 8) - (y - 160))) <= 1 ? STEEL_MID : 0;
    return 0;
  });
  gantry.box(58, 160, 48, 134, 168, 56, (x, y, z) => {
    const flange = y <= 161 || y >= 167;
    if (flange) return y === 160 ? hazardStripeTex(x, y, z) : steelPlateTex(x, y, z, true);
    if (x % 8 === 0 || x % 8 === 1) return STEEL_LIGHT;
    if (z === 48 || z === 56) return Math.abs(((x % 8) - (y - 160))) <= 1 ? STEEL_MID : 0;
    return 0;
  });
  // Transverse steel tie-beams bridging front & rear girders
  for (let tx = 64; tx <= 128; tx += 12) {
    gantry.box(tx, 162, 24, tx + 3, 166, 48, (x, y, z) => steelPlateTex(x, y, z, false));
  }
  // Rolling yellow-accented crane hoist trolley & cable block at center-right
  gantry.box(102, 154, 28, 118, 162, 44, (x, y, z) =>
    y <= 156 ? hazardStripeTex(x, y, z) : steelPlateTex(x, y, z, false)
  );
  gantry.box(109, 138, 35, 111, 154, 37, TITANIUM_DARK); // braided steel hoist cable
  gantry.box(106, 132, 33, 114, 138, 39, hazardStripeTex); // heavy pulley hook block
  gantry.box(109, 128, 35, 111, 132, 37, TITANIUM_BRIGHT);

  // Diagnostic Telemetry Console mounted on right pillar (X=134..148, Y=52..72, Z=46..58)
  gantry.box(134, 52, 46, 148, 72, 54, (x, y, z) => steelPlateTex(x, y, z, false));
  // Recessed glowing cyan telemetry screen behind clear glass
  gantry.box(136, 58, 54, 146, 69, 55, (x, y) => {
    if (x === 136 || x === 146 || y === 58 || y === 69) return STEEL_DEEP;
    const gridLine = (x === 141 || y === 64);
    const wave = Math.abs(y - (63 + Math.round(Math.sin(x * 0.9) * 2.5))) <= 0.6;
    if (wave) return OPTIC_CORE;
    return gridLine ? OPTIC_CYAN : OPTIC_DEEP;
  });
  gantry.box(137, 59, 56, 145, 68, 56, GLASS_VISOR);
  // Keyboard tray + status LEDs
  gantry.box(135, 53, 55, 147, 56, 59, STEEL_MID);
  gantry.set(137, 57, 55, STATUS_GREEN);
  gantry.set(140, 57, 55, STATUS_GREEN);
  gantry.set(143, 57, 55, STATUS_RED);

  // Diagonal Industrial Access Ladder on right catwalk (X=153..166, Y=8..90, Z=98..136)
  for (let step = 0; step <= 82; step++) {
    const ly = 8 + step;
    const lz = Math.round(135 - step * 0.45);
    // Twin thick steel stringer rails
    gantry.box(153, ly, lz - 1, 155, ly, lz + 1, STEEL_LIGHT);
    gantry.box(164, ly, lz - 1, 166, ly, lz + 1, STEEL_LIGHT);
    // Side handrails offset upward
    gantry.box(153, ly + 12, lz - 1, 154, ly + 12, lz, STEEL_PALE);
    gantry.box(165, ly + 12, lz - 1, 166, ly + 12, lz, STEEL_PALE);
    if (step % 16 === 0) {
      gantry.box(153, ly, lz, 154, ly + 12, lz, STEEL_MID);
      gantry.box(165, ly, lz, 166, ly + 12, lz, STEEL_MID);
    }
    // Ridged anti-slip titanium rungs every 5 voxels
    if (step % 5 === 0) {
      gantry.box(156, ly, lz - 1, 163, ly, lz, (_, __, z) =>
        z === lz ? TITANIUM_BRIGHT : TITANIUM_DARK
      );
    }
  }

  // Overhanging Jib Crane Arm + Caged Blazing Industrial Hangar Floodlight (left catwalk)
  gantry.box(30, 105, 60, 38, 156, 68, (x, y, z) => steelPlateTex(x, y, z, false));
  gantry.box(30, 154, 60, 72, 161, 68, (x, y, z) =>
    y === 154 ? hazardStripeTex(x, y, z) : steelPlateTex(x, y, z, true)
  );
  // Diagonal brace strut under jib arm
  for (let d = 0; d < 22; d++) {
    gantry.box(38 + d, 134 + d, 62, 40 + d, 136 + d, 66, STEEL_MID);
  }
  // Ribbed dark steel industrial floodlight hood + wire cage + warm glowing core!
  gantry.box(62, 146, 58, 74, 154, 70, (x, y, z) => steelPlateTex(x, y, z, false));
  gantry.box(60, 142, 56, 76, 146, 72, STEEL_DEEP); // flared metal reflector shroud
  gantry.box(62, 136, 58, 74, 141, 70, (x, y, z) => {
    const onShell = x === 62 || x === 74 || y === 136 || z === 58 || z === 70;
    if (onShell) {
      const cageBar = (x % 4 === 2 && z % 4 === 2) || y === 136 && (x === 68 || z === 64);
      return cageBar ? STEEL_DARK : GLASS_CAGE;
    }
    const core = x >= 65 && x <= 71 && y >= 138 && y <= 140 && z >= 61 && z <= 67;
    return core ? LAMP_CORE : LAMP_WARM;
  });
  // Secondary overhead catwalk ceiling spot on right bridge
  gantry.box(148, 104, 58, 154, 107, 64, STEEL_DARK);
  gantry.box(149, 102, 59, 153, 103, 63, LAMP_WARM);

  // ==========================================================================
  // NODE 3+: 4× ULTRA-HD RIGGED VANGUARD MECH (standing on central pad Y=10..124)
  // ==========================================================================

  // --- MECH TORSO (64 × 56 × 48) ---
  const mTorso = createVoxelWriter([64, 56, 48]);
  // Heavy hydraulic waist core & twin chrome shock pistons (Y=0..14)
  mTorso.box(16, 0, 12, 47, 13, 35, (x, y, z) =>
    y % 3 === 0 ? STEEL_VOID : armorTex(x, y, z, 'dark')
  );
  // Exposed chrome hydraulic waist pistons on left/right sides
  mTorso.cylY(15, 24, 2, 14, 2.5, 2.5, (_, y) => (y % 4 === 0 ? TITANIUM_DARK : TITANIUM_BRIGHT));
  mTorso.cylY(48, 24, 2, 14, 2.5, 2.5, (_, y) => (y % 4 === 0 ? TITANIUM_DARK : TITANIUM_BRIGHT));
  // Broad chamfered main armored torso hull (Y=14..49)
  mTorso.box(8, 14, 8, 55, 49, 38, (x, y, z) => {
    // Chamfer outer corners for sculptural armored silhouette
    const dx = Math.min(x - 8, 55 - x);
    const dy = Math.min(y - 14, 49 - y);
    const dz = Math.min(z - 8, 38 - z);
    if (dx + dz < 4 || dx + dy < 3) return 0;
    return armorTex(x, y, z, 'mid');
  });
  // Sculpted layered titanium front chest armor breastplate (Z=38..44, Y=18..46)
  mTorso.box(12, 18, 38, 51, 45, 43, (x, y, z) => {
    const dx = Math.min(x - 12, 51 - x);
    const dy = Math.min(y - 18, 45 - y);
    if (dx + dy < 4) return 0;
    // Recessed louvered radiator vents on left & right pecs
    if (z >= 42 && y >= 22 && y <= 40 && ((x >= 15 && x <= 20) || (x >= 43 && x <= 48))) {
      return y % 2 === 0 ? STEEL_VOID : TITANIUM_DARK;
    }
    return armorTex(x, y, z, z === 43 ? 'titanium' : 'light');
  });
  // Deeply recessed glowing Arc-Reactor Chest Core (X=22..41, Y=23..40, Z=39..45)
  mTorso.box(22, 23, 39, 41, 40, 44, (x, y, z) => {
    const r = Math.hypot(x - 31.5, y - 31.5);
    if (r > 9.5) return armorTex(x, y, z, 'dark');
    if (r > 7.5) return z === 44 ? TITANIUM_BRIGHT : STEEL_VOID; // circular titanium reactor bezel
    if (z === 44) return GLASS_VISOR; // refractive armored glass lens cover
    if (r < 3.6) return OPTIC_CORE;   // incandescent white-cyan heart
    if (r < 6.0) return OPTIC_CYAN;   // glowing plasma ring
    return OPTIC_DEEP;
  });
  // Hazard-striped heavy shoulder collar bumpers (Y=45..53)
  mTorso.box(8, 45, 13, 19, 53, 34, (x, y, z) =>
    y >= 52 || x === 8 || x === 19 ? STEEL_DARK : hazardStripeTex(x, y, z)
  );
  mTorso.box(44, 45, 13, 55, 53, 34, (x, y, z) =>
    y >= 52 || x === 44 || x === 55 ? STEEL_DARK : hazardStripeTex(x, y, z)
  );
  // Reinforced neck turret collar ring
  mTorso.cylY(31.5, 23.5, 49, 52, 11.5, 10.5, (x, y, z) => armorTex(x, y, z, 'dark'));
  // Dorsal fusion reactor pack & twin titanium exhaust pylons (-Z back, Z=0..9)
  mTorso.box(14, 18, 2, 49, 44, 9, (x, y, z) =>
    z === 2 && y % 3 === 0 && x >= 19 && x <= 44 ? STEEL_VOID : armorTex(x, y, z, 'dark')
  );
  // Twin glowing amber dorsal heat-vent slits
  mTorso.box(20, 24, 1, 26, 36, 2, (_, y) => (y % 3 === 0 ? STEEL_VOID : LAMP_AMBER));
  mTorso.box(37, 24, 1, 43, 36, 2, (_, y) => (y % 3 === 0 ? STEEL_VOID : LAMP_AMBER));
  // Twin tall brushed titanium exhaust stacks (Y=40..55)
  mTorso.cylY(18, 5, 40, 55, 3.6, 3.2, (x, y, z) =>
    y >= 53 ? STEEL_VOID : armorTex(x, y, z, 'titanium')
  );
  mTorso.cylY(45, 5, 40, 55, 3.6, 3.2, (x, y, z) =>
    y >= 53 ? STEEL_VOID : armorTex(x, y, z, 'titanium')
  );

  // --- MECH HEAD (32 × 32 × 32) ---
  const mHead = createVoxelWriter([32, 32, 32]);
  // Articulated dark hydraulic neck (Y=0..7)
  mHead.cylY(15.5, 15.5, 0, 7, 7.2, 6.4, (x, y, z) =>
    y % 2 === 0 ? STEEL_VOID : armorTex(x, y, z, 'dark')
  );
  // Chamfered armored helmet cranium (X=4..27, Y=7..26, Z=4..26)
  mHead.box(4, 7, 4, 27, 26, 26, (x, y, z) => {
    const dx = Math.min(x - 4, 27 - x);
    const dy = Math.min(y - 7, 26 - y);
    const dz = Math.min(z - 4, 26 - z);
    if (dx + dz < 3 || dy + dz < 2 || dx + dy < 2) return 0;
    return armorTex(x, y, z, 'light');
  });
  // Sculpted armored titanium brow crest & crown ridge (Y=25..30)
  mHead.box(8, 25, 6, 23, 29, 24, (x, y, z) => armorTex(x, y, z, 'titanium'));
  mHead.box(13, 29, 8, 18, 30, 22, HAZARD_AMBER);
  // Recessed glowing cyan optical visor array behind clear armored glass! (Y=13..20, Z=25..29)
  mHead.box(7, 13, 24, 24, 20, 27, (x, y, z) => {
    if (x === 7 || x === 24 || y === 13 || y === 20) return STEEL_VOID;
    if (z === 27) return GLASS_VISOR;
    const isCoreBand = y >= 15 && y <= 18 && x >= 10 && x <= 21;
    const splitLine = x === 15 || x === 16;
    if (splitLine && y >= 14 && y <= 19) return OPTIC_DEEP;
    return isCoreBand ? OPTIC_CORE : OPTIC_CYAN;
  });
  // Heavy armored chin guard with dark respirator grille slits
  mHead.box(9, 8, 25, 22, 12, 28, (x, y, z) =>
    z === 28 && y % 2 === 0 && x >= 12 && x <= 19 ? STEEL_VOID : armorTex(x, y, z, 'dark')
  );
  // Side ear sensor pods with green/amber telemetry LEDs
  mHead.box(2, 12, 11, 4, 21, 20, (x, y, z) => armorTex(x, y, z, 'dark'));
  mHead.box(27, 12, 11, 29, 21, 20, (x, y, z) => armorTex(x, y, z, 'dark'));
  mHead.set(2, 17, 18, STATUS_GREEN);
  mHead.set(29, 17, 18, STATUS_GREEN);

  // --- MECH ARMS (28 × 60 × 28 each) ---
  const makeMechArm = (isLeft: boolean) => {
    const a = createVoxelWriter([28, 60, 28]);
    // Massive layered beveled shoulder pauldron (Y=38..58)
    a.box(2, 38, 2, 25, 57, 25, (x, y, z) => {
      const dx = Math.min(x - 2, 25 - x);
      const dy = Math.min(y - 38, 57 - y);
      const dz = Math.min(z - 2, 25 - z);
      if (dx + dy < 3 || dz + dy < 3) return 0;
      return armorTex(x, y, z, 'light');
    });
    // Outer hazard safety stripe plate & louver vents on pauldron
    const outerX0 = isLeft ? 22 : 1;
    const outerX1 = isLeft ? 26 : 5;
    a.box(outerX0, 42, 7, outerX1, 53, 20, (x, y, z) =>
      y === 42 || y === 53 || z === 7 || z === 20 ? STEEL_DARK : hazardStripeTex(x, y, z)
    );
    // Upper arm dark mechanical bicep + chrome hydraulic pistons (Y=22..38)
    a.box(7, 22, 7, 20, 38, 20, (x, y, z) => armorTex(x, y, z, 'dark'));
    a.cylY(6, 14, 24, 37, 2.0, 2.0, TITANIUM_BRIGHT);
    a.cylY(21, 14, 24, 37, 2.0, 2.0, TITANIUM_BRIGHT);
    // Cylindrical brushed titanium elbow joint rotor (Y=19..24)
    a.box(5, 19, 8, 22, 24, 19, (x, y, z) => armorTex(x, y, z, 'titanium'));
    // Heavy chamfered forearm gauntlet (Y=6..21)
    a.box(3, 6, 3, 24, 21, 24, (x, y, z) => {
      const dx = Math.min(x - 3, 24 - x);
      const dz = Math.min(z - 3, 24 - z);
      if (dx + dz < 3) return 0;
      return armorTex(x, y, z, 'mid');
    });
    // Glowing cyan wrist diagnostic emitter strip on outer gauntlet
    const wristX = isLeft ? 24 : 3;
    a.box(wristX, 11, 10, wristX, 16, 17, (_, y, z) =>
      y === 11 || y === 16 || z === 10 || z === 17 ? STEEL_VOID : (y >= 13 && y <= 14 ? OPTIC_CORE : OPTIC_CYAN)
    );
    // Articulated heavy titanium 3-fingered mechanical manipulator claw (Y=0..6)
    a.box(7, 3, 7, 20, 6, 20, (x, y, z) => armorTex(x, y, z, 'dark'));
    a.box(6, 0, 17, 10, 4, 21, (x, y, z) => armorTex(x, y, z, 'titanium'));
    a.box(17, 0, 17, 21, 4, 21, (x, y, z) => armorTex(x, y, z, 'titanium'));
    a.box(11, 0, 6, 16, 4, 10, (x, y, z) => armorTex(x, y, z, 'titanium'));
    return a;
  };
  const mArmL = makeMechArm(true);
  const mArmR = makeMechArm(false);

  // --- MECH LEGS (28 × 60 × 36 each) ---
  const makeMechLeg = () => {
    const l = createVoxelWriter([28, 60, 36]);
    // Heavy beveled armored thigh (Y=35..58, Z=7..27)
    l.box(3, 35, 7, 24, 58, 27, (x, y, z) => {
      const dx = Math.min(x - 3, 24 - x);
      const dz = Math.min(z - 7, 27 - z);
      if (dx + dz < 3) return 0;
      return armorTex(x, y, z, 'mid');
    });
    // Exposed chrome thigh hydraulic piston on rear (-Z)
    l.cylY(14, 6, 36, 54, 2.2, 2.2, TITANIUM_BRIGHT);
    // Heavy articulated safety-amber armored knee guard with rivets (Y=26..37, Z=21..31)
    l.box(6, 26, 21, 21, 37, 30, (x, y, z) => {
      if (x === 6 || x === 21 || y === 26 || y === 37) return STEEL_DARK;
      if (z === 30 && (x === 8 || x === 19) && (y === 28 || y === 35)) return TITANIUM_BRIGHT;
      return y >= 31 && y <= 33 ? HAZARD_YELLOW : HAZARD_AMBER;
    });
    // Mechanical knee joint drum behind knee guard
    l.box(5, 27, 9, 22, 35, 22, (x, y, z) => armorTex(x, y, z, 'dark'));
    // Heavy sculpted armored shin greave (Y=9..28, Z=7..27)
    l.box(3, 9, 7, 24, 28, 27, (x, y, z) => {
      const dx = Math.min(x - 3, 24 - x);
      const dz = Math.min(z - 7, 27 - z);
      if (dx + dz < 3) return 0;
      return armorTex(x, y, z, 'light');
    });
    // Ankle hydraulic struts (front & rear)
    l.cylY(9, 26, 7, 16, 1.8, 1.8, TITANIUM_MID);
    l.cylY(18, 26, 7, 16, 1.8, 1.8, TITANIUM_MID);
    // Wide planted heavy armored mech foot with twin stabilizer toe claws & heel spur (Y=0..9)
    l.box(3, 1, 3, 24, 8, 30, (x, y, z) => {
      if (y === 8 && (z < 7 || z > 27)) return 0;
      return armorTex(x, y, z, 'dark');
    });
    // Rubberized grip sole tread (Y=0)
    l.box(3, 0, 3, 24, 0, 31, (x, _, z) => (z % 4 === 0 ? STEEL_VOID : CABLE_RUBBER));
    // Twin brushed titanium front toe claws (Z=27..35)
    l.box(4, 1, 27, 11, 5, 35, (x, y, z) => (y >= 4 && z >= 33 ? 0 : armorTex(x, y, z, 'titanium')));
    l.box(16, 1, 27, 23, 5, 35, (x, y, z) => (y >= 4 && z >= 33 ? 0 : armorTex(x, y, z, 'titanium')));
    // Heel stabilizer spur
    l.box(9, 1, 0, 18, 5, 4, (x, y, z) => armorTex(x, y, z, 'titanium'));
    return l;
  };
  const mLegL = makeMechLeg();
  const mLegR = makeMechLeg();

  const diagClip: AnimationClip = {
    id: 'clip-hangar-diag',
    name: 'Standby Scan',
    duration: 3.0,
    tracks: {
      'mh-torso': [
        kf(0.0, [0, 62, 0], [0, 0, 0]),
        kf(1.5, [0, 64.2, 0], [-1.5, 0, 0]),
        kf(3.0, [0, 62, 0], [0, 0, 0]),
      ],
      'mh-head': [
        kf(0.0, [0, 50, 0], [0, 0, 0]),
        kf(0.9, [0, 50, 0], [3, 18, 0]),
        kf(2.1, [0, 50, 0], [-2, -16, 0]),
        kf(3.0, [0, 50, 0], [0, 0, 0]),
      ],
      'mh-arm-l': [
        kf(0.0, [30, 40, 0], [0, 0, 6]),
        kf(1.5, [30, 40, 0], [6, 0, 10]),
        kf(3.0, [30, 40, 0], [0, 0, 6]),
      ],
      'mh-arm-r': [
        kf(0.0, [-30, 40, 0], [0, 0, -6]),
        kf(1.5, [-30, 40, 0], [-8, 0, -10]),
        kf(3.0, [-30, 40, 0], [0, 0, -6]),
      ],
    },
  };

  const nodes: SceneNode[] = [
    {
      id: 'mh-ctrl',
      name: 'Mech Hangar Bay (Controller)',
      parentId: null,
      children: ['mh-floor', 'mh-gantry', 'mh-mech-ctrl'],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
      isController: true,
    },
    {
      id: 'mh-floor',
      name: 'Hangar Deck & Props',
      parentId: 'mh-ctrl',
      children: [],
      size: floor.size,
      voxels: floor.voxels,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [96, 0, 96],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'mh-gantry',
      name: 'Gantry Truss & Crane Lamp',
      parentId: 'mh-ctrl',
      children: [],
      size: gantry.size,
      voxels: gantry.voxels,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [96, 0, 96],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'mh-mech-ctrl',
      name: 'Vanguard Mech (Rig)',
      parentId: 'mh-ctrl',
      children: ['mh-torso', 'mh-leg-l', 'mh-leg-r'],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      position: [0, 10, 0],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
      isController: true,
    },
    {
      id: 'mh-torso',
      name: 'Mech Torso',
      parentId: 'mh-mech-ctrl',
      children: ['mh-head', 'mh-arm-l', 'mh-arm-r'],
      size: mTorso.size,
      voxels: mTorso.voxels,
      position: [0, 62, 0],
      rotation: [0, 0, 0],
      pivot: [32, 8, 24],
      visible: true,
      locked: false,
      keyframes: diagClip.tracks['mh-torso'] || [],
    },
    {
      id: 'mh-head',
      name: 'Mech Head',
      parentId: 'mh-torso',
      children: [],
      size: mHead.size,
      voxels: mHead.voxels,
      position: [0, 50, 0],
      rotation: [0, 0, 0],
      pivot: [16, 0, 16],
      visible: true,
      locked: false,
      keyframes: diagClip.tracks['mh-head'] || [],
    },
    {
      id: 'mh-arm-l',
      name: 'Mech Left Arm',
      parentId: 'mh-torso',
      children: [],
      size: mArmL.size,
      voxels: mArmL.voxels,
      position: [30, 40, 0],
      rotation: [0, 0, 6],
      pivot: [14, 48, 14],
      visible: true,
      locked: false,
      keyframes: diagClip.tracks['mh-arm-l'] || [],
    },
    {
      id: 'mh-arm-r',
      name: 'Mech Right Arm',
      parentId: 'mh-torso',
      children: [],
      size: mArmR.size,
      voxels: mArmR.voxels,
      position: [-30, 40, 0],
      rotation: [0, 0, -6],
      pivot: [14, 48, 14],
      visible: true,
      locked: false,
      keyframes: diagClip.tracks['mh-arm-r'] || [],
    },
    {
      id: 'mh-leg-l',
      name: 'Mech Left Leg',
      parentId: 'mh-mech-ctrl',
      children: [],
      size: mLegL.size,
      voxels: mLegL.voxels,
      position: [16, 56, 0],
      rotation: [0, 0, 0],
      pivot: [14, 56, 18],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'mh-leg-r',
      name: 'Mech Right Leg',
      parentId: 'mh-mech-ctrl',
      children: [],
      size: mLegR.size,
      voxels: mLegR.voxels,
      position: [-16, 56, 0],
      rotation: [0, 0, 0],
      pivot: [14, 56, 18],
      visible: true,
      locked: false,
      keyframes: [],
    },
  ];

  return { nodes, palette, clips: [diagClip] };
}

// ============================================================================
// 4. MODULAR SCOUT HOVERCRAFT — 256-SCALE ULTRA-HD EDITION
// Exploded-view sci-fi tactical dropship / hovercraft featuring:
//   - Faceted tinted refractive glass canopy with internal roll-frame & HUD
//   - Twin multi-blade cylindrical jet turbines with glowing amber afterburners
//   - Detachable armored side cowling shields with vents & nav trim
//   - Heavy armored fuselage with open tandem cockpit, glowing emerald reactor
//     core, external hydraulic conduits, chin autocannon & 4 VTOL jet plumes
//   - Dual concentric metallic repulsor gyro rings
//   - Articulated heavy hydraulic A-frame landing skids with cyan LED rails
//   - 2 animation clips: Exploded View (default hero) & Hover Cruise (assembled)
// ============================================================================
export function createModularHovercraftPreset(): PresetSceneResult {
  // Curated 26-material sci-fi industrial palette (indices 180..205)
  const ARMOR_VOID = 180;
  const ARMOR_CHARCOAL = 181;
  const ARMOR_DARK = 182;
  const ARMOR_SLATE = 183;
  const ARMOR_MID = 184;
  const ARMOR_LIGHT = 185;
  const ARMOR_EDGE = 186;
  const PANEL_SEAM = 187;
  const STEEL_DARK = 188;
  const TITANIUM = 189;
  const CHROME_PISTON = 190;
  const COPPER_PIPE = 191;
  const BRONZE_FITTING = 192;
  const SEAT_LEATHER = 193;
  const SEAT_PAD = 194;
  const CANOPY_GLASS = 195;
  const GLASS_DARK = 196;
  const THRUSTER_CORE = 197;
  const THRUSTER_AMBER = 198;
  const TURBINE_GLOW = 199;
  const REACTOR_CORE = 200;
  const REACTOR_GLOW = 201;
  const NAV_CYAN = 202;
  const CABLE_ORANGE = 203;
  const ACCENT_BLUE = 204;
  const RUBBER_TREAD = 205;

  const palette = buildCuratedPalette([
    { idx: ARMOR_VOID, hex: '#14181f', roughness: 0.72, metalness: 0.30 },
    { idx: ARMOR_CHARCOAL, hex: '#1e2530', roughness: 0.62, metalness: 0.36 },
    { idx: ARMOR_DARK, hex: '#2c3645', roughness: 0.54, metalness: 0.42 },
    { idx: ARMOR_SLATE, hex: '#3d4a5d', roughness: 0.48, metalness: 0.46 },
    { idx: ARMOR_MID, hex: '#506075', roughness: 0.44, metalness: 0.48 },
    { idx: ARMOR_LIGHT, hex: '#6c7e96', roughness: 0.38, metalness: 0.52 },
    { idx: ARMOR_EDGE, hex: '#8598b0', roughness: 0.34, metalness: 0.58 },
    { idx: PANEL_SEAM, hex: '#1a2029', roughness: 0.78, metalness: 0.25 },
    { idx: STEEL_DARK, hex: '#333b47', materialType: 'metal', roughness: 0.36, metalness: 0.86 },
    { idx: TITANIUM, hex: '#aeb9c7', materialType: 'metal', roughness: 0.22, metalness: 0.92 },
    { idx: CHROME_PISTON, hex: '#d7e0eb', materialType: 'metal', roughness: 0.14, metalness: 0.96 },
    { idx: COPPER_PIPE, hex: '#b86c3e', materialType: 'metal', roughness: 0.32, metalness: 0.84 },
    { idx: BRONZE_FITTING, hex: '#8c5a3c', materialType: 'metal', roughness: 0.40, metalness: 0.78 },
    { idx: SEAT_LEATHER, hex: '#3b3532', roughness: 0.82 },
    { idx: SEAT_PAD, hex: '#594e46', roughness: 0.76 },
    { idx: CANOPY_GLASS, hex: '#3b6ea5', materialType: 'glass', roughness: 0.05, opacity: 0.44, ior: 1.50 },
    { idx: GLASS_DARK, hex: '#23456b', materialType: 'glass', roughness: 0.06, opacity: 0.52, ior: 1.52 },
    { idx: THRUSTER_CORE, hex: '#fff7d6', materialType: 'emissive', roughness: 0.12, emissive: 4.0 },
    { idx: THRUSTER_AMBER, hex: '#ff8a1f', materialType: 'emissive', roughness: 0.18, emissive: 3.1 },
    { idx: TURBINE_GLOW, hex: '#ff6d14', materialType: 'emissive', roughness: 0.22, emissive: 2.6 },
    { idx: REACTOR_CORE, hex: '#a7f3d0', materialType: 'emissive', roughness: 0.14, emissive: 3.4 },
    { idx: REACTOR_GLOW, hex: '#10b981', materialType: 'emissive', roughness: 0.20, emissive: 2.6 },
    { idx: NAV_CYAN, hex: '#38bdf8', materialType: 'emissive', roughness: 0.18, emissive: 2.8 },
    { idx: CABLE_ORANGE, hex: '#f97316', materialType: 'emissive', roughness: 0.28, emissive: 1.6 },
    { idx: ACCENT_BLUE, hex: '#3b6b94', roughness: 0.42, metalness: 0.45 },
    { idx: RUBBER_TREAD, hex: '#181b20', roughness: 0.90 },
  ]);

  // Deterministic micro-voxel armor plate shader (subtle panel seams & metallic speckle)
  const hullTone = (x: number, y: number, z: number, base: number = ARMOR_MID): number => {
    const h = hash3(x, y, z);
    if ((z % 16 === 0 && (x + y) % 2 === 0) || (y % 12 === 0 && z % 4 === 0)) {
      return base === ARMOR_DARK ? ARMOR_CHARCOAL : ARMOR_DARK;
    }
    if (h < 0.08) return Math.max(ARMOR_CHARCOAL, base - 1);
    if (h > 0.92) return Math.min(ARMOR_EDGE, base + 1);
    return base;
  };

  // =========================================================================
  // 1. MAIN FUSELAGE CHASSIS (76 x 52 x 160, +Z = Forward Nose)
  // =========================================================================
  const chassis = createVoxelWriter([76, 52, 160]);

  // Sculpted armored hull outer shell (Z = 8..153)
  for (let z = 8; z <= 153; z++) {
    let halfW = 28;
    let yMin = 15;
    let yMax = 45;

    if (z > 128) {
      // Tapered curved armored nose prow (Z = 129..153)
      const t = (z - 128) / 25;
      halfW = Math.round(27 - t * t * 11);
      yMin = Math.round(16 + t * t * 7);
      yMax = Math.round(37 - t * t * 6);
    } else if (z > 90) {
      // Forward cockpit body (Z = 91..128)
      const t = (z - 90) / 38;
      halfW = Math.round(28 - t * 2);
      yMin = 15;
      yMax = Math.round(45 - t * 8);
    } else if (z < 30) {
      // Tapered rear tail boom (Z = 8..29)
      const t = (30 - z) / 22;
      halfW = Math.round(28 - t * 7);
      yMin = Math.round(15 + t * t * 12);
      yMax = Math.round(45 - t * 3);
    }

    const x0 = 38 - halfW;
    const x1 = 37 + halfW;

    for (let y = yMin; y <= yMax; y++) {
      // Chamfer top & bottom longitudinal hull chines for sleek stealth-gunship cross-section
      const topInset = y >= yMax - 2 ? (y - (yMax - 3)) * 2 : 0;
      const botInset = y <= yMin + 2 ? ((yMin + 3) - y) * 2 : 0;
      const inset = Math.max(topInset, botInset);
      const lx0 = x0 + inset;
      const lx1 = x1 - inset;

      for (let x = lx0; x <= lx1; x++) {
        const isOuter = x <= lx0 + 2 || x >= lx1 - 2 || y <= yMin + 2 || y >= yMax - 2 || z <= 10 || z >= 151;
        if (!isOuter) continue;
        let col = ARMOR_MID;
        if (y >= yMax - 2) col = ARMOR_LIGHT;
        else if (y <= yMin + 3) col = ARMOR_DARK;
        else if (x === lx0 || x === lx1) col = z > 128 ? ARMOR_LIGHT : ARMOR_SLATE;
        chassis.set(x, y, z, hullTone(x, y, z, col));
      }
    }
  }

  // Solid internal floor & structural bulkheads so interior is watertight in Path Tracer
  chassis.box(16, 16, 26, 59, 24, 134, ARMOR_CHARCOAL);
  chassis.box(16, 25, 22, 59, 41, 80, ARMOR_DARK);

  // Heavy stepped armored nose bumper ribs & vertical strakes (matching reference nose!)
  for (const bx of [24, 25, 31, 32, 43, 44, 50, 51]) {
    for (let y = 21; y <= 33; y++) {
      const zFace = y <= 24 || y >= 31 ? 152 : 154;
      chassis.set(bx, y, zFace, ARMOR_CHARCOAL);
      chassis.set(bx, y, zFace - 1, ARMOR_DARK);
    }
  }
  // Horizontal nose bumper bars & front louver slots
  chassis.box(22, 26, 152, 53, 27, 154, ARMOR_LIGHT);
  chassis.box(23, 29, 152, 52, 29, 153, ARMOR_CHARCOAL);
  chassis.box(24, 23, 151, 51, 24, 153, ARMOR_DARK);

  // Side armored hull rub-rails & layered side plates
  for (const side of [-1, 1]) {
    const sxOuter = side < 0 ? 9 : 66;
    const sxInner = side < 0 ? 10 : 65;
    // Upper armored shoulder spine along mid/rear fuselage
    chassis.box(
      Math.min(sxOuter, sxInner),
      35,
      20,
      Math.max(sxOuter, sxInner),
      42,
      86,
      (x, y, z) => hullTone(x, y, z, y === 42 ? ARMOR_EDGE : ARMOR_LIGHT)
    );
    // Lower armored skirt chine
    chassis.box(
      Math.min(sxOuter, sxInner),
      18,
      30,
      Math.max(sxOuter, sxInner),
      21,
      120,
      (x, y, z) => hullTone(x, y, z, ARMOR_DARK)
    );

    // Rear horizontal slatted cooling louvers (Z = 14..32) — signature detail from screenshot!
    for (let z = 14; z <= 32; z += 3) {
      chassis.box(sxOuter, 27, z, sxOuter, 34, z + 1, ARMOR_VOID);
      chassis.box(sxOuter, 27, z + 2, sxOuter, 34, z + 2, ARMOR_LIGHT);
    }

    // Recessed Mid-Hull Glowing Emerald Reactor Core Bay (Z = 56..78, Y = 22..38)
    const bayX0 = side < 0 ? 9 : 60;
    const bayX1 = side < 0 ? 15 : 66;
    chassis.box(bayX0, 22, 56, bayX1, 38, 78, 0); // Carve deep recess
    // Inner back wall of reactor bay
    const backWallX = side < 0 ? 16 : 59;
    chassis.box(backWallX, 22, 56, backWallX, 38, 78, ARMOR_VOID);
    // Metallic frame & clamping ribs around bay opening
    chassis.box(sxOuter, 21, 55, sxOuter, 39, 57, STEEL_DARK);
    chassis.box(sxOuter, 21, 77, sxOuter, 39, 79, STEEL_DARK);
    chassis.box(sxOuter, 21, 55, sxOuter, 22, 79, TITANIUM);
    chassis.box(sxOuter, 38, 55, sxOuter, 39, 79, TITANIUM);
    // Glowing emerald reactor core & vertical titanium containment bars
    const coreX0 = side < 0 ? 12 : 61;
    const coreX1 = side < 0 ? 15 : 63;
    chassis.box(coreX0, 25, 62, coreX1, 35, 72, REACTOR_GLOW);
    chassis.box(coreX0, 27, 64, coreX1, 33, 70, REACTOR_CORE);
    const barX = side < 0 ? 11 : 64;
    chassis.box(barX, 23, 61, barX, 37, 62, TITANIUM);
    chassis.box(barX, 23, 72, barX, 37, 73, TITANIUM);
    chassis.box(barX, 29, 58, barX, 31, 76, STEEL_DARK);

    // Secondary Recessed Electronics & Glowing Orange/Green Wiring Bay (Z = 36..52, Y = 23..36)
    chassis.box(bayX0, 23, 36, bayX1, 36, 52, 0);
    chassis.box(backWallX, 23, 36, backWallX, 36, 52, ARMOR_VOID);
    const wireX = side < 0 ? 13 : 62;
    chassis.box(wireX, 25, 38, wireX, 26, 50, REACTOR_GLOW);  // Lower glowing green bus
    chassis.box(wireX, 30, 38, wireX, 31, 47, CABLE_ORANGE);  // Mid glowing orange conduit
    chassis.box(wireX, 33, 42, wireX, 34, 50, CABLE_ORANGE);  // Upper orange jumper
    chassis.box(wireX, 28, 44, wireX, 33, 45, TITANIUM);      // Vertical junction coupler
    chassis.box(sxOuter, 22, 35, sxOuter, 37, 36, STEEL_DARK);
    chassis.box(sxOuter, 22, 52, sxOuter, 37, 53, STEEL_DARK);

    // External Forward Hull Hydraulic Conduits & Pipe Clamps (Z = 84..124)
    const pipeX = side < 0 ? 10 : 65;
    const pipeOut = side < 0 ? 8 : 67;
    chassis.box(pipeOut, 23, 86, pipeX, 25, 118, STEEL_DARK);
    chassis.box(pipeOut, 28, 92, pipeX, 29, 112, TITANIUM);
    // Vertical pipe elbow & flanged couplings
    chassis.box(pipeOut, 23, 116, pipeX, 31, 119, STEEL_DARK);
    chassis.box(pipeOut, 22, 94, pipeOut, 30, 96, COPPER_PIPE);
    chassis.box(pipeOut, 22, 106, pipeOut, 30, 108, COPPER_PIPE);
    // Recessed intake gill vents forward of pipes
    for (let z = 122; z <= 134; z += 4) {
      chassis.box(side < 0 ? 12 : 63, 24, z, side < 0 ? 14 : 61, 29, z + 1, ARMOR_VOID);
    }
  }

  // Open Recessed Cockpit Tub (carved cleanly so pilot seats & green HUD glow when canopy lifts!)
  chassis.box(19, 25, 84, 56, 48, 128, 0);
  // Sculpted cockpit coaming rim
  chassis.box(17, 37, 82, 19, 42, 124, ARMOR_DARK);
  chassis.box(56, 37, 82, 58, 42, 124, ARMOR_DARK);
  chassis.box(19, 36, 125, 56, 39, 129, ARMOR_CHARCOAL);
  // Cockpit floor & footwells
  chassis.box(19, 24, 84, 56, 25, 128, ARMOR_CHARCOAL);
  // Front dashboard console & glowing green holographic displays
  chassis.box(22, 26, 120, 53, 34, 127, ARMOR_DARK);
  chassis.box(25, 30, 119, 35, 33, 120, REACTOR_GLOW); // Left MFD display
  chassis.box(40, 30, 119, 50, 33, 120, REACTOR_GLOW); // Right MFD display
  chassis.box(36, 31, 119, 39, 32, 120, NAV_CYAN);     // Center artificial horizon
  chassis.box(22, 28, 114, 24, 30, 122, CABLE_ORANGE); // Side switch indicator strip
  chassis.box(51, 28, 114, 53, 30, 122, CABLE_ORANGE);
  // Twin Side-by-Side / Tandem Tactical Flight Seats with contoured headrests
  const buildPilotSeat = (sx0: number, sz0: number) => {
    chassis.box(sx0, 26, sz0, sx0 + 11, 29, sz0 + 11, SEAT_LEATHER); // Cushion
    chassis.box(sx0 + 1, 30, sz0, sx0 + 10, 41, sz0 + 3, SEAT_LEATHER); // High seatback
    chassis.box(sx0 + 2, 31, sz0 + 3, sx0 + 9, 39, sz0 + 4, SEAT_PAD); // Padded insert
    chassis.box(sx0 + 3, 41, sz0, sx0 + 8, 44, sz0 + 3, ARMOR_DARK); // Armored headrest
    chassis.box(sx0, 29, sz0 + 2, sx0 + 1, 33, sz0 + 10, ARMOR_CHARCOAL); // Left armrest
    chassis.box(sx0 + 10, 29, sz0 + 2, sx0 + 11, 33, sz0 + 10, ARMOR_CHARCOAL); // Right armrest
  };
  buildPilotSeat(23, 102);
  buildPilotSeat(41, 102);
  // Rear tactical equipment rack & glowing green status console behind seats
  chassis.box(22, 26, 85, 53, 41, 96, ARMOR_CHARCOAL);
  chassis.box(25, 30, 96, 35, 37, 97, TITANIUM);
  chassis.box(39, 31, 96, 49, 37, 97, REACTOR_GLOW);
  chassis.box(41, 33, 97, 47, 35, 97, REACTOR_CORE);

  // Under-Nose Chin Autocannon Turret (Z = 122..159, Y = 7..16)
  chassis.box(30, 11, 124, 45, 16, 140, ARMOR_CHARCOAL); // Turret ring mount
  chassis.box(33, 7, 128, 42, 12, 143, ARMOR_DARK);      // Receiver housing
  chassis.box(36, 8, 143, 39, 10, 157, STEEL_DARK);      // Heavy main barrel
  chassis.box(35, 8, 155, 40, 10, 159, TITANIUM);        // Slotted muzzle brake
  chassis.box(36, 9, 159, 39, 9, 159, ARMOR_VOID);       // Barrel bore
  // Chin optical targeting sensor (glowing cyan-green)
  chassis.box(29, 8, 134, 32, 11, 140, ARMOR_DARK);
  chassis.box(30, 9, 140, 31, 10, 141, REACTOR_CORE);

  // Rear top dorsal spine & engine mounting deck (Z = 18..82)
  chassis.box(24, 44, 24, 51, 48, 76, (x, y, z) => hullTone(x, y, z, ARMOR_SLATE));
  chassis.box(34, 47, 30, 41, 49, 72, TITANIUM); // Central dorsal rail

  // 4 Underside VTOL Hover Thruster Nozzles + Glowing Inverted-Cone Jet Plumes (Y = 0..15)
  const vtolCoords: [number, number][] = [
    [24, 96],
    [51, 96],
    [24, 40],
    [51, 40],
  ];
  for (const [vx, vz] of vtolCoords) {
    // Upper ribbed titanium gimbal collar (Y = 10..15)
    for (let y = 10; y <= 15; y++) {
      const r = y >= 13 ? 6.2 : 5.2;
      for (let dz = -7; dz <= 7; dz++) {
        for (let dx = -7; dx <= 7; dx++) {
          const d = Math.hypot(dx, dz);
          if (d <= r) {
            const col = y === 12 ? TITANIUM : y % 2 === 0 ? STEEL_DARK : ARMOR_CHARCOAL;
            chassis.set(vx + dx, y, vz + dz, col);
          }
        }
      }
    }
    // Flared nozzle rim (Y = 8..9)
    for (let y = 8; y <= 9; y++) {
      for (let dz = -6; dz <= 6; dz++) {
        for (let dx = -6; dx <= 6; dx++) {
          const d = Math.hypot(dx, dz);
          if (d <= 5.4 && d >= 3.4) {
            chassis.set(vx + dx, y, vz + dz, y === 9 ? TITANIUM : BRONZE_FITTING);
          } else if (d < 3.4) {
            chassis.set(vx + dx, y, vz + dz, THRUSTER_CORE);
          }
        }
      }
    }
    // Glowing incandescent inverted-cone VTOL flame plume (Y = 1..7)
    for (let y = 1; y <= 7; y++) {
      const t = (y - 1) / 6; // 0 = sharp bottom tip, 1 = wide nozzle throat
      const rOuter = 0.8 + t * 3.1;
      const rCore = Math.max(0.5, t * 2.1);
      for (let dz = -4; dz <= 4; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.hypot(dx, dz);
          if (d <= rCore) {
            chassis.set(vx + dx, y, vz + dz, THRUSTER_CORE);
          } else if (d <= rOuter) {
            chassis.set(vx + dx, y, vz + dz, THRUSTER_AMBER);
          }
        }
      }
    }
  }

  // =========================================================================
  // 2. FACETED TINTED GLASS COCKPIT CANOPY (52 x 40 x 92, +Z = Forward)
  // =========================================================================
  const canopy = createVoxelWriter([52, 40, 92]);

  for (let z = 6; z <= 86; z++) {
    // Sleek faceted gunship canopy profile along Z
    let h = 34;
    let baseY = 2;
    if (z > 50) {
      // Sloped armored front windshield (Z = 51..86)
      const t = (z - 50) / 36;
      h = Math.round(34 - t * 28);
      baseY = Math.round(2 + t * 2);
    } else if (z < 20) {
      // Rear tapered roof fairing (Z = 6..19)
      const t = (20 - z) / 14;
      h = Math.round(34 - t * 14);
      baseY = Math.round(14 + t * 4);
    } else if (z < 34) {
      // Rear window sill steps up cleanly behind cockpit
      const t = (34 - z) / 14;
      baseY = Math.round(2 + t * 12);
    }

    for (let y = baseY; y <= h; y++) {
      const yFrac = (y - baseY) / Math.max(1, h - baseY);
      const halfW = Math.round(22 - yFrac * 7.5);
      const x0 = 26 - halfW;
      const x1 = 25 + halfW;

      for (let x = x0; x <= x1; x++) {
        const isWall = x <= x0 + 1 || x >= x1 - 1;
        const isRoof = y >= h - 1;
        const isFrontEdge = z >= 84;
        const isRearEdge = z <= 7;
        const isBaseSill = y <= baseY + 1;
        if (!isWall && !isRoof && !isFrontEdge && !isRearEdge) continue;

        // Crisp dark-steel canopy frame mullions & structural ribs (matching screenshot!)
        const onFrame =
          isBaseSill ||
          isFrontEdge ||
          isRearEdge ||
          (isRoof && (x <= x0 + 2 || x >= x1 - 2)) ||
          (z >= 49 && z <= 51) || // Mid B-pillar arch frame
          (z >= 29 && z <= 31) || // Rear C-pillar frame
          (z >= 68 && z <= 69 && isWall) || // Front side mullion
          (isRoof && (x === 25 || x === 26) && z >= 20 && z <= 52); // Center roof spine

        if (onFrame) {
          canopy.set(x, y, z, y === h ? ARMOR_SLATE : ARMOR_CHARCOAL);
        } else {
          // Thin 1-voxel clear tinted glass pane for crisp Path-Tracer refraction!
          const isOuterSkin = x === x0 || x === x1 || y === h || z === 85 || z === 7;
          if (isOuterSkin) {
            canopy.set(x, y, z, y >= h - 1 ? GLASS_DARK : CANOPY_GLASS);
          }
        }
      }
    }
  }
  // Subtle internal overhead avionics console & roll bar visible through glass!
  canopy.box(16, 26, 46, 35, 30, 50, ARMOR_CHARCOAL);
  canopy.box(21, 27, 50, 30, 29, 51, REACTOR_GLOW);
  canopy.box(16, 12, 34, 18, 28, 36, STEEL_DARK);
  canopy.box(33, 12, 34, 35, 28, 36, STEEL_DARK);

  // =========================================================================
  // 3. TWIN HEAVY CYLINDRICAL JET TURBINES (40 x 40 x 76, +Z = Front Intake)
  // =========================================================================
  const makeTurbinePod = (isLeft: boolean) => {
    const t = createVoxelWriter([40, 40, 76]);
    const cx = 19.5;
    const cy = 19.5;

    // Main multi-stage cylindrical turbine body (Z = 18..68)
    for (let z = 18; z <= 68; z++) {
      const isClampRing = z === 22 || z === 23 || z === 38 || z === 39 || z === 54 || z === 55 || z === 65 || z === 66;
      const isRecessGroove = z === 30 || z === 31 || z === 46 || z === 47;
      const rOuter = z >= 66 ? 16.5 - (z - 65) * 0.7 : isClampRing ? 17.6 : isRecessGroove ? 14.8 : 16.2;
      const rInner = z >= 56 ? 12.2 : 10.5;

      for (let y = 1; y <= 38; y++) {
        for (let x = 1; x <= 38; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const d = Math.hypot(dx, dy);
          if (d <= rOuter && d >= rInner) {
            const angle = Math.atan2(dy, dx);
            const sector = Math.floor(((angle + Math.PI) / (2 * Math.PI)) * 16);
            let col = ARMOR_SLATE;
            if (z >= 66) col = TITANIUM; // Polished intake lip
            else if (isClampRing) col = sector % 2 === 0 ? TITANIUM : STEEL_DARK;
            else if (isRecessGroove) col = ARMOR_CHARCOAL;
            else if (sector % 4 === 0 && z % 4 < 2) col = ARMOR_LIGHT;
            else col = hullTone(x, y, z, ARMOR_MID);
            t.set(x, y, z, col);
          }
        }
      }
    }

    // Deep recessed 12-blade radial compressor intake fan (Z = 54..63)
    for (let z = 54; z <= 61; z++) {
      for (let y = 7; y <= 32; y++) {
        for (let x = 7; x <= 32; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const d = Math.hypot(dx, dy);
          if (d <= 4.2 - (z - 54) * 0.35) {
            // Central pointed titanium spinner cone
            t.set(x, y, z, z >= 59 ? CHROME_PISTON : TITANIUM);
          } else if (d <= 12.2 && z >= 56 && z <= 59) {
            // Swept radial intake fan blades
            const angle = Math.atan2(dy, dx) + (z - 56) * 0.14;
            const bladePhase = ((angle + Math.PI * 4) * 12) / (2 * Math.PI);
            if (bladePhase - Math.floor(bladePhase) < 0.42) {
              t.set(x, y, z, z === 59 ? TITANIUM : STEEL_DARK);
            } else if (z === 56) {
              t.set(x, y, z, ARMOR_VOID); // Dark turbine interior backing
            }
          } else if (d <= 12.2 && z === 54) {
            t.set(x, y, z, ARMOR_VOID);
          }
        }
      }
    }

    // External mechanical manifolds, copper pipes & glowing orange injector ports on flanks!
    for (const side of [-1, 1]) {
      const mx = side < 0 ? 2 : 37;
      t.box(mx, 16, 26, mx + (side < 0 ? 2 : -2), 23, 52, STEEL_DARK);
      t.box(mx, 18, 28, mx, 21, 50, TITANIUM);
      // Warm glowing orange turbine core/injector vents (matching reference screenshot!)
      t.box(mx, 18, 32, mx + (side < 0 ? 1 : -1), 21, 36, TURBINE_GLOW);
      t.box(mx, 19, 33, mx, 20, 35, THRUSTER_CORE);
    }
    // Top & bottom copper cooling conduits
    t.box(17, 36, 24, 22, 38, 56, COPPER_PIPE);
    t.box(18, 37, 26, 21, 38, 54, BRONZE_FITTING);
    t.box(16, 1, 26, 23, 4, 54, STEEL_DARK);
    t.box(18, 1, 30, 21, 3, 48, COPPER_PIPE);

    // Inner fuselage mounting pylon stub (connects cleanly when assembled!)
    const mountX0 = isLeft ? 0 : 35;
    const mountX1 = isLeft ? 4 : 39;
    t.box(mountX0, 14, 28, mountX1, 25, 50, ARMOR_DARK);
    t.box(mountX0, 16, 32, mountX1, 23, 46, TITANIUM);

    // Rear Flared Afterburner Exhaust Nozzle & Glowing Amber-Gold Jet Core (Z = 4..18)
    for (let z = 4; z <= 18; z++) {
      const u = (18 - z) / 14; // 0 = engine junction, 1 = rear exhaust rim
      const rOut = 15.2 - u * 4.4;
      const rIn = 11.4 - u * 3.8;
      for (let y = 4; y <= 35; y++) {
        for (let x = 4; x <= 35; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const d = Math.hypot(dx, dy);
          if (d <= rOut && d >= rIn) {
            const angle = Math.atan2(dy, dx);
            const petal = Math.floor(((angle + Math.PI) / (2 * Math.PI)) * 12);
            if (z <= 10) {
              // Heated glowing orange exhaust petals (just like the reference screenshot!)
              t.set(x, y, z, petal % 2 === 0 ? THRUSTER_AMBER : TURBINE_GLOW);
            } else {
              t.set(x, y, z, petal % 2 === 0 ? STEEL_DARK : TITANIUM);
            }
          } else if (d < rIn && z >= 6 && z <= 14) {
            // Recessed white-hot afterburner chamber glow
            if (z >= 10 || d < rIn * 0.72) {
              t.set(x, y, z, d < rIn * 0.52 ? THRUSTER_CORE : THRUSTER_AMBER);
            }
          }
        }
      }
    }

    return t;
  };
  const turbL = makeTurbinePod(true);
  const turbR = makeTurbinePod(false);

  // =========================================================================
  // 4. DETACHABLE ARMORED SIDE COWLING SHIELDS (18 x 32 x 52)
  // =========================================================================
  const makeCowling = (isLeft: boolean) => {
    const c = createVoxelWriter([18, 32, 52]);
    const outerX = isLeft ? 13 : 4;
    const innerX = isLeft ? 5 : 12;
    const xMin = Math.min(outerX, innerX);
    const xMax = Math.max(outerX, innerX);

    // Sculpted curved armored shield panel
    for (let z = 4; z <= 47; z++) {
      const yMin = z < 12 ? 4 + Math.round((12 - z) * 0.5) : 4;
      const yMax = z > 38 ? 27 - Math.round((z - 38) * 0.6) : 27;
      for (let y = yMin; y <= yMax; y++) {
        const edgeCurve = y <= yMin + 2 || y >= yMax - 2 ? (isLeft ? -1 : 1) : 0;
        for (let x = xMin; x <= xMax; x++) {
          const isShell = x === outerX || x === outerX - (isLeft ? 1 : -1) || x === outerX - (isLeft ? 2 : -2);
          if (!isShell) continue;
          const sx = x + edgeCurve;
          if (sx < 1 || sx > 16) continue;
          let col = ARMOR_MID;
          if (y === yMax || y === yMax - 1) col = ARMOR_EDGE;
          else if (y <= yMin + 1) col = ARMOR_DARK;
          else if (z === 24 || z === 25) col = PANEL_SEAM;
          else col = hullTone(sx, y, z, ARMOR_LIGHT);
          c.set(sx, y, z, col);
        }
      }
    }

    // Exterior tactical vent slits, access hatch & glowing cyan trim accent (matching screenshot!)
    const faceX = isLeft ? 14 : 3;
    const trimX = isLeft ? 13 : 4;
    // Recessed square armor access plate on rear half
    c.box(trimX, 11, 10, faceX, 22, 21, ARMOR_DARK);
    c.box(faceX, 12, 11, faceX, 21, 20, ARMOR_CHARCOAL);
    c.box(faceX, 14, 13, faceX, 19, 18, ARMOR_SLATE);
    // Forward twin ventilation slots
    c.box(trimX, 9, 34, faceX, 12, 41, ARMOR_VOID);
    c.box(trimX, 14, 34, faceX, 16, 41, ARMOR_VOID);
    // Crisp cyan/ice-blue ID accent stripe
    c.box(trimX, 20, 32, faceX, 21, 40, NAV_CYAN);
    c.box(trimX, 22, 32, faceX, 22, 40, ACCENT_BLUE);

    // Inner titanium mounting brackets
    const brkX0 = isLeft ? 3 : 11;
    const brkX1 = isLeft ? 9 : 14;
    c.box(brkX0, 12, 14, brkX1, 19, 18, TITANIUM);
    c.box(brkX0, 12, 33, brkX1, 19, 37, TITANIUM);
    return c;
  };
  const cowlL = makeCowling(true);
  const cowlR = makeCowling(false);

  // =========================================================================
  // 5. DUAL CONCENTRIC REPULSOR GYRO RINGS (68 x 28 x 68)
  // =========================================================================
  const gyro = createVoxelWriter([68, 28, 68]);
  const gcx = 33.5;
  const gcz = 33.5;

  const drawGyroRing = (y0: number, y1: number, rOut: number, rIn: number) => {
    for (let y = y0; y <= y1; y++) {
      const isRim = y === y0 || y === y1;
      for (let z = 2; z <= 65; z++) {
        for (let x = 2; x <= 65; x++) {
          const dx = x - gcx;
          const dz = z - gcz;
          const d = Math.hypot(dx, dz);
          if (d <= rOut && d >= rIn) {
            const angle = Math.atan2(dz, dx);
            const tooth = Math.floor(((angle + Math.PI) / (2 * Math.PI)) * 32);
            let col = STEEL_DARK;
            if (isRim && d > rIn + 1.5 && d < rOut - 1.0) col = TITANIUM;
            else if (d >= rOut - 1.5) col = tooth % 2 === 0 ? ARMOR_LIGHT : ARMOR_CHARCOAL;
            else if (d <= rIn + 1.5) col = ARMOR_DARK;
            gyro.set(x, y, z, col);
          }
        }
      }
    }
    // 4 Radial spokes connecting ring to central drive hub
    const ym = Math.floor((y0 + y1) / 2);
    gyro.box(32, ym - 1, Math.round(gcz - rIn), 35, ym + 1, Math.round(gcz + rIn), STEEL_DARK);
    gyro.box(Math.round(gcx - rIn), ym - 1, 32, Math.round(gcx + rIn), ym + 1, 35, STEEL_DARK);
    gyro.box(33, ym, Math.round(gcz - rIn), 34, ym, Math.round(gcz + rIn), TITANIUM);
    gyro.box(Math.round(gcx - rIn), ym, 33, Math.round(gcx + rIn), ym, 34, TITANIUM);
  };

  drawGyroRing(3, 9, 30.5, 22.5);   // Lower larger repulsor ring
  drawGyroRing(18, 24, 27.5, 20.0); // Upper concentric repulsor ring

  // Central vertical drive column & bearing drum linking both gyro rings
  for (let y = 3; y <= 24; y++) {
    const r = y >= 11 && y <= 16 ? 7.2 : 9.2;
    for (let z = 22; z <= 45; z++) {
      for (let x = 22; x <= 45; x++) {
        const d = Math.hypot(x - gcx, z - gcz);
        if (d <= r) {
          let col = y % 3 === 0 ? TITANIUM : ARMOR_CHARCOAL;
          if (y === 13 || y === 14) col = d > r - 1.4 ? NAV_CYAN : COPPER_PIPE;
          gyro.set(x, y, z, col);
        }
      }
    }
  }

  // =========================================================================
  // 6. ARTICULATED HEAVY LANDING SKIDS & HYDRAULIC A-FRAME LEGS (104 x 56 x 116)
  // =========================================================================
  const skids = createVoxelWriter([104, 56, 116]);

  // Helper to draw a thick 3D mechanical hydraulic strut between two points
  const drawStrut = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    radius: number
  ) => {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 1.6);
    for (let i = 0; i <= steps; i++) {
      const t = i / Math.max(1, steps);
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const pz = z0 + (z1 - z0) * t;
      const isInnerRod = t > 0.35 && t < 0.68;
      const isCollar = Math.abs(t - 0.35) < 0.05 || Math.abs(t - 0.68) < 0.05;
      const r = isCollar ? radius + 0.9 : isInnerRod ? radius * 0.68 : radius;
      const ri = Math.ceil(r);
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dy = -ri; dy <= ri; dy++) {
          for (let dx = -ri; dx <= ri; dx++) {
            if (Math.hypot(dx, dy, dz) <= r) {
              const col = isCollar
                ? COPPER_PIPE
                : isInnerRod
                  ? CHROME_PISTON
                  : Math.abs(dx) + Math.abs(dz) > r * 1.05
                    ? ARMOR_LIGHT
                    : ARMOR_CHARCOAL;
              skids.set(Math.round(px + dx), Math.round(py + dy), Math.round(pz + dz), col);
            }
          }
        }
      }
    }
  };

  // Left & Right Heavy Armored Landing Skis (grounded flat at Y = 0!)
  for (const side of [-1, 1]) {
    const skiCx = side < 0 ? 15 : 88;
    const x0 = skiCx - 5;
    const x1 = skiCx + 5;

    // Main horizontal ski runner (Z = 10..98, Y = 0..6)
    skids.box(x0 + 1, 0, 12, x1 - 1, 0, 96, RUBBER_TREAD); // Ground contact tread
    skids.box(x0, 1, 10, x1, 5, 98, (x, y, z) => hullTone(x, y, z, y >= 4 ? ARMOR_LIGHT : ARMOR_DARK));
    skids.box(x0 + 1, 6, 14, x1 - 1, 6, 94, ARMOR_SLATE);

    // Upturned curved armored front ski prow (Z = 98..112, curving up Y = 2..13)
    for (let z = 98; z <= 112; z++) {
      const t = (z - 98) / 14;
      const yBase = Math.round(1 + t * t * 10);
      skids.box(x0 + 1, yBase, z, x1 - 1, yBase + 3, z, yBase > 6 ? ARMOR_LIGHT : ARMOR_DARK);
      skids.box(x0 + 2, yBase + 4, z, x1 - 2, yBase + 4, z, TITANIUM);
    }
    // Beveled rear ski tail bumper (Z = 4..10)
    for (let z = 4; z <= 10; z++) {
      const t = (10 - z) / 6;
      const yBase = Math.round(1 + t * 3);
      skids.box(x0 + 1, yBase, z, x1 - 1, yBase + 3, z, ARMOR_DARK);
    }

    // Glowing ice-blue/cyan repulsor LED rail strips along outer ski flank (matching screenshot!)
    const outerSideX = side < 0 ? x0 : x1;
    for (const [zA, zB] of [
      [20, 34],
      [48, 66],
      [78, 92],
    ]) {
      skids.box(outerSideX, 2, zA, outerSideX, 3, zB, NAV_CYAN);
      skids.box(skiCx - 2, 5, zA + 2, skiCx + 2, 6, zB - 2, NAV_CYAN); // Top glowing skid accent
    }

    // Heavy bolted ankle brackets on top of ski (Front Z=78, Rear Z=32)
    for (const mz of [32, 78]) {
      skids.box(skiCx - 4, 6, mz - 6, skiCx + 4, 11, mz + 6, ARMOR_CHARCOAL);
      skids.box(skiCx - 5, 7, mz - 4, skiCx + 5, 10, mz + 4, TITANIUM);
    }

    // Heavy Upper Hip Knuckle Assembly (inward at X = 29 / 74, Y = 40..50, Z = 44..68)
    const hipX = side < 0 ? 31 : 72;
    skids.box(hipX - 6, 38, 42, hipX + 6, 51, 70, (x, y, z) => hullTone(x, y, z, ARMOR_DARK));
    skids.box(hipX - 7, 41, 46, hipX + 7, 48, 66, STEEL_DARK);
    skids.box(hipX - 5, 42, 48, hipX + 5, 47, 64, TITANIUM);
    // Copper shock-mount pivot caps
    skids.box(side < 0 ? hipX - 8 : hipX + 6, 43, 52, side < 0 ? hipX - 6 : hipX + 8, 46, 60, COPPER_PIPE);

    // Dual Heavy Angled Hydraulic A-Frame Legs (Front & Rear struts from ski up to hip knuckle!)
    drawStrut(skiCx, 10, 78, hipX, 44, 62, 3.6);
    drawStrut(skiCx, 10, 32, hipX, 44, 50, 3.6);
    // Secondary diagonal stabilizing damper rods
    drawStrut(skiCx + (side < 0 ? 3 : -3), 10, 68, hipX + (side < 0 ? 3 : -3), 42, 58, 1.9);
    drawStrut(skiCx + (side < 0 ? 3 : -3), 10, 42, hipX + (side < 0 ? 3 : -3), 42, 54, 1.9);
    // Horizontal lower tie-bar bracing the two legs
    drawStrut(skiCx + (side < 0 ? 5 : -5), 24, 38, skiCx + (side < 0 ? 5 : -5), 24, 72, 2.0);
  }

  // Central Cross-Beam Cradle joining Left & Right Hip Knuckles beneath the Gyro Rings
  skids.box(34, 41, 48, 69, 49, 64, (x, y, z) => hullTone(x, y, z, ARMOR_CHARCOAL));
  skids.box(38, 44, 51, 65, 50, 61, STEEL_DARK);
  skids.box(46, 49, 51, 57, 53, 61, TITANIUM);

  // =========================================================================
  // ANIMATION CLIPS
  //   1) Exploded View (Default — opens in iconic exploded blueprint pose,
  //      smoothly assembles tightly together, then opens back out!)
  //   2) Hover Cruise (Fully assembled flight-ready hover & bank cycle)
  // =========================================================================
  const POS_EXPLODED = {
    chassis: [0, 86, 0] as [number, number, number],
    canopy: [0, 162, 18] as [number, number, number],
    turbL: [42, 134, -12] as [number, number, number],
    turbR: [-42, 134, -12] as [number, number, number],
    cowlL: [78, 134, -10] as [number, number, number],
    cowlR: [-78, 134, -10] as [number, number, number],
    gyro: [0, 56, -4] as [number, number, number],
    skids: [0, 0, 0] as [number, number, number],
  };

  const POS_ASSEMBLED = {
    chassis: [0, 56, 0] as [number, number, number],
    canopy: [0, 85, 22] as [number, number, number],
    turbL: [36, 84, -14] as [number, number, number],
    turbR: [-36, 84, -14] as [number, number, number],
    cowlL: [52, 84, -12] as [number, number, number],
    cowlR: [-52, 84, -12] as [number, number, number],
    gyro: [0, 44, -4] as [number, number, number],
    skids: [0, 0, 0] as [number, number, number],
  };

  const explodedClip: AnimationClip = {
    id: 'clip-hover-exploded',
    name: 'Exploded View',
    duration: 4.0,
    tracks: {
      'hc-ctrl': [
        kf(0.0, [0, 0, 0], [0, 0, 0]),
        kf(2.0, [0, 0, 0], [0, 0, 0]),
        kf(4.0, [0, 0, 0], [0, 0, 0]),
      ],
      'hc-chassis': [
        kf(0.0, POS_EXPLODED.chassis, [0, 0, 0]),
        kf(1.5, POS_ASSEMBLED.chassis, [0, 0, 0]),
        kf(2.5, POS_ASSEMBLED.chassis, [0, 0, 0]),
        kf(4.0, POS_EXPLODED.chassis, [0, 0, 0]),
      ],
      'hc-canopy': [
        kf(0.0, POS_EXPLODED.canopy, [0, 0, 0]),
        kf(1.5, POS_ASSEMBLED.canopy, [0, 0, 0]),
        kf(2.5, POS_ASSEMBLED.canopy, [0, 0, 0]),
        kf(4.0, POS_EXPLODED.canopy, [0, 0, 0]),
      ],
      'hc-turb-l': [
        kf(0.0, POS_EXPLODED.turbL, [0, 0, 0]),
        kf(1.5, POS_ASSEMBLED.turbL, [0, 0, 0]),
        kf(2.5, POS_ASSEMBLED.turbL, [0, 0, 0]),
        kf(4.0, POS_EXPLODED.turbL, [0, 0, 0]),
      ],
      'hc-turb-r': [
        kf(0.0, POS_EXPLODED.turbR, [0, 0, 0]),
        kf(1.5, POS_ASSEMBLED.turbR, [0, 0, 0]),
        kf(2.5, POS_ASSEMBLED.turbR, [0, 0, 0]),
        kf(4.0, POS_EXPLODED.turbR, [0, 0, 0]),
      ],
      'hc-cowl-l': [
        kf(0.0, POS_EXPLODED.cowlL, [0, 0, 0]),
        kf(1.5, POS_ASSEMBLED.cowlL, [0, 0, 0]),
        kf(2.5, POS_ASSEMBLED.cowlL, [0, 0, 0]),
        kf(4.0, POS_EXPLODED.cowlL, [0, 0, 0]),
      ],
      'hc-cowl-r': [
        kf(0.0, POS_EXPLODED.cowlR, [0, 0, 0]),
        kf(1.5, POS_ASSEMBLED.cowlR, [0, 0, 0]),
        kf(2.5, POS_ASSEMBLED.cowlR, [0, 0, 0]),
        kf(4.0, POS_EXPLODED.cowlR, [0, 0, 0]),
      ],
      'hc-gyro': [
        kf(0.0, POS_EXPLODED.gyro, [0, 0, 0]),
        kf(1.5, POS_ASSEMBLED.gyro, [0, 180, 0]),
        kf(2.5, POS_ASSEMBLED.gyro, [0, 270, 0]),
        kf(4.0, POS_EXPLODED.gyro, [0, 360, 0]),
      ],
      'hc-skids': [
        kf(0.0, POS_EXPLODED.skids, [0, 0, 0]),
        kf(4.0, POS_EXPLODED.skids, [0, 0, 0]),
      ],
    },
  };

  const cruiseClip: AnimationClip = {
    id: 'clip-hover-cruise',
    name: 'Hover Cruise',
    duration: 2.8,
    tracks: {
      'hc-ctrl': [
        kf(0.0, [0, 16, 0], [0, 0, 0]),
        kf(0.7, [0, 21, 0], [-2.5, 0, -4.5]),
        kf(1.4, [0, 17, 0], [0, 0, 0]),
        kf(2.1, [0, 20.5, 0], [2.0, 0, 4.5]),
        kf(2.8, [0, 16, 0], [0, 0, 0]),
      ],
      'hc-chassis': [
        kf(0.0, POS_ASSEMBLED.chassis, [0, 0, 0]),
        kf(2.8, POS_ASSEMBLED.chassis, [0, 0, 0]),
      ],
      'hc-canopy': [
        kf(0.0, POS_ASSEMBLED.canopy, [0, 0, 0]),
        kf(2.8, POS_ASSEMBLED.canopy, [0, 0, 0]),
      ],
      'hc-turb-l': [
        kf(0.0, POS_ASSEMBLED.turbL, [0, 0, 0]),
        kf(2.8, POS_ASSEMBLED.turbL, [0, 0, 0]),
      ],
      'hc-turb-r': [
        kf(0.0, POS_ASSEMBLED.turbR, [0, 0, 0]),
        kf(2.8, POS_ASSEMBLED.turbR, [0, 0, 0]),
      ],
      'hc-cowl-l': [
        kf(0.0, POS_ASSEMBLED.cowlL, [0, 0, 0]),
        kf(2.8, POS_ASSEMBLED.cowlL, [0, 0, 0]),
      ],
      'hc-cowl-r': [
        kf(0.0, POS_ASSEMBLED.cowlR, [0, 0, 0]),
        kf(2.8, POS_ASSEMBLED.cowlR, [0, 0, 0]),
      ],
      'hc-gyro': [
        kf(0.0, POS_ASSEMBLED.gyro, [0, 0, 0]),
        kf(1.4, POS_ASSEMBLED.gyro, [0, 180, 0]),
        kf(2.8, POS_ASSEMBLED.gyro, [0, 360, 0]),
      ],
      'hc-skids': [
        kf(0.0, POS_ASSEMBLED.skids, [0, 0, 0]),
        kf(2.8, POS_ASSEMBLED.skids, [0, 0, 0]),
      ],
    },
  };

  const nodes: SceneNode[] = [
    {
      id: 'hc-ctrl',
      name: 'Scout Hovercraft (Controller)',
      parentId: null,
      children: [
        'hc-chassis',
        'hc-canopy',
        'hc-turb-l',
        'hc-turb-r',
        'hc-cowl-l',
        'hc-cowl-r',
        'hc-gyro',
        'hc-skids',
      ],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-ctrl'] || [],
      isController: true,
    },
    {
      id: 'hc-chassis',
      name: 'Main Fuselage Chassis',
      parentId: 'hc-ctrl',
      children: [],
      size: chassis.size,
      voxels: chassis.voxels,
      position: [...POS_EXPLODED.chassis],
      rotation: [0, 0, 0],
      pivot: [38, 12, 80],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-chassis'] || [],
    },
    {
      id: 'hc-canopy',
      name: 'Glass Cockpit Canopy',
      parentId: 'hc-ctrl',
      children: [],
      size: canopy.size,
      voxels: canopy.voxels,
      position: [...POS_EXPLODED.canopy],
      rotation: [0, 0, 0],
      pivot: [26, 0, 46],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-canopy'] || [],
    },
    {
      id: 'hc-turb-l',
      name: 'Left Jet Turbine',
      parentId: 'hc-ctrl',
      children: [],
      size: turbL.size,
      voxels: turbL.voxels,
      position: [...POS_EXPLODED.turbL],
      rotation: [0, 0, 0],
      pivot: [20, 20, 38],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-turb-l'] || [],
    },
    {
      id: 'hc-turb-r',
      name: 'Right Jet Turbine',
      parentId: 'hc-ctrl',
      children: [],
      size: turbR.size,
      voxels: turbR.voxels,
      position: [...POS_EXPLODED.turbR],
      rotation: [0, 0, 0],
      pivot: [20, 20, 38],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-turb-r'] || [],
    },
    {
      id: 'hc-cowl-l',
      name: 'Left Armor Cowling',
      parentId: 'hc-ctrl',
      children: [],
      size: cowlL.size,
      voxels: cowlL.voxels,
      position: [...POS_EXPLODED.cowlL],
      rotation: [0, 0, 0],
      pivot: [9, 16, 26],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-cowl-l'] || [],
    },
    {
      id: 'hc-cowl-r',
      name: 'Right Armor Cowling',
      parentId: 'hc-ctrl',
      children: [],
      size: cowlR.size,
      voxels: cowlR.voxels,
      position: [...POS_EXPLODED.cowlR],
      rotation: [0, 0, 0],
      pivot: [9, 16, 26],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-cowl-r'] || [],
    },
    {
      id: 'hc-gyro',
      name: 'Repulsor Gyro Rings',
      parentId: 'hc-ctrl',
      children: [],
      size: gyro.size,
      voxels: gyro.voxels,
      position: [...POS_EXPLODED.gyro],
      rotation: [0, 0, 0],
      pivot: [34, 14, 34],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-gyro'] || [],
    },
    {
      id: 'hc-skids',
      name: 'Articulated Landing Skids',
      parentId: 'hc-ctrl',
      children: [],
      size: skids.size,
      voxels: skids.voxels,
      position: [...POS_EXPLODED.skids],
      rotation: [0, 0, 0],
      pivot: [52, 0, 58],
      visible: true,
      locked: false,
      keyframes: explodedClip.tracks['hc-skids'] || [],
    },
  ];

  return { nodes, palette, clips: [explodedClip, cruiseClip] };
}
