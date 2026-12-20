/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type WorkspacePersona = 'edit' | 'paint' | 'animate' | 'render';

export type EditTool = 'brush' | 'terrain' | 'box' | 'sphere' | 'line' | 'extrude' | 'select' | 'stamp';
export type PaintTool = 'paint' | 'face' | 'bucket' | 'eyedropper';
export type SelectionMode = 'box' | 'wand' | 'color';

export interface VoxelStamp {
  id: string;
  name: string;
  size: [number, number, number];
  voxels: { x: number; y: number; z: number; color: number }[];
}

export type SliceAxis = 'off' | 'x' | 'y' | 'z';

export interface SliceSettings {
  axis: SliceAxis;
  layer: number; // Maximum visible coordinate along the active axis (0..size-1)
}

export interface VoxelSelection {
  nodeId: string;
  indices: number[]; // Flat voxel indices (x + y * W + z * W * H)
}

export interface VoxelClipboard {
  size: [number, number, number];
  voxels: { x: number; y: number; z: number; color: number }[];
  origin: [number, number, number];
}

export type VolumeOpType =
  | 'rotateX'
  | 'rotateY'
  | 'rotateZ'
  | 'flipX'
  | 'flipY'
  | 'flipZ'
  | 'hollow'
  | 'scale2x'
  | 'scaleHalf'
  | 'crop';

export type NodeBooleanOp = 'union' | 'subtract' | 'intersect';

export interface SavedProjectMeta {
  id: string;
  name: string;
  updatedAt: number;
  voxelCount: number;
  thumbnail: string | null;
}

export type TerrainMode = 'raise' | 'carve' | 'flatten' | 'smooth' | 'erode';
export type TerrainFalloff = 'peak' | 'dome' | 'plateau';
export type PrimitiveAction = 'add' | 'carve';

export interface TerrainToolSettings {
  mode: TerrainMode;
  falloff: TerrainFalloff;
  radius: number;
  height: number;
  roughness: number; // 0..100
}

export type BiomePresetId = 'alpine' | 'coastal' | 'desert' | 'volcanic' | 'meadow';

export interface AutoBiomeConfig {
  preset: BiomePresetId;
  waterLevel: number;     // 0..100 (% of terrain height span)
  snowLine: number;       // 0..100 (% of terrain height span)
  cliffSlope: number;     // 0.4..2.5 gradient threshold for steep cliff rock
  fillWater: boolean;     // Fill empty low-altitude basins up to waterLevel
  surfaceDepth: number;   // 1..4 voxels deep from top surface
}

export type BoxShapeMode = 'box' | 'rectangle';
export type SphereShapeMode = 'sphere' | 'circle';

export interface BoxToolSettings {
  shape: BoxShapeMode;       // 'box' (3D) | 'rectangle' (2D, 1-voxel thickness)
  mode: 'drag' | 'stamp';    // 'drag' = MagicaVoxel interactive drag, 'stamp' = fixed stamp
  action: PrimitiveAction;
  width: number;  // 1..64
  height: number; // 1..64
  depth: number;  // 1..64
  hollow: boolean;
}

export interface SphereToolSettings {
  shape: SphereShapeMode;    // 'sphere' (3D) | 'circle' (2D, 1-voxel thickness)
  mode: 'drag' | 'stamp';    // 'drag' = MagicaVoxel interactive drag, 'stamp' = fixed stamp
  action: PrimitiveAction;
  diameter: number; // 1..64
  hollow: boolean;
  freeHeight?: boolean; // When true in 3D Sphere drag mode: 2-step width/depth then height pull (Ellipsoid)
}

export interface PaintBrushSettings {
  radius: number;          // 1..5 surface brush radius
  noiseEnabled: boolean;   // Randomize color across noisePalette swatches
  noisePalette: number[];  // Palette indices included in Dither/Noise mix
  density: number;         // 20..100 (% chance per surface voxel)
  jitter?: number;         // 0..100 subtle per-voxel lightness/hue shade variation
  faceMatchColor?: boolean; // true = same-color coplanar face, false = entire geometric face
}

