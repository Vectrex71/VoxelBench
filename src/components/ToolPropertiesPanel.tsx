/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AnimationClip,
  BlueprintOverlaySettings,
  BlueprintPlaneId,
  BoxToolSettings,
  CameraExportConfig,
  CameraExportProgress,
  CameraPath,
  DEFAULT_BLUEPRINT_PLANE,
  DEFAULT_BLUEPRINT_SETTINGS,
  DirectorProject,
  EditTool,
  PaintBrushSettings,
  PaintTool,
  PaletteColor,
  PanoramaResolutionPreset,
  PathTracerQuality,
  PrimitiveAction,
  RenderAspectRatio,
  RenderBackdropMode,
  RenderEngineMode,
  RenderFocusMode,
  RenderResolutionPreset,
  RenderSettings,
  RenderStudioFloorMode,
  SceneNode,
  SelectionMode,
  SliceAxis,
  SliceSettings,
  SnapshotCaptureOptions,
  SnapshotRenderProgress,
  SphereToolSettings,
  TerrainFalloff,
  TerrainMode,
  TerrainToolSettings,
  TurntableExportConfig,
  TurntableLogoPosition,
  NodeBooleanOp,
  VolumeOpType,
  VoxelMaterialType,
  VoxelParticleEmitter,
  VoxelStamp,
  ArrayCloneConfig,
  DEFAULT_WORLD_BUILDER_SETTINGS,
  ProceduralGeneratorParams,
  WorldBuilderSettings,
  WorkspaceModules,
  DEFAULT_WORKSPACE_MODULES,
  WorkspacePersona,
} from '../types/voxel';
import {
  STUDIO_LIGHTING_PRESETS,
  STUDIO_PEDESTAL_OPTIONS,
  STUDIO_PEDESTAL_SWATCHES,
} from '../utils/studioPresets';
import {
  PARTICLE_PRESETS,
  createParticleEmitter,
} from '../utils/voxelParticles';
import {
  TIME_OF_DAY_PRESETS,
  VOLUMETRIC_FOG_PRESETS,
  formatTimeOfDay,
  getTimeOfDayPhaseLabel,
} from '../utils/atmosphere';
import {
  Paintbrush,
  Mountain,
  Box,
  Circle,
  Slash,
  Maximize2,
  Pipette,
  PaintBucket,
  Camera,
  Volume2,
  VolumeX,
  ChevronRight,
  ChevronLeft,
  Wrench,
  Droplets,
  SunMedium,
  Upload,
  Trash2,
  Image as ImageIcon,
  Plus,
  Copy,
  Pencil,
  Film,
  Settings,
  RotateCcw,
  RotateCw,
  X,
  HelpCircle,
  Sparkles,
  Check,
  BoxSelect,
  Wand2,
  Palette,
  Scissors,
  ClipboardPaste,
  FlipHorizontal2,
  Crop,
  Shrink,
  Expand,
  SquareDashed,
  Layers,
  Stamp,
  Combine,
  Video,
  LayoutGrid,
  Grid3x3,
  Ruler,
  Globe,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  FolderOpen,
  Play,
  Pause,
  FileBox,
} from 'lucide-react';
import {
  DEFAULT_GLTF_STAGE_SETTINGS,
  GltfStageSettings,
  LoadedGltfStageAsset,
  pickLocalFolder,
} from '../utils/gltfStageLoader';
import { PartsLibraryView } from './PartsLibraryView';
import { WorldBuilderPanel } from './WorldBuilderPanel';
import { CameraPathPanel } from './CameraPathPanel';
import { StarterCameraPreset } from '../utils/cameraPath';
import { sounds } from '../utils/audio';
import { hexToRgb, resolveMaterialType } from '../utils/palette';
import { getPanoramaDimensions, getRenderExportDimensions, GRADIENT_PRESETS } from '../utils/renderConfig';
import {
  formatMetersFixed,
  formatMetricCompact,
  getUnitScaleConfig,
  UNIT_SCALE_PRESETS,
} from '../utils/units';

interface NumericFieldProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  suffix?: string;
  liveCommit?: boolean;
  onCommit: (nextValue: number) => void;
  className?: string;
  title?: string;
}

const NumericField: React.FC<NumericFieldProps> = ({
  value,
  min,
  max,
  step = 1,
  decimals = 2,
  suffix,
  liveCommit = true,
  onCommit,
  className = 'w-12',
  title,
}) => {
  const formatVal = (v: number) => {
    const factor = Math.pow(10, decimals);
    const rounded = Math.round(v * factor) / factor;
    return Object.is(rounded, -0) ? '0' : String(rounded);
  };

  const [draft, setDraft] = useState<string>(() => formatVal(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
  }, [value, focused]);

  const clampValue = (n: number) => {
    let out = n;
    if (typeof min === 'number') out = Math.max(min, out);
    if (typeof max === 'number') out = Math.min(max, out);
    const factor = Math.pow(10, decimals);
    return Math.round(out * factor) / factor;
  };

  const commitDraft = () => {
    const parsed = parseFloat(draft.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      const clamped = clampValue(parsed);
      onCommit(clamped);
      setDraft(formatVal(clamped));
    } else {
      setDraft(formatVal(value));
    }
  };

  return (
    <div
      className="flex items-center bg-[#0e1014] border border-[#2a2e36] focus-within:border-[#4da3ff] px-1 py-0.5"
      title={title}
    >
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (liveCommit) {
            const trimmed = next.trim();
            if (trimmed !== '' && trimmed !== '-' && !trimmed.endsWith('.') && !trimmed.endsWith(',')) {
              const parsed = parseFloat(trimmed.replace(',', '.'));
              if (Number.isFinite(parsed)) {
                onCommit(clampValue(parsed));
              }
            }
          }
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(formatVal(value));
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? step * 5 : step);
            const base = parseFloat(draft.replace(',', '.'));
            const nextVal = clampValue((Number.isFinite(base) ? base : value) + delta);
            onCommit(nextVal);
            setDraft(formatVal(nextVal));
          }
        }}
        className={`${className} bg-transparent font-mono text-[10px] text-zinc-100 text-right outline-none`}
      />
      {suffix && <span className="text-[9px] font-mono text-zinc-500 ml-0.5 select-none">{suffix}</span>}
    </div>
  );
};

interface ToolPropertiesPanelProps {
  persona: WorkspacePersona;
  editTool: EditTool;
  onSelectEditTool: (t: EditTool) => void;
  selectionMode: SelectionMode;
  onSelectSelectionMode: (mode: SelectionMode) => void;
  selectionCount: number;
  hasClipboard: boolean;
  onSelectionAction: (
    action: 'all' | 'invert' | 'clear' | 'delete' | 'fill' | 'copy' | 'cut' | 'paste' | 'duplicate'
  ) => void;
  onNudgeSelection: (dx: number, dy: number, dz: number) => void;
  onVolumeOperation: (op: VolumeOpType) => void;
  onBooleanOperation?: (partnerNodeId: string, op: NodeBooleanOp) => void;
  volumeFeedback?: string | null;
  stamps?: VoxelStamp[];
  activeStampId?: string | null;
  stampRotation?: number;
  onSelectStamp?: (id: string) => void;
  onCaptureStamp?: (source: 'selection' | 'node') => void;
  onDeleteStamp?: (id: string) => void;
  onRotateStamp?: () => void;
  sliceSettings?: SliceSettings;
  onChangeSliceSettings?: (updates: Partial<SliceSettings>) => void;
  paintTool: PaintTool;
  onSelectPaintTool: (t: PaintTool) => void;
  paintSettings: PaintBrushSettings;
  onChangePaintSettings: (updates: Partial<PaintBrushSettings>) => void;
  activeColorIndex: number;
  onSelectColor: (idx: number) => void;
  palette: PaletteColor[];
  onUpdatePaletteColor: (idx: number, updates: Partial<PaletteColor>) => void;
  terrainSettings: TerrainToolSettings;
  onChangeTerrainSettings: (updates: Partial<TerrainToolSettings>) => void;
  boxSettings: BoxToolSettings;
  onChangeBoxSettings: (updates: Partial<BoxToolSettings>) => void;
  sphereSettings: SphereToolSettings;
  onChangeSphereSettings: (updates: Partial<SphereToolSettings>) => void;
  nodes: SceneNode[];
  activeNodeId: string;
  isolatedNodeId?: string | null;
  onSelectNode?: (id: string) => void;
  onSoloEditNode?: (id: string) => void;
  onDuplicateNode?: (id: string) => void;
  onMirrorDuplicateNode?: (id: string) => void;
  onDuplicateLinkedNode?: (id: string) => void;
  onToggleNodeVisibility?: (id: string) => void;
  onDeleteNode?: (id: string) => void;
  onAddRootNode?: () => void;
  onRenameNode?: (id: string, name: string) => void;
  onUpdateNodeTransform: (
    id: string,
    pos: [number, number, number],
    rot: [number, number, number],
    pivot?: [number, number, number]
  ) => void;
  onInsertKeyframe: () => void;
  onDeleteKeyframe: () => void;
  onMoveKeyframe: (fromTime: number, toTime: number) => number;
  currentTime: number;
  isPlaying?: boolean;
  onScrubTime: (time: number) => void;
  clips: AnimationClip[];
  activeClipId: string;
  onSelectClip: (clipId: string) => void;
  onAddClip: (name?: string) => string;
  onRenameClip: (clipId: string, name: string) => void;
  onDuplicateClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onUpdateClipSettings: (clipId: string, updates: { duration?: number }) => void;
  renderSettings: RenderSettings;
  onUpdateRenderSettings: (updates: Partial<RenderSettings>) => void;
  ptStatus?: { samples: number; targetSamples: number; converged: boolean };
  onResetPathTracer?: () => void;
  onCaptureSnapshot: (transparent?: boolean, options?: SnapshotCaptureOptions) => void;
  onCancelSnapshot?: () => void;
  snapshotProgress?: SnapshotRenderProgress | null;
  turntableConfig?: TurntableExportConfig;
  onChangeTurntableConfig?: (updates: Partial<TurntableExportConfig>) => void;
  onExportTurntable?: () => void;
  isRecordingTurntable?: boolean;
  turntableProgress?: { currentFrame: number; totalFrames: number; percent: number } | null;
  isCollapsed?: boolean;
  onToggleCollapsed?: (collapsed: boolean) => void;
  workspaceModules?: WorkspaceModules;
  onUpdateWorkspaceModules?: (updates: Partial<WorkspaceModules>) => void;
  // CAM-1 & CAM-2: 3D Camera Paths & Movie/GIF Export
  cameraPath?: CameraPath;
  onChangeCameraPath?: (updater: (prev: CameraPath) => CameraPath) => void;
  cameraTime?: number;
  onScrubCameraTime?: (t: number) => void;
  isCameraPlaying?: boolean;
  onToggleCameraPlay?: () => void;
  onStopCameraPlay?: () => void;
  isCameraPreview?: boolean;
  onToggleCameraPreview?: () => void;
  selectedCameraWaypointId?: string | null;
  selectedCameraHandle?: 'position' | 'target';
  onSelectCameraWaypoint?: (id: string | null, handle?: 'position' | 'target') => void;
  onCaptureCameraWaypointFromView?: () => void;
  onUpdateCameraWaypointFromView?: (id: string) => void;
  onJumpToCameraWaypoint?: (id: string) => void;
  onGenerateStarterCameraPath?: (preset: StarterCameraPreset) => void;
  cameraExportConfig?: CameraExportConfig;
  onChangeCameraExportConfig?: (updates: Partial<CameraExportConfig>) => void;
  cameraExportProgress?: CameraExportProgress | null;
  onStartCameraExport?: () => void;
  onCancelCameraExport?: () => void;
  // DIR-1: Multi-Camera Director
  director?: DirectorProject;
  onChangeDirector?: (updater: (prev: DirectorProject) => DirectorProject) => void;
  onSelectDirectorCamera?: (camId: string) => void;
  onAddDirectorCamera?: () => void;
  onDeleteDirectorCamera?: (camId: string) => void;
  onGenerateAutoFilm?: () => void;
  // WORLD-1 & LIB-1: Large-World & City Builder + Built-in Kitbash Library
  worldSettings?: WorldBuilderSettings;
  onChangeWorldSettings?: (updates: Partial<WorldBuilderSettings>) => void;
  onOpenImportIntoScene?: () => void;
  onDropKitbashAsset?: (assetId: string) => void;
  onGenerateProceduralAsset?: (params: ProceduralGeneratorParams) => void;
  onGroundActiveNode?: () => void;
  onSnapActiveToNeighbor?: (axis: 'x' | 'z') => void;
  onArrayClone?: (config: ArrayCloneConfig) => void;
  onGroupSceneBlocks?: () => void;
  onSmartMergeBlocks?: (scope: 'subtree' | 'all') => void;
  onAutoSplitActiveNode?: (tileSize: 32 | 64 | 128) => void;
  worldFeedback?: string | null;
  // MOD-1: 2D Blueprint / Reference Image Overlay
  blueprints?: BlueprintOverlaySettings;
  onChangeBlueprints?: (updater: (prev: BlueprintOverlaySettings) => BlueprintOverlaySettings) => void;
  // FX-1: Voxel Particle Emitters
  particleEmitters?: VoxelParticleEmitter[];
  onChangeParticleEmitters?: (
    updater: (prev: VoxelParticleEmitter[]) => VoxelParticleEmitter[]
  ) => void;
  // Interactive Renderer Focus / Tilt-Shift ("X" Target)
  isPickingFocus?: boolean;
  onTogglePickFocus?: (active: boolean) => void;
  isPickingColor?: boolean;
  onTogglePickColor?: (active: boolean) => void;
  // PRES-2: Native glTF Showcase Stage
  nativeGltfAsset?: LoadedGltfStageAsset | null;
  nativeGltfSettings?: GltfStageSettings;
  onLoadNativeGltfFiles?: (files: File[]) => Promise<void>;
  onUpdateNativeGltfSettings?: (patch: Partial<GltfStageSettings>) => void;
  onClearNativeGltfStage?: () => void;
}

