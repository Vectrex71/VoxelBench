import {
  AutoBiomeConfig,
  BiomePresetId,
  PaletteColor,
  SceneNode,
  VoxelMaterialType,
} from '../types/voxel';

interface BiomeSwatchSpec {
  hex: string;
  materialType: VoxelMaterialType;
  roughness: number;
  metalness?: number;
  emissive?: number;
  transmission?: number;
}

export interface BiomePresetDef {
  id: BiomePresetId;
  name: string;
  subtitle: string;
  previewHexes: [string, string, string, string];
  defaults: Omit<AutoBiomeConfig, 'preset'>;
  water: BiomeSwatchSpec;
  shore: [BiomeSwatchSpec, BiomeSwatchSpec];
  plains: [BiomeSwatchSpec, BiomeSwatchSpec];
  highlands: [BiomeSwatchSpec, BiomeSwatchSpec];
  cliff: [BiomeSwatchSpec, BiomeSwatchSpec];
  peak: [BiomeSwatchSpec, BiomeSwatchSpec];
}

export const BIOME_PRESETS: BiomePresetDef[] = [
  {
    id: 'alpine',
    name: 'Alpine Peaks',
    subtitle: 'Snow caps, granite cliffs & pine slopes',
    previewHexes: ['#3886b8', '#4f7c46', '#676e78', '#f0f5fa'],
    defaults: { waterLevel: 14, snowLine: 72, cliffSlope: 1.15, fillWater: true, surfaceDepth: 2 },
    water: { hex: '#3488bf', materialType: 'water', roughness: 0.08, transmission: 0.85 },
    shore: [
      { hex: '#9b917c', materialType: 'diffuse', roughness: 0.86 },
      { hex: '#887f6b', materialType: 'diffuse', roughness: 0.88 },
    ],
    plains: [
      { hex: '#4f7f45', materialType: 'diffuse', roughness: 0.84 },
      { hex: '#3f6a39', materialType: 'diffuse', roughness: 0.86 },
    ],
    highlands: [
      { hex: '#365836', materialType: 'diffuse', roughness: 0.86 },
      { hex: '#496343', materialType: 'diffuse', roughness: 0.84 },
    ],
    cliff: [
      { hex: '#68707b', materialType: 'diffuse', roughness: 0.9 },
      { hex: '#525862', materialType: 'diffuse', roughness: 0.92 },
    ],
    peak: [
      { hex: '#eef4fa', materialType: 'diffuse', roughness: 0.65 },
      { hex: '#dce7f3', materialType: 'diffuse', roughness: 0.68 },
    ],
  },
  {
    id: 'coastal',
    name: 'Coastal Island',
    subtitle: 'Turquoise lagoon, sandy beaches & palms',
    previewHexes: ['#25a9c9', '#e2cc94', '#589b4b', '#7b7469'],
    defaults: { waterLevel: 24, snowLine: 96, cliffSlope: 1.25, fillWater: true, surfaceDepth: 2 },
    water: { hex: '#26abc9', materialType: 'water', roughness: 0.06, transmission: 0.88 },
    shore: [
      { hex: '#e5cf97', materialType: 'diffuse', roughness: 0.82 },
      { hex: '#d8be80', materialType: 'diffuse', roughness: 0.84 },
    ],
    plains: [
      { hex: '#5da04d', materialType: 'diffuse', roughness: 0.82 },
      { hex: '#4c8b40', materialType: 'diffuse', roughness: 0.84 },
    ],
    highlands: [
      { hex: '#3d7738', materialType: 'diffuse', roughness: 0.85 },
      { hex: '#4f8543', materialType: 'diffuse', roughness: 0.84 },
    ],
    cliff: [
      { hex: '#867e72', materialType: 'diffuse', roughness: 0.9 },
      { hex: '#6c655c', materialType: 'diffuse', roughness: 0.92 },
    ],
    peak: [
      { hex: '#a59e91', materialType: 'diffuse', roughness: 0.88 },
      { hex: '#90887c', materialType: 'diffuse', roughness: 0.9 },
    ],
  },
  {
    id: 'desert',
    name: 'Desert Canyon',
    subtitle: 'Red sandstone mesas & ochre dunes',
    previewHexes: ['#3998b5', '#dfba7c', '#c76d44', '#8b4531'],
    defaults: { waterLevel: 8, snowLine: 86, cliffSlope: 0.95, fillWater: false, surfaceDepth: 2 },
    water: { hex: '#3998b5', materialType: 'water', roughness: 0.08, transmission: 0.85 },
    shore: [
      { hex: '#e5c68b', materialType: 'diffuse', roughness: 0.84 },
      { hex: '#d9b574', materialType: 'diffuse', roughness: 0.86 },
    ],
    plains: [
      { hex: '#d7a86a', materialType: 'diffuse', roughness: 0.85 },
      { hex: '#ca9358', materialType: 'diffuse', roughness: 0.86 },
    ],
    highlands: [
      { hex: '#c76f46', materialType: 'diffuse', roughness: 0.88 },
      { hex: '#b65c39', materialType: 'diffuse', roughness: 0.9 },
    ],
    cliff: [
      { hex: '#9e4d34', materialType: 'diffuse', roughness: 0.92 },
      { hex: '#7f3c2b', materialType: 'diffuse', roughness: 0.93 },
    ],
    peak: [
      { hex: '#dfa06e', materialType: 'diffuse', roughness: 0.86 },
      { hex: '#cf8958', materialType: 'diffuse', roughness: 0.88 },
    ],
  },
  {
    id: 'volcanic',
    name: 'Volcanic Caldera',
    subtitle: 'Glowing lava pools, basalt & ash ridges',
    previewHexes: ['#ff5a1f', '#35373e', '#51545d', '#8e929b'],
    defaults: { waterLevel: 18, snowLine: 82, cliffSlope: 1.0, fillWater: true, surfaceDepth: 2 },
    water: { hex: '#ff5c1a', materialType: 'emissive', roughness: 0.35, emissive: 2.2 },
    shore: [
      { hex: '#4a2b25', materialType: 'diffuse', roughness: 0.9 },
      { hex: '#2e2b30', materialType: 'diffuse', roughness: 0.92 },
    ],
    plains: [
      { hex: '#3b3e46', materialType: 'diffuse', roughness: 0.9 },
      { hex: '#2f3239', materialType: 'diffuse', roughness: 0.92 },
    ],
    highlands: [
      { hex: '#4d5059', materialType: 'diffuse', roughness: 0.89 },
      { hex: '#5f626c', materialType: 'diffuse', roughness: 0.88 },
    ],
    cliff: [
      { hex: '#26282e', materialType: 'diffuse', roughness: 0.94 },
      { hex: '#34373f', materialType: 'diffuse', roughness: 0.93 },
    ],
    peak: [
      { hex: '#8c9099', materialType: 'diffuse', roughness: 0.84 },
      { hex: '#747882', materialType: 'diffuse', roughness: 0.86 },
    ],
  },
  {
    id: 'meadow',
    name: 'Lush Meadow',
    subtitle: 'Spring streams, sunlit clover & mossy stone',
    previewHexes: ['#419ec8', '#74b455', '#559643', '#7f847c'],
    defaults: { waterLevel: 16, snowLine: 92, cliffSlope: 1.2, fillWater: true, surfaceDepth: 2 },
    water: { hex: '#419ec8', materialType: 'water', roughness: 0.07, transmission: 0.86 },
    shore: [
      { hex: '#a89674', materialType: 'diffuse', roughness: 0.86 },
      { hex: '#8f7e60', materialType: 'diffuse', roughness: 0.88 },
    ],
    plains: [
      { hex: '#76b656', materialType: 'diffuse', roughness: 0.8 },
      { hex: '#62a449', materialType: 'diffuse', roughness: 0.82 },
    ],
    highlands: [
      { hex: '#528f42', materialType: 'diffuse', roughness: 0.84 },
      { hex: '#639b4f', materialType: 'diffuse', roughness: 0.82 },
    ],
    cliff: [
      { hex: '#7d827a', materialType: 'diffuse', roughness: 0.9 },
      { hex: '#666b65', materialType: 'diffuse', roughness: 0.92 },
    ],
    peak: [
      { hex: '#9ea39b', materialType: 'diffuse', roughness: 0.86 },
      { hex: '#b6bbb2', materialType: 'diffuse', roughness: 0.84 },
    ],
  },
];

