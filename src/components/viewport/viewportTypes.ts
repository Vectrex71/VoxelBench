/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { PathTracerStatus } from '../../utils/voxelPathTracer';
import type {
  AnimationClip,
  BlueprintOverlaySettings,
  BoxToolSettings,
  CameraExportConfig,
  CameraExportProgress,
  CameraPath,
  CameraWaypoint,
  DirectorProject,
  EditTool,
  PaintBrushSettings,
  PaintTool,
  PaletteColor,
  ParticleGizmoMode,
  RenderSettings,
  SceneNode,
  SelectionMode,
  SliceSettings,
  SnapshotCaptureOptions,
  SnapshotRenderProgress,
  SphereToolSettings,
  SpriteSheetExportOptions,
  SpriteSheetExportResult,
  TerrainToolSettings,
  TurntableExportConfig,
  VoxelDelta,
  VoxelParticleEmitter,
  VoxelSelection,
  VoxelStamp,
  WorldBuilderSettings,
  WorkspacePersona,
} from '../../types/voxel';

export interface VoxelViewportProps {
  nodes: SceneNode[];
  activeNodeId: string;
  isolatedNodeId?: string | null;
  onToggleIsolateNode?: (id?: string) => void;
  onToggleMirror?: (axis: 'x' | 'y' | 'z') => void;
  palette: PaletteColor[];
  persona: WorkspacePersona;
  editTool: EditTool;
  brushAction?: 'add' | 'erase';
  selectionMode?: SelectionMode;
  selection?: VoxelSelection | null;
  onChangeSelection?: (sel: VoxelSelection | null) => void;
  activeStamp?: VoxelStamp | null;
  stampRotation?: number;
  sliceSettings?: SliceSettings;
  paintTool: PaintTool;
  activeColorIndex: number;
  terrainSettings: TerrainToolSettings;
  boxSettings: BoxToolSettings;
  sphereSettings: SphereToolSettings;
  paintSettings?: PaintBrushSettings;
  mirrorX: boolean;
  mirrorY: boolean;
  mirrorZ: boolean;
  renderSettings: RenderSettings;
  onUpdateRenderSettings?: (updates: Partial<RenderSettings>) => void;
  currentTime: number;
  isPlaying: boolean;
  stats?: { voxels: number; triangles: number };
  activeNode?: SceneNode;
  leftInsetPx?: number;
  rightInsetPx?: number;
  isPlayMode?: boolean;
  onExitPlayMode?: () => void;
  onModifyNodeVoxels: (
    nodeId: string,
    newVoxels: Uint8Array,
    description: string,
    newSize?: [number, number, number],
    newPivot?: [number, number, number],
    options?: { dirtyChunks?: string[]; delta?: VoxelDelta; strokeId?: string }
  ) => void;
  onSelectColor: (colorIndex: number) => void;
  onStatsChange: (stats: { voxels: number; triangles: number }) => void;
  onSelectNode?: (nodeId: string) => void;
  onUpdateNodeTransform?: (
    nodeId: string,
    position: [number, number, number],
    rotation: [number, number, number],
    pivot?: [number, number, number]
  ) => void;
  onFitPartBounds?: (nodeId?: string) => void;
  onAutoPivotToOrigin?: (nodeId?: string, mode?: 'center' | 'bottom' | 'top' | 'origin') => void;
  clips?: AnimationClip[];
  turntableConfig?: TurntableExportConfig;
  onionSkinEnabled?: boolean;
  ptResetNonce?: number;
  onPathTracerStatus?: (status: PathTracerStatus) => void;
  onTogglePlay?: () => void;
  onRegisterSnapshotHandler?: (
    fn: (
      transparent: boolean,
      onProgress?: (
        progress: Omit<SnapshotRenderProgress, 'active' | 'transparent' | 'done'>
      ) => void,
      options?: SnapshotCaptureOptions
    ) => Promise<Blob | string | null>
  ) => void;
  onRegisterSpriteSheetHandler?: (fn: (options: SpriteSheetExportOptions) => SpriteSheetExportResult | null) => void;
  onRegisterTurntableHandler?: (
    fn: (
      config: TurntableExportConfig,
      onProgress?: (progress: { currentFrame: number; totalFrames: number; percent: number }) => void
    ) => Promise<Blob | null>
  ) => void;
  // CAM-1 & CAM-2: 3D Camera Path & Movie Export
  cameraPath?: CameraPath;
  cameraTime?: number;
  isCameraPlaying?: boolean;
  isCameraPreview?: boolean;
  onExitCameraPreview?: () => void;
  selectedCameraWaypointId?: string | null;
  selectedCameraHandle?: 'position' | 'target';
  onSelectCameraWaypoint?: (id: string | null, handle?: 'position' | 'target') => void;
  onUpdateCameraWaypoint?: (
    id: string,
    updates: Partial<Pick<CameraWaypoint, 'position' | 'target'>>
  ) => void;
  onRegisterCameraHelperApi?: (api: {
    getCurrentView: () => {
      position: [number, number, number];
      target: [number, number, number];
      fov: number;
    };
    jumpToPose: (
      position: [number, number, number],
      target: [number, number, number],
      fov?: number
    ) => void;
    smoothFlyToPose: (
      position: [number, number, number],
      target: [number, number, number],
      fov?: number
    ) => void;
    getSceneBounds: () => { center: [number, number, number]; radius: number };
  }) => void;
  onRegisterCameraExportHandler?: (
    fn: (
      path: CameraPath,
      config: CameraExportConfig,
      onProgress: (progress: CameraExportProgress) => void,
      abortSignal: { aborted: boolean },
      directorProject?: DirectorProject
    ) => Promise<{ blob: Blob; ext: 'mp4' | 'webm' | 'gif' } | null>
  ) => void;
  // DIR-1: Multi-Camera Director
  director?: DirectorProject;
  // WORLD-1: Large-World & City Builder snapping + tile grid
  worldSettings?: WorldBuilderSettings;
  // PRES-1: Lighttracer-Style Fullscreen Showcase & Presentation Mode
  isShowcaseMode?: boolean;
  showcaseAutoOrbit?: boolean;
  showcaseOrbitSpeed?: number;
  onShowcaseUserInteract?: () => void;
  // MOD-1: 2D Blueprint / Reference Image Overlay
  blueprints?: BlueprintOverlaySettings;
  // FX-1: GPU-Instanced Voxel Particle Emitters
  particleEmitters?: VoxelParticleEmitter[];
  selectedEmitterId?: string | null;
  onSelectEmitter?: (id: string | null) => void;
  particleGizmoMode?: ParticleGizmoMode;
  onChangeParticleGizmoMode?: (mode: ParticleGizmoMode) => void;
  onUpdateParticleEmitter?: (id: string, patch: Partial<VoxelParticleEmitter>) => void;
  // Interactive Renderer Focus / Tilt-Shift ("X" Target)
  isPickingFocus?: boolean;
  onTogglePickFocus?: (active: boolean) => void;
  isPickingColor?: boolean;
  onTogglePickColor?: (active: boolean) => void;
  // Disable editor WASD/hotkey camera movement while modals or overlays are open
  disableKeyboardNav?: boolean;
}

export const DEFAULT_PAINT_SETTINGS: PaintBrushSettings = {
  radius: 1,
  noiseEnabled: false,
  noisePalette: [],
  density: 100,
  jitter: 0,
};

export const DEFAULT_SLICE_SETTINGS: SliceSettings = {
  axis: 'off',
  layer: 0,
};