export type VoxelMaterialType = 'diffuse' | 'metal' | 'glass' | 'water' | 'emissive';

export interface VoxelCoord {
  x: number;
  y: number;
  z: number;
}

export type KeyframeEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'step';

export interface NodeKeyframe {
  time: number; // Timestamp in seconds
  position: [number, number, number];
  rotation: [number, number, number]; // Euler angles in degrees
  scale?: [number, number, number];
  easing?: KeyframeEasing;
}

export interface AnimationClip {
  id: string;
  name: string;
  duration: number; // Clip duration in seconds
  tracks: Record<string, NodeKeyframe[]>; // Keyed by SceneNode.id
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
  linkedGroupId?: string; // Shared prefab/instance group ID for Linked Instances
  voxelVersion?: number; // Incremented on in-place voxel mutations to trigger incremental chunk meshing
  dirtyChunks?: string[]; // Optional list of "cx,cy,cz" chunks modified by the last edit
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

export type RenderBackdropMode = 'solid' | 'gradient' | 'image' | 'sky';
export type RenderStudioFloorMode = 'matte' | 'reflective' | 'shadow' | 'off';
export type StudioPedestalStyle = 'none' | 'cylinder' | 'bevel' | 'museum' | 'ring';
export type StudioHdriPreset = 'studio' | 'softbox' | 'rim' | 'golden' | 'cyberpunk' | 'arctic';
export type RenderAspectRatio = 'free' | '16:9' | '9:16' | '1:1';
export type RenderResolutionPreset = '720p' | '1080p' | '1440p' | '4k' | '8k';
export type PanoramaResolutionPreset = '2k' | '4k' | '8k';

export interface SnapshotCaptureOptions {
  transparent?: boolean;
  panorama360?: boolean;
  panoramaResolution?: PanoramaResolutionPreset;
  abortSignal?: { aborted: boolean };
}
export type UnitScalePreset = 'none' | 'voxedit32' | 'block16' | 'metric10' | 'world1';
export type CameraProjectionMode = 'perspective' | 'orthographic' | 'isometric';
export type RenderEngineMode = 'pathtracer' | 'pbr';
export type PathTracerQuality = 'fast' | 'balanced' | 'ultra';
export type RenderFocusMode = 'off' | 'circle' | 'box' | 'tiltshift';

export interface CameraBookmark {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
}

export interface RenderSettings {
  renderEngine?: RenderEngineMode;
  ptQuality?: PathTracerQuality;
  ptBounces?: number; // 1..4
  ptSunSoftness?: number; // 0..18 degrees
  ptExposure?: number; // 0.6..1.8
  ambientIntensity: number;
  keyLightIntensity: number;
  keyLightColor: string;
  fillLightIntensity: number;
  fillLightColor?: string;
  rimLightIntensity: number;
  rimLightColor?: string;
  envIntensity?: number;
  aoIntensity?: number; // 0..1 real-time per-vertex Voxel Ambient Occlusion
  emissiveMultiplier?: number; // 0..3 global multiplier for emissive lights (used by DIR-1 atmosphere animation)
  sunAzimuth?: number; // degrees 0..360
  sunElevation?: number; // degrees 10..85
  groundShadow: boolean;
  groundGrid: boolean;
  groundGridBrightness?: number; // 0.01..1.0
  groundGridRange?: number; // 0.5..3.0 horizon fade distance multiplier
  unitScale?: UnitScalePreset; // 'none' (Voxels) | 'voxedit32' | 'block16' | 'metric10' | 'world1'
  showScaleRuler?: boolean; // 3D vertical scale reference ruler
  cameraProjection?: CameraProjectionMode; // 'perspective' | 'orthographic' | 'isometric'
  fogEnabled?: boolean;
  fogDensity?: number; // 0.001..0.025
  // AV-2: Volumetric Fog & God-Rays (GPU Path Tracer)
  volumetricFog?: boolean;
  volFogDensity?: number; // 0.002..0.045
  volFogAnisotropy?: number; // 0.0..0.88 (Henyey-Greenstein God-Ray scatter)
  volFogHeight?: number; // 4..90 mist ceiling in voxels
  volFogGodRays?: number; // 0.0..2.5 crepuscular sun shaft intensity
  volFogColor?: string; // atmospheric mist tint
  // AV-2: Procedural Cloud Sky & Day/Night Cycle
  skyTimeOfDay?: number; // 0..24 hours (6.2=Dawn, 13=Noon, 17.6=Golden, 19.3=Dusk, 23=Night)
  skyCloudCoverage?: number; // 0..1
  skyCloudDensity?: number; // 0..1
  skySyncSun?: boolean; // automatically sync sun elevation, color & night moonlight to skyTimeOfDay
  // AV-2: Enhanced Water Waves & Reflections
  waterWaves?: boolean;
  waterWaveStrength?: number; // 0..1
  // Editor Viewport Void Backdrop (Edit / Paint / Animate)
  editorBgMode?: 'solid' | 'gradient';
  editorBgColor?: string;
  editorBgColor2?: string;
  editorBgGradientStyle?: 'vertical' | 'radial';
  // Render Studio Backdrop (Render mode & exports)
  backdropColor: string;
  backdropMode?: RenderBackdropMode;
  backdropColor2?: string;
  backdropGradientStyle?: 'vertical' | 'radial';
  backdropImage?: string | null;
  backdropImageFit?: 'cover' | 'contain';
  studioFloorMode?: RenderStudioFloorMode;
  studioFloorColor?: string;
  studioFloorRoughness?: number;
  studioPedestal?: StudioPedestalStyle;
  studioPedestalColor?: string;
  studioHdriPreset?: StudioHdriPreset;
  aspectRatio?: RenderAspectRatio;
  resolutionPreset?: RenderResolutionPreset;
  bloomGlow: boolean;
  bloomIntensity: number;
  dofEnabled?: boolean;
  dofFocus?: number;    // 5..180 focus distance in world units
  dofAperture?: number; // 0..1 bokeh strength
  focusMode?: RenderFocusMode;       // 'off' | 'circle' | 'box' | 'tiltshift'
  focusPoint?: [number, number];     // Normalized viewport coordinates [0..1, 0..1] (top-left origin)
  focusSize?: number;                // Sharp zone radius / half-size (0.04..0.55)
  focusFeather?: number;             // Soft falloff transition width (0.04..0.55)
  focusBlur?: number;                // Outer bokeh blur strength (0.05..1.0)
  focusAngle?: number;               // Tilt-Shift / Box rotation angle in degrees (-90..90)
  focusAspect?: number;              // Box width-to-height aspect ratio (0.4..2.5)
  focusShowGuide?: boolean;          // Show interactive X target & sharp-zone outline in Render viewport
  fov: number;
  voxelGrid: boolean;
  edgeDarkness: number;
  studs: boolean;
  meshingMode?: 'cubes' | 'greedy';
}

export type TurntableLogoPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface TurntableExportConfig {
  spinEnabled: boolean;
  durationSec: number;
  clipId: string | null;
  logoDataUrl: string | null;
  logoPosition: TurntableLogoPosition;
  logoScale: number;
  logoOpacity: number;
}

export interface HotbarSlot {
  colorIndex: number;
  label?: string;
}

export interface VoxelDelta {
  indices: Uint32Array;
  before: Uint8Array;
  after: Uint8Array;
}

export interface HistoryNodeSnapshot {
  id: string;
  size: [number, number, number];
  pivot: [number, number, number];
  voxelsRle: Uint8Array;
  voxelsLength: number;
}

export interface HistoryFullSceneNode {
  meta: Omit<SceneNode, 'voxels' | 'dirtyChunks'>;
  voxelsRle: Uint8Array;
  voxelsLength: number;
}

export interface HistoryTransformEntry {
  nodeId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  pivot: [number, number, number];
  name?: string;
}

export interface HistoryState {
  // Fast path: in-place delta for single-node edits (bytes instead of 16MB!)
  nodeId?: string;
  delta?: VoxelDelta;
  strokeId?: string;
  // Lightweight transform/rename path (zero voxel copying for gizmo drags & numeric nudges)
  transform?: HistoryTransformEntry;
  // Lightweight palette-only path (color/material edits)
  paletteSnapshot?: PaletteColor[];
  // Optional coalescing key + timestamp so continuous drags collapse into 1 Undo step
  coalesceKey?: string;
  timestamp?: number;
  // Fallback path: RLE-compressed snapshot when size/pivot changed or bulk ops occurred
  nodes?: HistoryNodeSnapshot[];
  // Structural path: full scene graph snapshot (kitbash import, array clone, merge, auto-split, add/delete/duplicate)
  fullScene?: {
    nodes: HistoryFullSceneNode[];
    activeNodeId: string;
    palette?: PaletteColor[];
    clips?: AnimationClip[];
    activeClipId?: string;
  };
  description: string;
}

export interface WorkspaceModules {
  voxEditImport: boolean;
  meshAndImageImport: boolean;
  qubicleAndPrint: boolean;
  playMode: boolean;
}

export const DEFAULT_WORKSPACE_MODULES: WorkspaceModules = {
  voxEditImport: true,
  meshAndImageImport: true,
  qubicleAndPrint: true,
  playMode: true,
};

// ================= CAM-1 & CAM-2: 3D Camera Paths & Movie Export =================

export type CameraEasingPreset = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'custom';
export type CubicBezierPoints = [number, number, number, number]; // [x1, y1, x2, y2] in 0..1

export interface CameraWaypoint {
  id: string;
  time: number; // Timestamp in seconds (0..duration)
  position: [number, number, number];
  target: [number, number, number]; // Look-at focus target in world coordinates
  fov: number; // Vertical field of view in degrees (20..90)
  roll: number; // Camera Dutch tilt / roll in degrees (-45..45)
  easing: CameraEasingPreset;
  bezier?: CubicBezierPoints; // Custom speed curve control points when easing === 'custom'
}

export interface CameraPath {
  enabled: boolean; // Controls 3D path & frustum visualization in viewport
  closed: boolean; // Closed smooth spline loop
  duration: number; // Total flythrough duration in seconds
  waypoints: CameraWaypoint[];
}

export const DEFAULT_CAMERA_PATH: CameraPath = {
  enabled: false,
  closed: false,
  duration: 6,
  waypoints: [],
};

export type CameraExportFormat = 'mp4' | 'webm' | 'gif';
export type CameraExportResolution = '720p' | '1080p' | '1:1' | '9:16';
export type CameraExportEngine = 'pathtracer' | 'pbr';

export interface CameraExportConfig {
  format: CameraExportFormat;
  engine: CameraExportEngine;
  resolution: CameraExportResolution;
  fps: 24 | 30 | 60;
  ptSamplesPerFrame: number; // 4..32 samples per frame when rendering via Path Tracer
  loop: boolean;
  clipId: string | null; // Optional rig animation clip played during flythrough
  includeLogo: boolean;
}

export const DEFAULT_CAMERA_EXPORT_CONFIG: CameraExportConfig = {
  format: 'mp4',
  engine: 'pbr',
  resolution: '720p',
  fps: 30,
  ptSamplesPerFrame: 8,
  loop: true,
  clipId: null,
  includeLogo: false,
};

export interface CameraExportProgress {
  active: boolean;
  phase: 'rendering' | 'encoding' | 'done' | 'cancelled' | 'error';
  currentFrame: number;
  totalFrames: number;
  etaSeconds?: number;
  message?: string;
}

export interface SnapshotRenderProgress {
  active: boolean;
  transparent: boolean;
  engine: 'pathtracer' | 'pbr';
  currentSample: number;
  totalSamples: number;
  currentTile?: number;
  totalTiles?: number;
  panorama360?: boolean;
  percent: number;
  width: number;
  height: number;
  done?: boolean;
}

// WORLD-1: Large-World & City Builder (Kitbashing, Tile-Grid/Edge Snapping, Array Clone, Auto-Split)
export type WorldSnapGridSize = 0 | 1 | 16 | 32 | 64 | 128 | 256;

export interface WorldBuilderSettings {
  tileGridSize: WorldSnapGridSize;
  edgeSnapEnabled: boolean;
  showTileGrid: boolean;
}

export const DEFAULT_WORLD_BUILDER_SETTINGS: WorldBuilderSettings = {
  tileGridSize: 0,
  edgeSnapEnabled: true,
  showTileGrid: false,
};

export interface ArrayCloneConfig {
  countX: number;
  countY: number;
  countZ: number;
  gapX: number;
  gapY: number;
  gapZ: number;
  linked: boolean;
}

// ================= DIR-1: Multi-Camera Director & Scene Designer =================

export type DirectorTransitionType = 'cut' | 'fadeBlack' | 'crossfade';

export interface DirectorCameraTrack {
  id: string;
  name: string;
  color: string;
  path: CameraPath;
}

export interface DirectorCutClip {
  id: string;
  cameraId: string;
  startTime: number; // Master movie timeline start (sec)
  endTime: number; // Master movie timeline end (sec)
  transition: DirectorTransitionType;
  transitionDuration: number; // 0..1.5 sec for fadeBlack or crossfade
}

export interface AtmosphereKeyframe {
  id: string;
  time: number; // Master movie timeline timestamp (sec)
  label?: string;
  sunAzimuth: number; // 0..360 deg
  sunElevation: number; // 5..85 deg
  keyLightIntensity: number; // 0..3.5
  keyLightColor: string; // hex
  ambientIntensity: number; // 0.05..2.0
  fogEnabled: boolean;
  fogDensity: number; // 0..0.04
  fogColor: string; // hex
  emissiveMultiplier: number; // 0..3.0 (e.g. streetlights turning on at dusk)
  backdropColor: string; // hex
}

export interface TimeRemapKeyframe {
  id: string;
  time: number; // Master movie timeline timestamp (sec)
  speed: number; // 0.15x (slow-mo) .. 4.0x (timelapse), 1.0 = real-time
}

export interface DirectorProject {
  enabled: boolean; // When true, Director cuts, animated atmosphere & time remapping drive playback & Movie Export
  duration: number; // Master movie duration in seconds
  cameras: DirectorCameraTrack[];
  activeCameraId: string;
  cuts: DirectorCutClip[];
  atmosphereKeyframes: AtmosphereKeyframe[];
  timeRemapKeyframes: TimeRemapKeyframe[];
}

export const DEFAULT_DIRECTOR_PROJECT: DirectorProject = {
  enabled: false,
  duration: 8,
  cameras: [
    {
      id: 'cam-1',
      name: 'Cam 1',
      color: '#4da3ff',
      path: { ...DEFAULT_CAMERA_PATH, waypoints: [] },
    },
  ],
  activeCameraId: 'cam-1',
  cuts: [
    {
      id: 'cut-1',
      cameraId: 'cam-1',
      startTime: 0,
      endTime: 8,
      transition: 'cut',
      transitionDuration: 0.4,
    },
  ],
  atmosphereKeyframes: [],
  timeRemapKeyframes: [],
};

// ================= MOD-1: 2D Blueprint / Reference Image Overlays =================

export type BlueprintPlaneId = 'front' | 'side' | 'top';

export interface BlueprintPlaneConfig {
  imageDataUrl: string | null;
  visible: boolean;
  opacity: number; // 0.1..1.0
  scale: number; // 0.25..4.0 (relative to 32-voxel base height)
  offsetX: number; // world voxel offset
  offsetY: number;
  offsetZ: number;
  flipX: boolean;
}

export interface BlueprintOverlaySettings {
  enabled: boolean;
  front: BlueprintPlaneConfig;
  side: BlueprintPlaneConfig;
  top: BlueprintPlaneConfig;
}

export const DEFAULT_BLUEPRINT_PLANE: BlueprintPlaneConfig = {
  imageDataUrl: null,
  visible: true,
  opacity: 0.55,
  scale: 1.0,
  offsetX: 0,
  offsetY: 16,
  offsetZ: 0,
  flipX: false,
};

export const DEFAULT_BLUEPRINT_SETTINGS: BlueprintOverlaySettings = {
  enabled: true,
  front: { ...DEFAULT_BLUEPRINT_PLANE, offsetZ: -16 },
  side: { ...DEFAULT_BLUEPRINT_PLANE, offsetX: -16 },
  top: { ...DEFAULT_BLUEPRINT_PLANE, offsetY: 0.05 },
};

// ================= FX-1: Voxel Particle Emitters & Procedural Generators =================

export type ParticlePresetType = 'fire' | 'smoke' | 'sparks' | 'rain' | 'snow';

export type ParticleGizmoMode = 'translate' | 'rotate' | 'scale';

export interface VoxelParticleEmitter {
  id: string;
  name: string;
  type: ParticlePresetType;
  enabled: boolean;
  position: [number, number, number];  // Local voxel coords [x, y, z] (World when parentId is null)
  rotation?: [number, number, number]; // Euler degrees [rx, ry, rz] (default [0, 0, 0])
  scale?: [number, number, number];    // 3D scale [sx, sy, sz] (default [1, 1, 1])
  parentId?: string | null;            // Optional parent SceneNode id (null/undefined = standalone World object)
  spread: [number, number, number];    // Spawn volume box size [sx, sy, sz]
  density: number;                     // 10..260 active voxel particles
  speed: number;                       // 0.2..3.0 playback speed multiplier
  voxelSize: number;                   // 0.2..2.5 cube scale
  height: number;                      // 6..96 travel height/fall distance
  colorHex?: string;                   // Optional custom tint override
}

export type ProceduralGeneratorKind = 'tree' | 'rock' | 'cloud' | 'road' | 'facade';

export interface ProceduralGeneratorParams {
  kind: ProceduralGeneratorKind;
  style: string;
  seed: number;
  scale: number;  // 1..3 (or floors 2..5 for facade)
  detail: number; // 0.5..1.5 density/richness
}

export type SpriteSheetCameraStyle = 'iso' | 'dimetric' | 'side';

export interface SpriteSheetExportOptions {
  /** Number of camera directions: 1 (single angle), 4 (NE/SE/SW/NW), or 8 (all compass directions). */
  directions: 1 | 4 | 8;
  /** Per-sprite tile resolution in pixels. */
  tileSize: 64 | 128 | 256;
  /** Animation clip ID to sample across columns, or null for a static single-frame pose. */
  clipId: string | null;
  /** Number of animation frames sampled seamlessly across clip duration (ignored when clipId is null). */
  frameCount: number;
  /** Projection elevation: true isometric (35.26°), 2:1 dimetric (30°), or 0° side-scroller. */
  cameraStyle: SpriteSheetCameraStyle;
}

export interface SpriteSheetExportResult {
  dataUrl: string;
  width: number;
  height: number;
  tileSize: number;
  columns: number;
  rows: number;
  directionLabels: string[];
  frameCount: number;
  clipName: string | null;
  fps: number;
  cameraStyle: SpriteSheetCameraStyle;
}