export const DEFAULT_AUTO_BIOME_CONFIG: AutoBiomeConfig = {
  preset: 'alpine',
  ...BIOME_PRESETS[0].defaults,
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Ensures a biome swatch exists in `nextPalette` (matching close existing entries of the same
 * materialType, or inserting into an unused palette slot without overwriting colors used in the scene).
 */
function ensureBiomePaletteIndex(
  spec: BiomeSwatchSpec,
  nextPalette: PaletteColor[],
  usedIndices: Set<number>
): number {
  const [r, g, b] = hexToRgb(spec.hex);

  // 1. Exact or near-identical match with same material type
  let bestMatch = -1;
  let bestDist = 18;
  for (let i = 1; i < nextPalette.length; i++) {
    const p = nextPalette[i];
    if (!p) continue;
    const mat = p.materialType || 'diffuse';
    if (mat !== spec.materialType) continue;
    const dist = Math.hypot(p.r - r, p.g - g, p.b - b);
    if (dist < bestDist) {
      bestDist = dist;
      bestMatch = i;
    }
  }
  if (bestMatch > 0) {
    usedIndices.add(bestMatch);
    return bestMatch;
  }

  // 2. Append if palette < 256
  const entry: PaletteColor = {
    r,
    g,
    b,
    a: 255,
    hex: spec.hex,
    materialType: spec.materialType,
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0.02,
    emissive: spec.emissive ?? 0,
    ...(spec.materialType === 'water' ? { opacity: 0.48, ior: 1.33 } : {}),
  };

  if (nextPalette.length < 256) {
    const newIdx = nextPalette.length;
    nextPalette.push(entry);
    usedIndices.add(newIdx);
    return newIdx;
  }

  // 3. Reuse highest unused slot (preferring upper palette slots so core colors stay intact)
  for (let i = 255; i >= 1; i--) {
    if (!usedIndices.has(i)) {
      nextPalette[i] = entry;
      usedIndices.add(i);
      return i;
    }
  }

  // 4. Fallback: closest color regardless of material
  let closestIdx = 1;
  let closestDist = Infinity;
  for (let i = 1; i < nextPalette.length; i++) {
    const p = nextPalette[i];
    if (!p) continue;
    const dist = Math.hypot(p.r - r, p.g - g, p.b - b);
    if (dist < closestDist) {
      closestDist = dist;
      closestIdx = i;
    }
  }
  return closestIdx;
}

export interface AutoBiomeResult {
  nextVoxels: Uint8Array;
  nextPalette: PaletteColor[];
  paintedCount: number;
  waterAddedCount: number;
}

/**
 * Automatically paints terrain voxels on a SceneNode based on altitude & local surface slope,
 * with optional water/lava basin fill up to waterLevel.
 */
export function applyAutoBiomeToNode(
  node: SceneNode,
  allNodes: SceneNode[],
  palette: PaletteColor[],
  config: AutoBiomeConfig
): AutoBiomeResult {
  const preset = BIOME_PRESETS.find(p => p.id === config.preset) || BIOME_PRESETS[0];
  const [W, H, D] = node.size;
  const WH = W * H;

  // Track palette indices currently used across OTHER nodes so we never clobber them
  const usedIndices = new Set<number>();
  for (const n of allNodes) {
    if (n.id === node.id) continue;
    const v = n.voxels;
    for (let i = 0; i < v.length; i++) {
      if (v[i] !== 0) usedIndices.add(v[i]);
    }
  }

  const nextPalette: PaletteColor[] = palette.map(p => ({ ...p }));
  const nextVoxels = new Uint8Array(node.voxels);

  // Measure column top heights (ignoring existing water/lava from prior biome runs so re-painting stays clean)
  const isFluidPaletteIdx = (idx: number): boolean => {
    const p = palette[idx];
    if (!p) return false;
    return p.materialType === 'water';
  };

  const colTop = new Int16Array(W * D);
  colTop.fill(-1);

  let minTerrainY = H;
  let maxTerrainY = -1;
  let minOccX = W, maxOccX = -1, minOccZ = D, maxOccZ = -1;

  for (let z = 0; z < D; z++) {
    for (let x = 0; x < W; x++) {
      let top = -1;
      for (let y = H - 1; y >= 0; y--) {
        const c = nextVoxels[x + y * W + z * WH];
        if (c !== 0 && !isFluidPaletteIdx(c)) {
          top = y;
          break;
        }
      }
      colTop[z * W + x] = top;
      if (top >= 0) {
        if (top < minTerrainY) minTerrainY = top;
        if (top > maxTerrainY) maxTerrainY = top;
        if (x < minOccX) minOccX = x;
        if (x > maxOccX) maxOccX = x;
        if (z < minOccZ) minOccZ = z;
        if (z > maxOccZ) maxOccZ = z;
      }
    }
  }

  if (maxTerrainY < 0) {
    return { nextVoxels, nextPalette, paintedCount: 0, waterAddedCount: 0 };
  }

  // Allocate palette indices for all biome bands
  const waterIdx = ensureBiomePaletteIndex(preset.water, nextPalette, usedIndices);
  const shoreIdx: [number, number] = [
    ensureBiomePaletteIndex(preset.shore[0], nextPalette, usedIndices),
    ensureBiomePaletteIndex(preset.shore[1], nextPalette, usedIndices),
  ];
  const plainsIdx: [number, number] = [
    ensureBiomePaletteIndex(preset.plains[0], nextPalette, usedIndices),
    ensureBiomePaletteIndex(preset.plains[1], nextPalette, usedIndices),
  ];
  const highlandsIdx: [number, number] = [
    ensureBiomePaletteIndex(preset.highlands[0], nextPalette, usedIndices),
    ensureBiomePaletteIndex(preset.highlands[1], nextPalette, usedIndices),
  ];
  const cliffIdx: [number, number] = [
    ensureBiomePaletteIndex(preset.cliff[0], nextPalette, usedIndices),
    ensureBiomePaletteIndex(preset.cliff[1], nextPalette, usedIndices),
  ];
  const peakIdx: [number, number] = [
    ensureBiomePaletteIndex(preset.peak[0], nextPalette, usedIndices),
    ensureBiomePaletteIndex(preset.peak[1], nextPalette, usedIndices),
  ];

  const heightSpan = Math.max(1, maxTerrainY - minTerrainY);
  const waterY = Math.round(minTerrainY + (Math.max(0, Math.min(95, config.waterLevel)) / 100) * heightSpan);
  const snowY = minTerrainY + (Math.max(5, Math.min(100, config.snowLine)) / 100) * heightSpan;
  const slopeThreshold = Math.max(0.35, Math.min(3.0, config.cliffSlope));
  const surfaceDepth = Math.max(1, Math.min(4, Math.round(config.surfaceDepth || 2)));

  let paintedCount = 0;
  let waterAddedCount = 0;

  const sampleTop = (x: number, z: number, fallback: number): number => {
    if (x < 0 || x >= W || z < 0 || z >= D) return fallback;
    const h = colTop[z * W + x];
    return h >= 0 ? h : fallback;
  };

  for (let z = minOccZ; z <= maxOccZ; z++) {
    for (let x = minOccX; x <= maxOccX; x++) {
      const top = colTop[z * W + x];

      // Clear previous fluid above terrain first so changing waterLevel works cleanly
      for (let y = Math.max(0, top + 1); y < H; y++) {
        const idx = x + y * W + z * WH;
        if (nextVoxels[idx] !== 0 && isFluidPaletteIdx(nextVoxels[idx])) {
          nextVoxels[idx] = 0;
        }
      }

      if (top < 0) {
        // Fill empty basin inside occupied footprint up to waterY if requested
        if (config.fillWater && waterY >= 0) {
          for (let y = Math.max(0, minTerrainY); y <= Math.min(H - 1, waterY); y++) {
            const idx = x + y * W + z * WH;
            if (nextVoxels[idx] === 0) {
              nextVoxels[idx] = waterIdx;
              waterAddedCount++;
            }
          }
        }
        continue;
      }

      // Compute local surface slope via central finite differences
      const hL = sampleTop(x - 1, z, top);
      const hR = sampleTop(x + 1, z, top);
      const hB = sampleTop(x, z - 1, top);
      const hF = sampleTop(x, z + 1, top);
      const gx = (hR - hL) * 0.5;
      const gz = (hF - hB) * 0.5;
      const slope = Math.hypot(gx, gz);
      const maxAdjDrop = Math.max(
        Math.abs(top - hL),
        Math.abs(top - hR),
        Math.abs(top - hB),
        Math.abs(top - hF)
      );
      const effectiveSlope = Math.max(slope, maxAdjDrop * 0.62);

      // Subtle deterministic noise for natural organic transitions between strata
      const n = hash2D(x * 1.37 + 11, z * 1.37 + 7);
      const strataJitter = (n - 0.5) * Math.max(1.2, heightSpan * 0.08);
      const alt = top + strataJitter;
      const variant = hash2D(x * 3.1, z * 3.1) > 0.55 ? 1 : 0;

      // Determine surface band color
      let topColor: number;
      let underColor: number;

      if (effectiveSlope >= slopeThreshold * 1.15 && alt < snowY + heightSpan * 0.12) {
        // Steep sheer cliff face -> rock
        topColor = cliffIdx[variant];
        underColor = cliffIdx[1 - variant];
      } else if (alt >= snowY) {
        // High peaks -> snow / ash cap (steepest vertical walls still show rock)
        if (effectiveSlope >= slopeThreshold * 1.65) {
          topColor = cliffIdx[variant];
          underColor = cliffIdx[1];
        } else {
          topColor = peakIdx[variant];
          underColor = cliffIdx[0];
        }
      } else if (top <= waterY + 1 && config.waterLevel > 0) {
        // Shoreline / riverbed / volcanic lava bank
        topColor = shoreIdx[variant];
        underColor = shoreIdx[1];
      } else if (effectiveSlope >= slopeThreshold) {
        // Moderate steep slope -> exposed rock
        topColor = cliffIdx[variant];
        underColor = cliffIdx[1];
      } else {
        // Mid/upper vegetated slopes
        const rel = (alt - waterY) / Math.max(1, snowY - waterY);
        if (rel > 0.55) {
          topColor = highlandsIdx[variant];
          underColor = cliffIdx[1];
        } else {
          topColor = plainsIdx[variant];
          underColor = shoreIdx[1];
        }
      }

      // Paint top `surfaceDepth` occupied voxels in this column, plus exposed vertical cliff sides!
      const minExposedY = Math.max(
        0,
        Math.min(top - (surfaceDepth - 1), Math.min(hL, hR, hB, hF))
      );

      for (let y = top; y >= minExposedY; y--) {
        const idx = x + y * W + z * WH;
        if (nextVoxels[idx] === 0) continue;
        const depthFromTop = top - y;
        let paintIdx: number;
        if (depthFromTop === 0) {
          paintIdx = topColor;
        } else if (depthFromTop < surfaceDepth) {
          paintIdx = top <= waterY + 1 ? shoreIdx[1] : (alt >= snowY ? peakIdx[1] : underColor);
        } else {
          // Exposed vertical cliff wall below the top cap
          paintIdx = cliffIdx[(x + y + z) & 1];
        }
        if (nextVoxels[idx] !== paintIdx) {
          nextVoxels[idx] = paintIdx;
          paintedCount++;
        }
      }

      // Fill water/lava above submerged terrain columns up to waterY
      if (config.fillWater && top < waterY) {
        for (let y = top + 1; y <= Math.min(H - 1, waterY); y++) {
          const idx = x + y * W + z * WH;
          if (nextVoxels[idx] === 0) {
            nextVoxels[idx] = waterIdx;
            waterAddedCount++;
          }
        }
      }
    }
  }

  return { nextVoxels, nextPalette, paintedCount, waterAddedCount };
}
