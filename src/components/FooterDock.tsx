/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  AnimationClip,
  CameraPath,
  DirectorProject,
  KeyframeEasing,
  SceneNode,
  WorkspacePersona,
} from '../types/voxel';
import {
  Play,
  Pause,
  Square,
  Repeat,
  ChevronDown,
  Key,
  Plus,
  Film,
  Copy,
  ClipboardPaste,
  FlipHorizontal2,
  Layers,
  Video,
  Eye,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import { KEYFRAME_EASING_OPTIONS } from '../utils/easing';
import { sortCameraWaypoints } from '../utils/cameraPath';
import type { GltfStageSettings, LoadedGltfStageAsset } from '../utils/gltfStageLoader';

interface FooterDockProps {
  persona: WorkspacePersona;
  activeNode: SceneNode | undefined;
  clips: AnimationClip[];
  activeClipId: string;
  onSelectClip: (clipId: string) => void;
  onAddClip: () => void;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isLooping: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onScrubTime: (time: number) => void;
  onInsertKeyframe: () => void;
  onMoveKeyframe: (fromTime: number, toTime: number) => number;
  activeKeyframeEasing?: KeyframeEasing;
  hasKeyframeAtPlayhead?: boolean;
  onSetKeyframeEasing?: (easing: KeyframeEasing) => void;
  hasCopiedPose?: boolean;
  onCopyPose?: () => void;
  onPastePose?: () => void;
  onMirrorPose?: () => void;
  onionSkinEnabled?: boolean;
  onToggleOnionSkin?: () => void;
  isCollapsed: boolean;
  onToggleCollapsed: () => void;
  centerOffsetPx?: number;
  isPlayMode?: boolean;
  cameraPath?: CameraPath;
  cameraTime?: number;
  isCameraPlaying?: boolean;
  isCameraPreview?: boolean;
  onToggleCameraPlay?: () => void;
  onStopCameraPlay?: () => void;
  onScrubCameraTime?: (t: number) => void;
  onToggleCameraPreview?: () => void;
  selectedCameraWaypointId?: string | null;
  onSelectCameraWaypoint?: (id: string | null) => void;
  director?: DirectorProject;
  nativeGltfAsset?: LoadedGltfStageAsset | null;
  nativeGltfSettings?: GltfStageSettings;
  onUpdateNativeGltfSettings?: (patch: Partial<GltfStageSettings>) => void;
  gltfAnimTime?: number;
  onScrubGltfTime?: (time: number) => void;
}

const formatTick = (sec: number): string => {
  const rounded1 = Math.round(sec * 10) / 10;
  return Math.abs(sec - rounded1) < 0.005 ? `${rounded1.toFixed(1)}s` : `${sec.toFixed(2)}s`;
};

export const FooterDock: React.FC<FooterDockProps> = memo(({
  persona,
  activeNode,
  clips,
  activeClipId,
  onSelectClip,
  onAddClip,
  currentTime,
  duration,
  isPlaying,
  isLooping,
  onTogglePlay,
  onStop,
  onToggleLoop,
  onScrubTime,
  onInsertKeyframe,
  onMoveKeyframe,
  activeKeyframeEasing = 'linear',
  hasKeyframeAtPlayhead = false,
  onSetKeyframeEasing,
  hasCopiedPose = false,
  onCopyPose,
  onPastePose,
  onMirrorPose,
  onionSkinEnabled = false,
  onToggleOnionSkin,
  isCollapsed,
  onToggleCollapsed,
  centerOffsetPx = 0,
  isPlayMode = false,
  cameraPath,
  cameraTime = 0,
  isCameraPlaying = false,
  isCameraPreview = false,
  onToggleCameraPlay,
  onStopCameraPlay,
  onScrubCameraTime,
  onToggleCameraPreview,
  selectedCameraWaypointId = null,
  onSelectCameraWaypoint,
  director,
  nativeGltfAsset = null,
  nativeGltfSettings,
  onUpdateNativeGltfSettings,
  gltfAnimTime = 0,
  onScrubGltfTime,
}) => {
  const dockBodyRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const camTrackRef = useRef<HTMLDivElement>(null);
  const gltfTrackRef = useRef<HTMLDivElement>(null);
  const isScrubbingRef = useRef(false);
  const isCamScrubbingRef = useRef(false);
  const isGltfScrubbingRef = useRef(false);
  const draggingKfRef = useRef<{ time: number; startX: number; moved: boolean } | null>(null);
  const [draggingKfTime, setDraggingKfTime] = useState<number | null>(null);
  const prevCollapsedRef = useRef(isCollapsed);
  const prevPersonaRef = useRef<WorkspacePersona>(persona);
  const [hideOffsetPx, setHideOffsetPx] = useState(110);
  const isDirectorActive = Boolean(
    director?.enabled && director.cameras.some((c) => c.path.waypoints.length >= 1)
  );
  const hasRenderCameraDock =
    persona === 'render' &&
    !isPlayMode &&
    (isDirectorActive || Boolean(cameraPath && cameraPath.enabled && cameraPath.waypoints.length >= 2));
  const isDockVisibleMode = (persona === 'animate' && !isPlayMode) || hasRenderCameraDock;
  const [animMode, setAnimMode] = useState<'none' | 'in' | 'out'>(() =>
    isDockVisibleMode && !isCollapsed ? 'in' : 'none'
  );
  const [animKey, setAnimKey] = useState(0);

  useLayoutEffect(() => {
    if (!isDockVisibleMode) {
      prevCollapsedRef.current = isCollapsed;
      prevPersonaRef.current = persona;
      setAnimMode('none');
      return;
    }

    const measure = () => {
      if (dockBodyRef.current) {
        const nextHeight = dockBodyRef.current.offsetHeight;
        if (nextHeight > 0) {
          setHideOffsetPx(nextHeight);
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
  }, [isDockVisibleMode, persona]);

  useLayoutEffect(() => {
    if (!isDockVisibleMode) return;

    const personaChanged = prevPersonaRef.current !== persona;
    const collapsedChanged = prevCollapsedRef.current !== isCollapsed;

    if (collapsedChanged) {
      setAnimMode(isCollapsed ? 'out' : 'in');
      setAnimKey(k => k + 1);
    } else if (personaChanged && !isCollapsed) {
      setAnimMode('in');
      setAnimKey(k => k + 1);
    }

    prevCollapsedRef.current = isCollapsed;
    prevPersonaRef.current = persona;
  }, [isCollapsed, isDockVisibleMode, persona]);

  const keyframeTimes = Array.from(
    new Set((activeNode?.keyframes || []).map(k => k.time))
  ).sort((a, b) => a - b);

  const timeFromClientX = (clientX: number, fineSnap: boolean): number => {
    if (!trackRef.current || duration <= 0) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = ratio * duration;
    if (ratio <= 0.005) return 0;
    if (ratio >= 0.995) return duration;
    const step = fineSnap ? 100 : 20; // 0.01s with Shift, 0.05s default
    return Math.min(duration, Math.round(raw * step) / step);
  };

  const scrubFromClientX = (clientX: number, fineSnap = false) => {
    onScrubTime(timeFromClientX(clientX, fineSnap));
  };

  const sortedCamWaypoints = cameraPath ? sortCameraWaypoints(cameraPath.waypoints) : [];
  const camDuration =
    isDirectorActive && director
      ? Math.max(0.5, director.duration)
      : cameraPath
        ? Math.max(0.25, cameraPath.duration)
        : 6;
  const camProgressPct = Math.min(100, Math.max(0, (cameraTime / camDuration) * 100));

  const scrubCamFromClientX = (clientX: number) => {
    if (!camTrackRef.current || !onScrubCameraTime) return;
    const rect = camTrackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onScrubCameraTime(Math.round(ratio * camDuration * 100) / 100);
  };

  if (!isDockVisibleMode) {
    return null;
  }

  const animClass =
    animMode === 'in'
      ? 'vb-dock-spring-in'
      : animMode === 'out'
        ? 'vb-dock-spring-out'
        : '';

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      className="absolute bottom-2.5 left-1/2 z-20 pointer-events-none max-w-[94vw] transition-transform duration-[480ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] will-change-transform"
      style={{ transform: `translate3d(calc(-50% + ${centerOffsetPx}px), 0, 0)` }}
    >
      <div
        key={animMode !== 'none' ? `dock-anim-${animKey}` : 'dock-static'}
        className={`flex flex-col items-center origin-bottom ${animClass}`}
        style={
          {
            '--dock-hide-y': `${hideOffsetPx}px`,
            ...(animMode === 'none' && isCollapsed
              ? { transform: `translate3d(0, ${hideOffsetPx}px, 0)` }
              : {}),
          } as React.CSSProperties
        }
      >
        <button
          onClick={onToggleCollapsed}
          className={`pointer-events-auto px-2.5 py-0.5 bg-[#181a1f] border border-[#2a2e36] text-zinc-400 hover:text-zinc-100 text-[10px] font-medium flex items-center space-x-1 transition-colors active:scale-95 ${
            isCollapsed ? '' : 'border-b-0'
          }`}
          title="Toggle Dock"
        >
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-[420ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
              isCollapsed ? 'rotate-180' : 'rotate-0'
            }`}
          />
          <span>{isCollapsed ? 'Show Dock' : 'Hide Dock'}</span>
        </button>

        <div
          ref={dockBodyRef}
          aria-hidden={isCollapsed}
          className={`bg-[#181a1f] border border-[#2a2e36] p-2 text-zinc-300 text-xs transition-opacity ${
            persona === 'animate' || hasRenderCameraDock ? 'w-[580px] max-w-[92vw]' : ''
          } ${
            isCollapsed
              ? 'opacity-0 pointer-events-none duration-150 delay-200'
              : 'opacity-100 pointer-events-auto duration-75 delay-0'
          }`}
        >
            {/* ANIMATE TIMELINE */}
            {persona === 'animate' && nativeGltfAsset && !nativeGltfSettings?.showWithVoxels && nativeGltfSettings && onUpdateNativeGltfSettings ? (() => {
              const metas = nativeGltfAsset.animationMetas;
              const activeMeta =
                metas.find((m) => m.index === nativeGltfSettings.activeClipIndex) || null;
              const gltfDur = activeMeta ? Math.max(0.01, activeMeta.duration) : 0;
              const isGltfPlayingNow = Boolean(
                nativeGltfSettings.animPlaying && activeMeta
              );
              const gltfPct =
                gltfDur > 0 ? Math.min(100, Math.max(0, (gltfAnimTime / gltfDur) * 100)) : 0;
              const scrubGltfClientX = (clientX: number) => {
                if (!gltfTrackRef.current || gltfDur <= 0 || !onScrubGltfTime) return;
                const rect = gltfTrackRef.current.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
                onScrubGltfTime(Math.round(ratio * gltfDur * 100) / 100);
              };

              if (metas.length === 0) {
                return (
                  <div className="flex items-center justify-between gap-3 py-1 px-1 text-[11px]">
                    <div className="flex items-center space-x-2 min-w-0">
                      <Film className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="text-zinc-200 font-medium truncate">{nativeGltfAsset.name}</span>
                      <span className="text-zinc-500">— No embedded glTF animations</span>
                    </div>
                  </div>
                );
              }

              return (
                <div className="flex flex-col space-y-2 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-1.5 shrink-0">
                      <button
                        onClick={() => {
                          const willPlay = !isGltfPlayingNow;
                          onUpdateNativeGltfSettings({
                            animPlaying: willPlay,
                            ...(willPlay && nativeGltfSettings.activeClipIndex < 0
                              ? { activeClipIndex: metas[0].index }
                              : {}),
                          });
                          sounds.playClick();
                        }}
                        className={`flex items-center justify-center space-x-1.5 w-[78px] h-7 px-2 font-medium transition border ${
                          isGltfPlayingNow
                            ? 'border-red-500/70 bg-red-950/60 text-red-300 hover:bg-red-900/60'
                            : 'border-emerald-600/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
                        }`}
                      >
                        {isGltfPlayingNow ? (
                          <Pause className="w-3 h-3 fill-current" />
                        ) : (
                          <Play className="w-3 h-3 fill-current" />
                        )}
                        <span>{isGltfPlayingNow ? 'Pause' : 'Play'}</span>
                      </button>

                      <button
                        onClick={() => {
                          onUpdateNativeGltfSettings({ animPlaying: false });
                          onScrubGltfTime?.(0);
                          sounds.playClick();
                        }}
                        className="w-7 h-7 flex items-center justify-center bg-[#121418] border border-[#2a2e36] text-zinc-400 hover:text-white"
                        title="Stop (0.00s)"
                      >
                        <Square className="w-3 h-3 fill-current" />
                      </button>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0 min-w-0">
                      <div className="flex items-center bg-[#121418] border border-[#2a2e36] h-7 pl-2 pr-1 min-w-0">
                        <Film className="w-3 h-3 text-[#4da3ff] mr-1.5 shrink-0" />
                        <select
                          value={nativeGltfSettings.activeClipIndex}
                          onChange={(e) => {
                            const nextIdx = parseInt(e.target.value, 10);
                            onUpdateNativeGltfSettings({
                              activeClipIndex: nextIdx,
                              animPlaying: nextIdx >= 0,
                            });
                            sounds.playClick();
                          }}
                          className="bg-[#121418] text-[11px] text-zinc-200 font-medium outline-none cursor-pointer max-w-[180px] pr-1"
                          title="Embedded glTF Animation Clip"
                        >
                          <option value={-1} className="bg-[#181a1f] text-zinc-400">
                            Bind Pose (Static)
                          </option>
                          {metas.map((clip) => (
                            <option
                              key={clip.index}
                              value={clip.index}
                              className="bg-[#181a1f] text-zinc-200"
                            >
                              {clip.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center bg-[#121418] border border-[#2a2e36] h-7 text-[10px] font-mono">
                        {[0.5, 1, 1.5, 2].map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => {
                              onUpdateNativeGltfSettings({ animSpeed: spd });
                              sounds.playTick();
                            }}
                            className={`px-1.5 h-full transition ${
                              Math.abs((nativeGltfSettings.animSpeed ?? 1) - spd) < 0.05
                                ? 'bg-[#253244] text-[#4da3ff] font-semibold'
                                : 'text-zinc-500 hover:text-zinc-200'
                            }`}
                            title={`Playback speed ${spd}×`}
                          >
                            {spd}×
                          </button>
                        ))}
                      </div>

                      <div className="bg-[#121418] min-w-[96px] px-2 py-1 border border-[#2a2e36] font-mono tabular-nums text-[11px] text-[#4da3ff] font-semibold text-center whitespace-nowrap">
                        {gltfAnimTime.toFixed(2)}s / {gltfDur.toFixed(2)}s
                      </div>
                    </div>
                  </div>

                  {activeMeta && (
                    <div className="relative pt-1 pb-0.5">
                      <div className="flex justify-between text-[9px] text-zinc-500 font-mono tabular-nums mb-1">
                        {[0, 0.25, 0.5, 0.75, 1].map((pct) => (
                          <span key={pct}>{formatTick(gltfDur * pct)}</span>
                        ))}
                      </div>
                      <div
                        ref={gltfTrackRef}
                        className="relative h-5 bg-[#121418] border border-[#2a2e36] cursor-pointer flex items-center touch-none"
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          isGltfScrubbingRef.current = true;
                          scrubGltfClientX(e.clientX);
                        }}
                        onPointerMove={(e) => {
                          if (!isGltfScrubbingRef.current) return;
                          scrubGltfClientX(e.clientX);
                        }}
                        onPointerUp={(e) => {
                          if (isGltfScrubbingRef.current) {
                            isGltfScrubbingRef.current = false;
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                          }
                        }}
                        onPointerCancel={() => {
                          isGltfScrubbingRef.current = false;
                        }}
                      >
                        <div
                          className="absolute left-0 top-0 bottom-0 bg-[#4da3ff]/20 pointer-events-none"
                          style={{ width: `${gltfPct}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 w-[2px] bg-white -translate-x-1/2 pointer-events-none z-20"
                          style={{ left: `${gltfPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })() : persona === 'animate' && (
              <div className="flex flex-col space-y-2 w-full">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      onClick={onTogglePlay}
                      className={`flex items-center justify-center space-x-1.5 w-[78px] h-7 px-2 font-medium transition border ${
                        isPlaying
                          ? 'border-red-500/70 bg-red-950/60 text-red-300 hover:bg-red-900/60'
                          : 'border-emerald-600/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
                      }`}
                    >
                      {isPlaying ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <button
                      onClick={onStop}
                      className="w-7 h-7 flex items-center justify-center bg-[#121418] border border-[#2a2e36] text-zinc-400 hover:text-white"
                      title="Stop (0.00s)"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>

                    <button
                      onClick={onToggleLoop}
                      className={`w-7 h-7 flex items-center justify-center border transition ${
                        isLooping
                          ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-200'
                      }`}
                      title="Loop"
                    >
                      <Repeat className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <div className="flex items-center">
                      <div className="flex items-center bg-[#121418] border border-[#2a2e36] h-7 pl-2 pr-1">
                        <Film className="w-3 h-3 text-zinc-500 mr-1.5 shrink-0" />
                        <select
                          value={activeClipId}
                          onChange={(e) => onSelectClip(e.target.value)}
                          className="bg-[#121418] text-[11px] text-zinc-200 font-medium outline-none cursor-pointer max-w-[144px] pr-1"
                          title="Active Animation Clip"
                        >
                          {clips.map(clip => (
                            <option key={clip.id} value={clip.id} className="bg-[#181a1f] text-zinc-200">
                              {clip.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        onClick={onAddClip}
                        className="h-7 w-7 flex items-center justify-center bg-[#121418] border border-l-0 border-[#2a2e36] hover:border-[#3c424e] text-zinc-400 hover:text-white transition"
                        title="New Animation Clip"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="bg-[#121418] min-w-[96px] px-2 py-1 border border-[#2a2e36] font-mono tabular-nums text-[11px] text-[#4da3ff] font-semibold text-center whitespace-nowrap">
                      {currentTime.toFixed(2)}s / {duration.toFixed(2)}s
                    </div>

                    <button
                      onClick={onInsertKeyframe}
                      className="flex items-center space-x-1 px-2.5 py-1 bg-[#253244] hover:bg-[#2e3e54] text-zinc-100 border border-[#3b5272] text-[11px] font-medium transition"
                      title="Insert or update keyframe at current time"
                    >
                      <Key className="w-3 h-3 text-[#4da3ff]" />
                      <span>Key</span>
                    </button>
                  </div>
                </div>

                {/* VE-1 Animation Pro Strip: Keyframe Easing, Copy/Paste Pose & Mirror Pose L<->R */}
                {(onSetKeyframeEasing || onCopyPose || onMirrorPose) && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#232730] text-[10px]">
                    <div className="flex items-center space-x-1">
                      <span className="text-[9px] uppercase tracking-wider text-zinc-500 font-semibold mr-0.5">
                        Ease
                      </span>
                      {KEYFRAME_EASING_OPTIONS.map(opt => {
                        const isActive = activeKeyframeEasing === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onSetKeyframeEasing?.(opt.id);
                              sounds.playTick();
                            }}
                            disabled={!hasKeyframeAtPlayhead}
                            title={
                              hasKeyframeAtPlayhead
                                ? `Set keyframe easing to ${opt.label}`
                                : 'Move playhead onto a keyframe to set its easing curve'
                            }
                            className={`px-1.5 py-0.5 font-mono text-[9px] border transition ${
                              !hasKeyframeAtPlayhead
                                ? 'bg-[#121418] border-[#232730] text-zinc-600 cursor-not-allowed'
                                : isActive
                                  ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff] font-semibold'
                                  : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-100'
                            }`}
                          >
                            {opt.short}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center space-x-1">
                      {onCopyPose && (
                        <button
                          type="button"
                          onClick={() => {
                            onCopyPose();
                            sounds.playClick();
                          }}
                          className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#121418] hover:bg-[#1f2229] border border-[#2a2e36] text-zinc-300 hover:text-white transition"
                          title="Copy full rig pose at playhead"
                        >
                          <Copy className="w-2.5 h-2.5 text-zinc-400" />
                          <span>Copy Pose</span>
                        </button>
                      )}
                      {onPastePose && (
                        <button
                          type="button"
                          disabled={!hasCopiedPose}
                          onClick={() => {
                            onPastePose();
                            sounds.playClick();
                          }}
                          className={`flex items-center space-x-1 px-1.5 py-0.5 border transition ${
                            hasCopiedPose
                              ? 'bg-[#121418] hover:bg-[#1f2229] border-[#2a2e36] text-zinc-200 hover:text-white'
                              : 'bg-[#121418] border-[#232730] text-zinc-600 cursor-not-allowed'
                          }`}
                          title="Paste copied pose as keyframes at playhead"
                        >
                          <ClipboardPaste className="w-2.5 h-2.5" />
                          <span>Paste</span>
                        </button>
                      )}
                      {onMirrorPose && (
                        <button
                          type="button"
                          onClick={() => {
                            onMirrorPose();
                            sounds.playClick();
                          }}
                          className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-zinc-200 hover:text-[#4da3ff] transition"
                          title="Mirror Left <-> Right rig pose across X at playhead"
                        >
                          <FlipHorizontal2 className="w-2.5 h-2.5 text-[#4da3ff]" />
                          <span>Mirror L↔R</span>
                        </button>
                      )}
                      {onToggleOnionSkin && (
                        <button
                          type="button"
                          onClick={() => {
                            onToggleOnionSkin();
                            sounds.playClick();
                          }}
                          className={`flex items-center space-x-1 px-1.5 py-0.5 border transition ${
                            onionSkinEnabled
                              ? 'bg-[#253244] border-[#4da3ff] text-sky-300 font-semibold'
                              : 'bg-[#121418] hover:bg-[#1f2229] border-[#2a2e36] text-zinc-400 hover:text-zinc-100'
                          }`}
                          title="Toggle Onion Skinning (ghost prev/next keyframe poses)"
                        >
                          <Layers className="w-2.5 h-2.5" />
                          <span>Onion</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="relative pt-2 pb-0.5">
                  <div className="flex justify-between text-[9px] text-zinc-500 font-mono tabular-nums mb-1">
                    {[0, 0.25, 0.5, 0.75, 1].map((pct) => (
                      <span key={pct}>{formatTick(duration * pct)}</span>
                    ))}
                  </div>

                  <div
                    ref={trackRef}
                    className="relative h-5 bg-[#121418] border border-[#2a2e36] cursor-pointer flex items-center touch-none"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      isScrubbingRef.current = true;
                      scrubFromClientX(e.clientX, e.shiftKey);
                    }}
                    onPointerMove={(e) => {
                      if (draggingKfRef.current) {
                        const drag = draggingKfRef.current;
                        if (!drag.moved && Math.abs(e.clientX - drag.startX) < 3) return;
                        drag.moved = true;
                        const target = timeFromClientX(e.clientX, e.shiftKey);
                        const resolved = onMoveKeyframe(drag.time, target);
                        drag.time = resolved;
                        setDraggingKfTime(resolved);
                        return;
                      }
                      if (!isScrubbingRef.current) return;
                      scrubFromClientX(e.clientX, e.shiftKey);
                    }}
                    onPointerUp={(e) => {
                      if (draggingKfRef.current) {
                        const moved = draggingKfRef.current.moved;
                        draggingKfRef.current = null;
                        setDraggingKfTime(null);
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                        if (moved) sounds.playTick();
                        return;
                      }
                      if (isScrubbingRef.current) {
                        isScrubbingRef.current = false;
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                      }
                    }}
                    onPointerCancel={() => {
                      draggingKfRef.current = null;
                      setDraggingKfTime(null);
                      isScrubbingRef.current = false;
                    }}
                  >
                    <div
                      className="absolute left-0 top-0 bottom-0 bg-[#4da3ff]/15 pointer-events-none"
                      style={{ width: `${progressPct}%` }}
                    />

                    {draggingKfTime !== null && (
                      <div
                        className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 bg-[#121418] border border-[#4da3ff] text-[#4da3ff] font-mono text-[10px] font-semibold pointer-events-none z-30 whitespace-nowrap shadow"
                        style={{
                          left: `${duration > 0 ? Math.min(100, Math.max(0, (draggingKfTime / duration) * 100)) : 0}%`,
                        }}
                      >
                        {draggingKfTime.toFixed(2)}s
                      </div>
                    )}

                    {keyframeTimes
                      .filter(t => t >= 0 && t <= duration + 0.001)
                      .map((t) => {
                        const isDraggingThis =
                          draggingKfTime !== null && Math.abs(draggingKfTime - t) < 0.006;
                        const isAtPlayhead = !isPlaying && Math.abs(currentTime - t) < 0.025;
                        return (
                          <button
                            key={t}
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              trackRef.current?.setPointerCapture(e.pointerId);
                              draggingKfRef.current = { time: t, startX: e.clientX, moved: false };
                              setDraggingKfTime(t);
                              onScrubTime(t);
                            }}
                            title={`Keyframe at ${t.toFixed(2)}s — Drag to move (Hold Shift for 0.01s snap)`}
                            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 z-10 cursor-ew-resize transition-colors ${
                              isDraggingThis
                                ? 'bg-amber-300 ring-2 ring-[#4da3ff] scale-110 z-20'
                                : isAtPlayhead
                                  ? 'bg-white ring-1 ring-[#4da3ff]'
                                  : 'bg-[#4da3ff] hover:bg-white'
                            }`}
                            style={{ left: `${duration > 0 ? Math.min(100, (t / duration) * 100) : 0}%` }}
                          />
                        );
                      })}

                    <div
                      className="absolute top-0 bottom-0 w-[2px] bg-white -translate-x-1/2 pointer-events-none z-20"
                      style={{ left: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* CAM-1 Synchronized Camera Path Keyframe Track */}
                {cameraPath && sortedCamWaypoints.length > 0 && onScrubCameraTime && (
                  <div className="pt-1 border-t border-[#232730] space-y-1">
                    <div className="flex items-center justify-between text-[9px]">
                      <div className="flex items-center space-x-1.5">
                        <Video className="w-2.5 h-2.5 text-emerald-400" />
                        <span className="uppercase tracking-wider text-zinc-400 font-semibold">
                          Cam Path
                        </span>
                        <span className="font-mono tabular-nums text-zinc-500">
                          {cameraTime.toFixed(2)}s / {camDuration.toFixed(1)}s
                        </span>
                      </div>
                      <div className="flex items-center space-x-1">
                        {onToggleCameraPlay && (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleCameraPlay();
                              sounds.playClick();
                            }}
                            className={`px-1.5 py-0.5 border text-[9px] font-medium transition ${
                              isCameraPlaying
                                ? 'bg-red-950/60 border-red-500/60 text-red-200'
                                : 'bg-[#121418] border-[#2a2e36] text-zinc-300 hover:text-white'
                            }`}
                          >
                            {isCameraPlaying ? 'Pause Cam' : 'Play Cam'}
                          </button>
                        )}
                        {onToggleCameraPreview && sortedCamWaypoints.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleCameraPreview();
                              sounds.playClick();
                            }}
                            className={`px-1.5 py-0.5 border text-[9px] font-medium flex items-center space-x-1 transition ${
                              isCameraPreview
                                ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                                : 'bg-[#121418] border-[#2a2e36] text-zinc-300 hover:text-white'
                            }`}
                          >
                            <Eye className="w-2.5 h-2.5" />
                            <span>Cam View</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      ref={camTrackRef}
                      className="relative h-3.5 bg-[#101216] border border-[#2a2e36] cursor-pointer touch-none"
                      onPointerDown={(e) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        isCamScrubbingRef.current = true;
                        scrubCamFromClientX(e.clientX);
                      }}
                      onPointerMove={(e) => {
                        if (!isCamScrubbingRef.current) return;
                        scrubCamFromClientX(e.clientX);
                      }}
                      onPointerUp={(e) => {
                        isCamScrubbingRef.current = false;
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                      }}
                      onPointerCancel={() => {
                        isCamScrubbingRef.current = false;
                      }}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-emerald-500/15 pointer-events-none"
                        style={{ width: `${camProgressPct}%` }}
                      />
                      {sortedCamWaypoints.map((wp, idx) => {
                        const pct = Math.min(100, Math.max(0, (wp.time / camDuration) * 100));
                        const isSel = wp.id === selectedCameraWaypointId;
                        return (
                          <button
                            key={wp.id}
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectCameraWaypoint?.(wp.id);
                              onScrubCameraTime(wp.time);
                              sounds.playTick();
                            }}
                            title={`Cam #${idx + 1} (${wp.time.toFixed(2)}s)`}
                            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rotate-45 z-10 transition-colors ${
                              isSel
                                ? 'bg-amber-300 ring-1 ring-white scale-110'
                                : 'bg-emerald-400 hover:bg-white'
                            }`}
                            style={{ left: `${pct}%` }}
                          />
                        );
                      })}
                      <div
                        className="absolute inset-y-0 w-[2px] bg-emerald-300 -translate-x-1/2 pointer-events-none z-20"
                        style={{ left: `${camProgressPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* RENDER CAMERA FLYTHROUGH DOCK */}
            {hasRenderCameraDock && cameraPath && onScrubCameraTime && (
              <div className="flex flex-col space-y-2 w-full">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5 shrink-0">
                    {onToggleCameraPlay && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleCameraPlay();
                          sounds.playClick();
                        }}
                        className={`flex items-center justify-center space-x-1.5 w-[78px] h-7 px-2 font-medium transition border ${
                          isCameraPlaying
                            ? 'border-red-500/70 bg-red-950/60 text-red-300 hover:bg-red-900/60'
                            : 'border-emerald-600/70 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
                        }`}
                      >
                        {isCameraPlaying ? (
                          <Pause className="w-3 h-3 fill-current" />
                        ) : (
                          <Play className="w-3 h-3 fill-current" />
                        )}
                        <span>{isCameraPlaying ? 'Pause' : 'Play'}</span>
                      </button>
                    )}

                    {onStopCameraPlay && (
                      <button
                        type="button"
                        onClick={() => {
                          onStopCameraPlay();
                          sounds.playClick();
                        }}
                        className="w-7 h-7 flex items-center justify-center bg-[#121418] border border-[#2a2e36] text-zinc-400 hover:text-white"
                        title="Stop Camera (0.00s)"
                      >
                        <Square className="w-3 h-3 fill-current" />
                      </button>
                    )}

                    {onToggleCameraPreview && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleCameraPreview();
                          sounds.playClick();
                        }}
                        className={`h-7 px-2.5 flex items-center space-x-1.5 border text-[11px] font-medium transition ${
                          isCameraPreview
                            ? 'bg-emerald-950/60 border-emerald-500/70 text-emerald-200'
                            : 'bg-[#253244] border-[#3b5272] text-zinc-100 hover:bg-[#2d3d52]'
                        }`}
                        title="Preview directly through the animated 3D camera"
                      >
                        <Eye className="w-3 h-3" />
                        <span>{isCameraPreview ? 'Exit Cam View' : 'Cam View'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <span className="text-[10px] text-zinc-400 font-medium hidden sm:inline">
                      {isDirectorActive && director
                        ? `Director Cut (${director.cuts.length} shots · ${director.cameras.length} cams)`
                        : `Camera Flythrough (${sortedCamWaypoints.length} pts)`}
                    </span>
                    <div className="bg-[#121418] min-w-[96px] px-2 py-1 border border-[#2a2e36] font-mono tabular-nums text-[11px] text-emerald-300 font-semibold text-center whitespace-nowrap">
                      {cameraTime.toFixed(2)}s / {camDuration.toFixed(2)}s
                    </div>
                  </div>
                </div>

                <div
                  ref={camTrackRef}
                  className="relative h-6 bg-[#121418] border border-[#2a2e36] cursor-pointer flex items-center touch-none overflow-hidden"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    isCamScrubbingRef.current = true;
                    scrubCamFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (!isCamScrubbingRef.current) return;
                    scrubCamFromClientX(e.clientX);
                  }}
                  onPointerUp={(e) => {
                    isCamScrubbingRef.current = false;
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  onPointerCancel={() => {
                    isCamScrubbingRef.current = false;
                  }}
                >
                  {isDirectorActive && director ? (
                    <>
                      {director.cuts.map((clip) => {
                        const cam = director.cameras.find((c) => c.id === clip.cameraId);
                        const leftPct = (clip.startTime / camDuration) * 100;
                        const widthPct = Math.max(2, ((clip.endTime - clip.startTime) / camDuration) * 100);
                        return (
                          <div
                            key={clip.id}
                            className="absolute top-0 bottom-0 border-r border-[#0a0c10] px-1 flex items-center overflow-hidden pointer-events-none"
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                              backgroundColor: `${cam?.color || '#4da3ff'}2b`,
                              borderTop: `2px solid ${cam?.color || '#4da3ff'}`,
                            }}
                          >
                            <span className="text-[9px] font-mono text-zinc-100 truncate">
                              {cam?.name || 'Cam'}
                            </span>
                          </div>
                        );
                      })}
                      {director.atmosphereKeyframes.map((ak) => {
                        const pct = Math.min(100, Math.max(0, (ak.time / camDuration) * 100));
                        return (
                          <span
                            key={ak.id}
                            className="absolute bottom-0.5 w-1.5 h-1.5 rotate-45 bg-amber-400 -translate-x-1/2 pointer-events-none z-10"
                            style={{ left: `${pct}%` }}
                          />
                        );
                      })}
                      {director.timeRemapKeyframes.map((tk) => {
                        const pct = Math.min(100, Math.max(0, (tk.time / camDuration) * 100));
                        return (
                          <span
                            key={tk.id}
                            className="absolute top-0.5 w-1.5 h-1.5 bg-emerald-400 -translate-x-1/2 pointer-events-none z-10"
                            style={{ left: `${pct}%` }}
                          />
                        );
                      })}
                    </>
                  ) : (
                    <>
                      <div
                        className="absolute left-0 top-0 bottom-0 bg-emerald-500/15 pointer-events-none"
                        style={{ width: `${camProgressPct}%` }}
                      />
                      {sortedCamWaypoints.map((wp, idx) => {
                        const pct = Math.min(100, Math.max(0, (wp.time / camDuration) * 100));
                        const isSel = wp.id === selectedCameraWaypointId;
                        return (
                          <button
                            key={wp.id}
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectCameraWaypoint?.(wp.id);
                              onScrubCameraTime(wp.time);
                              sounds.playTick();
                            }}
                            title={`Cam #${idx + 1} (${wp.time.toFixed(2)}s)`}
                            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 z-10 transition-colors ${
                              isSel
                                ? 'bg-amber-300 ring-1 ring-white scale-110'
                                : 'bg-emerald-400 hover:bg-white'
                            }`}
                            style={{ left: `${pct}%` }}
                          />
                        );
                      })}
                    </>
                  )}
                  <div
                    className="absolute top-0 bottom-0 w-[2px] bg-white -translate-x-1/2 pointer-events-none z-20"
                    style={{ left: `${camProgressPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>
      </div>
    </div>
  );
});
