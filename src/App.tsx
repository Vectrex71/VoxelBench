/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import {
  AnimationClip,
  ArrayCloneConfig,
  AutoBiomeConfig,
  BlueprintOverlaySettings,
  BoxToolSettings,
  CameraBookmark,
  CameraExportConfig,
  CameraExportProgress,
  CameraPath,
  CameraWaypoint,
  DEFAULT_BLUEPRINT_SETTINGS,
  DEFAULT_CAMERA_EXPORT_CONFIG,
  DEFAULT_CAMERA_PATH,
  DEFAULT_DIRECTOR_PROJECT,
  DEFAULT_WORLD_BUILDER_SETTINGS,
  DirectorProject,
  EditTool,
  HistoryFullSceneNode,
  HistoryNodeSnapshot,
  HistoryState,
  KeyframeEasing,
  NodeBooleanOp,
  NodeKeyframe,
  PaintBrushSettings,
  PaintTool,
  PaletteColor,
  ParticleGizmoMode,
  ParticlePresetType,
  ProceduralGeneratorParams,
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
  VolumeOpType,
  VoxelClipboard,
  VoxelDelta,
  VoxelParticleEmitter,
  VoxelSelection,
  VoxelStamp,
  WorldBuilderSettings,
  WorkspaceModules,
  DEFAULT_WORKSPACE_MODULES,
  WorkspacePersona,
} from './types/voxel';
import {
  computeSmartEmitterSpawnPos,
  createParticleEmitter,
  reparentParticleEmitter,
} from './utils/voxelParticles';
import { Camera, Check } from 'lucide-react';
import {
  autoSplitNodeIntoTiles,
  collectSubtreeIds,
  computeGroundedPosition,
  computeSnapAdjacentPosition,
  generateArrayCloneNodes,
  groupNodesIntoController,
  mergeSceneAssetsIntoCurrent,
  smartMergeNodesIntoVolume,
} from './utils/worldBuilder';
import { createArmoredScoutPreset, createDefaultClip, createRiggedRobotPreset } from './utils/presets';
import { Header } from './components/Header';
import { SceneTreePanel } from './components/SceneTreePanel';
import { ToolPropertiesPanel } from './components/ToolPropertiesPanel';
import { FooterDock } from './components/FooterDock';
import { VoxelViewport } from './components/VoxelViewport';
import type { TourMode, TourStepAction, TourTargetId } from './components/HoverBotTour';
import { LandingPage, StudioLaunchOptions } from './components/LandingPage';
import { MobileGate, isPhoneOnlyDevice } from './components/MobileGate';

// Code-split heavy modals & overlays so initial studio load stays fast
const Modals = React.lazy(() => import('./components/Modals').then(m => ({ default: m.Modals })));
const StudioManualModal = React.lazy(() =>
  import('./components/StudioManualModal').then(m => ({ default: m.StudioManualModal }))
);
const HoverBotTour = React.lazy(() =>
  import('./components/HoverBotTour').then(m => ({ default: m.HoverBotTour }))
);
const ShowcaseOverlay = React.lazy(() =>
  import('./components/ShowcaseOverlay').then(m => ({ default: m.ShowcaseOverlay }))
);
import { sounds } from './utils/audio';
import { sendWakeBeacon } from './utils/telemetry';
import { createDefaultCameraBookmarks } from './utils/studioPresets';
import {
  exportToVoxbench,
  importFromVoxbench,
  rleDecodeUint8,
  rleEncodeUint8,
  VoxbenchStudioExtras,
} from './utils/voxFormat';
import {
  FileSaveHandle,
  sanitizeFileStem,
  saveDataUrlWithRequester,
  saveFileWithRequester,
} from './utils/fileSave';
import { generateKitbashAsset } from './utils/kitbashLibrary';
import { generateProceduralAsset } from './utils/proceduralGenerators';
import { applyAutoBiomeToNode, BIOME_PRESETS } from './utils/biomePainter';
import { createStarterCameraPath, sortCameraWaypoints, StarterCameraPreset } from './utils/cameraPath';
import {
  applyAtmosphereToRenderSettings,
  createAutoMultiCamSequence,
  DIRECTOR_CAMERA_COLORS,
  getActiveDirectorCamera,
  integrateRemappedTime,
  makeDirectorId,
  sampleDirectorAtmosphere,
} from './utils/director';
import { collectDirtyChunksForIndices } from './utils/mesher';
import { loadAutosaveProject, saveAutosaveProject } from './utils/storage';
import {
  applyKeyframeEasing,
  findSymmetricCounterpart,
  mirrorRotationAcrossX,
  sampleKeyframesAtTime,
} from './utils/easing';
import {
  captureVoxelStamp,
  computeAutoPivot,
  type AutoPivotMode,
  copySelectionToClipboard,
  deleteSelectedVoxels,
  fillSelectedVoxels,
  flipVolume,
  invertSelection,
  nudgeSelectedVoxels,
  pasteClipboardIntoNode,
  resizeNodeVolume,
  selectAllVoxels,
  trimNodeToOccupiedBounds,
} from './utils/volumeOperations';
import { computeOccupiedVoxelBounds } from './utils/units';
import { runBooleanOpAsync, runVolumeOpAsync } from './utils/volumeWorkerClient';