export const ToolPropertiesPanel: React.FC<ToolPropertiesPanelProps> = memo(({
  persona,
  editTool,
  onSelectEditTool,
  selectionMode,
  onSelectSelectionMode,
  selectionCount,
  hasClipboard,
  onSelectionAction,
  onNudgeSelection,
  onVolumeOperation,
  onBooleanOperation,
  volumeFeedback,
  stamps = [],
  activeStampId = null,
  stampRotation = 0,
  onSelectStamp,
  onCaptureStamp,
  onDeleteStamp,
  onRotateStamp,
  sliceSettings = { axis: 'off', layer: 0 },
  onChangeSliceSettings,
  paintTool,
  onSelectPaintTool,
  paintSettings,
  onChangePaintSettings,
  activeColorIndex,
  onSelectColor,
  palette,
  onUpdatePaletteColor,
  terrainSettings,
  onChangeTerrainSettings,
  boxSettings,
  onChangeBoxSettings,
  sphereSettings,
  onChangeSphereSettings,
  nodes,
  activeNodeId,
  isolatedNodeId = null,
  onSelectNode,
  onSoloEditNode,
  onDuplicateNode,
  onMirrorDuplicateNode,
  onDuplicateLinkedNode,
  onToggleNodeVisibility,
  onDeleteNode,
  onAddRootNode,
  onRenameNode,
  onUpdateNodeTransform,
  onInsertKeyframe,
  onDeleteKeyframe,
  onMoveKeyframe,
  currentTime,
  isPlaying = false,
  onScrubTime,
  clips,
  activeClipId,
  onSelectClip,
  onAddClip,
  onRenameClip,
  onDuplicateClip,
  onDeleteClip,
  onUpdateClipSettings,
  renderSettings,
  onUpdateRenderSettings,
  ptStatus,
  onResetPathTracer,
  onCaptureSnapshot,
  onCancelSnapshot,
  snapshotProgress = null,
  turntableConfig,
  onChangeTurntableConfig,
  onExportTurntable,
  isRecordingTurntable = false,
  turntableProgress = null,
  isCollapsed: controlledCollapsed,
  onToggleCollapsed,
  workspaceModules = DEFAULT_WORKSPACE_MODULES,
  onUpdateWorkspaceModules,
  cameraPath,
  onChangeCameraPath,
  cameraTime = 0,
  onScrubCameraTime,
  isCameraPlaying = false,
  onToggleCameraPlay,
  onStopCameraPlay,
  isCameraPreview = false,
  onToggleCameraPreview,
  selectedCameraWaypointId = null,
  selectedCameraHandle = 'position',
  onSelectCameraWaypoint,
  onCaptureCameraWaypointFromView,
  onUpdateCameraWaypointFromView,
  onJumpToCameraWaypoint,
  onGenerateStarterCameraPath,
  cameraExportConfig,
  onChangeCameraExportConfig,
  cameraExportProgress = null,
  onStartCameraExport,
  onCancelCameraExport,
  director,
  onChangeDirector,
  onSelectDirectorCamera,
  onAddDirectorCamera,
  onDeleteDirectorCamera,
  onGenerateAutoFilm,
  worldSettings = DEFAULT_WORLD_BUILDER_SETTINGS,
  onChangeWorldSettings,
  onOpenImportIntoScene,
  onDropKitbashAsset,
  onGenerateProceduralAsset,
  onGroundActiveNode,
  onSnapActiveToNeighbor,
  onArrayClone,
  onGroupSceneBlocks,
  onSmartMergeBlocks,
  onAutoSplitActiveNode,
  worldFeedback = null,
  blueprints = DEFAULT_BLUEPRINT_SETTINGS,
  onChangeBlueprints,
  particleEmitters = [],
  onChangeParticleEmitters,
  isPickingFocus = false,
  onTogglePickFocus,
  isPickingColor = false,
  onTogglePickColor,
  nativeGltfAsset = null,
  nativeGltfSettings = DEFAULT_GLTF_STAGE_SETTINGS,
  onLoadNativeGltfFiles,
  onUpdateNativeGltfSettings,
  onClearNativeGltfStage,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const [showAnimateCameraPath, setShowAnimateCameraPath] = useState(false);
  const [selectedEmitterId, setSelectedEmitterId] = useState<string | null>(null);
  const [gltfStageBusy, setGltfStageBusy] = useState(false);
  const [gltfStageError, setGltfStageError] = useState<string | null>(null);
  const isCollapsed = controlledCollapsed ?? internalCollapsed;
  const prevCollapsedRef = useRef(isCollapsed);
  const [animMode, setAnimMode] = useState<'none' | 'in' | 'out'>('none');

  const [activeTab, setActiveTab] = useState<'parts' | 'tools' | 'matter' | 'light' | 'camera' | 'export' | 'settings'>('tools');
  const lastNonSettingsTabRef = useRef<'parts' | 'tools' | 'matter' | 'light' | 'camera' | 'export'>('tools');
  const [pinnedColorSlots, setPinnedColorSlots] = useState<number[]>([]);
  const colorCycleIndexRef = useRef(0);
  const activeColorPickerRef = useRef<HTMLInputElement>(null);
  const pendingColorSlotRef = useRef<number | null>(null);
  const prevProjectRootIdRef = useRef<string | null>(nodes[0]?.id ?? null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [transparentSnapshot, setTransparentSnapshot] = useState(false);
  const [panoResolution, setPanoResolution] = useState<PanoramaResolutionPreset>('4k');
  const [isDraggingBackdrop, setIsDraggingBackdrop] = useState(false);
  const [editingClipId, setEditingClipId] = useState<string | null>(null);
  const [editingClipName, setEditingClipName] = useState('');
  const [showEditShortcuts, setShowEditShortcuts] = useState(false);
  const [showBlueprintPanel, setShowBlueprintPanel] = useState(false);
  const [activeBlueprintPlane, setActiveBlueprintPlane] = useState<BlueprintPlaneId>('front');
  const [booleanPartnerId, setBooleanPartnerId] = useState<string>('');
  const backdropFileInputRef = useRef<HTMLInputElement>(null);
  const logoFileInputRef = useRef<HTMLInputElement>(null);
  const blueprintFileInputRef = useRef<HTMLInputElement>(null);
  const gltfStageFileInputRef = useRef<HTMLInputElement>(null);
  const gltfStageFolderInputRef = useRef<HTMLInputElement>(null);

  const handleLoadStageGltfFiles = async (files: File[]) => {
    if (!onLoadNativeGltfFiles || files.length === 0) return;
    setGltfStageError(null);
    setGltfStageBusy(true);
    try {
      await onLoadNativeGltfFiles(files);
      sounds.playClick();
    } catch (err) {
      setGltfStageError((err as Error)?.message || 'Failed to load glTF/GLB asset.');
    } finally {
      setGltfStageBusy(false);
    }
  };

  const handlePickStageGltfFolder = async () => {
    setGltfStageError(null);
    const res = await pickLocalFolder();
    if (res.status === 'ok') {
      await handleLoadStageGltfFiles(res.files);
    } else if (res.status === 'restricted' || res.status === 'unsupported') {
      gltfStageFolderInputRef.current?.click();
    }
  };

  useLayoutEffect(() => {
    if (prevCollapsedRef.current !== isCollapsed) {
      setAnimMode(isCollapsed ? 'out' : 'in');
      prevCollapsedRef.current = isCollapsed;
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (persona === 'render' || persona === 'animate') {
      lastNonSettingsTabRef.current = 'tools';
      setActiveTab('tools');
    } else if (activeTab === 'export') {
      lastNonSettingsTabRef.current = 'tools';
      setActiveTab('tools');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona]);

  // Fast O(N) Uint32Array scan keyed ONLY on voxel data mutations (0ms cost during animation or shader edits)
  const voxelPaletteSignature = nodes
    .map(n => `${n.id}:${n.voxelVersion ?? 0}:${n.voxels.length}`)
    .join('|');

  const usedColorCounts = useMemo(() => {
    const counts = new Uint32Array(256);
    for (const node of nodes) {
      if (node.isController || node.voxels.length === 0) continue;
      const vox = node.voxels;
      for (let i = 0; i < vox.length; i++) {
        const c = vox[i];
        if (c > 0) counts[c]++;
      }
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voxelPaletteSignature]);

  const usedColorSlots = useMemo(() => {
    const slots: number[] = [];
    for (let i = 1; i < 256; i++) {
      if (usedColorCounts[i] > 0) slots.push(i);
    }
    return slots;
  }, [usedColorCounts]);

  // Reset pinned custom swatches when switching to a brand-new project/preset
  const currentRootId = nodes[0]?.id ?? null;
  useEffect(() => {
    if (prevProjectRootIdRef.current !== currentRootId) {
      prevProjectRootIdRef.current = currentRootId;
      if (usedColorSlots.length === 0) {
        setPinnedColorSlots([1, 7, 12, 52, 68, 17]);
      } else {
        setPinnedColorSlots([]);
      }
    } else if (usedColorSlots.length === 0 && pinnedColorSlots.length === 0) {
      setPinnedColorSlots([1, 7, 12, 52, 68, 17]);
    }
  }, [currentRootId, usedColorSlots.length, pinnedColorSlots.length]);

  const visiblePaletteSlots = useMemo(() => {
    const set = new Set<number>();
    usedColorSlots.forEach(s => set.add(s));
    pinnedColorSlots.forEach(s => {
      if (s >= 1 && s < 256) set.add(s);
    });
    if (activeColorIndex >= 1 && activeColorIndex < 256) {
      set.add(activeColorIndex);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [usedColorSlots, pinnedColorSlots, activeColorIndex]);

  const unusedVisibleSlots = useMemo(
    () => visiblePaletteSlots.filter(idx => usedColorCounts[idx] === 0),
    [visiblePaletteSlots, usedColorCounts]
  );

  const handleAddSceneColor = () => {
    const visibleSet = new Set(visiblePaletteSlots);
    let freeSlot = -1;
    for (let i = 1; i < 256; i++) {
      if (usedColorCounts[i] === 0 && !visibleSet.has(i)) {
        freeSlot = i;
        break;
      }
    }
    if (freeSlot === -1) return;

    const freshSwatches = [
      '#3b82f6',
      '#ef4444',
      '#10b981',
      '#f59e0b',
      '#8b5cf6',
      '#ec4899',
      '#06b6d4',
      '#f97316',
      '#84cc16',
      '#e2e8f0',
    ];
    const hex = freshSwatches[colorCycleIndexRef.current % freshSwatches.length];
    colorCycleIndexRef.current += 1;
    const rgb = hexToRgb(hex);

    onUpdatePaletteColor(freeSlot, {
      hex,
      r: rgb.r,
      g: rgb.g,
      b: rgb.b,
      a: 255,
      materialType: 'diffuse',
      roughness: 0.65,
      metalness: 0.0,
      emissive: 0.0,
      opacity: 1.0,
    });
    setPinnedColorSlots(prev => (prev.includes(freeSlot) ? prev : [...prev, freeSlot]));
    onSelectColor(freeSlot);
    pendingColorSlotRef.current = freeSlot;
    sounds.playClick();
    // Open native color picker synchronously within user click gesture
    if (activeColorPickerRef.current) {
      activeColorPickerRef.current.value = hex;
      activeColorPickerRef.current.click();
    }
  };

  const handleRemoveUnusedSlot = (slotIdx: number) => {
    if (usedColorCounts[slotIdx] > 0 || visiblePaletteSlots.length <= 1) return;
    setPinnedColorSlots(prev => prev.filter(s => s !== slotIdx));
    if (activeColorIndex === slotIdx) {
      const fallback = visiblePaletteSlots.find(s => s !== slotIdx);
      if (fallback !== undefined) onSelectColor(fallback);
    }
    sounds.playClick();
  };

  const handleCleanUnusedColors = () => {
    if (unusedVisibleSlots.length === 0) return;
    if (usedColorSlots.length > 0) {
      setPinnedColorSlots([]);
      if (usedColorCounts[activeColorIndex] === 0) {
        onSelectColor(usedColorSlots[0]);
      }
    } else {
      // Scene has no voxels yet: keep only the active swatch
      setPinnedColorSlots([activeColorIndex]);
    }
    sounds.playClick();
  };

  // Auto-generate subtle lighter & darker shade variations of activeColorIndex for instant Noise/Dither Mix
  const handleGenerateDitherShades = () => {
    const base = palette[activeColorIndex];
    if (!base) return;
    const visibleSet = new Set(visiblePaletteSlots);
    const allocated: number[] = [];
    for (let i = 1; i < 256 && allocated.length < 2; i++) {
      if (usedColorCounts[i] === 0 && !visibleSet.has(i)) {
        allocated.push(i);
        visibleSet.add(i);
      }
    }
    if (allocated.length === 0) return;

    const toHex = (r: number, g: number, b: number) =>
      `#${[r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

    const shiftColor = (factor: number) => {
      const r = factor > 0 ? base.r + (255 - base.r) * factor : base.r * (1 + factor);
      const g = factor > 0 ? base.g + (255 - base.g) * factor : base.g * (1 + factor);
      const b = factor > 0 ? base.b + (255 - base.b) * factor : base.b * (1 + factor);
      return {
        r: Math.max(0, Math.min(255, Math.round(r))),
        g: Math.max(0, Math.min(255, Math.round(g))),
        b: Math.max(0, Math.min(255, Math.round(b))),
        hex: toHex(r, g, b),
      };
    };

    const factors = [0.16, -0.18];
    const newSlots: number[] = [activeColorIndex];
    allocated.forEach((slotIdx, idx) => {
      const shifted = shiftColor(factors[idx]);
      onUpdatePaletteColor(slotIdx, {
        ...shifted,
        a: base.a ?? 255,
        materialType: resolveMaterialType(base),
        roughness: base.roughness ?? 0.65,
        metalness: base.metalness ?? 0,
        emissive: base.emissive ?? 0,
        opacity: base.opacity ?? 1,
      });
      newSlots.push(slotIdx);
    });

    setPinnedColorSlots(prev => {
      const next = new Set(prev);
      allocated.forEach(s => next.add(s));
      return Array.from(next);
    });
    onChangePaintSettings({
      noiseEnabled: true,
      noisePalette: newSlots,
    });
    sounds.playClick();
  };

  const toggleNoiseSwatch = (slotIdx: number) => {
    const cur = paintSettings.noisePalette.length > 0 ? paintSettings.noisePalette : [activeColorIndex];
    if (cur.includes(slotIdx)) {
      if (cur.length <= 1) return; // Always keep at least 1 swatch active
      const next = cur.filter(s => s !== slotIdx);
      onChangePaintSettings({ noisePalette: next });
      if (activeColorIndex === slotIdx) onSelectColor(next[0]);
    } else {
      onChangePaintSettings({ noisePalette: [...cur, slotIdx] });
      onSelectColor(slotIdx);
    }
    sounds.playClick();
  };

  const handleBackdropImageFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl) {
        onUpdateRenderSettings({ backdropMode: 'image', backdropImage: dataUrl });
        sounds.playClick();
      }
    };
    reader.readAsDataURL(file);
  };

  const activeColor = palette[activeColorIndex] || palette[1];
  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];
  const activeMaterialType = resolveMaterialType(activeColor);
  const activeColorVoxelCount = usedColorCounts[activeColorIndex] || 0;
  const exportDims = getRenderExportDimensions(
    renderSettings.aspectRatio || '16:9',
    renderSettings.resolutionPreset || '1080p'
  );

  const handleSoundToggle = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    sounds.enabled = next;
  };

  const applyMaterialPreset = (mType: VoxelMaterialType) => {
    if (mType === 'diffuse') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'diffuse',
        roughness: 0.72,
        metalness: 0.0,
        emissive: 0.0,
        opacity: 1.0,
        a: 255,
      });
    } else if (mType === 'metal') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'metal',
        roughness: 0.22,
        metalness: 0.9,
        emissive: 0.0,
        opacity: 1.0,
        a: 255,
      });
    } else if (mType === 'glass') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'glass',
        roughness: 0.05,
        metalness: 0.0,
        emissive: 0.0,
        opacity: 0.42,
        ior: 1.52,
        a: 107,
      });
    } else if (mType === 'water') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'water',
        roughness: 0.05,
        metalness: 0.0,
        emissive: 0.0,
        opacity: 0.65,
        ior: 1.33,
        a: 166,
      });
    } else if (mType === 'emissive') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'emissive',
        roughness: 0.3,
        metalness: 0.0,
        emissive: 0.85,
        opacity: 1.0,
        a: 255,
      });
    }
    sounds.playClick();
  };

  const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
  const gridPercent = isGridActive ? Math.round((renderSettings.edgeDarkness / 0.8) * 100) : 0;

  const toggleCollapse = (collapsed: boolean) => {
    if (onToggleCollapsed) {
      onToggleCollapsed(collapsed);
    } else {
      setInternalCollapsed(collapsed);
    }
    sounds.playClick();
  };

  const panelAnimClass =
    animMode === 'in'
      ? 'vb-panel-right-in'
      : animMode === 'out'
        ? 'vb-panel-right-out'
        : '';

  return (
    <aside className="absolute top-0 bottom-0 right-0 z-20 pointer-events-none text-xs text-zinc-300 select-none">
      {/* Persistent Color Picker used by "+ Add Color" from both Paint and Matter tabs */}
      <input
        ref={activeColorPickerRef}
        type="color"
        value={activeColor.hex}
        onChange={(e) => {
          const targetSlot = pendingColorSlotRef.current ?? activeColorIndex;
          const hex = e.target.value;
          const rgb = hexToRgb(hex);
          onUpdatePaletteColor(targetSlot, { hex, r: rgb.r, g: rgb.g, b: rgb.b });
        }}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
      {/* Collapsed Rail Overlay (bounces cleanly from right edge when collapsed) */}
      <div
        onClick={() => isCollapsed && toggleCollapse(false)}
        className={`absolute top-0 bottom-0 right-0 w-8 z-10 flex flex-col items-center py-2 bg-[#181a1f] border-l border-[#2a2e36] cursor-pointer ${
          isCollapsed
            ? `pointer-events-auto ${animMode === 'out' ? 'vb-rail-right-in' : ''}`
            : 'pointer-events-none opacity-0'
        }`}
        style={isCollapsed && animMode === 'out' ? { animationDelay: '120ms' } : undefined}
        title="Open Inspector"
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(false);
          }}
          className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-[#22252c] transition"
          title="Open Inspector"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="mt-3 text-[9px] font-mono uppercase tracking-[0.22em] text-zinc-500 [writing-mode:vertical-rl]">
          Inspector
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setActiveTab('settings');
            toggleCollapse(false);
          }}
          className={`mt-auto p-1.5 transition ${
            activeTab === 'settings'
              ? 'text-[#4da3ff] bg-[#253244]'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#22252c]'
          }`}
          title="Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Fixed-width GPU-Sliding Panel (zero width/layout reflow) */}
      <div
        aria-hidden={isCollapsed}
        className={`relative z-20 w-72 h-full bg-[#181a1f] border-l border-[#2a2e36] flex flex-col ${panelAnimClass} ${
          isCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
        style={
          animMode === 'none' && isCollapsed
            ? { transform: 'translate3d(288px, 0, 0)' }
            : undefined
        }
      >
        {/* Inspector Tab Bar: Render Mode (Stage | Light | Camera | Export) vs Edit/Paint/Animate (Tools | Parts | Matter | Light) */}
        <div className="h-9 px-2 border-b border-[#2a2e36] flex items-center justify-between bg-[#14161a] shrink-0">
          {persona === 'render' ? (
            <div className="flex items-center bg-[#121418] border border-[#2a2e36]">
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'tools';
                  setActiveTab('tools');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] whitespace-nowrap transition-colors ${
                  activeTab === 'tools'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Render Engine, Native glTF Stage, Floor, Pedestal & Backdrop"
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>Stage</span>
              </button>
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'light';
                  setActiveTab('light');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] whitespace-nowrap transition-colors ${
                  activeTab === 'light'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Studio Lighting Rigs, Sun, Atmosphere & FX"
              >
                <SunMedium className="w-3 h-3 shrink-0" />
                <span>Light</span>
              </button>
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'camera';
                  setActiveTab('camera');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] whitespace-nowrap transition-colors ${
                  activeTab === 'camera'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Frame, Resolution, FOV, Exposure, Bloom, Focus & Tilt-Shift, Depth of Field"
              >
                <Camera className="w-3 h-3 shrink-0" />
                <span>Camera</span>
              </button>
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'export';
                  setActiveTab('export');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'export'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="PNG Still, 360° VR Panorama, Video Turntable & Camera Path Movie"
              >
                <Video className="w-3 h-3 shrink-0" />
                <span>Export</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center bg-[#121418] border border-[#2a2e36]">
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'tools';
                  setActiveTab('tools');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] whitespace-nowrap transition-colors ${
                  activeTab === 'tools'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Active Workspace Tool Settings"
              >
                <Wrench className="w-3 h-3 shrink-0" />
                <span>Tools</span>
              </button>
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'parts';
                  setActiveTab('parts');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] whitespace-nowrap transition-colors ${
                  activeTab === 'parts'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Parts Library (3D Thumbnail Previews)"
              >
                <LayoutGrid className="w-3 h-3 shrink-0" />
                <span>Parts</span>
              </button>
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'matter';
                  setActiveTab('matter');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] whitespace-nowrap transition-colors ${
                  activeTab === 'matter'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Scene Color Palette & Physical PBR Materials"
              >
                <Droplets className="w-3 h-3 shrink-0" />
                <span>Matter</span>
              </button>
              <button
                onClick={() => {
                  lastNonSettingsTabRef.current = 'light';
                  setActiveTab('light');
                }}
                className={`flex items-center space-x-1 px-1.5 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'light'
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Studio Lighting Rigs, Sun, Atmosphere & FX"
              >
                <SunMedium className="w-3 h-3 shrink-0" />
                <span>Light</span>
              </button>
            </div>
          )}

          <div className="flex items-center">
            <button
              onClick={() => toggleCollapse(true)}
              className="p-1 text-zinc-500 hover:text-zinc-200 transition"
              title="Collapse Inspector"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        {/* ================= TAB 0: PARTS LIBRARY (VoxEdit-style 3D Thumbnails) ================= */}
        {activeTab === 'parts' && (
          <div className="space-y-4">
            <PartsLibraryView
              nodes={nodes}
              activeNodeId={activeNodeId}
              isolatedNodeId={isolatedNodeId}
              palette={palette}
              onSelectNode={(id) => onSelectNode?.(id)}
              onSoloEditNode={(id) => {
                const wasAlreadySolo = isolatedNodeId === id;
                onSoloEditNode?.(id);
                if (!wasAlreadySolo) {
                  lastNonSettingsTabRef.current = 'tools';
                  setActiveTab('tools');
                }
              }}
              onDuplicateNode={(id) => onDuplicateNode?.(id)}
              onMirrorDuplicateNode={(id) => onMirrorDuplicateNode?.(id)}
              onDuplicateLinkedNode={onDuplicateLinkedNode}
              onToggleNodeVisibility={(id) => onToggleNodeVisibility?.(id)}
              onDeleteNode={(id) => onDeleteNode?.(id)}
              onAddPart={() => onAddRootNode?.()}
              onRenameNode={onRenameNode}
            />
            {onChangeWorldSettings &&
              onOpenImportIntoScene &&
              onGroundActiveNode &&
              onSnapActiveToNeighbor &&
              onArrayClone &&
              onGroupSceneBlocks &&
              onSmartMergeBlocks &&
              onAutoSplitActiveNode && (
                <div className="pt-3 border-t border-[#2a2e36]">
                  <WorldBuilderPanel
                    nodes={nodes}
                    activeNodeId={activeNodeId}
                    worldSettings={worldSettings}
                    onChangeWorldSettings={onChangeWorldSettings}
                    onOpenImportIntoScene={onOpenImportIntoScene}
                    onDropKitbashAsset={onDropKitbashAsset}
                    onGenerateProceduralAsset={onGenerateProceduralAsset}
                    onGroundActiveNode={onGroundActiveNode}
                    onSnapActiveToNeighbor={onSnapActiveToNeighbor}
                    onArrayClone={onArrayClone}
                    onGroupSceneBlocks={onGroupSceneBlocks}
                    onSmartMergeBlocks={onSmartMergeBlocks}
                    onAutoSplitActiveNode={onAutoSplitActiveNode}
                    feedback={worldFeedback}
                  />
                </div>
              )}
          </div>
        )}

        {/* ================= TAB 1: TOOLS (Mode-Context Only, Zero Duplication) ================= */}
        {activeTab === 'tools' && (
          <>
            {persona === 'edit' && (
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                      Voxel Sculpting
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowEditShortcuts(s => !s);
                        sounds.playClick();
                      }}
                      className={`p-0.5 transition ${
                        showEditShortcuts ? 'text-[#4da3ff]' : 'text-zinc-500 hover:text-zinc-200'
                      }`}
                      title="Controls & Shortcuts"
                      aria-label="Controls & Shortcuts"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { id: 'brush' as EditTool, label: 'Voxel', key: 'B', icon: <Paintbrush className="w-3.5 h-3.5" /> },
                      { id: 'terrain' as EditTool, label: 'Terrain', key: 'T', icon: <Mountain className="w-3.5 h-3.5" /> },
                      { id: 'box' as EditTool, label: 'Box', key: 'R', icon: <Box className="w-3.5 h-3.5" /> },
                      { id: 'sphere' as EditTool, label: 'Sphere', key: 'S', icon: <Circle className="w-3.5 h-3.5" /> },
                      { id: 'line' as EditTool, label: 'Line', key: 'L', icon: <Slash className="w-3.5 h-3.5" /> },
                      { id: 'extrude' as EditTool, label: 'Face', key: 'X', icon: <Maximize2 className="w-3.5 h-3.5" /> },
                    ].map(tool => (
                      <button
                        key={tool.id}
                        onClick={() => {
                          onSelectEditTool(tool.id);
                          sounds.playClick();
                        }}
                        className={`flex flex-col items-center justify-center py-1.5 border transition-colors ${
                          editTool === tool.id
                            ? 'bg-[#253244] border-[#4da3ff] text-white'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200 hover:border-[#3c424e]'
                        }`}
                        title={`${tool.label} (${tool.key})`}
                      >
                        {tool.icon}
                        <span className="text-[9px] mt-1">{tool.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Box / Rectangle Tool Controls (MagicaVoxel-style Drag or Fixed Stamp) */}
                {editTool === 'box' && (
                  <div className="space-y-2.5 pt-2 border-t border-[#2a2e36]">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                        {boxSettings.shape === 'rectangle' ? 'Rectangle (1 vx)' : 'Box (3D)'}
                      </span>
                      <span className="text-[10px] font-mono text-[#4da3ff]">
                        {boxSettings.mode === 'stamp'
                          ? boxSettings.shape === 'rectangle'
                            ? `${boxSettings.width}×1×${boxSettings.depth}`
                            : `${boxSettings.width}×${boxSettings.height}×${boxSettings.depth}`
                          : boxSettings.shape === 'rectangle'
                            ? 'Flat Drag'
                            : 'Drag W×D → H'}
                      </span>
                    </div>

                    {/* Shape: 3D Box vs 2D Rectangle (1 Voxel Height) */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'box', label: '3D Box' },
                        { id: 'rectangle', label: 'Rectangle (1 vx)' },
                      ] as { id: 'box' | 'rectangle'; label: string }[]).map(s => (
                        <button
                          key={s.id}
                          onClick={() => {
                            onChangeBoxSettings({ shape: s.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            boxSettings.shape === s.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>

                    {/* Placement Mode: Interactive Drag (MagicaVoxel) vs Fixed Stamp */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'drag', label: 'Interactive Drag' },
                        { id: 'stamp', label: 'Fixed Stamp' },
                      ] as { id: 'drag' | 'stamp'; label: string }[]).map(m => (
                        <button
                          key={m.id}
                          onClick={() => {
                            onChangeBoxSettings({ mode: m.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            boxSettings.mode === m.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Action: Add / Carve */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'add', label: 'Add' },
                        { id: 'carve', label: 'Carve' },
                      ] as { id: PrimitiveAction; label: string }[]).map(a => (
                        <button
                          key={a.id}
                          onClick={() => {
                            onChangeBoxSettings({ action: a.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            boxSettings.action === a.id
                              ? a.id === 'carve'
                                ? 'bg-[#3b1f24] text-[#f87171] font-semibold'
                                : 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>

                    {/* Fill Style: Filled vs Not Filled (1 Voxel Border / Shell) */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      <button
                        onClick={() => {
                          onChangeBoxSettings({ hollow: false });
                          sounds.playClick();
                        }}
                        className={`py-1 border-r border-[#2a2e36] transition-colors ${
                          !boxSettings.hollow
                            ? 'bg-[#253244] text-white font-semibold'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                        title="Solid filled interior"
                      >
                        Filled
                      </button>
                      <button
                        onClick={() => {
                          onChangeBoxSettings({ hollow: true });
                          sounds.playClick();
                        }}
                        className={`py-1 transition-colors ${
                          boxSettings.hollow
                            ? 'bg-[#253244] text-white font-semibold'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                        title={
                          boxSettings.shape === 'rectangle'
                            ? '1-voxel wide outline border only (not filled)'
                            : '1-voxel thick hollow walls only (not filled)'
                        }
                      >
                        Not Filled (1 vx)
                      </button>
                    </div>

                    {boxSettings.mode === 'drag' && (
                      <p className="text-[10px] leading-snug text-zinc-400 bg-[#121418] border border-[#242830] px-2 py-1.5">
                        {boxSettings.shape === 'rectangle'
                          ? 'Click & drag on any face to draw a flat 1-voxel rectangle. Release to place.'
                          : 'Drag width & depth first, release to pull height up/down, then click to place. Hold Shift for a 1-drag cube.'}
                      </p>
                    )}

                    {boxSettings.mode === 'stamp' && (
                      <>
                        {/* Quick Size Presets */}
                        <div className="space-y-1">
                          <span className="text-[10px] text-zinc-500 block">Quick Size</span>
                          <div className="grid grid-cols-5 gap-1">
                            {[3, 5, 7, 12, 24].map(sz => {
                              const isExact =
                                boxSettings.width === sz &&
                                (boxSettings.shape === 'rectangle' || boxSettings.height === sz) &&
                                boxSettings.depth === sz;
                              return (
                                <button
                                  key={sz}
                                  onClick={() => {
                                    onChangeBoxSettings({ width: sz, height: sz, depth: sz });
                                    sounds.playClick();
                                  }}
                                  className={`py-1 text-[10px] font-mono border transition-colors ${
                                    isExact
                                      ? 'bg-[#253244] border-[#4da3ff] text-white'
                                      : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {boxSettings.shape === 'rectangle' ? `${sz}²` : `${sz}³`}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Width (X) */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-zinc-400">Width (X)</span>
                            <span className="font-mono text-zinc-200">
                              {boxSettings.width} vx
                              {(() => {
                                const vpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
                                return vpm ? <span className="text-zinc-500"> ({formatMetricCompact(boxSettings.width, vpm)})</span> : null;
                              })()}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="64"
                            step="1"
                            value={boxSettings.width}
                            onChange={(e) => onChangeBoxSettings({ width: parseInt(e.target.value, 10) })}
                            className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                          />
                        </div>

                        {/* Height (Y) - only for 3D Box */}
                        {boxSettings.shape === 'box' && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-zinc-400">Height (Y)</span>
                              <span className="font-mono text-zinc-200">
                                {boxSettings.height} vx
                                {(() => {
                                  const vpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
                                  return vpm ? <span className="text-zinc-500"> ({formatMetricCompact(boxSettings.height, vpm)})</span> : null;
                                })()}
                              </span>
                            </div>
                            <input
                              type="range"
                              min="1"
                              max="64"
                              step="1"
                              value={boxSettings.height}
                              onChange={(e) => onChangeBoxSettings({ height: parseInt(e.target.value, 10) })}
                              className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                            />
                          </div>
                        )}

                        {/* Depth (Z) */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-zinc-400">Depth (Z)</span>
                            <span className="font-mono text-zinc-200">
                              {boxSettings.depth} vx
                              {(() => {
                                const vpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
                                return vpm ? <span className="text-zinc-500"> ({formatMetricCompact(boxSettings.depth, vpm)})</span> : null;
                              })()}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="64"
                            step="1"
                            value={boxSettings.depth}
                            onChange={(e) => onChangeBoxSettings({ depth: parseInt(e.target.value, 10) })}
                            className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                          />
                        </div>
                      </>
                    )}

                  </div>
                )}

                {/* Sphere / Circle Tool Controls (MagicaVoxel-style Drag or Fixed Stamp) */}
                {editTool === 'sphere' && (
                  <div className="space-y-2.5 pt-2 border-t border-[#2a2e36]">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                        {sphereSettings.shape === 'circle' ? 'Circle (1 vx)' : 'Sphere (3D)'}
                      </span>
                      <span className="text-[10px] font-mono text-[#4da3ff]">
                        {sphereSettings.mode === 'stamp'
                          ? `Ø ${sphereSettings.diameter} vx`
                          : sphereSettings.shape === 'circle'
                            ? 'Flat Drag'
                            : sphereSettings.freeHeight
                              ? 'Drag W×D → H'
                              : '1-Drag Grow'}
                      </span>
                    </div>

                    {/* Shape: 3D Sphere vs 2D Circle (1 Voxel Height) */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'sphere', label: '3D Sphere' },
                        { id: 'circle', label: 'Circle (1 vx)' },
                      ] as { id: 'sphere' | 'circle'; label: string }[]).map(s => (
                        <button
                          key={s.id}
                          onClick={() => {
                            onChangeSphereSettings({ shape: s.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            sphereSettings.shape === s.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>

                    {/* Placement Mode: Interactive Drag (MagicaVoxel) vs Fixed Stamp */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'drag', label: 'Interactive Drag' },
                        { id: 'stamp', label: 'Fixed Stamp' },
                      ] as { id: 'drag' | 'stamp'; label: string }[]).map(m => (
                        <button
                          key={m.id}
                          onClick={() => {
                            onChangeSphereSettings({ mode: m.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            sphereSettings.mode === m.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Action: Add / Carve */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'add', label: 'Add' },
                        { id: 'carve', label: 'Carve' },
                      ] as { id: PrimitiveAction; label: string }[]).map(a => (
                        <button
                          key={a.id}
                          onClick={() => {
                            onChangeSphereSettings({ action: a.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            sphereSettings.action === a.id
                              ? a.id === 'carve'
                                ? 'bg-[#3b1f24] text-[#f87171] font-semibold'
                                : 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>

                    {/* Fill Style: Filled vs Not Filled (1 Voxel Ring / Shell) */}
                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      <button
                        onClick={() => {
                          onChangeSphereSettings({ hollow: false });
                          sounds.playClick();
                        }}
                        className={`py-1 border-r border-[#2a2e36] transition-colors ${
                          !sphereSettings.hollow
                            ? 'bg-[#253244] text-white font-semibold'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                        title="Solid filled interior"
                      >
                        Filled
                      </button>
                      <button
                        onClick={() => {
                          onChangeSphereSettings({ hollow: true });
                          sounds.playClick();
                        }}
                        className={`py-1 transition-colors ${
                          sphereSettings.hollow
                            ? 'bg-[#253244] text-white font-semibold'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                        title={
                          sphereSettings.shape === 'circle'
                            ? '1-voxel wide ring outline only (not filled)'
                            : '1-voxel thick hollow sphere shell only (not filled)'
                        }
                      >
                        Not Filled (1 vx)
                      </button>
                    </div>

                    {/* 3D Sphere Drag Style: Uniform 1-Drag vs 2-Step Free Height (Ellipsoid) */}
                    {sphereSettings.mode === 'drag' && sphereSettings.shape === 'sphere' && (
                      <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                        <button
                          onClick={() => {
                            onChangeSphereSettings({ freeHeight: false });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r border-[#2a2e36] transition-colors ${
                            !sphereSettings.freeHeight
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          Perfect Sphere
                        </button>
                        <button
                          onClick={() => {
                            onChangeSphereSettings({ freeHeight: true });
                            sounds.playClick();
                          }}
                          className={`py-1 transition-colors ${
                            sphereSettings.freeHeight
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          Pull Height (2-Step)
                        </button>
                      </div>
                    )}

                    {sphereSettings.mode === 'drag' && (
                      <p className="text-[10px] leading-snug text-zinc-400 bg-[#121418] border border-[#242830] px-2 py-1.5">
                        {sphereSettings.shape === 'circle'
                          ? 'Click & drag from 1 voxel to grow a flat 1-voxel circle (Shift = free ellipse).'
                          : sphereSettings.freeHeight
                            ? 'Drag width & depth first, release to pull height up/down, then click to place.'
                            : 'Click & drag out from 1 voxel to grow a 3D sphere in all directions. Release to place (Shift = 2-step height).'}
                      </p>
                    )}

                    {sphereSettings.mode === 'stamp' && (
                      <>
                        {/* Quick Diameter Presets */}
                        <div className="space-y-1">
                          <span className="text-[10px] text-zinc-500 block">Quick Diameter</span>
                          <div className="grid grid-cols-6 gap-1">
                            {[3, 5, 7, 11, 17, 25].map(diam => (
                              <button
                                key={diam}
                                onClick={() => {
                                  onChangeSphereSettings({ diameter: diam });
                                  sounds.playClick();
                                }}
                                className={`py-1 text-[10px] font-mono border transition-colors ${
                                  sphereSettings.diameter === diam
                                    ? 'bg-[#253244] border-[#4da3ff] text-white'
                                    : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                {diam}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Diameter Slider */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-zinc-400">Diameter</span>
                            <span className="font-mono text-zinc-200">
                              {sphereSettings.diameter} vx
                              {(() => {
                                const vpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
                                return vpm ? <span className="text-zinc-500"> ({formatMetricCompact(sphereSettings.diameter, vpm)})</span> : null;
                              })()}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="1"
                            max="64"
                            step="1"
                            value={sphereSettings.diameter}
                            onChange={(e) => onChangeSphereSettings({ diameter: parseInt(e.target.value, 10) })}
                            className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                          />
                        </div>
                      </>
                    )}

                  </div>
                )}

                {/* Terrain Sculpt Controls (shown only when Terrain tool is active) */}
                {editTool === 'terrain' && (
                  <div className="space-y-2.5 pt-2 border-t border-[#2a2e36]">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Terrain Sculpt
                      </span>
                      <span className="text-[10px] font-mono text-[#4da3ff]">
                        Click &amp; Drag
                      </span>
                    </div>

                    {/* Action: Raise / Carve / Flatten */}
                    <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'raise', label: 'Raise' },
                        { id: 'carve', label: 'Carve' },
                        { id: 'flatten', label: 'Flatten' },
                      ] as { id: TerrainMode; label: string }[]).map(m => (
                        <button
                          key={m.id}
                          onClick={() => {
                            onChangeTerrainSettings({ mode: m.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            terrainSettings.mode === m.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Falloff Shape: Peak / Dome / Plateau */}
                    <div className="space-y-1">
                      <span className="text-[10px] text-zinc-500 block">Profile</span>
                      <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px]">
                        {([
                          { id: 'peak', label: 'Peak' },
                          { id: 'dome', label: 'Dome' },
                          { id: 'plateau', label: 'Plateau' },
                        ] as { id: TerrainFalloff; label: string }[]).map(f => (
                          <button
                            key={f.id}
                            onClick={() => {
                              onChangeTerrainSettings({ falloff: f.id });
                              sounds.playClick();
                            }}
                            className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                              terrainSettings.falloff === f.id
                                ? 'bg-[#253244] text-white font-semibold'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Radius */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Radius</span>
                        <span className="font-mono text-zinc-200">{terrainSettings.radius} vx</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="10"
                        step="1"
                        value={terrainSettings.radius}
                        onChange={(e) => onChangeTerrainSettings({ radius: parseInt(e.target.value, 10) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    {/* Step Height */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Step Height</span>
                        <span className="font-mono text-zinc-200">{terrainSettings.height} vx</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="8"
                        step="1"
                        value={terrainSettings.height}
                        onChange={(e) => onChangeTerrainSettings({ height: parseInt(e.target.value, 10) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    {/* Surface Roughness */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Roughness</span>
                        <span className="font-mono text-zinc-200">{terrainSettings.roughness}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={terrainSettings.roughness}
                        onChange={(e) => onChangeTerrainSettings({ roughness: parseInt(e.target.value, 10) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {/* 3D Selection Tools Strip (Box / Magic Wand / Color) */}
                <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                      3D Selection
                    </span>
                    {selectionCount > 0 ? (
                      <div className="flex items-center space-x-1.5">
                        <span className="text-[10px] font-mono text-sky-400 font-semibold">
                          {selectionCount.toLocaleString()} vx
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectionAction('clear')}
                          className="text-[9px] font-mono text-zinc-400 hover:text-zinc-100 px-1 py-0.5 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] transition"
                          title="Clear Selection (Esc)"
                        >
                          Clear
                        </button>
                      </div>
                    ) : (
                      <span className="text-[9px] font-mono text-zinc-600">Shift+Add · Alt-Sub</span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: 'box' as SelectionMode, label: 'Box Sel', key: 'V', icon: <BoxSelect className="w-3.5 h-3.5" /> },
                      { id: 'wand' as SelectionMode, label: 'Wand', key: 'G', icon: <Wand2 className="w-3.5 h-3.5" /> },
                      { id: 'color' as SelectionMode, label: 'Color', key: 'C', icon: <Palette className="w-3.5 h-3.5" /> },
                    ]).map(item => {
                      const active = editTool === 'select' && selectionMode === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onSelectSelectionMode(item.id);
                            sounds.playClick();
                          }}
                          className={`flex flex-col items-center justify-center py-1.5 border transition-colors ${
                            active
                              ? 'bg-[#1a2e42] border-sky-400 text-sky-200'
                              : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200 hover:border-[#3c424e]'
                          }`}
                          title={`${item.label} (${item.key})`}
                        >
                          {item.icon}
                          <span className="text-[9px] mt-1">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selection Actions & 3D Nudge (shown when Select tool active or voxels selected) */}
                  {(editTool === 'select' || selectionCount > 0 || hasClipboard) && (
                    <div className="space-y-1.5 pt-1">
                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectionAction('all')}
                          className="py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#3c424e] transition"
                          title="Select All Voxels in Active Node (Ctrl+A)"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectionAction('invert')}
                          disabled={selectionCount === 0}
                          className="py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#3c424e] disabled:opacity-35 disabled:cursor-not-allowed transition"
                          title="Invert Selection"
                        >
                          Invert
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectionAction('fill')}
                          disabled={selectionCount === 0}
                          className="py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#3c424e] disabled:opacity-35 disabled:cursor-not-allowed transition"
                          title="Fill Selected Voxels with Active Color"
                        >
                          Fill
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectionAction('delete')}
                          disabled={selectionCount === 0}
                          className="py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-red-400 hover:text-red-200 hover:border-red-500/60 disabled:opacity-35 disabled:cursor-not-allowed transition"
                          title="Delete Selected Voxels (Del)"
                        >
                          Del
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectionAction('copy')}
                          disabled={selectionCount === 0}
                          className="flex items-center justify-center space-x-1 py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#3c424e] disabled:opacity-35 disabled:cursor-not-allowed transition"
                          title="Copy Selection (Ctrl+C)"
                        >
                          <Copy className="w-2.5 h-2.5" />
                          <span>Copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectionAction('cut')}
                          disabled={selectionCount === 0}
                          className="flex items-center justify-center space-x-1 py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#3c424e] disabled:opacity-35 disabled:cursor-not-allowed transition"
                          title="Cut Selection (Ctrl+X)"
                        >
                          <Scissors className="w-2.5 h-2.5" />
                          <span>Cut</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectionAction('paste')}
                          disabled={!hasClipboard}
                          className="flex items-center justify-center space-x-1 py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#3c424e] disabled:opacity-35 disabled:cursor-not-allowed transition"
                          title="Paste Clipboard (Ctrl+V)"
                        >
                          <ClipboardPaste className="w-2.5 h-2.5" />
                          <span>Paste</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectionAction('duplicate')}
                          disabled={selectionCount === 0}
                          className="py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#3c424e] disabled:opacity-35 disabled:cursor-not-allowed transition"
                          title="Duplicate Selection (Ctrl+D)"
                        >
                          Dup
                        </button>
                      </div>

                      {selectionCount > 0 && (
                        <div className="space-y-1 pt-0.5">
                          <div className="flex items-center justify-between text-[9px] text-zinc-500">
                            <span>Move Selection (1 vx)</span>
                            <span className="font-mono">Arrows / Shift+↑↓</span>
                          </div>
                          <div className="grid grid-cols-6 gap-1">
                            {([
                              { label: '-X', d: [-1, 0, 0] as [number, number, number] },
                              { label: '+X', d: [1, 0, 0] as [number, number, number] },
                              { label: '-Y', d: [0, -1, 0] as [number, number, number] },
                              { label: '+Y', d: [0, 1, 0] as [number, number, number] },
                              { label: '-Z', d: [0, 0, -1] as [number, number, number] },
                              { label: '+Z', d: [0, 0, 1] as [number, number, number] },
                            ]).map(btn => (
                              <button
                                key={btn.label}
                                type="button"
                                onClick={() => onNudgeSelection(btn.d[0], btn.d[1], btn.d[2])}
                                className="py-1 text-[9px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-sky-300 hover:border-sky-400/60 transition"
                              >
                                {btn.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Volume Tools (MagicaVoxel-style 1-Click Node / Selection Transforms) */}
                <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                      Volume Tools
                    </span>
                    <span className={`text-[9px] font-mono ${selectionCount > 0 ? 'text-sky-400' : 'text-zinc-500'}`}>
                      {selectionCount > 0 ? 'SELECTION' : 'ACTIVE NODE'}
                    </span>
                  </div>

                  {/* Rotate 90° & Flip rows */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center space-x-1 text-[10px] text-zinc-400 shrink-0 w-16">
                        <RotateCw className="w-3 h-3 text-zinc-500" />
                        <span>Rot 90°</span>
                      </span>
                      <div className="grid grid-cols-3 gap-1 flex-1">
                        {(['X', 'Y', 'Z'] as const).map(ax => (
                          <button
                            key={`rot-${ax}`}
                            type="button"
                            onClick={() => onVolumeOperation(`rotate${ax}` as VolumeOpType)}
                            className="py-1 text-[10px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#4da3ff] transition"
                            title={`Rotate 90° around ${ax} Axis`}
                          >
                            {ax}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center space-x-1 text-[10px] text-zinc-400 shrink-0 w-16">
                        <FlipHorizontal2 className="w-3 h-3 text-zinc-500" />
                        <span>Flip</span>
                      </span>
                      <div className="grid grid-cols-3 gap-1 flex-1">
                        {(['X', 'Y', 'Z'] as const).map(ax => (
                          <button
                            key={`flip-${ax}`}
                            type="button"
                            onClick={() => onVolumeOperation(`flip${ax}` as VolumeOpType)}
                            className="py-1 text-[10px] font-mono bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#4da3ff] transition"
                            title={`Mirror / Flip along ${ax} Axis`}
                          >
                            {ax}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Hollow, Crop, Scale 2x, Scale 0.5x */}
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onVolumeOperation('hollow')}
                      className="flex items-center justify-center space-x-1.5 py-1.5 text-[10px] bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#4da3ff] transition"
                      title="Remove enclosed interior voxels to save triangles"
                    >
                      <SquareDashed className="w-3 h-3 text-zinc-400" />
                      <span>Hollow</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onVolumeOperation('crop')}
                      className="flex items-center justify-center space-x-1.5 py-1.5 text-[10px] bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#4da3ff] transition"
                      title="Auto-trim empty padding tightly around voxels (keeps world position & snaps out-of-bounds pivot)"
                    >
                      <Crop className="w-3 h-3 text-zinc-400" />
                      <span>Fit Bounds</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onVolumeOperation('scale2x')}
                      className="flex items-center justify-center space-x-1.5 py-1.5 text-[10px] bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#4da3ff] transition"
                      title="Double voxel resolution (2×) for detail pass"
                    >
                      <Expand className="w-3 h-3 text-zinc-400" />
                      <span>Scale 2×</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onVolumeOperation('scaleHalf')}
                      className="flex items-center justify-center space-x-1.5 py-1.5 text-[10px] bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#4da3ff] transition"
                      title="Halve voxel resolution (½×) for blockout"
                    >
                      <Shrink className="w-3 h-3 text-zinc-400" />
                      <span>Scale ½×</span>
                    </button>
                  </div>

                  {/* MV-4: 2-Node CSG Boolean Operations */}
                  {onBooleanOperation && (() => {
                    const eligiblePartners = nodes.filter(
                      n => n.id !== activeNodeId && !n.isController
                    );
                    const resolvedPartnerId = eligiblePartners.some(n => n.id === booleanPartnerId)
                      ? booleanPartnerId
                      : (eligiblePartners[0]?.id ?? '');
                    return (
                      <div className="pt-2 border-t border-[#232730] space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center space-x-1 text-[10px] text-zinc-400">
                            <Combine className="w-3 h-3 text-zinc-500" />
                            <span>Node Boolean (CSG)</span>
                          </span>
                          <span className="font-mono text-[9px] text-zinc-500">
                            {eligiblePartners.length} {eligiblePartners.length === 1 ? 'node' : 'nodes'}
                          </span>
                        </div>
                        {eligiblePartners.length > 0 ? (
                          <>
                            <select
                              value={resolvedPartnerId}
                              onChange={(e) => setBooleanPartnerId(e.target.value)}
                              className="w-full bg-[#121418] border border-[#2a2e36] text-[10px] font-mono text-zinc-200 px-1.5 py-1 outline-none focus:border-[#4da3ff]"
                              title="Select second node to combine with active node"
                            >
                              {eligiblePartners.map(p => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                            <div className="grid grid-cols-3 gap-1">
                              {([
                                { op: 'union', label: 'Union', title: 'Merge partner voxels into active node' },
                                { op: 'subtract', label: 'Subtract', title: 'Carve partner voxels out of active node' },
                                { op: 'intersect', label: 'Intersect', title: 'Keep only overlapping voxels' },
                              ] as { op: NodeBooleanOp; label: string; title: string }[]).map(item => (
                                <button
                                  key={item.op}
                                  type="button"
                                  disabled={!resolvedPartnerId}
                                  onClick={() => {
                                    if (!resolvedPartnerId) return;
                                    onBooleanOperation(resolvedPartnerId, item.op);
                                    sounds.playClick();
                                  }}
                                  className="py-1 text-[10px] font-medium bg-[#121418] border border-[#2a2e36] text-zinc-300 hover:text-white hover:border-[#4da3ff] transition"
                                  title={item.title}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          </>
                        ) : (
                          <div className="text-[10px] text-zinc-500 font-mono bg-[#121418] border border-[#232730] px-2 py-1">
                            Add a 2nd voxel node in Scene Tree
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {volumeFeedback && (
                    <div className="px-2 py-1 bg-[#121a24] border border-[#4da3ff]/40 text-[10px] font-mono text-sky-300 text-center">
                      {volumeFeedback}
                    </div>
                  )}
                </div>

                {/* MV-5: 3D Pattern / Stamp Brush */}
                {onCaptureStamp && (
                  <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                        <Stamp className="w-3 h-3 text-zinc-500" />
                        <span>3D Pattern Stamp</span>
                      </span>
                      {editTool === 'stamp' && (
                        <button
                          type="button"
                          onClick={() => {
                            onRotateStamp?.();
                            sounds.playTick();
                          }}
                          className="px-1.5 py-0.5 bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[9px] font-mono text-sky-300 transition"
                          title="Rotate Stamp 90° Y (R)"
                        >
                          Rot {(stampRotation % 4) * 90}° (R)
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        disabled={selectionCount === 0}
                        onClick={() => {
                          onCaptureStamp('selection');
                          sounds.playClick();
                        }}
                        className="py-1 text-[10px] bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-zinc-200 disabled:opacity-35 disabled:cursor-not-allowed transition"
                        title="Save active 3D Selection as a reusable 3D Stamp"
                      >
                        + From Selection
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onCaptureStamp('node');
                          sounds.playClick();
                        }}
                        className="py-1 text-[10px] bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-zinc-200 transition"
                        title="Save active node voxels as a reusable 3D Stamp"
                      >
                        + From Node
                      </button>
                    </div>

                    {stamps.length > 0 && (
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                        {stamps.map(st => {
                          const isActive = editTool === 'stamp' && activeStampId === st.id;
                          return (
                            <div
                              key={st.id}
                              onClick={() => {
                                onSelectStamp?.(st.id);
                                onSelectEditTool('stamp');
                                sounds.playClick();
                              }}
                              className={`flex items-center justify-between px-2 py-1 border cursor-pointer transition ${
                                isActive
                                  ? 'bg-[#253244] border-[#4da3ff] text-white'
                                  : 'bg-[#121418] border-[#2a2e36] text-zinc-300 hover:border-[#3c424e]'
                              }`}
                            >
                              <div className="flex items-center space-x-1.5 min-w-0">
                                <Stamp className={`w-3 h-3 shrink-0 ${isActive ? 'text-[#4da3ff]' : 'text-zinc-500'}`} />
                                <span className="text-[10px] truncate">{st.name}</span>
                              </div>
                              <div className="flex items-center space-x-1.5 shrink-0">
                                <span className="font-mono text-[9px] text-zinc-500">
                                  {st.size[0]}×{st.size[1]}×{st.size[2]}
                                </span>
                                {onDeleteStamp && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteStamp(st.id);
                                      sounds.playClick();
                                    }}
                                    className="text-zinc-500 hover:text-red-400 transition"
                                    title="Remove Stamp"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* MV-6: 2D Slice / Layer Editing */}
                {onChangeSliceSettings && activeNode && !activeNode.isController && (() => {
                  const maxAxisIdx =
                    sliceSettings.axis === 'x'
                      ? Math.max(0, activeNode.size[0] - 1)
                      : sliceSettings.axis === 'y'
                        ? Math.max(0, activeNode.size[1] - 1)
                        : sliceSettings.axis === 'z'
                          ? Math.max(0, activeNode.size[2] - 1)
                          : 0;
                  const clampedLayer = Math.max(0, Math.min(maxAxisIdx, sliceSettings.layer));
                  return (
                    <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                          <Layers className="w-3 h-3 text-cyan-400" />
                          <span>2D Slice / Layer</span>
                        </span>
                        {sliceSettings.axis !== 'off' && (
                          <span className="font-mono text-[10px] text-cyan-300 font-semibold">
                            {sliceSettings.axis.toUpperCase()} ≤ {clampedLayer}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {(['off', 'x', 'y', 'z'] as SliceAxis[]).map(ax => {
                          const isActive = sliceSettings.axis === ax;
                          return (
                            <button
                              key={ax}
                              type="button"
                              onClick={() => {
                                if (ax === 'off') {
                                  onChangeSliceSettings({ axis: 'off' });
                                } else {
                                  const dim =
                                    ax === 'x'
                                      ? activeNode.size[0]
                                      : ax === 'y'
                                        ? activeNode.size[1]
                                        : activeNode.size[2];
                                  onChangeSliceSettings({
                                    axis: ax,
                                    layer: Math.max(0, Math.floor((dim - 1) * 0.5)),
                                  });
                                }
                                sounds.playClick();
                              }}
                              className={`py-1 text-[10px] font-mono uppercase border transition ${
                                isActive
                                  ? ax === 'off'
                                    ? 'bg-[#253244] border-[#4da3ff] text-zinc-100'
                                    : 'bg-cyan-950/70 border-cyan-400 text-cyan-300 font-semibold'
                                  : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {ax}
                            </button>
                          );
                        })}
                      </div>

                      {sliceSettings.axis !== 'off' && (
                        <div className="space-y-1 bg-[#121418] p-2 border border-cyan-500/30">
                          <div className="flex justify-between text-[10px]">
                            <span className="text-zinc-400">Cut Layer</span>
                            <span className="font-mono text-cyan-300">
                              {clampedLayer} / {maxAxisIdx}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={maxAxisIdx}
                            step={1}
                            value={clampedLayer}
                            onChange={(e) =>
                              onChangeSliceSettings({ layer: parseInt(e.target.value, 10) })
                            }
                            className="w-full accent-cyan-400 bg-[#181a1f] h-1.5 cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* MOD-1: 2D Blueprint / Reference Image Overlay */}
                {onChangeBlueprints && (() => {
                  const loadedCount = (['front', 'side', 'top'] as BlueprintPlaneId[]).filter(
                    (id) => Boolean(blueprints[id]?.imageDataUrl)
                  ).length;
                  const activePlane = blueprints[activeBlueprintPlane] || DEFAULT_BLUEPRINT_PLANE;

                  const updatePlane = (updates: Partial<typeof activePlane>) => {
                    onChangeBlueprints((prev) => ({
                      ...prev,
                      [activeBlueprintPlane]: {
                        ...prev[activeBlueprintPlane],
                        ...updates,
                      },
                    }));
                  };

                  const handleUploadBlueprint = (e: React.ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
                      if (!dataUrl) return;
                      onChangeBlueprints((prev) => ({
                        ...prev,
                        enabled: true,
                        [activeBlueprintPlane]: {
                          ...prev[activeBlueprintPlane],
                          imageDataUrl: dataUrl,
                          visible: true,
                        },
                      }));
                      setShowBlueprintPanel(true);
                      sounds.playClick();
                    };
                    reader.readAsDataURL(file);
                  };

                  return (
                    <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            setShowBlueprintPanel((v) => !v);
                            sounds.playTick();
                          }}
                          className="text-[10px] uppercase tracking-wider text-zinc-500 hover:text-zinc-200 font-semibold flex items-center space-x-1 transition"
                        >
                          <ImageIcon className="w-3 h-3 text-[#4da3ff]" />
                          <span>Blueprints (2D Ref)</span>
                          {loadedCount > 0 && (
                            <span className="font-mono text-[9px] text-[#4da3ff] ml-1">
                              ({loadedCount})
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeBlueprints((prev) => ({ ...prev, enabled: !prev.enabled }));
                            sounds.playTick();
                          }}
                          className={`px-1.5 py-0.5 border text-[9px] font-mono transition ${
                            blueprints.enabled
                              ? 'bg-[#253244] border-[#4da3ff] text-sky-200'
                              : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-300'
                          }`}
                          title="Toggle all 2D blueprint reference planes in viewport"
                        >
                          {blueprints.enabled ? 'ON' : 'OFF'}
                        </button>
                      </div>

                      {showBlueprintPanel && (
                        <div className="space-y-2 bg-[#121418] border border-[#2a2e36] p-2">
                          <div className="grid grid-cols-3 bg-[#0e1014] border border-[#2a2e36] text-[10px]">
                            {([
                              { id: 'front', label: 'Front' },
                              { id: 'side', label: 'Side' },
                              { id: 'top', label: 'Top' },
                            ] as { id: BlueprintPlaneId; label: string }[]).map((p, idx) => {
                              const hasImg = Boolean(blueprints[p.id]?.imageDataUrl);
                              const isSel = activeBlueprintPlane === p.id;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveBlueprintPlane(p.id);
                                    sounds.playTick();
                                  }}
                                  className={`py-1 flex items-center justify-center space-x-1 transition ${
                                    idx < 2 ? 'border-r border-[#2a2e36]' : ''
                                  } ${
                                    isSel
                                      ? 'bg-[#253244] text-white font-semibold'
                                      : 'text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  <span>{p.label}</span>
                                  {hasImg && <span className="w-1.5 h-1.5 bg-[#4da3ff]" />}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => blueprintFileInputRef.current?.click()}
                              className="flex-1 py-1 px-2 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] font-medium text-zinc-100 flex items-center justify-center space-x-1 transition"
                            >
                              <Upload className="w-3 h-3 text-[#4da3ff]" />
                              <span>{activePlane.imageDataUrl ? 'Replace Image' : 'Load PNG / JPG'}</span>
                            </button>
                            {activePlane.imageDataUrl && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updatePlane({ visible: !activePlane.visible });
                                    sounds.playTick();
                                  }}
                                  className={`p-1 border transition ${
                                    activePlane.visible
                                      ? 'bg-[#253244] border-[#4da3ff] text-sky-200'
                                      : 'bg-[#0e1014] border-[#2a2e36] text-zinc-500'
                                  }`}
                                  title={activePlane.visible ? 'Hide this plane' : 'Show this plane'}
                                >
                                  {activePlane.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updatePlane({ imageDataUrl: null });
                                    sounds.playClick();
                                  }}
                                  className="p-1 bg-[#0e1014] hover:bg-red-950/50 border border-[#2a2e36] hover:border-red-500/60 text-zinc-400 hover:text-red-300 transition"
                                  title="Clear reference image"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                            <input
                              ref={blueprintFileInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleUploadBlueprint}
                              className="hidden"
                            />
                          </div>

                          {activePlane.imageDataUrl && (
                            <div className="space-y-2 pt-1 border-t border-[#232730]">
                              {/* Opacity */}
                              <div className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-zinc-400">Opacity</span>
                                  <span className="font-mono text-zinc-200">
                                    {Math.round(activePlane.opacity * 100)}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.1}
                                  max={1}
                                  step={0.05}
                                  value={activePlane.opacity}
                                  onChange={(e) => updatePlane({ opacity: parseFloat(e.target.value) })}
                                  className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
                                />
                              </div>

                              {/* Scale */}
                              <div className="space-y-0.5">
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-zinc-400">Scale</span>
                                  <span className="font-mono text-zinc-200">
                                    {activePlane.scale.toFixed(2)}×
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0.25}
                                  max={4}
                                  step={0.05}
                                  value={activePlane.scale}
                                  onChange={(e) => updatePlane({ scale: parseFloat(e.target.value) })}
                                  className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
                                />
                              </div>

                              {/* Offset X / Y / Z */}
                              <div className="grid grid-cols-3 gap-1">
                                {([
                                  { key: 'offsetX', label: 'X' },
                                  { key: 'offsetY', label: 'Y' },
                                  { key: 'offsetZ', label: 'Z' },
                                ] as const).map((ax) => (
                                  <div key={ax.key} className="space-y-0.5">
                                    <span className="text-[9px] font-mono text-zinc-500 block">{ax.label} Offset</span>
                                    <NumericField
                                      value={activePlane[ax.key]}
                                      min={-256}
                                      max={256}
                                      step={1}
                                      decimals={1}
                                      className="w-full"
                                      onCommit={(v) => updatePlane({ [ax.key]: v })}
                                    />
                                  </div>
                                ))}
                              </div>

                              <div className="flex items-center justify-between gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    updatePlane({ flipX: !activePlane.flipX });
                                    sounds.playTick();
                                  }}
                                  className={`flex-1 py-1 px-1.5 border text-[10px] flex items-center justify-center space-x-1 transition ${
                                    activePlane.flipX
                                      ? 'bg-[#253244] border-[#4da3ff] text-sky-200'
                                      : 'bg-[#0e1014] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  <FlipHorizontal2 className="w-3 h-3" />
                                  <span>Flip H</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const def = DEFAULT_BLUEPRINT_SETTINGS[activeBlueprintPlane];
                                    updatePlane({
                                      opacity: def.opacity,
                                      scale: def.scale,
                                      offsetX: def.offsetX,
                                      offsetY: def.offsetY,
                                      offsetZ: def.offsetZ,
                                      flipX: false,
                                    });
                                    sounds.playTick();
                                  }}
                                  className="py-1 px-2 bg-[#0e1014] hover:bg-[#1f2430] border border-[#2a2e36] text-[10px] text-zinc-400 hover:text-zinc-200 transition"
                                >
                                  Reset
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {showEditShortcuts && (
                  <div className="p-2 bg-[#121418] border border-[#2a2e36] text-[10px] text-zinc-500 space-y-1">
                    <div className="flex justify-between"><span>Place / Sculpt</span><span className="font-mono text-zinc-400">Left Click</span></div>
                    <div className="flex justify-between"><span>Erase Voxel</span><span className="font-mono text-zinc-400">Right Click</span></div>
                    <div className="flex justify-between"><span>Orbit Camera</span><span className="font-mono text-zinc-400">Right Drag</span></div>
                    <div className="flex justify-between"><span>Persp / Ortho</span><span className="font-mono text-zinc-400">O</span></div>
                    <div className="flex justify-between"><span>Box / Wand / Color</span><span className="font-mono text-zinc-400">V / G / C</span></div>
                    <div className="flex justify-between"><span>Copy / Cut / Paste</span><span className="font-mono text-zinc-400">Ctrl+C / X / V</span></div>
                    <div className="flex justify-between"><span>Move / Rotate Gizmo</span><span className="font-mono text-zinc-400">W / E (Q)</span></div>
                  </div>
                )}
              </div>
            )}

            {persona === 'paint' && (
              <div className="space-y-3">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 block">
                    Surface Paint
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => onSelectPaintTool('paint')}
                      className={`flex flex-col items-center justify-center py-2 border text-[10px] transition ${
                        paintTool === 'paint'
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Paintbrush className="w-3.5 h-3.5 mb-1" />
                      <span>Brush</span>
                    </button>
                    <button
                      onClick={() => onSelectPaintTool('bucket')}
                      className={`flex flex-col items-center justify-center py-2 border text-[10px] transition ${
                        paintTool === 'bucket'
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <PaintBucket className="w-3.5 h-3.5 mb-1" />
                      <span>Fill</span>
                    </button>
                    <button
                      onClick={() => onSelectPaintTool('eyedropper')}
                      className={`flex flex-col items-center justify-center py-2 border text-[10px] transition ${
                        paintTool === 'eyedropper'
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Pipette className="w-3.5 h-3.5 mb-1" />
                      <span>Sample</span>
                    </button>
                  </div>
                </div>

                {/* Brush Size & Noise / Dither Mix Controls */}
                {paintTool === 'paint' && (
                  <div className="space-y-2 pt-2 border-t border-[#2a2e36]">
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Brush Radius</span>
                        <span className="font-mono text-zinc-200">
                          {paintSettings.radius === 1 ? '1 vx (Exact)' : `${paintSettings.radius} vx`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="5"
                        step="1"
                        value={paintSettings.radius}
                        onChange={(e) =>
                          onChangePaintSettings({ radius: parseInt(e.target.value, 10) })
                        }
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const nextEnabled = !paintSettings.noiseEnabled;
                          const seedPalette =
                            paintSettings.noisePalette.length > 0
                              ? paintSettings.noisePalette
                              : [activeColorIndex];
                          onChangePaintSettings({
                            noiseEnabled: nextEnabled,
                            noisePalette: seedPalette,
                          });
                          sounds.playClick();
                        }}
                        className={`flex-1 flex items-center justify-center space-x-1.5 py-1.5 px-2 border text-[10px] font-medium transition ${
                          paintSettings.noiseEnabled
                            ? 'bg-[#253244] border-[#4da3ff] text-white'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                        }`}
                        title="Randomly dither across multiple selected swatches for stone, grass, wood & fur"
                      >
                        <Sparkles className="w-3 h-3 text-[#4da3ff]" />
                        <span>Dither Mix</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleGenerateDitherShades}
                        className="px-2 py-1.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] hover:border-[#4da3ff]/70 text-[10px] text-zinc-300 hover:text-white transition"
                        title="Auto-create lighter & darker shades of the active color and activate Dither Mix"
                      >
                        +3 Shades
                      </button>
                    </div>

                    {paintSettings.noiseEnabled && (
                      <div className="space-y-1.5 bg-[#121418] p-2 border border-[#2a2e36]">
                        <div>
                          <div className="flex justify-between text-[10px] mb-0.5">
                            <span className="text-zinc-400">Speckle Density</span>
                            <span className="font-mono text-zinc-200">{paintSettings.density}%</span>
                          </div>
                          <input
                            type="range"
                            min="20"
                            max="100"
                            step="5"
                            value={paintSettings.density}
                            onChange={(e) =>
                              onChangePaintSettings({ density: parseInt(e.target.value, 10) })
                            }
                            className="w-full accent-[#4da3ff] bg-[#181a1f] h-1.5 cursor-pointer"
                          />
                        </div>
                        <div className="text-[9px] text-zinc-500">
                          Click swatches below to toggle them in the mix ({paintSettings.noisePalette.length || 1} active).
                        </div>
                      </div>
                    )}

                    {/* MV-5 Color Jitter */}
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Color Jitter</span>
                        <span className="font-mono text-zinc-200">{paintSettings.jitter ?? 0}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={paintSettings.jitter ?? 0}
                        onChange={(e) =>
                          onChangePaintSettings({ jitter: parseInt(e.target.value, 10) })
                        }
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {/* Embedded Scene Palette right inside Paint Mode */}
                <div className="space-y-2 pt-2 border-t border-[#2a2e36]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                      Scene Colors ({visiblePaletteSlots.length})
                    </span>
                    <div className="flex items-center space-x-1">
                      {unusedVisibleSlots.length > 0 && visiblePaletteSlots.length > 1 && (
                        <button
                          onClick={handleCleanUnusedColors}
                          className="px-1.5 py-0.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-[9px] text-zinc-400 hover:text-zinc-200 transition"
                          title="Remove unused colors from palette"
                        >
                          Clean
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onTogglePickColor?.(!isPickingColor);
                          sounds.playClick();
                        }}
                        className={`flex items-center space-x-1 px-1.5 py-0.5 border text-[10px] font-medium transition cursor-pointer ${
                          isPickingColor
                            ? 'bg-[#253244] border-[#4da3ff] text-[#7cc0ff] shadow-[0_0_8px_rgba(77,163,255,0.28)]'
                            : 'bg-[#121418] hover:bg-[#1f2229] border-[#2a2e36] hover:border-[#3c424e] text-zinc-300 hover:text-white'
                        }`}
                        title={isPickingColor ? 'Cancel model color pipette (Esc)' : 'Pick color directly from 3D model'}
                      >
                        <Pipette className="w-3 h-3" />
                        <span>{isPickingColor ? 'Pick…' : 'Pick'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAddSceneColor}
                        disabled={visiblePaletteSlots.length >= 255}
                        className="flex items-center space-x-0.5 px-1.5 py-0.5 bg-[#253244] hover:bg-[#2d3d52] border border-[#3b5272] text-[10px] text-white font-medium transition disabled:opacity-40"
                        title="Add a new color swatch"
                      >
                        <Plus className="w-3 h-3 text-[#4da3ff]" />
                        <span>Add Color</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-6 gap-1 bg-[#121418] p-1.5 border border-[#2a2e36]">
                    {visiblePaletteSlots.map((slotIdx) => {
                      const c = palette[slotIdx];
                      if (!c) return null;
                      const isSelected = slotIdx === activeColorIndex;
                      const isDitherMode = paintTool === 'paint' && paintSettings.noiseEnabled;
                      const isInMix =
                        isDitherMode &&
                        (paintSettings.noisePalette.length > 0
                          ? paintSettings.noisePalette.includes(slotIdx)
                          : slotIdx === activeColorIndex);
                      const mType = resolveMaterialType(c);
                      const count = usedColorCounts[slotIdx] || 0;
                      const canRemove = count === 0 && visiblePaletteSlots.length > 1;
                      return (
                        <div key={slotIdx} className="relative group">
                          <button
                            type="button"
                            onClick={() => {
                              pendingColorSlotRef.current = null;
                              if (isPickingColor) onTogglePickColor?.(false);
                              if (isDitherMode) {
                                toggleNoiseSwatch(slotIdx);
                              } else {
                                onSelectColor(slotIdx);
                                sounds.playClick();
                              }
                            }}
                            className={`w-full h-7 relative transition-transform block ${
                              isInMix
                                ? 'ring-2 ring-[#4da3ff] z-10 scale-[1.03]'
                                : isSelected
                                ? 'ring-2 ring-white z-10 scale-[1.04]'
                                : 'hover:ring-1 hover:ring-white/60'
                            }`}
                            style={{
                              backgroundColor: c.hex,
                              opacity: (mType === 'glass' || mType === 'water') ? 0.72 : 1,
                            }}
                            title={`${c.hex.toUpperCase()} (${mType}) · ${count > 0 ? `${count.toLocaleString()} voxels` : 'Unused'}${isDitherMode ? ' · Click to toggle in Dither Mix' : ''}`}
                          >
                            {isInMix && (
                              <span className="absolute top-0.5 left-0.5 w-3 h-3 flex items-center justify-center bg-[#0f172a]/85 text-[#4da3ff]">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                            {mType !== 'diffuse' && (
                              <span
                                className={`absolute bottom-0.5 right-0.5 w-1.5 h-1.5 ${
                                  mType === 'emissive'
                                    ? 'bg-white'
                                    : mType === 'water'
                                    ? 'bg-sky-200'
                                    : mType === 'glass'
                                    ? 'bg-cyan-100 border border-black/40'
                                    : 'bg-amber-300'
                                }`}
                              />
                            )}
                          </button>
                          {canRemove && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveUnusedSlot(slotIdx);
                              }}
                              className="hidden group-hover:flex absolute -top-1 -right-1 w-3.5 h-3.5 items-center justify-center bg-[#181a1f] border border-[#3c424e] text-zinc-300 hover:text-red-400 z-20"
                              title="Remove unused color"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {visiblePaletteSlots.length < 255 && (
                      <button
                        type="button"
                        onClick={handleAddSceneColor}
                        className="w-full h-7 flex items-center justify-center bg-[#181a1f] hover:bg-[#253244] border border-dashed border-[#3c424e] hover:border-[#4da3ff] text-zinc-400 hover:text-white transition"
                        title="Add new color"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Active Swatch Quick Link to Matter Shader */}
                  <button
                    onClick={() => setActiveTab('matter')}
                    className="w-full flex items-center justify-between bg-[#121418] hover:bg-[#1f2229] p-2 border border-[#2a2e36] transition text-left"
                  >
                    <div className="flex items-center space-x-2">
                      <div
                        className="w-5 h-5 border border-white/20 shrink-0"
                        style={{ backgroundColor: activeColor.hex }}
                      />
                      <div>
                        <div className="font-mono text-[11px] text-zinc-200">{activeColor.hex.toUpperCase()}</div>
                        <div className="text-[10px] text-zinc-500 capitalize">
                          {activeMaterialType} · {activeColorVoxelCount > 0 ? `${activeColorVoxelCount.toLocaleString()} vx` : 'New'}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] text-[#4da3ff]">Material →</span>
                  </button>
                </div>
              </div>
            )}

            {persona === 'animate' && (() => {
              const currentClip = clips.find(c => c.id === activeClipId) || clips[0];
              const isSoloGltf = Boolean(nativeGltfAsset && !nativeGltfSettings.showWithVoxels);
              const commitRename = () => {
                if (editingClipId && editingClipName.trim()) {
                  onRenameClip(editingClipId, editingClipName.trim());
                }
                setEditingClipId(null);
              };

              return (
                <div className="space-y-3.5">
                  {/* Native glTF Embedded Animations Manager */}
                  {nativeGltfAsset && onUpdateNativeGltfSettings && (
                    <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1 min-w-0">
                          <FileBox className="w-3 h-3 text-[#4da3ff] shrink-0" />
                          <span className="truncate">glTF Animations</span>
                        </span>
                        <span className="font-mono text-[9px] text-emerald-400 shrink-0">
                          {nativeGltfAsset.animationMetas.length}{' '}
                          {nativeGltfAsset.animationMetas.length === 1 ? 'clip' : 'clips'}
                        </span>
                      </div>

                      <div className="text-[10px] text-zinc-400 truncate bg-[#121418] border border-[#2a2e36] px-2 py-1">
                        {nativeGltfAsset.name}
                      </div>

                      {nativeGltfAsset.animationMetas.length === 0 ? (
                        <div className="px-2 py-2 bg-[#121418] border border-[#2a2e36] text-[10px] text-zinc-400">
                          No embedded animations in this glTF model.
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateNativeGltfSettings({
                                  activeClipIndex: -1,
                                  animPlaying: false,
                                });
                                sounds.playClick();
                              }}
                              className={`w-full flex items-center justify-between px-2 py-1.5 border text-[11px] text-left transition ${
                                nativeGltfSettings.activeClipIndex < 0
                                  ? 'bg-[#253244] border-[#4da3ff] text-white'
                                  : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:border-[#3c424e] hover:text-zinc-100'
                              }`}
                            >
                              <span className="truncate font-medium">Bind Pose (Static)</span>
                              <span className="text-[9px] font-mono text-zinc-500 shrink-0">0s</span>
                            </button>
                            {nativeGltfAsset.animationMetas.map((clip) => {
                              const isSelected = nativeGltfSettings.activeClipIndex === clip.index;
                              return (
                                <button
                                  key={clip.index}
                                  type="button"
                                  onClick={() => {
                                    onUpdateNativeGltfSettings({
                                      activeClipIndex: clip.index,
                                      animPlaying: true,
                                    });
                                    sounds.playClick();
                                  }}
                                  className={`w-full flex items-center justify-between px-2 py-1.5 border text-[11px] text-left transition ${
                                    isSelected
                                      ? 'bg-[#253244] border-[#4da3ff] text-white'
                                      : 'bg-[#121418] border-[#2a2e36] text-zinc-300 hover:border-[#3c424e] hover:text-zinc-100'
                                  }`}
                                >
                                  <span className="truncate font-medium pr-2">{clip.name}</span>
                                  <span className="text-[9px] font-mono text-zinc-400 shrink-0">
                                    {clip.duration.toFixed(2)}s
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const willPlay = !(
                                  nativeGltfSettings.animPlaying &&
                                  nativeGltfSettings.activeClipIndex >= 0
                                );
                                onUpdateNativeGltfSettings({
                                  animPlaying: willPlay,
                                  ...(willPlay && nativeGltfSettings.activeClipIndex < 0
                                    ? { activeClipIndex: nativeGltfAsset.animationMetas[0].index }
                                    : {}),
                                });
                                sounds.playClick();
                              }}
                              className={`flex-1 flex items-center justify-center space-x-1.5 py-1.5 border text-[11px] font-medium transition ${
                                nativeGltfSettings.animPlaying && nativeGltfSettings.activeClipIndex >= 0
                                  ? 'border-red-500/70 bg-red-950/60 text-red-200 hover:bg-red-900/60'
                                  : 'border-emerald-600/70 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60'
                              }`}
                            >
                              {nativeGltfSettings.animPlaying && nativeGltfSettings.activeClipIndex >= 0 ? (
                                <>
                                  <Pause className="w-3 h-3 fill-current" />
                                  <span>Pause</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>Play Clip</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-zinc-400">Playback Speed</span>
                              <span className="font-mono text-zinc-200">
                                {(nativeGltfSettings.animSpeed ?? 1).toFixed(2)}×
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.25}
                              max={2.5}
                              step={0.05}
                              value={nativeGltfSettings.animSpeed ?? 1}
                              onChange={(e) =>
                                onUpdateNativeGltfSettings({
                                  animSpeed: parseFloat(e.target.value),
                                })
                              }
                              className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Voxel Rig Animation Clips Manager (hidden when a solo glTF model is loaded) */}
                  {!isSoloGltf && (
                  <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                        <Film className="w-3 h-3 text-zinc-400" />
                        <span>Animation Clips</span>
                      </span>
                      <button
                        onClick={() => {
                          const newId = onAddClip();
                          setEditingClipId(newId);
                          setEditingClipName(`Animation ${clips.length + 1}`);
                        }}
                        className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#253244] hover:bg-[#2d3d52] text-zinc-100 border border-[#3b5272] text-[10px] font-medium transition"
                        title="Create New Animation Clip"
                      >
                        <Plus className="w-3 h-3 text-[#4da3ff]" />
                        <span>New Clip</span>
                      </button>
                    </div>

                    <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                      {clips.map(clip => {
                        const isSelected = clip.id === activeClipId;
                        const isEditing = editingClipId === clip.id;
                        const keyCount = Object.values(clip.tracks).reduce((acc, arr) => acc + arr.length, 0);

                        return (
                          <div
                            key={clip.id}
                            onClick={() => {
                              if (!isEditing) onSelectClip(clip.id);
                            }}
                            onDoubleClick={() => {
                              setEditingClipId(clip.id);
                              setEditingClipName(clip.name);
                            }}
                            className={`group flex items-center justify-between px-2 py-1.5 border text-[11px] cursor-pointer transition ${
                              isSelected
                                ? 'bg-[#253244] border-[#4da3ff] text-white'
                                : 'bg-[#121418] border-[#2a2e36] text-zinc-300 hover:border-[#3c424e] hover:text-zinc-100'
                            }`}
                          >
                            <div className="flex items-center space-x-1.5 min-w-0 flex-1">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editingClipName}
                                  autoFocus
                                  onFocus={(e) => e.currentTarget.select()}
                                  onChange={(e) => setEditingClipName(e.target.value)}
                                  onBlur={commitRename}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitRename();
                                    if (e.key === 'Escape') setEditingClipId(null);
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-full bg-[#0e1014] border border-[#4da3ff] px-1.5 py-0.5 text-[11px] text-white outline-none"
                                />
                              ) : (
                                <>
                                  <span className="truncate font-medium">{clip.name}</span>
                                  <span className="text-[9px] font-mono text-zinc-500 shrink-0">
                                    {Number.isInteger(clip.duration) ? `${clip.duration}s` : `${Number(clip.duration.toFixed(2))}s`}
                                    {keyCount > 0 ? ` · ${keyCount}k` : ''}
                                  </span>
                                </>
                              )}
                            </div>

                            {!isEditing && (
                              <div className="flex items-center space-x-0.5 ml-1.5 opacity-70 group-hover:opacity-100">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingClipId(clip.id);
                                    setEditingClipName(clip.name);
                                  }}
                                  className="p-1 text-zinc-400 hover:text-white transition"
                                  title="Rename Clip"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDuplicateClip(clip.id);
                                  }}
                                  className="p-1 text-zinc-400 hover:text-white transition"
                                  title="Duplicate Clip"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (clips.length > 1) onDeleteClip(clip.id);
                                  }}
                                  disabled={clips.length <= 1}
                                  className={`p-1 transition ${
                                    clips.length <= 1
                                      ? 'text-zinc-700 cursor-not-allowed'
                                      : 'text-zinc-400 hover:text-red-400'
                                  }`}
                                  title={clips.length <= 1 ? 'At least one clip required' : 'Delete Clip'}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {currentClip && (
                      <div className="flex items-center justify-between bg-[#121418] border border-[#2a2e36] px-2 py-1.5 text-[10px]">
                        <span className="text-zinc-400">Duration</span>
                        <div className="flex items-center space-x-1">
                          {[1, 2, 4].map(sec => (
                            <button
                              key={sec}
                              onClick={() => onUpdateClipSettings(currentClip.id, { duration: sec })}
                              className={`px-1.5 py-0.5 font-mono transition ${
                                Math.abs(currentClip.duration - sec) < 0.005
                                  ? 'bg-[#253244] text-[#4da3ff] font-semibold'
                                  : 'text-zinc-500 hover:text-zinc-200'
                              }`}
                            >
                              {sec}s
                            </button>
                          ))}
                          <div className="flex items-center bg-[#0e1014] border border-[#2a2e36] focus-within:border-[#4da3ff] pr-1">
                            <input
                              type="number"
                              min={0.25}
                              max={30}
                              step={0.25}
                              value={currentClip.duration}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value);
                                if (!Number.isNaN(parsed)) {
                                  onUpdateClipSettings(currentClip.id, {
                                    duration: Math.max(0.25, Math.min(30, Math.round(parsed * 100) / 100)),
                                  });
                                }
                              }}
                              className="w-11 bg-transparent px-1 py-0.5 font-mono text-[10px] text-zinc-200 text-right outline-none"
                              title="Duration in seconds (0.25–30s)"
                            />
                            <span className="text-[9px] font-mono text-zinc-500">s</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Active Node Joint Rotation & Position */}
                  {activeNode && (() => {
                    const sortedKeyframes = [...(activeNode.keyframes || [])].sort((a, b) => a.time - b.time);
                    const clipDuration = currentClip?.duration ?? 2;
                    let activeKf: (typeof sortedKeyframes)[number] | null = null;
                    if (!isPlaying) {
                      let bestKfDist = 0.025;
                      for (const kf of sortedKeyframes) {
                        const d = Math.abs(kf.time - currentTime);
                        if (d < bestKfDist) {
                          bestKfDist = d;
                          activeKf = kf;
                        }
                      }
                    }

                    return (
                      <>
                        <div className="pt-2.5 border-t border-[#2a2e36] space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold truncate max-w-[160px]">
                              Rotation: {activeNode.name}
                            </span>
                            <button
                              onClick={() => {
                                onUpdateNodeTransform(activeNode.id, activeNode.position, [0, 0, 0]);
                                sounds.playClick();
                              }}
                              className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-[9px] text-zinc-400 hover:text-zinc-100 transition"
                              title="Reset Pitch, Yaw & Roll to 0°"
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              <span>0°</span>
                            </button>
                          </div>

                          <div className="space-y-2">
                            {([
                              { label: 'Pitch (X)', color: 'text-red-400' },
                              { label: 'Yaw (Y)', color: 'text-emerald-400' },
                              { label: 'Roll (Z)', color: 'text-sky-400' },
                            ] as const).map(({ label, color }, i) => {
                              const rotVal = activeNode.rotation[i];
                              return (
                                <div key={label} className="space-y-1">
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="text-zinc-300 flex items-center space-x-1">
                                      <span className={`font-mono font-semibold ${color}`}>{label.slice(-2, -1)}</span>
                                      <span className="text-zinc-400">{label.split(' ')[0]}</span>
                                    </span>
                                    <NumericField
                                      value={rotVal}
                                      min={-360}
                                      max={360}
                                      step={1}
                                      decimals={1}
                                      suffix="°"
                                      liveCommit={true}
                                      className="w-12"
                                      title={`Type exact ${label} angle (-360° to 360°)`}
                                        onCommit={(nextVal) => {
                                          const newRot = [...activeNode.rotation] as [number, number, number];
                                          newRot[i] = nextVal;
                                          onUpdateNodeTransform(activeNode.id, activeNode.position, newRot);
                                        }}
                                      />
                                    </div>
                                    <input
                                      type="range"
                                      min="-180"
                                      max="180"
                                      step="1"
                                      value={Math.max(-180, Math.min(180, rotVal))}
                                      onChange={(e) => {
                                        const val = parseInt(e.target.value, 10);
                                        const newRot = [...activeNode.rotation] as [number, number, number];
                                        newRot[i] = val;
                                        onUpdateNodeTransform(activeNode.id, activeNode.position, newRot);
                                      }}
                                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Joint Position (Manual X / Y / Z Input) */}
                          <div className="pt-2.5 border-t border-[#2a2e36] space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                                Position (vx)
                              </span>
                              <button
                                onClick={() => {
                                  onUpdateNodeTransform(activeNode.id, [0, 0, 0], activeNode.rotation);
                                  sounds.playClick();
                                }}
                              className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-[9px] text-zinc-400 hover:text-zinc-100 transition"
                              title="Reset Position to (0, 0, 0)"
                            >
                              <RotateCcw className="w-2.5 h-2.5" />
                              <span>0</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            {([
                              { axis: 'X', color: 'text-red-400' },
                              { axis: 'Y', color: 'text-emerald-400' },
                              { axis: 'Z', color: 'text-sky-400' },
                            ] as const).map(({ axis, color }, i) => (
                              <div key={axis} className="space-y-0.5">
                                <span className={`text-[9px] font-mono font-semibold ${color} block`}>{axis}</span>
                                <NumericField
                                  value={activeNode.position[i]}
                                  step={0.5}
                                  decimals={2}
                                  liveCommit={true}
                                  className="w-full"
                                  title={(() => {
                                    const vpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
                                    return vpm
                                      ? `Position ${axis} in voxels (${formatMetersFixed(activeNode.position[i], vpm)})`
                                      : `Position ${axis} in voxels`;
                                  })()}
                                  onCommit={(nextVal) => {
                                    const newPos = [...activeNode.position] as [number, number, number];
                                    newPos[i] = nextVal;
                                    onUpdateNodeTransform(activeNode.id, newPos, activeNode.rotation);
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                          {(() => {
                            const vpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
                            if (!vpm) return null;
                            return (
                              <div className="text-right font-mono text-[9px] text-zinc-500">
                                {formatMetersFixed(activeNode.position[0], vpm)}, {formatMetersFixed(activeNode.position[1], vpm)}, {formatMetersFixed(activeNode.position[2], vpm)}
                              </div>
                            );
                          })()}
                        </div>

                        {/* Keyframes & Repositioning */}
                        <div className="pt-2.5 border-t border-[#2a2e36] space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                              Keyframes ({sortedKeyframes.length})
                            </span>
                            <span className="font-mono text-[10px] text-[#4da3ff]">
                              {currentTime.toFixed(2)}s
                            </span>
                          </div>

                          {sortedKeyframes.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {sortedKeyframes.map(kf => {
                                const isCurrent = activeKf && Math.abs(kf.time - activeKf.time) < 0.005;
                                return (
                                  <button
                                    key={kf.time}
                                    onClick={() => {
                                      onScrubTime(kf.time);
                                      sounds.playClick();
                                    }}
                                    className={`px-1.5 py-0.5 font-mono text-[10px] border transition ${
                                      isCurrent
                                        ? 'bg-[#253244] border-[#4da3ff] text-white font-semibold'
                                        : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
                                    }`}
                                    title={`Jump to keyframe at ${kf.time.toFixed(2)}s`}
                                  >
                                    {kf.time.toFixed(2)}s
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {activeKf && (
                            <div className="bg-[#121418] border border-[#2a2e36] p-1.5 space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="text-zinc-400">Move Keyframe</span>
                                <span className="text-[9px] text-zinc-500">or drag on timeline</span>
                              </div>
                              <div className="flex items-center space-x-1">
                                <button
                                  onClick={() => {
                                    onMoveKeyframe(activeKf!.time, activeKf!.time - 0.1);
                                    sounds.playTick();
                                  }}
                                  className="px-1.5 py-0.5 bg-[#1a1d24] hover:bg-[#253244] border border-[#2a2e36] font-mono text-[10px] text-zinc-300 hover:text-white transition"
                                  title="Move keyframe -0.10s"
                                >
                                  −0.1s
                                </button>
                                <div className="flex-1 flex justify-center">
                                  <NumericField
                                    value={activeKf.time}
                                    min={0}
                                    max={clipDuration}
                                    step={0.05}
                                    decimals={2}
                                    suffix="s"
                                    liveCommit={false}
                                    className="w-14"
                                    title="Type target timestamp (0.00s to clip duration) and press Enter"
                                    onCommit={(nextTime) => {
                                      onMoveKeyframe(activeKf!.time, nextTime);
                                      sounds.playTick();
                                    }}
                                  />
                                </div>
                                <button
                                  onClick={() => {
                                    onMoveKeyframe(activeKf!.time, activeKf!.time + 0.1);
                                    sounds.playTick();
                                  }}
                                  className="px-1.5 py-0.5 bg-[#1a1d24] hover:bg-[#253244] border border-[#2a2e36] font-mono text-[10px] text-zinc-300 hover:text-white transition"
                                  title="Move keyframe +0.10s"
                                >
                                  +0.1s
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex space-x-1.5">
                            <button
                              onClick={onInsertKeyframe}
                              className="flex-1 py-1.5 bg-[#253244] hover:bg-[#2d3d52] text-white border border-[#3b5272] text-[11px] font-medium transition"
                            >
                              {activeKf ? 'Update Key' : '+ Keyframe'}
                            </button>
                            <button
                              onClick={onDeleteKeyframe}
                              disabled={!activeKf}
                              className={`px-2.5 py-1.5 border text-[11px] transition ${
                                activeKf
                                  ? 'bg-[#121418] hover:bg-red-950/60 text-zinc-300 hover:text-red-300 border-[#2a2e36]'
                                  : 'bg-[#121418] text-zinc-600 border-[#23262d] cursor-not-allowed'
                              }`}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                  </>
                  )}

                  {/* CAM-1 & CAM-2: Collapsible Camera Path Studio inside Animate Mode */}
                  {cameraPath &&
                    onChangeCameraPath &&
                    onScrubCameraTime &&
                    onToggleCameraPlay &&
                    onStopCameraPlay &&
                    onToggleCameraPreview &&
                    onSelectCameraWaypoint &&
                    onCaptureCameraWaypointFromView &&
                    onUpdateCameraWaypointFromView &&
                    onJumpToCameraWaypoint &&
                    onGenerateStarterCameraPath &&
                    cameraExportConfig &&
                    onChangeCameraExportConfig &&
                    onStartCameraExport &&
                    onCancelCameraExport && (
                      <div className="pt-2.5 border-t border-[#2a2e36] space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAnimateCameraPath((v) => !v);
                            sounds.playClick();
                          }}
                          className="w-full flex items-center justify-between px-2 py-1.5 bg-[#121418] hover:bg-[#1b1f27] border border-[#2a2e36] text-[10px] font-semibold uppercase tracking-wider text-zinc-300 transition"
                        >
                          <span className="flex items-center space-x-1.5">
                            <Video className="w-3 h-3 text-[#4da3ff]" />
                            <span>3D Camera Path</span>
                          </span>
                          <span className="font-mono text-[9px] text-zinc-400">
                            {cameraPath.waypoints.length} pts · {showAnimateCameraPath ? 'Hide' : 'Open'}
                          </span>
                        </button>
                        {showAnimateCameraPath && (
                          <CameraPathPanel
                            cameraPath={cameraPath}
                            onChangeCameraPath={onChangeCameraPath}
                            cameraTime={cameraTime}
                            onScrubCameraTime={onScrubCameraTime}
                            isCameraPlaying={isCameraPlaying}
                            onToggleCameraPlay={onToggleCameraPlay}
                            onStopCameraPlay={onStopCameraPlay}
                            isCameraPreview={isCameraPreview}
                            onToggleCameraPreview={onToggleCameraPreview}
                            selectedWaypointId={selectedCameraWaypointId}
                            selectedHandleType={selectedCameraHandle}
                            onSelectWaypoint={onSelectCameraWaypoint}
                            onCaptureWaypointFromView={onCaptureCameraWaypointFromView}
                            onUpdateWaypointFromView={onUpdateCameraWaypointFromView}
                            onJumpToWaypoint={onJumpToCameraWaypoint}
                            onGenerateStarterPath={onGenerateStarterCameraPath}
                            clips={clips}
                            exportConfig={cameraExportConfig}
                            onChangeExportConfig={onChangeCameraExportConfig}
                            exportProgress={cameraExportProgress}
                            onStartExport={onStartCameraExport}
                            onCancelExport={onCancelCameraExport}
                            director={director}
                            onChangeDirector={onChangeDirector}
                            onSelectDirectorCamera={onSelectDirectorCamera}
                            onAddDirectorCamera={onAddDirectorCamera}
                            onDeleteDirectorCamera={onDeleteDirectorCamera}
                            onGenerateAutoFilm={onGenerateAutoFilm}
                            renderSettings={renderSettings}
                          />
                        )}
                      </div>
                    )}
                </div>
              );
            })()}

            {persona === 'render' && (() => {
              const backdropMode = renderSettings.backdropMode || 'solid';
              const floorMode = renderSettings.studioFloorMode || 'matte';
              const renderEngine: RenderEngineMode = renderSettings.renderEngine || 'pathtracer';
              const ptQuality: PathTracerQuality = renderSettings.ptQuality || 'balanced';
              const ptSamples = ptStatus?.samples ?? 0;
              const ptTarget = ptStatus?.targetSamples ?? 128;
              const ptPct = Math.min(100, Math.round((ptSamples / Math.max(1, ptTarget)) * 100));

              return (
                <div className="space-y-3.5">
                  {/* Render Engine: MagicaVoxel GI Path Tracer vs Realtime PBR */}
                  <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                        <Sparkles className="w-3 h-3 text-[#4da3ff]" />
                        <span>Render Engine</span>
                      </span>
                      {renderEngine === 'pathtracer' && (
                        <span className="font-mono text-[10px] text-[#4da3ff]">
                          {ptSamples}/{ptTarget} spp
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {(
                        [
                          { id: 'pathtracer', label: 'GI Path Tracer' },
                          { id: 'pbr', label: 'Realtime PBR' },
                        ] as { id: RenderEngineMode; label: string }[]
                      ).map(eng => (
                        <button
                          key={eng.id}
                          onClick={() => {
                            onUpdateRenderSettings({ renderEngine: eng.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            renderEngine === eng.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {eng.label}
                        </button>
                      ))}
                    </div>

                    {renderEngine === 'pathtracer' && (
                      <div className="space-y-2 pt-0.5">
                        {/* Progressive Convergence Progress Bar */}
                        <div className="flex items-center space-x-1.5">
                          <div className="flex-1 h-1.5 bg-[#0e1014] border border-[#2a2e36] overflow-hidden">
                            <div
                              className={`h-full transition-all duration-150 ${
                                ptStatus?.converged ? 'bg-emerald-400' : 'bg-[#4da3ff]'
                              }`}
                              style={{ width: `${ptPct}%` }}
                            />
                          </div>
                          {onResetPathTracer && (
                            <button
                              onClick={() => {
                                onResetPathTracer();
                                sounds.playClick();
                              }}
                              className="px-1.5 py-0.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-[9px] font-mono text-zinc-400 hover:text-zinc-100 transition"
                              title="Restart Progressive GI Accumulation"
                            >
                              Reset
                            </button>
                          )}
                        </div>

                        {/* Adaptive Quality Profile + GI Bounces */}
                        <div className="grid grid-cols-5 gap-1.5">
                          <div className="col-span-3 space-y-1">
                            <span className="text-[10px] text-zinc-400 block">Quality Profile</span>
                            <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px]">
                              {(
                                [
                                  { id: 'fast', label: 'Fast', title: 'Chromebook / Tablet friendly (64 spp, 2 bounces)' },
                                  { id: 'balanced', label: 'Std', title: 'Studio balanced (128 spp, 3 bounces)' },
                                  { id: 'ultra', label: 'Ultra', title: 'Portfolio render (256 spp, 4 bounces)' },
                                ] as { id: PathTracerQuality; label: string; title: string }[]
                              ).map(q => (
                                <button
                                  key={q.id}
                                  onClick={() => {
                                    const bounces = q.id === 'fast' ? 2 : q.id === 'ultra' ? 4 : 3;
                                    onUpdateRenderSettings({ ptQuality: q.id, ptBounces: bounces });
                                    sounds.playClick();
                                  }}
                                  title={q.title}
                                  className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                                    ptQuality === q.id
                                      ? 'bg-[#253244] text-white font-semibold'
                                      : 'text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {q.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="col-span-2 space-y-1">
                            <span className="text-[10px] text-zinc-400 block">GI Bounces</span>
                            <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px] font-mono">
                              {[2, 3, 4].map(b => (
                                <button
                                  key={b}
                                  onClick={() => {
                                    onUpdateRenderSettings({ ptBounces: b });
                                    sounds.playClick();
                                  }}
                                  className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition ${
                                    (renderSettings.ptBounces ?? 3) === b
                                      ? 'bg-[#253244] text-white font-semibold'
                                      : 'text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {b}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Native glTF Stage (Unvoxelized Lighttracer Mode) */}
                  {onLoadNativeGltfFiles && (
                    <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                          <FileBox className="w-3 h-3 text-[#4da3ff]" />
                          <span>Native glTF Stage</span>
                        </span>
                        {nativeGltfAsset ? (
                          <span className="font-mono text-[9px] text-emerald-400">
                            {nativeGltfAsset.triangleCount.toLocaleString()} tris
                          </span>
                        ) : (
                          <span className="font-mono text-[9px] text-zinc-500">PBR + GI Trace</span>
                        )}
                      </div>

                      <input
                        ref={gltfStageFileInputRef}
                        type="file"
                        multiple
                        accept=".glb,.gltf,.bin,.zip,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => {
                          const files = e.target.files ? Array.from(e.target.files) : [];
                          e.target.value = '';
                          if (files.length > 0) void handleLoadStageGltfFiles(files);
                        }}
                        className="hidden"
                      />
                      <input
                        ref={gltfStageFolderInputRef}
                        type="file"
                        multiple
                        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                        onChange={(e) => {
                          const files = e.target.files ? Array.from(e.target.files) : [];
                          e.target.value = '';
                          if (files.length > 0) void handleLoadStageGltfFiles(files);
                        }}
                        className="hidden"
                      />

                      {!nativeGltfAsset ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={gltfStageBusy}
                            onClick={() => void handlePickStageGltfFolder()}
                            className="py-1.5 px-2 bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] font-medium text-zinc-200 flex items-center justify-center space-x-1 transition disabled:opacity-50"
                            title="Open a folder containing .gltf + .bin + textures"
                          >
                            <FolderOpen className="w-3 h-3 text-[#4da3ff]" />
                            <span>{gltfStageBusy ? 'Loading…' : 'glTF Folder'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={gltfStageBusy}
                            onClick={() => gltfStageFileInputRef.current?.click()}
                            className="py-1.5 px-2 bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] font-medium text-zinc-200 flex items-center justify-center space-x-1 transition disabled:opacity-50"
                            title="Load a .glb, self-contained .gltf, or .zip bundle"
                          >
                            <Upload className="w-3 h-3 text-emerald-400" />
                            <span>.glb / .zip</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2 bg-[#121418] border border-[#2a2e36] p-2">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] font-semibold text-zinc-100 truncate">
                              {nativeGltfAsset.name}
                            </span>
                            {onClearNativeGltfStage && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClearNativeGltfStage();
                                  sounds.playClick();
                                }}
                                className="px-1.5 py-0.5 text-[9px] bg-[#2a181c] hover:bg-[#3b2026] border border-rose-500/40 text-rose-300 shrink-0"
                              >
                                Unload
                              </button>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-zinc-400">Stage Scale</span>
                              <span className="font-mono text-zinc-200">{nativeGltfSettings.scale.toFixed(2)}×</span>
                            </div>
                            <input
                              type="range"
                              min={0.25}
                              max={2.5}
                              step={0.05}
                              value={nativeGltfSettings.scale}
                              onChange={(e) =>
                                onUpdateNativeGltfSettings?.({ scale: parseFloat(e.target.value) })
                              }
                              className="w-full accent-[#4da3ff] bg-[#181a1f] h-1.5 cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-zinc-400">Rotate Y</span>
                              <span className="font-mono text-zinc-200">{Math.round(nativeGltfSettings.rotationY)}°</span>
                            </div>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={5}
                              value={nativeGltfSettings.rotationY}
                              onChange={(e) =>
                                onUpdateNativeGltfSettings?.({ rotationY: parseInt(e.target.value, 10) })
                              }
                              className="w-full accent-[#4da3ff] bg-[#181a1f] h-1.5 cursor-pointer"
                            />
                          </div>

                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-zinc-400">HDRI Reflection Boost</span>
                              <span className="font-mono text-zinc-200">{nativeGltfSettings.envReflectionBoost.toFixed(2)}×</span>
                            </div>
                            <input
                              type="range"
                              min={0.2}
                              max={2.5}
                              step={0.05}
                              value={nativeGltfSettings.envReflectionBoost}
                              onChange={(e) =>
                                onUpdateNativeGltfSettings?.({
                                  envReflectionBoost: parseFloat(e.target.value),
                                })
                              }
                              className="w-full accent-[#4da3ff] bg-[#181a1f] h-1.5 cursor-pointer"
                            />
                          </div>

                          {nativeGltfAsset.animationMetas.length > 0 && (
                            <div className="space-y-1.5 pt-1 border-t border-[#242830]">
                              <div className="flex items-center space-x-1">
                                <select
                                  value={nativeGltfSettings.activeClipIndex}
                                  onChange={(e) =>
                                    onUpdateNativeGltfSettings?.({
                                      activeClipIndex: parseInt(e.target.value, 10),
                                    })
                                  }
                                  className="flex-1 min-w-0 bg-[#181a1f] border border-[#2a2e36] px-1.5 py-0.5 text-[10px] text-zinc-100 outline-none"
                                >
                                  <option value={-1}>Bind Pose</option>
                                  {nativeGltfAsset.animationMetas.map((clip) => (
                                    <option key={clip.index} value={clip.index}>
                                      {clip.name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={nativeGltfSettings.activeClipIndex < 0}
                                  onClick={() =>
                                    onUpdateNativeGltfSettings?.({
                                      animPlaying: !nativeGltfSettings.animPlaying,
                                    })
                                  }
                                  className="p-1 bg-[#181a1f] border border-[#2a2e36] text-zinc-200 hover:text-white disabled:opacity-40"
                                  title={nativeGltfSettings.animPlaying ? 'Pause Animation' : 'Play Animation'}
                                >
                                  {nativeGltfSettings.animPlaying ? (
                                    <Pause className="w-3 h-3" />
                                  ) : (
                                    <Play className="w-3 h-3 fill-current" />
                                  )}
                                </button>
                              </div>
                              {renderEngine === 'pathtracer' && nativeGltfSettings.animPlaying && nativeGltfSettings.activeClipIndex >= 0 && (
                                <p className="text-[9px] text-zinc-400">
                                  Realtime PBR while playing — pause for live GI Path Tracing.
                                </p>
                              )}
                            </div>
                          )}

                          <label className="flex items-center justify-between text-[10px] text-zinc-300 cursor-pointer pt-0.5">
                            <span>Show Voxel Scene Too</span>
                            <input
                              type="checkbox"
                              checked={nativeGltfSettings.showWithVoxels}
                              onChange={(e) =>
                                onUpdateNativeGltfSettings?.({ showWithVoxels: e.target.checked })
                              }
                              className="accent-[#4da3ff] cursor-pointer"
                            />
                          </label>
                        </div>
                      )}

                      {gltfStageError && (
                        <p className="text-[10px] text-rose-300 bg-[#2a161a] border border-rose-500/40 px-2 py-1">
                          {gltfStageError}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Virtual Studio Floor */}
                  <div className="space-y-2">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                      Studio Floor
                    </span>
                    <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'matte', label: 'Matte' },
                        { id: 'reflective', label: 'Glossy' },
                        { id: 'shadow', label: 'Shadow' },
                        { id: 'off', label: 'Off' },
                      ] as { id: RenderStudioFloorMode; label: string }[]).map(f => (
                        <button
                          key={f.id}
                          onClick={() => {
                            onUpdateRenderSettings({ studioFloorMode: f.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            floorMode === f.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {(floorMode === 'matte' || floorMode === 'reflective') && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between bg-[#121418] px-2 py-1.5 border border-[#2a2e36]">
                          <span className="text-[10px] text-zinc-400">Floor Tint</span>
                          <div className="flex items-center space-x-1.5">
                            {['#14171d', '#252932', '#475569', '#d4d8df'].map(hex => (
                              <button
                                key={hex}
                                onClick={() => onUpdateRenderSettings({ studioFloorColor: hex })}
                                className={`w-4 h-4 border ${
                                  (renderSettings.studioFloorColor || '#1a1d24').toLowerCase() === hex
                                    ? 'border-[#4da3ff]'
                                    : 'border-[#2a2e36]'
                                }`}
                                style={{ backgroundColor: hex }}
                                title={hex.toUpperCase()}
                              />
                            ))}
                            <label className="relative w-5 h-4 border border-white/25 cursor-pointer overflow-hidden" title="Custom Floor Color">
                              <div className="w-full h-full" style={{ backgroundColor: renderSettings.studioFloorColor || '#1a1d24' }} />
                              <input
                                type="color"
                                value={renderSettings.studioFloorColor || '#1a1d24'}
                                onChange={(e) => onUpdateRenderSettings({ studioFloorColor: e.target.value })}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                              />
                            </label>
                          </div>
                        </div>

                        {floorMode === 'reflective' && (
                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="text-zinc-400">Floor Roughness</span>
                              <span className="font-mono text-zinc-200">
                                {(renderSettings.studioFloorRoughness ?? 0.24).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min="0.06"
                              max="0.65"
                              step="0.02"
                              value={renderSettings.studioFloorRoughness ?? 0.24}
                              onChange={(e) => onUpdateRenderSettings({ studioFloorRoughness: parseFloat(e.target.value) })}
                              className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* PRES-1: Studio Turntable Pedestal & Finish */}
                  <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                      Studio Pedestal
                    </span>
                    <div className="grid grid-cols-3 gap-1 text-[10px]">
                      {STUDIO_PEDESTAL_OPTIONS.map((ped) => {
                        const active = (renderSettings.studioPedestal || 'none') === ped.id;
                        return (
                          <button
                            key={ped.id}
                            type="button"
                            onClick={() => {
                              onUpdateRenderSettings({ studioPedestal: ped.id });
                              sounds.playClick();
                            }}
                            className={`py-1 px-1.5 border transition-colors truncate ${
                              active
                                ? 'bg-[#253244] border-[#4da3ff] text-white font-semibold'
                                : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                            }`}
                            title={ped.desc}
                          >
                            {ped.label}
                          </button>
                        );
                      })}
                    </div>
                    {(renderSettings.studioPedestal || 'none') !== 'none' && (
                      <div className="flex items-center justify-between bg-[#121418] px-2 py-1.5 border border-[#2a2e36]">
                        <span className="text-[10px] text-zinc-400">Finish</span>
                        <div className="flex items-center space-x-1.5">
                          {STUDIO_PEDESTAL_SWATCHES.map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              onClick={() => onUpdateRenderSettings({ studioPedestalColor: sw.hex })}
                              className={`w-4 h-4 border ${
                                (renderSettings.studioPedestalColor || '#1e222b').toLowerCase() === sw.hex.toLowerCase()
                                  ? 'border-[#4da3ff]'
                                  : 'border-[#2a2e36]'
                              }`}
                              style={{ backgroundColor: sw.hex }}
                              title={sw.label}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Backdrop (Solid / Gradient / Image) */}
                  <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Backdrop
                      </span>
                      {(floorMode === 'matte' || floorMode === 'reflective') && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateRenderSettings({ studioFloorMode: 'shadow' });
                            sounds.playClick();
                          }}
                          className="text-[9px] text-[#4da3ff] hover:text-white transition-colors"
                          title="Switch Studio Floor to Shadow-Only so the Backdrop fills 100% of the frame"
                        >
                          Show Full (Shadow Floor)
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'solid', label: 'Solid' },
                        { id: 'gradient', label: 'Gradient' },
                        { id: 'image', label: 'Image' },
                        { id: 'sky', label: 'Sky' },
                      ] as { id: RenderBackdropMode; label: string }[]).map(mode => (
                        <button
                          key={mode.id}
                          onClick={() => {
                            onUpdateRenderSettings({ backdropMode: mode.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            backdropMode === mode.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    {backdropMode === 'sky' && (
                      <div className="space-y-2 bg-[#121418] p-2 border border-[#2a2e36]">
                        <div className="grid grid-cols-5 gap-1">
                          {TIME_OF_DAY_PRESETS.map((p) => {
                            const active = Math.abs((renderSettings.skyTimeOfDay ?? 15.5) - p.hours) < 0.48;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  onUpdateRenderSettings({
                                    skyTimeOfDay: p.hours,
                                    skyCloudCoverage: p.cloudCoverage,
                                    skyCloudDensity: p.cloudDensity,
                                    skySyncSun: true,
                                  });
                                  sounds.playClick();
                                }}
                                className={`flex flex-col items-center p-1 border transition ${
                                  active
                                    ? 'border-[#4da3ff] bg-[#1c2635] text-white'
                                    : 'border-[#2a2e36] text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                                }`}
                                title={`${p.label} (${formatTimeOfDay(p.hours)})`}
                              >
                                <span
                                  className="w-full h-3 mb-1 border border-black/40"
                                  style={{ background: p.swatch }}
                                />
                                <span className="text-[9px] leading-none">{p.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div>
                          <div className="flex justify-between text-[10px] mb-0.5">
                            <span className="text-zinc-400">Time of Day</span>
                            <span className="font-mono text-zinc-200">
                              {formatTimeOfDay(renderSettings.skyTimeOfDay ?? 15.5)} ·{' '}
                              {getTimeOfDayPhaseLabel(renderSettings.skyTimeOfDay ?? 15.5)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min="0"
                            max="24"
                            step="0.1"
                            value={renderSettings.skyTimeOfDay ?? 15.5}
                            onChange={(e) =>
                              onUpdateRenderSettings({ skyTimeOfDay: parseFloat(e.target.value) })
                            }
                            className="w-full accent-[#4da3ff] bg-[#1a1d24] h-1.5 cursor-pointer"
                          />
                        </div>

                        <label className="flex items-center justify-between cursor-pointer text-[10px]">
                          <span className="text-zinc-300">Sync Sun &amp; Night Moonlight</span>
                          <input
                            type="checkbox"
                            checked={renderSettings.skySyncSun !== false}
                            onChange={(e) =>
                              onUpdateRenderSettings({ skySyncSun: e.target.checked })
                            }
                            className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                          />
                        </label>

                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#232730]">
                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="text-zinc-400">Clouds</span>
                              <span className="font-mono text-zinc-200">
                                {Math.round((renderSettings.skyCloudCoverage ?? 0.48) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.02"
                              value={renderSettings.skyCloudCoverage ?? 0.48}
                              onChange={(e) =>
                                onUpdateRenderSettings({
                                  skyCloudCoverage: parseFloat(e.target.value),
                                })
                              }
                              className="w-full accent-[#4da3ff] bg-[#1a1d24] h-1.5 cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="text-zinc-400">Thickness</span>
                              <span className="font-mono text-zinc-200">
                                {Math.round((renderSettings.skyCloudDensity ?? 0.68) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.02"
                              value={renderSettings.skyCloudDensity ?? 0.68}
                              onChange={(e) =>
                                onUpdateRenderSettings({
                                  skyCloudDensity: parseFloat(e.target.value),
                                })
                              }
                              className="w-full accent-[#4da3ff] bg-[#1a1d24] h-1.5 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {backdropMode === 'solid' && (
                      <div className="flex items-center justify-between bg-[#121418] px-2 py-1.5 border border-[#2a2e36]">
                        <div className="flex items-center space-x-1.5">
                          {[
                            { hex: '#111317', label: 'Graphite' },
                            { hex: '#000000', label: 'Void' },
                            { hex: '#1c2026', label: 'Slate' },
                            { hex: '#2e3440', label: 'Nord' },
                            { hex: '#e5e7eb', label: 'Studio White' },
                          ].map(bg => (
                            <button
                              key={bg.hex}
                              onClick={() => onUpdateRenderSettings({ backdropColor: bg.hex })}
                              className={`w-5 h-5 border transition ${
                                renderSettings.backdropColor === bg.hex
                                  ? 'border-[#4da3ff] ring-1 ring-[#4da3ff]'
                                  : 'border-[#2a2e36]'
                              }`}
                              style={{ backgroundColor: bg.hex }}
                              title={bg.label}
                            />
                          ))}
                        </div>
                        <label className="relative w-6 h-5 border border-white/25 cursor-pointer overflow-hidden" title="Pick Solid Color">
                          <div className="w-full h-full" style={{ backgroundColor: renderSettings.backdropColor }} />
                          <input
                            type="color"
                            value={renderSettings.backdropColor}
                            onChange={(e) => onUpdateRenderSettings({ backdropColor: e.target.value })}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                        </label>
                      </div>
                    )}

                    {backdropMode === 'gradient' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between bg-[#121418] p-2 border border-[#2a2e36] space-x-2">
                          <label className="flex-1 flex items-center justify-between text-[10px] text-zinc-400 cursor-pointer">
                            <span>Top</span>
                            <span className="relative w-8 h-5 border border-white/25 overflow-hidden">
                              <span className="block w-full h-full" style={{ backgroundColor: renderSettings.backdropColor }} />
                              <input
                                type="color"
                                value={renderSettings.backdropColor}
                                onChange={(e) => onUpdateRenderSettings({ backdropColor: e.target.value })}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                              />
                            </span>
                          </label>
                          <label className="flex-1 flex items-center justify-between text-[10px] text-zinc-400 cursor-pointer">
                            <span>Bottom</span>
                            <span className="relative w-8 h-5 border border-white/25 overflow-hidden">
                              <span className="block w-full h-full" style={{ backgroundColor: renderSettings.backdropColor2 || '#232834' }} />
                              <input
                                type="color"
                                value={renderSettings.backdropColor2 || '#232834'}
                                onChange={(e) => onUpdateRenderSettings({ backdropColor2: e.target.value })}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                              />
                            </span>
                          </label>
                        </div>

                        <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                          {(['vertical', 'radial'] as const).map(style => (
                            <button
                              key={style}
                              onClick={() => onUpdateRenderSettings({ backdropGradientStyle: style })}
                              className={`py-1 capitalize border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                                (renderSettings.backdropGradientStyle || 'vertical') === style
                                  ? 'bg-[#253244] text-white font-semibold'
                                  : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {style}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-5 gap-1">
                          {GRADIENT_PRESETS.map(p => (
                            <button
                              key={p.label}
                              onClick={() =>
                                onUpdateRenderSettings({
                                  backdropColor: p.top,
                                  backdropColor2: p.bottom,
                                  backdropGradientStyle: p.style,
                                })
                              }
                              className="h-5 border border-[#2a2e36] hover:border-[#4da3ff] transition"
                              style={{
                                background: p.style === 'radial'
                                  ? `radial-gradient(circle, ${p.bottom}, ${p.top})`
                                  : `linear-gradient(to bottom, ${p.top}, ${p.bottom})`,
                              }}
                              title={p.label}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {backdropMode === 'image' && (
                      <div className="space-y-2">
                        <div
                          onClick={() => backdropFileInputRef.current?.click()}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setIsDraggingBackdrop(true);
                          }}
                          onDragLeave={() => setIsDraggingBackdrop(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setIsDraggingBackdrop(false);
                            handleBackdropImageFile(e.dataTransfer.files?.[0]);
                          }}
                          className={`border border-dashed p-3 flex flex-col items-center justify-center cursor-pointer transition text-center space-y-1 ${
                            isDraggingBackdrop
                              ? 'border-[#4da3ff] bg-[#1e2633]'
                              : 'border-[#3c424e] hover:border-[#4da3ff] bg-[#121418]'
                          }`}
                        >
                          {renderSettings.backdropImage ? (
                            <div className="w-full flex items-center space-x-2">
                              <img
                                src={renderSettings.backdropImage}
                                alt="Backdrop preview"
                                className="w-10 h-10 object-cover border border-[#2a2e36] shrink-0"
                              />
                              <div className="flex-1 text-left min-w-0">
                                <div className="text-[10px] font-medium text-zinc-200 truncate">Image loaded</div>
                                <div className="text-[9px] text-zinc-500">Click or drop to replace</div>
                              </div>
                            </div>
                          ) : (
                            <>
                              <Upload className="w-4 h-4 text-zinc-400" />
                              <span className="text-[10px] text-zinc-300 font-medium">Drop image or browse</span>
                              <span className="text-[9px] text-zinc-500">PNG · JPG · WEBP</span>
                            </>
                          )}
                          <input
                            ref={backdropFileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              handleBackdropImageFile(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </div>

                        {renderSettings.backdropImage && (
                          <div className="flex items-center space-x-1.5">
                            <div className="flex-1 grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                              {(['cover', 'contain'] as const).map(fit => (
                                <button
                                  key={fit}
                                  onClick={() => onUpdateRenderSettings({ backdropImageFit: fit })}
                                  className={`py-1 capitalize border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                                    (renderSettings.backdropImageFit || 'cover') === fit
                                      ? 'bg-[#253244] text-white font-semibold'
                                      : 'text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {fit}
                                </button>
                              ))}
                            </div>
                            <button
                              onClick={() => onUpdateRenderSettings({ backdropImage: null })}
                              className="px-2 py-1 bg-[#121418] hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-[#2a2e36] text-[10px] transition flex items-center space-x-1"
                              title="Clear Backdrop Image"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {/* ================= TAB 2: MATTER (Single Scene Palette + Physical Materials) ================= */}
        {activeTab === 'matter' && (
          <div className="space-y-3">
            {/* Active Swatch + Color Picker + Model Pipette */}
            <div className="flex items-center space-x-2 bg-[#121418] p-2 border border-[#2a2e36]">
              <label className="relative w-8 h-8 border border-white/25 shrink-0 cursor-pointer overflow-hidden" title="Click to change color">
                <div className="w-full h-full" style={{ backgroundColor: activeColor.hex }} />
                <input
                  type="color"
                  value={activeColor.hex}
                  onChange={(e) => {
                    pendingColorSlotRef.current = null;
                    const hex = e.target.value;
                    const rgb = hexToRgb(hex);
                    onUpdatePaletteColor(activeColorIndex, { hex, r: rgb.r, g: rgb.g, b: rgb.b });
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-semibold text-zinc-100 truncate">{activeColor.hex.toUpperCase()}</span>
                  <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                    {activeColorVoxelCount > 0 ? `${activeColorVoxelCount.toLocaleString()} vx` : 'Unused'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="capitalize truncate">{activeMaterialType}</span>
                  <span className="text-[9px] text-zinc-500 shrink-0">#{activeColorIndex}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onTogglePickColor?.(!isPickingColor);
                  sounds.playClick();
                }}
                className={`h-8 px-2 flex items-center space-x-1 border text-[10px] font-medium shrink-0 transition cursor-pointer ${
                  isPickingColor
                    ? 'bg-[#253244] border-[#4da3ff] text-[#7cc0ff] shadow-[0_0_8px_rgba(77,163,255,0.28)]'
                    : 'bg-[#181a1f] hover:bg-[#222630] border-[#2a2e36] hover:border-[#3c424e] text-zinc-300 hover:text-white'
                }`}
                title={isPickingColor ? 'Cancel color pipette (Esc)' : 'Pick color directly from 3D model'}
              >
                <Pipette className="w-3.5 h-3.5" />
                <span>{isPickingColor ? 'Pick…' : 'Pick'}</span>
              </button>
            </div>

            {/* Single Clean Scene Palette (Model Colors + Add Color) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                  Scene Palette ({visiblePaletteSlots.length})
                </span>
                <div className="flex items-center space-x-1">
                  {unusedVisibleSlots.length > 0 && visiblePaletteSlots.length > 1 && (
                    <button
                      onClick={handleCleanUnusedColors}
                      className="px-1.5 py-0.5 text-[9px] bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-zinc-400 hover:text-zinc-200 transition"
                      title="Remove unused colors from palette"
                    >
                      Clean Unused
                    </button>
                  )}
                  <button
                    onClick={handleAddSceneColor}
                    disabled={visiblePaletteSlots.length >= 255}
                    className="flex items-center space-x-1 px-1.5 py-0.5 text-[10px] bg-[#253244] hover:bg-[#2d3d52] border border-[#3b5272] text-white font-medium transition disabled:opacity-40"
                    title="Add a new color to your scene palette"
                  >
                    <Plus className="w-3 h-3 text-[#4da3ff]" />
                    <span>Add Color</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1.5 bg-[#121418] p-1.5 border border-[#2a2e36]">
                {visiblePaletteSlots.map((slotIdx) => {
                  const c = palette[slotIdx];
                  if (!c) return null;
                  const isSelected = slotIdx === activeColorIndex;
                  const mType = resolveMaterialType(c);
                  const count = usedColorCounts[slotIdx] || 0;
                  const canRemove = count === 0 && visiblePaletteSlots.length > 1;
                  return (
                    <div key={slotIdx} className="relative group">
                      <button
                        type="button"
                        onClick={() => {
                          pendingColorSlotRef.current = null;
                          if (isPickingColor) onTogglePickColor?.(false);
                          onSelectColor(slotIdx);
                          sounds.playClick();
                        }}
                        className={`w-full h-7 relative transition-transform block ${
                          isSelected
                            ? 'ring-2 ring-white z-10 scale-[1.04]'
                            : 'hover:ring-1 hover:ring-white/60'
                        }`}
                        style={{
                          backgroundColor: c.hex,
                          opacity: (mType === 'glass' || mType === 'water') ? 0.72 : 1,
                        }}
                        title={`#${slotIdx} ${c.hex.toUpperCase()} (${mType}) · ${count > 0 ? `${count.toLocaleString()} voxels` : 'Unused'}`}
                      >
                        {/* Subtle material indicator corner dot */}
                        {mType !== 'diffuse' && (
                          <span
                            className={`absolute bottom-0.5 right-0.5 w-1.5 h-1.5 ${
                              mType === 'emissive'
                                ? 'bg-white'
                                : mType === 'water'
                                ? 'bg-sky-200'
                                : mType === 'glass'
                                ? 'bg-cyan-100 border border-black/40'
                                : 'bg-amber-300'
                            }`}
                          />
                        )}
                      </button>
                      {canRemove && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveUnusedSlot(slotIdx);
                          }}
                          className="hidden group-hover:flex absolute -top-1 -right-1 w-3.5 h-3.5 items-center justify-center bg-[#181a1f] border border-[#3c424e] text-zinc-300 hover:text-red-400 z-20"
                          title="Remove unused color"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {visiblePaletteSlots.length < 255 && (
                  <button
                    type="button"
                    onClick={handleAddSceneColor}
                    className="w-full h-7 flex items-center justify-center bg-[#181a1f] hover:bg-[#253244] border border-dashed border-[#3c424e] hover:border-[#4da3ff] text-zinc-400 hover:text-white transition"
                    title="Add new color"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* MagicaVoxel Material Type Selector */}
            <div className="pt-2 border-t border-[#2a2e36] space-y-2.5">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 block">
                  Material Shader
                </span>
                <div className="grid grid-cols-5 bg-[#121418] border border-[#2a2e36] text-[10px]">
                  {([
                    { id: 'diffuse', label: 'Matte' },
                    { id: 'metal', label: 'Metal' },
                    { id: 'glass', label: 'Glass' },
                    { id: 'water', label: 'Water' },
                    { id: 'emissive', label: 'Glow' },
                  ] as { id: VoxelMaterialType; label: string }[]).map(mat => (
                    <button
                      key={mat.id}
                      onClick={() => applyMaterialPreset(mat.id)}
                      className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                        activeMaterialType === mat.id
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {mat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Physical Surface Sliders */}
              <div className="space-y-2">
                <div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-zinc-400">Roughness</span>
                    <span className="font-mono text-zinc-200">{activeColor.roughness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.04"
                    max="1"
                    step="0.02"
                    value={activeColor.roughness}
                    onChange={(e) => onUpdatePaletteColor(activeColorIndex, { roughness: parseFloat(e.target.value) })}
                    className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                  />
                </div>

                {(activeMaterialType === 'diffuse' || activeMaterialType === 'metal') && (
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Metalness</span>
                      <span className="font-mono text-zinc-200">{activeColor.metalness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.02"
                      value={activeColor.metalness}
                      onChange={(e) => onUpdatePaletteColor(activeColorIndex, { metalness: parseFloat(e.target.value) })}
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                )}

                {activeMaterialType === 'emissive' && (
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Emission Power</span>
                      <span className="font-mono text-zinc-200">{activeColor.emissive.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="4.0"
                      step="0.05"
                      value={activeColor.emissive}
                      onChange={(e) => onUpdatePaletteColor(activeColorIndex, { emissive: parseFloat(e.target.value) })}
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                )}

                {(activeMaterialType === 'glass' || activeMaterialType === 'water') && (
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Opacity</span>
                      <span className="font-mono text-zinc-200">{(activeColor.opacity ?? 0.5).toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0.15"
                      max="0.95"
                      step="0.02"
                      value={activeColor.opacity ?? 0.5}
                      onChange={(e) => {
                        const op = parseFloat(e.target.value);
                        onUpdatePaletteColor(activeColorIndex, { opacity: op, a: Math.round(op * 255) });
                      }}
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 3: LIGHT (Studio Rigs, Sun, Atmosphere, Fog, Water & FX) ================= */}
        {activeTab === 'light' && (
          <div className="space-y-3">
            {/* 1-Click Studio Lighting & HDRI Rigs */}
            <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Studio Lighting Rigs
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {STUDIO_LIGHTING_PRESETS.map((rig) => {
                  const floorMode = renderSettings.studioFloorMode || 'matte';
                  const isActive =
                    renderSettings.studioHdriPreset === rig.hdri &&
                    (rig.id !== 'shadow-cyclorama'
                      ? floorMode !== 'shadow'
                      : floorMode === 'shadow');
                  return (
                    <button
                      key={rig.id}
                      type="button"
                      onClick={() => {
                        onUpdateRenderSettings(rig.patch);
                        sounds.playClick();
                      }}
                      className={`p-1.5 text-left border transition-colors ${
                        isActive
                          ? 'bg-[#253244] border-[#4da3ff]'
                          : 'bg-[#121418] border-[#2a2e36] hover:border-[#3c424e]'
                      }`}
                    >
                      <div
                        className="h-2.5 w-full mb-1 border border-black/40"
                        style={{
                          background: `linear-gradient(110deg, ${rig.swatch[0]} 0%, ${rig.swatch[1]} 100%)`,
                        }}
                      />
                      <div className="text-[10px] font-semibold text-zinc-100 truncate leading-tight">
                        {rig.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sun & Environment */}
            <div className="space-y-2">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Sun &amp; Environment
              </span>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Sun Intensity</span>
                  <span className="font-mono text-zinc-200">{renderSettings.keyLightIntensity.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="4.0"
                  step="0.1"
                  value={renderSettings.keyLightIntensity}
                  onChange={(e) => onUpdateRenderSettings({ keyLightIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Sun Softness (GI)</span>
                  <span className="font-mono text-zinc-200">
                    {(renderSettings.ptSunSoftness ?? 5.5).toFixed(1)}°
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="18"
                  step="0.5"
                  value={renderSettings.ptSunSoftness ?? 5.5}
                  onChange={(e) =>
                    onUpdateRenderSettings({ ptSunSoftness: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Sun Azimuth</span>
                  <span className="font-mono text-zinc-200">{renderSettings.sunAzimuth ?? 42}°</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="2"
                  value={renderSettings.sunAzimuth ?? 42}
                  onChange={(e) => onUpdateRenderSettings({ sunAzimuth: parseInt(e.target.value, 10) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Sun Elevation</span>
                  <span className="font-mono text-zinc-200">{renderSettings.sunElevation ?? 54}°</span>
                </div>
                <input
                  type="range"
                  min="12"
                  max="85"
                  step="1"
                  value={renderSettings.sunElevation ?? 54}
                  onChange={(e) => onUpdateRenderSettings({ sunElevation: parseInt(e.target.value, 10) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Ambient Light</span>
                  <span className="font-mono text-zinc-200">{(renderSettings.envIntensity ?? 0.65).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1.5"
                  step="0.05"
                  value={renderSettings.envIntensity ?? 0.65}
                  onChange={(e) => onUpdateRenderSettings({ envIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Voxel AO (Corner Shadows)</span>
                  <span className="font-mono text-zinc-200">
                    {Math.round((renderSettings.aoIntensity ?? 0.65) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={renderSettings.aoIntensity ?? 0.65}
                  onChange={(e) => onUpdateRenderSettings({ aoIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>
            </div>

            {/* Atmosphere, Fog & Scene FX */}
            <div className="space-y-2 pt-2 border-t border-[#2a2e36]">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Atmosphere &amp; Fog
              </span>

              {/* AV-2: Volumetric Fog & Crepuscular God-Rays */}
              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-200 font-medium">Volumetric Fog &amp; God-Rays</span>
                <input
                  type="checkbox"
                  checked={!!renderSettings.volumetricFog}
                  onChange={(e) => onUpdateRenderSettings({ volumetricFog: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              {renderSettings.volumetricFog && (
                <div className="space-y-2 bg-[#121418] p-2 border border-[#2a2e36]">
                  <div className="grid grid-cols-3 gap-1">
                    {VOLUMETRIC_FOG_PRESETS.map((vp) => (
                      <button
                        key={vp.id}
                        type="button"
                        onClick={() => {
                          onUpdateRenderSettings({
                            volFogDensity: vp.volFogDensity,
                            volFogAnisotropy: vp.volFogAnisotropy,
                            volFogHeight: vp.volFogHeight,
                            volFogGodRays: vp.volFogGodRays,
                            volFogColor: vp.volFogColor,
                          });
                          sounds.playClick();
                        }}
                        className="py-1 px-1 text-[9px] font-medium bg-[#1a1e26] border border-[#2a2e36] hover:border-[#4da3ff] text-zinc-300 hover:text-white transition-colors truncate"
                      >
                        {vp.label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Mist Density</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round(((renderSettings.volFogDensity ?? 0.014) / 0.045) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.002"
                      max="0.045"
                      step="0.001"
                      value={renderSettings.volFogDensity ?? 0.014}
                      onChange={(e) =>
                        onUpdateRenderSettings({ volFogDensity: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#4da3ff] bg-[#1a1d24] h-1.5 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">God-Ray Scatter</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round((renderSettings.volFogAnisotropy ?? 0.72) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.05"
                      max="0.88"
                      step="0.02"
                      value={renderSettings.volFogAnisotropy ?? 0.72}
                      onChange={(e) =>
                        onUpdateRenderSettings({ volFogAnisotropy: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#4da3ff] bg-[#1a1d24] h-1.5 cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Sun Shafts</span>
                        <span className="font-mono text-zinc-200">
                          {(renderSettings.volFogGodRays ?? 1.4).toFixed(1)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.2"
                        max="2.5"
                        step="0.1"
                        value={renderSettings.volFogGodRays ?? 1.4}
                        onChange={(e) =>
                          onUpdateRenderSettings({ volFogGodRays: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#4da3ff] bg-[#1a1d24] h-1.5 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Mist Height</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round(renderSettings.volFogHeight ?? 22)} vx
                        </span>
                      </div>
                      <input
                        type="range"
                        min="4"
                        max="90"
                        step="2"
                        value={renderSettings.volFogHeight ?? 22}
                        onChange={(e) =>
                          onUpdateRenderSettings({ volFogHeight: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#4da3ff] bg-[#1a1d24] h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-[#232730]">
                    <span className="text-[10px] text-zinc-400">Mist Tint</span>
                    <div className="flex items-center space-x-1">
                      {['#c8def6', '#ffe0b2', '#8eb2d9', '#d8b4fe', '#99f6e4'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => onUpdateRenderSettings({ volFogColor: hex })}
                          className={`w-4 h-4 border ${
                            (renderSettings.volFogColor || '#c8def6').toLowerCase() === hex
                              ? 'border-[#4da3ff] ring-1 ring-[#4da3ff]'
                              : 'border-[#2a2e36]'
                          }`}
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                      <label className="relative w-5 h-4 border border-white/25 cursor-pointer overflow-hidden">
                        <span
                          className="block w-full h-full"
                          style={{ backgroundColor: renderSettings.volFogColor || '#c8def6' }}
                        />
                        <input
                          type="color"
                          value={renderSettings.volFogColor || '#c8def6'}
                          onChange={(e) => onUpdateRenderSettings({ volFogColor: e.target.value })}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* MV-7 Distance Fog */}
              <label className="flex items-center justify-between cursor-pointer text-[11px] pt-1 border-t border-[#232730]">
                <span className="text-zinc-300">Distance Fog</span>
                <input
                  type="checkbox"
                  checked={!!renderSettings.fogEnabled}
                  onChange={(e) => onUpdateRenderSettings({ fogEnabled: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              {renderSettings.fogEnabled && !renderSettings.volumetricFog && (
                <div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-zinc-400">Fog Density</span>
                    <span className="font-mono text-zinc-200">
                      {Math.round(((renderSettings.fogDensity ?? 0.008) / 0.025) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.001"
                    max="0.025"
                    step="0.001"
                    value={renderSettings.fogDensity ?? 0.008}
                    onChange={(e) => onUpdateRenderSettings({ fogDensity: parseFloat(e.target.value) })}
                    className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                  />
                </div>
              )}

              {/* AV-2: Enhanced Water Waves & Reflections */}
              <label className="flex items-center justify-between cursor-pointer text-[11px] pt-1 border-t border-[#232730]">
                <span className="text-zinc-300">Water Waves &amp; Sparkle</span>
                <input
                  type="checkbox"
                  checked={renderSettings.waterWaves !== false}
                  onChange={(e) => onUpdateRenderSettings({ waterWaves: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              {renderSettings.waterWaves !== false && (
                <div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-zinc-400">Wave Ripples</span>
                    <span className="font-mono text-zinc-200">
                      {Math.round((renderSettings.waterWaveStrength ?? 0.42) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="1"
                    step="0.05"
                    value={renderSettings.waterWaveStrength ?? 0.42}
                    onChange={(e) =>
                      onUpdateRenderSettings({ waterWaveStrength: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                  />
                </div>
              )}

              {/* FX-1: Voxel Particle Emitters (Fire, Smoke, Sparks, Rain, Snow) */}
              {onChangeParticleEmitters && (
                <div className="pt-3 border-t border-[#2a2e36] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                      <Flame className="w-3 h-3 text-amber-400" />
                      <span>Voxel Particles (FX)</span>
                    </span>
                    <span className="font-mono text-[9px] text-zinc-500">
                      {particleEmitters.length} active
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-1">
                    {PARTICLE_PRESETS.map((preset) => (
                      <button
                        key={preset.type}
                        type="button"
                        onClick={() => {
                          const anchorNode = nodes.find((n) => n.id === activeNodeId) || nodes[0];
                          const anchorPos: [number, number, number] = anchorNode
                            ? [
                                anchorNode.position[0] + Math.round(anchorNode.size[0] * 0.5),
                                anchorNode.position[1],
                                anchorNode.position[2] + Math.round(anchorNode.size[2] * 0.5),
                              ]
                            : [0, 0, 0];
                          const sameCount =
                            particleEmitters.filter((e) => e.type === preset.type).length + 1;
                          const created = createParticleEmitter(preset.type, anchorPos, sameCount);
                          onChangeParticleEmitters((prev) => [...prev, created]);
                          setSelectedEmitterId(created.id);
                          sounds.playClick();
                        }}
                        title={`Add ${preset.label} voxel particle emitter`}
                        className="py-1 px-1 bg-[#121418] hover:bg-[#1c2330] border border-[#2a2e36] hover:border-[#4da3ff] text-[9px] text-zinc-200 flex flex-col items-center space-y-0.5 transition"
                      >
                        <span
                          className="w-2 h-2 border border-white/25"
                          style={{ backgroundColor: preset.accentHex }}
                        />
                        <span>+{preset.label}</span>
                      </button>
                    ))}
                  </div>

                  {particleEmitters.length > 0 && (() => {
                    const activeEmitter =
                      particleEmitters.find((e) => e.id === selectedEmitterId) ||
                      particleEmitters[0];
                    const updateActiveEmitter = (patch: Partial<VoxelParticleEmitter>) => {
                      onChangeParticleEmitters((prev) =>
                        prev.map((e) => (e.id === activeEmitter.id ? { ...e, ...patch } : e))
                      );
                    };

                    return (
                      <div className="space-y-2">
                        <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                          {particleEmitters.map((em) => {
                            const isSel = em.id === activeEmitter.id;
                            const meta = PARTICLE_PRESETS.find((p) => p.type === em.type);
                            return (
                              <div
                                key={em.id}
                                onClick={() => {
                                  setSelectedEmitterId(em.id);
                                  sounds.playTick();
                                }}
                                className={`flex items-center justify-between px-1.5 py-1 border text-[10px] cursor-pointer transition ${
                                  isSel
                                    ? 'bg-[#1c2838] border-[#4da3ff] text-white'
                                    : 'bg-[#121418] border-[#2a2e36] text-zinc-300 hover:border-zinc-500'
                                }`}
                              >
                                <div className="flex items-center space-x-1.5 min-w-0">
                                  <span
                                    className="w-2 h-2 shrink-0 border border-white/20"
                                    style={{ backgroundColor: em.colorHex || meta?.accentHex || '#ff7a1c' }}
                                  />
                                  <span className={`truncate ${em.enabled ? '' : 'line-through text-zinc-500'}`}>
                                    {em.name}
                                  </span>
                                </div>
                                <div className="flex items-center space-x-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      onChangeParticleEmitters((prev) =>
                                        prev.map((item) =>
                                          item.id === em.id ? { ...item, enabled: !item.enabled } : item
                                        )
                                      );
                                      sounds.playTick();
                                    }}
                                    title={em.enabled ? 'Mute emitter' : 'Enable emitter'}
                                    className="p-0.5 text-zinc-400 hover:text-white"
                                  >
                                    {em.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-zinc-600" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      onChangeParticleEmitters((prev) => prev.filter((item) => item.id !== em.id));
                                      sounds.playClick();
                                    }}
                                    title="Remove emitter"
                                    className="p-0.5 text-zinc-400 hover:text-red-400"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2 text-[10px]">
                          <div className="grid grid-cols-3 gap-1">
                            {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                              <div key={axis} className="space-y-0.5">
                                <span className="text-[9px] text-zinc-500 font-mono">Pos {axis}</span>
                                <input
                                  type="number"
                                  step={1}
                                  value={Math.round(activeEmitter.position[idx])}
                                  onChange={(e) => {
                                    const v = parseFloat(e.target.value);
                                    const nextPos: [number, number, number] = [...activeEmitter.position];
                                    nextPos[idx] = Number.isFinite(v) ? v : 0;
                                    updateActiveEmitter({ position: nextPos });
                                  }}
                                  className="w-full bg-[#0e1014] border border-[#2a2e36] focus:border-[#4da3ff] px-1 py-0.5 font-mono text-[10px] text-zinc-200 outline-none"
                                />
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="flex justify-between text-[9px] mb-0.5">
                                <span className="text-zinc-400">Density</span>
                                <span className="font-mono text-zinc-200">{Math.round(activeEmitter.density)}</span>
                              </div>
                              <input
                                type="range"
                                min={10}
                                max={240}
                                step={5}
                                value={activeEmitter.density}
                                onChange={(e) => updateActiveEmitter({ density: parseInt(e.target.value, 10) })}
                                className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[9px] mb-0.5">
                                <span className="text-zinc-400">Speed</span>
                                <span className="font-mono text-zinc-200">{activeEmitter.speed.toFixed(1)}×</span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={3.0}
                                step={0.1}
                                value={activeEmitter.speed}
                                onChange={(e) => updateActiveEmitter({ speed: parseFloat(e.target.value) })}
                                className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="flex justify-between text-[9px] mb-0.5">
                                <span className="text-zinc-400">Height</span>
                                <span className="font-mono text-zinc-200">{Math.round(activeEmitter.height)}</span>
                              </div>
                              <input
                                type="range"
                                min={6}
                                max={96}
                                step={2}
                                value={activeEmitter.height}
                                onChange={(e) => updateActiveEmitter({ height: parseInt(e.target.value, 10) })}
                                className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[9px] mb-0.5">
                                <span className="text-zinc-400">Cube Size</span>
                                <span className="font-mono text-zinc-200">{activeEmitter.voxelSize.toFixed(2)}</span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={2.5}
                                step={0.05}
                                value={activeEmitter.voxelSize}
                                onChange={(e) => updateActiveEmitter({ voxelSize: parseFloat(e.target.value) })}
                                className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="flex justify-between text-[9px] mb-0.5">
                                <span className="text-zinc-400">Spread X/Z</span>
                                <span className="font-mono text-zinc-200">{Math.round(activeEmitter.spread[0])}</span>
                              </div>
                              <input
                                type="range"
                                min={1}
                                max={120}
                                step={1}
                                value={activeEmitter.spread[0]}
                                onChange={(e) => {
                                  const v = parseInt(e.target.value, 10);
                                  updateActiveEmitter({ spread: [v, activeEmitter.spread[1], v] });
                                }}
                                className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                              />
                            </div>

                            <div className="flex flex-col justify-between">
                              <span className="text-[9px] text-zinc-400">Custom Tint</span>
                              <div className="flex items-center space-x-1">
                                <input
                                  type="color"
                                  value={
                                    activeEmitter.colorHex ||
                                    PARTICLE_PRESETS.find((p) => p.type === activeEmitter.type)?.accentHex ||
                                    '#ff7a1c'
                                  }
                                  onChange={(e) => updateActiveEmitter({ colorHex: e.target.value })}
                                  className="w-6 h-4 bg-transparent border border-[#2a2e36] cursor-pointer"
                                />
                                {activeEmitter.colorHex && (
                                  <button
                                    type="button"
                                    onClick={() => updateActiveEmitter({ colorHex: undefined })}
                                    className="px-1 py-0.5 bg-[#1b2029] hover:bg-[#253244] border border-[#2a2e36] text-[9px] text-zinc-300"
                                  >
                                    Auto
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 4: CAMERA (Frame, Lens, Exposure, Bloom, Focus & Tilt-Shift, Bokeh) ================= */}
        {activeTab === 'camera' && (() => {
          const aspectRatio = renderSettings.aspectRatio || '16:9';
          const resolutionPreset = renderSettings.resolutionPreset || '1080p';
          return (
            <div className="space-y-3.5">
              {/* Frame & Resolution */}
              <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Frame &amp; Resolution
                  </span>
                  <span className="font-mono text-[10px] text-[#4da3ff]">
                    {exportDims.width} × {exportDims.height}
                  </span>
                </div>

                <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[10px]">
                  {(['free', '16:9', '9:16', '1:1'] as RenderAspectRatio[]).map(ratio => (
                    <button
                      key={ratio}
                      onClick={() => {
                        onUpdateRenderSettings({ aspectRatio: ratio });
                        sounds.playClick();
                      }}
                      className={`py-1 border-r last:border-r-0 border-[#2a2e36] font-mono transition-colors ${
                        aspectRatio === ratio
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {ratio === 'free' ? 'Free' : ratio}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-5 bg-[#121418] border border-[#2a2e36] text-[10px]">
                  {(['720p', '1080p', '1440p', '4k', '8k'] as RenderResolutionPreset[]).map(res => (
                    <button
                      key={res}
                      onClick={() => {
                        onUpdateRenderSettings({ resolutionPreset: res });
                        sounds.playClick();
                      }}
                      className={`py-1 border-r last:border-r-0 border-[#2a2e36] font-mono uppercase transition-colors ${
                        resolutionPreset === res
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                      title={
                        res === '4k' || res === '8k'
                          ? `${res.toUpperCase()} Seamless Tiled High-Res Render (timeout-safe)`
                          : res.toUpperCase()
                      }
                    >
                      {res}
                    </button>
                  ))}
                </div>
                {(exportDims.width > 1920 || exportDims.height > 1920) && (
                  <div className="text-[9px] text-zinc-400 flex items-center justify-between">
                    <span>Auto-Tiled High-Res Export</span>
                    <span className="font-mono text-[#4da3ff]">GPU-Safe Stitch</span>
                  </div>
                )}
              </div>

              {/* Lens, Exposure & Optical Bloom */}
              <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                  Lens &amp; Exposure
                </span>

                <div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-zinc-400">Camera FOV</span>
                    <span className="font-mono text-zinc-200">{renderSettings.fov}°</span>
                  </div>
                  <input
                    type="range"
                    min="20"
                    max="85"
                    step="1"
                    value={renderSettings.fov}
                    onChange={(e) => onUpdateRenderSettings({ fov: parseInt(e.target.value, 10) })}
                    className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-zinc-400">Exposure (GI)</span>
                    <span className="font-mono text-zinc-200">
                      {(renderSettings.ptExposure ?? 1.08).toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.6"
                    max="1.8"
                    step="0.04"
                    value={renderSettings.ptExposure ?? 1.08}
                    onChange={(e) =>
                      onUpdateRenderSettings({ ptExposure: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                  />
                </div>

                <label className="flex items-center justify-between cursor-pointer text-[11px] pt-1 border-t border-[#232730]">
                  <span className="text-zinc-300">Optical Lens Bloom</span>
                  <input
                    type="checkbox"
                    checked={renderSettings.bloomGlow}
                    onChange={(e) => onUpdateRenderSettings({ bloomGlow: e.target.checked })}
                    className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                  />
                </label>

                {renderSettings.bloomGlow && (
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Bloom Strength</span>
                      <span className="font-mono text-zinc-200">{renderSettings.bloomIntensity.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1.5"
                      step="0.05"
                      value={renderSettings.bloomIntensity}
                      onChange={(e) => onUpdateRenderSettings({ bloomIntensity: parseFloat(e.target.value) })}
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                )}
              </div>

              {/* Interactive Focus & Tilt-Shift ("X" Target) */}
              <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5">
                    <Crosshair className="w-3 h-3 text-[#4da3ff]" />
                    <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                      Focus &amp; Tilt-Shift
                    </span>
                  </div>
                  {(renderSettings.focusMode || 'off') !== 'off' && (
                    <span className="font-mono text-[9px] text-zinc-500">
                      X {Math.round((renderSettings.focusPoint?.[0] ?? 0.5) * 100)}% · Y {Math.round((renderSettings.focusPoint?.[1] ?? 0.5) * 100)}%
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'circle', label: 'Circle' },
                      { id: 'box', label: 'Box' },
                      { id: 'tiltshift', label: 'Tilt' },
                    ] as { id: RenderFocusMode; label: string }[]
                  ).map((m) => {
                    const activeMode = renderSettings.focusMode || 'off';
                    const isSelected = activeMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          if (m.id === 'off') {
                            onUpdateRenderSettings({ focusMode: 'off' });
                            onTogglePickFocus?.(false);
                          } else {
                            onUpdateRenderSettings({
                              focusMode: m.id,
                              focusShowGuide: activeMode === 'off' ? true : renderSettings.focusShowGuide ?? true,
                            });
                          }
                          sounds.playClick();
                        }}
                        className={`px-1.5 py-1 text-[10px] font-medium border transition ${
                          isSelected
                            ? 'bg-[#253244] border-[#4da3ff] text-white'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {(renderSettings.focusMode || 'off') !== 'off' && (
                  <div className="space-y-2 pt-0.5">
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onTogglePickFocus?.(!isPickingFocus);
                          sounds.playClick();
                        }}
                        className={`flex items-center justify-center space-x-1 px-1.5 py-1 text-[10px] font-medium border transition ${
                          isPickingFocus
                            ? 'bg-[#4da3ff] border-[#7ec0ff] text-[#090b10] font-semibold'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-200 hover:bg-[#1f2229] hover:border-[#4da3ff]'
                        }`}
                        title="Click anywhere in the viewport to place the Focus X target"
                      >
                        <Crosshair className="w-3 h-3" />
                        <span>{isPickingFocus ? 'Click View' : 'Set X'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateRenderSettings({ focusPoint: [0.5, 0.5] });
                          sounds.playTick();
                        }}
                        className="flex items-center justify-center space-x-1 px-1.5 py-1 text-[10px] font-medium bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-zinc-300 hover:text-zinc-100 transition"
                        title="Reset Focus X to viewport center"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Center</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateRenderSettings({
                            focusShowGuide: renderSettings.focusShowGuide === false,
                          });
                          sounds.playTick();
                        }}
                        className={`flex items-center justify-center space-x-1 px-1.5 py-1 text-[10px] font-medium border transition ${
                          renderSettings.focusShowGuide !== false
                            ? 'bg-[#1d2532] border-[#3b5272] text-[#7ec0ff]'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-200'
                        }`}
                        title="Show or hide the interactive X target & sharp-zone guide"
                      >
                        {renderSettings.focusShowGuide !== false ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3" />
                        )}
                        <span>Guide</span>
                      </button>
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Sharp Area</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round((renderSettings.focusSize ?? 0.18) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.04"
                        max="0.55"
                        step="0.01"
                        value={renderSettings.focusSize ?? 0.18}
                        onChange={(e) => onUpdateRenderSettings({ focusSize: parseFloat(e.target.value) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Soft Falloff</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round((renderSettings.focusFeather ?? 0.22) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.04"
                        max="0.55"
                        step="0.01"
                        value={renderSettings.focusFeather ?? 0.22}
                        onChange={(e) => onUpdateRenderSettings({ focusFeather: parseFloat(e.target.value) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Outer Blur</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round((renderSettings.focusBlur ?? 0.65) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.05"
                        max="1.0"
                        step="0.02"
                        value={renderSettings.focusBlur ?? 0.65}
                        onChange={(e) => onUpdateRenderSettings({ focusBlur: parseFloat(e.target.value) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    {renderSettings.focusMode === 'box' && (
                      <div>
                        <div className="flex justify-between text-[10px] mb-0.5">
                          <span className="text-zinc-400">Box Aspect</span>
                          <span className="font-mono text-zinc-200">
                            {(renderSettings.focusAspect ?? 1.35).toFixed(2)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0.4"
                          max="2.5"
                          step="0.05"
                          value={renderSettings.focusAspect ?? 1.35}
                          onChange={(e) => onUpdateRenderSettings({ focusAspect: parseFloat(e.target.value) })}
                          className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                        />
                      </div>
                    )}

                    {(renderSettings.focusMode === 'box' || renderSettings.focusMode === 'tiltshift') && (
                      <div>
                        <div className="flex justify-between text-[10px] mb-0.5">
                          <span className="text-zinc-400">Angle</span>
                          <span className="font-mono text-zinc-200">
                            {Math.round(renderSettings.focusAngle ?? 0)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min="-90"
                          max="90"
                          step="1"
                          value={renderSettings.focusAngle ?? 0}
                          onChange={(e) => onUpdateRenderSettings({ focusAngle: parseFloat(e.target.value) })}
                          className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                        />
                      </div>
                    )}

                    <p className="text-[10px] text-zinc-500 leading-snug">
                      Drag the <span className="text-zinc-300 font-semibold">X</span> target directly on the viewport to focus any detail in real time.
                    </p>
                  </div>
                )}
              </div>

              {/* Physical Depth of Field (Bokeh) */}
              <div className="space-y-2">
                <label className="flex items-center justify-between cursor-pointer text-[11px]">
                  <span className="text-zinc-300 font-medium">Depth of Field (Bokeh)</span>
                  <input
                    type="checkbox"
                    checked={!!renderSettings.dofEnabled}
                    onChange={(e) => onUpdateRenderSettings({ dofEnabled: e.target.checked })}
                    className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                  />
                </label>

                {renderSettings.dofEnabled && (
                  <div className="space-y-2">
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Focus Distance</span>
                        <span className="font-mono text-zinc-200">{Math.round(renderSettings.dofFocus ?? 48)} vx</span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="160"
                        step="1"
                        value={renderSettings.dofFocus ?? 48}
                        onChange={(e) => onUpdateRenderSettings({ dofFocus: parseFloat(e.target.value) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Bokeh Aperture</span>
                        <span className="font-mono text-zinc-200">
                          {Math.round((renderSettings.dofAperture ?? 0.25) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.05"
                        max="1.0"
                        step="0.05"
                        value={renderSettings.dofAperture ?? 0.25}
                        onChange={(e) => onUpdateRenderSettings({ dofAperture: parseFloat(e.target.value) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* ================= TAB 5: EXPORT (PNG, 360° VR Panorama, Video Turntable, 3D Camera Path) ================= */}
        {activeTab === 'export' && (() => {
          const panoDims = getPanoramaDimensions(panoResolution);
          const isSoloGltf = Boolean(nativeGltfAsset && !nativeGltfSettings.showWithVoxels);
          const hasGltfClips = Boolean(nativeGltfAsset && nativeGltfAsset.animationMetas.length > 0);
          return (
            <div className="space-y-3.5">
              {/* Still Image (PNG) */}
              <div className="space-y-2 pb-2.5 border-b border-[#2a2e36]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                    <ImageIcon className="w-3 h-3 text-[#4da3ff]" />
                    <span>Still Image (PNG)</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#4da3ff]">
                    {exportDims.width}×{exportDims.height}
                  </span>
                </div>

                <label className="flex items-center space-x-2 cursor-pointer text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={transparentSnapshot}
                    onChange={(e) => setTransparentSnapshot(e.target.checked)}
                    className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>Transparent Alpha PNG</span>
                </label>

                <button
                  disabled={Boolean(snapshotProgress?.active)}
                  onClick={() => onCaptureSnapshot(transparentSnapshot)}
                  className={`w-full py-1.5 px-2 font-medium text-[11px] flex items-center justify-center space-x-1.5 transition border ${
                    snapshotProgress?.done
                      ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-200'
                      : snapshotProgress?.active
                        ? 'bg-[#1b2738] border-[#4da3ff]/70 text-zinc-100 cursor-wait'
                        : 'bg-[#253244] hover:bg-[#2d3d52] text-white border-[#3b5272]'
                  }`}
                >
                  {snapshotProgress?.done ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 text-[#4da3ff]" />
                  )}
                  <span>
                    {snapshotProgress?.active
                      ? `Rendering PNG… ${snapshotProgress.percent}%`
                      : snapshotProgress?.done
                        ? 'PNG Shot Saved!'
                        : `Render PNG (${exportDims.width}×${exportDims.height})`}
                  </span>
                </button>

                {snapshotProgress?.active && (
                  <div className="space-y-1 bg-[#121418] border border-[#2a2e36] px-2 py-1.5">
                    <div className="w-full h-1.5 bg-[#1e222b] overflow-hidden">
                      <div
                        className="h-full bg-[#4da3ff] transition-[width] duration-75"
                        style={{ width: `${Math.max(4, Math.min(100, snapshotProgress.percent))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[9px] text-zinc-400 font-mono">
                      <span>
                        {snapshotProgress.totalTiles && snapshotProgress.totalTiles > 1
                          ? `Tile ${snapshotProgress.currentTile ?? 1}/${snapshotProgress.totalTiles}${
                              snapshotProgress.engine === 'pathtracer'
                                ? ` · ${snapshotProgress.currentSample}/${snapshotProgress.totalSamples} spp`
                                : ''
                            }`
                          : snapshotProgress.engine === 'pathtracer'
                            ? `GI ${snapshotProgress.currentSample}/${snapshotProgress.totalSamples} spp`
                            : 'Capturing PBR…'}
                      </span>
                      <div className="flex items-center space-x-1.5">
                        <span>{snapshotProgress.percent}%</span>
                        {onCancelSnapshot && (
                          <button
                            type="button"
                            onClick={onCancelSnapshot}
                            className="px-1 py-0.5 text-[9px] bg-[#2a181c] hover:bg-[#3f2027] border border-rose-500/50 text-rose-200"
                          >
                            Stop
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 360° Equirectangular Panorama Export (VR & Skybox) */}
              <div className="space-y-1.5 pb-2.5 border-b border-[#2a2e36]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                    <Globe className="w-3 h-3 text-[#4da3ff]" />
                    <span>360° VR / Skybox</span>
                  </span>
                  <span className="font-mono text-[9px] text-zinc-400">
                    {panoDims.width}×{panoDims.height}
                  </span>
                </div>

                <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px]">
                  {(['2k', '4k', '8k'] as PanoramaResolutionPreset[]).map((pr) => (
                    <button
                      key={pr}
                      type="button"
                      onClick={() => {
                        setPanoResolution(pr);
                        sounds.playClick();
                      }}
                      className={`py-1 border-r last:border-r-0 border-[#2a2e36] font-mono uppercase transition-colors ${
                        panoResolution === pr
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {pr} 2:1
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={Boolean(snapshotProgress?.active)}
                  onClick={() =>
                    onCaptureSnapshot(false, {
                      panorama360: true,
                      panoramaResolution: panoResolution,
                    })
                  }
                  className="w-full py-1.5 px-2 bg-[#161c26] hover:bg-[#223044] disabled:opacity-50 border border-[#2f3d52] hover:border-[#4da3ff] text-zinc-100 text-[11px] font-medium flex items-center justify-center space-x-1.5 transition-colors"
                  title="Render seamless 2:1 equirectangular 360° PNG from current camera position"
                >
                  <Globe className="w-3.5 h-3.5 text-[#4da3ff]" />
                  <span>Render 360° Panorama ({panoResolution.toUpperCase()})</span>
                </button>
              </div>

              {/* Video / 360° Turntable Export (.webm) */}
              {onExportTurntable && turntableConfig && onChangeTurntableConfig && (
                <div className="space-y-2.5 pb-2.5 border-b border-[#2a2e36]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center space-x-1">
                      <Video className="w-3 h-3 text-emerald-400" />
                      <span>Video Export (.webm)</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#4da3ff]">
                      {turntableConfig.durationSec.toFixed(1)}s
                    </span>
                  </div>

                  {/* Camera Motion: 360° Orbit vs Fixed Angle */}
                  <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeTurntableConfig({ spinEnabled: true });
                        sounds.playClick();
                      }}
                      className={`py-1 border-r border-[#2a2e36] transition-colors ${
                        turntableConfig.spinEnabled
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                      title="Orbit camera 360° smoothly around model"
                    >
                      360° Turntable
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeTurntableConfig({ spinEnabled: false });
                        sounds.playClick();
                      }}
                      className={`py-1 transition-colors ${
                        !turntableConfig.spinEnabled
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                      title="Keep current camera angle fixed (ideal for animation showcase)"
                    >
                      Fixed Camera
                    </button>
                  </div>

                  {/* Duration Slider + Quick Presets */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-zinc-400">
                        {turntableConfig.spinEnabled ? 'Rotation Duration' : 'Clip Duration'}
                      </span>
                      <div className="flex items-center space-x-1">
                        {[3, 5, 8, 12].map(sec => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => onChangeTurntableConfig({ durationSec: sec })}
                            className={`px-1 py-0 font-mono text-[9px] border transition ${
                              Math.abs(turntableConfig.durationSec - sec) < 0.05
                                ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                                : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {sec}s
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={15}
                      step={0.5}
                      value={turntableConfig.durationSec}
                      onChange={(e) =>
                        onChangeTurntableConfig({ durationSec: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>

                  {/* Animation Clip Selection — glTF embedded clips when solo glTF loaded, otherwise voxel rig clips */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-zinc-400 block">
                      {isSoloGltf ? 'glTF Animation During Export' : 'Play Animation During Export'}
                    </span>
                    {isSoloGltf ? (
                      hasGltfClips && nativeGltfAsset ? (
                        <select
                          value={nativeGltfSettings.activeClipIndex}
                          onChange={(e) => {
                            const idx = parseInt(e.target.value, 10);
                            onUpdateNativeGltfSettings?.({
                              activeClipIndex: idx,
                              animPlaying: idx >= 0,
                            });
                          }}
                          className="w-full bg-[#121418] border border-[#2a2e36] focus:border-[#4da3ff] px-2 py-1 text-[10px] font-mono text-zinc-200 outline-none"
                        >
                          <option value={-1}>Bind Pose (Static)</option>
                          {nativeGltfAsset.animationMetas.map((clip) => (
                            <option key={clip.index} value={clip.index}>
                              {clip.name} ({clip.duration.toFixed(1)}s)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="px-2 py-1 bg-[#121418] border border-[#2a2e36] text-[10px] text-zinc-500">
                          No embedded animations in this glTF
                        </div>
                      )
                    ) : (
                      <select
                        value={turntableConfig.clipId ?? ''}
                        onChange={(e) =>
                          onChangeTurntableConfig({
                            clipId: e.target.value ? e.target.value : null,
                          })
                        }
                        className="w-full bg-[#121418] border border-[#2a2e36] focus:border-[#4da3ff] px-2 py-1 text-[10px] font-mono text-zinc-200 outline-none"
                      >
                        <option value="">None (Static Pose)</option>
                        {clips.map(cl => (
                          <option key={cl.id} value={cl.id}>
                            {cl.name} ({cl.duration.toFixed(1)}s loop)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Custom Logo / Watermark Upload */}
                  <div className="space-y-1.5 bg-[#121418] border border-[#2a2e36] p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-zinc-400">Custom Logo Overlay</span>
                      {turntableConfig.logoDataUrl ? (
                        <div className="flex items-center space-x-1">
                          <button
                            type="button"
                            onClick={() => logoFileInputRef.current?.click()}
                            className="px-1.5 py-0.5 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] text-[9px] text-zinc-300 hover:text-white transition"
                          >
                            Change
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeTurntableConfig({ logoDataUrl: null })}
                            className="p-0.5 text-zinc-500 hover:text-red-400 transition"
                            title="Remove Logo"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => logoFileInputRef.current?.click()}
                          className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] text-zinc-200 transition"
                        >
                          <Upload className="w-2.5 h-2.5 text-[#4da3ff]" />
                          <span>Upload PNG</span>
                        </button>
                      )}
                      <input
                        ref={logoFileInputRef}
                        type="file"
                        accept="image/png,image/svg+xml,image/webp,image/jpeg"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            const url = ev.target?.result as string;
                            if (url) onChangeTurntableConfig({ logoDataUrl: url });
                          };
                          reader.readAsDataURL(file);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </div>

                    {turntableConfig.logoDataUrl && (
                      <div className="space-y-1.5 pt-1 border-t border-[#232730]">
                        <div className="flex items-center space-x-2">
                          <div className="w-8 h-8 bg-[#0c0e12] border border-[#2a2e36] flex items-center justify-center p-0.5 shrink-0">
                            <img
                              src={turntableConfig.logoDataUrl}
                              alt="Logo"
                              className="max-w-full max-h-full object-contain"
                            />
                          </div>
                          <div className="flex-1 grid grid-cols-4 gap-0.5 text-[9px] font-mono">
                            {(
                              [
                                { id: 'top-left', label: 'TL' },
                                { id: 'top-right', label: 'TR' },
                                { id: 'bottom-left', label: 'BL' },
                                { id: 'bottom-right', label: 'BR' },
                              ] as { id: TurntableLogoPosition; label: string }[]
                            ).map(pos => (
                              <button
                                key={pos.id}
                                type="button"
                                onClick={() => onChangeTurntableConfig({ logoPosition: pos.id })}
                                className={`py-1 border transition ${
                                  turntableConfig.logoPosition === pos.id
                                    ? 'bg-[#253244] border-[#4da3ff] text-white font-semibold'
                                    : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                                }`}
                                title={`Logo corner: ${pos.id}`}
                              >
                                {pos.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="flex justify-between text-[9px] text-zinc-400 mb-0.5">
                              <span>Size</span>
                              <span className="font-mono text-zinc-200">
                                {Math.round(turntableConfig.logoScale * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.06}
                              max={0.32}
                              step={0.01}
                              value={turntableConfig.logoScale}
                              onChange={(e) =>
                                onChangeTurntableConfig({ logoScale: parseFloat(e.target.value) })
                              }
                              className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[9px] text-zinc-400 mb-0.5">
                              <span>Opacity</span>
                              <span className="font-mono text-zinc-200">
                                {Math.round(turntableConfig.logoOpacity * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.15}
                              max={1.0}
                              step={0.05}
                              value={turntableConfig.logoOpacity}
                              onChange={(e) =>
                                onChangeTurntableConfig({ logoOpacity: parseFloat(e.target.value) })
                              }
                              className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      disabled={isRecordingTurntable}
                      onClick={() => {
                        onExportTurntable();
                        sounds.playClick();
                      }}
                      className={`w-full py-1.5 px-2 border font-medium text-[11px] flex items-center justify-center space-x-1.5 transition ${
                        isRecordingTurntable
                          ? 'bg-amber-950/60 border-amber-500/50 text-amber-200 cursor-wait'
                          : 'bg-[#1a2924] hover:bg-[#21362f] text-emerald-100 hover:text-white border-emerald-600/60 hover:border-emerald-400'
                      }`}
                      title="Render offline frame-by-frame WebM showcase video at full denoised quality"
                    >
                      <Video className={`w-3.5 h-3.5 ${isRecordingTurntable ? 'text-amber-400 animate-pulse' : 'text-emerald-400'}`} />
                      <span>
                        {isRecordingTurntable
                          ? turntableProgress && turntableProgress.totalFrames > 1
                            ? `Rendering ${turntableProgress.currentFrame}/${turntableProgress.totalFrames} (${turntableProgress.percent}%)`
                            : `Rendering (${turntableConfig.durationSec.toFixed(1)}s)...`
                          : turntableConfig.spinEnabled
                            ? (isSoloGltf ? nativeGltfSettings.activeClipIndex >= 0 : Boolean(turntableConfig.clipId))
                              ? 'Export 360° + Anim (.webm)'
                              : 'Export 360° Turntable (.webm)'
                            : (isSoloGltf ? nativeGltfSettings.activeClipIndex >= 0 : Boolean(turntableConfig.clipId))
                              ? 'Export Animation Video (.webm)'
                              : 'Export Fixed Angle (.webm)'}
                      </span>
                    </button>
                    {isRecordingTurntable && turntableProgress && turntableProgress.totalFrames > 1 && (
                      <div className="w-full h-1 bg-[#121418] border border-[#2a2e36] overflow-hidden">
                        <div
                          className="h-full bg-[#4da3ff] transition-all duration-150"
                          style={{ width: `${Math.max(2, turntableProgress.percent)}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 3D Camera Flythrough Path & Director Movie */}
              {cameraPath &&
                onChangeCameraPath &&
                onScrubCameraTime &&
                onToggleCameraPlay &&
                onStopCameraPlay &&
                onToggleCameraPreview &&
                onSelectCameraWaypoint &&
                onCaptureCameraWaypointFromView &&
                onUpdateCameraWaypointFromView &&
                onJumpToCameraWaypoint &&
                onGenerateStarterCameraPath &&
                cameraExportConfig &&
                onChangeCameraExportConfig &&
                onStartCameraExport &&
                onCancelCameraExport && (
                  <CameraPathPanel
                    cameraPath={cameraPath}
                    onChangeCameraPath={onChangeCameraPath}
                    cameraTime={cameraTime}
                    onScrubCameraTime={onScrubCameraTime}
                    isCameraPlaying={isCameraPlaying}
                    onToggleCameraPlay={onToggleCameraPlay}
                    onStopCameraPlay={onStopCameraPlay}
                    isCameraPreview={isCameraPreview}
                    onToggleCameraPreview={onToggleCameraPreview}
                    selectedWaypointId={selectedCameraWaypointId}
                    selectedHandleType={selectedCameraHandle}
                    onSelectWaypoint={onSelectCameraWaypoint}
                    onCaptureWaypointFromView={onCaptureCameraWaypointFromView}
                    onUpdateWaypointFromView={onUpdateCameraWaypointFromView}
                    onJumpToWaypoint={onJumpToCameraWaypoint}
                    onGenerateStarterPath={onGenerateStarterCameraPath}
                    clips={clips}
                    exportConfig={cameraExportConfig}
                    onChangeExportConfig={onChangeCameraExportConfig}
                    exportProgress={cameraExportProgress}
                    onStartExport={onStartCameraExport}
                    onCancelExport={onCancelCameraExport}
                    director={director}
                    onChangeDirector={onChangeDirector}
                    onSelectDirectorCamera={onSelectDirectorCamera}
                    onAddDirectorCamera={onAddDirectorCamera}
                    onDeleteDirectorCamera={onDeleteDirectorCamera}
                    onGenerateAutoFilm={onGenerateAutoFilm}
                    renderSettings={renderSettings}
                  />
                )}
            </div>
          );
        })()}

        {/* ================= TAB 6: SETTINGS (Grid, Raster, Viewport, Audio, Modules) ================= */}
        {activeTab === 'settings' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#2a2e36]">
              <div className="flex items-center space-x-1.5">
                <Settings className="w-3.5 h-3.5 text-[#4da3ff]" />
                <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-200">
                  Workspace Settings
                </span>
              </div>
              <button
                onClick={() => {
                  onUpdateRenderSettings({
                    groundGrid: true,
                    groundGridBrightness: 0.12,
                    groundGridRange: 1.5,
                    voxelGrid: true,
                    edgeDarkness: 0.08,
                    studs: false,
                    groundShadow: true,
                    fov: 45,
                    meshingMode: 'greedy',
                    editorBgMode: 'gradient',
                    editorBgColor: '#090b10',
                    editorBgColor2: '#1b2230',
                    editorBgGradientStyle: 'vertical',
                  });
                  setSoundEnabled(true);
                  sounds.enabled = true;
                  sounds.playClick();
                }}
                className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-[10px] text-zinc-400 hover:text-zinc-100 transition"
                title="Reset all settings to defaults"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Grid & Pixel Raster */}
            <div className="space-y-2.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Pixel Grid &amp; Raster
              </span>

              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-300">Floor Pixel Grid</span>
                <input
                  type="checkbox"
                  checked={renderSettings.groundGrid}
                  onChange={(e) => onUpdateRenderSettings({ groundGrid: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              {renderSettings.groundGrid && (
                <div className="space-y-2">
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Floor Grid Brightness</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round((renderSettings.groundGridBrightness ?? 0.12) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.01"
                      max="1.0"
                      step="0.01"
                      value={renderSettings.groundGridBrightness ?? 0.12}
                      onChange={(e) =>
                        onUpdateRenderSettings({ groundGridBrightness: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Grid Horizon Distance</span>
                      <span className="font-mono text-zinc-200">
                        {(renderSettings.groundGridRange ?? 1.5).toFixed(1)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.5"
                      max="3.0"
                      step="0.1"
                      value={renderSettings.groundGridRange ?? 1.5}
                      onChange={(e) =>
                        onUpdateRenderSettings({ groundGridRange: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Voxel Edge Seams</span>
                  <span className="font-mono text-zinc-200">{isGridActive ? `${gridPercent}%` : 'Off'}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.8"
                  step="0.02"
                  value={renderSettings.voxelGrid ? renderSettings.edgeDarkness : 0}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (val <= 0.005) onUpdateRenderSettings({ voxelGrid: false, edgeDarkness: 0 });
                    else onUpdateRenderSettings({ voxelGrid: true, edgeDarkness: val });
                  }}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-300">Block Studs</span>
                <input
                  type="checkbox"
                  checked={renderSettings.studs}
                  onChange={(e) => onUpdateRenderSettings({ studs: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              <div className="space-y-1.5 pt-1 border-t border-[#232730]">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-400">Unit Scale</span>
                  <span className="font-mono text-[#4da3ff]">
                    {getUnitScaleConfig(renderSettings.unitScale).shortLabel}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {UNIT_SCALE_PRESETS.map(preset => {
                    const active = (renderSettings.unitScale || 'none') === preset.id;
                    const meta =
                      preset.id === 'none'
                        ? { name: 'Voxels', badge: 'Free', Icon: Grid3x3 }
                        : preset.id === 'voxedit32'
                          ? { name: 'VoxEdit', badge: '32/m', Icon: Layers }
                          : preset.id === 'block16'
                            ? { name: 'Block', badge: '16/m', Icon: Box }
                            : preset.id === 'metric10'
                              ? { name: 'Metric', badge: '10/m', Icon: Ruler }
                              : { name: 'World', badge: '1/m', Icon: Globe };
                    const PresetIcon = meta.Icon;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => {
                          onUpdateRenderSettings({ unitScale: preset.id });
                          sounds.playClick();
                        }}
                        className={`h-7 px-2 border flex items-center justify-between whitespace-nowrap transition ${
                          preset.id === 'none' ? 'col-span-2' : ''
                        } ${
                          active
                            ? 'bg-[#253244] border-[#4da3ff] text-white'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200 hover:border-[#3c424e]'
                        }`}
                        title={`${preset.label} — ${preset.description}`}
                      >
                        <span className="flex items-center space-x-1.5 min-w-0">
                          <PresetIcon
                            className={`w-3 h-3 shrink-0 ${active ? 'text-[#4da3ff]' : 'text-zinc-500'}`}
                          />
                          <span className="text-[10px] font-medium truncate">{meta.name}</span>
                        </span>
                        <span
                          className={`text-[9px] font-mono shrink-0 ml-1.5 ${
                            active ? 'text-[#7cc0ff]' : 'text-zinc-500'
                          }`}
                        >
                          {meta.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="text-[9px] font-mono text-zinc-500 truncate" title={getUnitScaleConfig(renderSettings.unitScale).description}>
                  {getUnitScaleConfig(renderSettings.unitScale).description}
                </div>
              </div>

              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-300">3D Scale Ruler</span>
                <input
                  type="checkbox"
                  checked={!!renderSettings.showScaleRuler}
                  onChange={(e) => onUpdateRenderSettings({ showScaleRuler: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
            </div>

            {/* Viewport & Engine */}
            <div className="space-y-2.5 pt-2.5 border-t border-[#2a2e36]">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Viewport &amp; Engine
              </span>

              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-300">Cast Shadows</span>
                <input
                  type="checkbox"
                  checked={renderSettings.groundShadow}
                  onChange={(e) => onUpdateRenderSettings({ groundShadow: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              <div className="space-y-2 pt-1 border-t border-[#232730]">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-400">Editor Void Backdrop</span>
                  <span className="font-mono text-[9px] text-zinc-500">
                    {(renderSettings.editorBgMode || 'gradient') === 'gradient' ? 'GRADIENT' : 'SOLID'}
                  </span>
                </div>

                {/* Solid vs Gradient mode toggle */}
                <div className="grid grid-cols-2 gap-1">
                  {(['gradient', 'solid'] as const).map(mode => {
                    const active = (renderSettings.editorBgMode || 'gradient') === mode;
                    return (
                      <button
                        key={mode}
                        onClick={() => {
                          onUpdateRenderSettings({ editorBgMode: mode });
                          sounds.playClick();
                        }}
                        className={`py-1 text-[10px] font-medium border transition ${
                          active
                            ? 'bg-[#253244] border-[#4da3ff] text-white'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {mode === 'gradient' ? 'Void Gradient' : 'Solid Color'}
                      </button>
                    );
                  })}
                </div>

                {(renderSettings.editorBgMode || 'gradient') === 'gradient' ? (
                  <div className="space-y-2">
                    {/* Vertical vs Radial style */}
                    <div className="grid grid-cols-2 gap-1">
                      {(['vertical', 'radial'] as const).map(style => {
                        const active = (renderSettings.editorBgGradientStyle || 'vertical') === style;
                        return (
                          <button
                            key={style}
                            onClick={() => {
                              onUpdateRenderSettings({ editorBgGradientStyle: style });
                              sounds.playClick();
                            }}
                            className={`py-0.5 text-[10px] font-mono border transition ${
                              active
                                ? 'bg-[#1f2735] border-[#4da3ff]/70 text-zinc-100'
                                : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-300'
                            }`}
                          >
                            {style === 'vertical' ? 'Vertical' : 'Radial Vignette'}
                          </button>
                        );
                      })}
                    </div>

                    {/* Curated Void Gradient Presets */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { label: 'Midnight Studio', c1: '#090b10', c2: '#1b2230' },
                        { label: 'Deep Slate', c1: '#0e1118', c2: '#273142' },
                        { label: 'Obsidian Horizon', c1: '#06070a', c2: '#181e28' },
                        { label: 'Cyber Dusk', c1: '#0a0b16', c2: '#231b35' },
                      ].map(preset => {
                        const active =
                          (renderSettings.editorBgColor || '#090b10').toLowerCase() === preset.c1 &&
                          (renderSettings.editorBgColor2 || '#1b2230').toLowerCase() === preset.c2;
                        return (
                          <button
                            key={preset.label}
                            onClick={() => {
                              onUpdateRenderSettings({
                                editorBgMode: 'gradient',
                                editorBgColor: preset.c1,
                                editorBgColor2: preset.c2,
                              });
                              sounds.playClick();
                            }}
                            className={`h-6 border transition ${
                              active
                                ? 'border-[#4da3ff] ring-1 ring-[#4da3ff]/60'
                                : 'border-[#2a2e36] hover:border-zinc-400'
                            }`}
                            style={{
                              background:
                                (renderSettings.editorBgGradientStyle || 'vertical') === 'radial'
                                  ? `radial-gradient(circle, ${preset.c2} 0%, ${preset.c1} 100%)`
                                  : `linear-gradient(180deg, ${preset.c1} 0%, ${preset.c2} 100%)`,
                            }}
                            title={preset.label}
                          />
                        );
                      })}
                    </div>

                    {/* Top / Horizon Color Pickers */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="relative flex items-center justify-between px-1.5 py-1 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] cursor-pointer text-[10px]">
                        <span className="text-zinc-400">Top</span>
                        <span className="flex items-center space-x-1 font-mono text-[9px] text-zinc-300">
                          <span
                            className="w-3 h-3 border border-white/20 inline-block"
                            style={{ backgroundColor: renderSettings.editorBgColor || '#090b10' }}
                          />
                          <span>{(renderSettings.editorBgColor || '#090b10').toUpperCase()}</span>
                        </span>
                        <input
                          type="color"
                          value={renderSettings.editorBgColor || '#090b10'}
                          onChange={(e) =>
                            onUpdateRenderSettings({ editorBgColor: e.target.value, editorBgMode: 'gradient' })
                          }
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                      <label className="relative flex items-center justify-between px-1.5 py-1 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] cursor-pointer text-[10px]">
                        <span className="text-zinc-400">Horizon</span>
                        <span className="flex items-center space-x-1 font-mono text-[9px] text-zinc-300">
                          <span
                            className="w-3 h-3 border border-white/20 inline-block"
                            style={{ backgroundColor: renderSettings.editorBgColor2 || '#1b2230' }}
                          />
                          <span>{(renderSettings.editorBgColor2 || '#1b2230').toUpperCase()}</span>
                        </span>
                        <input
                          type="color"
                          value={renderSettings.editorBgColor2 || '#1b2230'}
                          onChange={(e) =>
                            onUpdateRenderSettings({ editorBgColor2: e.target.value, editorBgMode: 'gradient' })
                          }
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center space-x-1.5">
                    {['#090a0d', '#111317', '#1b1f27', '#262c38'].map(hex => (
                      <button
                        key={hex}
                        onClick={() => {
                          onUpdateRenderSettings({ editorBgColor: hex, editorBgMode: 'solid' });
                          sounds.playClick();
                        }}
                        className={`w-6 h-5 border transition ${
                          (renderSettings.editorBgColor || '#090b10').toLowerCase() === hex
                            ? 'border-[#4da3ff] ring-1 ring-[#4da3ff]/60'
                            : 'border-[#2a2e36] hover:border-zinc-400'
                        }`}
                        style={{ backgroundColor: hex }}
                        title={hex.toUpperCase()}
                      />
                    ))}
                    <label
                      className="relative flex-1 h-5 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] flex items-center justify-center text-[10px] text-zinc-400 hover:text-zinc-200 cursor-pointer transition"
                      title="Custom Editor Void Color"
                    >
                      <span>Custom</span>
                      <input
                        type="color"
                        value={renderSettings.editorBgColor || '#090b10'}
                        onChange={(e) =>
                          onUpdateRenderSettings({ editorBgColor: e.target.value, editorBgMode: 'solid' })
                        }
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                    </label>
                  </div>
                )}

                <p className="text-[9px] text-zinc-500 leading-tight">
                  Edit / Paint / Animate void only. Render Studio keeps its own backdrop.
                </p>
              </div>
            </div>

            {/* Audio & Interface */}
            <div className="space-y-2.5 pt-2.5 border-t border-[#2a2e36]">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Audio &amp; Feedback
              </span>

              <button
                onClick={handleSoundToggle}
                className="w-full flex items-center justify-between px-2 py-1.5 bg-[#121418] hover:bg-[#1a1d24] border border-[#2a2e36] text-[11px] transition"
              >
                <span className="flex items-center space-x-2 text-zinc-300">
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-[#4da3ff]" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
                  )}
                  <span>UI Sound Effects</span>
                </span>
                <span className={`font-mono text-[10px] ${soundEnabled ? 'text-emerald-400' : 'text-zinc-500'}`}>
                  {soundEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* Workspace Modules (Anti-Featureitis Toggles) */}
            {onUpdateWorkspaceModules && (
              <div className="space-y-2 pt-2.5 border-t border-[#2a2e36]">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                  Workspace Modules
                </span>

                {(
                  [
                    {
                      key: 'voxEditImport' as const,
                      label: 'Sandbox VoxEdit (.vxr/.vxm)',
                    },
                    {
                      key: 'meshAndImageImport' as const,
                      label: 'Mesh & Image Importers',
                    },
                    {
                      key: 'qubicleAndPrint' as const,
                      label: 'Qubicle / STL / Sprite Export',
                    },
                    {
                      key: 'playMode' as const,
                      label: '1st-Person Play Mode',
                    },
                  ] as const
                ).map((item) => {
                  const enabled = workspaceModules[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        onUpdateWorkspaceModules({ [item.key]: !enabled });
                        sounds.playClick();
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 bg-[#121418] hover:bg-[#1a1d24] border border-[#2a2e36] text-[11px] transition cursor-pointer"
                    >
                      <span className="text-zinc-300 truncate pr-2">{item.label}</span>
                      <span
                        className={`font-mono text-[10px] shrink-0 ${
                          enabled ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}

                <p className="text-[9px] text-zinc-500 leading-tight">
                  Hide optional importers, exporters, or modes to keep your studio focused.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Footer Bar: Contextual Quick-Tab (Matter in Render / Camera in Edit) + Settings */}
      <div className="h-8 px-2 border-t border-[#2a2e36] bg-[#14161a] flex items-center justify-between shrink-0">
        {persona === 'render' ? (
          <button
            onClick={() => {
              if (activeTab === 'matter') {
                setActiveTab('tools');
                lastNonSettingsTabRef.current = 'tools';
              } else {
                lastNonSettingsTabRef.current = 'matter';
                setActiveTab('matter');
              }
              sounds.playClick();
            }}
            className={`flex items-center space-x-1.5 px-2 py-1 border text-[10px] font-medium whitespace-nowrap transition ${
              activeTab === 'matter'
                ? 'bg-[#253244] border-[#4da3ff] text-white'
                : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
            }`}
            title="Voxel Scene Palette & Physical Materials"
          >
            <Droplets className={`w-3 h-3 ${activeTab === 'matter' ? 'text-[#4da3ff]' : ''}`} />
            <span>Matter</span>
          </button>
        ) : (
          <button
            onClick={() => {
              if (activeTab === 'camera') {
                setActiveTab('tools');
                lastNonSettingsTabRef.current = 'tools';
              } else {
                lastNonSettingsTabRef.current = 'camera';
                setActiveTab('camera');
              }
              sounds.playClick();
            }}
            className={`flex items-center space-x-1.5 px-2 py-1 border text-[10px] font-medium whitespace-nowrap transition ${
              activeTab === 'camera'
                ? 'bg-[#253244] border-[#4da3ff] text-white'
                : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
            }`}
            title="Camera FOV, Exposure, Bloom, Focus & Tilt-Shift"
          >
            <Camera className={`w-3 h-3 ${activeTab === 'camera' ? 'text-[#4da3ff]' : ''}`} />
            <span>Camera</span>
          </button>
        )}
        <button
          onClick={() => {
            if (activeTab === 'settings') {
              setActiveTab(lastNonSettingsTabRef.current);
            } else {
              lastNonSettingsTabRef.current = activeTab;
              setActiveTab('settings');
            }
            sounds.playClick();
          }}
          className={`flex items-center space-x-1.5 px-2 py-1 border text-[10px] font-medium whitespace-nowrap transition ${
            activeTab === 'settings'
              ? 'bg-[#253244] border-[#4da3ff] text-white'
              : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
          }`}
          title={activeTab === 'settings' ? 'Close Settings' : 'Workspace Settings'}
        >
          <Settings className={`w-3.5 h-3.5 ${activeTab === 'settings' ? 'text-[#4da3ff]' : ''}`} />
          <span>Settings</span>
        </button>
      </div>
      </div>
    </aside>
  );
});
