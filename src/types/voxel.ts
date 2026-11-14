/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type WorkspacePersona = 'edit' | 'paint' | 'builder' | 'animate' | 'render';

export type EditTool = 'brush' | 'terrain' | 'box' | 'line' | 'extrude' | 'eraser';
export type PaintTool = 'paint' | 'bucket' | 'eyedropper';

export type TerrainMode = 'raise' | 'carve' | 'flatten';
export type TerrainFalloff = 'peak' | 'dome' | 'plateau';

export interface TerrainToolSettings {
  mode: TerrainMode;
  falloff: TerrainFalloff;
  radius: number;
  height: number;
  roughness: number; // 0..100
}

export type VoxelMaterialType = 'diffuse' | 'metal' | 'glass' | 'water' | 'emissive';

export interface VoxelCoord {
  x: number;
  y: number;
  z: number;
}

export interface NodeKeyframe {
  frame: number;
  position: [number, number, number];
  rotation: [number, number, number]; // Euler angles in degrees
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

export interface PaletteColor {
  r: number;
  g: number;
  b: number;
  a: number;
  hex: string;
  materialType?: VoxelMaterialType;
  roughness: number;
  metalness: number;
  emissive: number;
  opacity?: number; // 0..1 for glass & water
  ior?: number; // 1.0..2.4 (water ~1.33, glass ~1.52)
}

export type RenderBackdropMode = 'solid' | 'gradient' | 'image';
export type RenderStudioFloorMode = 'matte' | 'reflective' | 'shadow' | 'off';
export type RenderAspectRatio = 'free' | '16:9' | '9:16' | '1:1';
export type RenderResolutionPreset = '720p' | '1080p' | '1440p' | '4k';

export interface RenderSettings {
  ambientIntensity: number;
  keyLightIntensity: number;
  keyLightColor: string;
  fillLightIntensity: number;
  rimLightIntensity: number;
  envIntensity?: number;
  sunAzimuth?: number; // degrees 0..360
  sunElevation?: number; // degrees 10..85
  groundShadow: boolean;
  groundGrid: boolean;
  backdropColor: string;
  backdropMode?: RenderBackdropMode;
  backdropColor2?: string;
  backdropGradientStyle?: 'vertical' | 'radial';
  backdropImage?: string | null;
  backdropImageFit?: 'cover' | 'contain';
  studioFloorMode?: RenderStudioFloorMode;
  studioFloorColor?: string;
  studioFloorRoughness?: number;
  aspectRatio?: RenderAspectRatio;
  resolutionPreset?: RenderResolutionPreset;
  bloomGlow: boolean;
  bloomIntensity: number;
  fov: number;
  voxelGrid: boolean;
  edgeDarkness: number;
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
