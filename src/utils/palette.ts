/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PaletteColor, VoxelMaterialType } from '../types/voxel';

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleanHex = hex.replace('#', '');
  const bigint = parseInt(cleanHex, 16);
  return {
    r: (bigint >> 16) & 255,
    g: (bigint >> 8) & 255,
    b: bigint & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
}

export function resolveMaterialType(pal: PaletteColor | undefined): VoxelMaterialType {
  if (!pal) return 'diffuse';
  if (pal.materialType) return pal.materialType;
  if ((pal.emissive ?? 0) > 0.05) return 'emissive';
  if ((pal.opacity ?? 1) < 0.96 || (pal.a ?? 255) < 250) return 'glass';
  if ((pal.metalness ?? 0) >= 0.5) return 'metal';
  return 'diffuse';
}

/**
 * Generates the standard 256-color workstation palette with dedicated
 * Emissive, Water, Glass, and Metallic PBR swatches.
 * Index 0 is reserved as Air/Empty, 1 to 255 are active colors.
 */
export function generateDefaultPalette(): PaletteColor[] {
  const palette: PaletteColor[] = [];

  // Slot 0: Air / Empty
  palette.push({
    r: 0,
    g: 0,
    b: 0,
    a: 0,
    hex: '#000000',
    materialType: 'diffuse',
    roughness: 0.5,
    metalness: 0.0,
    emissive: 0.0,
    opacity: 0,
    ior: 1.0,
  });

  // Row 1: Grayscale & Architectural Neutrals (1..16)
  for (let i = 0; i < 16; i++) {
    const val = Math.round(255 * (1 - i / 15));
    const isChrome = i === 1 || i === 2;
    palette.push({
      r: val,
      g: val,
      b: val,
      a: 255,
      hex: rgbToHex(val, val, val),
      materialType: isChrome ? 'metal' : 'diffuse',
      roughness: isChrome ? 0.18 : 0.65,
      metalness: isChrome ? 0.9 : i < 5 ? 0.25 : 0.05,
      emissive: 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 2: Emissive Cyan, Water & Glass Special Materials (17..32)
  // 17..19: Emissive Cyan/Ice Glow (used by Cyber Mech visor, thrusters, lanterns)
  // 20..23: Animated Translucent Water (deep sea -> aqua -> shallow stream -> whitewater)
  // 24..28: Physical Refractive Glass (clear, sky tint, emerald, amber, smoked)
  // 29..32: Deep Teal & Slate Blue
  const row2Specs: Array<{
    hex: string;
    materialType: VoxelMaterialType;
    roughness: number;
    metalness: number;
    emissive: number;
    opacity: number;
    ior: number;
  }> = [
    // 17..19: Emissive Glow Cyan
    { hex: '#38bdf8', materialType: 'emissive', roughness: 0.25, metalness: 0.0, emissive: 0.85, opacity: 1.0, ior: 1.5 },
    { hex: '#67e8f9', materialType: 'emissive', roughness: 0.2, metalness: 0.0, emissive: 0.95, opacity: 1.0, ior: 1.5 },
    { hex: '#0ea5e9', materialType: 'emissive', roughness: 0.3, metalness: 0.0, emissive: 0.65, opacity: 1.0, ior: 1.5 },
    // 20..23: Translucent Animated Water
    { hex: '#0284c7', materialType: 'water', roughness: 0.06, metalness: 0.0, emissive: 0.0, opacity: 0.72, ior: 1.33 },
    { hex: '#0ea5e9', materialType: 'water', roughness: 0.05, metalness: 0.0, emissive: 0.0, opacity: 0.64, ior: 1.33 },
    { hex: '#38bdf8', materialType: 'water', roughness: 0.04, metalness: 0.0, emissive: 0.0, opacity: 0.56, ior: 1.33 },
    { hex: '#bae6fd', materialType: 'water', roughness: 0.08, metalness: 0.0, emissive: 0.0, opacity: 0.50, ior: 1.33 },
    // 24..28: Physical Refractive Glass
    { hex: '#e2f1ff', materialType: 'glass', roughness: 0.04, metalness: 0.0, emissive: 0.0, opacity: 0.36, ior: 1.52 },
    { hex: '#7dd3fc', materialType: 'glass', roughness: 0.05, metalness: 0.0, emissive: 0.0, opacity: 0.45, ior: 1.52 },
    { hex: '#34d399', materialType: 'glass', roughness: 0.06, metalness: 0.0, emissive: 0.0, opacity: 0.48, ior: 1.52 },
    { hex: '#fbbf24', materialType: 'glass', roughness: 0.06, metalness: 0.0, emissive: 0.0, opacity: 0.50, ior: 1.52 },
    { hex: '#475569', materialType: 'glass', roughness: 0.08, metalness: 0.0, emissive: 0.0, opacity: 0.58, ior: 1.52 },
    // 29..32: Cool Steel Blues
    { hex: '#1e3a5f', materialType: 'diffuse', roughness: 0.5, metalness: 0.2, emissive: 0.0, opacity: 1.0, ior: 1.5 },
    { hex: '#172554', materialType: 'diffuse', roughness: 0.55, metalness: 0.15, emissive: 0.0, opacity: 1.0, ior: 1.5 },
    { hex: '#0f172a', materialType: 'diffuse', roughness: 0.6, metalness: 0.1, emissive: 0.0, opacity: 1.0, ior: 1.5 },
    { hex: '#0c4a6e', materialType: 'diffuse', roughness: 0.55, metalness: 0.1, emissive: 0.0, opacity: 1.0, ior: 1.5 },
  ];

  for (const spec of row2Specs) {
    const rgb = hexToRgb(spec.hex);
    palette.push({
      r: rgb.r,
      g: rgb.g,
      b: rgb.b,
      a: Math.round(spec.opacity * 255),
      hex: spec.hex,
      materialType: spec.materialType,
      roughness: spec.roughness,
      metalness: spec.metalness,
      emissive: spec.emissive,
      opacity: spec.opacity,
      ior: spec.ior,
    });
  }

  // Row 3: Deep Navy & Cobalt Blue (33..48)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(10 + 30 * t);
    const g = Math.round(20 + 80 * t);
    const b = Math.round(60 + 160 * t);
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: 'diffuse',
      roughness: 0.55,
      metalness: 0.1,
      emissive: 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 4: Greens & Foliage (49..64)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(20 + 120 * t);
    const g = Math.round(180 - 100 * t);
    const b = Math.round(40 + 60 * t);
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: i === 0 ? 'emissive' : 'diffuse',
      roughness: i === 0 ? 0.3 : 0.82,
      metalness: 0.0,
      emissive: i === 0 ? 1.1 : 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 5: Earth, Soil & Wood Browns (65..80)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(190 - 130 * t);
    const g = Math.round(130 - 95 * t);
    const b = Math.round(80 - 60 * t);
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: 'diffuse',
      roughness: 0.88,
      metalness: 0.0,
      emissive: 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 6: Metallic Gold, Brass & Amber (81..96)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(255 - 50 * t);
    const g = Math.round(215 - 130 * t);
    const b = Math.round(40 - 20 * t);
    const isEmissive = i === 0;
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: isEmissive ? 'emissive' : 'metal',
      roughness: isEmissive ? 0.25 : 0.24 + t * 0.2,
      metalness: isEmissive ? 0.0 : 0.88,
      emissive: isEmissive ? 1.3 : 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 7: Fiery Orange & Emissive Lava (97..112)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(255 - 60 * t);
    const g = Math.round(120 - 90 * t);
    const b = Math.round(20 - 10 * t);
    const isEmissive = i < 3;
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: isEmissive ? 'emissive' : 'diffuse',
      roughness: isEmissive ? 0.3 : 0.65,
      metalness: 0.05,
      emissive: isEmissive ? 1.5 - i * 0.3 : 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 8: Crimson, Scarlet & Ruby (113..128)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(240 - 140 * t);
    const g = Math.round(30 - 10 * t);
    const b = Math.round(50 - 20 * t);
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: i === 0 ? 'emissive' : 'diffuse',
      roughness: 0.45,
      metalness: 0.15,
      emissive: i === 0 ? 1.2 : 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 9: Magenta, Purple & Violet (129..144)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(210 - 120 * t);
    const g = Math.round(50 - 20 * t);
    const b = Math.round(220 - 100 * t);
    const isEmissive = i < 2;
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: isEmissive ? 'emissive' : 'diffuse',
      roughness: 0.45,
      metalness: 0.25,
      emissive: isEmissive ? 1.25 : 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 10: Skin Tones & Character Tones (145..160)
  const skinTones = [
    '#ffe0bd', '#ffd1a4', '#fbc390', '#f4a86b',
    '#de8948', '#b96632', '#8c441c', '#602a0f',
    '#ffebe0', '#fad5c5', '#e8baa5', '#c89279',
    '#a26c52', '#7a4a35', '#4d2b1c', '#2c150c',
  ];
  for (let i = 0; i < 16; i++) {
    const rgb = hexToRgb(skinTones[i]);
    palette.push({
      r: rgb.r,
      g: rgb.g,
      b: rgb.b,
      a: 255,
      hex: skinTones[i],
      materialType: 'diffuse',
      roughness: 0.72,
      metalness: 0.0,
      emissive: 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Row 11: Pastels & Ceramic Tones (161..176)
  const pastels = [
    '#ffc0cb', '#ffb6c1', '#dda0dd', '#b0e0e6',
    '#afeeee', '#98fb98', '#ffdead', '#ffe4e1',
    '#f0e68c', '#e6e6fa', '#fff0f5', '#f5deb3',
    '#faebd7', '#fdf5e6', '#faf0e6', '#f0fff0',
  ];
  for (let i = 0; i < 16; i++) {
    const rgb = hexToRgb(pastels[i]);
    palette.push({
      r: rgb.r,
      g: rgb.g,
      b: rgb.b,
      a: 255,
      hex: pastels[i],
      materialType: 'diffuse',
      roughness: 0.55,
      metalness: 0.0,
      emissive: 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  // Fill remaining slots up to 256
  while (palette.length < 256) {
    const idx = palette.length;
    const hue = (idx * 137.508) % 360;
    const sat = 0.5 + 0.4 * ((idx % 3) / 2);
    const light = 0.3 + 0.5 * ((idx % 5) / 4);

    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = light - c / 2;
    let r1 = 0, g1 = 0, b1 = 0;
    if (hue < 60) { r1 = c; g1 = x; }
    else if (hue < 120) { r1 = x; g1 = c; }
    else if (hue < 180) { g1 = c; b1 = x; }
    else if (hue < 240) { g1 = x; b1 = c; }
    else if (hue < 300) { r1 = x; b1 = c; }
    else { r1 = c; b1 = x; }

    const r = Math.round((r1 + m) * 255);
    const g = Math.round((g1 + m) * 255);
    const b = Math.round((b1 + m) * 255);

    const isMetal = idx % 7 === 0;
    const isGlow = !isMetal && idx % 13 === 0;

    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      materialType: isGlow ? 'emissive' : isMetal ? 'metal' : 'diffuse',
      roughness: isMetal ? 0.25 : 0.55,
      metalness: isMetal ? 0.85 : 0.0,
      emissive: isGlow ? 1.0 : 0.0,
      opacity: 1.0,
      ior: 1.5,
    });
  }

  return palette;
}

const MV_DEFAULT_PALETTE_INTS: number[] = [
  0x00000000, 0xffffffff, 0xffccffff, 0xff99ffff, 0xff66ffff, 0xff33ffff, 0xff00ffff, 0xffffccff, 0xffccccff, 0xff99ccff, 0xff66ccff, 0xff33ccff, 0xff00ccff, 0xffff99ff, 0xffcc99ff, 0xff9999ff,
  0xff6699ff, 0xff3399ff, 0xff0099ff, 0xffff66ff, 0xffcc66ff, 0xff9966ff, 0xff6666ff, 0xff3366ff, 0xff0066ff, 0xffff33ff, 0xffcc33ff, 0xff9933ff, 0xff6633ff, 0xff3333ff, 0xff0033ff, 0xffff00ff,
  0xffcc00ff, 0xff9900ff, 0xff6600ff, 0xff3300ff, 0xff0000ff, 0xffffffcc, 0xffccffcc, 0xff99ffcc, 0xff66ffcc, 0xff33ffcc, 0xff00ffcc, 0xffffcccc, 0xffcccccc, 0xff99cccc, 0xff66cccc, 0xff33cccc,
  0xff00cccc, 0xffff99cc, 0xffcc99cc, 0xff9999cc, 0xff6699cc, 0xff3399cc, 0xff0099cc, 0xffff66cc, 0xffcc66cc, 0xff9966cc, 0xff6666cc, 0xff3366cc, 0xff0066cc, 0xffff33cc, 0xffcc33cc, 0xff9933cc,
  0xff6633cc, 0xff3333cc, 0xff0033cc, 0xffff00cc, 0xffcc00cc, 0xff9900cc, 0xff6600cc, 0xff3300cc, 0xff0000cc, 0xffffff99, 0xffccff99, 0xff99ff99, 0xff66ff99, 0xff33ff99, 0xff00ff99, 0xffffcc99,
  0xffcccc99, 0xff99cc99, 0xff66cc99, 0xff33cc99, 0xff00cc99, 0xffff9999, 0xffcc9999, 0xff999999, 0xff669999, 0xff339999, 0xff009999, 0xffff6699, 0xffcc6699, 0xff996699, 0xff666699, 0xff336699,
  0xff006699, 0xffff3399, 0xffcc3399, 0xff993399, 0xff663399, 0xff333399, 0xff003399, 0xffff0099, 0xffcc0099, 0xff990099, 0xff660099, 0xff330099, 0xff000099, 0xffffff66, 0xffccff66, 0xff99ff66,
  0xff66ff66, 0xff33ff66, 0xff00ff66, 0xffffcc66, 0xffcccc66, 0xff99cc66, 0xff66cc66, 0xff33cc66, 0xff00cc66, 0xffff9966, 0xffcc9966, 0xff999966, 0xff669966, 0xff339966, 0xff009966, 0xffff6666,
  0xffcc6666, 0xff996666, 0xff666666, 0xff336666, 0xff006666, 0xffff3366, 0xffcc3366, 0xff993366, 0xff663366, 0xff333366, 0xff003366, 0xffff0066, 0xffcc0066, 0xff990066, 0xff660066, 0xff330066,
  0xff000066, 0xffffff33, 0xffccff33, 0xff99ff33, 0xff66ff33, 0xff33ff33, 0xff00ff33, 0xffffcc33, 0xffcccc33, 0xff99cc33, 0xff66cc33, 0xff33cc33, 0xff00cc33, 0xffff9933, 0xffcc9933, 0xff999933,
  0xff669933, 0xff339933, 0xff009933, 0xffff6633, 0xffcc6633, 0xff996633, 0xff666633, 0xff336633, 0xff006633, 0xffff3333, 0xffcc3333, 0xff993333, 0xff663333, 0xff333333, 0xff003333, 0xffff0033,
  0xffcc0033, 0xff990033, 0xff660033, 0xff330033, 0xff000033, 0xffffff00, 0xffccff00, 0xff99ff00, 0xff66ff00, 0xff33ff00, 0xff00ff00, 0xffffcc00, 0xffcccc00, 0xff99cc00, 0xff66cc00, 0xff33cc00,
  0xff00cc00, 0xffff9900, 0xffcc9900, 0xff999900, 0xff669900, 0xff339900, 0xff009900, 0xffff6600, 0xffcc6600, 0xff996600, 0xff666600, 0xff336600, 0xff006600, 0xffff3300, 0xffcc3300, 0xff993300,
  0xff663300, 0xff333300, 0xff003300, 0xffff0000, 0xffcc0000, 0xff990000, 0xff660000, 0xff330000, 0xff0000ee, 0xff0000dd, 0xff0000bb, 0xff0000aa, 0xff000088, 0xff000077, 0xff000055, 0xff000044,
  0xff000022, 0xff000011, 0xff00ee00, 0xff00dd00, 0xff00bb00, 0xff00aa00, 0xff008800, 0xff007700, 0xff005500, 0xff004400, 0xff002200, 0xff001100, 0xffee0000, 0xffdd0000, 0xffbb0000, 0xffaa0000,
  0xff880000, 0xff770000, 0xff550000, 0xff440000, 0xff220000, 0xff110000, 0xffeeeeee, 0xffdddddd, 0xffbbbbbb, 0xffaaaaaa, 0xff888888, 0xff777777, 0xff555555, 0xff444444, 0xff222222, 0xff111111
];

export function getMagicaVoxelDefaultPalette(): PaletteColor[] {
  return MV_DEFAULT_PALETTE_INTS.map((c, i) => {
    if (i === 0) {
      return { r: 0, g: 0, b: 0, a: 0, hex: '#000000', materialType: 'diffuse', roughness: 0.5, metalness: 0, emissive: 0, opacity: 0, ior: 1.0 };
    }
    const r = c & 0xff;
    const g = (c >> 8) & 0xff;
    const b = (c >> 16) & 0xff;
    const a = (c >>> 24) & 0xff;
    return {
      r,
      g,
      b,
      a: a || 255,
      hex: rgbToHex(r, g, b),
      materialType: 'diffuse',
      roughness: 0.6,
      metalness: 0.0,
      emissive: 0.0,
      opacity: 1.0,
      ior: 1.5,
    };
  });
}
