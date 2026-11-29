/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Aperture,
  Bookmark,
  Box,
  Camera,
  ChevronDown,
  Cpu,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AnimationClip,
  CameraBookmark,
  RenderAspectRatio,
  RenderFocusMode,
  RenderResolutionPreset,
  RenderSettings,
  RenderStudioFloorMode,
  StudioPedestalStyle,
} from '../types/voxel';
import {
  DEFAULT_GLTF_STAGE_SETTINGS,
  GltfStageSettings,
  LoadedGltfStageAsset,
  collectFilesFromDataTransfer,
  pickLocalFolder,
} from '../utils/gltfStageLoader';
import {
  STUDIO_LIGHTING_PRESETS,
  STUDIO_PEDESTAL_OPTIONS,
  STUDIO_PEDESTAL_SWATCHES,
} from '../utils/studioPresets';
import { TIME_OF_DAY_PRESETS } from '../utils/atmosphere';
import { getRenderExportDimensions } from '../utils/renderConfig';
import { sounds } from '../utils/audio';

interface ShowcaseOverlayProps {
  projectName: string;
  renderSettings: RenderSettings;
  onUpdateRenderSettings: (patch: Partial<RenderSettings>) => void;
  bookmarks: CameraBookmark[];
  activeBookmarkId: string | null;
  onSelectBookmark: (bookmark: CameraBookmark) => void;
  onSaveBookmark: (name: string) => void;
  onDeleteBookmark: (id: string) => void;
  onResetBookmarks: () => void;
  autoOrbit: boolean;
  onToggleAutoOrbit: () => void;
  orbitSpeed: number;
  onChangeOrbitSpeed: (speed: number) => void;
  hudHidden: boolean;
  onToggleHudHidden: () => void;
  onCaptureShot: (transparent: boolean) => void;
  isCapturingShot?: boolean;
  onExit: () => void;
  // PRES-2: Native glTF Showcase Stage (Unvoxelized Lighttracer Mode)
  nativeGltfAsset?: LoadedGltfStageAsset | null;
  nativeGltfSettings?: GltfStageSettings;
  onLoadNativeGltfFiles?: (files: File[]) => Promise<void>;
  onUpdateNativeGltfSettings?: (patch: Partial<GltfStageSettings>) => void;
  onClearNativeGltfStage?: () => void;
  // Voxel Rig Animation controls in Showcase Mode
  clips?: AnimationClip[];
  activeClipId?: string;
  onSelectClip?: (clipId: string) => void;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  // Interactive Focus Target X picking
  isPickingFocus?: boolean;
  onTogglePickFocus?: (picking: boolean) => void;
}

type ShowcaseTab = 'views' | 'camera' | 'animate' | 'lighting' | 'stage' | 'gltf';

