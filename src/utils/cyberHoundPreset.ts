/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AnimationClip, KeyframeEasing, NodeKeyframe, PaletteColor, SceneNode } from '../types/voxel';
import { generateDefaultPalette } from './palette';

/**
 * Rig Template 2: Armored Cyber-Hound / Mech-K9 Quadruped Rig
 * High-detail 15-part cybernetic canine rig featuring layered gunmetal-carbon armor,
 * glowing faceted amber-orange wrap visor, dual electric-blue dorsal reactor vents,
 * exposed hydraulic throat & waist pistons, circular rotary shoulder/hip servo drums,
 * toothed bronze/steel elbow, knee & hock gear hubs, swept stealth sensor ears,
 * segmented cyber-tail, digitigrade rear hocks, 3-toe mechanical claws grounded at
 * exact World Y = 0, and 6 game-ready clips: Idle, Walk, Run, Attack, Hit, Death.
 */
export function createCyberHoundPreset(): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
} {
  const palette = generateDefaultPalette();

  // Curated Cyber-Hound PBR palette (indices 226..240) — leaves base 225 swatches intact
  const ARMOR_OBSIDIAN = 226; // Deep recessed carbon plates, seam grooves, claw pads
  const ARMOR_CARBON = 227;   // Primary matte dark gunmetal armor shells
  const ARMOR_SLATE = 228;    // Secondary sculpted carapace plates
  const ARMOR_EDGE = 229;     // Specular beveled armor edges, ribs & trim
  const FRAME_DARK = 230;     // Internal skeletal chassis, black hoses, dark cavities
  const STEEL_MID = 231;      // Rotary servo bezels, toothed outer gears, brackets
  const CHROME_PISTON = 232;  // Hydraulic piston rods, bolts, claw tips
  const BRONZE_GEAR = 233;    // Bronze/brass inner gear hubs, waist couplings, jaw pistons
  const COPPER_WIRE = 234;    // Copper accent bolts, cog highlights, cables
  const VISOR_AMBER = 235;    // Glowing amber-orange tactical visor
  const VISOR_CORE = 236;     // Hot golden-amber visor core ridge
  const VISOR_RIM = 237;      // Dark amber visor perimeter bevel
  const CORE_BLUE = 238;      // Electric-blue dorsal reactor casing glow
  const CORE_CYAN = 239;      // Bright electric-blue dorsal reactor vents
  const CORE_WHITE = 240;     // White-hot dorsal reactor center strip

  const setSwatch = (
    idx: number,
    hex: string,
    roughness: number,
    metalness = 0,
    emissive = 0,
  ) => {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    palette[idx] = {
      r,
      g,
      b,
      a: 255,
      hex: `#${clean}`,
      materialType: emissive > 0 ? 'emissive' : metalness >= 0.45 ? 'metal' : 'diffuse',
      roughness,
      metalness,
      emissive,
    };
  };

  setSwatch(ARMOR_OBSIDIAN, '#1b1f27', 0.44, 0.56);
  setSwatch(ARMOR_CARBON, '#282e38', 0.36, 0.64);
  setSwatch(ARMOR_SLATE, '#3b4453', 0.30, 0.72);
  setSwatch(ARMOR_EDGE, '#556175', 0.24, 0.80);
  setSwatch(FRAME_DARK, '#12151b', 0.56, 0.42);
  setSwatch(STEEL_MID, '#6e7b8f', 0.22, 0.88);
  setSwatch(CHROME_PISTON, '#aebbd0', 0.14, 0.96);
  setSwatch(BRONZE_GEAR, '#8d663a', 0.28, 0.86);
  setSwatch(COPPER_WIRE, '#bd8042', 0.22, 0.90);
  setSwatch(VISOR_AMBER, '#ff8814', 0.12, 0.10, 0.95);
  setSwatch(VISOR_CORE, '#ffd166', 0.08, 0.05, 1.0);
  setSwatch(VISOR_RIM, '#a64108', 0.22, 0.20, 0.45);
  setSwatch(CORE_BLUE, '#2563eb', 0.15, 0.10, 0.85);
  setSwatch(CORE_CYAN, '#60a5fa', 0.10, 0.05, 1.0);
  setSwatch(CORE_WHITE, '#e0f2fe', 0.08, 0.0, 1.0);

  const clamp01 = (val: number) => Math.max(0, Math.min(1, val));

  const createEmptyGrid = (s: [number, number, number]) =>
    new Uint8Array(s[0] * s[1] * s[2]);

  const setVx = (
    v: Uint8Array,
    s: [number, number, number],
    x: number,
    y: number,
    z: number,
    c: number,
  ) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    const iz = Math.round(z);
    if (ix < 0 || ix >= s[0] || iy < 0 || iy >= s[1] || iz < 0 || iz >= s[2]) return;
    v[ix + iy * s[0] + iz * s[0] * s[1]] = c;
  };

  const drawBox = (
    v: Uint8Array,
    s: [number, number, number],
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    c: number,
  ) => {
    const ix0 = Math.max(0, Math.floor(Math.min(x0, x1)));
    const ix1 = Math.min(s[0] - 1, Math.floor(Math.max(x0, x1)));
    const iy0 = Math.max(0, Math.floor(Math.min(y0, y1)));
    const iy1 = Math.min(s[1] - 1, Math.floor(Math.max(y0, y1)));
    const iz0 = Math.max(0, Math.floor(Math.min(z0, z1)));
    const iz1 = Math.min(s[2] - 1, Math.floor(Math.max(z0, z1)));
    for (let z = iz0; z <= iz1; z++) {
      for (let y = iy0; y <= iy1; y++) {
        for (let x = ix0; x <= ix1; x++) {
          setVx(v, s, x, y, z, c);
        }
      }
    }
  };

  // Smooth tapered capsule between two 3D points with procedural PBR color callback
  const drawCapsule = (
    v: Uint8Array,
    s: [number, number, number],
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    rA: number,
    rB: number,
    colorFn: (x: number, y: number, z: number, t: number, dNorm: number) => number,
    scaleX = 1,
    scaleY = 1,
    scaleZ = 1,
  ) => {
    const maxR = Math.max(rA, rB) + 1.5;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx) - maxR * scaleX));
    const maxX = Math.min(s[0] - 1, Math.ceil(Math.max(ax, bx) + maxR * scaleX));
    const minY = Math.max(0, Math.floor(Math.min(ay, by) - maxR * scaleY));
    const maxY = Math.min(s[1] - 1, Math.ceil(Math.max(ay, by) + maxR * scaleY));
    const minZ = Math.max(0, Math.floor(Math.min(az, bz) - maxR * scaleZ));
    const maxZ = Math.min(s[2] - 1, Math.ceil(Math.max(az, bz) + maxR * scaleZ));

    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const abLenSq = Math.max(1e-5, abx * abx + aby * aby + abz * abz);

    for (let z = minZ; z <= maxZ; z++) {
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const t = clamp01(((x - ax) * abx + (y - ay) * aby + (z - az) * abz) / abLenSq);
          const cx = ax + abx * t;
          const cy = ay + aby * t;
          const cz = az + abz * t;
          const r = rA + (rB - rA) * t;
          const dx = (x - cx) / scaleX;
          const dy = (y - cy) / scaleY;
          const dz = (z - cz) / scaleZ;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d <= r) {
            const c = colorFn(x, y, z, t, d / Math.max(0.001, r));
            if (c > 0) setVx(v, s, x, y, z, c);
          }
        }
      }
    }
  };

  // Circular rotary servo drum or toothed bronze/steel gear wheel aligned along the X axis
  const drawServoDrumX = (
    v: Uint8Array,
    s: [number, number, number],
    xStart: number,
    xEnd: number,
    cy: number,
    cz: number,
    radius: number,
    outerDir: 1 | -1,
    toothed: boolean,
  ) => {
    const ix0 = Math.max(0, Math.floor(Math.min(xStart, xEnd)));
    const ix1 = Math.min(s[0] - 1, Math.floor(Math.max(xStart, xEnd)));
    const iy0 = Math.max(0, Math.floor(cy - radius - 1.5));
    const iy1 = Math.min(s[1] - 1, Math.ceil(cy + radius + 1.5));
    const iz0 = Math.max(0, Math.floor(cz - radius - 1.5));
    const iz1 = Math.min(s[2] - 1, Math.ceil(cz + radius + 1.5));

    for (let z = iz0; z <= iz1; z++) {
      for (let y = iy0; y <= iy1; y++) {
        const dy = y - cy;
        const dz = z - cz;
        const r = Math.sqrt(dy * dy + dz * dz);
        const ang = Math.atan2(dy, dz);
        const toothMod = toothed ? (Math.cos(ang * 12) > 0.15 ? 0.85 : -0.35) : 0;
        const effR = radius + toothMod;
        if (r > effR) continue;

        for (let x = ix0; x <= ix1; x++) {
          const isOuterFace = outerDir === 1 ? x >= ix1 - 1 : x <= ix0 + 1;
          const isOuterRim = outerDir === 1 ? x === ix1 : x === ix0;
          let col = ARMOR_OBSIDIAN;

          if (toothed) {
            if (r > radius - 1.3) {
              col = isOuterFace ? STEEL_MID : ARMOR_SLATE;
            } else if (r > radius * 0.56) {
              col = isOuterRim ? FRAME_DARK : BRONZE_GEAR;
            } else if (r > radius * 0.30) {
              col = isOuterFace ? BRONZE_GEAR : STEEL_MID;
            } else {
              col = isOuterRim ? COPPER_WIRE : CHROME_PISTON;
            }
          } else {
            if (r > radius - 1.2) {
              col = isOuterRim ? ARMOR_EDGE : ARMOR_CARBON;
            } else if (r > radius * 0.68) {
              col = isOuterRim ? STEEL_MID : ARMOR_OBSIDIAN;
            } else if (r > radius * 0.44) {
              col = isOuterRim ? FRAME_DARK : ARMOR_CARBON;
            } else if (r > radius * 0.24) {
              col = isOuterFace ? STEEL_MID : BRONZE_GEAR;
            } else {
              col = isOuterRim ? CHROME_PISTON : COPPER_WIRE;
            }
            if (isOuterRim && Math.abs(r - radius * 0.78) < 0.75) {
              const boltStep = Math.abs(((ang + Math.PI) % (Math.PI / 3)) - Math.PI / 6);
              if (boltStep < 0.16) col = CHROME_PISTON;
            }
          }
          setVx(v, s, x, y, z, col);
        }
      }
    }
  };

  // =========================================================================
  // 1. BODY / TORSO (32 × 32 × 74) — Layered Carbon Ribcage, Dual Electric-Blue
  //    Dorsal Reactors, Tucked Exposed Hydraulic Waist & Pelvic Armor
  // =========================================================================
  const bodySize: [number, number, number] = [32, 32, 74];
  const bodyVoxels = createEmptyGrid(bodySize);
  const bCx = 15.5;

  // 1A. Internal heavy dark spine girder running full length of torso
  for (let z = 6; z <= 68; z++) {
    const t = (z - 6) / 62;
    const spineY = 19.5 + Math.sin(t * Math.PI) * 3.0;
    const halfW = z >= 22 && z <= 42 ? 3.2 : 5.0;
    for (let y = Math.floor(spineY - 3.5); y <= Math.ceil(spineY + 3.5); y++) {
      for (let x = Math.floor(bCx - halfW); x <= Math.ceil(bCx + halfW); x++) {
        const isRib = z % 4 === 0;
        setVx(bodyVoxels, bodySize, x, y, z, isRib ? STEEL_MID : FRAME_DARK);
      }
    }
  }

  // 1B. Sculpted Front Ribcage / Armored Chest Carapace (z = 36..69)
  for (let z = 36; z <= 69; z++) {
    const u = (z - 36) / 33; // 0 = rear rib edge, 1 = front sternum
    const topY = 27.5 - (u > 0.72 ? (u - 0.72) * 14 : 0) - (u < 0.18 ? (0.18 - u) * 4 : 0);
    const botY = 4.5 + Math.pow(u - 0.52, 2) * 28 + (u < 0.25 ? (0.25 - u) * 16 : 0);
    const midY = (topY + botY) * 0.5;
    const halfH = Math.max(3, (topY - botY) * 0.5);
    const halfW =
      13.8 * Math.sin(Math.pow(clamp01(u * 0.92 + 0.08), 0.75) * Math.PI * 0.88 + 0.2);

    for (let y = Math.floor(botY); y <= Math.ceil(topY); y++) {
      const ny = (y - midY) / halfH;
      for (let x = 1; x < bodySize[0] - 1; x++) {
        const dx = Math.abs(x - bCx);
        const nyAbs = Math.abs(ny);
        const facetW =
          halfW *
          (ny > 0.45 ? 1 - (ny - 0.45) * 0.72 : ny < -0.45 ? 1 - (-ny - 0.45) * 0.82 : 1.0);
        const superEllipse = Math.pow(dx / Math.max(1, facetW), 2.6) + Math.pow(nyAbs, 2.6);
        if (superEllipse > 1.0) continue;

        let col = ARMOR_CARBON;
        const onOuter = superEllipse > 0.78;
        const seamLine = Math.abs((y - 16) - (z - 52) * 0.55);
        const upperSeam = Math.abs(y - 23.5);
        const sternalRib = z >= 60 && y <= 14 && y % 3 === 0;

        if (sternalRib) {
          col = ARMOR_OBSIDIAN;
        } else if (seamLine < 0.85 || upperSeam < 0.65) {
          col = ARMOR_OBSIDIAN;
        } else if (onOuter && ny > 0.52) {
          col = ARMOR_SLATE;
        } else if (onOuter && Math.abs(y - 22) <= 1 && z >= 42 && z <= 64) {
          col = ARMOR_EDGE;
        } else if (
          onOuter &&
          dx > facetW * 0.82 &&
          z >= 40 &&
          z <= 60 &&
          y >= 13 &&
          y <= 21
        ) {
          col = z % 8 === 0 ? ARMOR_OBSIDIAN : ARMOR_SLATE;
        } else if (ny < -0.62) {
          col = ARMOR_OBSIDIAN;
        }
        setVx(bodyVoxels, bodySize, x, y, z, col);
      }
    }
  }

  // Front armored collar shroud / pectoral vents (z = 64..71)
  for (let z = 64; z <= 71; z++) {
    const u = (z - 64) / 7;
    const hw = 9.5 - u * 3.0;
    for (let y = 11; y <= 23; y++) {
      for (let x = Math.floor(bCx - hw); x <= Math.ceil(bCx + hw); x++) {
        const dx = Math.abs(x - bCx);
        if (dx > hw - 1.6 && y >= 13 && y <= 21) {
          setVx(bodyVoxels, bodySize, x, y, z, y % 2 === 0 ? ARMOR_SLATE : ARMOR_EDGE);
        }
      }
    }
  }

  // 1C. Tucked Exposed Robotic Waist / Abdomen (z = 19..39)
  for (let z = 19; z <= 39; z++) {
    const seg = Math.floor((z - 19) / 4);
    const archY = 25.8 + Math.sin(((z - 19) / 20) * Math.PI) * 1.4;
    const plateW = 9.5 + (z - 19) * 0.14;
    const isGap = (z - 19) % 4 === 0;
    for (let y = Math.floor(archY - 4); y <= Math.ceil(archY + 1.5); y++) {
      for (let x = Math.floor(bCx - plateW); x <= Math.ceil(bCx + plateW); x++) {
        const dx = Math.abs(x - bCx);
        const ny = (y - (archY - 1.5)) / 3.2;
        if ((dx / plateW) ** 2 + Math.max(0, ny) ** 2 > 1.0) continue;
        if (y < archY - 2 && dx < plateW - 2.2) continue;
        let c = isGap ? ARMOR_OBSIDIAN : seg % 2 === 0 ? ARMOR_CARBON : ARMOR_SLATE;
        if (!isGap && y >= Math.floor(archY + 0.5) && dx < 5) c = ARMOR_EDGE;
        setVx(bodyVoxels, bodySize, x, y, z, c);
      }
    }
  }

  // Exposed mechanical guts, diagonal hydraulic cylinders, ribbed cables & bronze couplers
  for (const side of [-1, 1] as const) {
    drawCapsule(
      bodyVoxels,
      bodySize,
      bCx + side * 7.2, 19, 38,
      bCx + side * 6.8, 13.5, 20,
      1.35, 1.35,
      (_x, _y, _z, t) => (t > 0.34 && t < 0.68 ? CHROME_PISTON : STEEL_MID),
    );
    drawCapsule(
      bodyVoxels,
      bodySize,
      bCx + side * 5.6, 12.5, 39,
      bCx + side * 6.2, 17.5, 20,
      1.2, 1.2,
      (_x, _y, _z, t) =>
        t < 0.25 || t > 0.78
          ? BRONZE_GEAR
          : t > 0.45 && t < 0.62
            ? COPPER_WIRE
            : FRAME_DARK,
    );
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const z = 20 + t * 18;
      const y = 13.5 - Math.sin(t * Math.PI) * 3.0;
      const x = bCx + side * (7.8 - Math.sin(t * Math.PI) * 1.2);
      const col = i % 3 === 0 ? ARMOR_EDGE : FRAME_DARK;
      drawBox(bodyVoxels, bodySize, x - 0.5, y - 0.5, z - 0.5, x + 0.5, y + 0.5, z + 0.5, col);
    }
    drawCapsule(
      bodyVoxels,
      bodySize,
      bCx + side * 4.2, 15.5, 36,
      bCx + side * 4.2, 14.5, 22,
      0.85, 0.85,
      (_x, _y, _z, t) => (Math.floor(t * 10) % 2 === 0 ? COPPER_WIRE : BRONZE_GEAR),
    );
  }

  // 1D. Rear Pelvic Armor Housing & Hip Mounting Sockets (z = 3..21)
  for (let z = 3; z <= 21; z++) {
    const u = (z - 3) / 18;
    const topY = 23.0 + Math.sin(u * Math.PI * 0.85) * 3.2;
    const botY = 12.5 - Math.sin(u * Math.PI) * 2.5;
    const midY = (topY + botY) * 0.5;
    const halfH = Math.max(2.5, (topY - botY) * 0.5);
    const halfW = 7.0 + Math.sin(u * Math.PI * 0.85) * 5.8;

    for (let y = Math.floor(botY); y <= Math.ceil(topY); y++) {
      const ny = (y - midY) / halfH;
      for (let x = 2; x < bodySize[0] - 2; x++) {
        const dx = Math.abs(x - bCx);
        const se = Math.pow(dx / Math.max(1, halfW), 2.4) + Math.pow(Math.abs(ny), 2.4);
        if (se > 1.0) continue;
        let col = ARMOR_CARBON;
        if (se > 0.8 && ny > 0.45) col = ARMOR_SLATE;
        else if (z % 6 === 0 && se > 0.78) col = ARMOR_OBSIDIAN;
        else if (ny < -0.55) col = FRAME_DARK;
        setVx(bodyVoxels, bodySize, x, y, z, col);
      }
    }
  }

  // Shoulder & hip steel axle stubs connecting torso cleanly into upper legs
  drawServoDrumX(bodyVoxels, bodySize, 1, 30, 14, 57, 4.2, 1, false);
  drawServoDrumX(bodyVoxels, bodySize, 1, 30, 16, 15, 4.2, 1, false);

  // 1E. DUAL ELECTRIC-BLUE DORSAL POWER-CORE VENTS
  for (let z = 35; z <= 51; z++) {
    const isEndCap = z === 35 || z === 51;
    for (let x = 10; x <= 21; x++) {
      const dx = Math.abs(x - bCx);
      if (dx >= 4.2 || isEndCap) {
        setVx(bodyVoxels, bodySize, x, 27, z, ARMOR_OBSIDIAN);
        setVx(bodyVoxels, bodySize, x, 28, z, ARMOR_SLATE);
        if (dx <= 5.2) setVx(bodyVoxels, bodySize, x, 29, z, ARMOR_EDGE);
      } else {
        const isLouver = z % 3 === 0 && dx > 1.6;
        setVx(bodyVoxels, bodySize, x, 27, z, CORE_BLUE);
        setVx(bodyVoxels, bodySize, x, 28, z, dx < 2.2 ? CORE_CYAN : CORE_BLUE);
        setVx(
          bodyVoxels,
          bodySize,
          x,
          29,
          z,
          isLouver ? ARMOR_OBSIDIAN : dx < 1.2 ? CORE_WHITE : dx < 2.8 ? CORE_CYAN : CORE_BLUE,
        );
        if (dx < 2.0 && !isLouver) {
          setVx(bodyVoxels, bodySize, x, 30, z, dx < 1.0 ? CORE_WHITE : CORE_CYAN);
        }
      }
    }
  }
  for (let z = 56; z <= 63; z++) {
    const isEnd = z === 56 || z === 63;
    for (let x = 11; x <= 20; x++) {
      const dx = Math.abs(x - bCx);
      if (dx >= 3.3 || isEnd) {
        setVx(bodyVoxels, bodySize, x, 27, z, ARMOR_CARBON);
        setVx(bodyVoxels, bodySize, x, 28, z, ARMOR_SLATE);
        if (dx <= 4.0) setVx(bodyVoxels, bodySize, x, 29, z, ARMOR_EDGE);
      } else {
        setVx(bodyVoxels, bodySize, x, 27, z, CORE_BLUE);
        setVx(bodyVoxels, bodySize, x, 28, z, dx < 1.6 ? CORE_CYAN : CORE_BLUE);
        setVx(bodyVoxels, bodySize, x, 29, z, dx < 1.0 ? CORE_WHITE : CORE_CYAN);
      }
    }
  }

  // =========================================================================
  // 2. NECK (20 × 26 × 26) — Layered Dorsal Cervical Armor + Exposed Twin
  //    Diagonal Hydraulic Throat Pistons & Cables
  // =========================================================================
  const neckSize: [number, number, number] = [20, 26, 26];
  const neckVoxels = createEmptyGrid(neckSize);
  const nCx = 9.5;

  drawCapsule(
    neckVoxels,
    neckSize,
    nCx, 7, 5,
    nCx, 17, 18,
    5.4, 4.6,
    (x, y, _z, t) => {
      const isRing = Math.floor(t * 7) % 2 === 0;
      const dx = Math.abs(x - nCx);
      if (y > 11 + t * 7 && dx < 5.5) return isRing ? ARMOR_SLATE : ARMOR_CARBON;
      return isRing ? ARMOR_OBSIDIAN : FRAME_DARK;
    },
    1.05, 1.0, 1.0,
  );

  for (let seg = 0; seg < 3; seg++) {
    const t = seg / 2.2;
    const cz = 6 + seg * 5.2;
    const cy = 13.5 + seg * 3.4;
    const hw = 7.4 - seg * 0.6;
    for (let dz = -2; dz <= 3; dz++) {
      for (let dy = -3; dy <= 3; dy++) {
        for (let x = Math.floor(nCx - hw); x <= Math.ceil(nCx + hw); x++) {
          const dx = Math.abs(x - nCx);
          const dist = (dx / hw) ** 2 + (dy / 3.2) ** 2;
          if (dist > 1.0 || dy < -1.5) continue;
          const yy = Math.round(cy + dy + dz * 0.35);
          const zz = Math.round(cz + dz);
          let c = ARMOR_CARBON;
          if (dz === 3) c = ARMOR_EDGE;
          else if (dy >= 2) c = ARMOR_SLATE;
          else if (dz === -2) c = ARMOR_OBSIDIAN;
          setVx(neckVoxels, neckSize, x, yy, zz, c);
        }
      }
    }
    drawBox(
      neckVoxels,
      neckSize,
      nCx - 1, cy + 2.5, cz,
      nCx + 1, cy + 3.5, cz + 2,
      t > 0.5 ? ARMOR_EDGE : STEEL_MID,
    );
  }

  for (const side of [-1, 1] as const) {
    drawCapsule(
      neckVoxels,
      neckSize,
      nCx + side * 5.2, 5.5, 6,
      nCx + side * 4.5, 13.5, 19,
      1.3, 1.15,
      (_x, _y, _z, t) => (t > 0.3 && t < 0.72 ? CHROME_PISTON : STEEL_MID),
    );
    drawCapsule(
      neckVoxels,
      neckSize,
      nCx + side * 3.0, 3.5, 8,
      nCx + side * 3.2, 11.0, 20,
      1.05, 0.95,
      (_x, _y, _z, t) =>
        t < 0.25 || t > 0.8
          ? BRONZE_GEAR
          : Math.floor(t * 14) % 2 === 0
            ? FRAME_DARK
            : ARMOR_SLATE,
    );
    drawCapsule(
      neckVoxels,
      neckSize,
      nCx + side * 6.8, 10.0, 7,
      nCx + side * 6.0, 16.5, 16,
      1.4, 1.2,
      (_x, _y, _z, t) => (t > 0.75 ? ARMOR_EDGE : ARMOR_SLATE),
    );
  }

  // =========================================================================
  // 3. HEAD & SNOUT (22 × 22 × 34) — Predatory Stealth Cranium, Glowing
  //    Faceted Amber-Orange Wrap Visor, Circular Cheek Servos, Tapered Snout
  //    & Copper-Bolted Mechanical Lower Jaw
  // =========================================================================
  const headSize: [number, number, number] = [22, 22, 34];
  const headVoxels = createEmptyGrid(headSize);
  const hCx = 10.5;

  for (let z = 2; z <= 18; z++) {
    const u = (z - 2) / 16;
    const topY = 18.8 - u * 1.4 - (u < 0.2 ? (0.2 - u) * 7 : 0);
    const botY = 6.8 + (u < 0.25 ? (0.25 - u) * 5 : 0);
    const halfW = 8.4 - Math.abs(u - 0.45) * 2.4;
    for (let y = Math.floor(botY); y <= Math.ceil(topY); y++) {
      const ny = (y - (topY + botY) * 0.5) / Math.max(1, (topY - botY) * 0.5);
      for (let x = 1; x < headSize[0] - 1; x++) {
        const dx = Math.abs(x - hCx);
        const facetW = halfW * (ny > 0.4 ? 1 - (ny - 0.4) * 0.6 : 1.0);
        if ((dx / Math.max(1, facetW)) ** 2.6 + Math.abs(ny) ** 2.6 > 1.0) continue;
        let c = ARMOR_CARBON;
        if (y >= Math.floor(topY - 1) && dx < 4.5) c = ARMOR_SLATE;
        if (y === Math.floor(topY) && dx < 2.2) c = ARMOR_EDGE;
        if (z === 10 || z === 14) c = ARMOR_OBSIDIAN;
        setVx(headVoxels, headSize, x, y, z, c);
      }
    }
  }

  // Predatory angled brow ridge overhanging the glowing amber visor
  for (let z = 14; z <= 21; z++) {
    const u = (z - 14) / 7;
    const hw = 7.4 - u * 2.1;
    const browY = 16.4 - u * 2.4;
    for (let x = Math.floor(hCx - hw); x <= Math.ceil(hCx + hw); x++) {
      const dx = Math.abs(x - hCx);
      const yOff = Math.round(browY - dx * 0.16);
      setVx(headVoxels, headSize, x, yOff, z, ARMOR_SLATE);
      setVx(headVoxels, headSize, x, yOff + 1, z, dx < 2.8 ? ARMOR_EDGE : ARMOR_CARBON);
    }
  }

  // Glowing faceted amber-orange wrap-around tactical visor
  for (let z = 13; z <= 22; z++) {
    const u = (z - 13) / 9;
    const visorTop = 15.0 - u * 1.4;
    const visorBot = 10.6 + (1 - u) * 0.9;
    const outerW = 8.3 - u * 2.6;
    for (let y = Math.floor(visorBot); y <= Math.ceil(visorTop); y++) {
      for (let x = 2; x < headSize[0] - 2; x++) {
        const dx = Math.abs(x - hCx);
        if (dx > outerW || dx < (u < 0.72 ? 2.4 : 0.8)) continue;
        if (z < 16 && y < 11.5 + (16 - z) * 0.45) continue;
        const isEdge =
          y === Math.floor(visorBot) ||
          y === Math.ceil(visorTop) ||
          z === 13 ||
          z === 22;
        const isCore =
          !isEdge &&
          y >= Math.floor(visorBot + 1) &&
          y <= Math.floor(visorTop - 1) &&
          z >= 15 &&
          z <= 20;
        const col = isEdge ? VISOR_RIM : isCore ? VISOR_CORE : VISOR_AMBER;
        setVx(headVoxels, headSize, x, y, z, col);
      }
    }
  }

  // Tapered armored upper snout / muzzle
  for (let z = 18; z <= 33; z++) {
    const u = (z - 18) / 15;
    const topY = 13.5 - u * 3.0;
    const botY = 6.8 + u * 0.5;
    const halfW = 6.2 - u * 2.5;
    for (let y = Math.floor(botY); y <= Math.ceil(topY); y++) {
      const ny = (y - (topY + botY) * 0.5) / Math.max(1, (topY - botY) * 0.5);
      for (let x = 4; x < headSize[0] - 4; x++) {
        const dx = Math.abs(x - hCx);
        const facetW = halfW * (ny > 0.3 ? 1 - (ny - 0.3) * 0.48 : 1.0);
        if ((dx / Math.max(1, facetW)) ** 2.6 + Math.abs(ny) ** 2.6 > 1.0) continue;
        let col = ARMOR_CARBON;
        if (y >= Math.floor(topY)) col = dx < 1.6 ? ARMOR_EDGE : ARMOR_SLATE;
        else if (z >= 31 && y >= Math.floor(botY + 1) && y <= Math.floor(topY - 1)) {
          col = ARMOR_OBSIDIAN;
        } else if (z % 4 === 0 && dx > facetW * 0.72) {
          col = ARMOR_OBSIDIAN;
        }
        setVx(headVoxels, headSize, x, y, z, col);
      }
    }
  }
  setVx(headVoxels, headSize, 9, 8, 33, FRAME_DARK);
  setVx(headVoxels, headSize, 12, 8, 33, FRAME_DARK);
  setVx(headVoxels, headSize, 10, 9, 33, STEEL_MID);
  setVx(headVoxels, headSize, 11, 9, 33, STEEL_MID);

  // Mechanical lower jaw + exposed copper/bronze micro-pistons & teeth seam
  for (let z = 11; z <= 31; z++) {
    const u = (z - 11) / 20;
    const halfW = 5.6 - u * 2.4;
    const jawBot = 3.2 + u * 1.4;
    const jawTop = 6.4 + u * 0.4;
    for (let y = Math.floor(jawBot); y <= Math.ceil(jawTop); y++) {
      for (let x = Math.floor(hCx - halfW); x <= Math.ceil(hCx + halfW); x++) {
        const dx = Math.abs(x - hCx);
        let col = ARMOR_OBSIDIAN;
        if (y === Math.ceil(jawTop) && z >= 18 && z <= 29 && dx > halfW - 1.3) {
          col = z % 2 === 0 ? COPPER_WIRE : BRONZE_GEAR;
        } else if (y === Math.floor(jawBot)) {
          col = ARMOR_SLATE;
        } else if (dx > halfW - 1.2) {
          col = ARMOR_CARBON;
        }
        setVx(headVoxels, headSize, x, y, z, col);
      }
    }
  }

  // Circular rotary cheek & jaw servo hubs
  drawServoDrumX(headVoxels, headSize, 18, 20, 9.5, 11.5, 3.2, 1, false);
  drawServoDrumX(headVoxels, headSize, 1, 3, 9.5, 11.5, 3.2, -1, false);
  drawServoDrumX(headVoxels, headSize, 17, 19, 6.0, 17.5, 1.9, 1, true);
  drawServoDrumX(headVoxels, headSize, 2, 4, 6.0, 17.5, 1.9, -1, true);

  // =========================================================================
  // 4. SWEPT-BACK STEALTH SENSOR EARS (8 × 14 × 16, Left & Right Mirrored)
  // =========================================================================
  const buildEar = (isLeft: boolean) => {
    const s: [number, number, number] = [8, 14, 16];
    const v = createEmptyGrid(s);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const zc = 13.0 - t * 12.0;
      const yc = 2.0 + t * 10.2;
      const xc = isLeft ? 3.5 + t * 1.1 : 4.5 - t * 1.1;
      const rZ = 2.8 * (1 - t * 0.72);
      const rY = 2.4 * (1 - t * 0.75);
      const rX = 2.2 * (1 - t * 0.65);

      for (let z = Math.max(0, Math.floor(zc - rZ)); z <= Math.min(s[2] - 1, Math.ceil(zc + rZ)); z++) {
        for (let y = Math.max(0, Math.floor(yc - rY)); y <= Math.min(s[1] - 1, Math.ceil(yc + rY)); y++) {
          for (let x = Math.max(0, Math.floor(xc - rX)); x <= Math.min(s[0] - 1, Math.ceil(xc + rX)); x++) {
            const d =
              ((x - xc) / Math.max(0.5, rX)) ** 2 +
              ((y - yc) / Math.max(0.5, rY)) ** 2 +
              ((z - zc) / Math.max(0.5, rZ)) ** 2;
            if (d > 1.0) continue;
            const isInnerSide = isLeft ? x < xc - 0.3 : x > xc + 0.3;
            const isLeadingEdge = z >= Math.floor(zc + rZ * 0.45);
            let col = ARMOR_CARBON;
            if (isInnerSide && t > 0.15 && t < 0.85) col = FRAME_DARK;
            else if (isLeadingEdge) col = ARMOR_EDGE;
            else if (y > yc) col = ARMOR_SLATE;
            setVx(v, s, x, y, z, col);
          }
        }
      }
    }
    drawServoDrumX(v, s, isLeft ? 5 : 1, isLeft ? 6 : 2, 3.0, 11.5, 2.0, isLeft ? 1 : -1, false);
    return { size: s, voxels: v };
  };

  const earL = buildEar(true);
  const earR = buildEar(false);

  // =========================================================================
  // 5. SEGMENTED S-CURVE CYBER-TAIL (8 × 18 × 36)
  // =========================================================================
  const tailSize: [number, number, number] = [8, 18, 36];
  const tailVoxels = createEmptyGrid(tailSize);
  const tCx = 3.5;

  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const zc = 34.0 - t * 33.0;
    const yc = 7.0 - Math.sin(t * Math.PI * 0.78) * 3.0 + Math.pow(t, 2.2) * 10.5;
    const rad = 3.1 * (1 - t * 0.68);
    const segIdx = Math.floor(t * 11);
    const isJoint = (t * 11) % 1 < 0.24;

    for (let z = Math.max(0, Math.floor(zc - 1.5)); z <= Math.min(tailSize[2] - 1, Math.ceil(zc + 1.5)); z++) {
      for (let y = Math.max(0, Math.floor(yc - rad - 1)); y <= Math.min(tailSize[1] - 1, Math.ceil(yc + rad + 1)); y++) {
        for (let x = Math.max(0, Math.floor(tCx - rad - 1)); x <= Math.min(tailSize[0] - 1, Math.ceil(tCx + rad + 1)); x++) {
          const d = Math.sqrt((x - tCx) ** 2 + (y - yc) ** 2);
          if (d > rad) continue;
          let col = isJoint ? FRAME_DARK : segIdx % 2 === 0 ? ARMOR_CARBON : ARMOR_SLATE;
          if (!isJoint && y > yc + rad * 0.4) col = ARMOR_EDGE;
          else if (!isJoint && y < yc - rad * 0.45) col = ARMOR_OBSIDIAN;
          setVx(tailVoxels, tailSize, x, y, z, col);
        }
      }
    }
  }

  // =========================================================================
  // 6. FRONT UPPER LEGS (14 × 34 × 22)
  // =========================================================================
  const buildFrontUpper = (isLeft: boolean) => {
    const s: [number, number, number] = [14, 34, 22];
    const v = createEmptyGrid(s);
    const outerDir: 1 | -1 = isLeft ? 1 : -1;
    const cx = isLeft ? 6.5 : 7.5;

    drawCapsule(
      v, s,
      cx, 26, 11,
      cx, 4.5, 8,
      3.5, 2.8,
      (_x, _y, _z, t) => (Math.floor(t * 9) % 2 === 0 ? STEEL_MID : FRAME_DARK),
      0.85, 1.0, 1.0,
    );

    drawCapsule(
      v, s,
      cx + outerDir * 0.8, 25, 11.5,
      cx + outerDir * 0.6, 8, 8.5,
      5.2, 3.9,
      (x, y, z, t, dNorm) => {
        const isOuter = isLeft ? x >= cx + 2.2 : x <= cx - 2.2;
        if (isOuter && y >= 11 && y <= 19 && Math.abs(z - 10) <= 2 && y % 2 === 0) {
          return STEEL_MID;
        }
        if (dNorm > 0.78 && z > 11.5) return ARMOR_EDGE;
        if (t > 0.42 && t < 0.48) return ARMOR_OBSIDIAN;
        return isOuter ? ARMOR_SLATE : ARMOR_CARBON;
      },
      0.88, 1.0, 1.18,
    );

    drawCapsule(
      v, s,
      cx - outerDir * 0.5, 22, 6.2,
      cx - outerDir * 0.5, 7, 5.2,
      1.3, 1.2,
      (_x, _y, _z, t) => (t > 0.35 && t < 0.72 ? CHROME_PISTON : BRONZE_GEAR),
    );

    drawServoDrumX(v, s, isLeft ? 2 : 0, isLeft ? 13 : 11, 26.5, 11.0, 6.4, outerDir, false);
    drawServoDrumX(v, s, isLeft ? 2 : 1, isLeft ? 12 : 11, 4.5, 8.0, 4.2, outerDir, true);

    return { size: s, voxels: v };
  };

  // =========================================================================
  // 7. SHARED 3-TOE ARTICULATED MECHANICAL CLAWS (Grounded at local y = 0)
  // =========================================================================
  const buildMechanicalPaw = (
    v: Uint8Array,
    s: [number, number, number],
    cx: number,
    wristZ: number,
    outerDir: 1 | -1,
  ) => {
    drawServoDrumX(
      v,
      s,
      Math.max(1, cx - 3.5),
      Math.min(s[0] - 2, cx + 3.5),
      5.5,
      wristZ,
      2.5,
      outerDir,
      true,
    );

    drawCapsule(
      v, s,
      cx, 5.5, wristZ,
      cx, 2.2, wristZ + 4.5,
      2.6, 2.8,
      (_x, y) => (y >= 3 ? ARMOR_SLATE : ARMOR_CARBON),
      1.15, 0.75, 1.0,
    );

    const toes = [
      { dx: 0, dz: 8.6, w: 1.35 },
      { dx: -2.8, dz: 7.4, w: 1.2 },
      { dx: 2.8, dz: 7.4, w: 1.2 },
    ];
    for (const toe of toes) {
      drawCapsule(
        v, s,
        cx + toe.dx * 0.65, 2.6, wristZ + 2.8,
        cx + toe.dx, 1.2, wristZ + toe.dz - 1.5,
        toe.w, toe.w * 0.9,
        (_x, y, _z, t) => (y === 0 ? ARMOR_OBSIDIAN : t > 0.65 ? STEEL_MID : ARMOR_CARBON),
      );
      const tipX = Math.round(cx + toe.dx);
      const tipZ = Math.min(s[2] - 1, Math.round(wristZ + toe.dz));
      setVx(v, s, tipX, 0, tipZ, CHROME_PISTON);
      setVx(v, s, tipX, 1, tipZ - 1, STEEL_MID);
      setVx(v, s, tipX, 0, tipZ - 1, ARMOR_OBSIDIAN);
      setVx(v, s, tipX, 0, Math.max(0, tipZ - 2), ARMOR_OBSIDIAN);
    }

    drawBox(v, s, cx - 1.5, 0, wristZ - 2.5, cx + 1.5, 2, wristZ + 0.5, ARMOR_OBSIDIAN);
    drawBox(v, s, cx - 1, 1, wristZ - 3, cx + 1, 2, wristZ - 2, STEEL_MID);
  };

  // =========================================================================
  // 8. FRONT LOWER LEGS (12 × 34 × 20) — Pivot at (6, 31, 8) -> World Y = 0!
  // =========================================================================
  const buildFrontLower = (isLeft: boolean) => {
    const s: [number, number, number] = [12, 34, 20];
    const v = createEmptyGrid(s);
    const outerDir: 1 | -1 = isLeft ? 1 : -1;
    const cx = 5.5;

    drawServoDrumX(v, s, 2, 9, 31, 8, 2.8, outerDir, false);

    drawCapsule(
      v, s,
      cx, 31, 8.0,
      cx, 6.0, 9.5,
      2.5, 2.0,
      (_x, _y, _z, t) => (Math.floor(t * 10) % 2 === 0 ? ARMOR_CARBON : FRAME_DARK),
      0.95, 1.0, 1.0,
    );

    drawCapsule(
      v, s,
      cx + outerDir * 0.4, 28, 10.6,
      cx + outerDir * 0.4, 9, 11.4,
      2.2, 1.5,
      (_x, y, z) => (z >= 12 ? ARMOR_EDGE : y % 5 === 0 ? ARMOR_OBSIDIAN : ARMOR_SLATE),
      1.05, 1.0, 0.78,
    );

    drawCapsule(
      v, s,
      cx - outerDir * 0.3, 29, 5.4,
      cx - outerDir * 0.3, 7, 7.2,
      1.15, 1.05,
      (_x, _y, _z, t) => (t > 0.3 && t < 0.72 ? CHROME_PISTON : STEEL_MID),
    );

    drawBox(v, s, isLeft ? 8 : 2, 18, 7, isLeft ? 9 : 3, 22, 10, BRONZE_GEAR);
    buildMechanicalPaw(v, s, cx, 9.5, outerDir);

    return { size: s, voxels: v };
  };

  // =========================================================================
  // 9. REAR UPPER LEGS (14 × 34 × 26)
  // =========================================================================
  const buildRearUpper = (isLeft: boolean) => {
    const s: [number, number, number] = [14, 34, 26];
    const v = createEmptyGrid(s);
    const outerDir: 1 | -1 = isLeft ? 1 : -1;
    const cx = isLeft ? 6.5 : 7.5;

    drawCapsule(
      v, s,
      cx, 26, 13,
      cx, 4.5, 15,
      4.2, 3.0,
      (_x, _y, _z, t) => (Math.floor(t * 8) % 2 === 0 ? FRAME_DARK : STEEL_MID),
      0.85, 1.0, 1.15,
    );

    drawCapsule(
      v, s,
      cx + outerDir * 0.9, 25, 12.2,
      cx + outerDir * 0.6, 8.5, 14.5,
      6.4, 4.3,
      (x, y, z, t, dNorm) => {
        const isOuter = isLeft ? x >= cx + 2.5 : x <= cx - 2.5;
        if (isOuter && y >= 13 && y <= 20 && Math.abs(z - 13) <= 2 && z % 2 === 0) {
          return ARMOR_OBSIDIAN;
        }
        if (dNorm > 0.8 && z > 16) return ARMOR_EDGE;
        if (t > 0.45 && t < 0.51) return ARMOR_OBSIDIAN;
        return isOuter ? ARMOR_SLATE : ARMOR_CARBON;
      },
      0.86, 1.0, 1.38,
    );

    drawCapsule(
      v, s,
      cx - outerDir * 0.5, 22, 6.8,
      cx - outerDir * 0.5, 6.5, 9.8,
      1.4, 1.25,
      (_x, _y, _z, t) => (t > 0.34 && t < 0.72 ? CHROME_PISTON : BRONZE_GEAR),
    );

    drawServoDrumX(v, s, isLeft ? 2 : 0, isLeft ? 13 : 11, 26.5, 13.0, 6.6, outerDir, false);
    drawServoDrumX(v, s, isLeft ? 2 : 1, isLeft ? 12 : 11, 4.5, 15.0, 4.5, outerDir, true);

    return { size: s, voxels: v };
  };

  // =========================================================================
  // 10. REAR LOWER LEGS (12 × 36 × 24) — Pivot at (6, 33, 15) -> World Y = 0!
  // =========================================================================
  const buildRearLower = (isLeft: boolean) => {
    const s: [number, number, number] = [12, 36, 24];
    const v = createEmptyGrid(s);
    const outerDir: 1 | -1 = isLeft ? 1 : -1;
    const cx = 5.5;

    drawServoDrumX(v, s, 2, 9, 33, 15, 2.8, outerDir, false);

    drawCapsule(
      v, s,
      cx, 33.0, 15.0,
      cx, 19.5, 5.5,
      2.8, 2.3,
      (_x, y, _z, t) => (t > 0.25 && t < 0.75 && y % 3 === 0 ? ARMOR_EDGE : ARMOR_SLATE),
      0.95, 1.0, 1.05,
    );

    drawCapsule(
      v, s,
      cx - outerDir * 0.4, 30.5, 11.2,
      cx - outerDir * 0.4, 19.0, 3.2,
      1.15, 1.05,
      (_x, _y, _z, t) => (t > 0.3 && t < 0.74 ? CHROME_PISTON : STEEL_MID),
    );

    drawServoDrumX(v, s, 1, 10, 19.5, 5.5, 3.5, outerDir, true);

    drawCapsule(
      v, s,
      cx, 19.5, 5.5,
      cx, 5.5, 10.5,
      2.2, 1.85,
      (_x, _y, _z, t) => (Math.floor(t * 9) % 2 === 0 ? ARMOR_CARBON : FRAME_DARK),
      0.95, 1.0, 1.0,
    );

    drawCapsule(
      v, s,
      cx + outerDir * 0.3, 17.5, 7.8,
      cx + outerDir * 0.3, 7.5, 11.8,
      1.6, 1.3,
      (_x, y) => (y % 4 === 0 ? ARMOR_OBSIDIAN : ARMOR_SLATE),
      1.0, 1.0, 0.75,
    );

    drawCapsule(
      v, s,
      cx - outerDir * 0.3, 18.0, 3.5,
      cx - outerDir * 0.3, 6.5, 8.2,
      0.95, 0.9,
      (_x, _y, _z, t) => (t > 0.25 && t < 0.78 ? CHROME_PISTON : BRONZE_GEAR),
    );

    buildMechanicalPaw(v, s, cx, 10.5, outerDir);

    return { size: s, voxels: v };
  };

  const legFLU = buildFrontUpper(true);
  const legFLL = buildFrontLower(true);
  const legFRU = buildFrontUpper(false);
  const legFRL = buildFrontLower(false);
  const legBLU = buildRearUpper(true);
  const legBLL = buildRearLower(true);
  const legBRU = buildRearUpper(false);
  const legBRL = buildRearLower(false);

  // =========================================================================
  // 11. RIG HIERARCHY BASE POSITIONS (Exact Y = 0.0 Claw Grounding)
  //     Front paw world Y = 56 + (-2) + (-23) - 31 = 0.0
  //     Rear  paw world Y = 56 + ( 0) + (-23) - 33 = 0.0
  // =========================================================================
  const P_BODY: [number, number, number] = [0, 56, 0];
  const P_NECK: [number, number, number] = [0, 7, 31];
  const P_HEAD: [number, number, number] = [0, 12, 14];
  const P_EARL: [number, number, number] = [7, 9, 2];
  const P_EARR: [number, number, number] = [-7, 9, 2];
  const P_TAIL: [number, number, number] = [0, 6, -34];
  const P_FLU: [number, number, number] = [14, -2, 20];
  const P_FRU: [number, number, number] = [-14, -2, 20];
  const P_FL_LOW: [number, number, number] = [0, -23, -3];
  const P_BLU: [number, number, number] = [14, 0, -22];
  const P_BRU: [number, number, number] = [-14, 0, -22];
  const P_BL_LOW: [number, number, number] = [0, -23, 2];

  const kf = (
    time: number,
    position: [number, number, number],
    rotation: [number, number, number],
    easing?: KeyframeEasing,
  ): NodeKeyframe => ({
    time,
    position: [...position] as [number, number, number],
    rotation: [...rotation] as [number, number, number],
    ...(easing ? { easing } : {}),
  });

  // =========================================================================
  // 12. 6 GAME-READY QUADRUPED ANIMATION CLIPS
  // =========================================================================
  const idleClip: AnimationClip = {
    id: 'clip-animal-idle',
    name: 'Idle',
    duration: 2.0,
    tracks: {
      'animal-body': [
        kf(0.0, P_BODY, [0, 0, 0], 'easeInOut'),
        kf(1.0, [0, 55.2, 0], [1.5, 0, 0], 'easeInOut'),
        kf(2.0, P_BODY, [0, 0, 0], 'easeInOut'),
      ],
      'animal-neck': [
        kf(0.0, P_NECK, [0, 0, 0], 'easeInOut'),
        kf(1.0, P_NECK, [3, 0, 0], 'easeInOut'),
        kf(2.0, P_NECK, [0, 0, 0], 'easeInOut'),
      ],
      'animal-head': [
        kf(0.0, P_HEAD, [0, 0, 0], 'easeInOut'),
        kf(0.65, P_HEAD, [-3, 9, 0], 'easeInOut'),
        kf(1.35, P_HEAD, [1, -7, 0], 'easeInOut'),
        kf(2.0, P_HEAD, [0, 0, 0], 'easeInOut'),
      ],
      'animal-ear-l': [
        kf(0.0, P_EARL, [0, 0, 0], 'easeInOut'),
        kf(0.6, P_EARL, [6, 0, -5], 'easeInOut'),
        kf(1.2, P_EARL, [-4, 0, 3], 'easeInOut'),
        kf(2.0, P_EARL, [0, 0, 0], 'easeInOut'),
      ],
      'animal-ear-r': [
        kf(0.0, P_EARR, [0, 0, 0], 'easeInOut'),
        kf(0.7, P_EARR, [-4, 0, -3], 'easeInOut'),
        kf(1.4, P_EARR, [6, 0, 5], 'easeInOut'),
        kf(2.0, P_EARR, [0, 0, 0], 'easeInOut'),
      ],
      'animal-tail': [
        kf(0.0, P_TAIL, [0, 0, 0], 'easeInOut'),
        kf(0.5, P_TAIL, [3, 14, 0], 'easeInOut'),
        kf(1.0, P_TAIL, [0, 0, 0], 'easeInOut'),
        kf(1.5, P_TAIL, [3, -14, 0], 'easeInOut'),
        kf(2.0, P_TAIL, [0, 0, 0], 'easeInOut'),
      ],
    },
  };

  const walkClip: AnimationClip = {
    id: 'clip-animal-walk',
    name: 'Walk',
    duration: 1.0,
    tracks: {
      'animal-body': [
        kf(0.0, [0, 56, 0], [0, 0, 1.5]),
        kf(0.25, [0, 57.2, 0], [2, 0, 0]),
        kf(0.5, [0, 56, 0], [0, 0, -1.5]),
        kf(0.75, [0, 57.2, 0], [-2, 0, 0]),
        kf(1.0, [0, 56, 0], [0, 0, 1.5]),
      ],
      'animal-neck': [
        kf(0.0, P_NECK, [4, 0, 0]),
        kf(0.5, P_NECK, [-4, 0, 0]),
        kf(1.0, P_NECK, [4, 0, 0]),
      ],
      'animal-head': [
        kf(0.0, P_HEAD, [-3, 0, 0]),
        kf(0.5, P_HEAD, [4, 0, 0]),
        kf(1.0, P_HEAD, [-3, 0, 0]),
      ],
      'animal-tail': [
        kf(0.0, P_TAIL, [4, 12, 0]),
        kf(0.5, P_TAIL, [4, -12, 0]),
        kf(1.0, P_TAIL, [4, 12, 0]),
      ],
      'animal-fl-upper': [
        kf(0.0, P_FLU, [-26, 0, 0]),
        kf(0.25, P_FLU, [0, 0, 0]),
        kf(0.5, P_FLU, [26, 0, 0]),
        kf(0.75, P_FLU, [0, 0, 0]),
        kf(1.0, P_FLU, [-26, 0, 0]),
      ],
      'animal-fl-lower': [
        kf(0.0, P_FL_LOW, [8, 0, 0]),
        kf(0.25, P_FL_LOW, [34, 0, 0]),
        kf(0.5, P_FL_LOW, [12, 0, 0]),
        kf(0.75, P_FL_LOW, [4, 0, 0]),
        kf(1.0, P_FL_LOW, [8, 0, 0]),
      ],
      'animal-fr-upper': [
        kf(0.0, P_FRU, [26, 0, 0]),
        kf(0.25, P_FRU, [0, 0, 0]),
        kf(0.5, P_FRU, [-26, 0, 0]),
        kf(0.75, P_FRU, [0, 0, 0]),
        kf(1.0, P_FRU, [26, 0, 0]),
      ],
      'animal-fr-lower': [
        kf(0.0, P_FL_LOW, [12, 0, 0]),
        kf(0.25, P_FL_LOW, [4, 0, 0]),
        kf(0.5, P_FL_LOW, [8, 0, 0]),
        kf(0.75, P_FL_LOW, [34, 0, 0]),
        kf(1.0, P_FL_LOW, [12, 0, 0]),
      ],
      'animal-bl-upper': [
        kf(0.0, P_BLU, [24, 0, 0]),
        kf(0.25, P_BLU, [0, 0, 0]),
        kf(0.5, P_BLU, [-24, 0, 0]),
        kf(0.75, P_BLU, [0, 0, 0]),
        kf(1.0, P_BLU, [24, 0, 0]),
      ],
      'animal-bl-lower': [
        kf(0.0, P_BL_LOW, [-12, 0, 0]),
        kf(0.25, P_BL_LOW, [-4, 0, 0]),
        kf(0.5, P_BL_LOW, [-26, 0, 0]),
        kf(0.75, P_BL_LOW, [8, 0, 0]),
        kf(1.0, P_BL_LOW, [-12, 0, 0]),
      ],
      'animal-br-upper': [
        kf(0.0, P_BRU, [-24, 0, 0]),
        kf(0.25, P_BRU, [0, 0, 0]),
        kf(0.5, P_BRU, [24, 0, 0]),
        kf(0.75, P_BRU, [0, 0, 0]),
        kf(1.0, P_BRU, [-24, 0, 0]),
      ],
      'animal-br-lower': [
        kf(0.0, P_BL_LOW, [-26, 0, 0]),
        kf(0.25, P_BL_LOW, [8, 0, 0]),
        kf(0.5, P_BL_LOW, [-12, 0, 0]),
        kf(0.75, P_BL_LOW, [-4, 0, 0]),
        kf(1.0, P_BL_LOW, [-26, 0, 0]),
      ],
    },
  };

  // Predatory cyber-hound bounding gallop matching the reference stride pose
  const runClip: AnimationClip = {
    id: 'clip-animal-run',
    name: 'Run',
    duration: 0.56,
    tracks: {
      'animal-body': [
        kf(0.0, [0, 58, 0], [-10, 0, 0]),
        kf(0.28, [0, 52.5, 0], [12, 0, 0]),
        kf(0.56, [0, 58, 0], [-10, 0, 0]),
      ],
      'animal-neck': [
        kf(0.0, P_NECK, [14, 0, 0]),
        kf(0.28, P_NECK, [-8, 0, 0]),
        kf(0.56, P_NECK, [14, 0, 0]),
      ],
      'animal-head': [
        kf(0.0, P_HEAD, [-6, 0, 0]),
        kf(0.28, P_HEAD, [4, 0, 0]),
        kf(0.56, P_HEAD, [-6, 0, 0]),
      ],
      'animal-tail': [
        kf(0.0, P_TAIL, [-14, 0, 0]),
        kf(0.28, P_TAIL, [12, 0, 0]),
        kf(0.56, P_TAIL, [-14, 0, 0]),
      ],
      'animal-fl-upper': [
        kf(0.0, P_FLU, [-44, 0, 0]),
        kf(0.28, P_FLU, [40, 0, 0]),
        kf(0.56, P_FLU, [-44, 0, 0]),
      ],
      'animal-fl-lower': [
        kf(0.0, P_FL_LOW, [18, 0, 0]),
        kf(0.28, P_FL_LOW, [52, 0, 0]),
        kf(0.56, P_FL_LOW, [18, 0, 0]),
      ],
      'animal-fr-upper': [
        kf(0.0, P_FRU, [-24, 0, 0]),
        kf(0.28, P_FRU, [46, 0, 0]),
        kf(0.56, P_FRU, [-24, 0, 0]),
      ],
      'animal-fr-lower': [
        kf(0.0, P_FL_LOW, [44, 0, 0]),
        kf(0.28, P_FL_LOW, [34, 0, 0]),
        kf(0.56, P_FL_LOW, [44, 0, 0]),
      ],
      'animal-bl-upper': [
        kf(0.0, P_BLU, [44, 0, 0]),
        kf(0.28, P_BLU, [-42, 0, 0]),
        kf(0.56, P_BLU, [44, 0, 0]),
      ],
      'animal-bl-lower': [
        kf(0.0, P_BL_LOW, [-30, 0, 0]),
        kf(0.28, P_BL_LOW, [24, 0, 0]),
        kf(0.56, P_BL_LOW, [-30, 0, 0]),
      ],
      'animal-br-upper': [
        kf(0.0, P_BRU, [34, 0, 0]),
        kf(0.28, P_BRU, [-34, 0, 0]),
        kf(0.56, P_BRU, [34, 0, 0]),
      ],
      'animal-br-lower': [
        kf(0.0, P_BL_LOW, [-18, 0, 0]),
        kf(0.28, P_BL_LOW, [16, 0, 0]),
        kf(0.56, P_BL_LOW, [-18, 0, 0]),
      ],
    },
  };

  const attackClip: AnimationClip = {
    id: 'clip-animal-attack',
    name: 'Attack',
    duration: 0.72,
    tracks: {
      'animal-body': [
        kf(0.0, P_BODY, [0, 0, 0]),
        kf(0.22, [0, 50, -6], [10, 0, 0]),
        kf(0.42, [0, 59, 12], [-14, 0, 0]),
        kf(0.72, P_BODY, [0, 0, 0]),
      ],
      'animal-neck': [
        kf(0.0, P_NECK, [0, 0, 0]),
        kf(0.22, P_NECK, [14, 0, 0]),
        kf(0.42, P_NECK, [-22, 0, 0]),
        kf(0.72, P_NECK, [0, 0, 0]),
      ],
      'animal-head': [
        kf(0.0, P_HEAD, [0, 0, 0]),
        kf(0.22, P_HEAD, [-12, 0, 0]),
        kf(0.42, P_HEAD, [26, 0, 0]),
        kf(0.72, P_HEAD, [0, 0, 0]),
      ],
      'animal-ear-l': [
        kf(0.0, P_EARL, [0, 0, 0]),
        kf(0.22, P_EARL, [-24, 0, -14]),
        kf(0.42, P_EARL, [-32, 0, -18]),
        kf(0.72, P_EARL, [0, 0, 0]),
      ],
      'animal-ear-r': [
        kf(0.0, P_EARR, [0, 0, 0]),
        kf(0.22, P_EARR, [-24, 0, 14]),
        kf(0.42, P_EARR, [-32, 0, 18]),
        kf(0.72, P_EARR, [0, 0, 0]),
      ],
      'animal-tail': [
        kf(0.0, P_TAIL, [0, 0, 0]),
        kf(0.22, P_TAIL, [-16, 0, 0]),
        kf(0.42, P_TAIL, [18, 0, 0]),
        kf(0.72, P_TAIL, [0, 0, 0]),
      ],
      'animal-fl-upper': [
        kf(0.0, P_FLU, [0, 0, 0]),
        kf(0.22, P_FLU, [-18, 0, 0]),
        kf(0.42, P_FLU, [-48, 0, 0]),
        kf(0.72, P_FLU, [0, 0, 0]),
      ],
      'animal-fl-lower': [
        kf(0.0, P_FL_LOW, [0, 0, 0]),
        kf(0.22, P_FL_LOW, [36, 0, 0]),
        kf(0.42, P_FL_LOW, [14, 0, 0]),
        kf(0.72, P_FL_LOW, [0, 0, 0]),
      ],
      'animal-fr-upper': [
        kf(0.0, P_FRU, [0, 0, 0]),
        kf(0.22, P_FRU, [-18, 0, 0]),
        kf(0.42, P_FRU, [-42, 0, 0]),
        kf(0.72, P_FRU, [0, 0, 0]),
      ],
      'animal-fr-lower': [
        kf(0.0, P_FL_LOW, [0, 0, 0]),
        kf(0.22, P_FL_LOW, [36, 0, 0]),
        kf(0.42, P_FL_LOW, [14, 0, 0]),
        kf(0.72, P_FL_LOW, [0, 0, 0]),
      ],
      'animal-bl-upper': [
        kf(0.0, P_BLU, [0, 0, 0]),
        kf(0.22, P_BLU, [-26, 0, 0]),
        kf(0.42, P_BLU, [44, 0, 0]),
        kf(0.72, P_BLU, [0, 0, 0]),
      ],
      'animal-br-upper': [
        kf(0.0, P_BRU, [0, 0, 0]),
        kf(0.22, P_BRU, [-26, 0, 0]),
        kf(0.42, P_BRU, [44, 0, 0]),
        kf(0.72, P_BRU, [0, 0, 0]),
      ],
    },
  };

  const hitClip: AnimationClip = {
    id: 'clip-animal-hit',
    name: 'Hit',
    duration: 0.48,
    tracks: {
      'animal-body': [
        kf(0.0, P_BODY, [0, 0, 0]),
        kf(0.14, [0, 53.5, -5], [-10, -8, -8]),
        kf(0.48, P_BODY, [0, 0, 0]),
      ],
      'animal-neck': [
        kf(0.0, P_NECK, [0, 0, 0]),
        kf(0.14, P_NECK, [-18, -12, 0]),
        kf(0.48, P_NECK, [0, 0, 0]),
      ],
      'animal-head': [
        kf(0.0, P_HEAD, [0, 0, 0]),
        kf(0.14, P_HEAD, [-22, -16, -8]),
        kf(0.48, P_HEAD, [0, 0, 0]),
      ],
      'animal-ear-l': [
        kf(0.0, P_EARL, [0, 0, 0]),
        kf(0.14, P_EARL, [-28, 0, -16]),
        kf(0.48, P_EARL, [0, 0, 0]),
      ],
      'animal-ear-r': [
        kf(0.0, P_EARR, [0, 0, 0]),
        kf(0.14, P_EARR, [-28, 0, 16]),
        kf(0.48, P_EARR, [0, 0, 0]),
      ],
      'animal-tail': [
        kf(0.0, P_TAIL, [0, 0, 0]),
        kf(0.14, P_TAIL, [-26, 0, 0]),
        kf(0.48, P_TAIL, [0, 0, 0]),
      ],
    },
  };

  const deathClip: AnimationClip = {
    id: 'clip-animal-death',
    name: 'Death',
    duration: 1.1,
    tracks: {
      'animal-body': [
        kf(0.0, P_BODY, [0, 0, 0]),
        kf(0.32, [0, 44, -4], [-8, 0, -24]),
        kf(0.75, [0, 22, -6], [4, 0, -86]),
        kf(1.1, [0, 18, -6], [2, 0, -90]),
      ],
      'animal-neck': [
        kf(0.0, P_NECK, [0, 0, 0]),
        kf(0.32, P_NECK, [-14, 0, 0]),
        kf(0.75, P_NECK, [16, 8, 12]),
        kf(1.1, P_NECK, [18, 10, 14]),
      ],
      'animal-head': [
        kf(0.0, P_HEAD, [0, 0, 0]),
        kf(0.32, P_HEAD, [-16, 0, 0]),
        kf(0.75, P_HEAD, [20, 10, 10]),
        kf(1.1, P_HEAD, [22, 12, 12]),
      ],
      'animal-tail': [
        kf(0.0, P_TAIL, [0, 0, 0]),
        kf(0.75, P_TAIL, [-20, 14, 0]),
        kf(1.1, P_TAIL, [-22, 16, 0]),
      ],
      'animal-fl-upper': [
        kf(0.0, P_FLU, [0, 0, 0]),
        kf(0.32, P_FLU, [-26, 0, 0]),
        kf(0.75, P_FLU, [-18, 0, 14]),
        kf(1.1, P_FLU, [-16, 0, 16]),
      ],
      'animal-fl-lower': [
        kf(0.0, P_FL_LOW, [0, 0, 0]),
        kf(0.32, P_FL_LOW, [44, 0, 0]),
        kf(0.75, P_FL_LOW, [24, 0, 0]),
        kf(1.1, P_FL_LOW, [20, 0, 0]),
      ],
      'animal-fr-upper': [
        kf(0.0, P_FRU, [0, 0, 0]),
        kf(0.32, P_FRU, [-14, 0, 0]),
        kf(0.75, P_FRU, [16, 0, -8]),
        kf(1.1, P_FRU, [18, 0, -10]),
      ],
      'animal-fr-lower': [
        kf(0.0, P_FL_LOW, [0, 0, 0]),
        kf(0.32, P_FL_LOW, [38, 0, 0]),
        kf(0.75, P_FL_LOW, [20, 0, 0]),
        kf(1.1, P_FL_LOW, [16, 0, 0]),
      ],
      'animal-bl-upper': [
        kf(0.0, P_BLU, [0, 0, 0]),
        kf(0.32, P_BLU, [-22, 0, 0]),
        kf(0.75, P_BLU, [22, 0, 10]),
        kf(1.1, P_BLU, [24, 0, 12]),
      ],
      'animal-bl-lower': [
        kf(0.0, P_BL_LOW, [0, 0, 0]),
        kf(0.32, P_BL_LOW, [34, 0, 0]),
        kf(0.75, P_BL_LOW, [20, 0, 0]),
        kf(1.1, P_BL_LOW, [16, 0, 0]),
      ],
      'animal-br-upper': [
        kf(0.0, P_BRU, [0, 0, 0]),
        kf(0.32, P_BRU, [-12, 0, 0]),
        kf(0.75, P_BRU, [-10, 0, -8]),
        kf(1.1, P_BRU, [-8, 0, -10]),
      ],
      'animal-br-lower': [
        kf(0.0, P_BL_LOW, [0, 0, 0]),
        kf(0.32, P_BL_LOW, [28, 0, 0]),
        kf(0.75, P_BL_LOW, [16, 0, 0]),
        kf(1.1, P_BL_LOW, [12, 0, 0]),
      ],
    },
  };

  const nodes: SceneNode[] = [
    {
      id: 'animal-ctrl',
      name: 'Cyber-Hound Rig (Controller)',
      parentId: null,
      children: ['animal-body'],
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
      id: 'animal-body',
      name: 'Armored Chassis & Reactors',
      parentId: 'animal-ctrl',
      children: [
        'animal-neck',
        'animal-tail',
        'animal-fl-upper',
        'animal-fr-upper',
        'animal-bl-upper',
        'animal-br-upper',
      ],
      size: bodySize,
      voxels: bodyVoxels,
      position: [...P_BODY],
      rotation: [0, 0, 0],
      pivot: [16, 16, 37],
      visible: true,
      locked: false,
      keyframes: idleClip.tracks['animal-body'] || [],
    },
    {
      id: 'animal-neck',
      name: 'Hydraulic Neck',
      parentId: 'animal-body',
      children: ['animal-head'],
      size: neckSize,
      voxels: neckVoxels,
      position: [...P_NECK],
      rotation: [0, 0, 0],
      pivot: [10, 8, 6],
      visible: true,
      locked: false,
      keyframes: idleClip.tracks['animal-neck'] || [],
    },
    {
      id: 'animal-head',
      name: 'Head & Amber Visor',
      parentId: 'animal-neck',
      children: ['animal-ear-l', 'animal-ear-r'],
      size: headSize,
      voxels: headVoxels,
      position: [...P_HEAD],
      rotation: [0, 0, 0],
      pivot: [11, 10, 6],
      visible: true,
      locked: false,
      keyframes: idleClip.tracks['animal-head'] || [],
    },
    {
      id: 'animal-ear-l',
      name: 'Left Sensor Ear',
      parentId: 'animal-head',
      children: [],
      size: earL.size,
      voxels: earL.voxels,
      position: [...P_EARL],
      rotation: [0, 0, 0],
      pivot: [4, 2, 12],
      visible: true,
      locked: false,
      keyframes: idleClip.tracks['animal-ear-l'] || [],
    },
    {
      id: 'animal-ear-r',
      name: 'Right Sensor Ear',
      parentId: 'animal-head',
      children: [],
      size: earR.size,
      voxels: earR.voxels,
      position: [...P_EARR],
      rotation: [0, 0, 0],
      pivot: [4, 2, 12],
      visible: true,
      locked: false,
      keyframes: idleClip.tracks['animal-ear-r'] || [],
    },
    {
      id: 'animal-tail',
      name: 'Segmented Cyber-Tail',
      parentId: 'animal-body',
      children: [],
      size: tailSize,
      voxels: tailVoxels,
      position: [...P_TAIL],
      rotation: [0, 0, 0],
      pivot: [4, 7, 33],
      visible: true,
      locked: false,
      keyframes: idleClip.tracks['animal-tail'] || [],
    },
    {
      id: 'animal-fl-upper',
      name: 'Front-Left Shoulder & Humerus',
      parentId: 'animal-body',
      children: ['animal-fl-lower'],
      size: legFLU.size,
      voxels: legFLU.voxels,
      position: [...P_FLU],
      rotation: [0, 0, 0],
      pivot: [7, 27, 11],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'animal-fl-lower',
      name: 'Front-Left Forearm & Claws',
      parentId: 'animal-fl-upper',
      children: [],
      size: legFLL.size,
      voxels: legFLL.voxels,
      position: [...P_FL_LOW],
      rotation: [0, 0, 0],
      pivot: [6, 31, 8],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'animal-fr-upper',
      name: 'Front-Right Shoulder & Humerus',
      parentId: 'animal-body',
      children: ['animal-fr-lower'],
      size: legFRU.size,
      voxels: legFRU.voxels,
      position: [...P_FRU],
      rotation: [0, 0, 0],
      pivot: [7, 27, 11],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'animal-fr-lower',
      name: 'Front-Right Forearm & Claws',
      parentId: 'animal-fr-upper',
      children: [],
      size: legFRL.size,
      voxels: legFRL.voxels,
      position: [...P_FL_LOW],
      rotation: [0, 0, 0],
      pivot: [6, 31, 8],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'animal-bl-upper',
      name: 'Back-Left Hip & Thigh',
      parentId: 'animal-body',
      children: ['animal-bl-lower'],
      size: legBLU.size,
      voxels: legBLU.voxels,
      position: [...P_BLU],
      rotation: [0, 0, 0],
      pivot: [7, 27, 13],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'animal-bl-lower',
      name: 'Back-Left Hock & Claws',
      parentId: 'animal-bl-upper',
      children: [],
      size: legBLL.size,
      voxels: legBLL.voxels,
      position: [...P_BL_LOW],
      rotation: [0, 0, 0],
      pivot: [6, 33, 15],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'animal-br-upper',
      name: 'Back-Right Hip & Thigh',
      parentId: 'animal-body',
      children: ['animal-br-lower'],
      size: legBRU.size,
      voxels: legBRU.voxels,
      position: [...P_BRU],
      rotation: [0, 0, 0],
      pivot: [7, 27, 13],
      visible: true,
      locked: false,
      keyframes: [],
    },
    {
      id: 'animal-br-lower',
      name: 'Back-Right Hock & Claws',
      parentId: 'animal-br-upper',
      children: [],
      size: legBRL.size,
      voxels: legBRL.voxels,
      position: [...P_BL_LOW],
      rotation: [0, 0, 0],
      pivot: [6, 33, 15],
      visible: true,
      locked: false,
      keyframes: [],
    },
  ];

  return {
    nodes,
    palette,
    clips: [idleClip, walkClip, runClip, attackClip, hitClip, deathClip],
  };
}