export default function App() {
  const initialData = useRef(() => {
    try {
      const saved = localStorage.getItem('voxelbench_autosave_v1');
      if (saved) {
        const {
          nodes: loadedNodes,
          palette: loadedPal,
          clips: loadedClips,
          activeClipId: loadedClipId,
          cameraPath: loadedCameraPath,
          director: loadedDirector,
          cameraBookmarks: loadedCameraBookmarks,
          renderSettings: loadedRenderSettings,
          turntableConfig: loadedTurntableConfig,
          blueprints: loadedBlueprints,
          particleEmitters: loadedParticleEmitters,
        } = importFromVoxbench(saved);
        if (loadedNodes && loadedNodes.length > 0) {
          let resolvedClips: AnimationClip[];
          if (loadedClips && loadedClips.length > 0) {
            resolvedClips = loadedClips;
          } else if (loadedNodes.some(n => n.id === 'node-robot-controller' || n.id === 'node-torso')) {
            const robotClips = createRiggedRobotPreset().clips;
            const migratedWalk = createDefaultClip(loadedNodes, 'Walk');
            resolvedClips = [
              { ...robotClips[0], tracks: Object.keys(migratedWalk.tracks).length > 0 ? migratedWalk.tracks : robotClips[0].tracks },
              ...robotClips.slice(1),
            ];
          } else {
            resolvedClips = [createDefaultClip(loadedNodes, 'Animation 1')];
          }
          const resolvedClipId =
            loadedClipId && resolvedClips.some(c => c.id === loadedClipId)
              ? loadedClipId
              : resolvedClips[0].id;
          const resolvedCamPath = loadedCameraPath || { ...DEFAULT_CAMERA_PATH, waypoints: [] };
          const resolvedDirector: DirectorProject = loadedDirector || {
            ...DEFAULT_DIRECTOR_PROJECT,
            cameras: [
              {
                ...DEFAULT_DIRECTOR_PROJECT.cameras[0],
                path: resolvedCamPath,
              },
            ],
            cuts: [...DEFAULT_DIRECTOR_PROJECT.cuts],
            atmosphereKeyframes: [],
            timeRemapKeyframes: [],
          };
          return {
            nodes: loadedNodes,
            palette: loadedPal,
            activeNodeId: loadedNodes[0].id,
            clips: resolvedClips,
            activeClipId: resolvedClipId,
            cameraPath:
              getActiveDirectorCamera(resolvedDirector)?.path || resolvedCamPath,
            director: resolvedDirector,
            cameraBookmarks: loadedCameraBookmarks || [],
            renderSettings: loadedRenderSettings,
            turntableConfig: loadedTurntableConfig,
            blueprints: loadedBlueprints,
            particleEmitters: loadedParticleEmitters || [],
          };
        }
      }
    } catch {
      // storage disabled
    }
    const preset = createArmoredScoutPreset();
    const emptyCamPath = { ...DEFAULT_CAMERA_PATH, waypoints: [] };
    return {
      nodes: preset.nodes,
      palette: preset.palette,
      activeNodeId: preset.nodes[0].id,
      clips: preset.clips,
      activeClipId: preset.clips[0].id,
      cameraPath: emptyCamPath,
      director: {
        ...DEFAULT_DIRECTOR_PROJECT,
        cameras: [{ ...DEFAULT_DIRECTOR_PROJECT.cameras[0], path: emptyCamPath }],
        cuts: [...DEFAULT_DIRECTOR_PROJECT.cuts],
        atmosphereKeyframes: [],
        timeRemapKeyframes: [],
      } as DirectorProject,
      cameraBookmarks: [] as CameraBookmark[],
      renderSettings: undefined as Partial<RenderSettings> | undefined,
      turntableConfig: undefined as Partial<TurntableExportConfig> | undefined,
      blueprints: undefined as BlueprintOverlaySettings | undefined,
      particleEmitters: [] as VoxelParticleEmitter[],
    };
  }).current();

  const [nodes, setNodes] = useState<SceneNode[]>(initialData.nodes);
  const [activeNodeId, setActiveNodeId] = useState<string>(initialData.activeNodeId);
  const [palette, setPalette] = useState<PaletteColor[]>(initialData.palette);
  const [clips, setClips] = useState<AnimationClip[]>(initialData.clips);
  const clipsRef = useRef<AnimationClip[]>(clips);
  clipsRef.current = clips;
  const [activeClipId, setActiveClipId] = useState<string>(initialData.activeClipId);
  const [cameraPath, setCameraPath] = useState<CameraPath>(initialData.cameraPath);
  const [director, setDirector] = useState<DirectorProject>(initialData.director);
  const directorRef = useRef<DirectorProject>(director);
  directorRef.current = director;
  const [cameraTime, setCameraTime] = useState<number>(0);
  const [isCameraPlaying, setIsCameraPlaying] = useState<boolean>(false);
  const [isCameraPreview, setIsCameraPreview] = useState<boolean>(false);
  const [selectedCameraWaypointId, setSelectedCameraWaypointId] = useState<string | null>(null);
  const [selectedCameraHandle, setSelectedCameraHandle] = useState<'position' | 'target'>('position');
  const [cameraExportConfig, setCameraExportConfig] = useState<CameraExportConfig>(() => ({
    ...DEFAULT_CAMERA_EXPORT_CONFIG,
  }));
  const [cameraExportProgress, setCameraExportProgress] = useState<CameraExportProgress | null>(null);
  // PRES-1: Lighttracer-Style Fullscreen Showcase & Camera Bookmarks
  const [cameraBookmarks, setCameraBookmarks] = useState<CameraBookmark[]>(initialData.cameraBookmarks);
  const [activeBookmarkId, setActiveBookmarkId] = useState<string | null>(null);
  const [isShowcaseMode, setIsShowcaseMode] = useState<boolean>(false);
  const [showcaseAutoOrbit, setShowcaseAutoOrbit] = useState<boolean>(true);
  const [showcaseOrbitSpeed, setShowcaseOrbitSpeed] = useState<number>(0.35);
  const [showcaseHudHidden, setShowcaseHudHidden] = useState<boolean>(false);
  const preShowcasePersonaRef = useRef<WorkspacePersona>('edit');

  const [showLanding, setShowLanding] = useState<boolean>(true);
  const [showMobileGate, setShowMobileGate] = useState<boolean>(false);
  const [hasEnteredStudio, setHasEnteredStudio] = useState<boolean>(false);
  const [workspaceModules, setWorkspaceModules] = useState<WorkspaceModules>(() => {
    try {
      const raw = localStorage.getItem('voxelbench_modules_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_WORKSPACE_MODULES, ...parsed };
        }
      }
    } catch {
      // ignore storage failure
    }
    return { ...DEFAULT_WORKSPACE_MODULES };
  });
  const [persona, setPersona] = useState<WorkspacePersona>('edit');
  const [splashPhase, setSplashPhase] = useState<'loading' | 'visible' | 'fading' | 'done'>('done');
  const splashTimersRef = useRef<number[]>([]);
  const [editTool, setEditTool] = useState<EditTool>('brush');
  const [brushAction, setBrushAction] = useState<'add' | 'erase'>('add');
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('box');
  const [selection, setSelection] = useState<VoxelSelection | null>(null);
  const [clipboard, setClipboard] = useState<VoxelClipboard | null>(null);
  const [stamps, setStamps] = useState<VoxelStamp[]>([]);
  const [activeStampId, setActiveStampId] = useState<string | null>(null);
  const [stampRotation, setStampRotation] = useState<number>(0);
  const [sliceSettings, setSliceSettings] = useState<SliceSettings>({ axis: 'off', layer: 0 });
  const [copiedPose, setCopiedPose] = useState<{
    position: [number, number, number];
    rotation: [number, number, number];
  } | null>(null);
  const [volumeFeedback, setVolumeFeedback] = useState<string | null>(null);
  const volumeFeedbackTimerRef = useRef<number | null>(null);
  const pasteStepRef = useRef<number>(0);
  const userLoadedProjectRef = useRef<boolean>(false);

  const dismissSplash = useCallback(() => {
    splashTimersRef.current.forEach(id => window.clearTimeout(id));
    splashTimersRef.current = [];
    setSplashPhase(prev => {
      if (prev === 'done' || prev === 'fading') return prev;
      const doneTimer = window.setTimeout(() => setSplashPhase('done'), 520);
      splashTimersRef.current.push(doneTimer);
      return 'fading';
    });
  }, []);

  const splashActive = !showLanding && !showMobileGate && splashPhase !== 'done';

  useEffect(() => {
    try {
      localStorage.setItem('voxelbench_modules_v1', JSON.stringify(workspaceModules));
    } catch {
      // ignore storage failure
    }
  }, [workspaceModules]);

  // If a user on MobileGate rotates/docks a tablet with keyboard/mouse, allow entering automatically
  useEffect(() => {
    if (!showMobileGate) return;
    const onResize = () => {
      if (!isPhoneOnlyDevice()) {
        setShowMobileGate(false);
        setShowLanding(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [showMobileGate]);

  useEffect(() => {
    if (!splashActive) return;

    // Safety fallback if Splash.jpg is empty or slow to decode
    const safetyTimer = window.setTimeout(() => {
      setSplashPhase(prev => (prev === 'loading' ? 'done' : prev));
    }, 1500);
    splashTimersRef.current.push(safetyTimer);

    const onKey = () => dismissSplash();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      splashTimersRef.current.forEach(id => window.clearTimeout(id));
      splashTimersRef.current = [];
    };
  }, [splashActive, dismissSplash]);

  const handleSplashLoad = useCallback(() => {
    splashTimersRef.current.forEach(id => window.clearTimeout(id));
    splashTimersRef.current = [];
    requestAnimationFrame(() => {
      setSplashPhase('visible');
    });
    const fadeTimer = window.setTimeout(() => {
      setSplashPhase('fading');
      const doneTimer = window.setTimeout(() => setSplashPhase('done'), 560);
      splashTimersRef.current.push(doneTimer);
    }, 1750);
    splashTimersRef.current.push(fadeTimer);
  }, []);

  const [paintTool, setPaintTool] = useState<PaintTool>('paint');
  const [activeColorIndex, setActiveColorIndex] = useState<number>(7);
  const [terrainSettings, setTerrainSettings] = useState<TerrainToolSettings>({
    mode: 'raise',
    falloff: 'dome',
    radius: 3,
    height: 3,
    roughness: 15,
  });
  const [boxSettings, setBoxSettings] = useState<BoxToolSettings>({
    shape: 'box',
    mode: 'drag',
    action: 'add',
    width: 5,
    height: 5,
    depth: 5,
    hollow: false,
  });
  const [sphereSettings, setSphereSettings] = useState<SphereToolSettings>({
    shape: 'sphere',
    mode: 'drag',
    action: 'add',
    diameter: 7,
    hollow: false,
    freeHeight: false,
  });
  const [paintSettings, setPaintSettings] = useState<PaintBrushSettings>({
    radius: 1,
    noiseEnabled: false,
    noisePalette: [],
    density: 100,
    jitter: 0,
  });

  const [mirrorX, setMirrorX] = useState<boolean>(false);
  const [mirrorY, setMirrorY] = useState<boolean>(false);
  const [mirrorZ, setMirrorZ] = useState<boolean>(false);

  const [hotbarSlots, setHotbarSlots] = useState<number[]>([7, 10, 52, 68, 17, 21, 25, 82, 114]);
  const [activeHotbarIndex, setActiveHotbarIndex] = useState<number>(0);

  const [renderSettings, setRenderSettings] = useState<RenderSettings>(() => {
    const isFirefoxBrowser =
      typeof navigator !== 'undefined' && /Firefox\//i.test(navigator.userAgent);
    return {
      renderEngine: isFirefoxBrowser ? 'pbr' : 'pathtracer',
      ptQuality: 'balanced',
      ptBounces: 3,
      ptSunSoftness: 5.5,
      ptExposure: 1.08,
      ambientIntensity: 0.7,
      keyLightIntensity: 1.9,
      keyLightColor: '#ffffff',
      fillLightIntensity: 0.5,
      rimLightIntensity: 0.45,
      envIntensity: 0.45,
      aoIntensity: 0.65,
      sunAzimuth: 42,
      sunElevation: 54,
      groundShadow: true,
      groundGrid: true,
      groundGridBrightness: 0.06,
      groundGridRange: 0.5,
      unitScale: 'voxedit32',
      showScaleRuler: false,
      cameraProjection: 'perspective',
      editorBgMode: 'gradient',
      editorBgColor: '#06070a',
      editorBgColor2: '#181e28',
      editorBgGradientStyle: 'vertical',
      backdropColor: '#111317',
      backdropMode: 'solid',
      backdropColor2: '#232834',
      backdropGradientStyle: 'vertical',
      backdropImage: null,
      backdropImageFit: 'cover',
      studioFloorMode: 'matte',
      studioFloorColor: '#1a1d24',
      studioFloorRoughness: 0.24,
      aspectRatio: 'free',
      resolutionPreset: '1080p',
      bloomGlow: true,
      bloomIntensity: 0.45,
      fogEnabled: false,
      fogDensity: 0.008,
      volumetricFog: false,
      volFogDensity: 0.014,
      volFogAnisotropy: 0.72,
      volFogHeight: 22,
      volFogGodRays: 1.4,
      volFogColor: '#c8def6',
      skyTimeOfDay: 15.5,
      skyCloudCoverage: 0.48,
      skyCloudDensity: 0.68,
      skySyncSun: true,
      waterWaves: true,
      waterWaveStrength: 0.42,
      dofEnabled: false,
      dofFocus: 48,
      dofAperture: 0.25,
      focusMode: 'off',
      focusPoint: [0.5, 0.5],
      focusSize: 0.18,
      focusFeather: 0.22,
      focusBlur: 0.65,
      focusAngle: 0,
      focusAspect: 1.35,
      focusShowGuide: true,
      fov: 45,
      voxelGrid: false,
      edgeDarkness: 0,
      studs: false,
      meshingMode: 'greedy',
      ...(initialData.renderSettings || {}),
      ...(isFirefoxBrowser ? { renderEngine: 'pbr' as const } : {}),
    };
  });
  const [blueprints, setBlueprints] = useState<BlueprintOverlaySettings>(() =>
    initialData.blueprints
      ? {
          enabled: Boolean(initialData.blueprints.enabled),
          front: { ...DEFAULT_BLUEPRINT_SETTINGS.front, ...(initialData.blueprints.front || {}) },
          side: { ...DEFAULT_BLUEPRINT_SETTINGS.side, ...(initialData.blueprints.side || {}) },
          top: { ...DEFAULT_BLUEPRINT_SETTINGS.top, ...(initialData.blueprints.top || {}) },
        }
      : {
          enabled: false,
          front: { ...DEFAULT_BLUEPRINT_SETTINGS.front },
          side: { ...DEFAULT_BLUEPRINT_SETTINGS.side },
          top: { ...DEFAULT_BLUEPRINT_SETTINGS.top },
        }
  );
  const [particleEmitters, setParticleEmitters] = useState<VoxelParticleEmitter[]>(
    () => initialData.particleEmitters || []
  );
  const [selectedEmitterId, setSelectedEmitterId] = useState<string | null>(null);
  const [particleGizmoMode, setParticleGizmoMode] = useState<ParticleGizmoMode>('translate');
  const [isPickingFocus, setIsPickingFocus] = useState<boolean>(false);
  const [isPickingColor, setIsPickingColor] = useState<boolean>(false);

  const [ptStatus, setPtStatus] = useState<{
    samples: number;
    targetSamples: number;
    converged: boolean;
    compiling?: boolean;
  }>({
    samples: 0,
    targetSamples: 128,
    converged: false,
    compiling: false,
  });
  const [ptResetNonce, setPtResetNonce] = useState<number>(0);

  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLooping, setIsLooping] = useState<boolean>(true);
  const [isolatedNodeId, setIsolatedNodeId] = useState<string | null>(null);

  const activeClip = useMemo(
    () => clips.find(c => c.id === activeClipId) || clips[0],
    [clips, activeClipId]
  );
  const duration = activeClip?.duration ?? 2;

  const animatedNodes = useMemo(
    () =>
      nodes.map(n => ({
        ...n,
        keyframes: activeClip?.tracks[n.id] || [],
      })),
    [nodes, activeClip]
  );

  const snapshotHandlerRef = useRef<
    ((
      transparent: boolean,
      onProgress?: (
        progress: Omit<SnapshotRenderProgress, 'active' | 'transparent' | 'done'>
      ) => void,
      options?: SnapshotCaptureOptions
    ) => Promise<Blob | string | null>) | null
  >(null);
  const [snapshotProgress, setSnapshotProgress] = useState<SnapshotRenderProgress | null>(null);
  const [shutterFlashActive, setShutterFlashActive] = useState<boolean>(false);
  const isCapturingSnapshotRef = useRef<boolean>(false);
  const snapshotAbortRef = useRef<{ aborted: boolean }>({ aborted: false });
  const snapshotToastTimerRef = useRef<number | null>(null);
  const shutterFlashTimerRef = useRef<number | null>(null);
  const spriteSheetHandlerRef = useRef<((options: SpriteSheetExportOptions) => SpriteSheetExportResult | null) | null>(null);
  const turntableHandlerRef = useRef<
    ((
      config: TurntableExportConfig,
      onProgress?: (progress: { currentFrame: number; totalFrames: number; percent: number }) => void
    ) => Promise<Blob | null>) | null
  >(null);
  const cameraHelperApiRef = useRef<{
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
  } | null>(null);
  const cameraExportHandlerRef = useRef<
    | ((
        path: CameraPath,
        config: CameraExportConfig,
        onProgress: (progress: CameraExportProgress) => void,
        abortSignal: { aborted: boolean },
        directorProject?: DirectorProject
      ) => Promise<{ blob: Blob; ext: 'mp4' | 'webm' | 'gif' } | null>)
    | null
  >(null);
  const cameraExportAbortRef = useRef<{ aborted: boolean }>({ aborted: false });
  const [onionSkinEnabled, setOnionSkinEnabled] = useState<boolean>(false);
  const [isRecordingTurntable, setIsRecordingTurntable] = useState<boolean>(false);
  const [turntableProgress, setTurntableProgress] = useState<{
    currentFrame: number;
    totalFrames: number;
    percent: number;
  } | null>(null);
  const [turntableConfig, setTurntableConfig] = useState<TurntableExportConfig>(() => ({
    spinEnabled: true,
    durationSec: 4,
    clipId: null,
    logoDataUrl: null,
    logoPosition: 'bottom-right',
    logoScale: 0.14,
    logoOpacity: 0.85,
    ...(initialData.turntableConfig || {}),
  }));

  const handleToggleIsolate = useCallback((targetId?: string) => {
    const id = targetId || activeNodeId;
    setIsolatedNodeId(prev => {
      const next = prev === id ? null : id;
      if (next) setActiveNodeId(next);
      return next;
    });
    sounds.playClick();
  }, [activeNodeId]);

  const handleToggleMirror = useCallback((axis: 'x' | 'y' | 'z') => {
    if (axis === 'x') setMirrorX(m => !m);
    if (axis === 'y') setMirrorY(m => !m);
    if (axis === 'z') setMirrorZ(m => !m);
    sounds.playClick();
  }, []);

  const [stats, setStats] = useState<{ voxels: number; triangles: number }>({ voxels: 0, triangles: 0 });
  const [isPlayMode, setIsPlayMode] = useState<boolean>(false);
  const [isDockCollapsed, setIsDockCollapsed] = useState<boolean>(false);
  const [isLeftPanelCollapsed, setIsLeftPanelCollapsed] = useState<boolean>(false);
  const [isRightPanelCollapsed, setIsRightPanelCollapsed] = useState<boolean>(false);
  const [activeModal, setActiveModal] = useState<'new' | 'presets' | 'export' | 'import' | 'library' | 'support' | null>(null);
  const [showManual, setShowManual] = useState<boolean>(false);
  const [showBotTour, setShowBotTour] = useState<boolean>(false);
  const [botTourMode, setBotTourMode] = useState<TourMode>('gui-tour');
  const [modalImportMode, setModalImportMode] = useState<'replace' | 'append'>('replace');

  const handlePrepareTourStep = useCallback((targetId: TourTargetId, action?: TourStepAction) => {
    setIsPlayMode(false);
    if (action?.persona) {
      setPersona(action.persona);
    }
    if (action?.editTool) {
      setEditTool(action.editTool);
    }
    if (action?.expandTimeline) {
      setIsDockCollapsed(false);
    }
    if (targetId === 'outliner') {
      setIsLeftPanelCollapsed(false);
    } else if (
      targetId === 'inspector-tabs' ||
      targetId === 'inspector-tools' ||
      targetId === 'bottom-help'
    ) {
      setIsRightPanelCollapsed(false);
      if (targetId === 'inspector-tools' && !action?.persona) {
        setPersona('edit');
      }
    } else if (targetId === 'footer-timeline') {
      setIsDockCollapsed(false);
    }
  }, []);
  const [activeDiskFile, setActiveDiskFile] = useState<{ name: string; handle: FileSaveHandle } | null>(null);
  const [activeLibraryProjectId, setActiveLibraryProjectId] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const saveToastTimerRef = useRef<number | null>(null);
  const showSaveToast = useCallback((msg: string) => {
    setSaveToast(msg);
    if (saveToastTimerRef.current !== null) {
      window.clearTimeout(saveToastTimerRef.current);
    }
    saveToastTimerRef.current = window.setTimeout(() => {
      setSaveToast(null);
      saveToastTimerRef.current = null;
    }, 2400);
  }, []);
  const [worldSettings, setWorldSettings] = useState<WorldBuilderSettings>(
    DEFAULT_WORLD_BUILDER_SETTINGS
  );
  const [worldFeedback, setWorldFeedback] = useState<string | null>(null);
  const worldFeedbackTimerRef = useRef<number | null>(null);

  const showWorldFeedback = useCallback((msg: string) => {
    setWorldFeedback(msg);
    if (worldFeedbackTimerRef.current !== null) {
      window.clearTimeout(worldFeedbackTimerRef.current);
    }
    worldFeedbackTimerRef.current = window.setTimeout(() => {
      setWorldFeedback(null);
      worldFeedbackTimerRef.current = null;
    }, 2800);
  }, []);

  const [undoStack, setUndoStack] = useState<HistoryState[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryState[]>([]);

  // Synchronous refs keep Undo/Redo 100% immune to rapid key-repeat (holding Ctrl+Z/Y) or stale closures
  const undoStackRef = useRef<HistoryState[]>(undoStack);
  const redoStackRef = useRef<HistoryState[]>(redoStack);
  const nodesRef = useRef<SceneNode[]>(nodes);
  const activeNodeIdRef = useRef<string>(activeNodeId);
  const paletteRef = useRef<PaletteColor[]>(palette);
  nodesRef.current = nodes;
  activeNodeIdRef.current = activeNodeId;
  paletteRef.current = palette;

  const commitUndoStack = useCallback((updater: (prev: HistoryState[]) => HistoryState[]) => {
    const next = updater(undoStackRef.current);
    undoStackRef.current = next;
    setUndoStack(next);
  }, []);

  const commitRedoStack = useCallback((updater: (prev: HistoryState[]) => HistoryState[]) => {
    const next = updater(redoStackRef.current);
    redoStackRef.current = next;
    setRedoStack(next);
  }, []);

  const clearHistoryStacks = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const hasUnsavedChangesRef = useRef<boolean>(false);

  // Guard against accidental tab close when scene has unsaved edits since last explicit Save/Export
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChangesRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const pushUndoEntry = useCallback(
    (entry: HistoryState, coalesceWindowMs = 0) => {
      hasUnsavedChangesRef.current = true;
      const now = entry.timestamp ?? Date.now();
      commitUndoStack((prev) => {
        if (entry.coalesceKey && coalesceWindowMs > 0 && prev.length > 0) {
          const last = prev[prev.length - 1];
          if (
            last.coalesceKey === entry.coalesceKey &&
            typeof last.timestamp === 'number' &&
            now - last.timestamp <= coalesceWindowMs
          ) {
            return [...prev.slice(0, -1), { ...last, timestamp: now }];
          }
        }
        return [...prev.slice(-49), { ...entry, timestamp: now }];
      });
      if (redoStackRef.current.length > 0) {
        commitRedoStack(() => []);
      }
    },
    [commitUndoStack, commitRedoStack]
  );

  const createRleSnapshot = useCallback((targetNodes: SceneNode[]): HistoryNodeSnapshot[] => {
    return targetNodes.map(n => ({
      id: n.id,
      size: [...n.size] as [number, number, number],
      pivot: [...n.pivot] as [number, number, number],
      voxelsRle: rleEncodeUint8(n.voxels),
      voxelsLength: n.voxels.length,
    }));
  }, []);

  const createFullSceneSnapshot = useCallback(
    (
      targetNodes: SceneNode[],
      targetActiveId: string,
      targetPalette?: PaletteColor[]
    ): NonNullable<HistoryState['fullScene']> => ({
      nodes: targetNodes.map((n): HistoryFullSceneNode => {
        const { voxels, dirtyChunks: _dc, ...meta } = n;
        return {
          meta: {
            ...meta,
            children: [...meta.children],
            size: [...meta.size] as [number, number, number],
            position: [...meta.position] as [number, number, number],
            rotation: [...meta.rotation] as [number, number, number],
            pivot: [...meta.pivot] as [number, number, number],
            keyframes: meta.keyframes.map((k) => ({
              ...k,
              position: [...k.position] as [number, number, number],
              rotation: [...k.rotation] as [number, number, number],
            })),
          },
          voxelsRle: rleEncodeUint8(voxels),
          voxelsLength: voxels.length,
        };
      }),
      activeNodeId: targetActiveId,
      palette: targetPalette ? targetPalette.map((c) => ({ ...c })) : undefined,
      clips: clipsRef.current.map((clip) => ({
        ...clip,
        tracks: Object.fromEntries(
          Object.entries(clip.tracks).map(([nId, kfs]) => [
            nId,
            kfs.map((k) => ({
              ...k,
              position: [...k.position] as [number, number, number],
              rotation: [...k.rotation] as [number, number, number],
            })),
          ])
        ),
      })),
    }),
    []
  );

  const restoreFullSceneSnapshot = useCallback(
    (snap: NonNullable<HistoryState['fullScene']>): SceneNode[] =>
      snap.nodes.map((entry) => ({
        ...entry.meta,
        children: [...entry.meta.children],
        size: [...entry.meta.size] as [number, number, number],
        position: [...entry.meta.position] as [number, number, number],
        rotation: [...entry.meta.rotation] as [number, number, number],
        pivot: [...entry.meta.pivot] as [number, number, number],
        keyframes: entry.meta.keyframes.map((k) => ({
          ...k,
          position: [...k.position] as [number, number, number],
          rotation: [...k.rotation] as [number, number, number],
        })),
        voxels: rleDecodeUint8(entry.voxelsRle, entry.voxelsLength),
        voxelVersion: (entry.meta.voxelVersion ?? 0) + 1,
        dirtyChunks: undefined,
      })),
    []
  );

  const handleUndo = useCallback(() => {
    const curUndo = undoStackRef.current;
    if (curUndo.length === 0) return;
    const last = curUndo[curUndo.length - 1];
    const curNodes = nodesRef.current;
    const curActiveId = activeNodeIdRef.current;
    const curPalette = paletteRef.current;

    if (last.fullScene) {
      const redoFull = createFullSceneSnapshot(
        curNodes,
        curActiveId,
        last.fullScene.palette ? curPalette : undefined
      );
      commitRedoStack(prev => [
        ...prev.slice(-49),
        { description: last.description, fullScene: redoFull },
      ]);
      const restored = restoreFullSceneSnapshot(last.fullScene);
      nodesRef.current = restored;
      setNodes(restored);
      const nextActiveId = last.fullScene.activeNodeId || restored[0]?.id || '';
      activeNodeIdRef.current = nextActiveId;
      setActiveNodeId(nextActiveId);
      if (last.fullScene.palette) {
        const nextPal = last.fullScene.palette.map((c) => ({ ...c }));
        paletteRef.current = nextPal;
        setPalette(nextPal);
      }
      if (last.fullScene.clips) {
        const nextClips = last.fullScene.clips.map((clip) => ({
          ...clip,
          tracks: Object.fromEntries(
            Object.entries(clip.tracks).map(([nId, kfs]) => [
              nId,
              kfs.map((k) => ({
                ...k,
                position: [...k.position] as [number, number, number],
                rotation: [...k.rotation] as [number, number, number],
              })),
            ])
          ),
        }));
        clipsRef.current = nextClips;
        setClips(nextClips);
      }
      setSelection(null);
      setPtResetNonce(n => n + 1);
      commitUndoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (last.transform) {
      const tr = last.transform;
      const target = curNodes.find(n => n.id === tr.nodeId);
      if (target) {
        commitRedoStack(prev => [
          ...prev.slice(-49),
          {
            description: last.description,
            transform: {
              nodeId: target.id,
              position: [...target.position] as [number, number, number],
              rotation: [...target.rotation] as [number, number, number],
              pivot: [...target.pivot] as [number, number, number],
              name: tr.name !== undefined ? target.name : undefined,
            },
          },
        ]);
        const nextNodes = curNodes.map(node =>
          node.id === tr.nodeId
            ? {
                ...node,
                position: [...tr.position] as [number, number, number],
                rotation: [...tr.rotation] as [number, number, number],
                pivot: [...tr.pivot] as [number, number, number],
                name: tr.name !== undefined ? tr.name : node.name,
              }
            : node
        );
        nodesRef.current = nextNodes;
        setNodes(nextNodes);
        setPtResetNonce(n => n + 1);
      }
      commitUndoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (last.paletteSnapshot) {
      const redoPal = curPalette.map(c => ({ ...c }));
      commitRedoStack(prev => [
        ...prev.slice(-49),
        { description: last.description, paletteSnapshot: redoPal },
      ]);
      const restoredPal = last.paletteSnapshot.map(c => ({ ...c }));
      paletteRef.current = restoredPal;
      setPalette(restoredPal);
      setPtResetNonce(n => n + 1);
      commitUndoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (last.delta && last.nodeId) {
      const target = curNodes.find(n => n.id === last.nodeId);
      if (target) {
        const { indices, before } = last.delta;
        const voxLen = target.voxels.length;
        for (let i = 0; i < indices.length; i++) {
          const idx = indices[i];
          if (idx < voxLen) {
            target.voxels[idx] = before[i];
          }
        }
        const dirtyChunks = collectDirtyChunksForIndices(indices, target.size);
        const linkedId = target.linkedGroupId;
        commitRedoStack(prev => [...prev.slice(-49), last]);
        const nextNodes = curNodes.map(node => {
          if (node.id === last.nodeId) {
            return {
              ...node,
              voxelVersion: (node.voxelVersion ?? 0) + 1,
              dirtyChunks,
            };
          }
          if (linkedId && node.linkedGroupId === linkedId) {
            return {
              ...node,
              voxels: new Uint8Array(target.voxels),
              voxelVersion: (node.voxelVersion ?? 0) + 1,
              dirtyChunks,
            };
          }
          return node;
        });
        nodesRef.current = nextNodes;
        setNodes(nextNodes);
        setPtResetNonce(n => n + 1);
      }
      commitUndoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (last.nodes && last.nodes.length > 0) {
      const affectedIds = new Set(last.nodes.map(sn => sn.id));
      const redoSnap = createRleSnapshot(curNodes.filter(n => affectedIds.has(n.id)));
      commitRedoStack(prev => [
        ...prev.slice(-49),
        { description: last.description, nodes: redoSnap },
      ]);

      const linkedRestored = new Map<string, { voxels: Uint8Array; size: [number, number, number]; pivot: [number, number, number] }>();
      for (const sn of last.nodes) {
        const cur = curNodes.find(n => n.id === sn.id);
        if (cur?.linkedGroupId) {
          linkedRestored.set(cur.linkedGroupId, {
            voxels: rleDecodeUint8(sn.voxelsRle, sn.voxelsLength),
            size: [...sn.size] as [number, number, number],
            pivot: [...sn.pivot] as [number, number, number],
          });
        }
      }

      const nextNodes = curNodes.map(node => {
        const saved = last.nodes?.find(sn => sn.id === node.id);
        if (saved) {
          return {
            ...node,
            voxels: rleDecodeUint8(saved.voxelsRle, saved.voxelsLength),
            size: [...saved.size] as [number, number, number],
            pivot: [...saved.pivot] as [number, number, number],
            voxelVersion: (node.voxelVersion ?? 0) + 1,
            dirtyChunks: undefined,
          };
        }
        if (node.linkedGroupId && linkedRestored.has(node.linkedGroupId)) {
          const lr = linkedRestored.get(node.linkedGroupId)!;
          return {
            ...node,
            voxels: new Uint8Array(lr.voxels),
            size: [...lr.size] as [number, number, number],
            pivot: [...lr.pivot] as [number, number, number],
            voxelVersion: (node.voxelVersion ?? 0) + 1,
            dirtyChunks: undefined,
          };
        }
        return node;
      });
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      setPtResetNonce(n => n + 1);
    }

    commitUndoStack(prev => prev.slice(0, -1));
    sounds.playClick();
  }, [commitUndoStack, commitRedoStack, createRleSnapshot, createFullSceneSnapshot, restoreFullSceneSnapshot]);

  const handleRedo = useCallback(() => {
    const curRedo = redoStackRef.current;
    if (curRedo.length === 0) return;
    const next = curRedo[curRedo.length - 1];
    const curNodes = nodesRef.current;
    const curActiveId = activeNodeIdRef.current;
    const curPalette = paletteRef.current;

    if (next.fullScene) {
      const undoFull = createFullSceneSnapshot(
        curNodes,
        curActiveId,
        next.fullScene.palette ? curPalette : undefined
      );
      commitUndoStack(prev => [
        ...prev.slice(-49),
        { description: next.description, fullScene: undoFull },
      ]);
      const restored = restoreFullSceneSnapshot(next.fullScene);
      nodesRef.current = restored;
      setNodes(restored);
      const nextActiveId = next.fullScene.activeNodeId || restored[0]?.id || '';
      activeNodeIdRef.current = nextActiveId;
      setActiveNodeId(nextActiveId);
      if (next.fullScene.palette) {
        const nextPal = next.fullScene.palette.map((c) => ({ ...c }));
        paletteRef.current = nextPal;
        setPalette(nextPal);
      }
      if (next.fullScene.clips) {
        const nextClips = next.fullScene.clips.map((clip) => ({
          ...clip,
          tracks: Object.fromEntries(
            Object.entries(clip.tracks).map(([nId, kfs]) => [
              nId,
              kfs.map((k) => ({
                ...k,
                position: [...k.position] as [number, number, number],
                rotation: [...k.rotation] as [number, number, number],
              })),
            ])
          ),
        }));
        clipsRef.current = nextClips;
        setClips(nextClips);
      }
      setSelection(null);
      setPtResetNonce(n => n + 1);
      commitRedoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (next.transform) {
      const tr = next.transform;
      const target = curNodes.find(n => n.id === tr.nodeId);
      if (target) {
        commitUndoStack(prev => [
          ...prev.slice(-49),
          {
            description: next.description,
            transform: {
              nodeId: target.id,
              position: [...target.position] as [number, number, number],
              rotation: [...target.rotation] as [number, number, number],
              pivot: [...target.pivot] as [number, number, number],
              name: tr.name !== undefined ? target.name : undefined,
            },
          },
        ]);
        const nextNodes = curNodes.map(node =>
          node.id === tr.nodeId
            ? {
                ...node,
                position: [...tr.position] as [number, number, number],
                rotation: [...tr.rotation] as [number, number, number],
                pivot: [...tr.pivot] as [number, number, number],
                name: tr.name !== undefined ? tr.name : node.name,
              }
            : node
        );
        nodesRef.current = nextNodes;
        setNodes(nextNodes);
        setPtResetNonce(n => n + 1);
      }
      commitRedoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (next.paletteSnapshot) {
      const undoPal = curPalette.map(c => ({ ...c }));
      commitUndoStack(prev => [
        ...prev.slice(-49),
        { description: next.description, paletteSnapshot: undoPal },
      ]);
      const restoredPal = next.paletteSnapshot.map(c => ({ ...c }));
      paletteRef.current = restoredPal;
      setPalette(restoredPal);
      setPtResetNonce(n => n + 1);
      commitRedoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (next.delta && next.nodeId) {
      const target = curNodes.find(n => n.id === next.nodeId);
      if (target) {
        const { indices, after } = next.delta;
        const voxLen = target.voxels.length;
        for (let i = 0; i < indices.length; i++) {
          const idx = indices[i];
          if (idx < voxLen) {
            target.voxels[idx] = after[i];
          }
        }
        const dirtyChunks = collectDirtyChunksForIndices(indices, target.size);
        const linkedId = target.linkedGroupId;
        commitUndoStack(prev => [...prev.slice(-49), next]);
        const nextNodes = curNodes.map(node => {
          if (node.id === next.nodeId) {
            return {
              ...node,
              voxelVersion: (node.voxelVersion ?? 0) + 1,
              dirtyChunks,
            };
          }
          if (linkedId && node.linkedGroupId === linkedId) {
            return {
              ...node,
              voxels: new Uint8Array(target.voxels),
              voxelVersion: (node.voxelVersion ?? 0) + 1,
              dirtyChunks,
            };
          }
          return node;
        });
        nodesRef.current = nextNodes;
        setNodes(nextNodes);
        setPtResetNonce(n => n + 1);
      }
      commitRedoStack(prev => prev.slice(0, -1));
      sounds.playClick();
      return;
    }

    if (next.nodes && next.nodes.length > 0) {
      const affectedIds = new Set(next.nodes.map(sn => sn.id));
      const undoSnap = createRleSnapshot(curNodes.filter(n => affectedIds.has(n.id)));
      commitUndoStack(prev => [
        ...prev.slice(-49),
        { description: next.description, nodes: undoSnap },
      ]);

      const linkedRestored = new Map<string, { voxels: Uint8Array; size: [number, number, number]; pivot: [number, number, number] }>();
      for (const sn of next.nodes) {
        const cur = curNodes.find(n => n.id === sn.id);
        if (cur?.linkedGroupId) {
          linkedRestored.set(cur.linkedGroupId, {
            voxels: rleDecodeUint8(sn.voxelsRle, sn.voxelsLength),
            size: [...sn.size] as [number, number, number],
            pivot: [...sn.pivot] as [number, number, number],
          });
        }
      }

      const nextNodes = curNodes.map(node => {
        const saved = next.nodes?.find(sn => sn.id === node.id);
        if (saved) {
          return {
            ...node,
            voxels: rleDecodeUint8(saved.voxelsRle, saved.voxelsLength),
            size: [...saved.size] as [number, number, number],
            pivot: [...saved.pivot] as [number, number, number],
            voxelVersion: (node.voxelVersion ?? 0) + 1,
            dirtyChunks: undefined,
          };
        }
        if (node.linkedGroupId && linkedRestored.has(node.linkedGroupId)) {
          const lr = linkedRestored.get(node.linkedGroupId)!;
          return {
            ...node,
            voxels: new Uint8Array(lr.voxels),
            size: [...lr.size] as [number, number, number],
            pivot: [...lr.pivot] as [number, number, number],
            voxelVersion: (node.voxelVersion ?? 0) + 1,
            dirtyChunks: undefined,
          };
        }
        return node;
      });
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      setPtResetNonce(n => n + 1);
    }

    commitRedoStack(prev => prev.slice(0, -1));
    sounds.playClick();
  }, [commitUndoStack, commitRedoStack, createRleSnapshot, createFullSceneSnapshot, restoreFullSceneSnapshot]);

  const handleModifyNodeVoxels = useCallback((
    nodeId: string,
    newVoxels: Uint8Array,
    description: string,
    newSize?: [number, number, number],
    newPivot?: [number, number, number],
    options?: { dirtyChunks?: string[]; delta?: VoxelDelta; strokeId?: string }
  ) => {
    hasUnsavedChangesRef.current = true;
    if (options?.delta && !newSize && !newPivot) {
      // Fast delta path: O(changed voxels) memory & sub-ms incremental chunk rebuild.
      // When strokeId matches the latest Undo entry, merge deltas so an entire drag brushstroke = 1 Undo step!
      const incomingDelta = options.delta;
      const strokeId = options.strokeId;
      commitUndoStack(prev => {
        const last = prev[prev.length - 1];
        if (strokeId && last && last.strokeId === strokeId && last.nodeId === nodeId && last.delta) {
          const merged = new Map<number, { before: number; after: number }>();
          const prevD = last.delta;
          for (let i = 0; i < prevD.indices.length; i++) {
            merged.set(prevD.indices[i], { before: prevD.before[i], after: prevD.after[i] });
          }
          for (let i = 0; i < incomingDelta.indices.length; i++) {
            const idx = incomingDelta.indices[i];
            const existing = merged.get(idx);
            if (existing) {
              existing.after = incomingDelta.after[i];
            } else {
              merged.set(idx, { before: incomingDelta.before[i], after: incomingDelta.after[i] });
            }
          }
          const len = merged.size;
          const indices = new Uint32Array(len);
          const before = new Uint8Array(len);
          const after = new Uint8Array(len);
          let k = 0;
          merged.forEach((entry, idx) => {
            if (entry.before === entry.after) return;
            indices[k] = idx;
            before[k] = entry.before;
            after[k] = entry.after;
            k++;
          });
          const mergedDelta: VoxelDelta = {
            indices: k === len ? indices : indices.subarray(0, k),
            before: k === len ? before : before.subarray(0, k),
            after: k === len ? after : after.subarray(0, k),
          };
          return [
            ...prev.slice(0, -1),
            {
              ...last,
              delta: mergedDelta,
            },
          ];
        }
        return [
          ...prev.slice(-49),
          {
            description,
            nodeId,
            delta: incomingDelta,
            strokeId,
          },
        ];
      });
      commitRedoStack(() => []);
    } else {
      // RLE-compressed single-node snapshot for size expansion, floodfill, or extrude
      const target = nodesRef.current.find(n => n.id === nodeId);
      if (target) {
        const strokeId = options?.strokeId;
        commitUndoStack(prev => {
          const last = prev[prev.length - 1];
          if (strokeId && last && last.strokeId === strokeId && last.nodes) {
            return prev;
          }
          return [
            ...prev.slice(-49),
            {
              description,
              strokeId,
              nodes: createRleSnapshot([target]),
            },
          ];
        });
        commitRedoStack(() => []);
      }
    }

    setNodes(prev => {
      const source = prev.find(n => n.id === nodeId);
      const linkedId = source?.linkedGroupId;
      const next = prev.map(node => {
        if (node.id === nodeId) {
          return {
            ...node,
            voxels: newVoxels,
            size: newSize || node.size,
            pivot: newPivot || node.pivot,
            voxelVersion: (node.voxelVersion ?? 0) + 1,
            dirtyChunks: newSize || newPivot ? undefined : options?.dirtyChunks,
          };
        }
        if (linkedId && node.linkedGroupId === linkedId) {
          return {
            ...node,
            voxels: new Uint8Array(newVoxels),
            size: newSize ? ([...newSize] as [number, number, number]) : node.size,
            pivot: newPivot ? ([...newPivot] as [number, number, number]) : node.pivot,
            voxelVersion: (node.voxelVersion ?? 0) + 1,
            dirtyChunks: newSize || newPivot ? undefined : options?.dirtyChunks,
          };
        }
        return node;
      });
      nodesRef.current = next;
      return next;
    });
  }, [commitUndoStack, commitRedoStack, createRleSnapshot]);

  const showVolumeFeedback = useCallback((msg: string) => {
    setVolumeFeedback(msg);
    if (volumeFeedbackTimerRef.current !== null) {
      window.clearTimeout(volumeFeedbackTimerRef.current);
    }
    volumeFeedbackTimerRef.current = window.setTimeout(() => {
      setVolumeFeedback(null);
      volumeFeedbackTimerRef.current = null;
    }, 2600);
  }, []);

  // Clear selection if switching to a different active node
  useEffect(() => {
    if (selection && selection.nodeId !== activeNodeId) {
      setSelection(null);
    }
  }, [activeNodeId, selection]);

  const handleSelectionAction = useCallback((
    action: 'all' | 'invert' | 'clear' | 'delete' | 'fill' | 'copy' | 'cut' | 'paste' | 'duplicate'
  ) => {
    const targetNode = nodes.find(n => n.id === activeNodeId) || nodes.find(n => !n.isController);
    if (!targetNode || targetNode.isController) return;
    const activeSel =
      selection && selection.nodeId === targetNode.id ? selection.indices : [];

    if (action === 'clear') {
      if (selection) {
        setSelection(null);
        sounds.playTick();
      }
      return;
    }

    if (action === 'all') {
      const all = selectAllVoxels(targetNode.voxels);
      setSelection(all.length > 0 ? { nodeId: targetNode.id, indices: all } : null);
      showVolumeFeedback(`Selected ${all.length.toLocaleString()} vx`);
      sounds.playTick();
      return;
    }

    if (action === 'invert') {
      const inv = invertSelection(targetNode.voxels, activeSel);
      setSelection(inv.length > 0 ? { nodeId: targetNode.id, indices: inv } : null);
      showVolumeFeedback(`Inverted (${inv.length.toLocaleString()} vx)`);
      sounds.playTick();
      return;
    }

    if (action === 'delete') {
      if (activeSel.length === 0) return;
      const res = deleteSelectedVoxels(targetNode.voxels, targetNode.size, targetNode.pivot, activeSel);
      if (res.changed) {
        handleModifyNodeVoxels(targetNode.id, res.voxels, 'Delete Selection');
        setSelection(null);
        if (res.info) showVolumeFeedback(res.info);
        sounds.playBlockBreak();
      }
      return;
    }

    if (action === 'fill') {
      if (activeSel.length === 0) return;
      const res = fillSelectedVoxels(
        targetNode.voxels,
        targetNode.size,
        targetNode.pivot,
        activeSel,
        activeColorIndex
      );
      if (res.changed) {
        handleModifyNodeVoxels(targetNode.id, res.voxels, 'Fill Selection');
        if (res.info) showVolumeFeedback(res.info);
        sounds.playBlockPlace();
      }
      return;
    }

    if (action === 'copy' || action === 'cut') {
      if (activeSel.length === 0) return;
      const clip = copySelectionToClipboard(targetNode.voxels, targetNode.size, activeSel);
      if (!clip) return;
      setClipboard(clip);
      pasteStepRef.current = 1;
      if (action === 'cut') {
        const res = deleteSelectedVoxels(targetNode.voxels, targetNode.size, targetNode.pivot, activeSel);
        if (res.changed) {
          handleModifyNodeVoxels(targetNode.id, res.voxels, 'Cut Selection');
          setSelection(null);
        }
        showVolumeFeedback(`Cut ${clip.voxels.length.toLocaleString()} vx`);
        sounds.playBlockBreak();
      } else {
        showVolumeFeedback(`Copied ${clip.voxels.length.toLocaleString()} vx`);
        sounds.playClick();
      }
      return;
    }

    if (action === 'paste') {
      if (!clipboard || clipboard.voxels.length === 0) return;
      const step = pasteStepRef.current;
      pasteStepRef.current = step + 1;
      const res = pasteClipboardIntoNode(
        targetNode.voxels,
        targetNode.size,
        targetNode.pivot,
        clipboard,
        [step, 0, 0]
      );
      if (res.changed) {
        const dimsChanged =
          res.size[0] !== targetNode.size[0] ||
          res.size[1] !== targetNode.size[1] ||
          res.size[2] !== targetNode.size[2];
        handleModifyNodeVoxels(
          targetNode.id,
          res.voxels,
          'Paste Voxels',
          dimsChanged ? res.size : undefined,
          dimsChanged ? res.pivot : undefined
        );
        if (res.nextSelection && res.nextSelection.length > 0) {
          setSelection({ nodeId: targetNode.id, indices: res.nextSelection });
        }
        if (res.info) showVolumeFeedback(res.info);
        sounds.playBlockPlace();
      }
      return;
    }

    if (action === 'duplicate') {
      if (activeSel.length === 0) return;
      const clip = copySelectionToClipboard(targetNode.voxels, targetNode.size, activeSel);
      if (!clip) return;
      const res = pasteClipboardIntoNode(
        targetNode.voxels,
        targetNode.size,
        targetNode.pivot,
        clip,
        [1, 0, 0]
      );
      if (res.changed) {
        const dimsChanged =
          res.size[0] !== targetNode.size[0] ||
          res.size[1] !== targetNode.size[1] ||
          res.size[2] !== targetNode.size[2];
        handleModifyNodeVoxels(
          targetNode.id,
          res.voxels,
          'Duplicate Selection',
          dimsChanged ? res.size : undefined,
          dimsChanged ? res.pivot : undefined
        );
        if (res.nextSelection && res.nextSelection.length > 0) {
          setSelection({ nodeId: targetNode.id, indices: res.nextSelection });
        }
        showVolumeFeedback(`Duplicated ${clip.voxels.length.toLocaleString()} vx (+X)`);
        sounds.playBlockPlace();
      }
    }
  }, [nodes, activeNodeId, selection, clipboard, activeColorIndex, handleModifyNodeVoxels, showVolumeFeedback]);

  const handleNudgeSelection = useCallback((dx: number, dy: number, dz: number) => {
    const targetNode = nodes.find(n => n.id === activeNodeId);
    if (!targetNode || targetNode.isController) return;
    if (!selection || selection.nodeId !== targetNode.id || selection.indices.length === 0) return;

    const res = nudgeSelectedVoxels(
      targetNode.voxels,
      targetNode.size,
      targetNode.pivot,
      selection.indices,
      dx,
      dy,
      dz
    );
    if (res.changed) {
      const dimsChanged =
        res.size[0] !== targetNode.size[0] ||
        res.size[1] !== targetNode.size[1] ||
        res.size[2] !== targetNode.size[2];
      handleModifyNodeVoxels(
        targetNode.id,
        res.voxels,
        'Move Selection',
        dimsChanged ? res.size : undefined,
        dimsChanged ? res.pivot : undefined
      );
      if (res.nextSelection) {
        setSelection({ nodeId: targetNode.id, indices: res.nextSelection });
      }
      sounds.playTick();
    }
  }, [nodes, activeNodeId, selection, handleModifyNodeVoxels]);

  // Custom Grid Resize: expand or shrink a part's voxel canvas (4–256 per axis) non-destructively
  const handleResizeNode = useCallback(
    (targetId: string, targetSize: [number, number, number]) => {
      const targetNode = nodes.find(n => n.id === targetId);
      if (!targetNode || targetNode.isController) return;

      const primaryRes = resizeNodeVolume(targetNode, targetSize);
      if (!primaryRes.changed) {
        sounds.playTick();
        showVolumeFeedback(primaryRes.info);
        return;
      }

      const linkedId = targetNode.linkedGroupId;
      const resizeResults = new Map<string, ReturnType<typeof resizeNodeVolume>>();
      resizeResults.set(targetNode.id, primaryRes);

      if (linkedId) {
        for (const n of nodes) {
          if (n.id !== targetNode.id && n.linkedGroupId === linkedId && !n.isController) {
            const sibRes = resizeNodeVolume(n, targetSize);
            if (sibRes.changed) resizeResults.set(n.id, sibRes);
          }
        }
      }

      const posDeltaByNode = new Map<string, [number, number, number]>();
      resizeResults.forEach((r, nId) => {
        if (
          Math.abs(r.posDeltaParent[0]) > 1e-4 ||
          Math.abs(r.posDeltaParent[1]) > 1e-4 ||
          Math.abs(r.posDeltaParent[2]) > 1e-4
        ) {
          posDeltaByNode.set(nId, r.posDeltaParent);
        }
      });

      const childShiftByNode = new Map<string, [number, number, number]>();
      for (const n of nodes) {
        if (!n.parentId) continue;
        const parentRes = resizeResults.get(n.parentId);
        if (!parentRes) continue;
        const [dx, dy, dz] = parentRes.pivotDeltaLocal;
        if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4) {
          childShiftByNode.set(n.id, [-dx, -dy, -dz]);
        }
      }

      const affectedNodes = nodes.filter(n => resizeResults.has(n.id) || childShiftByNode.has(n.id));
      pushUndoEntry({
        description: `Resize Grid (${targetNode.name} → ${primaryRes.size[0]}×${primaryRes.size[1]}×${primaryRes.size[2]})`,
        nodes: createRleSnapshot(affectedNodes),
      });

      const shiftKfs = (kfs: SceneNode['keyframes'], delta: [number, number, number]) =>
        kfs.map(kf => ({
          ...kf,
          position: [
            parseFloat((kf.position[0] + delta[0]).toFixed(2)),
            parseFloat((kf.position[1] + delta[1]).toFixed(2)),
            parseFloat((kf.position[2] + delta[2]).toFixed(2)),
          ] as [number, number, number],
        }));

      setNodes(prev =>
        prev.map(n => {
          const res = resizeResults.get(n.id);
          const childShift = childShiftByNode.get(n.id);
          if (!res && !childShift) return n;

          let nextPos: [number, number, number] = res ? res.position : n.position;
          let nextKfs = n.keyframes;

          const selfDelta = posDeltaByNode.get(n.id);
          if (selfDelta && nextKfs.length > 0) {
            nextKfs = shiftKfs(nextKfs, selfDelta);
          }
          if (childShift) {
            nextPos = [
              parseFloat((nextPos[0] + childShift[0]).toFixed(2)),
              parseFloat((nextPos[1] + childShift[1]).toFixed(2)),
              parseFloat((nextPos[2] + childShift[2]).toFixed(2)),
            ];
            if (nextKfs.length > 0) {
              nextKfs = shiftKfs(nextKfs, childShift);
            }
          }

          return {
            ...n,
            voxels: res ? (n.id === targetNode.id ? res.voxels : new Uint8Array(res.voxels)) : n.voxels,
            size: res ? res.size : n.size,
            pivot: res ? res.pivot : n.pivot,
            position: nextPos,
            keyframes: nextKfs,
            voxelVersion: res ? (n.voxelVersion ?? 0) + 1 : n.voxelVersion,
            dirtyChunks: res ? undefined : n.dirtyChunks,
          };
        })
      );

      if (posDeltaByNode.size > 0 || childShiftByNode.size > 0) {
        setClips(prev =>
          prev.map(clip => {
            let touched = false;
            const nextTracks = { ...clip.tracks };
            for (const [nId, kfs] of Object.entries(clip.tracks)) {
              const d1 = posDeltaByNode.get(nId);
              const d2 = childShiftByNode.get(nId);
              if (!d1 && !d2) continue;
              const sumDelta: [number, number, number] = [
                (d1?.[0] ?? 0) + (d2?.[0] ?? 0),
                (d1?.[1] ?? 0) + (d2?.[1] ?? 0),
                (d1?.[2] ?? 0) + (d2?.[2] ?? 0),
              ];
              nextTracks[nId] = shiftKfs(kfs, sumDelta);
              touched = true;
            }
            return touched ? { ...clip, tracks: nextTracks } : clip;
          })
        );
      }

      if (selection && resizeResults.has(selection.nodeId)) {
        setSelection(null);
      }
      sounds.playClick();
      showVolumeFeedback(primaryRes.info);
    },
    [nodes, selection, pushUndoEntry, createRleSnapshot, showVolumeFeedback]
  );

  // Auto-Trim / Fit Bounds: shrinks a part's grid tightly to occupied voxels while locking world position & clamping out-of-bounds pivots
  const handleFitPartBounds = useCallback((targetId?: string) => {
    const id = targetId || activeNodeId;
    const targetNode = nodes.find(n => n.id === id);
    if (!targetNode || targetNode.isController || targetNode.voxels.length === 0) return;

    const primaryRes = trimNodeToOccupiedBounds(targetNode);
    if (!primaryRes.changed) {
      sounds.playTick();
      showVolumeFeedback(primaryRes.info);
      return;
    }

    const linkedId = targetNode.linkedGroupId;
    const trimResults = new Map<string, ReturnType<typeof trimNodeToOccupiedBounds>>();
    trimResults.set(targetNode.id, primaryRes);

    if (linkedId) {
      for (const n of nodes) {
        if (n.id !== targetNode.id && n.linkedGroupId === linkedId && !n.isController) {
          const sibRes = trimNodeToOccupiedBounds(n);
          if (sibRes.changed) trimResults.set(n.id, sibRes);
        }
      }
    }

    // Track parent-space position deltas (for node & clip keyframes) and child-local inverse deltas
    const posDeltaByNode = new Map<string, [number, number, number]>();
    trimResults.forEach((r, nId) => {
      if (
        Math.abs(r.posDeltaParent[0]) > 1e-4 ||
        Math.abs(r.posDeltaParent[1]) > 1e-4 ||
        Math.abs(r.posDeltaParent[2]) > 1e-4
      ) {
        posDeltaByNode.set(nId, r.posDeltaParent);
      }
    });

    const childShiftByNode = new Map<string, [number, number, number]>();
    for (const n of nodes) {
      if (!n.parentId) continue;
      const parentRes = trimResults.get(n.parentId);
      if (!parentRes) continue;
      const [dx, dy, dz] = parentRes.pivotDeltaLocal;
      if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4) {
        childShiftByNode.set(n.id, [-dx, -dy, -dz]);
      }
    }

    const affectedNodes = nodes.filter(n => trimResults.has(n.id) || childShiftByNode.has(n.id));
    pushUndoEntry({
      description: `Fit Bounds (${targetNode.name})`,
      nodes: createRleSnapshot(affectedNodes),
    });

    const shiftKfs = (kfs: SceneNode['keyframes'], delta: [number, number, number]) =>
      kfs.map(kf => ({
        ...kf,
        position: [
          parseFloat((kf.position[0] + delta[0]).toFixed(2)),
          parseFloat((kf.position[1] + delta[1]).toFixed(2)),
          parseFloat((kf.position[2] + delta[2]).toFixed(2)),
        ] as [number, number, number],
      }));

    setNodes(prev =>
      prev.map(n => {
        const tr = trimResults.get(n.id);
        const childShift = childShiftByNode.get(n.id);
        if (!tr && !childShift) return n;

        let nextPos: [number, number, number] = tr ? tr.position : n.position;
        let nextKfs = n.keyframes;

        const selfDelta = posDeltaByNode.get(n.id);
        if (selfDelta && nextKfs.length > 0) {
          nextKfs = shiftKfs(nextKfs, selfDelta);
        }
        if (childShift) {
          nextPos = [
            parseFloat((nextPos[0] + childShift[0]).toFixed(2)),
            parseFloat((nextPos[1] + childShift[1]).toFixed(2)),
            parseFloat((nextPos[2] + childShift[2]).toFixed(2)),
          ];
          if (nextKfs.length > 0) {
            nextKfs = shiftKfs(nextKfs, childShift);
          }
        }

        return {
          ...n,
          voxels: tr ? (n.id === targetNode.id ? tr.voxels : new Uint8Array(tr.voxels)) : n.voxels,
          size: tr ? tr.size : n.size,
          pivot: tr ? tr.pivot : n.pivot,
          position: nextPos,
          keyframes: nextKfs,
          voxelVersion: tr ? (n.voxelVersion ?? 0) + 1 : n.voxelVersion,
          dirtyChunks: tr ? undefined : n.dirtyChunks,
        };
      })
    );

    if (posDeltaByNode.size > 0 || childShiftByNode.size > 0) {
      setClips(prev =>
        prev.map(clip => {
          let touched = false;
          const nextTracks = { ...clip.tracks };
          for (const [nId, kfs] of Object.entries(clip.tracks)) {
            const d1 = posDeltaByNode.get(nId);
            const d2 = childShiftByNode.get(nId);
            if (!d1 && !d2) continue;
            const total: [number, number, number] = [
              (d1?.[0] ?? 0) + (d2?.[0] ?? 0),
              (d1?.[1] ?? 0) + (d2?.[1] ?? 0),
              (d1?.[2] ?? 0) + (d2?.[2] ?? 0),
            ];
            nextTracks[nId] = shiftKfs(kfs, total);
            touched = true;
          }
          return touched ? { ...clip, tracks: nextTracks } : clip;
        })
      );
    }

    if (selection && trimResults.has(selection.nodeId)) {
      setSelection(null);
    }
    sounds.playClick();
    showVolumeFeedback(primaryRes.info);
  }, [nodes, activeNodeId, selection, showVolumeFeedback]);

  // Batch Auto-Trim: trims every part in the scene that has wasted empty padding in one atomic Undo step
  const handleFitAllPartsBounds = useCallback(() => {
    const trimResults = new Map<string, ReturnType<typeof trimNodeToOccupiedBounds>>();
    for (const n of nodes) {
      if (n.isController || n.voxels.length === 0) continue;
      const res = trimNodeToOccupiedBounds(n);
      if (res.changed) trimResults.set(n.id, res);
    }

    if (trimResults.size === 0) {
      sounds.playTick();
      showVolumeFeedback('All parts already tight');
      return;
    }

    const posDeltaByNode = new Map<string, [number, number, number]>();
    trimResults.forEach((r, nId) => {
      if (
        Math.abs(r.posDeltaParent[0]) > 1e-4 ||
        Math.abs(r.posDeltaParent[1]) > 1e-4 ||
        Math.abs(r.posDeltaParent[2]) > 1e-4
      ) {
        posDeltaByNode.set(nId, r.posDeltaParent);
      }
    });

    const childShiftByNode = new Map<string, [number, number, number]>();
    for (const n of nodes) {
      if (!n.parentId) continue;
      const parentRes = trimResults.get(n.parentId);
      if (!parentRes) continue;
      const [dx, dy, dz] = parentRes.pivotDeltaLocal;
      if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4) {
        childShiftByNode.set(n.id, [-dx, -dy, -dz]);
      }
    }

    const affectedNodes = nodes.filter(n => trimResults.has(n.id) || childShiftByNode.has(n.id));
    pushUndoEntry({
      description: `Fit All Part Bounds (${trimResults.size})`,
      nodes: createRleSnapshot(affectedNodes),
    });

    const shiftKfs = (kfs: SceneNode['keyframes'], delta: [number, number, number]) =>
      kfs.map(kf => ({
        ...kf,
        position: [
          parseFloat((kf.position[0] + delta[0]).toFixed(2)),
          parseFloat((kf.position[1] + delta[1]).toFixed(2)),
          parseFloat((kf.position[2] + delta[2]).toFixed(2)),
        ] as [number, number, number],
      }));

    setNodes(prev =>
      prev.map(n => {
        const tr = trimResults.get(n.id);
        const childShift = childShiftByNode.get(n.id);
        if (!tr && !childShift) return n;

        let nextPos: [number, number, number] = tr ? tr.position : n.position;
        let nextKfs = n.keyframes;

        const selfDelta = posDeltaByNode.get(n.id);
        if (selfDelta && nextKfs.length > 0) {
          nextKfs = shiftKfs(nextKfs, selfDelta);
        }
        if (childShift) {
          nextPos = [
            parseFloat((nextPos[0] + childShift[0]).toFixed(2)),
            parseFloat((nextPos[1] + childShift[1]).toFixed(2)),
            parseFloat((nextPos[2] + childShift[2]).toFixed(2)),
          ];
          if (nextKfs.length > 0) {
            nextKfs = shiftKfs(nextKfs, childShift);
          }
        }

        return {
          ...n,
          voxels: tr ? tr.voxels : n.voxels,
          size: tr ? tr.size : n.size,
          pivot: tr ? tr.pivot : n.pivot,
          position: nextPos,
          keyframes: nextKfs,
          voxelVersion: tr ? (n.voxelVersion ?? 0) + 1 : n.voxelVersion,
          dirtyChunks: tr ? undefined : n.dirtyChunks,
        };
      })
    );

    if (posDeltaByNode.size > 0 || childShiftByNode.size > 0) {
      setClips(prev =>
        prev.map(clip => {
          let touched = false;
          const nextTracks = { ...clip.tracks };
          for (const [nId, kfs] of Object.entries(clip.tracks)) {
            const d1 = posDeltaByNode.get(nId);
            const d2 = childShiftByNode.get(nId);
            if (!d1 && !d2) continue;
            const total: [number, number, number] = [
              (d1?.[0] ?? 0) + (d2?.[0] ?? 0),
              (d1?.[1] ?? 0) + (d2?.[1] ?? 0),
              (d1?.[2] ?? 0) + (d2?.[2] ?? 0),
            ];
            nextTracks[nId] = shiftKfs(kfs, total);
            touched = true;
          }
          return touched ? { ...clip, tracks: nextTracks } : clip;
        })
      );
    }

    if (selection && trimResults.has(selection.nodeId)) {
      setSelection(null);
    }
    sounds.playClick();
    showVolumeFeedback(`Fit Bounds: ${trimResults.size} part${trimResults.size === 1 ? '' : 's'} trimmed`);
  }, [nodes, selection, showVolumeFeedback]);

  // Automatic Pivot Point -> exact 3D Center (default), Bottom, Top, or World (0,0,0)
  // Keeps voxels, direct children, and animation keyframes completely stationary
  const handleAutoPivotToOrigin = useCallback((targetId?: string, mode: AutoPivotMode = 'center') => {
    const id = targetId || activeNodeId;
    const targetNode = nodes.find(n => n.id === id);
    if (!targetNode) return;

    const modeLabel =
      mode === 'center'
        ? 'Center'
        : mode === 'bottom'
          ? 'Bottom Center'
          : mode === 'top'
            ? 'Top Center'
            : 'World (0, 0, 0)';

    const res = computeAutoPivot(targetNode, nodes, mode);
    if (!res.changed) {
      sounds.playTick();
      showSaveToast(`Pivot already at ${modeLabel} — ${targetNode.name}`);
      return;
    }

    pushUndoEntry({
      description: `Auto Pivot ${modeLabel} (${targetNode.name})`,
      fullScene: createFullSceneSnapshot(nodes, activeNodeIdRef.current),
    });

    const [dx, dy, dz] = res.pivotDeltaLocal;
    const hasChildShift =
      Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4;
    const childShift: [number, number, number] = [-dx, -dy, -dz];

    const hasPosDelta =
      Math.abs(res.posDeltaParent[0]) > 1e-4 ||
      Math.abs(res.posDeltaParent[1]) > 1e-4 ||
      Math.abs(res.posDeltaParent[2]) > 1e-4;

    const directChildIds = new Set<string>(
      nodes.filter(n => n.parentId === targetNode.id).map(n => n.id)
    );

    const clean = (v: number): number => {
      const r = parseFloat(v.toFixed(2));
      return Object.is(r, -0) ? 0 : r;
    };

    const shiftKfs = (kfs: SceneNode['keyframes'], delta: [number, number, number]) =>
      kfs.map(kf => ({
        ...kf,
        position: [
          clean(kf.position[0] + delta[0]),
          clean(kf.position[1] + delta[1]),
          clean(kf.position[2] + delta[2]),
        ] as [number, number, number],
      }));

    setNodes(prev =>
      prev.map(n => {
        if (n.id === targetNode.id) {
          return {
            ...n,
            position: res.position,
            pivot: res.pivot,
            keyframes:
              hasPosDelta && n.keyframes.length > 0
                ? shiftKfs(n.keyframes, res.posDeltaParent)
                : n.keyframes,
          };
        }
        if (hasChildShift && directChildIds.has(n.id)) {
          return {
            ...n,
            position: [
              clean(n.position[0] + childShift[0]),
              clean(n.position[1] + childShift[1]),
              clean(n.position[2] + childShift[2]),
            ] as [number, number, number],
            keyframes:
              n.keyframes.length > 0
                ? shiftKfs(n.keyframes, childShift)
                : n.keyframes,
          };
        }
        return n;
      })
    );

    if (hasPosDelta || (hasChildShift && directChildIds.size > 0)) {
      setClips(prev =>
        prev.map(clip => {
          let touched = false;
          const nextTracks = { ...clip.tracks };
          for (const [nId, kfs] of Object.entries(clip.tracks)) {
            if (nId === targetNode.id && hasPosDelta) {
              nextTracks[nId] = shiftKfs(kfs, res.posDeltaParent);
              touched = true;
            } else if (hasChildShift && directChildIds.has(nId)) {
              nextTracks[nId] = shiftKfs(kfs, childShift);
              touched = true;
            }
          }
          return touched ? { ...clip, tracks: nextTracks } : clip;
        })
      );
    }

    sounds.playClick();
    showSaveToast(`Auto Pivot → ${modeLabel} (${targetNode.name})`);
  }, [nodes, activeNodeId, pushUndoEntry, createFullSceneSnapshot, showSaveToast]);

  const handleVolumeOperation = useCallback((op: VolumeOpType) => {
    const targetNode = nodes.find(n => n.id === activeNodeId);
    if (!targetNode || targetNode.isController || targetNode.voxels.length === 0) return;

    if (op === 'crop') {
      handleFitPartBounds(targetNode.id);
      return;
    }

    const activeSel =
      selection && selection.nodeId === targetNode.id && selection.indices.length > 0
        ? selection.indices
        : undefined;

    const labelMap: Record<Exclude<VolumeOpType, 'crop'>, string> = {
      rotateX: 'Rotate 90° X',
      rotateY: 'Rotate 90° Y',
      rotateZ: 'Rotate 90° Z',
      flipX: 'Flip X',
      flipY: 'Flip Y',
      flipZ: 'Flip Z',
      hollow: 'Hollow Volume',
      scale2x: 'Scale 2×',
      scaleHalf: 'Scale ½×',
    };
    const label = labelMap[op];
    const targetId = targetNode.id;
    const origSize = [...targetNode.size] as [number, number, number];
    const origPivot = [...targetNode.pivot] as [number, number, number];

    void runVolumeOpAsync(op, targetNode.voxels, origSize, origPivot, activeSel).then((res) => {
      if (res.changed) {
        const dimsChanged =
          res.size[0] !== origSize[0] ||
          res.size[1] !== origSize[1] ||
          res.size[2] !== origSize[2] ||
          res.pivot[0] !== origPivot[0] ||
          res.pivot[1] !== origPivot[1] ||
          res.pivot[2] !== origPivot[2];
        handleModifyNodeVoxels(
          targetId,
          res.voxels,
          label,
          dimsChanged ? res.size : undefined,
          dimsChanged ? res.pivot : undefined
        );
        if (res.nextSelection !== undefined) {
          setSelection(res.nextSelection.length > 0 ? { nodeId: targetId, indices: res.nextSelection } : null);
        } else if (dimsChanged) {
          setSelection(null);
        }
        sounds.playClick();
      } else {
        sounds.playTick();
      }
      if (res.info) showVolumeFeedback(res.info);
    });
  }, [nodes, activeNodeId, selection, handleModifyNodeVoxels, handleFitPartBounds, showVolumeFeedback]);

  // AV-5: Auto-Biome / Slope-Painting on active terrain node
  const handleApplyAutoBiome = useCallback((config: AutoBiomeConfig) => {
    const targetNode = nodes.find(n => n.id === activeNodeId);
    if (!targetNode || targetNode.isController || targetNode.voxels.length === 0) return;

    const res = applyAutoBiomeToNode(targetNode, nodes, palette, config);
    const presetMeta = BIOME_PRESETS.find(p => p.id === config.preset);
    if (res.paintedCount > 0 || res.waterAddedCount > 0) {
      setPalette(res.nextPalette);
      handleModifyNodeVoxels(
        targetNode.id,
        res.nextVoxels,
        `Auto-Biome (${presetMeta?.name || config.preset})`
      );
      sounds.playClick();
      showVolumeFeedback(
        `${presetMeta?.name || 'Biome'}: ${res.paintedCount.toLocaleString()} painted` +
        (res.waterAddedCount > 0 ? ` · +${res.waterAddedCount.toLocaleString()} fluid` : '')
      );
    } else {
      sounds.playTick();
      showVolumeFeedback('No surface voxels to paint');
    }
  }, [nodes, activeNodeId, palette, handleModifyNodeVoxels, showVolumeFeedback]);

  // MV-4: 2-Node CSG Boolean Operations (Union / Subtract / Intersect) — Web Worker offloaded for large grids
  const handleBooleanOperation = useCallback(
    (partnerNodeId: string, op: NodeBooleanOp) => {
      const targetNode = nodes.find(n => n.id === activeNodeId);
      const toolNode = nodes.find(n => n.id === partnerNodeId);
      if (!targetNode || !toolNode || targetNode.isController || toolNode.isController) return;
      if (targetNode.id === toolNode.id) return;

      const targetId = targetNode.id;
      const toolName = toolNode.name;
      const origSize = [...targetNode.size] as [number, number, number];
      const origPivot = [...targetNode.pivot] as [number, number, number];

      void runBooleanOpAsync(targetNode, toolNode, nodes, op).then((res) => {
        if (res.changed) {
          const dimsChanged =
            res.size[0] !== origSize[0] ||
            res.size[1] !== origSize[1] ||
            res.size[2] !== origSize[2] ||
            res.pivot[0] !== origPivot[0] ||
            res.pivot[1] !== origPivot[1] ||
            res.pivot[2] !== origPivot[2];
          const opLabel = op === 'union' ? 'Boolean Union' : op === 'subtract' ? 'Boolean Subtract' : 'Boolean Intersect';
          handleModifyNodeVoxels(
            targetId,
            res.voxels,
            `${opLabel} (${toolName})`,
            dimsChanged ? res.size : undefined,
            dimsChanged ? res.pivot : undefined
          );
          if (dimsChanged) setSelection(null);
          sounds.playClick();
        } else {
          sounds.playTick();
        }
        if (res.info) showVolumeFeedback(res.info);
      });
    },
    [nodes, activeNodeId, handleModifyNodeVoxels, showVolumeFeedback]
  );

  const handleUpdatePaletteColor = useCallback((idx: number, updates: Partial<PaletteColor>) => {
    pushUndoEntry(
      {
        description: 'Edit Palette Material',
        paletteSnapshot: paletteRef.current.map(c => ({ ...c })),
        coalesceKey: `palette-${idx}`,
      },
      700
    );
    setPalette(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...updates };
      paletteRef.current = next;
      return next;
    });
  }, [pushUndoEntry]);

  const handleRenameNode = useCallback((id: string, name: string) => {
    const existing = nodesRef.current.find(n => n.id === id);
    if (existing && existing.name !== name) {
      pushUndoEntry(
        {
          description: `Rename ${existing.name}`,
          transform: {
            nodeId: existing.id,
            position: [...existing.position] as [number, number, number],
            rotation: [...existing.rotation] as [number, number, number],
            pivot: [...existing.pivot] as [number, number, number],
            name: existing.name,
          },
          coalesceKey: `rename-${id}`,
        },
        900
      );
    }
    setNodes(prev => prev.map(n => (n.id === id ? { ...n, name } : n)));
  }, [pushUndoEntry]);

  const handleUpdateNodeTransform = useCallback((
    id: string,
    pos: [number, number, number],
    rot: [number, number, number],
    pivot?: [number, number, number]
  ) => {
    const existing = nodesRef.current.find(n => n.id === id);
    if (existing) {
      const posChanged =
        existing.position[0] !== pos[0] ||
        existing.position[1] !== pos[1] ||
        existing.position[2] !== pos[2];
      const rotChanged =
        existing.rotation[0] !== rot[0] ||
        existing.rotation[1] !== rot[1] ||
        existing.rotation[2] !== rot[2];
      const pivChanged =
        Boolean(pivot) &&
        (existing.pivot[0] !== pivot![0] ||
          existing.pivot[1] !== pivot![1] ||
          existing.pivot[2] !== pivot![2]);
      if (posChanged || rotChanged || pivChanged) {
        pushUndoEntry(
          {
            description: pivChanged
              ? `Move Pivot (${existing.name})`
              : rotChanged && !posChanged
                ? `Rotate (${existing.name})`
                : `Transform (${existing.name})`,
            transform: {
              nodeId: existing.id,
              position: [...existing.position] as [number, number, number],
              rotation: [...existing.rotation] as [number, number, number],
              pivot: [...existing.pivot] as [number, number, number],
            },
            coalesceKey: `transform-${id}-${pivChanged ? 'piv' : 'pr'}`,
          },
          700
        );
      }
    }
    setNodes(prev =>
      prev.map(node => {
        if (node.id !== id) return node;
        return {
          ...node,
          position: pos,
          rotation: rot,
          pivot: pivot || node.pivot,
        };
      })
    );

    if (persona === 'animate' && !pivot) {
      const targetTime = Math.round(currentTime * 100) / 100;
      const KEY_EPS = 0.025;
      setClips(prev =>
        prev.map(clip => {
          if (clip.id !== activeClipId) return clip;
          const existingTrack = clip.tracks[id] || [];
          let closestIdx = -1;
          let closestDist = KEY_EPS;
          for (let idx = 0; idx < existingTrack.length; idx++) {
            const dist = Math.abs(existingTrack[idx].time - targetTime);
            if (dist < closestDist) {
              closestDist = dist;
              closestIdx = idx;
            }
          }
          let nextTrack: NodeKeyframe[] | null = null;
          if (closestIdx !== -1) {
            nextTrack = existingTrack.map((k, idx) =>
              idx === closestIdx ? { ...k, position: pos, rotation: rot } : k
            );
          } else if (existingTrack.length > 0) {
            nextTrack = [
              ...existingTrack,
              { time: targetTime, position: pos, rotation: rot },
            ].sort((a, b) => a.time - b.time);
          }
          if (!nextTrack) return clip;
          return {
            ...clip,
            tracks: {
              ...clip.tracks,
              [id]: nextTrack,
            },
          };
        })
      );
    }
  }, [persona, currentTime, activeClipId]);

  const handleAddControllerNode = useCallback(() => {
    const newId = `node-controller-${Date.now().toString(36)}`;
    const activeNode = nodes.find(n => n.id === activeNodeId);
    const newNode: SceneNode = {
      id: newId,
      name: 'Rig Controller',
      parentId: null,
      children: activeNode && activeNode.parentId === null ? [activeNode.id] : [],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      position: activeNode ? [...activeNode.position] : [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
      isController: true,
    };

    pushUndoEntry({
      description: 'Add Rig Controller',
      fullScene: createFullSceneSnapshot(nodes, activeNodeId),
    });
    setNodes(prev => {
      if (activeNode && activeNode.parentId === null) {
        return [
          newNode,
          ...prev.map(n => (n.id === activeNode.id ? { ...n, parentId: newId } : n)),
        ];
      }
      return [newNode, ...prev];
    });
    setActiveNodeId(newId);
    sounds.playClick();
  }, [nodes, activeNodeId, pushUndoEntry, createFullSceneSnapshot]);

  const handleSetNodeParent = useCallback((nodeId: string, newParentId: string | null) => {
    if (nodeId === newParentId) return;

    if (newParentId) {
      let curr: string | null = newParentId;
      const visited = new Set<string>();
      while (curr) {
        if (curr === nodeId || visited.has(curr)) return;
        visited.add(curr);
        const parentNode = nodes.find(n => n.id === curr);
        curr = parentNode ? parentNode.parentId : null;
      }
    }

    const getWorldPos = (allNodes: SceneNode[], id: string | null): [number, number, number] => {
      if (!id) return [0, 0, 0];
      const target = allNodes.find(n => n.id === id);
      if (!target) return [0, 0, 0];
      const pw = getWorldPos(allNodes, target.parentId);
      return [pw[0] + target.position[0], pw[1] + target.position[1], pw[2] + target.position[2]];
    };

    const targetNode = nodes.find(n => n.id === nodeId);
    if (!targetNode) return;

    const oldWorld = getWorldPos(nodes, nodeId);
    const newParentWorld = getWorldPos(nodes, newParentId);
    const newLocalPos: [number, number, number] = [
      parseFloat((oldWorld[0] - newParentWorld[0]).toFixed(2)),
      parseFloat((oldWorld[1] - newParentWorld[1]).toFixed(2)),
      parseFloat((oldWorld[2] - newParentWorld[2]).toFixed(2)),
    ];

    const deltaX = newLocalPos[0] - targetNode.position[0];
    const deltaY = newLocalPos[1] - targetNode.position[1];
    const deltaZ = newLocalPos[2] - targetNode.position[2];

    pushUndoEntry({
      description: `Reparent ${targetNode.name}`,
      fullScene: createFullSceneSnapshot(nodes, activeNodeIdRef.current),
    });
    setNodes(prev =>
      prev.map(n => {
        if (n.id !== nodeId) return n;
        return {
          ...n,
          parentId: newParentId,
          position: newLocalPos,
        };
      })
    );

    setClips(prev =>
      prev.map(clip => {
        const track = clip.tracks[nodeId];
        if (!track || track.length === 0) return clip;
        return {
          ...clip,
          tracks: {
            ...clip.tracks,
            [nodeId]: track.map(kf => ({
              ...kf,
              position: [
                parseFloat((kf.position[0] + deltaX).toFixed(2)),
                parseFloat((kf.position[1] + deltaY).toFixed(2)),
                parseFloat((kf.position[2] + deltaZ).toFixed(2)),
              ] as [number, number, number],
            })),
          },
        };
      })
    );
    sounds.playClick();
  }, [nodes, pushUndoEntry, createFullSceneSnapshot]);

  const handleAddChildNode = useCallback(
    (parentId: string, options?: { name?: string; size?: [number, number, number] }) => {
      const parent = nodes.find(n => n.id === parentId);
      if (!parent) return;

      const clampAxis = (v: number, fallback: number) =>
        Math.max(4, Math.min(256, Math.round(Number.isFinite(v) ? v : fallback)));
      const w = clampAxis(options?.size?.[0] ?? 16, 16);
      const h = clampAxis(options?.size?.[1] ?? 16, 16);
      const d = clampAxis(options?.size?.[2] ?? 16, 16);
      const partName = options?.name?.trim() || `${parent.name} Child`;

      const newId = `node-part-${Date.now().toString(36)}`;
      const newNode: SceneNode = {
        id: newId,
        name: partName,
        parentId,
        children: [],
        size: [w, h, d],
        voxels: new Uint8Array(w * h * d),
        position: [0, 8, 0],
        rotation: [0, 0, 0],
        pivot: [Math.round(w / 2), 0, Math.round(d / 2)],
        visible: true,
        locked: false,
        keyframes: [],
      };

      pushUndoEntry({
        description: `Add Child Part (${partName})`,
        fullScene: createFullSceneSnapshot(nodes, activeNodeIdRef.current),
      });
      setNodes(prev => [
        ...prev.map(n => (n.id === parentId ? { ...n, children: [...n.children, newId] } : n)),
        newNode,
      ]);
      setActiveNodeId(newId);
      showVolumeFeedback(`Added "${partName}" (${w}×${h}×${d})`);
      sounds.playClick();
    },
    [nodes, pushUndoEntry, createFullSceneSnapshot, showVolumeFeedback]
  );

  const handleAddRootNode = useCallback(
    (options?: { name?: string; size?: [number, number, number]; placeOnActive?: boolean }) => {
      const clampAxis = (v: number, fallback: number) =>
        Math.max(4, Math.min(256, Math.round(Number.isFinite(v) ? v : fallback)));
      const w = clampAxis(options?.size?.[0] ?? 32, 32);
      const h = clampAxis(options?.size?.[1] ?? 32, 32);
      const d = clampAxis(options?.size?.[2] ?? 32, 32);
      const partName = options?.name?.trim() || 'New Object';

      let spawnPos: [number, number, number] = [0, 0, 0];
      if (options?.placeOnActive) {
        const curNodes = nodesRef.current;
        const refNode = curNodes.find(n => n.id === activeNodeIdRef.current);
        if (refNode && !refNode.isController) {
          // Walk parent positions to get world anchor of active node
          let worldX = refNode.position[0];
          let worldY = refNode.position[1];
          let worldZ = refNode.position[2];
          let pid = refNode.parentId;
          const seen = new Set<string>([refNode.id]);
          while (pid && !seen.has(pid)) {
            seen.add(pid);
            const p = curNodes.find(n => n.id === pid);
            if (!p) break;
            worldX += p.position[0];
            worldY += p.position[1];
            worldZ += p.position[2];
            pid = p.parentId;
          }
          const occ = computeOccupiedVoxelBounds(refNode.voxels, refNode.size);
          if (occ) {
            const centerLocalX = (occ.minX + occ.maxX + 1) * 0.5 - refNode.pivot[0];
            const topLocalY = occ.maxY + 1 - refNode.pivot[1];
            const centerLocalZ = (occ.minZ + occ.maxZ + 1) * 0.5 - refNode.pivot[2];
            spawnPos = [
              Math.round(worldX + centerLocalX),
              Math.round(worldY + topLocalY),
              Math.round(worldZ + centerLocalZ),
            ];
          } else {
            spawnPos = [
              Math.round(worldX + refNode.size[0] * 0.5 - refNode.pivot[0]),
              Math.round(worldY + refNode.size[1] - refNode.pivot[1]),
              Math.round(worldZ + refNode.size[2] * 0.5 - refNode.pivot[2]),
            ];
          }
        }
      }

      const newId = `node-root-${Date.now().toString(36)}`;
      const newNode: SceneNode = {
        id: newId,
        name: partName,
        parentId: null,
        children: [],
        size: [w, h, d],
        voxels: new Uint8Array(w * h * d),
        position: spawnPos,
        rotation: [0, 0, 0],
        pivot: [Math.round(w / 2), 0, Math.round(d / 2)],
        visible: true,
        locked: false,
        keyframes: [],
      };

      pushUndoEntry({
        description: `Add Part (${partName} ${w}×${h}×${d})`,
        fullScene: createFullSceneSnapshot(nodesRef.current, activeNodeIdRef.current),
      });
      setNodes(prev => [...prev, newNode]);
      setActiveNodeId(newId);
      showVolumeFeedback(`Added "${partName}" (${w}×${h}×${d})`);
      sounds.playClick();
    },
    [pushUndoEntry, createFullSceneSnapshot, showVolumeFeedback]
  );

  // VE-4: Duplicate Linked Instance (Prefabs — voxel edits sync live across linked group)
  const handleDuplicateLinkedNode = useCallback(
    (sourceId: string) => {
      const source = nodes.find(n => n.id === sourceId);
      if (!source || source.isController) return;
      const groupId = source.linkedGroupId || `link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const newId = `node-link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const offsetStep = Math.max(6, Math.ceil(source.size[0] * 0.6));
      const linkedCopy: SceneNode = {
        ...source,
        id: newId,
        name: source.name.includes('(Link)') ? `${source.name.replace(/\s*\(Link.*\)$/, '')} (Link)` : `${source.name} (Link)`,
        children: [],
        voxels: new Uint8Array(source.voxels),
        size: [...source.size] as [number, number, number],
        position: [source.position[0] + offsetStep, source.position[1], source.position[2]],
        rotation: [...source.rotation] as [number, number, number],
        pivot: [...source.pivot] as [number, number, number],
        keyframes: [],
        linkedGroupId: groupId,
        voxelVersion: (source.voxelVersion ?? 0) + 1,
        dirtyChunks: undefined,
      };

      pushUndoEntry({
        description: `Duplicate Linked (${source.name})`,
        fullScene: createFullSceneSnapshot(nodes, activeNodeIdRef.current),
      });
      setNodes(prev => [
        ...prev.map(n => (n.id === sourceId ? { ...n, linkedGroupId: groupId } : n)),
        linkedCopy,
      ]);
      setActiveNodeId(newId);
      showVolumeFeedback(`Linked instance of ${source.name}`);
      sounds.playClick();
    },
    [nodes, showVolumeFeedback, pushUndoEntry, createFullSceneSnapshot]
  );

  // Parts Library: Independent Duplicate Part
  const handleDuplicateNode = useCallback(
    (sourceId: string) => {
      const source = nodes.find(n => n.id === sourceId);
      if (!source || source.isController) return;
      const newId = `node-dup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const offsetStep = Math.max(4, Math.ceil(source.size[0] * 0.5));
      const copyNode: SceneNode = {
        ...source,
        id: newId,
        name: `${source.name} Copy`,
        children: [],
        linkedGroupId: undefined,
        voxels: new Uint8Array(source.voxels),
        size: [...source.size] as [number, number, number],
        position: [
          parseFloat((source.position[0] + offsetStep).toFixed(2)),
          source.position[1],
          source.position[2],
        ],
        rotation: [...source.rotation] as [number, number, number],
        pivot: [...source.pivot] as [number, number, number],
        keyframes: [],
        voxelVersion: (source.voxelVersion ?? 0) + 1,
        dirtyChunks: undefined,
      };

      pushUndoEntry({
        description: `Duplicate (${source.name})`,
        fullScene: createFullSceneSnapshot(nodes, activeNodeIdRef.current),
      });
      setNodes(prev => [...prev, copyNode]);
      setActiveNodeId(newId);
      showVolumeFeedback(`Duplicated ${source.name}`);
      sounds.playClick();
    },
    [nodes, showVolumeFeedback, pushUndoEntry, createFullSceneSnapshot]
  );

  // Parts Library: Mirror Duplicate L <-> R (flips voxels across X, mirrors X position/pivot/rot, smart-renames Left <-> Right)
  const handleMirrorDuplicateNode = useCallback(
    (sourceId: string) => {
      const source = nodes.find(n => n.id === sourceId);
      if (!source || source.isController) return;

      const [W, H, D] = source.size;
      const WH = W * H;
      let minX = W;
      let maxX = -1;
      for (let z = 0; z < D; z++) {
        const zOff = z * WH;
        for (let y = 0; y < H; y++) {
          const row = zOff + y * W;
          for (let x = 0; x < W; x++) {
            if (source.voxels[row + x] > 0) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
            }
          }
        }
      }

      const flipped = flipVolume(source.voxels, source.size, source.pivot, 'x');
      const mirroredVoxels = flipped.changed ? flipped.voxels : new Uint8Array(source.voxels);
      const mirroredPivotX =
        maxX >= minX
          ? parseFloat((minX + maxX + 1 - source.pivot[0]).toFixed(2))
          : parseFloat((W - source.pivot[0]).toFixed(2));

      const mirrorName = (() => {
        const n = source.name;
        if (/\bLeft\b/.test(n)) return n.replace(/\bLeft\b/g, 'Right');
        if (/\bRight\b/.test(n)) return n.replace(/\bRight\b/g, 'Left');
        if (/Left/i.test(n)) return n.replace(/Left/gi, (m) => (m[0] === 'L' ? 'Right' : 'right'));
        if (/Right/i.test(n)) return n.replace(/Right/gi, (m) => (m[0] === 'R' ? 'Left' : 'left'));
        if (/(^|[_\s.-])L$/.test(n)) return n.replace(/L$/, 'R');
        if (/(^|[_\s.-])R$/.test(n)) return n.replace(/R$/, 'L');
        if (/^L([_\s.-])/.test(n)) return n.replace(/^L/, 'R');
        if (/^R([_\s.-])/.test(n)) return n.replace(/^R/, 'L');
        return `${n} (Mirror)`;
      })();

      const mirroredPosX =
        Math.abs(source.position[0]) > 0.25
          ? parseFloat((-source.position[0]).toFixed(2))
          : parseFloat((source.position[0] + Math.max(4, Math.ceil(W * 0.6))).toFixed(2));

      const newId = `node-mir-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const mirroredNode: SceneNode = {
        ...source,
        id: newId,
        name: mirrorName,
        children: [],
        linkedGroupId: undefined,
        voxels: mirroredVoxels,
        size: [...source.size] as [number, number, number],
        position: [mirroredPosX, source.position[1], source.position[2]],
        rotation: [
          source.rotation[0],
          parseFloat((-source.rotation[1]).toFixed(2)),
          parseFloat((-source.rotation[2]).toFixed(2)),
        ],
        pivot: [mirroredPivotX, source.pivot[1], source.pivot[2]],
        keyframes: [],
        voxelVersion: (source.voxelVersion ?? 0) + 1,
        dirtyChunks: undefined,
      };

      pushUndoEntry({
        description: `Mirror Duplicate (${source.name})`,
        fullScene: createFullSceneSnapshot(nodes, activeNodeIdRef.current),
      });
      setNodes(prev => [...prev, mirroredNode]);
      setActiveNodeId(newId);
      showVolumeFeedback(`Mirrored → ${mirrorName}`);
      sounds.playClick();
    },
    [nodes, showVolumeFeedback, pushUndoEntry, createFullSceneSnapshot]
  );

  // Parts Library: One-click Solo Edit (isolates part & switches to Edit if in Animate/Render)
  const handleSoloEditPart = useCallback(
    (targetId: string) => {
      setActiveNodeId(targetId);
      setIsolatedNodeId(prev => (prev === targetId ? null : targetId));
      if (persona === 'animate' || persona === 'render') {
        setPersona('edit');
      }
      sounds.playClick();
    },
    [persona]
  );

  const handleDeleteNode = useCallback((id: string) => {
    if (nodes.length <= 1) return;
    const victim = nodes.find(n => n.id === id);
    pushUndoEntry({
      description: `Delete ${victim?.name || 'Object'}`,
      fullScene: createFullSceneSnapshot(nodes, activeNodeIdRef.current),
    });
    setNodes(prev => prev.filter(n => n.id !== id));
    setActiveNodeId(prev => (prev === id ? nodes.find(n => n.id !== id)!.id : prev));
    // Detach any particle emitters parented to the deleted node while preserving their world transform
    setParticleEmitters(prev =>
      prev.some(em => em.parentId === id)
        ? prev.map(em => (em.parentId === id ? reparentParticleEmitter(em, null, nodes) : em))
        : prev
    );
    setClips(prev =>
      prev.map(clip => {
        if (!(id in clip.tracks)) return clip;
        const nextTracks = { ...clip.tracks };
        delete nextTracks[id];
        return { ...clip, tracks: nextTracks };
      })
    );
    sounds.playClick();
  }, [nodes, pushUndoEntry, createFullSceneSnapshot]);

  const handleAddParticleEmitter = useCallback(
    (type: ParticlePresetType, parentId: string | null = null) => {
      const spawnPos = computeSmartEmitterSpawnPos(type, nodes, activeNodeId, parentId);
      const sameCount = particleEmitters.filter(e => e.type === type).length + 1;
      const created = createParticleEmitter(type, spawnPos, sameCount, parentId);
      setParticleEmitters(prev => [...prev, created]);
      setSelectedEmitterId(created.id);
      sounds.playClick();
    },
    [nodes, activeNodeId, particleEmitters]
  );

  const handleUpdateParticleEmitter = useCallback(
    (id: string, patch: Partial<VoxelParticleEmitter>) => {
      setParticleEmitters(prev =>
        prev.map(em => (em.id === id ? { ...em, ...patch } : em))
      );
    },
    []
  );

  const handleDeleteParticleEmitter = useCallback((id: string) => {
    setParticleEmitters(prev => prev.filter(em => em.id !== id));
    setSelectedEmitterId(prev => (prev === id ? null : prev));
    sounds.playClick();
  }, []);

  const handleReparentParticleEmitter = useCallback(
    (id: string, newParentId: string | null) => {
      setParticleEmitters(prev =>
        prev.map(em => (em.id === id ? reparentParticleEmitter(em, newParentId, nodes) : em))
      );
      sounds.playClick();
    },
    [nodes]
  );

  const handleToggleNodeVisibility = useCallback((id: string) => {
    setNodes(prev =>
      prev.map(n => (n.id === id ? { ...n, visible: !n.visible } : n))
    );
  }, []);

  const handleInsertKeyframe = useCallback(() => {
    const activeNode = nodes.find(n => n.id === activeNodeId);
    if (!activeNode) return;

    const targetTime = Math.round(currentTime * 100) / 100;
    const KEY_EPS = 0.025;
    const newKeyframe: NodeKeyframe = {
      time: targetTime,
      position: [...activeNode.position] as [number, number, number],
      rotation: [...activeNode.rotation] as [number, number, number],
    };

    setClips(prev =>
      prev.map(clip => {
        if (clip.id !== activeClipId) return clip;
        const filtered = (clip.tracks[activeNodeId] || []).filter(
          k => Math.abs(k.time - targetTime) >= KEY_EPS
        );
        return {
          ...clip,
          tracks: {
            ...clip.tracks,
            [activeNodeId]: [...filtered, newKeyframe].sort((a, b) => a.time - b.time),
          },
        };
      })
    );
    sounds.playTick();
  }, [nodes, activeNodeId, currentTime, activeClipId]);

  const handleDeleteKeyframe = useCallback(() => {
    const targetTime = Math.round(currentTime * 100) / 100;
    const KEY_EPS = 0.025;
    setClips(prev =>
      prev.map(clip => {
        if (clip.id !== activeClipId) return clip;
        const existing = clip.tracks[activeNodeId] || [];
        let closestIdx = -1;
        let closestDist = KEY_EPS;
        for (let idx = 0; idx < existing.length; idx++) {
          const dist = Math.abs(existing[idx].time - targetTime);
          if (dist < closestDist) {
            closestDist = dist;
            closestIdx = idx;
          }
        }
        if (closestIdx === -1) return clip;
        const nextTrack = existing.filter((_, idx) => idx !== closestIdx);
        const nextTracks = { ...clip.tracks };
        if (nextTrack.length === 0) {
          delete nextTracks[activeNodeId];
        } else {
          nextTracks[activeNodeId] = nextTrack;
        }
        return { ...clip, tracks: nextTracks };
      })
    );
    sounds.playClick();
  }, [activeNodeId, currentTime, activeClipId]);

  const handleMoveKeyframe = useCallback((fromTime: number, toTime: number): number => {
    const currentClips = clipsRef.current;
    const clip = currentClips.find(c => c.id === activeClipId);
    if (!clip) return fromTime;

    const track = clip.tracks[activeNodeId] || [];
    let targetIdx = -1;
    let bestDist = 0.015;
    for (let i = 0; i < track.length; i++) {
      const dist = Math.abs(track[i].time - fromTime);
      if (dist < bestDist) {
        bestDist = dist;
        targetIdx = i;
      }
    }
    if (targetIdx === -1) return fromTime;

    const clipDur = Math.max(0.25, clip.duration);
    const clampedTarget = Math.max(0, Math.min(clipDur, Math.round(toTime * 100) / 100));
    const currentKfTime = track[targetIdx].time;
    if (Math.abs(clampedTarget - currentKfTime) < 0.001) {
      return currentKfTime;
    }

    const otherTimes = track.filter((_, idx) => idx !== targetIdx).map(k => k.time);
    const isOccupied = (candidate: number) =>
      otherTimes.some(ot => Math.abs(ot - candidate) < 0.006);

    let resolvedTime = clampedTarget;
    if (isOccupied(resolvedTime)) {
      const preferForward = clampedTarget >= currentKfTime ? 1 : -1;
      let found: number | null = null;
      for (let step = 1; step <= 200; step++) {
        const offset = Math.round(step * 1) / 100;
        const candA = Math.round((clampedTarget + preferForward * offset) * 100) / 100;
        if (candA >= 0 && candA <= clipDur && !isOccupied(candA)) {
          found = candA;
          break;
        }
        const candB = Math.round((clampedTarget - preferForward * offset) * 100) / 100;
        if (candB >= 0 && candB <= clipDur && !isOccupied(candB)) {
          found = candB;
          break;
        }
      }
      if (found === null) return currentKfTime;
      resolvedTime = found;
    }

    const nextTrack = track
      .map((kf, idx) => (idx === targetIdx ? { ...kf, time: resolvedTime } : kf))
      .sort((a, b) => a.time - b.time);

    const nextClips = currentClips.map(c =>
      c.id === activeClipId
        ? {
            ...c,
            tracks: {
              ...c.tracks,
              [activeNodeId]: nextTrack,
            },
          }
        : c
    );

    clipsRef.current = nextClips;
    setClips(nextClips);
    setIsPlaying(false);
    setCurrentTime(resolvedTime);
    return resolvedTime;
  }, [activeClipId, activeNodeId]);

  const handleSelectClip = useCallback((clipId: string) => {
    const target = clips.find(c => c.id === clipId);
    if (!target) return;
    setActiveClipId(clipId);
    setCurrentTime(t => Math.min(t, target.duration));
    sounds.playClick();
  }, [clips]);

  const handleAddClip = useCallback((customName?: string): string => {
    const newId = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setClips(prev => {
      const nextClip: AnimationClip = {
        id: newId,
        name: customName?.trim() || `Animation ${prev.length + 1}`,
        duration: 2,
        tracks: {},
      };
      return [...prev, nextClip];
    });
    setActiveClipId(newId);
    setCurrentTime(0);
    setIsPlaying(false);
    sounds.playClick();
    return newId;
  }, []);

  const handleRenameClip = useCallback((clipId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setClips(prev => prev.map(c => (c.id === clipId ? { ...c, name: trimmed } : c)));
  }, []);

  const handleDuplicateClip = useCallback((clipId: string) => {
    const source = clips.find(c => c.id === clipId);
    if (!source) return;
    const newId = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const clonedTracks: AnimationClip['tracks'] = {};
    Object.entries(source.tracks).forEach(([nodeId, kfs]) => {
      clonedTracks[nodeId] = kfs.map(k => ({
        time: k.time,
        position: [...k.position] as [number, number, number],
        rotation: [...k.rotation] as [number, number, number],
        ...(k.scale ? { scale: [...k.scale] as [number, number, number] } : {}),
      }));
    });
    const duplicated: AnimationClip = {
      id: newId,
      name: `${source.name} Copy`,
      duration: source.duration,
      tracks: clonedTracks,
    };
    setClips(prev => [...prev, duplicated]);
    setActiveClipId(newId);
    setCurrentTime(0);
    sounds.playClick();
  }, [clips]);

  const handleDeleteClip = useCallback((clipId: string) => {
    if (clips.length <= 1) return;
    const remaining = clips.filter(c => c.id !== clipId);
    setClips(remaining);
    if (activeClipId === clipId) {
      setActiveClipId(remaining[0].id);
      setCurrentTime(0);
      setIsPlaying(false);
    }
    sounds.playClick();
  }, [clips, activeClipId]);

  const handleUpdateClipSettings = useCallback((
    clipId: string,
    updates: { duration?: number }
  ) => {
    if (updates.duration === undefined) return;
    const clamped = Math.max(0.25, Math.min(30, Math.round(updates.duration * 100) / 100));
    setClips(prev =>
      prev.map(c => (c.id === clipId ? { ...c, duration: clamped } : c))
    );
    if (clipId === activeClipId) {
      setCurrentTime(t => Math.min(t, clamped));
    }
  }, [activeClipId]);

  useEffect(() => {
    sendWakeBeacon();
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      setCurrentTime(prev => {
        const next = prev + dt;
        if (next >= duration) {
          if (isLooping) {
            return duration > 0 ? next % duration : 0;
          }
          setIsPlaying(false);
          return duration;
        }
        return next;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, duration, isLooping]);

  // CAM-1 + DIR-1: Smooth Camera Path & Multi-Camera Director Playback Loop (with Time Remapping)
  useEffect(() => {
    if (!isCameraPlaying) return;
    const useDirector =
      director.enabled && director.cameras.some((c) => c.path.waypoints.length >= 1);
    if (!useDirector && cameraPath.waypoints.length < 2) {
      setIsCameraPlaying(false);
      return;
    }
    const camDuration = useDirector
      ? Math.max(0.5, director.duration)
      : Math.max(0.25, cameraPath.duration);
    const shouldLoop = useDirector ? isLooping : cameraPath.closed || isLooping;
    const syncRig =
      !isPlaying &&
      duration > 0 &&
      (persona === 'animate' || Boolean(cameraExportConfig.clipId));
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      setCameraTime((prev) => {
        let next = prev + dt;
        if (next >= camDuration) {
          if (shouldLoop) {
            next = next % camDuration;
          } else {
            setIsCameraPlaying(false);
            next = camDuration;
          }
        }
        if (syncRig) {
          if (useDirector) {
            const remapped = integrateRemappedTime(directorRef.current.timeRemapKeyframes, next);
            setCurrentTime(((remapped % duration) + duration) % duration);
          } else {
            setCurrentTime(((next % duration) + duration) % duration);
          }
        }
        return next;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isCameraPlaying,
    director.enabled,
    director.duration,
    director.cameras,
    cameraPath.duration,
    cameraPath.closed,
    cameraPath.waypoints.length,
    isLooping,
    isPlaying,
    duration,
    persona,
    cameraExportConfig.clipId,
  ]);

  // Hydrate latest project from IndexedDB on startup (graceful fallback over localStorage)
  useEffect(() => {
    let cancelled = false;
    loadAutosaveProject().then((saved) => {
      if (cancelled || userLoadedProjectRef.current || !saved) return;
      try {
        const {
          nodes: loadedNodes,
          palette: loadedPal,
          clips: loadedClips,
          activeClipId: loadedClipId,
          cameraPath: loadedCameraPath,
          director: loadedDirector,
          cameraBookmarks: loadedCameraBookmarks,
          renderSettings: loadedRenderSettings,
          turntableConfig: loadedTurntableConfig,
          blueprints: loadedBlueprints,
          particleEmitters: loadedParticleEmitters,
        } = importFromVoxbench(saved);
        if (loadedNodes && loadedNodes.length > 0) {
          const resolvedClips =
            loadedClips && loadedClips.length > 0
              ? loadedClips
              : [createDefaultClip(loadedNodes, 'Animation 1')];
          const resolvedClipId =
            loadedClipId && resolvedClips.some(c => c.id === loadedClipId)
              ? loadedClipId
              : resolvedClips[0].id;
          setNodes(loadedNodes);
          setActiveNodeId(loadedNodes[0].id);
          setPalette(loadedPal);
          setClips(resolvedClips);
          setActiveClipId(resolvedClipId);
          if (loadedCameraBookmarks) {
            setCameraBookmarks(loadedCameraBookmarks);
          }
          if (loadedRenderSettings) {
            setRenderSettings((prev) => ({ ...prev, ...loadedRenderSettings }));
          }
          if (loadedTurntableConfig) {
            setTurntableConfig((prev) => ({ ...prev, ...loadedTurntableConfig }));
          }
          if (loadedBlueprints) {
            setBlueprints({
              enabled: Boolean(loadedBlueprints.enabled),
              front: { ...DEFAULT_BLUEPRINT_SETTINGS.front, ...(loadedBlueprints.front || {}) },
              side: { ...DEFAULT_BLUEPRINT_SETTINGS.side, ...(loadedBlueprints.side || {}) },
              top: { ...DEFAULT_BLUEPRINT_SETTINGS.top, ...(loadedBlueprints.top || {}) },
            });
          }
          if (loadedParticleEmitters) {
            setParticleEmitters(loadedParticleEmitters);
          }
          if (loadedDirector) {
            setDirector(loadedDirector);
            const activeCam = getActiveDirectorCamera(loadedDirector);
            setCameraPath(
              activeCam?.path || loadedCameraPath || { ...DEFAULT_CAMERA_PATH, waypoints: [] }
            );
          } else if (loadedCameraPath) {
            setCameraPath(loadedCameraPath);
            setDirector((prev) => ({
              ...prev,
              cameras: prev.cameras.map((c, idx) =>
                idx === 0 ? { ...c, path: loadedCameraPath } : c
              ),
            }));
          }
        }
      } catch {
        // ignore invalid stored payload
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced IndexedDB Auto-Save (with localStorage fallback inside saveAutosaveProject)
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const json = exportToVoxbench(
          animatedNodes,
          palette,
          { name: 'Voxelbench Project' },
          clips,
          activeClipId,
          cameraPath,
          director,
          cameraBookmarks,
          { renderSettings, turntableConfig, blueprints, particleEmitters }
        );
        void saveAutosaveProject(json);
      } catch {
        // Ignore storage errors
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    animatedNodes,
    palette,
    clips,
    activeClipId,
    cameraPath,
    director,
    cameraBookmarks,
    renderSettings,
    turntableConfig,
    blueprints,
    particleEmitters,
  ]);

  const activeStamp = useMemo(
    () => stamps.find(s => s.id === activeStampId) || null,
    [stamps, activeStampId]
  );

  const handleCaptureStamp = useCallback((source: 'selection' | 'node') => {
    const targetNode = nodes.find(n => n.id === activeNodeId);
    if (!targetNode) return;
    const indices =
      source === 'selection' && selection && selection.nodeId === activeNodeId
        ? selection.indices
        : undefined;
    const stampName =
      source === 'selection'
        ? `Stamp ${stamps.length + 1}`
        : `${targetNode.name.slice(0, 12)} Stamp`;
    const captured = captureVoxelStamp(targetNode.voxels, targetNode.size, stampName, indices);
    if (!captured) {
      setVolumeFeedback('No solid voxels to capture');
      return;
    }
    setStamps(prev => [captured, ...prev].slice(0, 24));
    setActiveStampId(captured.id);
    setStampRotation(0);
    setEditTool('stamp');
    setVolumeFeedback(`Captured ${captured.voxels.length} vx stamp`);
    if (volumeFeedbackTimerRef.current) window.clearTimeout(volumeFeedbackTimerRef.current);
    volumeFeedbackTimerRef.current = window.setTimeout(() => setVolumeFeedback(null), 2200);
    sounds.playClick();
  }, [nodes, activeNodeId, selection, stamps.length]);

  const handleDeleteStamp = useCallback((id: string) => {
    setStamps(prev => {
      const next = prev.filter(s => s.id !== id);
      if (activeStampId === id) {
        setActiveStampId(next[0]?.id ?? null);
      }
      return next;
    });
    sounds.playClick();
  }, [activeStampId]);

  const handleRotateStamp = useCallback(() => {
    setStampRotation(r => (r + 1) % 4);
    sounds.playTick();
  }, []);

  const handleSetKeyframeEasing = useCallback((easing: KeyframeEasing) => {
    const targetTime = Math.round(currentTime * 100) / 100;
    const KEY_EPS = 0.025;
    setClips(prev =>
      prev.map(clip => {
        if (clip.id !== activeClipId) return clip;
        const track = clip.tracks[activeNodeId] || [];
        let closestIdx = -1;
        let closestDist = KEY_EPS;
        for (let i = 0; i < track.length; i++) {
          const dist = Math.abs(track[i].time - targetTime);
          if (dist < closestDist) {
            closestDist = dist;
            closestIdx = i;
          }
        }
        if (closestIdx === -1) return clip;
        return {
          ...clip,
          tracks: {
            ...clip.tracks,
            [activeNodeId]: track.map((kf, idx) =>
              idx === closestIdx ? { ...kf, easing } : kf
            ),
          },
        };
      })
    );
    sounds.playTick();
  }, [activeClipId, activeNodeId, currentTime]);

  const handleCopyPose = useCallback(() => {
    const node = animatedNodes.find(n => n.id === activeNodeId);
    if (!node) return;
    const sampled = sampleKeyframesAtTime(
      node.keyframes || [],
      currentTime,
      node.position,
      node.rotation
    );
    setCopiedPose({
      position: [...sampled.position] as [number, number, number],
      rotation: [...sampled.rotation] as [number, number, number],
    });
    sounds.playClick();
  }, [animatedNodes, activeNodeId, currentTime]);

  const handlePastePose = useCallback(() => {
    if (!copiedPose) return;
    const pos: [number, number, number] = [...copiedPose.position];
    const rot: [number, number, number] = [...copiedPose.rotation];
    handleUpdateNodeTransform(activeNodeId, pos, rot);
    const targetTime = Math.round(currentTime * 100) / 100;
    const KEY_EPS = 0.025;
    setClips(prev =>
      prev.map(clip => {
        if (clip.id !== activeClipId) return clip;
        const filtered = (clip.tracks[activeNodeId] || []).filter(
          k => Math.abs(k.time - targetTime) >= KEY_EPS
        );
        return {
          ...clip,
          tracks: {
            ...clip.tracks,
            [activeNodeId]: [
              ...filtered,
              { time: targetTime, position: pos, rotation: rot },
            ].sort((a, b) => a.time - b.time),
          },
        };
      })
    );
    sounds.playTick();
  }, [copiedPose, activeNodeId, activeClipId, currentTime, handleUpdateNodeTransform]);

  const handleMirrorPose = useCallback(() => {
    const targetTime = Math.round(currentTime * 100) / 100;
    const KEY_EPS = 0.025;

    // Sample current pose of every node at playhead
    const currentPoses = new Map<
      string,
      { position: [number, number, number]; rotation: [number, number, number] }
    >();
    animatedNodes.forEach(n => {
      const sampled = sampleKeyframesAtTime(
        n.keyframes || [],
        currentTime,
        n.position,
        n.rotation
      );
      currentPoses.set(n.id, sampled);
    });

    const mirroredPoses = new Map<
      string,
      { position: [number, number, number]; rotation: [number, number, number] }
    >();
    animatedNodes.forEach(n => {
      const counterpart = findSymmetricCounterpart(n, animatedNodes);
      const src = currentPoses.get(counterpart ? counterpart.id : n.id);
      if (!src) return;
      const mirPos: [number, number, number] = [
        parseFloat((-src.position[0]).toFixed(2)),
        src.position[1],
        src.position[2],
      ];
      const mirRot = mirrorRotationAcrossX(src.rotation);
      mirroredPoses.set(n.id, { position: mirPos, rotation: mirRot });
    });

    setNodes(prev =>
      prev.map(n => {
        const mp = mirroredPoses.get(n.id);
        return mp ? { ...n, position: mp.position, rotation: mp.rotation } : n;
      })
    );

    setClips(prev =>
      prev.map(clip => {
        if (clip.id !== activeClipId) return clip;
        const nextTracks = { ...clip.tracks };
        mirroredPoses.forEach((mp, nodeId) => {
          const existing = nextTracks[nodeId] || [];
          const hasAny = existing.length > 0 || nodeId === activeNodeId;
          if (!hasAny) return;
          const filtered = existing.filter(k => Math.abs(k.time - targetTime) >= KEY_EPS);
          nextTracks[nodeId] = [
            ...filtered,
            { time: targetTime, position: mp.position, rotation: mp.rotation },
          ].sort((a, b) => a.time - b.time);
        });
        return { ...clip, tracks: nextTracks };
      })
    );
    sounds.playTick();
  }, [animatedNodes, activeClipId, activeNodeId, currentTime]);

  const handleCancelSnapshot = useCallback(() => {
    snapshotAbortRef.current.aborted = true;
  }, []);

  // Capture PNG Snapshot / 4K-8K Tiled Export / 360° VR Panorama (async with live progress bar, Blob download & Cancel!)
  const handleCaptureSnapshot = useCallback(
    async (transparent: boolean = false, options?: SnapshotCaptureOptions) => {
      if (isCapturingSnapshotRef.current) return;
      isCapturingSnapshotRef.current = true;
      const abortSignal = { aborted: false };
      snapshotAbortRef.current = abortSignal;

      if (snapshotToastTimerRef.current !== null) {
        window.clearTimeout(snapshotToastTimerRef.current);
        snapshotToastTimerRef.current = null;
      }

      const isPano = Boolean(options?.panorama360);
      const effTransparent = isPano ? false : transparent;
      const isPt =
        isPano ||
        (persona === 'render' && (renderSettings.renderEngine || 'pathtracer') === 'pathtracer');
      let lastWidth = isPano ? 4096 : 1920;
      let lastHeight = isPano ? 2048 : 1080;
      let lastTotal = isPt
        ? renderSettings.ptQuality === 'ultra'
          ? 96
          : renderSettings.ptQuality === 'fast'
            ? 36
            : 64
        : 1;
      let lastTotalTiles: number | undefined;

      // 1. Trigger DSLR shutter sound + crisp screen flash IMMEDIATELY on click!
      sounds.playShutter();
      if (shutterFlashTimerRef.current !== null) {
        window.clearTimeout(shutterFlashTimerRef.current);
      }
      setShutterFlashActive(true);
      shutterFlashTimerRef.current = window.setTimeout(() => {
        setShutterFlashActive(false);
        shutterFlashTimerRef.current = null;
      }, 95);

      setSnapshotProgress({
        active: true,
        transparent: effTransparent,
        panorama360: isPano,
        engine: isPt ? 'pathtracer' : 'pbr',
        currentSample: 0,
        totalSamples: lastTotal,
        percent: 0,
        width: lastWidth,
        height: lastHeight,
        done: false,
      });

      // Give the browser a brief beat (~115ms) so the flash peaks & renders cleanly before GPU snapshot work starts
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => {
          window.setTimeout(resolve, 110);
        });
      });

      try {
        const result = await snapshotHandlerRef.current?.(
          effTransparent,
          (prog) => {
            lastWidth = prog.width;
            lastHeight = prog.height;
            lastTotal = prog.totalSamples;
            lastTotalTiles = prog.totalTiles;
            setSnapshotProgress({
              active: true,
              transparent: effTransparent,
              ...prog,
              done: false,
            });
          },
          {
            ...options,
            transparent: effTransparent,
            abortSignal,
          }
        );

        if (abortSignal.aborted) {
          setSnapshotProgress(null);
          return;
        }

        const prefix = isPano
          ? `voxelbench_360_${lastWidth}x${lastHeight}`
          : `voxelbench_${effTransparent ? 'alpha_' : ''}${lastWidth}x${lastHeight}`;
        const suggestedPngName = `${prefix}.png`;

        let saveRes;
        if (result instanceof Blob) {
          saveRes = await saveFileWithRequester({
            suggestedName: suggestedPngName,
            data: result,
            mimeType: 'image/png',
            description: 'PNG Image (.png)',
            extensions: ['.png'],
            forcePicker: true,
            pickerId: 'voxelbench-renders',
          });
        } else {
          const dataUrl =
            typeof result === 'string' && result.length > 0
              ? result
              : document.querySelector('canvas')?.toDataURL('image/png') || null;
          if (!dataUrl) {
            setSnapshotProgress(null);
            return;
          }
          saveRes = await saveDataUrlWithRequester(dataUrl, {
            suggestedName: suggestedPngName,
            mimeType: 'image/png',
            description: 'PNG Image (.png)',
            extensions: ['.png'],
            forcePicker: true,
            pickerId: 'voxelbench-renders',
          });
        }

        if (saveRes.status === 'cancelled') {
          setSnapshotProgress(null);
          return;
        }

        setSnapshotProgress({
          active: false,
          transparent: effTransparent,
          panorama360: isPano,
          engine: isPt ? 'pathtracer' : 'pbr',
          currentSample: lastTotal,
          totalSamples: lastTotal,
          currentTile: lastTotalTiles,
          totalTiles: lastTotalTiles,
          percent: 100,
          width: lastWidth,
          height: lastHeight,
          done: true,
        });
        snapshotToastTimerRef.current = window.setTimeout(() => {
          setSnapshotProgress(null);
          snapshotToastTimerRef.current = null;
        }, 2600);
      } catch {
        setSnapshotProgress(null);
      } finally {
        isCapturingSnapshotRef.current = false;
      }
    },
    [persona, renderSettings.renderEngine, renderSettings.ptQuality]
  );

  const handleExportSpriteSheet = useCallback(
    async (
      options: SpriteSheetExportOptions,
      baseName?: string,
      exportJsonMeta?: boolean
    ): Promise<boolean> => {
      const result = spriteSheetHandlerRef.current?.(options);
      if (!result) return false;

      const stem = sanitizeFileStem(baseName || 'voxelbench', 'voxelbench');
      const clipSlug = result.clipName ? `_${sanitizeFileStem(result.clipName, 'anim')}` : '';
      const modeSlug = `${options.cameraStyle === 'side' ? 'side' : 'iso'}_${options.directions}way${
        result.frameCount > 1 ? `_${result.frameCount}f` : ''
      }`;
      const pngName = `${stem}${clipSlug}_${modeSlug}.png`;

      const res = await saveDataUrlWithRequester(result.dataUrl, {
        suggestedName: pngName,
        mimeType: 'image/png',
        description: 'Sprite Sheet PNG (.png)',
        extensions: ['.png'],
        forcePicker: true,
        pickerId: 'voxelbench-renders',
      });
      if (res.status === 'cancelled') return false;

      if (exportJsonMeta) {
        const frames: Record<
          string,
          {
            frame: { x: number; y: number; w: number; h: number };
            direction: string;
            frameIndex: number;
            row: number;
            col: number;
          }
        > = {};
        const isAnimated = result.frameCount > 1;
        for (let rIdx = 0; rIdx < result.rows; rIdx++) {
          for (let cIdx = 0; cIdx < result.columns; cIdx++) {
            const dirLabel = isAnimated
              ? result.directionLabels[rIdx] || `dir_${rIdx}`
              : result.directionLabels[cIdx] || `dir_${cIdx}`;
            const frameIdx = isAnimated ? cIdx : 0;
            const key = `${dirLabel}_${String(frameIdx).padStart(2, '0')}`;
            frames[key] = {
              frame: {
                x: cIdx * result.tileSize,
                y: rIdx * result.tileSize,
                w: result.tileSize,
                h: result.tileSize,
              },
              direction: dirLabel,
              frameIndex: frameIdx,
              row: rIdx,
              col: cIdx,
            };
          }
        }
        const atlasJson = JSON.stringify(
          {
            meta: {
              app: 'VoxelBench',
              image: res.fileName,
              size: { w: result.width, h: result.height },
              tileSize: result.tileSize,
              columns: result.columns,
              rows: result.rows,
              cameraStyle: result.cameraStyle,
              clip: result.clipName,
              frameCount: result.frameCount,
              fps: result.fps,
              directions: result.directionLabels,
            },
            frames,
          },
          null,
          2
        );
        const jsonName = res.fileName.replace(/\.png$/i, '') + '.json';
        await saveFileWithRequester({
          suggestedName: jsonName,
          data: atlasJson,
          mimeType: 'application/json',
          description: 'Sprite Sheet Atlas JSON (.json)',
          extensions: ['.json'],
          forcePicker: true,
          pickerId: 'voxelbench-renders',
        });
      }

      showSaveToast(
        `Saved "${res.fileName}" (${result.width}×${result.height} · ${result.columns}×${result.rows})`
      );
      sounds.playClick();
      return true;
    },
    [showSaveToast]
  );

  const handleExportTurntable = useCallback(async () => {
    if (isRecordingTurntable || !turntableHandlerRef.current) return;
    setIsRecordingTurntable(true);
    setTurntableProgress({ currentFrame: 0, totalFrames: 1, percent: 0 });
    try {
      // Ensure clipId still exists if user switched projects
      const validClipId =
        turntableConfig.clipId && clips.some(c => c.id === turntableConfig.clipId)
          ? turntableConfig.clipId
          : null;
      const effectiveConfig: TurntableExportConfig = {
        ...turntableConfig,
        clipId: validClipId,
      };
      const blob = await turntableHandlerRef.current(effectiveConfig, (prog) => {
        setTurntableProgress(prog);
      });
      if (blob) {
        const tag = effectiveConfig.spinEnabled ? '360' : 'video';
        const res = await saveFileWithRequester({
          suggestedName: `voxelbench_${tag}.webm`,
          data: blob,
          mimeType: blob.type || 'video/webm',
          description: 'WebM Video (.webm)',
          extensions: ['.webm'],
          forcePicker: true,
          pickerId: 'voxelbench-renders',
        });
        if (res.status !== 'cancelled') {
          showSaveToast(`Saved "${res.fileName}"`);
          sounds.playClick();
        }
      }
    } finally {
      setIsRecordingTurntable(false);
      setTurntableProgress(null);
    }
  }, [isRecordingTurntable, turntableConfig, clips, showSaveToast]);

  // CAM-1, CAM-2 & DIR-1: 3D Camera Path, Multi-Camera Director & Movie/GIF Export Handlers
  const syncActiveDirectorCameraPath = useCallback((nextPath: CameraPath) => {
    setDirector((prev) => ({
      ...prev,
      cameras: prev.cameras.map((cam) =>
        cam.id === prev.activeCameraId ? { ...cam, path: nextPath } : cam
      ),
    }));
  }, []);

  const handleChangeCameraPath = useCallback(
    (updater: (prev: CameraPath) => CameraPath) => {
      setCameraPath((prev) => {
        const next = updater(prev);
        if (!directorRef.current.enabled && next.waypoints.length < 2) {
          setIsCameraPlaying(false);
          setIsCameraPreview(false);
        }
        syncActiveDirectorCameraPath(next);
        return next;
      });
    },
    [syncActiveDirectorCameraPath]
  );

  const handleChangeDirector = useCallback(
    (updater: (prev: DirectorProject) => DirectorProject) => {
      setDirector((prev) => {
        const next = updater(prev);
        const activeCam = getActiveDirectorCamera(next);
        if (activeCam && activeCam.id !== prev.activeCameraId) {
          setCameraPath(activeCam.path);
          setSelectedCameraWaypointId(activeCam.path.waypoints[0]?.id ?? null);
        }
        return next;
      });
    },
    []
  );

  const handleSelectDirectorCamera = useCallback((camId: string) => {
    setDirector((prev) => {
      const target = prev.cameras.find((c) => c.id === camId);
      if (!target) return prev;
      setCameraPath(target.path);
      setSelectedCameraWaypointId(target.path.waypoints[0]?.id ?? null);
      setSelectedCameraHandle('position');
      return { ...prev, activeCameraId: camId };
    });
  }, []);

  const handleAddDirectorCamera = useCallback(() => {
    const bounds = cameraHelperApiRef.current?.getSceneBounds() || {
      center: [0, 12, 0] as [number, number, number],
      radius: 24,
    };
    const presets: StarterCameraPreset[] = ['orbit', 'dolly', 'flyover'];
    setDirector((prev) => {
      const idx = prev.cameras.length;
      const preset = presets[idx % presets.length];
      const newPath = createStarterCameraPath(preset, bounds.center, bounds.radius);
      const newCamId = makeDirectorId('dcam');
      const newCam = {
        id: newCamId,
        name: `Cam ${idx + 1}`,
        color: DIRECTOR_CAMERA_COLORS[idx % DIRECTOR_CAMERA_COLORS.length],
        path: newPath,
      };
      setCameraPath(newPath);
      setSelectedCameraWaypointId(newPath.waypoints[0]?.id ?? null);
      setSelectedCameraHandle('position');
      return {
        ...prev,
        activeCameraId: newCamId,
        cameras: [...prev.cameras, newCam],
      };
    });
    sounds.playClick();
  }, []);

  const handleDeleteDirectorCamera = useCallback((camId: string) => {
    setDirector((prev) => {
      if (prev.cameras.length <= 1) return prev;
      const remaining = prev.cameras.filter((c) => c.id !== camId);
      const fallback = remaining[0];
      const nextActiveId = prev.activeCameraId === camId ? fallback.id : prev.activeCameraId;
      const nextActiveCam = remaining.find((c) => c.id === nextActiveId) || fallback;
      setCameraPath(nextActiveCam.path);
      setSelectedCameraWaypointId(nextActiveCam.path.waypoints[0]?.id ?? null);
      return {
        ...prev,
        activeCameraId: nextActiveId,
        cameras: remaining,
        cuts: prev.cuts.map((cut) =>
          cut.cameraId === camId ? { ...cut, cameraId: fallback.id } : cut
        ),
      };
    });
    sounds.playClick();
  }, []);

  const handleGenerateAutoFilm = useCallback(() => {
    const bounds = cameraHelperApiRef.current?.getSceneBounds() || {
      center: [0, 12, 0] as [number, number, number],
      radius: 24,
    };
    const seq = createAutoMultiCamSequence(
      bounds.center,
      bounds.radius,
      Math.max(6, directorRef.current.duration || 12)
    );
    setDirector(seq);
    const activeCam = getActiveDirectorCamera(seq);
    if (activeCam) {
      setCameraPath(activeCam.path);
      setSelectedCameraWaypointId(activeCam.path.waypoints[0]?.id ?? null);
    }
    setCameraTime(0);
    setIsCameraPlaying(false);
    setIsCameraPreview(true);
    sounds.playClick();
  }, []);

  const effectiveRenderSettings = useMemo<RenderSettings>(() => {
    if (
      !director.enabled ||
      director.atmosphereKeyframes.length === 0 ||
      (!isCameraPreview && !isCameraPlaying && persona !== 'render')
    ) {
      return renderSettings;
    }
    const sampled = sampleDirectorAtmosphere(director.atmosphereKeyframes, cameraTime);
    return applyAtmosphereToRenderSettings(renderSettings, sampled);
  }, [
    renderSettings,
    director.enabled,
    director.atmosphereKeyframes,
    cameraTime,
    isCameraPreview,
    isCameraPlaying,
    persona,
  ]);

  const handleToggleCameraPlay = useCallback(() => {
    const useDirector =
      director.enabled && director.cameras.some((c) => c.path.waypoints.length >= 1);
    if (!useDirector && cameraPath.waypoints.length < 2) return;
    const activeDur = useDirector ? director.duration : cameraPath.duration;
    setIsCameraPlaying((playing) => {
      if (!playing && cameraTime >= activeDur - 0.01) {
        setCameraTime(0);
      }
      return !playing;
    });
  }, [director.enabled, director.cameras, director.duration, cameraPath.waypoints.length, cameraPath.duration, cameraTime]);

  const handleStopCameraPlay = useCallback(() => {
    setIsCameraPlaying(false);
    setCameraTime(0);
  }, []);

  const handleScrubCameraTime = useCallback(
    (t: number) => {
      setIsCameraPlaying(false);
      const maxDur = director.enabled
        ? Math.max(0.5, director.duration)
        : Math.max(0.25, cameraPath.duration);
      const clamped = Math.max(0, Math.min(maxDur, t));
      setCameraTime(clamped);
    },
    [director.enabled, director.duration, cameraPath.duration]
  );

  const handleToggleCameraPreview = useCallback(() => {
    const useDirector =
      director.enabled && director.cameras.some((c) => c.path.waypoints.length >= 1);
    if (!useDirector && cameraPath.waypoints.length < 2) return;
    setIsCameraPreview((prev) => !prev);
  }, [director.enabled, director.cameras, cameraPath.waypoints.length]);

  const handleSelectCameraWaypoint = useCallback(
    (id: string | null, handle?: 'position' | 'target') => {
      setSelectedCameraWaypointId(id);
      if (handle) {
        setSelectedCameraHandle(handle);
      }
    },
    []
  );

  const handleCaptureCameraWaypointFromView = useCallback(() => {
    const view = cameraHelperApiRef.current?.getCurrentView();
    if (!view) return;
    const newId = `cwp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let placedTime = 0;

    setCameraPath((prev) => {
      const sorted = sortCameraWaypoints(prev.waypoints);
      let nextDuration = Math.max(1, prev.duration);
      if (sorted.length === 0) {
        placedTime = 0;
      } else {
        const collides = sorted.some((w) => Math.abs(w.time - cameraTime) < 0.08);
        if (collides) {
          const lastTime = sorted[sorted.length - 1].time;
          placedTime = Math.round((lastTime + 1.5) * 100) / 100;
          if (placedTime > nextDuration) {
            nextDuration = Math.min(60, Math.ceil(placedTime));
          }
        } else {
          placedTime = Math.round(Math.max(0, Math.min(nextDuration, cameraTime)) * 100) / 100;
        }
      }

      const wp: CameraWaypoint = {
        id: newId,
        time: placedTime,
        position: view.position,
        target: view.target,
        fov: Math.round(view.fov),
        roll: 0,
        easing: 'easeInOut',
      };

      const nextPath: CameraPath = {
        ...prev,
        enabled: true,
        duration: nextDuration,
        waypoints: sortCameraWaypoints([...prev.waypoints, wp]),
      };
      syncActiveDirectorCameraPath(nextPath);
      return nextPath;
    });

    setSelectedCameraWaypointId(newId);
    setSelectedCameraHandle('position');
    setCameraTime(placedTime);
    sounds.playClick();
  }, [cameraTime, syncActiveDirectorCameraPath]);

  const handleUpdateCameraWaypointFromView = useCallback(
    (id: string) => {
      const view = cameraHelperApiRef.current?.getCurrentView();
      if (!view) return;
      setCameraPath((prev) => {
        const nextPath: CameraPath = {
          ...prev,
          waypoints: prev.waypoints.map((w) =>
            w.id === id
              ? { ...w, position: view.position, target: view.target, fov: Math.round(view.fov) }
              : w
          ),
        };
        syncActiveDirectorCameraPath(nextPath);
        return nextPath;
      });
      sounds.playTick();
    },
    [syncActiveDirectorCameraPath]
  );

  const handleUpdateCameraWaypoint = useCallback(
    (id: string, updates: Partial<Pick<CameraWaypoint, 'position' | 'target'>>) => {
      setCameraPath((prev) => {
        const nextPath: CameraPath = {
          ...prev,
          waypoints: prev.waypoints.map((w) => (w.id === id ? { ...w, ...updates } : w)),
        };
        syncActiveDirectorCameraPath(nextPath);
        return nextPath;
      });
    },
    [syncActiveDirectorCameraPath]
  );

  const handleJumpToCameraWaypoint = useCallback(
    (id: string) => {
      const wp = cameraPath.waypoints.find((w) => w.id === id);
      if (!wp) return;
      setIsCameraPlaying(false);
      setIsCameraPreview(false);
      setCameraTime(wp.time);
      cameraHelperApiRef.current?.jumpToPose(wp.position, wp.target, wp.fov);
      sounds.playClick();
    },
    [cameraPath.waypoints]
  );

  const handleGenerateStarterCameraPath = useCallback(
    (preset: StarterCameraPreset) => {
      const bounds = cameraHelperApiRef.current?.getSceneBounds() || {
        center: [0, 12, 0] as [number, number, number],
        radius: 24,
      };
      const nextPath = createStarterCameraPath(preset, bounds.center, bounds.radius);
      setCameraPath(nextPath);
      syncActiveDirectorCameraPath(nextPath);
      setCameraTime(0);
      setIsCameraPlaying(false);
      setSelectedCameraWaypointId(nextPath.waypoints[0]?.id ?? null);
      setSelectedCameraHandle('position');
      sounds.playClick();
    },
    [syncActiveDirectorCameraPath]
  );

  const handleStartCameraExport = useCallback(async () => {
    if (cameraExportProgress?.active) {
      return;
    }
    const useDirector =
      director.enabled && director.cameras.some((c) => c.path.waypoints.length >= 1);
    if (!cameraExportHandlerRef.current) return;
    if (!useDirector && cameraPath.waypoints.length < 2) return;

    setIsPlaying(false);
    setIsCameraPlaying(false);
    setIsCameraPreview(false);

    const abortSignal = { aborted: false };
    cameraExportAbortRef.current = abortSignal;

    const validClipId =
      cameraExportConfig.clipId && clips.some((c) => c.id === cameraExportConfig.clipId)
        ? cameraExportConfig.clipId
        : null;
    const effectiveConfig: CameraExportConfig = {
      ...cameraExportConfig,
      clipId: validClipId,
    };

    try {
      const result = await cameraExportHandlerRef.current(
        cameraPath,
        effectiveConfig,
        (prog) => setCameraExportProgress(prog),
        abortSignal,
        useDirector ? director : undefined
      );
      if (result && result.blob) {
        const ext = `.${result.ext.replace(/^\./, '')}`;
        const res = await saveFileWithRequester({
          suggestedName: `${useDirector ? 'voxelbench_director_film' : 'voxelbench_flythrough'}${ext}`,
          data: result.blob,
          mimeType: result.blob.type || (result.ext === 'gif' ? 'image/gif' : 'video/webm'),
          description: `VoxelBench Movie (${ext})`,
          extensions: [ext],
          forcePicker: true,
          pickerId: 'voxelbench-renders',
        });
        if (res.status !== 'cancelled') {
          showSaveToast(`Saved "${res.fileName}"`);
          sounds.playClick();
        }
      }
      window.setTimeout(() => {
        setCameraExportProgress((curr) =>
          curr && !curr.active && (curr.phase === 'done' || curr.phase === 'cancelled') ? null : curr
        );
      }, 3200);
    } catch (err) {
      setCameraExportProgress({
        active: false,
        phase: 'error',
        currentFrame: 0,
        totalFrames: 0,
        message: (err as Error).message || 'Camera export failed.',
      });
    }
  }, [cameraExportProgress, cameraPath, director, cameraExportConfig, clips, showSaveToast]);

  const handleCancelCameraExport = useCallback(() => {
    cameraExportAbortRef.current.aborted = true;
  }, []);

  const handleCaptureThumbnail = useCallback((): string | null => {
    const glCanvas = document.querySelector('canvas');
    if (!glCanvas || glCanvas.width === 0 || glCanvas.height === 0) return null;
    try {
      const tw = 320;
      const th = 200;
      const off = document.createElement('canvas');
      off.width = tw;
      off.height = th;
      const ctx = off.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#111317';
      ctx.fillRect(0, 0, tw, th);
      const scale = Math.max(tw / glCanvas.width, th / glCanvas.height);
      const dw = glCanvas.width * scale;
      const dh = glCanvas.height * scale;
      ctx.drawImage(glCanvas, (tw - dw) * 0.5, (th - dh) * 0.5, dw, dh);
      return off.toDataURL('image/jpeg', 0.78);
    } catch {
      return null;
    }
  }, []);

  const handleQuickSaveProject = useCallback(async () => {
    if (!activeDiskFile?.handle) {
      setActiveModal('export');
      return;
    }
    const currentActiveNode = animatedNodes.find(n => n.id === activeNodeId) || animatedNodes[0];
    const projectTitle = currentActiveNode?.name || 'Untitled Project';
    const baseName = sanitizeFileStem(projectTitle, 'voxelbench');
    const jsonStr = exportToVoxbench(
      animatedNodes,
      palette,
      { name: projectTitle },
      clips,
      activeClipId,
      cameraPath,
      director,
      cameraBookmarks,
      { renderSettings, turntableConfig, blueprints, particleEmitters }
    );
    const res = await saveFileWithRequester({
      suggestedName: `${baseName}.vxbn`,
      data: jsonStr,
      mimeType: 'application/json',
      description: 'VoxelBench Project (.vxbn)',
      extensions: ['.vxbn'],
      existingHandle: activeDiskFile.handle,
      forcePicker: false,
      pickerId: 'voxelbench-projects',
    });
    if (res.status === 'saved') {
      hasUnsavedChangesRef.current = false;
      setActiveDiskFile({ name: res.fileName, handle: res.handle });
      showSaveToast(res.overwritten ? `Overwritten "${res.fileName}"` : `Saved "${res.fileName}"`);
      sounds.playClick();
    } else if (res.status === 'downloaded') {
      hasUnsavedChangesRef.current = false;
      showSaveToast(`Saved "${res.fileName}"`);
      sounds.playClick();
    }
  }, [
    activeDiskFile,
    activeNodeId,
    animatedNodes,
    palette,
    clips,
    activeClipId,
    cameraPath,
    director,
    cameraBookmarks,
    renderSettings,
    turntableConfig,
    blueprints,
    particleEmitters,
    showSaveToast,
  ]);

  useEffect(() => {
    const isTextInputTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable) return true;
      if (target instanceof HTMLTextAreaElement) return true;
      if (target instanceof HTMLInputElement) {
        const t = (target.type || 'text').toLowerCase();
        return (
          t === 'text' ||
          t === 'search' ||
          t === 'url' ||
          t === 'tel' ||
          t === 'email' ||
          t === 'password' ||
          t === 'number'
        );
      }
      return false;
    };

    // Capture-phase Undo/Redo & Save shortcut handler so sliders/checkboxes/child panels can never swallow Ctrl+Z / Ctrl+Y / Ctrl+S
    const handleUndoRedoKeyDown = (e: KeyboardEvent) => {
      if (showLanding || isShowcaseMode) return;
      if (isTextInputTarget(e.target)) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          setActiveModal('export');
        } else {
          void handleQuickSaveProject();
        }
        return;
      }
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        handleUndo();
        return;
      }
      if ((k === 'y' && !e.shiftKey) || (k === 'z' && e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
        return;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (showLanding) return;
      if (isTextInputTarget(e.target)) return;

      // PRES-1: Showcase Mode Hotkeys (Esc Exit, H Hide HUD, Space Auto-Orbit, 1-9 Camera Bookmarks)
      if (isShowcaseMode) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (isPickingFocus) {
            setIsPickingFocus(false);
            sounds.playClick();
            return;
          }
          setIsShowcaseMode(false);
          setShowcaseHudHidden(false);
          setPersona(preShowcasePersonaRef.current);
          sounds.playClick();
          return;
        }
        if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setShowcaseHudHidden(h => !h);
          sounds.playClick();
          return;
        }
        if (e.code === 'Space') {
          e.preventDefault();
          setShowcaseAutoOrbit(o => !o);
          sounds.playClick();
          return;
        }
        if (['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(e.key)) {
          const idx = parseInt(e.key, 10) - 1;
          const bm = cameraBookmarks[idx];
          if (bm) {
            e.preventDefault();
            setActiveBookmarkId(bm.id);
            setShowcaseAutoOrbit(false);
            cameraHelperApiRef.current?.smoothFlyToPose(bm.position, bm.target, bm.fov);
            sounds.playClick();
          }
          return;
        }
        return;
      }

      if (['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(e.key)) {
        const slotIdx = parseInt(e.key, 10) - 1;
        setActiveHotbarIndex(slotIdx);
        setActiveColorIndex(hotbarSlots[slotIdx]);
        sounds.playClick();
        return;
      }

      if (persona === 'edit' && !isPlayMode && (e.ctrlKey || e.metaKey)) {
        const k = e.key.toLowerCase();
        if (k === 'c' && selection && selection.indices.length > 0) {
          e.preventDefault();
          handleSelectionAction('copy');
          return;
        }
        if (k === 'x' && selection && selection.indices.length > 0) {
          e.preventDefault();
          handleSelectionAction('cut');
          return;
        }
        if (k === 'v' && clipboard && clipboard.voxels.length > 0) {
          e.preventDefault();
          handleSelectionAction('paste');
          return;
        }
        if (k === 'd' && selection && selection.indices.length > 0) {
          e.preventDefault();
          handleSelectionAction('duplicate');
          return;
        }
        if (k === 'a') {
          e.preventDefault();
          handleSelectionAction('all');
          return;
        }
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && persona === 'edit' && !isPlayMode && selection && selection.indices.length > 0) {
        e.preventDefault();
        handleSelectionAction('delete');
        return;
      }

      if (persona === 'edit' && !isPlayMode && selection && selection.indices.length > 0 && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); handleNudgeSelection(-1, 0, 0); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); handleNudgeSelection(1, 0, 0); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); handleNudgeSelection(0, e.shiftKey ? 1 : 0, e.shiftKey ? 0 : -1); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); handleNudgeSelection(0, e.shiftKey ? -1 : 0, e.shiftKey ? 0 : 1); return; }
        if (e.key === 'PageUp') { e.preventDefault(); handleNudgeSelection(0, 1, 0); return; }
        if (e.key === 'PageDown') { e.preventDefault(); handleNudgeSelection(0, -1, 0); return; }
      }

      if (persona === 'edit' && !isPlayMode && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'b') setEditTool('brush');
        if (k === 't') setEditTool('terrain');
        if (k === 'r') {
          if (editTool === 'stamp') {
            handleRotateStamp();
          } else {
            setEditTool('box');
          }
        }
        if (k === 'u') setEditTool('sphere');
        if (k === 'l') setEditTool('line');
        if (k === 'x') setEditTool('extrude');
        if (k === 'v') { setEditTool('select'); setSelectionMode('box'); }
        if (k === 'g') { setEditTool('select'); setSelectionMode('wand'); }
        if (k === 'c') { setEditTool('select'); setSelectionMode('color'); }
      }

      if (e.key.toLowerCase() === 'i' && !e.ctrlKey && !e.metaKey && !isPlayMode) {
        e.preventDefault();
        handleToggleIsolate();
        return;
      }
      if (e.key === 'Escape' && !isPlayMode) {
        if (isPickingColor) {
          e.preventDefault();
          setIsPickingColor(false);
          sounds.playClick();
          return;
        }
        if (isCameraPreview) {
          e.preventDefault();
          setIsCameraPreview(false);
          sounds.playClick();
          return;
        }
        if (selection && selection.indices.length > 0) {
          e.preventDefault();
          setSelection(null);
          sounds.playTick();
          return;
        }
        if (isolatedNodeId) {
          e.preventDefault();
          setIsolatedNodeId(null);
          sounds.playClick();
          return;
        }
      }

      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !isPlayMode && (persona === 'edit' || persona === 'paint')) {
        e.preventDefault();
        handleToggleMirror('x');
        return;
      }

      if (persona === 'animate' && !isPlayMode && e.code === 'Space') {
        e.preventDefault();
        setIsPlaying(p => {
          if (!p) {
            setCurrentTime(t => (t >= duration - 0.005 ? 0 : t));
          }
          return !p;
        });
      }
    };

    window.addEventListener('keydown', handleUndoRedoKeyDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleUndoRedoKeyDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showLanding, isShowcaseMode, isPickingFocus, cameraBookmarks, handleUndo, handleRedo, handleQuickSaveProject, persona, editTool, handleRotateStamp, isPlayMode, isCameraPreview, isPickingColor, hotbarSlots, handleToggleIsolate, isolatedNodeId, handleToggleMirror, duration, selection, clipboard, handleSelectionAction, handleNudgeSelection]);

  // PRES-1: Showcase & Camera Bookmark Handlers
  const handleEnterShowcase = useCallback(() => {
    preShowcasePersonaRef.current = persona;
    setIsPlayMode(false);
    setIsPlaying(false);
    setIsCameraPlaying(false);
    setIsCameraPreview(false);
    // Start Showcase in instant 60 FPS Realtime PBR for smooth Auto-Orbit on all GPUs;
    // users can switch to GI Trace with 1 click in the Showcase top bar.
    setRenderSettings((prev) =>
      prev.renderEngine === 'pbr' ? prev : { ...prev, renderEngine: 'pbr' }
    );
    setPersona('render');
    setShowcaseHudHidden(false);
    setIsShowcaseMode(true);
    setCameraBookmarks((prev) => {
      if (prev.length > 0) return prev;
      const bounds = cameraHelperApiRef.current?.getSceneBounds() || {
        center: [0, 12, 0] as [number, number, number],
        radius: 24,
      };
      return createDefaultCameraBookmarks(bounds.center, bounds.radius);
    });
    sounds.playClick();
  }, [persona]);

  const handleExitShowcase = useCallback(() => {
    setIsShowcaseMode(false);
    setShowcaseHudHidden(false);
    setPersona(preShowcasePersonaRef.current);
    sounds.playClick();
  }, []);

  const handleSelectBookmark = useCallback((bm: CameraBookmark) => {
    setActiveBookmarkId(bm.id);
    setShowcaseAutoOrbit(false);
    cameraHelperApiRef.current?.smoothFlyToPose(bm.position, bm.target, bm.fov);
    sounds.playClick();
  }, []);

  const handleSaveBookmark = useCallback((name: string) => {
    const view = cameraHelperApiRef.current?.getCurrentView();
    if (!view) return;
    const id = `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newBookmark: CameraBookmark = {
      id,
      name,
      position: view.position,
      target: view.target,
      fov: view.fov,
    };
    setCameraBookmarks((prev) => [...prev.slice(0, 8), newBookmark]);
    setActiveBookmarkId(id);
  }, []);

  const handleDeleteBookmark = useCallback((id: string) => {
    setCameraBookmarks((prev) => prev.filter((b) => b.id !== id));
    setActiveBookmarkId((prev) => (prev === id ? null : prev));
    sounds.playClick();
  }, []);

  const handleResetBookmarks = useCallback(() => {
    const bounds = cameraHelperApiRef.current?.getSceneBounds() || {
      center: [0, 12, 0] as [number, number, number],
      radius: 24,
    };
    const defaults = createDefaultCameraBookmarks(bounds.center, bounds.radius);
    setCameraBookmarks(defaults);
    if (defaults[0]) {
      setActiveBookmarkId(defaults[0].id);
      setShowcaseAutoOrbit(false);
      cameraHelperApiRef.current?.smoothFlyToPose(
        defaults[0].position,
        defaults[0].target,
        defaults[0].fov
      );
    }
    sounds.playClick();
  }, []);

  const handleUpdateRenderSettings = useCallback((updates: Partial<RenderSettings>) => {
    setRenderSettings((prev) => {
      const next = { ...prev, ...updates };
      if (updates.aspectRatio !== undefined) {
        if (updates.aspectRatio === '1:1') {
          setCameraExportConfig((cfg) => ({ ...cfg, resolution: '1:1' }));
        } else if (updates.aspectRatio === '9:16') {
          setCameraExportConfig((cfg) => ({ ...cfg, resolution: '9:16' }));
        } else if (updates.aspectRatio === '16:9') {
          const targetRes = next.resolutionPreset === '720p' ? '720p' : '1080p';
          setCameraExportConfig((cfg) => ({ ...cfg, resolution: targetRes }));
        }
      } else if (updates.resolutionPreset !== undefined && (next.aspectRatio === '16:9' || next.aspectRatio === 'free')) {
        const targetRes = updates.resolutionPreset === '720p' ? '720p' : '1080p';
        setCameraExportConfig((cfg) =>
          cfg.resolution === '720p' || cfg.resolution === '1080p'
            ? { ...cfg, resolution: targetRes }
            : cfg
        );
      }
      return next;
    });
  }, []);

  const handleLoadProject = useCallback((
    newNodes: SceneNode[],
    newPalette: PaletteColor[],
    name: string,
    newClips?: AnimationClip[],
    newActiveClipId?: string,
    newCameraPath?: CameraPath,
    newDirector?: DirectorProject,
    newCameraBookmarks?: CameraBookmark[],
    newStudioExtras?: VoxbenchStudioExtras
  ) => {
    userLoadedProjectRef.current = true;
    hasUnsavedChangesRef.current = false;
    setActiveDiskFile(null);
    setActiveLibraryProjectId(null);
    const resolvedClips =
      newClips && newClips.length > 0
        ? newClips
        : [createDefaultClip(newNodes, 'Animation 1')];
    const resolvedActiveClipId =
      newActiveClipId && resolvedClips.some(c => c.id === newActiveClipId)
        ? newActiveClipId
        : resolvedClips[0].id;

    setNodes(newNodes);
    setActiveNodeId(newNodes[0].id);
    setPalette(newPalette);
    setClips(resolvedClips);
    setActiveClipId(resolvedActiveClipId);
    setCameraBookmarks(newCameraBookmarks || []);
    setActiveBookmarkId(null);
    if (newStudioExtras?.renderSettings) {
      setRenderSettings((prev) => ({ ...prev, ...newStudioExtras.renderSettings }));
    }
    if (newStudioExtras?.turntableConfig) {
      setTurntableConfig((prev) => ({ ...prev, ...newStudioExtras.turntableConfig }));
    }
    if (newStudioExtras?.blueprints) {
      setBlueprints({
        enabled: Boolean(newStudioExtras.blueprints.enabled),
        front: { ...DEFAULT_BLUEPRINT_SETTINGS.front, ...(newStudioExtras.blueprints.front || {}) },
        side: { ...DEFAULT_BLUEPRINT_SETTINGS.side, ...(newStudioExtras.blueprints.side || {}) },
        top: { ...DEFAULT_BLUEPRINT_SETTINGS.top, ...(newStudioExtras.blueprints.top || {}) },
      });
    } else {
      setBlueprints({
        enabled: false,
        front: { ...DEFAULT_BLUEPRINT_SETTINGS.front },
        side: { ...DEFAULT_BLUEPRINT_SETTINGS.side },
        top: { ...DEFAULT_BLUEPRINT_SETTINGS.top },
      });
    }
    setParticleEmitters(
      newStudioExtras?.particleEmitters ? [...newStudioExtras.particleEmitters] : []
    );
    setSelectedEmitterId(null);
    const resolvedCamPath = newCameraPath || { ...DEFAULT_CAMERA_PATH, waypoints: [] };
    if (newDirector) {
      setDirector(newDirector);
      setCameraPath(getActiveDirectorCamera(newDirector)?.path || resolvedCamPath);
    } else {
      setCameraPath(resolvedCamPath);
      setDirector({
        ...DEFAULT_DIRECTOR_PROJECT,
        cameras: [{ ...DEFAULT_DIRECTOR_PROJECT.cameras[0], path: resolvedCamPath }],
        cuts: [...DEFAULT_DIRECTOR_PROJECT.cuts],
        atmosphereKeyframes: [],
        timeRemapKeyframes: [],
      });
    }
    setCameraTime(0);
    setIsCameraPlaying(false);
    setIsCameraPreview(false);
    setSelectedCameraWaypointId(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setSliceSettings({ axis: 'off', layer: 0 });
    let firstUsedColor = 0;
    outer: for (const n of newNodes) {
      if (n.isController || n.voxels.length === 0) continue;
      for (let i = 0; i < n.voxels.length; i++) {
        const c = n.voxels[i];
        if (c > 0) {
          firstUsedColor = c;
          break outer;
        }
      }
    }
    if (firstUsedColor > 0) {
      setActiveColorIndex(firstUsedColor);
    } else if (name.toLowerCase().includes('empty') || name.toLowerCase().includes('untitled')) {
      setActiveColorIndex(7);
    }
    clearHistoryStacks();
    setIsolatedNodeId(null);
    setSelection(null);
    setPtResetNonce(n => n + 1);
    sounds.playClick();

    // Auto-frame the camera cleanly around newly loaded scenes (essential for 256-scale worlds)
    window.setTimeout(() => {
      const api = cameraHelperApiRef.current;
      if (!api) return;
      const bounds = api.getSceneBounds();
      const hero = createDefaultCameraBookmarks(bounds.center, bounds.radius)[0];
      if (hero) {
        api.jumpToPose(hero.position, hero.target, hero.fov);
      }
    }, 90);
  }, [clearHistoryStacks]);

  const handlePrepareBalloonCanvas = useCallback(() => {
    const makeSwatch = (
      hex: string,
      opts?: Partial<Pick<PaletteColor, 'materialType' | 'roughness' | 'metalness' | 'emissive' | 'opacity' | 'ior'>>
    ): PaletteColor => {
      const clean = hex.replace('#', '');
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      return {
        r,
        g,
        b,
        a: 255,
        hex,
        materialType: opts?.materialType ?? 'diffuse',
        roughness: opts?.roughness ?? 0.78,
        metalness: opts?.metalness ?? 0,
        emissive: opts?.emissive ?? 0,
        opacity: opts?.opacity ?? 1,
        ior: opts?.ior ?? 1.5,
      };
    };

    const nextPalette = palette.map((c) => ({ ...c }));
    const curated: Array<[number, PaletteColor]> = [
      [1, makeSwatch('#9a6539', { materialType: 'diffuse', roughness: 0.86 })], // Wicker Oak
      [2, makeSwatch('#5c3a21', { materialType: 'diffuse', roughness: 0.88 })], // Dark Wicker Trim
      [3, makeSwatch('#d1b07b', { materialType: 'diffuse', roughness: 0.84 })], // Rope Tan
      [4, makeSwatch('#dc2626', { materialType: 'diffuse', roughness: 0.65 })], // Balloon Crimson
      [5, makeSwatch('#f5ebd6', { materialType: 'diffuse', roughness: 0.72 })], // Warm Cream
      [6, makeSwatch('#2563eb', { materialType: 'diffuse', roughness: 0.65 })], // Cobalt Blue
      [7, makeSwatch('#eab308', { materialType: 'metal', metalness: 0.76, roughness: 0.24 })], // Sun Gold Metal
      [8, makeSwatch('#ff8c1a', { materialType: 'emissive', emissive: 4.2, roughness: 0.3 })], // Glowing Burner Flame
      [9, makeSwatch('#38bdf8', { materialType: 'glass', opacity: 0.55, ior: 1.5, roughness: 0.08 })], // Sky Glass
    ];
    for (const [idx, swatch] of curated) {
      if (idx < nextPalette.length) nextPalette[idx] = swatch;
    }

    const size: [number, number, number] = [32, 44, 32];
    const basketNode: SceneNode = {
      id: 'balloon-basket',
      name: 'Wicker Basket',
      parentId: null,
      children: [],
      size,
      voxels: new Uint8Array(size[0] * size[1] * size[2]),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [16, 0, 16],
      visible: true,
      locked: false,
      keyframes: [],
      voxelVersion: 1,
    };
    const envelopeNode: SceneNode = {
      id: 'balloon-envelope',
      name: 'Balloon Envelope',
      parentId: null,
      children: [],
      size,
      voxels: new Uint8Array(size[0] * size[1] * size[2]),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [16, 18, 16],
      visible: true,
      locked: false,
      keyframes: [],
      voxelVersion: 1,
    };

    const floatClip: AnimationClip = {
      id: 'clip-balloon-float',
      name: 'Float Loop',
      duration: 3.0,
      tracks: {},
    };

    handleLoadProject([basketNode, envelopeNode], nextPalette, 'Hot-Air Balloon Workshop', [floatClip], floatClip.id);
    setRenderSettings(prev =>
      prev.cameraProjection === 'perspective' ? prev : { ...prev, cameraProjection: 'perspective' }
    );
    setHotbarSlots([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    setActiveHotbarIndex(0);
    setActiveColorIndex(1);
    setPersona('edit');
    setEditTool('box');
    setIsLeftPanelCollapsed(false);
    setIsRightPanelCollapsed(false);
    window.setTimeout(() => {
      cameraHelperApiRef.current?.jumpToPose([26, 20, 28], [0, 6, 0], 44);
    }, 120);
    showSaveToast('Blank Hot-Air Balloon workspace ready (Perspective view)!');
  }, [palette, handleLoadProject, showSaveToast]);

  // WORLD-1: Large-World & City Builder Handlers
  const pushWorldUndoSnapshot = useCallback(
    (description: string, includePalette = false) => {
      const snap = createFullSceneSnapshot(
        nodesRef.current,
        activeNodeIdRef.current,
        includePalette ? paletteRef.current : undefined
      );
      pushUndoEntry({ description, fullScene: snap });
    },
    [createFullSceneSnapshot, pushUndoEntry]
  );

  const handleOpenImportIntoScene = useCallback(() => {
    setModalImportMode('append');
    setActiveModal('import');
  }, []);

  const handleAppendToScene = useCallback(
    (incomingNodes: SceneNode[], incomingPalette: PaletteColor[], assetName: string) => {
      if (!incomingNodes || incomingNodes.length === 0) return;
      pushWorldUndoSnapshot(`Kitbash Import: ${assetName}`, true);
      const res = mergeSceneAssetsIntoCurrent(
        nodes,
        palette,
        incomingNodes,
        incomingPalette,
        assetName,
        worldSettings.tileGridSize
      );
      setNodes(res.nodes);
      setPalette(res.palette);
      setActiveNodeId(res.addedRootId);
      setIsolatedNodeId(null);
      setSelection(null);
      setPtResetNonce((n) => n + 1);
      sounds.playClick();
    },
    [nodes, palette, worldSettings.tileGridSize, pushWorldUndoSnapshot]
  );

  // LIB-1: 1-Click Drop Built-in Kitbash Asset directly into active scene
  const handleDropKitbashAsset = useCallback(
    (assetId: string) => {
      const asset = generateKitbashAsset(assetId);
      if (!asset) return;
      handleAppendToScene(asset.nodes, asset.palette, asset.name);
    },
    [handleAppendToScene]
  );

  // FX-1: 1-Click Seeded Procedural Generator Drop into active scene
  const handleGenerateProceduralAsset = useCallback(
    (params: ProceduralGeneratorParams) => {
      const asset = generateProceduralAsset(params);
      if (!asset) return;
      handleAppendToScene(asset.nodes, asset.palette, asset.name);
    },
    [handleAppendToScene]
  );

  const handleGroundActiveNode = useCallback(() => {
    const target = nodes.find((n) => n.id === activeNodeId);
    if (!target) return;
    const grounded = computeGroundedPosition(target.id, nodes);
    if (!grounded) return;
    pushWorldUndoSnapshot('Ground Block to Y=0');
    setNodes((prev) =>
      prev.map((n) => (n.id === target.id ? { ...n, position: grounded } : n))
    );
    setPtResetNonce((n) => n + 1);
    showWorldFeedback(`Grounded "${target.name}" to Y = 0`);
  }, [nodes, activeNodeId, pushWorldUndoSnapshot, showWorldFeedback]);

  const handleSnapActiveToNeighbor = useCallback(
    (axis: 'x' | 'z') => {
      const target = nodes.find((n) => n.id === activeNodeId);
      if (!target) return;
      const snappedPos = computeSnapAdjacentPosition(target.id, nodes, axis);
      if (!snappedPos) {
        showWorldFeedback('Need at least 2 visible blocks to snap');
        return;
      }
      pushWorldUndoSnapshot(`Snap Flush +${axis.toUpperCase()}`);
      setNodes((prev) =>
        prev.map((n) => (n.id === target.id ? { ...n, position: snappedPos } : n))
      );
      setPtResetNonce((n) => n + 1);
      showWorldFeedback(`Snapped "${target.name}" flush on +${axis.toUpperCase()}`);
    },
    [nodes, activeNodeId, pushWorldUndoSnapshot, showWorldFeedback]
  );

  const handleArrayClone = useCallback(
    (config: ArrayCloneConfig) => {
      if (!activeNodeId) return;
      const res = generateArrayCloneNodes(activeNodeId, nodes, config);
      if (res.createdCount <= 0) return;
      pushWorldUndoSnapshot(`Array Clone (${config.countX}×${config.countY}×${config.countZ})`);
      setNodes(res.nodes);
      if (res.firstCreatedId) setActiveNodeId(res.firstCreatedId);
      setPtResetNonce((n) => n + 1);
      showWorldFeedback(
        `Array created +${res.createdCount} ${config.linked ? 'linked prefab' : 'copi'}${
          res.createdCount === 1 ? (config.linked ? '' : 'ed block') : config.linked ? 's' : 'es'
        }`
      );
    },
    [nodes, activeNodeId, pushWorldUndoSnapshot, showWorldFeedback]
  );

  const handleGroupSceneBlocks = useCallback(() => {
    const topRoots = nodes.filter((n) => !n.parentId);
    if (topRoots.length === 0) return;
    pushWorldUndoSnapshot('Group Scene Blocks');
    const existingGroupCount = nodes.filter((n) => n.isController).length;
    const res = groupNodesIntoController(
      nodes,
      topRoots.map((n) => n.id),
      `City Block ${existingGroupCount + 1}`
    );
    setNodes(res.nodes);
    setActiveNodeId(res.groupId);
    setPtResetNonce((n) => n + 1);
    showWorldFeedback(`Grouped ${topRoots.length} top-level block${topRoots.length === 1 ? '' : 's'}`);
  }, [nodes, pushWorldUndoSnapshot, showWorldFeedback]);

  const handleSmartMergeBlocks = useCallback(
    (scope: 'subtree' | 'all') => {
      const targetIds =
        scope === 'subtree' && activeNodeId
          ? Array.from(collectSubtreeIds(activeNodeId, nodes)).filter((id) => {
              const found = nodes.find((n) => n.id === id);
              return Boolean(found && !found.isController && found.visible);
            })
          : nodes.filter((n) => !n.isController && n.visible).map((n) => n.id);

      if (targetIds.length < 2) {
        showWorldFeedback('Select a group or keep 2+ visible blocks to merge');
        return;
      }
      const activeTarget = nodes.find((n) => n.id === activeNodeId);
      const mergedLabel =
        scope === 'subtree' && activeTarget ? `${activeTarget.name} (Merged)` : 'Merged City Block';
      const res = smartMergeNodesIntoVolume(targetIds, nodes, mergedLabel, 256);
      if (!res) {
        showWorldFeedback('No solid voxels found to merge');
        return;
      }
      pushWorldUndoSnapshot(`Smart Merge (${res.mergedCount} blocks)`);
      setNodes(res.nodes);
      setActiveNodeId(res.resultNodeId);
      setIsolatedNodeId(null);
      setSelection(null);
      setPtResetNonce((n) => n + 1);
      showWorldFeedback(
        res.autoSplitTiles > 1
          ? `Merged ${res.mergedCount} blocks → auto-tiled into ${res.autoSplitTiles} seamless blocks`
          : `Merged ${res.mergedCount} blocks into 1 volume`
      );
    },
    [nodes, activeNodeId, pushWorldUndoSnapshot, showWorldFeedback]
  );

  const handleAutoSplitActiveNode = useCallback(
    (tileSize: 32 | 64 | 128) => {
      if (!activeNodeId) return;
      const res = autoSplitNodeIntoTiles(activeNodeId, nodes, tileSize);
      if (!res) {
        showWorldFeedback(`Active block already fits inside ${tileSize}³`);
        return;
      }
      pushWorldUndoSnapshot(`Auto-Split (${tileSize}³ Tiles)`);
      setNodes(res.nodes);
      setActiveNodeId(res.groupId);
      setIsolatedNodeId(null);
      setSelection(null);
      setPtResetNonce((n) => n + 1);
      showWorldFeedback(`Split into ${res.tileCount} seamless ${tileSize}³ world tiles`);
    },
    [nodes, activeNodeId, pushWorldUndoSnapshot, showWorldFeedback]
  );

  const activeNode = animatedNodes.find(n => n.id === activeNodeId) || animatedNodes[0];

  const activeKeyframeAtPlayhead = useMemo(() => {
    if (isPlaying) return null;
    const track = activeNode?.keyframes || [];
    const targetTime = Math.round(currentTime * 100) / 100;
    let best: NodeKeyframe | null = null;
    let bestDist = 0.025;
    for (let i = 0; i < track.length; i++) {
      const d = Math.abs(track[i].time - targetTime);
      if (d < bestDist) {
        bestDist = d;
        best = track[i];
      }
    }
    return best;
  }, [activeNode, currentTime, isPlaying]);

  const inspectorNodes = useMemo(() => {
    if (persona !== 'animate' || isPlaying) return animatedNodes;
    return animatedNodes.map(node => {
      if (node.id !== activeNodeId || !node.keyframes || node.keyframes.length === 0) return node;
      const sorted = [...node.keyframes].sort((a, b) => a.time - b.time);
      let prev = sorted[0];
      let next = sorted[sorted.length - 1];
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i].time <= currentTime) prev = sorted[i];
        if (sorted[i].time >= currentTime) {
          next = sorted[i];
          break;
        }
      }
      const span = next.time - prev.time;
      if (prev === next || span <= 1e-6) {
        return {
          ...node,
          position: [...prev.position] as [number, number, number],
          rotation: [...prev.rotation] as [number, number, number],
        };
      }
      const rawT = Math.max(0, Math.min(1, (currentTime - prev.time) / span));
      const t = applyKeyframeEasing(rawT, prev.easing);
      const lerp = (a: number, b: number) => a + (b - a) * t;
      return {
        ...node,
        position: [
          parseFloat(lerp(prev.position[0], next.position[0]).toFixed(2)),
          parseFloat(lerp(prev.position[1], next.position[1]).toFixed(2)),
          parseFloat(lerp(prev.position[2], next.position[2]).toFixed(2)),
        ] as [number, number, number],
        rotation: [
          Math.round(lerp(prev.rotation[0], next.rotation[0])),
          Math.round(lerp(prev.rotation[1], next.rotation[1])),
          Math.round(lerp(prev.rotation[2], next.rotation[2])),
        ] as [number, number, number],
      };
    });
  }, [animatedNodes, activeNodeId, persona, isPlaying, currentTime]);

  const leftInsetPx = isLeftPanelCollapsed ? 32 : 256;
  const rightInsetPx = isRightPanelCollapsed ? 32 : 328;
  const dockCenterOffsetPx = (leftInsetPx - rightInsetPx) / 2;

  const handleUpdateWorkspaceModules = useCallback((updates: Partial<WorkspaceModules>) => {
    setWorkspaceModules(prev => {
      const next = { ...prev, ...updates };
      if (!next.playMode) {
        setIsPlayMode(false);
      }
      return next;
    });
  }, []);

  const handleLaunchStudio = useCallback((options?: StudioLaunchOptions) => {
    if (isPhoneOnlyDevice()) {
      setShowLanding(false);
      setShowMobileGate(true);
      sounds.playClick();
      return;
    }
    if (options?.persona) {
      if (options.persona === 'render') {
        setIsPlaying(false);
      }
      setPersona(options.persona);
    }
    setIsPlayMode(false);
    if (options?.modal !== undefined) {
      setActiveModal(options.modal);
    }
    if (!hasEnteredStudio) {
      setHasEnteredStudio(true);
      setSplashPhase('loading');
    }
    setShowMobileGate(false);
    setShowLanding(false);
    sounds.playClick();
  }, [hasEnteredStudio]);

  if (showMobileGate) {
    return (
      <MobileGate
        onReturnToLanding={() => {
          setShowMobileGate(false);
          setShowLanding(true);
          sounds.playClick();
        }}
      />
    );
  }

  if (showLanding) {
    return (
      <LandingPage
        hasActiveSession={hasEnteredStudio}
        onLaunchStudio={handleLaunchStudio}
      />
    );
  }

  return (
    <div className="flex flex-col w-screen h-screen bg-[#111317] text-zinc-100 overflow-hidden select-none">
      {/* Flush DCC Top Bar */}
      {!isShowcaseMode && (
        <Header
          activePersona={persona}
          onSelectPersona={(p) => {
            setIsPlayMode(false);
            if (p === 'render') {
              setIsPlaying(false);
            }
            if (p !== 'animate' && p !== 'render') {
              setIsCameraPreview(false);
              setIsCameraPlaying(false);
            }
            setPersona(p);
            sounds.playClick();
          }}
          isPlayMode={isPlayMode}
          onTogglePlayMode={() => setIsPlayMode(p => !p)}
          showPlayMode={workspaceModules.playMode}
          onEnterShowcase={handleEnterShowcase}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          undoLabel={undoStack[undoStack.length - 1]?.description}
          redoLabel={redoStack[redoStack.length - 1]?.description}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onNew={() => {
            setModalImportMode('replace');
            setActiveModal('new');
          }}
          onOpenLibrary={() => {
            setModalImportMode('replace');
            setActiveModal('library');
          }}
          onOpenPresets={() => {
            setModalImportMode('replace');
            setActiveModal('presets');
          }}
          onOpenImport={() => {
            setModalImportMode('replace');
            setActiveModal('import');
          }}
          onOpenExport={() => setActiveModal('export')}
          onOpenLanding={() => {
            setIsPlayMode(false);
            setShowLanding(true);
          }}
        />
      )}

      {/* Full-Bleed Viewport + GPU-Composited Flush Side Drawers (Zero WebGL Resize Reflow) */}
      <div className="flex-1 relative min-h-0 min-w-0 overflow-hidden">
        <main data-tour="viewport" className="w-full h-full bg-[#111317] overflow-hidden relative">
          <VoxelViewport
            nodes={animatedNodes}
            activeNodeId={activeNodeId}
            isolatedNodeId={isolatedNodeId}
            onToggleIsolateNode={handleToggleIsolate}
            onToggleMirror={handleToggleMirror}
            palette={palette}
            persona={persona}
            editTool={editTool}
            brushAction={brushAction}
            selectionMode={selectionMode}
            selection={selection}
            onChangeSelection={setSelection}
            activeStamp={activeStamp}
            stampRotation={stampRotation}
            sliceSettings={sliceSettings}
            paintTool={paintTool}
            paintSettings={paintSettings}
            activeColorIndex={activeColorIndex}
            terrainSettings={terrainSettings}
            boxSettings={boxSettings}
            sphereSettings={sphereSettings}
            mirrorX={mirrorX}
            mirrorY={mirrorY}
            mirrorZ={mirrorZ}
            renderSettings={effectiveRenderSettings}
            onUpdateRenderSettings={handleUpdateRenderSettings}
            isPickingFocus={isPickingFocus}
            onTogglePickFocus={setIsPickingFocus}
            isPickingColor={isPickingColor}
            onTogglePickColor={setIsPickingColor}
            currentTime={currentTime}
            isPlaying={isPlaying}
            leftInsetPx={isPlayMode || isShowcaseMode ? 0 : leftInsetPx}
            rightInsetPx={isPlayMode || isShowcaseMode ? 0 : rightInsetPx}
            isPlayMode={isPlayMode}
            onExitPlayMode={() => setIsPlayMode(false)}
            isShowcaseMode={isShowcaseMode}
            showcaseAutoOrbit={showcaseAutoOrbit}
            showcaseOrbitSpeed={showcaseOrbitSpeed}
            onShowcaseUserInteract={() => setShowcaseAutoOrbit(false)}
            onUpdateNodeTransform={handleUpdateNodeTransform}
            onModifyNodeVoxels={handleModifyNodeVoxels}
            onFitPartBounds={handleFitPartBounds}
            onAutoPivotToOrigin={handleAutoPivotToOrigin}
            onSelectColor={(idx: number) => {
              setActiveColorIndex(idx);
              setHotbarSlots(prev => {
                const copy = [...prev];
                copy[activeHotbarIndex] = idx;
                return copy;
              });
            }}
            onStatsChange={setStats}
            stats={stats}
            activeNode={activeNode}
            onSelectNode={(id) => {
              setSelectedEmitterId(null);
              setActiveNodeId(id);
            }}
            clips={clips}
            turntableConfig={turntableConfig}
            onionSkinEnabled={onionSkinEnabled}
            ptResetNonce={ptResetNonce}
            onPathTracerStatus={setPtStatus}
            onTogglePlay={() => {
              setIsPlaying(p => {
                if (!p && currentTime >= duration - 0.005) {
                  setCurrentTime(0);
                }
                return !p;
              });
            }}
            onRegisterSnapshotHandler={(fn) => {
              snapshotHandlerRef.current = fn;
            }}
            onRegisterSpriteSheetHandler={(fn) => {
              spriteSheetHandlerRef.current = fn;
            }}
            onRegisterTurntableHandler={(fn) => {
              turntableHandlerRef.current = fn;
            }}
            cameraPath={cameraPath}
            cameraTime={cameraTime}
            isCameraPlaying={isCameraPlaying}
            isCameraPreview={isCameraPreview}
            onExitCameraPreview={() => setIsCameraPreview(false)}
            selectedCameraWaypointId={selectedCameraWaypointId}
            selectedCameraHandle={selectedCameraHandle}
            onSelectCameraWaypoint={handleSelectCameraWaypoint}
            onUpdateCameraWaypoint={handleUpdateCameraWaypoint}
            onRegisterCameraHelperApi={(api) => {
              cameraHelperApiRef.current = api;
            }}
            onRegisterCameraExportHandler={(fn) => {
              cameraExportHandlerRef.current = fn;
            }}
            director={director}
            worldSettings={worldSettings}
            blueprints={blueprints}
            particleEmitters={particleEmitters}
            selectedEmitterId={selectedEmitterId}
            onSelectEmitter={setSelectedEmitterId}
            particleGizmoMode={particleGizmoMode}
            onChangeParticleGizmoMode={setParticleGizmoMode}
            onUpdateParticleEmitter={handleUpdateParticleEmitter}
            disableKeyboardNav={Boolean(showLanding || activeModal !== null || showManual)}
          />

          {!isShowcaseMode && (
            <FooterDock
              persona={persona}
              activeNode={activeNode}
              clips={clips}
              activeClipId={activeClipId}
              onSelectClip={handleSelectClip}
              onAddClip={() => handleAddClip()}
              currentTime={currentTime}
              duration={duration}
              isPlaying={isPlaying}
              isLooping={isLooping}
              onTogglePlay={() => {
                setIsPlaying(p => {
                  if (!p && currentTime >= duration - 0.005) {
                    setCurrentTime(0);
                  }
                  return !p;
                });
              }}
              onStop={() => {
                setIsPlaying(false);
                setCurrentTime(0);
              }}
              onToggleLoop={() => setIsLooping(l => !l)}
              onScrubTime={(t) => {
                setIsPlaying(false);
                setCurrentTime(t);
              }}
              onInsertKeyframe={handleInsertKeyframe}
              onMoveKeyframe={handleMoveKeyframe}
              activeKeyframeEasing={activeKeyframeAtPlayhead?.easing || 'linear'}
              hasKeyframeAtPlayhead={Boolean(activeKeyframeAtPlayhead)}
              onSetKeyframeEasing={handleSetKeyframeEasing}
              hasCopiedPose={Boolean(copiedPose)}
              onCopyPose={handleCopyPose}
              onPastePose={handlePastePose}
              onMirrorPose={handleMirrorPose}
              onionSkinEnabled={onionSkinEnabled}
              onToggleOnionSkin={() => setOnionSkinEnabled(v => !v)}
              isCollapsed={isDockCollapsed}
              onToggleCollapsed={() => setIsDockCollapsed(c => !c)}
              centerOffsetPx={dockCenterOffsetPx}
              isPlayMode={isPlayMode}
              cameraPath={cameraPath}
              cameraTime={cameraTime}
              isCameraPlaying={isCameraPlaying}
              isCameraPreview={isCameraPreview}
              onToggleCameraPlay={handleToggleCameraPlay}
              onStopCameraPlay={handleStopCameraPlay}
              onScrubCameraTime={handleScrubCameraTime}
              onToggleCameraPreview={handleToggleCameraPreview}
              selectedCameraWaypointId={selectedCameraWaypointId}
              onSelectCameraWaypoint={(id) => handleSelectCameraWaypoint(id)}
              director={director}
            />
          )}

          {isShowcaseMode && (
            <Suspense fallback={null}>
              <ShowcaseOverlay
                projectName={activeNode?.name || 'VoxelBench Studio'}
                renderSettings={renderSettings}
                onUpdateRenderSettings={handleUpdateRenderSettings}
                bookmarks={cameraBookmarks}
                activeBookmarkId={activeBookmarkId}
                onSelectBookmark={handleSelectBookmark}
                onSaveBookmark={handleSaveBookmark}
                onDeleteBookmark={handleDeleteBookmark}
                onResetBookmarks={handleResetBookmarks}
                autoOrbit={showcaseAutoOrbit}
                onToggleAutoOrbit={() => setShowcaseAutoOrbit((o) => !o)}
                orbitSpeed={showcaseOrbitSpeed}
                onChangeOrbitSpeed={setShowcaseOrbitSpeed}
                hudHidden={showcaseHudHidden}
                onToggleHudHidden={() => setShowcaseHudHidden((h) => !h)}
                onCaptureShot={handleCaptureSnapshot}
                isCapturingShot={Boolean(snapshotProgress?.active)}
                onExit={handleExitShowcase}
                clips={clips}
                activeClipId={activeClipId}
                onSelectClip={(clipId) => {
                  handleSelectClip(clipId);
                  setIsPlaying(true);
                }}
                isPlaying={isPlaying}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                isPickingFocus={isPickingFocus}
                onTogglePickFocus={setIsPickingFocus}
                ptStatus={ptStatus}
              />
            </Suspense>
          )}

          {snapshotProgress && (
            <div
              role="status"
              aria-live="polite"
              className={`absolute top-3 left-1/2 -translate-x-1/2 z-50 w-80 bg-[#12151b] border px-3 py-2 shadow-xl select-none ${
                snapshotProgress.done ? 'border-emerald-500/80 pointer-events-none' : 'border-[#4da3ff]/80'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-medium mb-1">
                <span className="flex items-center space-x-1.5 text-zinc-100">
                  {snapshotProgress.done ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-[#4da3ff] shrink-0" />
                  )}
                  <span>
                    {snapshotProgress.done
                      ? snapshotProgress.panorama360
                        ? '360° Panorama Saved'
                        : snapshotProgress.transparent
                          ? 'Alpha PNG Saved'
                          : 'PNG Shot Saved'
                      : snapshotProgress.panorama360
                        ? 'Rendering 360° Panorama…'
                        : snapshotProgress.transparent
                          ? 'Rendering Alpha PNG…'
                          : snapshotProgress.totalTiles && snapshotProgress.totalTiles > 1
                            ? 'Tiled High-Res Render…'
                            : 'Rendering PNG Shot…'}
                  </span>
                </span>
                <div className="flex items-center space-x-2">
                  <span className="font-mono text-[10px] text-zinc-300">
                    {snapshotProgress.done ? '100%' : `${snapshotProgress.percent}%`}
                  </span>
                  {snapshotProgress.active && (
                    <button
                      type="button"
                      onClick={handleCancelSnapshot}
                      className="px-1.5 py-0.5 text-[9px] bg-[#2a181c] hover:bg-[#3f2027] border border-rose-500/50 text-rose-200 transition-colors"
                      title="Cancel Render"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              <div className="w-full h-1.5 bg-[#1e222b] overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    snapshotProgress.done ? 'bg-emerald-400' : 'bg-[#4da3ff]'
                  }`}
                  style={{ width: `${Math.max(4, Math.min(100, snapshotProgress.percent))}%` }}
                />
              </div>

              <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-400 font-mono">
                <span>
                  {snapshotProgress.totalTiles && snapshotProgress.totalTiles > 1
                    ? `Tile ${snapshotProgress.currentTile ?? 1}/${snapshotProgress.totalTiles}${
                        snapshotProgress.engine === 'pathtracer'
                          ? ` · ${snapshotProgress.currentSample}/${snapshotProgress.totalSamples} spp`
                          : ''
                      }`
                    : snapshotProgress.engine === 'pathtracer'
                      ? `GI Samples ${snapshotProgress.currentSample} / ${snapshotProgress.totalSamples}`
                      : 'PBR Snapshot'}
                </span>
                <span>
                  {snapshotProgress.width}×{snapshotProgress.height}
                </span>
              </div>
            </div>
          )}
          <div
            aria-hidden="true"
            className={`absolute inset-0 z-[60] bg-white pointer-events-none transition-opacity ${
              shutterFlashActive ? 'opacity-85 duration-75' : 'opacity-0 duration-300'
            }`}
          />
        </main>

        {!isPlayMode && !isShowcaseMode && (
          <SceneTreePanel
            persona={persona}
            nodes={inspectorNodes}
            activeNodeId={activeNodeId}
            isolatedNodeId={isolatedNodeId}
            onToggleIsolateNode={handleToggleIsolate}
            onSelectNode={(id) => {
              setSelectedEmitterId(null);
              setActiveNodeId(id);
            }}
            onRenameNode={handleRenameNode}
            onAddChildNode={handleAddChildNode}
            onAddRootNode={handleAddRootNode}
            onAddControllerNode={handleAddControllerNode}
            onDuplicateLinkedNode={handleDuplicateLinkedNode}
            onSetNodeParent={handleSetNodeParent}
            onDeleteNode={handleDeleteNode}
            onToggleNodeVisibility={handleToggleNodeVisibility}
            onUpdateNodeTransform={handleUpdateNodeTransform}
            onResizeNode={handleResizeNode}
            onFitPartBounds={handleFitPartBounds}
            onFitAllPartsBounds={handleFitAllPartsBounds}
            onAutoPivotToOrigin={handleAutoPivotToOrigin}
            unitScale={renderSettings.unitScale || 'voxedit32'}
            isCollapsed={isLeftPanelCollapsed}
            onToggleCollapsed={setIsLeftPanelCollapsed}
            particleEmitters={particleEmitters}
            selectedEmitterId={selectedEmitterId}
            onSelectEmitter={setSelectedEmitterId}
            onUpdateParticleEmitter={handleUpdateParticleEmitter}
            onDeleteParticleEmitter={handleDeleteParticleEmitter}
            onReparentParticleEmitter={handleReparentParticleEmitter}
            onAddParticleEmitter={handleAddParticleEmitter}
          />
        )}

        {!isPlayMode && !isShowcaseMode && (
          <ToolPropertiesPanel
            persona={persona}
            editTool={editTool}
            brushAction={brushAction}
            onChangeBrushAction={setBrushAction}
            onSelectEditTool={setEditTool}
            selectionMode={selectionMode}
            onSelectSelectionMode={(mode) => {
              setEditTool('select');
              setSelectionMode(mode);
            }}
            selectionCount={selection && selection.nodeId === activeNodeId ? selection.indices.length : 0}
            hasClipboard={Boolean(clipboard && clipboard.voxels.length > 0)}
            onSelectionAction={handleSelectionAction}
            onNudgeSelection={handleNudgeSelection}
            onVolumeOperation={handleVolumeOperation}
            onBooleanOperation={handleBooleanOperation}
            volumeFeedback={volumeFeedback}
            stamps={stamps}
            activeStampId={activeStampId}
            stampRotation={stampRotation}
            onSelectStamp={(id) => {
              setActiveStampId(id);
              setEditTool('stamp');
            }}
            onCaptureStamp={handleCaptureStamp}
            onDeleteStamp={handleDeleteStamp}
            onRotateStamp={handleRotateStamp}
            sliceSettings={sliceSettings}
            onChangeSliceSettings={(updates) =>
              setSliceSettings(prev => ({ ...prev, ...updates }))
            }
            paintTool={paintTool}
            onSelectPaintTool={setPaintTool}
            paintSettings={paintSettings}
            onChangePaintSettings={(updates) =>
              setPaintSettings(prev => ({ ...prev, ...updates }))
            }
            activeColorIndex={activeColorIndex}
            onSelectColor={(idx) => {
              setActiveColorIndex(idx);
              setHotbarSlots(prev => {
                const copy = [...prev];
                copy[activeHotbarIndex] = idx;
                return copy;
              });
            }}
            palette={palette}
            onUpdatePaletteColor={handleUpdatePaletteColor}
            terrainSettings={terrainSettings}
            onChangeTerrainSettings={(updates) =>
              setTerrainSettings(prev => ({ ...prev, ...updates }))
            }
            onApplyAutoBiome={handleApplyAutoBiome}
            boxSettings={boxSettings}
            onChangeBoxSettings={(updates) =>
              setBoxSettings(prev => ({ ...prev, ...updates }))
            }
            sphereSettings={sphereSettings}
            onChangeSphereSettings={(updates) =>
              setSphereSettings(prev => ({ ...prev, ...updates }))
            }
            nodes={inspectorNodes}
            activeNodeId={activeNodeId}
            isolatedNodeId={isolatedNodeId}
            onSelectNode={(id) => {
              setActiveNodeId(id);
              if (isolatedNodeId && isolatedNodeId !== id) {
                setIsolatedNodeId(id);
              }
            }}
            onSoloEditNode={handleSoloEditPart}
            onDuplicateNode={handleDuplicateNode}
            onMirrorDuplicateNode={handleMirrorDuplicateNode}
            onDuplicateLinkedNode={handleDuplicateLinkedNode}
            onToggleNodeVisibility={handleToggleNodeVisibility}
            onDeleteNode={handleDeleteNode}
            onAddRootNode={handleAddRootNode}
            onRenameNode={handleRenameNode}
            onUpdateNodeTransform={handleUpdateNodeTransform}
            onAutoPivotToOrigin={handleAutoPivotToOrigin}
            onInsertKeyframe={handleInsertKeyframe}
            onDeleteKeyframe={handleDeleteKeyframe}
            onMoveKeyframe={handleMoveKeyframe}
            currentTime={currentTime}
            isPlaying={isPlaying}
            onScrubTime={(t) => {
              setIsPlaying(false);
              setCurrentTime(t);
            }}
            clips={clips}
            activeClipId={activeClipId}
            onSelectClip={handleSelectClip}
            onAddClip={handleAddClip}
            onRenameClip={handleRenameClip}
            onDuplicateClip={handleDuplicateClip}
            onDeleteClip={handleDeleteClip}
            onUpdateClipSettings={handleUpdateClipSettings}
            renderSettings={renderSettings}
            onUpdateRenderSettings={handleUpdateRenderSettings}
            isPickingFocus={isPickingFocus}
            onTogglePickFocus={setIsPickingFocus}
            isPickingColor={isPickingColor}
            onTogglePickColor={setIsPickingColor}
            ptStatus={ptStatus}
            onResetPathTracer={() => setPtResetNonce(n => n + 1)}
            onCaptureSnapshot={handleCaptureSnapshot}
            onCancelSnapshot={handleCancelSnapshot}
            snapshotProgress={snapshotProgress}
            turntableConfig={turntableConfig}
            onChangeTurntableConfig={(updates) =>
              setTurntableConfig(prev => ({ ...prev, ...updates }))
            }
            onExportTurntable={handleExportTurntable}
            isRecordingTurntable={isRecordingTurntable}
            turntableProgress={turntableProgress}
            isCollapsed={isRightPanelCollapsed}
            onToggleCollapsed={setIsRightPanelCollapsed}
            workspaceModules={workspaceModules}
            onUpdateWorkspaceModules={handleUpdateWorkspaceModules}
            cameraPath={cameraPath}
            onChangeCameraPath={handleChangeCameraPath}
            cameraTime={cameraTime}
            onScrubCameraTime={handleScrubCameraTime}
            isCameraPlaying={isCameraPlaying}
            onToggleCameraPlay={handleToggleCameraPlay}
            onStopCameraPlay={handleStopCameraPlay}
            isCameraPreview={isCameraPreview}
            onToggleCameraPreview={handleToggleCameraPreview}
            selectedCameraWaypointId={selectedCameraWaypointId}
            selectedCameraHandle={selectedCameraHandle}
            onSelectCameraWaypoint={handleSelectCameraWaypoint}
            onCaptureCameraWaypointFromView={handleCaptureCameraWaypointFromView}
            onUpdateCameraWaypointFromView={handleUpdateCameraWaypointFromView}
            onJumpToCameraWaypoint={handleJumpToCameraWaypoint}
            onGenerateStarterCameraPath={handleGenerateStarterCameraPath}
            cameraExportConfig={cameraExportConfig}
            onChangeCameraExportConfig={(updates) =>
              setCameraExportConfig((prev) => ({ ...prev, ...updates }))
            }
            cameraExportProgress={cameraExportProgress}
            onStartCameraExport={handleStartCameraExport}
            onCancelCameraExport={handleCancelCameraExport}
            director={director}
            onChangeDirector={handleChangeDirector}
            onSelectDirectorCamera={handleSelectDirectorCamera}
            onAddDirectorCamera={handleAddDirectorCamera}
            onDeleteDirectorCamera={handleDeleteDirectorCamera}
            onGenerateAutoFilm={handleGenerateAutoFilm}
            worldSettings={worldSettings}
            onChangeWorldSettings={(updates) =>
              setWorldSettings((prev) => ({ ...prev, ...updates }))
            }
            onOpenImportIntoScene={handleOpenImportIntoScene}
            onDropKitbashAsset={handleDropKitbashAsset}
            onGenerateProceduralAsset={handleGenerateProceduralAsset}
            onGroundActiveNode={handleGroundActiveNode}
            onSnapActiveToNeighbor={handleSnapActiveToNeighbor}
            onArrayClone={handleArrayClone}
            onGroupSceneBlocks={handleGroupSceneBlocks}
            onSmartMergeBlocks={handleSmartMergeBlocks}
            onAutoSplitActiveNode={handleAutoSplitActiveNode}
            worldFeedback={worldFeedback}
            blueprints={blueprints}
            onChangeBlueprints={setBlueprints}
            particleEmitters={particleEmitters}
            onChangeParticleEmitters={setParticleEmitters}
            selectedEmitterId={selectedEmitterId}
            onSelectEmitter={setSelectedEmitterId}
            particleGizmoMode={particleGizmoMode}
            onChangeParticleGizmoMode={setParticleGizmoMode}
            onAddParticleEmitter={handleAddParticleEmitter}
            onReparentParticleEmitter={handleReparentParticleEmitter}
            onDeleteParticleEmitter={handleDeleteParticleEmitter}
            onOpenManual={() => {
              setShowBotTour(false);
              setShowManual(true);
            }}
            onStartTour={() => {
              setShowManual(false);
              setActiveModal(null);
              setShowBotTour(true);
            }}
            onOpenSupport={() => setActiveModal('support')}
          />
        )}
      </div>

      <Suspense fallback={null}>
        {activeModal && (
          <Modals
            activeModal={activeModal}
            onClose={() => setActiveModal(null)}
            nodes={animatedNodes}
            activeNodeId={activeNodeId}
            palette={palette}
            clips={clips}
            activeClipId={activeClipId}
            cameraPath={cameraPath}
            cameraBookmarks={cameraBookmarks}
            director={director}
            renderSettings={renderSettings}
            turntableConfig={turntableConfig}
            blueprints={blueprints}
            particleEmitters={particleEmitters}
            unitScale={renderSettings.unitScale || 'voxedit32'}
            projectName={activeNode?.name || 'Untitled Project'}
            onLoadProject={handleLoadProject}
            defaultImportMode={modalImportMode}
            onAppendToScene={handleAppendToScene}
            onCaptureThumbnail={handleCaptureThumbnail}
            onExportSpriteSheet={handleExportSpriteSheet}
            workspaceModules={workspaceModules}
            activeDiskFileName={activeDiskFile?.name || null}
            activeDiskFileHandle={activeDiskFile?.handle || null}
            onSetActiveDiskFile={setActiveDiskFile}
            activeLibraryProjectId={activeLibraryProjectId}
            onSetActiveLibraryProjectId={setActiveLibraryProjectId}
            onNotifySaved={(msg) => {
              hasUnsavedChangesRef.current = false;
              showSaveToast(msg);
            }}
          />
        )}

        {showManual && (
          <StudioManualModal
            isOpen={showManual}
            onClose={() => setShowManual(false)}
            onStartTour={() => {
              setShowManual(false);
              setBotTourMode('gui-tour');
              setShowBotTour(true);
            }}
            onStartBalloonTutorial={() => {
              setShowManual(false);
              setActiveModal(null);
              setRenderSettings(prev =>
                prev.cameraProjection === 'perspective' ? prev : { ...prev, cameraProjection: 'perspective' }
              );
              setBotTourMode('balloon-tutorial');
              setShowBotTour(true);
            }}
          />
        )}

        {showBotTour && !showLanding && !isShowcaseMode && (
          <HoverBotTour
            isOpen={true}
            mode={botTourMode}
            onChangeMode={(nextMode) => {
              if (nextMode === 'balloon-tutorial') {
                setRenderSettings(prev =>
                  prev.cameraProjection === 'perspective' ? prev : { ...prev, cameraProjection: 'perspective' }
                );
              }
              setBotTourMode(nextMode);
            }}
            onClose={() => setShowBotTour(false)}
            onOpenManual={() => {
              setShowBotTour(false);
              setShowManual(true);
            }}
            onPrepareStep={handlePrepareTourStep}
            onPrepareBalloonCanvas={handlePrepareBalloonCanvas}
          />
        )}
      </Suspense>

      {saveToast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[90] px-3 py-1.5 bg-[#14161a]/95 border border-[#4da3ff]/70 text-xs text-zinc-100 shadow-lg flex items-center space-x-2 pointer-events-none select-none">
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-mono text-[11px]">{saveToast}</span>
        </div>
      )}

      {/* Startup Splash Screen (/public/Splash.jpg) — floats directly over the visible GUI */}
      {splashPhase !== 'done' && (
        <div
          className={`fixed inset-0 z-[100] flex items-center justify-center pointer-events-none transition-opacity duration-500 ease-out select-none ${
            splashPhase === 'visible' ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <img
            src="/Splash.jpg"
            alt="VoxelBench Splash"
            draggable={false}
            onClick={dismissSplash}
            onLoad={handleSplashLoad}
            onError={() => setSplashPhase('done')}
            className={`max-w-[78vw] max-h-[76vh] object-contain border border-[#2a2e36] shadow-[0_24px_80px_rgba(0,0,0,0.85)] transition-transform duration-500 ease-out ${
              splashPhase === 'visible'
                ? 'scale-100 pointer-events-auto cursor-pointer'
                : 'scale-[0.985] pointer-events-none'
            }`}
          />
        </div>
      )}
    </div>
  );
}
