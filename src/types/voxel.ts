/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type WorkspacePersona = 'edit' | 'paint' | 'builder' | 'animate' | 'render';

export type EditTool = 'brush' | 'box' | 'line' | 'extrude' | 'eraser';
export type PaintTool = 'paint' | 'bucket' | 'eyedropper';

export interface VoxelCoord {
  x: number;
  y: number;
  z: number;
}

export interface NodeKeyframe {
  frame: number;
  position: [number, number, number];
  rotation: [number, number, number]; // Euler angles in degrees or radians
  scale?: [number, number, number];
}

export interface SceneNode {
  id: string;
  name: string;
  parentId: string | null;
  children: string[];
  size: [number, number, number]; // [width, height, depth]
  voxels: Uint8Array; // Flat array: x + y * size[0] + z * size[0] * size[1]
  position: [number, number, number]; // relative to parent or world
  rotation: [number, number, number]; // Euler in degrees
  pivot: [number, number, number]; // Pivot offset inside the voxel grid
  visible: boolean;
  locked: boolean;
  keyframes: NodeKeyframe[];
  isController?: boolean; // VoxEdit Master / Controller container node
}

export interface ColorMaterial {
  roughness: number;
  metalness: number;
  emissive: number;
}

export interface PaletteColor {
  r: number;
  g: number;
  b: number;
  a: number;
  hex: string;
  roughness: number;
  metalness: number;
  emissive: number;
}

export interface RenderSettings {
  ambientIntensity: number;
  keyLightIntensity: number;
  keyLightColor: string;
  fillLightIntensity: number;
  rimLightIntensity: number;
  groundShadow: boolean;
  groundGrid: boolean;
  backdropColor: string; // '#070b12', '#000000', '#1e293b', etc.
  bloomGlow: boolean;
  bloomIntensity: number;
  fov: number;
  voxelGrid: boolean;
  edgeDarkness: number;
  bevelEffect?: number;
  studs: boolean;
  meshingMode?: 'cubes' | 'greedy';
}

export interface HotbarSlot {
  colorIndex: number;
  label?: string;
}

export interface HistoryState {
  nodes: {
    id: string;
    voxels: Uint8Array;
    size?: [number, number, number];
    pivot?: [number, number, number];
  }[];
  description: string;
}