export const ShowcaseOverlay: React.FC<ShowcaseOverlayProps> = ({
  projectName,
  renderSettings,
  onUpdateRenderSettings,
  bookmarks,
  activeBookmarkId,
  onSelectBookmark,
  onSaveBookmark,
  onDeleteBookmark,
  onResetBookmarks,
  autoOrbit,
  onToggleAutoOrbit,
  orbitSpeed,
  onChangeOrbitSpeed,
  hudHidden,
  onToggleHudHidden,
  onCaptureShot,
  isCapturingShot = false,
  onExit,
  nativeGltfAsset = null,
  nativeGltfSettings = DEFAULT_GLTF_STAGE_SETTINGS,
  onLoadNativeGltfFiles,
  onUpdateNativeGltfSettings,
  onClearNativeGltfStage,
  clips = [],
  activeClipId,
  onSelectClip,
  isPlaying = false,
  onTogglePlay,
  isPickingFocus = false,
  onTogglePickFocus,
}) => {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('views');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [newBookmarkName, setNewBookmarkName] = useState('');
  const [gltfBusy, setGltfBusy] = useState(false);
  const [gltfError, setGltfError] = useState<string | null>(null);
  const [gltfDragOver, setGltfDragOver] = useState(false);
  const gltfFileInputRef = useRef<HTMLInputElement>(null);
  const gltfFolderFallbackInputRef = useRef<HTMLInputElement>(null);

  const handleLoadGltfBundle = async (files: File[]) => {
    if (!onLoadNativeGltfFiles || files.length === 0) return;
    setGltfError(null);
    setGltfBusy(true);
    try {
      await onLoadNativeGltfFiles(files);
      setActiveTab('gltf');
      sounds.playClick();
    } catch (err) {
      setGltfError((err as Error)?.message || 'Failed to load glTF/GLB asset.');
    } finally {
      setGltfBusy(false);
    }
  };

  const handleOpenGltfFolder = async () => {
    setGltfError(null);
    const res = await pickLocalFolder();
    if (res.status === 'ok') {
      await handleLoadGltfBundle(res.files);
    } else if (res.status === 'restricted' || res.status === 'unsupported') {
      gltfFolderFallbackInputRef.current?.click();
    }
  };

  // Bouncy spring slide-in/out matching FooterDock (Animation panel)
  const dockBodyRef = useRef<HTMLDivElement>(null);
  const prevCollapsedRef = useRef<boolean>(false);
  const [hideOffsetPx, setHideOffsetPx] = useState<number>(138);
  const [animMode, setAnimMode] = useState<'none' | 'in' | 'out'>('in');
  const [animKey, setAnimKey] = useState<number>(1);

  useLayoutEffect(() => {
    if (hudHidden) return;
    const measure = () => {
      if (dockBodyRef.current) {
        const nextHeight = dockBodyRef.current.offsetHeight;
        if (nextHeight > 0) {
          setHideOffsetPx(nextHeight + 16);
        }
      }
    };
    measure();
    const observer =
      typeof ResizeObserver !== 'undefined' && dockBodyRef.current
        ? new ResizeObserver(() => measure())
        : null;
    if (observer && dockBodyRef.current) {
      observer.observe(dockBodyRef.current);
    }
    return () => {
      observer?.disconnect();
    };
  }, [
    hudHidden,
    activeTab,
    bookmarks.length,
    savingBookmark,
    nativeGltfAsset?.id,
    gltfError,
    renderSettings.focusMode,
    renderSettings.bloomGlow,
    renderSettings.dofEnabled,
  ]);

  useLayoutEffect(() => {
    if (prevCollapsedRef.current !== dockCollapsed) {
      setAnimMode(dockCollapsed ? 'out' : 'in');
      setAnimKey((k) => k + 1);
      prevCollapsedRef.current = dockCollapsed;
    }
  }, [dockCollapsed]);

  const animClass =
    animMode === 'in'
      ? 'vb-dock-spring-in'
      : animMode === 'out'
        ? 'vb-dock-spring-out'
        : '';

  const isPathTracer = (renderSettings.renderEngine || 'pathtracer') === 'pathtracer';
  const currentFloor: RenderStudioFloorMode = renderSettings.studioFloorMode || 'matte';
  const currentPedestal: StudioPedestalStyle = renderSettings.studioPedestal || 'none';
  const currentPedestalColor = renderSettings.studioPedestalColor || '#1e222b';
  const isSoloGltf = Boolean(nativeGltfAsset && !nativeGltfSettings.showWithVoxels);
  const gltfClipCount = nativeGltfAsset?.animationMetas.length ?? 0;
  const voxelClipCount = isSoloGltf ? 0 : clips.length;
  const totalModelAnimCount = gltfClipCount + voxelClipCount;
  const isModelAnimPlaying = nativeGltfAsset
    ? Boolean(nativeGltfSettings.animPlaying && nativeGltfSettings.activeClipIndex >= 0) ||
      (nativeGltfSettings.showWithVoxels && isPlaying)
    : isPlaying;
  const currentAspect: RenderAspectRatio = renderSettings.aspectRatio || '16:9';
  const currentResolution: RenderResolutionPreset = renderSettings.resolutionPreset || '1080p';
  const currentFocusMode: RenderFocusMode = renderSettings.focusMode || 'off';
  const showcaseExportDims = getRenderExportDimensions(
    currentAspect,
    currentResolution,
    typeof window !== 'undefined' ? window.innerWidth : 1280,
    typeof window !== 'undefined' ? window.innerHeight : 720
  );

  const commitBookmark = () => {
    const trimmed = newBookmarkName.trim() || `View ${bookmarks.length + 1}`;
    onSaveBookmark(trimmed);
    setNewBookmarkName('');
    setSavingBookmark(false);
    sounds.playClick();
  };

  if (hudHidden) {
    return (
      <div className="pointer-events-none fixed inset-0 z-40">
        <div className="pointer-events-auto absolute top-4 right-4 flex items-center space-x-1.5">
          <button
            type="button"
            onClick={() => {
              onToggleHudHidden();
              sounds.playClick();
            }}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-[#14171d] border border-[#2d333f] text-zinc-200 hover:text-white hover:border-[#4da3ff] text-[11px] font-medium transition-colors"
            title="Show Showcase Controls (H)"
          >
            <Eye className="w-3.5 h-3.5 text-[#4da3ff]" />
            <span>Show HUD</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onExit();
              sounds.playClick();
            }}
            className="flex items-center space-x-1 px-2.5 py-1.5 bg-[#14171d] border border-[#2d333f] text-zinc-300 hover:text-white hover:border-zinc-500 text-[11px] font-medium transition-colors"
            title="Exit Showcase Mode (Esc)"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between p-4 overflow-hidden select-none">
      {/* Top Minimal Showcase Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="pointer-events-auto flex items-center space-x-3 bg-[#14171d] border border-[#2a2f3a] px-3 py-1.5">
          <span className="text-[10px] font-semibold tracking-[0.16em] uppercase text-[#4da3ff]">
            {nativeGltfAsset ? 'GLTF STAGE' : 'SHOWCASE'}
          </span>
          <span className="w-px h-3.5 bg-[#2a2f3a]" />
          <span className="text-xs font-medium text-zinc-100 truncate max-w-[240px]">
            {nativeGltfAsset ? nativeGltfAsset.name : projectName}
          </span>
          <span className="w-px h-3.5 bg-[#2a2f3a]" />
          <div className="flex items-center bg-[#0f1116] border border-[#262b35]">
            <button
              type="button"
              onClick={() => {
                onUpdateRenderSettings({ renderEngine: 'pathtracer' });
                sounds.playClick();
              }}
              className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium transition-colors ${
                isPathTracer ? 'bg-[#23344a] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="GPU 3-Bounce Global Illumination Path Tracer"
            >
              <Sparkles className="w-3 h-3 text-[#4da3ff]" />
              <span>GI Trace</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdateRenderSettings({ renderEngine: 'pbr' });
                sounds.playClick();
              }}
              className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium transition-colors ${
                !isPathTracer ? 'bg-[#23344a] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Realtime 60 FPS PBR Viewport"
            >
              <Cpu className="w-3 h-3 text-emerald-400" />
              <span>PBR</span>
            </button>
          </div>
        </div>

        {/* Top-Right: Portfolio Shot & Exit */}
        <div className="pointer-events-auto flex items-center space-x-1.5">
          <button
            type="button"
            disabled={isCapturingShot}
            onClick={() => {
              onCaptureShot(false);
            }}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-[#14171d] border border-[#2a2f3a] hover:border-[#4da3ff] disabled:opacity-50 disabled:cursor-wait text-zinc-200 hover:text-white text-[11px] font-medium transition-colors"
            title="Save High-Res Portfolio PNG"
          >
            <Camera className="w-3.5 h-3.5 text-[#4da3ff]" />
            <span>{isCapturingShot ? 'Rendering…' : 'Shot PNG'}</span>
          </button>
          <button
            type="button"
            disabled={isCapturingShot}
            onClick={() => {
              onCaptureShot(true);
            }}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-[#14171d] border border-[#2a2f3a] hover:border-[#4da3ff] disabled:opacity-50 disabled:cursor-wait text-zinc-200 hover:text-white text-[11px] font-medium transition-colors"
            title="Save Transparent Alpha PNG (Preserves Shadow-Catcher)"
          >
            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
            <span>Alpha PNG</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleHudHidden();
              sounds.playClick();
            }}
            className="flex items-center justify-center p-1.5 bg-[#14171d] border border-[#2a2f3a] hover:border-zinc-500 text-zinc-400 hover:text-white transition-colors"
            title="Hide Showcase Controls (H)"
            aria-label="Hide HUD"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onExit();
              sounds.playClick();
            }}
            className="flex items-center space-x-1 px-2.5 py-1.5 bg-[#233246] hover:bg-[#2b3d56] border border-[#3a5273] text-white text-[11px] font-semibold transition-colors"
            title="Exit Showcase Mode (Esc)"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Bottom Collapsible Lighttracer-Style Control Dock (Bouncy Spring Slide matching FooterDock) */}
      <div className="flex flex-col items-center pointer-events-none">
        <div
          key={animMode !== 'none' ? `showcase-dock-anim-${animKey}` : 'showcase-dock-static'}
          className={`flex flex-col items-center w-full max-w-[820px] origin-bottom ${animClass}`}
          style={
            {
              '--dock-hide-y': `${hideOffsetPx}px`,
              ...(animMode === 'none' && dockCollapsed
                ? { transform: `translate3d(0, ${hideOffsetPx}px, 0)` }
                : {}),
            } as React.CSSProperties
          }
        >
          <button
            type="button"
            onClick={() => {
              setDockCollapsed((c) => !c);
              sounds.playClick();
            }}
            className={`pointer-events-auto px-2.5 py-0.5 bg-[#14171d] border border-[#2a2f3a] text-zinc-400 hover:text-zinc-100 text-[10px] font-medium flex items-center space-x-1 transition-colors active:scale-95 ${
              dockCollapsed ? '' : 'border-b-0'
            }`}
            title={dockCollapsed ? 'Show Showcase Dock' : 'Hide Showcase Dock'}
          >
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-[420ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                dockCollapsed ? 'rotate-180' : 'rotate-0'
              }`}
            />
            <span>{dockCollapsed ? 'Show Dock' : 'Hide Dock'}</span>
          </button>

          <div
            ref={dockBodyRef}
            aria-hidden={dockCollapsed}
            className={`w-full bg-[#14171d] border border-[#2a2f3a] shadow-2xl transition-opacity ${
              dockCollapsed
                ? 'opacity-0 pointer-events-none duration-150 delay-200'
                : 'opacity-100 pointer-events-auto duration-75 delay-0'
            }`}
          >
            {/* Dock Header Bar */}
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#232833] gap-2">
            <div className="flex items-center space-x-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('views');
                  setDockCollapsed(false);
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'views' && !dockCollapsed
                    ? 'bg-[#223044] text-white border border-[#3a5273]'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                <Bookmark className="w-3 h-3 text-[#4da3ff]" />
                <span>Views ({bookmarks.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('camera');
                  setDockCollapsed(false);
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'camera' && !dockCollapsed
                    ? 'bg-[#223044] text-white border border-[#3a5273]'
                    : currentFocusMode !== 'off' || renderSettings.dofEnabled
                      ? 'text-cyan-300 hover:text-white border border-cyan-500/40 bg-cyan-950/30'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
                title="Frame ratio, resolution, lens FOV, exposure, bloom, focus & depth of field"
              >
                <Aperture className="w-3 h-3 text-cyan-400" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('animate');
                  setDockCollapsed(false);
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'animate' && !dockCollapsed
                    ? 'bg-[#223044] text-white border border-[#3a5273]'
                    : isModelAnimPlaying
                      ? 'text-emerald-300 hover:text-white border border-emerald-500/40 bg-emerald-950/30'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
                title="Select and play model animations"
              >
                <Film className="w-3 h-3 text-violet-400" />
                <span>
                  Animate{totalModelAnimCount > 0 ? ` (${totalModelAnimCount})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('lighting');
                  setDockCollapsed(false);
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'lighting' && !dockCollapsed
                    ? 'bg-[#223044] text-white border border-[#3a5273]'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                <Sun className="w-3 h-3 text-amber-400" />
                <span>Lights</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('stage');
                  setDockCollapsed(false);
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'stage' && !dockCollapsed
                    ? 'bg-[#223044] text-white border border-[#3a5273]'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                <Layers className="w-3 h-3 text-emerald-400" />
                <span>Stage</span>
              </button>
              {onLoadNativeGltfFiles && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('gltf');
                    setDockCollapsed(false);
                  }}
                  className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    activeTab === 'gltf' && !dockCollapsed
                      ? 'bg-[#223044] text-white border border-[#3a5273]'
                      : nativeGltfAsset
                        ? 'text-sky-300 hover:text-white border border-sky-500/40 bg-[#17212e]'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                  title="Native glTF / GLB Showcase Stage"
                >
                  <Box className="w-3 h-3 text-sky-400" />
                  <span>glTF</span>
                </button>
              )}
            </div>

            {/* Quick Playback + Auto-Orbit Turntable Controls */}
            <div className="flex items-center space-x-1.5 shrink-0">
              {totalModelAnimCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (nativeGltfAsset && gltfClipCount > 0 && onUpdateNativeGltfSettings) {
                      const willPlay = !(nativeGltfSettings.animPlaying && nativeGltfSettings.activeClipIndex >= 0);
                      onUpdateNativeGltfSettings({
                        animPlaying: willPlay,
                        ...(willPlay && nativeGltfSettings.activeClipIndex < 0 ? { activeClipIndex: 0 } : {}),
                      });
                    } else if (onTogglePlay) {
                      onTogglePlay();
                    }
                    sounds.playClick();
                  }}
                  className={`flex items-center space-x-1 px-2 py-1 text-[11px] font-medium border whitespace-nowrap transition-colors ${
                    isModelAnimPlaying
                      ? 'bg-[#223044] text-white border-[#4da3ff]'
                      : 'bg-[#1a1e26] text-zinc-300 hover:text-white border-[#2a2f3a]'
                  }`}
                  title={isModelAnimPlaying ? 'Pause Model Animation' : 'Play Model Animation'}
                >
                  {isModelAnimPlaying ? (
                    <Pause className="w-3 h-3 text-[#4da3ff]" />
                  ) : (
                    <Play className="w-3 h-3 fill-current text-violet-400" />
                  )}
                  <span>{isModelAnimPlaying ? 'Pause' : 'Anim'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onToggleAutoOrbit();
                  sounds.playClick();
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium border whitespace-nowrap transition-colors ${
                  autoOrbit
                    ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/60'
                    : 'bg-[#1a1e26] text-zinc-300 hover:text-white border-[#2a2f3a]'
                }`}
                title="Toggle Smooth Auto-Orbit Turntable (Space)"
              >
                {autoOrbit ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
                <span>Orbit</span>
              </button>

              {autoOrbit && (
                <div className="flex items-center space-x-1.5">
                  <input
                    type="range"
                    min={0.1}
                    max={1.2}
                    step={0.05}
                    value={orbitSpeed}
                    onChange={(e) => onChangeOrbitSpeed(parseFloat(e.target.value))}
                    className="w-14 accent-[#4da3ff] cursor-pointer"
                    title="Auto-Orbit Speed"
                  />
                  <span className="font-mono text-[10px] text-zinc-400 w-7">
                    {orbitSpeed.toFixed(1)}x
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setDockCollapsed((c) => !c);
                  sounds.playClick();
                }}
                className="p-1 text-zinc-400 hover:text-white transition-colors"
                title={dockCollapsed ? 'Show Showcase Dock' : 'Hide Showcase Dock'}
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-[420ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                    dockCollapsed ? 'rotate-180' : 'rotate-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Dock Body */}
          <div className="p-3">
              {/* TAB 1: CAMERA BOOKMARKS */}
              {activeTab === 'views' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {bookmarks.map((bm, idx) => {
                      const isActive = activeBookmarkId === bm.id;
                      return (
                        <div
                          key={bm.id}
                          className={`group flex items-center border transition-colors ${
                            isActive
                              ? 'bg-[#223044] border-[#4da3ff] text-white'
                              : 'bg-[#1a1e26] border-[#2b303c] text-zinc-300 hover:border-zinc-500'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectBookmark(bm);
                              sounds.playClick();
                            }}
                            className="flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium"
                            title={`Fly to ${bm.name}${idx < 9 ? ` (Key ${idx + 1})` : ''}`}
                          >
                            {idx < 9 && (
                              <span className="font-mono text-[9px] text-zinc-500">
                                {idx + 1}
                              </span>
                            )}
                            <span>{bm.name}</span>
                          </button>
                          {bookmarks.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteBookmark(bm.id);
                                sounds.playClick();
                              }}
                              className="pr-1.5 pl-0.5 text-zinc-500 hover:text-rose-400 opacity-60 group-hover:opacity-100 transition-opacity"
                              title={`Remove ${bm.name}`}
                              aria-label={`Remove ${bm.name}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {savingBookmark ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitBookmark();
                        }}
                        className="flex items-center space-x-1"
                      >
                        <input
                          type="text"
                          value={newBookmarkName}
                          onChange={(e) => setNewBookmarkName(e.target.value)}
                          placeholder={`View ${bookmarks.length + 1}`}
                          autoFocus
                          maxLength={24}
                          className="w-28 px-2 py-1 text-[11px] bg-[#0e1015] border border-[#4da3ff] text-zinc-100 outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2 py-1 text-[11px] font-medium bg-[#253244] text-white border border-[#3b5272]"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setSavingBookmark(false)}
                          className="p-1 text-zinc-400 hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSavingBookmark(true)}
                        className="flex items-center space-x-1 px-2.5 py-1 text-[11px] font-medium bg-[#1a1e26] border border-dashed border-[#384050] hover:border-[#4da3ff] text-zinc-300 hover:text-white transition-colors"
                      >
                        <Plus className="w-3 h-3 text-[#4da3ff]" />
                        <span>Save Current View</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onResetBookmarks();
                        sounds.playClick();
                      }}
                      className="ml-auto flex items-center space-x-1 px-2 py-1 text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors"
                      title="Regenerate Default Hero Angles for Current Scene"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Auto-Frame</span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-500">
                    <span>Drag to orbit · Scroll to zoom · Keys 1–9 switch camera bookmarks</span>
                    <span>Space: Auto-Orbit · H: Hide HUD · Esc: Exit</span>
                  </div>
                </div>
              )}

              {/* TAB 2: CAMERA (Frame & Resolution, Lens & Exposure, Focus & Depth of Field) */}
              {activeTab === 'camera' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Column 1: Frame & Resolution */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Frame &amp; Resolution
                      </span>
                      <span className="font-mono text-[10px] text-[#4da3ff]">
                        {showcaseExportDims.width}×{showcaseExportDims.height}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 bg-[#101319] border border-[#2a2f3a] text-[10px]">
                      {(['free', '16:9', '9:16', '1:1'] as RenderAspectRatio[]).map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => {
                            onUpdateRenderSettings({ aspectRatio: ratio });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2f3a] font-mono transition-colors ${
                            currentAspect === ratio
                              ? 'bg-[#223044] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {ratio === 'free' ? 'Free' : ratio}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-5 bg-[#101319] border border-[#2a2f3a] text-[10px]">
                      {(['720p', '1080p', '1440p', '4k', '8k'] as RenderResolutionPreset[]).map((res) => (
                        <button
                          key={res}
                          type="button"
                          onClick={() => {
                            onUpdateRenderSettings({ resolutionPreset: res });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2f3a] font-mono uppercase transition-colors ${
                            currentResolution === res
                              ? 'bg-[#223044] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Column 2: Lens, Exposure & Bloom */}
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Lens &amp; Exposure
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                        <span>Camera FOV</span>
                        <span className="font-mono text-zinc-200">{renderSettings.fov}°</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={85}
                        step={1}
                        value={renderSettings.fov}
                        onChange={(e) =>
                          onUpdateRenderSettings({ fov: parseInt(e.target.value, 10) })
                        }
                        className="w-full accent-[#4da3ff] cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                        <span>Exposure (GI)</span>
                        <span className="font-mono text-zinc-200">
                          {(renderSettings.ptExposure ?? 1.08).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.8}
                        step={0.04}
                        value={renderSettings.ptExposure ?? 1.08}
                        onChange={(e) =>
                          onUpdateRenderSettings({ ptExposure: parseFloat(e.target.value) })
                        }
                        className="w-full accent-[#4da3ff] cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="flex items-center space-x-1.5 text-[10px] text-zinc-300 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={renderSettings.bloomGlow}
                          onChange={(e) =>
                            onUpdateRenderSettings({ bloomGlow: e.target.checked })
                          }
                          className="accent-[#4da3ff] cursor-pointer"
                        />
                        <span>Bloom</span>
                      </label>
                      {renderSettings.bloomGlow && (
                        <div className="flex items-center space-x-1.5 flex-1 min-w-0">
                          <input
                            type="range"
                            min={0}
                            max={1.5}
                            step={0.05}
                            value={renderSettings.bloomIntensity}
                            onChange={(e) =>
                              onUpdateRenderSettings({
                                bloomIntensity: parseFloat(e.target.value),
                              })
                            }
                            className="w-full accent-[#4da3ff] cursor-pointer"
                            title="Optical Bloom Strength"
                          />
                          <span className="font-mono text-[10px] text-zinc-300 w-7 text-right">
                            {renderSettings.bloomIntensity.toFixed(1)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Column 3: Focus / Tilt-Shift & Depth of Field */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Focus &amp; Bokeh
                      </span>
                      {currentFocusMode === 'off' && (
                        <label className="flex items-center space-x-1 text-[10px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(renderSettings.dofEnabled)}
                            onChange={(e) =>
                              onUpdateRenderSettings({ dofEnabled: e.target.checked })
                            }
                            className="accent-[#4da3ff] cursor-pointer"
                          />
                          <span>DoF</span>
                        </label>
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
                      ).map((m) => (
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
                                focusShowGuide:
                                  currentFocusMode === 'off'
                                    ? true
                                    : renderSettings.focusShowGuide ?? true,
                              });
                            }
                            sounds.playClick();
                          }}
                          className={`py-1 text-[10px] font-medium border transition-colors ${
                            currentFocusMode === m.id
                              ? 'bg-[#223044] border-[#4da3ff] text-white'
                              : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {currentFocusMode !== 'off' ? (
                      <div className="space-y-1">
                        <div className="grid grid-cols-3 gap-1">
                          {onTogglePickFocus && (
                            <button
                              type="button"
                              onClick={() => {
                                onTogglePickFocus(!isPickingFocus);
                                sounds.playClick();
                              }}
                              className={`flex items-center justify-center space-x-1 py-0.5 text-[10px] border transition-colors ${
                                isPickingFocus
                                  ? 'bg-[#4da3ff] border-[#7ec0ff] text-[#090b10] font-semibold'
                                  : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-200 hover:border-[#4da3ff]'
                              }`}
                            >
                              <Crosshair className="w-2.5 h-2.5" />
                              <span>{isPickingFocus ? 'Click…' : 'Set X'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateRenderSettings({ focusPoint: [0.5, 0.5] });
                              sounds.playClick();
                            }}
                            className="py-0.5 text-[10px] bg-[#1a1e26] hover:bg-[#232833] border border-[#2a2f3a] text-zinc-300"
                          >
                            Center
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateRenderSettings({
                                focusShowGuide: renderSettings.focusShowGuide === false,
                              });
                              sounds.playClick();
                            }}
                            className={`py-0.5 text-[10px] border transition-colors ${
                              renderSettings.focusShowGuide !== false
                                ? 'bg-[#1d2532] border-[#3b5272] text-[#7ec0ff]'
                                : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-500'
                            }`}
                          >
                            Guide
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="flex justify-between text-[9px] text-zinc-400">
                              <span>Zone</span>
                              <span className="font-mono text-zinc-200">
                                {Math.round((renderSettings.focusSize ?? 0.18) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.04}
                              max={0.55}
                              step={0.01}
                              value={renderSettings.focusSize ?? 0.18}
                              onChange={(e) =>
                                onUpdateRenderSettings({ focusSize: parseFloat(e.target.value) })
                              }
                              className="w-full accent-[#4da3ff] cursor-pointer"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[9px] text-zinc-400">
                              <span>Blur</span>
                              <span className="font-mono text-zinc-200">
                                {Math.round((renderSettings.focusBlur ?? 0.65) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.05}
                              max={1.0}
                              step={0.05}
                              value={renderSettings.focusBlur ?? 0.65}
                              onChange={(e) =>
                                onUpdateRenderSettings({ focusBlur: parseFloat(e.target.value) })
                              }
                              className="w-full accent-[#4da3ff] cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    ) : renderSettings.dofEnabled ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[9px] text-zinc-400">
                            <span>Focus Dist</span>
                            <span className="font-mono text-zinc-200">
                              {Math.round(renderSettings.dofFocus ?? 48)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={6}
                            max={160}
                            step={1}
                            value={renderSettings.dofFocus ?? 48}
                            onChange={(e) =>
                              onUpdateRenderSettings({ dofFocus: parseFloat(e.target.value) })
                            }
                            className="w-full accent-[#4da3ff] cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[9px] text-zinc-400">
                            <span>Aperture</span>
                            <span className="font-mono text-zinc-200">
                              {Math.round((renderSettings.dofAperture ?? 0.28) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.02}
                            max={1.0}
                            step={0.02}
                            value={renderSettings.dofAperture ?? 0.28}
                            onChange={(e) =>
                              onUpdateRenderSettings({ dofAperture: parseFloat(e.target.value) })
                            }
                            className="w-full accent-[#4da3ff] cursor-pointer"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10px] text-zinc-500 pt-0.5">
                        Select Circle, Box, Tilt-Shift or toggle DoF for lens bokeh.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: MODEL ANIMATION SELECTOR (Native glTF Clips + Voxel Rig Clips) */}
              {activeTab === 'animate' && (
                <div className="space-y-2.5">
                  {nativeGltfAsset ? (
                    nativeGltfAsset.animationMetas.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateNativeGltfSettings?.({
                                activeClipIndex: -1,
                                animPlaying: false,
                              });
                              sounds.playClick();
                            }}
                            className={`px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                              nativeGltfSettings.activeClipIndex < 0
                                ? 'bg-[#223044] border-[#4da3ff] text-white'
                                : 'bg-[#1a1e26] border-[#2b303c] text-zinc-300 hover:border-zinc-500'
                            }`}
                          >
                            Bind Pose
                          </button>
                          {nativeGltfAsset.animationMetas.map((clip) => {
                            const isSelected = nativeGltfSettings.activeClipIndex === clip.index;
                            return (
                              <button
                                key={clip.index}
                                type="button"
                                onClick={() => {
                                  onUpdateNativeGltfSettings?.({
                                    activeClipIndex: clip.index,
                                    animPlaying: true,
                                  });
                                  sounds.playClick();
                                }}
                                className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                                  isSelected
                                    ? 'bg-[#223044] border-[#4da3ff] text-white'
                                    : 'bg-[#1a1e26] border-[#2b303c] text-zinc-300 hover:border-zinc-500'
                                }`}
                              >
                                <span className="truncate max-w-[160px]">{clip.name}</span>
                                <span className="font-mono text-[9px] text-zinc-400">
                                  {clip.duration.toFixed(1)}s
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#232833]">
                          <div className="flex items-center space-x-2">
                            <button
                              type="button"
                              disabled={nativeGltfSettings.activeClipIndex < 0}
                              onClick={() => {
                                onUpdateNativeGltfSettings?.({
                                  animPlaying: !nativeGltfSettings.animPlaying,
                                });
                                sounds.playClick();
                              }}
                              className="flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#1a1e26] hover:bg-[#232833] border border-[#2f3542] text-zinc-100 disabled:opacity-40 transition-colors"
                            >
                              {nativeGltfSettings.animPlaying ? (
                                <Pause className="w-3 h-3 text-[#4da3ff]" />
                              ) : (
                                <Play className="w-3 h-3 fill-current text-emerald-400" />
                              )}
                              <span>{nativeGltfSettings.animPlaying ? 'Pause' : 'Play'}</span>
                            </button>

                            {isPathTracer &&
                              nativeGltfSettings.animPlaying &&
                              nativeGltfSettings.activeClipIndex >= 0 && (
                                <span className="text-[10px] text-zinc-400">
                                  Realtime PBR while playing · Pause for GI Path Tracing
                                </span>
                              )}
                          </div>

                          <div className="flex items-center space-x-2">
                            <span className="text-[10px] text-zinc-400">Speed</span>
                            <input
                              type="range"
                              min={0.25}
                              max={2.0}
                              step={0.05}
                              value={nativeGltfSettings.animSpeed}
                              onChange={(e) =>
                                onUpdateNativeGltfSettings?.({
                                  animSpeed: parseFloat(e.target.value),
                                })
                              }
                              className="w-24 accent-[#4da3ff] cursor-pointer"
                            />
                            <span className="font-mono text-[10px] text-zinc-200 w-9">
                              {nativeGltfSettings.animSpeed.toFixed(2)}×
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-[#101319] border border-[#262b35] px-3 py-2 text-[11px] text-zinc-400">
                        This glTF model contains no embedded animation clips.
                      </div>
                    )
                  ) : null}

                  {(!nativeGltfAsset || nativeGltfSettings.showWithVoxels) && (
                    <div className={nativeGltfAsset ? 'pt-2 border-t border-[#232833] space-y-2' : 'space-y-2'}>
                      {clips.length > 0 ? (
                        <>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {clips.map((clip) => {
                              const isSelected = clip.id === activeClipId;
                              return (
                                <button
                                  key={clip.id}
                                  type="button"
                                  onClick={() => {
                                    onSelectClip?.(clip.id);
                                    sounds.playClick();
                                  }}
                                  className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                                    isSelected
                                      ? 'bg-[#223044] border-[#4da3ff] text-white'
                                      : 'bg-[#1a1e26] border-[#2b303c] text-zinc-300 hover:border-zinc-500'
                                  }`}
                                >
                                  <span className="truncate max-w-[160px]">{clip.name}</span>
                                  <span className="font-mono text-[9px] text-zinc-400">
                                    {clip.duration.toFixed(1)}s
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {onTogglePlay && (
                            <div className="flex items-center justify-between pt-1.5 border-t border-[#232833]">
                              <button
                                type="button"
                                onClick={() => {
                                  onTogglePlay();
                                  sounds.playClick();
                                }}
                                className="flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#1a1e26] hover:bg-[#232833] border border-[#2f3542] text-zinc-100 transition-colors"
                              >
                                {isPlaying ? (
                                  <Pause className="w-3 h-3 text-[#4da3ff]" />
                                ) : (
                                  <Play className="w-3 h-3 fill-current text-emerald-400" />
                                )}
                                <span>{isPlaying ? 'Pause Clip' : 'Play Clip'}</span>
                              </button>
                              <span className="text-[10px] text-zinc-500">
                                Select any clip to showcase model motion
                              </span>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="bg-[#101319] border border-[#262b35] px-3 py-2 text-[11px] text-zinc-400">
                          No animation clips in this scene yet. Create clips in Animate mode.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: 1-CLICK STUDIO LIGHTING, CLOUD SKY & VOLUMETRIC GOD-RAYS */}
              {activeTab === 'lighting' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {STUDIO_LIGHTING_PRESETS.map((rig) => {
                      const isActive =
                        renderSettings.backdropMode !== 'sky' &&
                        renderSettings.studioHdriPreset === rig.hdri &&
                        (rig.id !== 'shadow-cyclorama'
                          ? currentFloor !== 'shadow'
                          : currentFloor === 'shadow');
                      return (
                        <button
                          key={rig.id}
                          type="button"
                          onClick={() => {
                            onUpdateRenderSettings(rig.patch);
                            sounds.playClick();
                          }}
                          className={`p-2 text-left border transition-colors ${
                            isActive
                              ? 'bg-[#223044] border-[#4da3ff]'
                              : 'bg-[#1a1e26] border-[#2a2f3a] hover:border-zinc-500'
                          }`}
                        >
                          <div
                            className="h-3.5 w-full mb-1.5 border border-black/40"
                            style={{
                              background: `linear-gradient(110deg, ${rig.swatch[0]} 0%, ${rig.swatch[1]} 100%)`,
                            }}
                          />
                          <div className="text-[11px] font-semibold text-zinc-100 leading-tight truncate">
                            {rig.name}
                          </div>
                          <div className="text-[9px] text-zinc-400 leading-tight truncate mt-0.5">
                            {rig.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#262b35]">
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateRenderSettings({
                          backdropMode: renderSettings.backdropMode === 'sky' ? 'gradient' : 'sky',
                        });
                        sounds.playClick();
                      }}
                      className={`px-2.5 py-1 text-[10px] font-semibold border transition-colors ${
                        renderSettings.backdropMode === 'sky'
                          ? 'bg-[#223044] border-[#4da3ff] text-white'
                          : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      Cloud Sky
                    </button>

                    {renderSettings.backdropMode === 'sky' && (
                      <div className="flex items-center space-x-1">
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
                              className={`px-2 py-1 text-[10px] border transition-colors ${
                                active
                                  ? 'bg-[#223044] border-[#4da3ff] text-white'
                                  : 'bg-[#14171d] border-[#2a2f3a] text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onUpdateRenderSettings({ volumetricFog: !renderSettings.volumetricFog });
                        sounds.playClick();
                      }}
                      className={`ml-auto px-2.5 py-1 text-[10px] font-semibold border transition-colors ${
                        renderSettings.volumetricFog
                          ? 'bg-[#223044] border-[#4da3ff] text-white'
                          : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-300 hover:border-zinc-500'
                      }`}
                      title="Toggle Raymarched Volumetric Fog & Crepuscular God-Rays"
                    >
                      Volumetric God-Rays: {renderSettings.volumetricFog ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 3: STUDIO PEDESTAL & SHADOW-CATCHER FLOOR */}
              {activeTab === 'stage' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Pedestal Style */}
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Turntable Pedestal
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {STUDIO_PEDESTAL_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            onUpdateRenderSettings({ studioPedestal: opt.id });
                            sounds.playClick();
                          }}
                          className={`px-2 py-1 text-[10px] font-medium border text-left transition-colors ${
                            currentPedestal === opt.id
                              ? 'bg-[#223044] border-[#4da3ff] text-white'
                              : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-300 hover:border-zinc-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Pedestal Material Swatches */}
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Pedestal Finish
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {STUDIO_PEDESTAL_SWATCHES.map((sw) => {
                        const selected = currentPedestalColor.toLowerCase() === sw.hex.toLowerCase();
                        return (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => {
                              onUpdateRenderSettings({ studioPedestalColor: sw.hex });
                              sounds.playClick();
                            }}
                            className={`flex items-center space-x-1.5 px-1.5 py-1 border text-[10px] transition-colors ${
                              selected
                                ? 'bg-[#223044] border-[#4da3ff] text-white'
                                : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-300 hover:border-zinc-500'
                            }`}
                            title={sw.label}
                          >
                            <span
                              className="w-3 h-3 shrink-0 border border-white/20"
                              style={{ backgroundColor: sw.hex }}
                            />
                            <span className="truncate">{sw.label.split(' ')[0]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Studio Floor / Shadow-Catcher Mode */}
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Studio Floor
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'matte', label: 'Matte Cyclorama' },
                          { id: 'reflective', label: 'Glossy Floor' },
                          { id: 'shadow', label: 'Shadow-Catcher' },
                          { id: 'off', label: 'Floating (Off)' },
                        ] as { id: RenderStudioFloorMode; label: string }[]
                      ).map((fl) => (
                        <button
                          key={fl.id}
                          type="button"
                          onClick={() => {
                            onUpdateRenderSettings({ studioFloorMode: fl.id });
                            sounds.playClick();
                          }}
                          className={`px-2 py-1 text-[10px] font-medium border text-left transition-colors ${
                            currentFloor === fl.id
                              ? 'bg-[#223044] border-[#4da3ff] text-white'
                              : 'bg-[#1a1e26] border-[#2a2f3a] text-zinc-300 hover:border-zinc-500'
                          }`}
                        >
                          {fl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: PRES-2 NATIVE GLTF SHOWCASE STAGE */}
              {activeTab === 'gltf' && onLoadNativeGltfFiles && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setGltfDragOver(true);
                  }}
                  onDragLeave={() => setGltfDragOver(false)}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setGltfDragOver(false);
                    const { files } = await collectFilesFromDataTransfer(e.dataTransfer);
                    if (files.length > 0) await handleLoadGltfBundle(files);
                  }}
                  className={`space-y-2.5 transition-colors ${
                    gltfDragOver ? 'outline outline-1 outline-[#4da3ff] bg-[#182230]/50 p-1' : ''
                  }`}
                >
                  <input
                    ref={gltfFileInputRef}
                    type="file"
                    multiple
                    accept=".glb,.gltf,.bin,.zip,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => {
                      const files = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      if (files.length > 0) void handleLoadGltfBundle(files);
                    }}
                    className="hidden"
                  />
                  <input
                    ref={gltfFolderFallbackInputRef}
                    type="file"
                    multiple
                    {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                    onChange={(e) => {
                      const files = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      if (files.length > 0) void handleLoadGltfBundle(files);
                    }}
                    className="hidden"
                  />

                  {!nativeGltfAsset ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#101319] border border-dashed border-[#343c4a] px-3 py-2.5">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-[11px] font-semibold text-zinc-100">
                          Native glTF / GLB Showcase Stage (Unvoxelized PBR)
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          Drop a <span className="font-mono text-zinc-200">.glb</span>, a multi-file{' '}
                          <span className="font-mono text-zinc-200">.gltf + .bin + textures</span> folder, or{' '}
                          <span className="font-mono text-zinc-200">.zip</span> directly here to light &amp; render natively.
                        </div>
                      </div>
                      <div className="flex items-center space-x-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={gltfBusy}
                          onClick={() => void handleOpenGltfFolder()}
                          className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-[#223044] hover:bg-[#2b3c56] border border-[#3a5273] text-white text-[11px] font-medium transition-colors disabled:opacity-50"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-[#4da3ff]" />
                          <span>{gltfBusy ? 'Loading…' : 'Open Folder'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={gltfBusy}
                          onClick={() => gltfFileInputRef.current?.click()}
                          className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-[#1a1e26] hover:bg-[#232833] border border-[#2f3542] text-zinc-200 text-[11px] font-medium transition-colors disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5 text-emerald-400" />
                          <span>.glb / .gltf / .zip</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#101319] border border-[#28303e] px-2.5 py-1.5">
                        <div className="flex items-center space-x-2 min-w-0">
                          <Box className="w-3.5 h-3.5 text-[#4da3ff] shrink-0" />
                          <span className="text-[11px] font-semibold text-zinc-100 truncate max-w-[180px]">
                            {nativeGltfAsset.name}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            {nativeGltfAsset.triangleCount.toLocaleString()} tris · {nativeGltfAsset.textureCount} tex · {nativeGltfAsset.fileCount} {nativeGltfAsset.fileCount === 1 ? 'file' : 'files'}
                          </span>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            disabled={gltfBusy}
                            onClick={() => void handleOpenGltfFolder()}
                            className="px-2 py-0.5 text-[10px] bg-[#1a1e26] hover:bg-[#242a35] border border-[#2e3440] text-zinc-200 transition-colors"
                          >
                            Replace Folder
                          </button>
                          <button
                            type="button"
                            disabled={gltfBusy}
                            onClick={() => gltfFileInputRef.current?.click()}
                            className="px-2 py-0.5 text-[10px] bg-[#1a1e26] hover:bg-[#242a35] border border-[#2e3440] text-zinc-200 transition-colors"
                          >
                            Replace File
                          </button>
                          {onClearNativeGltfStage && (
                            <button
                              type="button"
                              onClick={() => {
                                onClearNativeGltfStage();
                                sounds.playClick();
                              }}
                              className="px-2 py-0.5 text-[10px] bg-[#2a181c] hover:bg-[#3a2026] border border-rose-500/40 text-rose-300 transition-colors"
                            >
                              Unload
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div>
                          <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                            <span>Scale</span>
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
                            className="w-full accent-[#4da3ff] cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                            <span>Rotate Y</span>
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
                            className="w-full accent-[#4da3ff] cursor-pointer"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                            <span>HDRI Boost</span>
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
                            className="w-full accent-[#4da3ff] cursor-pointer"
                          />
                        </div>

                        <label className="flex items-center justify-between bg-[#101319] border border-[#262b35] px-2 py-1 text-[10px] text-zinc-300 cursor-pointer self-end">
                          <span>Show Voxels Too</span>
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
                    </div>
                  )}

                  {gltfError && (
                    <div className="px-2.5 py-1.5 bg-[#2a161a] border border-rose-500/50 text-[10px] text-rose-200">
                      {gltfError}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
