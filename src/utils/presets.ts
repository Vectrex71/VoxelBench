/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AnimationClip, PaletteColor, SceneNode } from '../types/voxel';
import { generateDefaultPalette } from './palette';
import { createArmoredScoutPreset } from './heroPresets';
import { createCyberHoundPreset } from './cyberHoundPreset';
export {
  createArmoredScoutPreset,
  createLighthouseHarborPreset,
  createMechHangarPreset,
  createModularHovercraftPreset,
} from './heroPresets';

/**
 * Helper to create a clean default animation clip from optional existing node keyframes
 */
export function createDefaultClip(
  nodes: SceneNode[] = [],
  name: string = 'Animation 1',
  duration: number = 2
): AnimationClip {
  const tracks: AnimationClip['tracks'] = {};
  nodes.forEach(n => {
    if (n.keyframes && n.keyframes.length > 0) {
      tracks[n.id] = n.keyframes.map(k => ({
        time: k.time,
        position: [...k.position] as [number, number, number],
        rotation: [...k.rotation] as [number, number, number],
        ...(k.scale ? { scale: [...k.scale] as [number, number, number] } : {}),
      }));
    }
  });
  return {
    id: `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    duration,
    tracks,
  };
}

/**
 * Creates an empty scene with a single 32x32x32 node
 */
export function createEmptyModel(size: [number, number, number] = [32, 32, 32]): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
} {
  const palette = generateDefaultPalette();
  const voxels = new Uint8Array(size[0] * size[1] * size[2]);

  // Place a small 5x5 matte starter platform in the center to orient the user
  const cx = Math.floor(size[0] / 2);
  const cz = Math.floor(size[2] / 2);
  for (let x = cx - 2; x <= cx + 2; x++) {
    for (let z = cz - 2; z <= cz + 2; z++) {
      voxels[x + 0 * size[0] + z * size[0] * size[1]] = 10; // Neutral matte slate
    }
  }

  const rootNode: SceneNode = {
    id: 'node-root',
    name: 'Main Object',
    parentId: null,
    children: [],
    size,
    voxels,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [Math.floor(size[0] / 2), 0, Math.floor(size[2] / 2)],
    visible: true,
    locked: false,
    keyframes: [],
  };

  return {
    nodes: [rootNode],
    palette,
    clips: [
      {
        id: 'clip-default',
        name: 'Animation 1',
        duration: 2,
        tracks: {},
      },
    ],
  };
}

/**
 * Preset 1: Fully Rigged Animated Cyber Mech / Robot
 * Complete with Torso, Head, Left Arm, Right Arm, Left Leg, Right Leg,
 * custom pivot joints, and editable Walk, Idle & Wave animation clips!
 */
export function createRiggedRobotPreset(): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
} {
  const palette = generateDefaultPalette();

  // Color indices from our palette:
  // 17 = Cyan glow (#38bdf8)
  // 1 = White/Light Grey
  // 10 = Dark Slate
  // 14 = Jet Black
  // 82 = Amber Gold
  // 114 = Red Accent

  const fillBox = (
    voxels: Uint8Array,
    size: [number, number, number],
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    color: number
  ) => {
    const [W, H] = [size[0], size[1]];
    const WH = W * H;
    for (let z = z0; z <= z1; z++) {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (x >= 0 && x < size[0] && y >= 0 && y < size[1] && z >= 0 && z < size[2]) {
            voxels[x + y * W + z * WH] = color;
          }
        }
      }
    }
  };

  // 1. Torso (Articulated Voxel Core)
  const torsoSize: [number, number, number] = [16, 16, 16];
  const torsoVoxels = new Uint8Array(16 * 16 * 16);
  // Main body frame
  fillBox(torsoVoxels, torsoSize, 4, 3, 4, 11, 13, 11, 10); // Dark Slate main armor
  // Chest armor plate with cyan edges
  fillBox(torsoVoxels, torsoSize, 5, 5, 11, 10, 12, 11, 11);
  fillBox(torsoVoxels, torsoSize, 6, 6, 12, 9, 11, 12, 17); // Cyan chest plate
  // Reactor Core
  torsoVoxels[7 + 8 * 16 + 12 * 256] = 18; // Glowing cyan core
  torsoVoxels[8 + 8 * 16 + 12 * 256] = 18;
  torsoVoxels[7 + 9 * 16 + 12 * 256] = 18;
  torsoVoxels[8 + 9 * 16 + 12 * 256] = 18;
  // Mechanical abdominal vents (alternating lines of dark & gold voxels)
  for (let vx = 5; vx <= 10; vx++) {
    torsoVoxels[vx + 3 * 16 + 11 * 256] = (vx % 2 === 0) ? 82 : 14; // Gold & Jet Black belt
    torsoVoxels[vx + 4 * 16 + 11 * 256] = 14; // Jet Black lower rib
  }
  // Back thruster pack with vents
  fillBox(torsoVoxels, torsoSize, 5, 4, 3, 10, 11, 4, 9);
  fillBox(torsoVoxels, torsoSize, 6, 5, 2, 9, 8, 3, 17); // Glowing thruster exhausts

  // 2. Head (Voxel Helmet with Visor & Antennae)
  const headSize: [number, number, number] = [16, 16, 16];
  const headVoxels = new Uint8Array(16 * 16 * 16);
  fillBox(headVoxels, headSize, 4, 1, 4, 11, 10, 11, 10); // Helmet base
  // Brow ridge
  fillBox(headVoxels, headSize, 4, 7, 11, 11, 8, 12, 12);
  // Visor (Glowing Cyan 3D Pixels)
  fillBox(headVoxels, headSize, 5, 4, 11, 10, 6, 12, 17);
  headVoxels[6 + 5 * 16 + 12 * 256] = 18; // Eye glint Left
  headVoxels[9 + 5 * 16 + 12 * 256] = 18; // Eye glint Right
  // Mouth speaker grill voxels
  for (let mx = 6; mx <= 9; mx++) {
    headVoxels[mx + 2 * 16 + 11 * 256] = (mx % 2 === 0) ? 14 : 9;
  }
  // Ear comm antennae
  fillBox(headVoxels, headSize, 3, 4, 7, 3, 8, 8, 82);
  fillBox(headVoxels, headSize, 12, 4, 7, 12, 8, 8, 82);
  // Top crest fin
  fillBox(headVoxels, headSize, 7, 10, 5, 8, 13, 10, 17);

  // 3. Left Arm (Shoulder Pauldron, Joint, Forearm & Fist)
  const armLSize: [number, number, number] = [12, 16, 12];
  const armLVoxels = new Uint8Array(12 * 16 * 12);
  fillBox(armLVoxels, armLSize, 3, 10, 3, 8, 14, 8, 11); // Shoulder armor
  fillBox(armLVoxels, armLSize, 4, 11, 3, 7, 13, 3, 17); // Cyan stripe
  fillBox(armLVoxels, armLSize, 4, 4, 4, 7, 9, 7, 10);   // Forearm
  armLVoxels[4 + 7 * 12 + 8 * 144] = 82; // Gold elbow rivet
  fillBox(armLVoxels, armLSize, 4, 0, 4, 7, 3, 7, 14);   // Fist

  // 4. Right Arm (With Forearm Blaster Voxel Cannon)
  const armRSize: [number, number, number] = [12, 16, 12];
  const armRVoxels = new Uint8Array(12 * 16 * 12);
  fillBox(armRVoxels, armRSize, 3, 10, 3, 8, 14, 8, 11); // Shoulder armor
  fillBox(armRVoxels, armRSize, 4, 11, 8, 7, 13, 8, 17); // Cyan stripe
  fillBox(armRVoxels, armRSize, 4, 4, 4, 7, 9, 7, 10);   // Forearm
  armRVoxels[7 + 7 * 12 + 8 * 144] = 82; // Gold elbow rivet
  fillBox(armRVoxels, armRSize, 4, 0, 4, 7, 3, 7, 14);   // Fist
  // Laser cannon nozzle
  fillBox(armRVoxels, armRSize, 4, 0, 8, 7, 2, 11, 114); // Crimson blaster barrel
  armRVoxels[5 + 1 * 12 + 11 * 144] = 17; // Cyan laser focus
  armRVoxels[6 + 1 * 12 + 11 * 144] = 17;

  // 5. Left Leg (Thigh, Knee Guard, Shin & Boot)
  const legLSize: [number, number, number] = [12, 16, 12];
  const legLVoxels = new Uint8Array(12 * 16 * 12);
  fillBox(legLVoxels, legLSize, 3, 7, 3, 8, 14, 8, 10); // Thigh
  fillBox(legLVoxels, legLSize, 4, 5, 8, 7, 7, 8, 17);  // Cyan knee guard
  fillBox(legLVoxels, legLSize, 3, 2, 3, 8, 6, 8, 11);  // Shin
  fillBox(legLVoxels, legLSize, 3, 0, 3, 8, 2, 10, 14); // Reinforced boot base
  legLVoxels[4 + 0 * 12 + 10 * 144] = 82; // Gold toe bolt
  legLVoxels[7 + 0 * 12 + 10 * 144] = 82;

  // 6. Right Leg (Thigh, Knee Guard, Shin & Boot)
  const legRSize: [number, number, number] = [12, 16, 12];
  const legRVoxels = new Uint8Array(12 * 16 * 12);
  fillBox(legRVoxels, legRSize, 3, 7, 3, 8, 14, 8, 10); // Thigh
  fillBox(legRVoxels, legRSize, 4, 5, 8, 7, 7, 8, 17);  // Cyan knee guard
  fillBox(legRVoxels, legRSize, 3, 2, 3, 8, 6, 8, 11);  // Shin
  fillBox(legRVoxels, legRSize, 3, 0, 3, 8, 2, 10, 14); // Reinforced boot base
  legRVoxels[4 + 0 * 12 + 10 * 144] = 82; // Gold toe bolt
  legRVoxels[7 + 0 * 12 + 10 * 144] = 82;

  // 7. Base Pedestal / Showcase Platform (Standing floor at Y = 0)
  const platSize: [number, number, number] = [32, 32, 32];
  const platVoxels = new Uint8Array(32 * 32 * 32);
  const setPlatVoxel = (x: number, y: number, z: number, col: number) => {
    platVoxels[x + y * 32 + z * 1024] = col;
  };
  // Dark Slate foundation
  fillBox(platVoxels, platSize, 4, 0, 4, 27, 0, 27, 10);
  // Elevated steel deck with cyan neon border
  fillBox(platVoxels, platSize, 6, 1, 6, 25, 1, 25, 11);
  for (let px = 6; px <= 25; px++) {
    setPlatVoxel(px, 1, 6, 17); // Cyan glow
    setPlatVoxel(px, 1, 25, 17);
  }
  for (let pz = 6; pz <= 25; pz++) {
    setPlatVoxel(6, 1, pz, 17);
    setPlatVoxel(25, 1, pz, 17);
  }
  // Corner markers
  setPlatVoxel(6, 1, 6, 18);
  setPlatVoxel(25, 1, 6, 18);
  setPlatVoxel(6, 1, 25, 18);
  setPlatVoxel(25, 1, 25, 18);

  const platNode: SceneNode = {
    id: 'node-pedestal',
    name: 'Tech Pedestal (Floor)',
    parentId: null,
    children: [],
    size: platSize,
    voxels: platVoxels,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [16, 0, 16],
    visible: true,
    locked: false,
    keyframes: [],
  };

  // 0. Master Rig Controller (VoxEdit Controller container)
  const robotControllerNode: SceneNode = {
    id: 'node-robot-controller',
    name: 'Cyber Mech (Controller)',
    parentId: null,
    children: ['node-torso', 'node-leg-l', 'node-leg-r'],
    size: [1, 1, 1],
    voxels: new Uint8Array(0),
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [0, 0, 0],
    visible: true,
    locked: false,
    keyframes: [],
    isController: true,
  };

  // Create Rigged Node Graph:
  const torsoNode: SceneNode = {
    id: 'node-torso',
    name: 'Torso (Core)',
    parentId: 'node-robot-controller',
    children: ['node-head', 'node-arm-l', 'node-arm-r'],
    size: torsoSize,
    voxels: torsoVoxels,
    position: [0, 16, 0],
    rotation: [0, 0, 0],
    pivot: [8, 8, 8],
    visible: true,
    locked: false,
    keyframes: [
      { time: 0, position: [0, 16, 0], rotation: [0, 0, 0] },
      { time: 0.5, position: [0, 16.5, 0], rotation: [1.5, 0, 0] },
      { time: 1.0, position: [0, 16, 0], rotation: [0, 0, 0] },
      { time: 1.5, position: [0, 16.5, 0], rotation: [1.5, 0, 0] },
      { time: 2.0, position: [0, 16, 0], rotation: [0, 0, 0] },
    ],
  };

  const headNode: SceneNode = {
    id: 'node-head',
    name: 'Head (Visor)',
    parentId: 'node-torso',
    children: [],
    size: headSize,
    voxels: headVoxels,
    position: [0, 8, 0],
    rotation: [0, 0, 0],
    pivot: [8, 1, 8], // Neck pivot
    visible: true,
    locked: false,
    keyframes: [
      { time: 0, position: [0, 8, 0], rotation: [0, 0, 0] },
      { time: 1.0, position: [0, 8, 0], rotation: [-3, 6, 0] },
      { time: 2.0, position: [0, 8, 0], rotation: [0, 0, 0] },
    ],
  };

  const armLNode: SceneNode = {
    id: 'node-arm-l',
    name: 'Left Arm',
    parentId: 'node-torso',
    children: [],
    size: armLSize,
    voxels: armLVoxels,
    position: [8, 6, 0],
    rotation: [0, 0, 0],
    pivot: [6, 13, 6], // Shoulder pivot
    visible: true,
    locked: false,
    keyframes: [
      { time: 0, position: [8, 6, 0], rotation: [-22, 0, 0] },
      { time: 1.0, position: [8, 6, 0], rotation: [22, 0, 0] },
      { time: 2.0, position: [8, 6, 0], rotation: [-22, 0, 0] },
    ],
  };

  const armRNode: SceneNode = {
    id: 'node-arm-r',
    name: 'Right Arm (Blaster)',
    parentId: 'node-torso',
    children: [],
    size: armRSize,
    voxels: armRVoxels,
    position: [-8, 6, 0],
    rotation: [0, 0, 0],
    pivot: [6, 13, 6], // Shoulder pivot
    visible: true,
    locked: false,
    keyframes: [
      { time: 0, position: [-8, 6, 0], rotation: [22, 0, 0] },
      { time: 1.0, position: [-8, 6, 0], rotation: [-22, 0, 0] },
      { time: 2.0, position: [-8, 6, 0], rotation: [22, 0, 0] },
    ],
  };

  const legLNode: SceneNode = {
    id: 'node-leg-l',
    name: 'Left Leg',
    parentId: 'node-robot-controller',
    children: [],
    size: legLSize,
    voxels: legLVoxels,
    position: [3.5, 14, 0],
    rotation: [0, 0, 0],
    pivot: [6, 13, 6], // Hip pivot
    visible: true,
    locked: false,
    keyframes: [
      { time: 0, position: [3.5, 14, 0], rotation: [20, 0, 0] },
      { time: 1.0, position: [3.5, 14, 0], rotation: [-20, 0, 0] },
      { time: 2.0, position: [3.5, 14, 0], rotation: [20, 0, 0] },
    ],
  };

  const legRNode: SceneNode = {
    id: 'node-leg-r',
    name: 'Right Leg',
    parentId: 'node-robot-controller',
    children: [],
    size: legRSize,
    voxels: legRVoxels,
    position: [-3.5, 14, 0],
    rotation: [0, 0, 0],
    pivot: [6, 13, 6], // Hip pivot
    visible: true,
    locked: false,
    keyframes: [
      { time: 0, position: [-3.5, 14, 0], rotation: [-20, 0, 0] },
      { time: 1.0, position: [-3.5, 14, 0], rotation: [20, 0, 0] },
      { time: 2.0, position: [-3.5, 14, 0], rotation: [-20, 0, 0] },
    ],
  };

  const walkClip: AnimationClip = {
    id: 'clip-walk',
    name: 'Walk',
    duration: 2,
    tracks: {
      'node-torso': torsoNode.keyframes,
      'node-head': headNode.keyframes,
      'node-arm-l': armLNode.keyframes,
      'node-arm-r': armRNode.keyframes,
      'node-leg-l': legLNode.keyframes,
      'node-leg-r': legRNode.keyframes,
    },
  };

  const idleClip: AnimationClip = {
    id: 'clip-idle',
    name: 'Idle',
    duration: 2,
    tracks: {
      'node-torso': [
        { time: 0, position: [0, 16, 0], rotation: [0, 0, 0] },
        { time: 1.0, position: [0, 16.6, 0], rotation: [-1, 0, 0] },
        { time: 2.0, position: [0, 16, 0], rotation: [0, 0, 0] },
      ],
      'node-head': [
        { time: 0, position: [0, 8, 0], rotation: [0, 0, 0] },
        { time: 0.65, position: [0, 8, 0], rotation: [-2, 8, 0] },
        { time: 1.5, position: [0, 8, 0], rotation: [1, -6, 0] },
        { time: 2.0, position: [0, 8, 0], rotation: [0, 0, 0] },
      ],
      'node-arm-l': [
        { time: 0, position: [8, 6, 0], rotation: [0, 0, 0] },
        { time: 1.0, position: [8, 6, 0], rotation: [4, 0, 3] },
        { time: 2.0, position: [8, 6, 0], rotation: [0, 0, 0] },
      ],
      'node-arm-r': [
        { time: 0, position: [-8, 6, 0], rotation: [0, 0, 0] },
        { time: 1.0, position: [-8, 6, 0], rotation: [4, 0, -3] },
        { time: 2.0, position: [-8, 6, 0], rotation: [0, 0, 0] },
      ],
    },
  };

  const waveClip: AnimationClip = {
    id: 'clip-wave',
    name: 'Wave',
    duration: 2,
    tracks: {
      'node-torso': [
        { time: 0, position: [0, 16, 0], rotation: [0, 0, 0] },
        { time: 1.0, position: [0, 16.3, 0], rotation: [0, -6, -3] },
        { time: 2.0, position: [0, 16, 0], rotation: [0, 0, 0] },
      ],
      'node-head': [
        { time: 0, position: [0, 8, 0], rotation: [0, 0, 0] },
        { time: 1.0, position: [0, 8, 0], rotation: [-4, 8, 6] },
        { time: 2.0, position: [0, 8, 0], rotation: [0, 0, 0] },
      ],
      'node-arm-r': [
        { time: 0, position: [-8, 6, 0], rotation: [0, 0, 0] },
        { time: 0.5, position: [-8, 6, 0], rotation: [-140, 0, -20] },
        { time: 1.0, position: [-8, 6, 0], rotation: [-140, 0, 20] },
        { time: 1.5, position: [-8, 6, 0], rotation: [-140, 0, -20] },
        { time: 2.0, position: [-8, 6, 0], rotation: [0, 0, 0] },
      ],
    },
  };

  return {
    nodes: [robotControllerNode, torsoNode, headNode, armLNode, armRNode, legLNode, legRNode, platNode],
    palette,
    clips: [walkClip, idleClip, waveClip],
  };
}

/**
 * Preset 2: Sky Island Diorama
 */
export function createSkyIslandPreset(): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
} {
  const palette = generateDefaultPalette();
  const size: [number, number, number] = [32, 32, 32];
  const voxels = new Uint8Array(32 * 32 * 32);
  const [W, H] = [size[0], size[1]];
  const WH = W * H;

  // Colors:
  // 52 = Grass Top Green
  // 68 = Dirt Brown
  // 9 = Stone Grey
  // 17 = Glowing Cyan Water / Lantern
  // 73 = Wood Trunk Brown
  // 50 = Leaves Green

  // Floating inverted cone island base with organic stepped voxel cliff layers
  for (let y = 3; y <= 15; y++) {
    const radius = 3 + (y - 3) * 0.95;
    for (let x = 0; x < 32; x++) {
      for (let z = 0; z < 32; z++) {
        const dx = x - 16;
        const dz = z - 16;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const noise = (Math.sin(x * 1.3) * Math.cos(z * 1.3) + Math.sin((x + z) * 0.8)) * 1.2;
        if (dist <= radius + noise) {
          // Authentic Minecraft / MagicaVoxel voxel strata:
          let color = 9; // Stone
          if (y === 15) {
            color = (x + z) % 5 === 0 ? 51 : 52; // Grass with highlight voxels
          } else if (y >= 12) {
            color = (x * 7 + z * 13) % 4 === 0 ? 67 : 68; // Dirt with gravel specks
          } else {
            color = (x * 3 + y * 7 + z * 11) % 3 === 0 ? 8 : 9; // Cobblestone variation
          }
          voxels[x + y * W + z * WH] = color;
        }
      }
    }
  }

  // Waterfall / mountain spring pool on island top (animated translucent Water voxels)
  for (let x = 11; x <= 14; x++) {
    for (let z = 13; z <= 17; z++) {
      voxels[x + 14 * W + z * WH] = 21; // Translucent physical water
      if (x === 11 && z === 17) {
        // Cascading waterfall edge voxels
        for (let wy = 7; wy <= 13; wy++) {
          voxels[11 + wy * W + 18 * WH] = 22;
        }
      }
    }
  }

  // Voxel Tree
  for (let y = 15; y <= 22; y++) {
    voxels[19 + y * W + 12 * WH] = 72; // Trunk
  }
  // Leaves canopy
  for (let ly = 21; ly <= 26; ly++) {
    const lRadius = ly === 26 ? 1.5 : (ly >= 24 ? 3.0 : 2.0);
    for (let lx = 16; lx <= 22; lx++) {
      for (let lz = 9; lz <= 15; lz++) {
        const d = Math.sqrt((lx - 19) ** 2 + (lz - 12) ** 2);
        if (d <= lRadius) {
          voxels[lx + ly * W + lz * WH] = (lx + ly + lz) % 3 === 0 ? 51 : 50;
        }
      }
    }
  }

  // Stone tower / shrine with refractive glass windows
  for (let ty = 15; ty <= 23; ty++) {
    for (let tx = 8; tx <= 11; tx++) {
      for (let tz = 8; tz <= 11; tz++) {
        const isWall = tx === 8 || tx === 11 || tz === 8 || tz === 11;
        if (isWall || ty === 15 || ty === 23) {
          // Glass window slit on front wall
          if (tz === 11 && (tx === 9 || tx === 10) && ty >= 18 && ty <= 20) {
            voxels[tx + ty * W + tz * WH] = 25; // Refractive Glass
          } else {
            voxels[tx + ty * W + tz * WH] = 7; // Polished stone
          }
        }
      }
    }
  }
  // Emissive glowing shrine lantern inside glass tower
  voxels[9 + 18 * W + 9 * WH] = 17;
  voxels[10 + 18 * W + 10 * WH] = 17;
  voxels[9 + 19 * W + 10 * WH] = 97; // Warm amber emissive crystal

  const islandNode: SceneNode = {
    id: 'node-sky-island',
    name: 'Sky Island Diorama',
    parentId: null,
    children: [],
    size,
    voxels,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [16, 0, 16],
    visible: true,
    locked: false,
    keyframes: [],
  };

  return {
    nodes: [islandNode],
    palette,
    clips: [
      {
        id: 'clip-default',
        name: 'Animation 1',
        duration: 2,
        tracks: {},
      },
    ],
  };
}

/**
 * Preset 3: Voxel Starfighter Craft
 */
export function createStarfighterPreset(): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
} {
  const palette = generateDefaultPalette();
  const size: [number, number, number] = [32, 16, 32];
  const voxels = new Uint8Array(32 * 16 * 32);
  const [W, H] = [size[0], size[1]];
  const WH = W * H;

  // Central fuselage
  for (let z = 6; z <= 26; z++) {
    const width = z < 10 ? 1 + (z - 6) : (z > 22 ? 3 - (z - 22) : 4);
    for (let x = 16 - width; x <= 16 + width; x++) {
      for (let y = 6; y <= 9; y++) {
        voxels[x + y * W + z * WH] = 10; // Dark Titanium
      }
    }
  }

  // Cockpit canopy (translucent tinted cyan glass with glowing pilot console inside)
  voxels[16 + 9 * W + 15 * WH] = 17; // Emissive pilot HUD inside glass
  for (let z = 12; z <= 18; z++) {
    for (let x = 15; x <= 17; x++) {
      voxels[x + 10 * W + z * WH] = 25; // Refractive tinted cyan glass canopy
    }
  }

  // Dual Delta Wings
  for (let z = 14; z <= 24; z++) {
    const span = Math.floor((z - 14) * 1.2);
    // Left wing
    for (let x = 16 - 4 - span; x <= 16 - 4; x++) {
      voxels[x + 7 * W + z * WH] = 12;
      if (x === 16 - 4 - span) {
        voxels[x + 8 * W + z * WH] = 114; // Red wingtip accent
      }
    }
    // Right wing
    for (let x = 16 + 4; x <= 16 + 4 + span; x++) {
      voxels[x + 7 * W + z * WH] = 12;
      if (x === 16 + 4 + span) {
        voxels[x + 8 * W + z * WH] = 114; // Red wingtip accent
      }
    }
  }

  // Dual Thruster engines with cyan exhaust glow
  for (let z = 24; z <= 27; z++) {
    // Left engine
    for (let x = 12; x <= 14; x++) {
      for (let y = 6; y <= 8; y++) {
        voxels[x + y * W + z * WH] = z === 27 ? 17 : 8;
      }
    }
    // Right engine
    for (let x = 18; x <= 20; x++) {
      for (let y = 6; y <= 8; y++) {
        voxels[x + y * W + z * WH] = z === 27 ? 17 : 8;
      }
    }
  }

  const shipNode: SceneNode = {
    id: 'node-starfighter',
    name: 'Voxel Starfighter',
    parentId: null,
    children: [],
    size,
    voxels,
    position: [0, 6, 0],
    rotation: [0, 0, 0],
    pivot: [16, 8, 16],
    visible: true,
    locked: false,
    keyframes: [
      { time: 0, position: [0, 6, 0], rotation: [0, 0, 0] },
      { time: 1.0, position: [0, 7.5, 0], rotation: [2, 0, -8] },
      { time: 2.0, position: [0, 6, 0], rotation: [0, 0, 0] },
    ],
  };

  return {
    nodes: [shipNode],
    palette,
    clips: [
      {
        id: 'clip-flight',
        name: 'Flight Bank',
        duration: 2,
        tracks: {
          'node-starfighter': shipNode.keyframes,
        },
      },
    ],
  };
}

function fillVoxelBox(
  voxels: Uint8Array,
  size: [number, number, number],
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  color: number
): void {
  const [W, H, D] = size;
  const WH = W * H;
  const minX = Math.max(0, x0);
  const maxX = Math.min(W - 1, x1);
  const minY = Math.max(0, y0);
  const maxY = Math.min(H - 1, y1);
  const minZ = Math.max(0, z0);
  const maxZ = Math.min(D - 1, z1);
  for (let z = minZ; z <= maxZ; z++) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        voxels[x + y * W + z * WH] = color;
      }
    }
  }
}

/**
 * Rig Template 1: Human Template (Articulated Armored Scout Base Rig)
 * Clean articulated humanoid rig without head side antenna, ready to customize & animate
 * with 6 game-ready clips: Idle, Walk, Run, Attack, Hit, Death.
 */
export function createHumanTemplatePreset(): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
} {
  return createArmoredScoutPreset('Human Template (Controller)');
}

/**
 * Rig Template 2: Armored Cyber-Hound / Mech-K9 Quadruped Rig
 * High-detail 15-part cybernetic canine quadruped rig with 6 game-ready clips:
 * Idle, Walk, Run, Attack, Hit, Death.
 */
export function createAnimalTemplatePreset(): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  clips: AnimationClip[];
} {
  return createCyberHoundPreset();
}
