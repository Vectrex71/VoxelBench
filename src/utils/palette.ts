/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PaletteColor } from '../types/voxel';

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
  return '#' + [r, g, b].map(x => Math.round(x).toString(16).padStart(2, '0')).join('');
}

/**
 * Generates the standard 256-color MagicaVoxel palette.
 * Index 0 is reserved as Air/Empty, 1 to 255 are active colors.
 */
export function generateDefaultPalette(): PaletteColor[] {
  const palette: PaletteColor[] = [];

  // Slot 0: Air / Transparent
  palette.push({
    r: 0,
    g: 0,
    b: 0,
    a: 0,
    hex: '#000000',
    roughness: 0.5,
    metalness: 0.0,
    emissive: 0.0,
  });

  // Authentic MagicaVoxel-inspired color ramps for slots 1..255:
  // We provide a rich, artist-crafted palette:
  // Row 1: Grayscale & Neutrals (1..16)
  for (let i = 0; i < 16; i++) {
    const val = Math.round(255 * (1 - i / 15));
    palette.push({
      r: val,
      g: val,
      b: val,
      a: 255,
      hex: rgbToHex(val, val, val),
      roughness: 0.6,
      metalness: i < 4 ? 0.3 : 0.1,
      emissive: i === 0 ? 0.0 : 0.0,
    });
  }

  // Row 2: Cyan & Blue Studio Glow (17..32)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(15 + 40 * (1 - t));
    const g = Math.round(70 + 170 * (1 - t));
    const b = Math.round(140 + 115 * (1 - t));
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      roughness: 0.4,
      metalness: 0.2,
      emissive: i < 3 ? 0.8 : 0.0, // Glowing cyans!
    });
  }

  // Row 3: Deep Navy & Royal Blue (33..48)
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
      roughness: 0.5,
      metalness: 0.1,
      emissive: 0.0,
    });
  }

  // Row 4: Lush Greens & Flora (49..64)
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
      roughness: 0.8,
      metalness: 0.0,
      emissive: 0.0,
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
      roughness: 0.9,
      metalness: 0.0,
      emissive: 0.0,
    });
  }

  // Row 6: Warm Amber, Gold & Yellows (81..96)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(255 - 50 * t);
    const g = Math.round(215 - 130 * t);
    const b = Math.round(40 - 20 * t);
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      roughness: 0.3,
      metalness: 0.8, // Metallic Gold ramp
      emissive: i < 3 ? 0.6 : 0.0,
    });
  }

  // Row 7: Fiery Orange & Lava (97..112)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(255 - 60 * t);
    const g = Math.round(120 - 90 * t);
    const b = Math.round(20 - 10 * t);
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      roughness: 0.5,
      metalness: 0.1,
      emissive: i < 4 ? 0.9 : 0.0, // Glowing lava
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
      roughness: 0.4,
      metalness: 0.2,
      emissive: 0.0,
    });
  }

  // Row 9: Magenta, Purple & Violet (129..144)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const r = Math.round(210 - 120 * t);
    const g = Math.round(50 - 20 * t);
    const b = Math.round(220 - 100 * t);
    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      roughness: 0.5,
      metalness: 0.3,
      emissive: i < 3 ? 0.7 : 0.0,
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
      roughness: 0.7,
      metalness: 0.0,
      emissive: 0.0,
    });
  }

  // Row 11: Pastels & Cute Cartoon tones (161..176)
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
      roughness: 0.6,
      metalness: 0.0,
      emissive: 0.0,
    });
  }

  // Fill remaining slots up to 256 with varied tones
  while (palette.length < 256) {
    const idx = palette.length;
    const hue = (idx * 137.508) % 360;
    const sat = 0.5 + 0.4 * ((idx % 3) / 2);
    const light = 0.3 + 0.5 * ((idx % 5) / 4);
    
    // HSL to RGB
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

    palette.push({
      r,
      g,
      b,
      a: 255,
      hex: rgbToHex(r, g, b),
      roughness: 0.5,
      metalness: (idx % 7 === 0) ? 0.7 : 0.0,
      emissive: (idx % 11 === 0) ? 0.5 : 0.0,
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
      return { r: 0, g: 0, b: 0, a: 0, hex: '#000000', roughness: 0.5, metalness: 0, emissive: 0 };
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
      roughness: 0.6,
      metalness: 0.0,
      emissive: 0.0,
    };
  });
}

