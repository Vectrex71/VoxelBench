/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AnimationClip,
  CameraExportConfig,
  CameraExportEngine,
  CameraExportFormat,
  CameraExportProgress,
  CameraExportResolution,
  CameraPath,
  CameraWaypoint,
  DirectorProject,
  RenderSettings,
} from '../types/voxel';
import {
  Camera,
  Clapperboard,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Route,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { SpeedCurveEditor } from './SpeedCurveEditor';
import { DirectorPanel } from './DirectorPanel';
import { sortCameraWaypoints, StarterCameraPreset } from '../utils/cameraPath';
import { getCameraExportDimensions } from '../utils/cameraVideoExport';
import { sounds } from '../utils/audio';

interface CameraPathPanelProps {
  cameraPath: CameraPath;
  onChangeCameraPath: (updater: (prev: CameraPath) => CameraPath) => void;
  cameraTime: number;
  onScrubCameraTime: (t: number) => void;
  isCameraPlaying: boolean;
  onToggleCameraPlay: () => void;
  onStopCameraPlay: () => void;
  isCameraPreview: boolean;
  onToggleCameraPreview: () => void;
  selectedWaypointId: string | null;
  selectedHandleType: 'position' | 'target';
  onSelectWaypoint: (id: string | null, handle?: 'position' | 'target') => void;
  onCaptureWaypointFromView: () => void;
  onUpdateWaypointFromView: (id: string) => void;
  onJumpToWaypoint: (id: string) => void;
  onGenerateStarterPath: (preset: StarterCameraPreset) => void;
  clips: AnimationClip[];
  exportConfig: CameraExportConfig;
  onChangeExportConfig: (updates: Partial<CameraExportConfig>) => void;
  exportProgress: CameraExportProgress | null;
  onStartExport: () => void;
  onCancelExport: () => void;
  // DIR-1: Multi-Camera Director
  director?: DirectorProject;
  onChangeDirector?: (updater: (prev: DirectorProject) => DirectorProject) => void;
  onSelectDirectorCamera?: (camId: string) => void;
  onAddDirectorCamera?: () => void;
  onDeleteDirectorCamera?: (camId: string) => void;
  onGenerateAutoFilm?: () => void;
  renderSettings?: RenderSettings;
}

export const CameraPathPanel: React.FC<CameraPathPanelProps> = ({
  cameraPath,
  onChangeCameraPath,
  cameraTime,
  onScrubCameraTime,
  isCameraPlaying,
  onToggleCameraPlay,
  onStopCameraPlay,
  isCameraPreview,
  onToggleCameraPreview,
  selectedWaypointId,
  selectedHandleType,
  onSelectWaypoint,
  onCaptureWaypointFromView,
  onUpdateWaypointFromView,
  onJumpToWaypoint,
  onGenerateStarterPath,
  clips,
  exportConfig,
  onChangeExportConfig,
  exportProgress,
  onStartExport,
  onCancelExport,
  director,
  onChangeDirector,
  onSelectDirectorCamera,
  onAddDirectorCamera,
  onDeleteDirectorCamera,
  onGenerateAutoFilm,
  renderSettings,
}) => {
  const [panelTab, setPanelTab] = useState<'path' | 'director'>('path');

  const sortedWaypoints = useMemo(
    () => sortCameraWaypoints(cameraPath.waypoints),
    [cameraPath.waypoints]
  );

  const selectedWaypoint = useMemo(
    () => sortedWaypoints.find((w) => w.id === selectedWaypointId) || null,
    [sortedWaypoints, selectedWaypointId]
  );

  const exportDims = useMemo(
    () => getCameraExportDimensions(exportConfig.resolution, exportConfig.format),
    [exportConfig.resolution, exportConfig.format]
  );

  const isDirectorActive = Boolean(director?.enabled);
  const effectiveDuration = isDirectorActive && director ? director.duration : cameraPath.duration;
  const effectiveFps = exportConfig.format === 'gif' ? Math.min(exportConfig.fps, 24) : exportConfig.fps;
  const totalExportFrames = Math.max(2, Math.round(effectiveDuration * effectiveFps));
  const isExporting = Boolean(exportProgress?.active);

  const updateSelectedWaypoint = (updates: Partial<CameraWaypoint>) => {
    if (!selectedWaypoint) return;
    onChangeCameraPath((prev) => ({
      ...prev,
      waypoints: prev.waypoints.map((w) =>
        w.id === selectedWaypoint.id ? { ...w, ...updates } : w
      ),
    }));
  };

  const deleteWaypoint = (id: string) => {
    onChangeCameraPath((prev) => {
      const remaining = prev.waypoints.filter((w) => w.id !== id);
      return {
        ...prev,
        waypoints: remaining,
        enabled: remaining.length > 0 ? prev.enabled : false,
      };
    });
    if (selectedWaypointId === id) {
      onSelectWaypoint(null);
    }
    sounds.playClick();
  };

  const hasDirectorCameras = Boolean(
    director && director.cameras.some((c) => c.path.waypoints.length >= 1)
  );
  const canPlayOrExport = isDirectorActive ? hasDirectorCameras : sortedWaypoints.length >= 2;
  const progressPct =
    cameraPath.duration > 0
      ? Math.min(100, Math.max(0, (cameraTime / cameraPath.duration) * 100))
      : 0;

  return (
    <div className="pt-2.5 mt-1 border-t border-[#2a2e36] space-y-2.5">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1.5">
          {panelTab === 'director' ? (
            <Clapperboard className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Route className="w-3.5 h-3.5 text-[#4da3ff]" />
          )}
          <span>{panelTab === 'director' ? 'Movie Director' : '3D Camera Path'}</span>
        </span>
        <div className="flex items-center space-x-1">
          <button
            type="button"
            onClick={() => {
              onChangeCameraPath((prev) => ({ ...prev, enabled: !prev.enabled }));
              sounds.playClick();
            }}
            className={`px-1.5 py-0.5 text-[10px] border flex items-center space-x-1 transition cursor-pointer ${
              cameraPath.enabled
                ? 'bg-[#253244] border-[#4da3ff] text-sky-200'
                : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-200'
            }`}
            title="Show or hide 3D spline path & camera frustum in viewport"
          >
            {cameraPath.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>Path</span>
          </button>
          <button
            type="button"
            disabled={!canPlayOrExport}
            onClick={() => {
              onToggleCameraPreview();
              sounds.playClick();
            }}
            className={`px-1.5 py-0.5 text-[10px] border flex items-center space-x-1 transition ${
              !canPlayOrExport
                ? 'bg-[#121418] border-[#232730] text-zinc-600 cursor-not-allowed'
                : isCameraPreview
                  ? 'bg-[#253244] border-[#4da3ff] text-white font-semibold cursor-pointer'
                  : 'bg-[#121418] border-[#2a2e36] text-zinc-300 hover:border-[#4da3ff] hover:text-white cursor-pointer'
            }`}
            title="Look directly through the moving path or director camera"
          >
            <Camera className="w-3 h-3 text-[#4da3ff]" />
            <span>Cam View</span>
          </button>
        </div>
      </div>

      {/* DIR-1: Mode Tabs — Single Camera Path vs Multi-Camera Director */}
      {director && onChangeDirector && (
        <div className="grid grid-cols-2 bg-[#0e1014] border border-[#2a2e36] text-[10px]">
          <button
            type="button"
            onClick={() => {
              setPanelTab('path');
              sounds.playTick();
            }}
            className={`py-1 border-r border-[#2a2e36] flex items-center justify-center space-x-1 transition cursor-pointer ${
              panelTab === 'path'
                ? 'bg-[#253244] text-white font-semibold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Route className="w-3 h-3 text-[#4da3ff]" />
            <span>Camera Path</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPanelTab('director');
              sounds.playTick();
            }}
            className={`py-1 flex items-center justify-center space-x-1 transition cursor-pointer ${
              panelTab === 'director'
                ? 'bg-[#253244] text-amber-200 font-semibold'
                : isDirectorActive
                  ? 'text-amber-300 hover:text-amber-100'
                  : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Clapperboard className="w-3 h-3 text-amber-400" />
            <span>Director{isDirectorActive ? ' · ON' : ''}</span>
          </button>
        </div>
      )}

      {panelTab === 'director' &&
      director &&
      onChangeDirector &&
      onSelectDirectorCamera &&
      onAddDirectorCamera &&
      onDeleteDirectorCamera &&
      onGenerateAutoFilm &&
      renderSettings ? (
        <DirectorPanel
          director={director}
          onChangeDirector={onChangeDirector}
          movieTime={cameraTime}
          onScrubMovieTime={onScrubCameraTime}
          onSelectCamera={(camId) => {
            onSelectDirectorCamera(camId);
          }}
          onAddCamera={onAddDirectorCamera}
          onDeleteCamera={onDeleteDirectorCamera}
          onGenerateAutoFilm={onGenerateAutoFilm}
          renderSettings={renderSettings}
        />
      ) : (
      <>
      {/* Active Camera Switcher Strip when multiple Director cameras exist */}
      {director && director.cameras.length > 1 && onSelectDirectorCamera && (
        <div className="flex items-center gap-1 flex-wrap bg-[#121418] border border-[#2a2e36] p-1">
          {director.cameras.map((cam) => {
            const active = cam.id === director.activeCameraId;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => {
                  onSelectDirectorCamera(cam.id);
                  sounds.playTick();
                }}
                className={`px-1.5 py-0.5 text-[9px] font-mono border flex items-center space-x-1 transition cursor-pointer ${
                  active
                    ? 'bg-[#253244] border-[#4da3ff] text-white font-semibold'
                    : 'bg-[#0e1014] border-[#262b36] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span className="w-1.5 h-1.5 shrink-0" style={{ backgroundColor: cam.color }} />
                <span>{cam.name}</span>
              </button>
            );
          })}
          {onAddDirectorCamera && (
            <button
              type="button"
              onClick={onAddDirectorCamera}
              className="px-1.5 py-0.5 text-[9px] bg-[#0e1014] hover:bg-[#1e2430] border border-[#262b36] text-zinc-400 hover:text-white transition cursor-pointer"
              title="Add new camera track"
            >
              +
            </button>
          )}
        </div>
      )}

      {/* Quick Starter Presets + Capture Keyframe */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-3 gap-1 text-[10px]">
          {(
            [
              { id: 'orbit', label: 'Orbit Loop' },
              { id: 'dolly', label: 'Hero Dolly' },
              { id: 'flyover', label: 'Flyover' },
            ] as { id: StarterCameraPreset; label: string }[]
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onGenerateStarterPath(p.id);
                sounds.playClick();
              }}
              className="py-1 px-1.5 bg-[#121418] hover:bg-[#1f2633] border border-[#2a2e36] hover:border-[#4da3ff] text-zinc-300 hover:text-white transition whitespace-nowrap cursor-pointer"
              title={`Generate ready-to-play ${p.label} camera path around scene`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onCaptureWaypointFromView();
            sounds.playClick();
          }}
          className="w-full py-1.5 px-2 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] text-[11px] font-medium text-white flex items-center justify-center space-x-1.5 transition cursor-pointer"
          title="Add a new camera keyframe from your current viewport camera angle at the current scrub time"
        >
          <Plus className="w-3.5 h-3.5 text-[#4da3ff]" />
          <span>Add Keyframe from Current View</span>
        </button>
      </div>

      {/* Timeline Playback & Duration */}
      {sortedWaypoints.length > 0 && (
        <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center space-x-1">
              <button
                type="button"
                disabled={!canPlayOrExport}
                onClick={() => {
                  onToggleCameraPlay();
                  sounds.playClick();
                }}
                className={`h-6 px-2 border text-[10px] font-medium flex items-center space-x-1 transition ${
                  !canPlayOrExport
                    ? 'bg-[#181a1f] border-[#232730] text-zinc-600 cursor-not-allowed'
                    : isCameraPlaying
                      ? 'bg-red-950/70 border-red-500/70 text-red-200 cursor-pointer'
                      : 'bg-emerald-950/70 border-emerald-600/70 text-emerald-200 hover:bg-emerald-900/70 cursor-pointer'
                }`}
              >
                {isCameraPlaying ? (
                  <Pause className="w-2.5 h-2.5 fill-current" />
                ) : (
                  <Play className="w-2.5 h-2.5 fill-current" />
                )}
                <span>{isCameraPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onStopCameraPlay();
                  sounds.playClick();
                }}
                className="w-6 h-6 bg-[#181a1f] border border-[#2a2e36] text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
                title="Reset playhead to 0.00s"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onChangeCameraPath((prev) => ({ ...prev, closed: !prev.closed }));
                  sounds.playClick();
                }}
                className={`h-6 px-1.5 border text-[10px] flex items-center space-x-1 transition cursor-pointer ${
                  cameraPath.closed
                    ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                    : 'bg-[#181a1f] border-[#2a2e36] text-zinc-500 hover:text-zinc-200'
                }`}
                title="Smoothly loop spline from last keyframe back to first"
              >
                <Repeat className="w-2.5 h-2.5" />
                <span>Loop</span>
              </button>
            </div>

            <span className="font-mono tabular-nums text-[10px] text-[#4da3ff]">
              {cameraTime.toFixed(2)}s / {cameraPath.duration.toFixed(1)}s
            </span>
          </div>

          {/* Scrub track with diamond keyframe markers */}
          <div className="space-y-1">
            <div className="relative h-5 flex items-center">
              <div className="absolute inset-x-0 h-1.5 bg-[#0a0c10] border border-[#262b36]">
                <div
                  className="h-full bg-[#4da3ff]/40"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {sortedWaypoints.map((wp) => {
                const leftPct =
                  cameraPath.duration > 0
                    ? Math.min(100, Math.max(0, (wp.time / cameraPath.duration) * 100))
                    : 0;
                const isSel = wp.id === selectedWaypointId;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectWaypoint(wp.id);
                      onScrubCameraTime(wp.time);
                      sounds.playTick();
                    }}
                    title={`Camera Keyframe at ${wp.time.toFixed(2)}s`}
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 z-10 cursor-pointer transition-transform ${
                      isSel
                        ? 'bg-amber-400 ring-1 ring-white scale-110'
                        : 'bg-[#4da3ff] hover:bg-white'
                    }`}
                    style={{ left: `${leftPct}%` }}
                  />
                );
              })}
              <input
                type="range"
                min={0}
                max={cameraPath.duration}
                step={0.02}
                value={Math.min(cameraPath.duration, cameraTime)}
                onChange={(e) => onScrubCameraTime(parseFloat(e.target.value))}
                className="relative w-full opacity-0 h-5 cursor-pointer z-20"
                aria-label="Scrub camera path time"
              />
              {/* Playhead needle */}
              <div
                className="absolute top-0.5 bottom-0.5 w-[2px] bg-white -translate-x-1/2 pointer-events-none z-10"
                style={{ left: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-500">Path Duration</span>
              <div className="flex items-center space-x-1">
                {[4, 6, 10, 15].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      onChangeCameraPath((prev) => {
                        const scale = prev.duration > 0 ? sec / prev.duration : 1;
                        return {
                          ...prev,
                          duration: sec,
                          waypoints: prev.waypoints.map((w) => ({
                            ...w,
                            time: Math.round(w.time * scale * 100) / 100,
                          })),
                        };
                      });
                      sounds.playTick();
                    }}
                    className={`px-1 py-0 font-mono text-[9px] border transition cursor-pointer ${
                      Math.abs(cameraPath.duration - sec) < 0.05
                        ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                        : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Waypoint List */}
          <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5 border-t border-[#232730] pt-1.5">
            {sortedWaypoints.map((wp, idx) => {
              const isSel = wp.id === selectedWaypointId;
              return (
                <div
                  key={wp.id}
                  onClick={() => {
                    onSelectWaypoint(wp.id);
                    onScrubCameraTime(wp.time);
                    sounds.playTick();
                  }}
                  className={`flex items-center justify-between px-1.5 py-1 border text-[10px] cursor-pointer transition ${
                    isSel
                      ? 'bg-[#202c3d] border-[#4da3ff] text-white'
                      : 'bg-[#161920] border-[#242934] text-zinc-300 hover:border-[#3c4354]'
                  }`}
                >
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <span className="font-mono tabular-nums text-[9px] text-[#4da3ff] w-4 shrink-0">
                      #{idx + 1}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {wp.time.toFixed(2)}s
                    </span>
                    <span className="text-zinc-500">·</span>
                    <span className="font-mono tabular-nums text-[9px] text-zinc-400">
                      {Math.round(wp.fov)}°
                    </span>
                    {Math.abs(wp.roll) >= 1 && (
                      <span className="font-mono tabular-nums text-[9px] text-amber-300">
                        {wp.roll > 0 ? `+${Math.round(wp.roll)}°` : `${Math.round(wp.roll)}°`}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectWaypoint(wp.id);
                        onJumpToWaypoint(wp.id);
                        sounds.playClick();
                      }}
                      className="px-1 py-0.5 text-[9px] bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] text-zinc-300 hover:text-white transition cursor-pointer"
                      title="Move viewport camera to this keyframe"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteWaypoint(wp.id);
                      }}
                      className="p-0.5 text-zinc-500 hover:text-red-400 transition cursor-pointer"
                      title="Delete camera keyframe"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Waypoint Inspector + Speed Curve Editor */}
      {selectedWaypoint && (
        <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-semibold text-zinc-200">
              Keyframe #{sortedWaypoints.findIndex((w) => w.id === selectedWaypoint.id) + 1} Settings
            </span>
            <button
              type="button"
              onClick={() => {
                onUpdateWaypointFromView(selectedWaypoint.id);
                sounds.playClick();
              }}
              className="px-1.5 py-0.5 bg-[#1f2633] hover:bg-[#253244] border border-[#3b5272] text-[9px] font-medium text-sky-200 flex items-center space-x-1 transition cursor-pointer"
              title="Overwrite this keyframe with your current viewport camera"
            >
              <RefreshCw className="w-2.5 h-2.5" />
              <span>Set from View</span>
            </button>
          </div>

          {/* 3D Gizmo Handle Toggle: Camera Position vs Look-At Target */}
          <div className="grid grid-cols-2 bg-[#0e1014] border border-[#2a2e36] text-[10px]">
            <button
              type="button"
              onClick={() => {
                onSelectWaypoint(selectedWaypoint.id, 'position');
                sounds.playTick();
              }}
              className={`py-1 border-r border-[#2a2e36] flex items-center justify-center space-x-1 transition cursor-pointer ${
                selectedHandleType === 'position'
                  ? 'bg-[#253244] text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Move camera position with 3D gizmo"
            >
              <Camera className="w-3 h-3 text-[#4da3ff]" />
              <span>Move Cam</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectWaypoint(selectedWaypoint.id, 'target');
                sounds.playTick();
              }}
              className={`py-1 flex items-center justify-center space-x-1 transition cursor-pointer ${
                selectedHandleType === 'target'
                  ? 'bg-[#1a332a] text-emerald-200 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Move look-at target focus point with 3D gizmo"
            >
              <Crosshair className="w-3 h-3 text-emerald-400" />
              <span>Look-At</span>
            </button>
          </div>

          {/* Time, FOV, Roll Sliders */}
          <div className="space-y-1.5">
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px]">
                <span className="text-zinc-400">Timestamp</span>
                <span className="font-mono tabular-nums text-zinc-200">
                  {selectedWaypoint.time.toFixed(2)}s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={cameraPath.duration}
                step={0.05}
                value={selectedWaypoint.time}
                onChange={(e) => {
                  const t = Math.round(parseFloat(e.target.value) * 100) / 100;
                  updateSelectedWaypoint({ time: t });
                  onScrubCameraTime(t);
                }}
                className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-zinc-400">FOV</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {Math.round(selectedWaypoint.fov)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={90}
                  step={1}
                  value={selectedWaypoint.fov}
                  onChange={(e) => updateSelectedWaypoint({ fov: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
                />
              </div>

              <div className="space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-zinc-400">Roll</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {Math.round(selectedWaypoint.roll)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  value={selectedWaypoint.roll}
                  onChange={(e) => updateSelectedWaypoint({ roll: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Segment Speed & Easing Curve Editor */}
          <SpeedCurveEditor
            easing={selectedWaypoint.easing}
            bezier={selectedWaypoint.bezier}
            onChange={(easing, bezier) => updateSelectedWaypoint({ easing, bezier })}
          />
        </div>
      )}

      </>
      )}

      {/* CAM-2 + DIR-1: Rendered Movie Export (MP4, WebM, AnimGIF — PBR or Path Tracer) */}
      <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1">
            <Film className="w-3 h-3 text-emerald-400" />
            <span>{isDirectorActive ? 'Render Director Film' : 'Render Flythrough Movie'}</span>
          </span>
          <span className="font-mono tabular-nums text-[9px] text-zinc-400">
            {exportDims.width}×{exportDims.height} · {totalExportFrames}f
          </span>
        </div>

        {/* Format: MP4 / WebM / GIF */}
        <div className="grid grid-cols-3 bg-[#0e1014] border border-[#2a2e36] text-[10px] font-mono">
          {(
            [
              { id: 'mp4', label: 'MP4' },
              { id: 'webm', label: 'WebM' },
              { id: 'gif', label: 'AnimGIF' },
            ] as { id: CameraExportFormat; label: string }[]
          ).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              disabled={isExporting}
              onClick={() => {
                onChangeExportConfig({ format: fmt.id });
                sounds.playTick();
              }}
              className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition cursor-pointer ${
                exportConfig.format === fmt.id
                  ? 'bg-[#253244] text-white font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>

        {/* Engine: Realtime PBR vs GPU Path Tracer */}
        <div className="grid grid-cols-2 bg-[#0e1014] border border-[#2a2e36] text-[10px]">
          {(
            [
              { id: 'pbr', label: 'Realtime PBR' },
              { id: 'pathtracer', label: 'GPU Path Tracer' },
            ] as { id: CameraExportEngine; label: string }[]
          ).map((eng) => (
            <button
              key={eng.id}
              type="button"
              disabled={isExporting}
              onClick={() => {
                onChangeExportConfig({ engine: eng.id });
                sounds.playTick();
              }}
              className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition cursor-pointer ${
                exportConfig.engine === eng.id
                  ? 'bg-[#253244] text-[#4da3ff] font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {eng.label}
            </button>
          ))}
        </div>

        {/* Path Tracer Samples Per Frame */}
        {exportConfig.engine === 'pathtracer' && (
          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px]">
              <span className="text-zinc-400">Path Tracer Quality</span>
              <span className="font-mono tabular-nums text-[#4da3ff]">
                {exportConfig.ptSamplesPerFrame} spp / frame
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={32}
              step={2}
              disabled={isExporting}
              value={exportConfig.ptSamplesPerFrame}
              onChange={(e) =>
                onChangeExportConfig({ ptSamplesPerFrame: parseInt(e.target.value, 10) })
              }
              className="w-full accent-[#4da3ff] bg-[#181a1f] h-1 cursor-pointer"
            />
          </div>
        )}

        {/* Resolution & FPS */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="space-y-0.5">
            <span className="text-[9px] text-zinc-500 block">Resolution</span>
            <select
              disabled={isExporting}
              value={exportConfig.resolution}
              onChange={(e) =>
                onChangeExportConfig({ resolution: e.target.value as CameraExportResolution })
              }
              className="w-full bg-[#0e1014] border border-[#2a2e36] focus:border-[#4da3ff] px-1.5 py-1 text-[10px] font-mono text-zinc-200 outline-none"
            >
              <option value="720p">720p (16:9)</option>
              <option value="1080p">1080p (16:9)</option>
              <option value="1:1">1:1 Square</option>
              <option value="9:16">9:16 Vertical</option>
            </select>
          </div>
          <div className="space-y-0.5">
            <span className="text-[9px] text-zinc-500 block">Framerate</span>
            <div className="grid grid-cols-3 bg-[#0e1014] border border-[#2a2e36] text-[10px] font-mono">
              {([24, 30, 60] as const).map((fps) => {
                const disabled = isExporting || (exportConfig.format === 'gif' && fps === 60);
                return (
                  <button
                    key={fps}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onChangeExportConfig({ fps });
                      sounds.playTick();
                    }}
                    className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition ${
                      disabled
                        ? 'text-zinc-600 cursor-not-allowed'
                        : exportConfig.fps === fps
                          ? 'bg-[#253244] text-white font-semibold cursor-pointer'
                          : 'text-zinc-400 hover:text-zinc-200 cursor-pointer'
                    }`}
                  >
                    {fps}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Rig Animation Clip Sync + Loop/Logo */}
        <div className="space-y-1.5">
          <select
            disabled={isExporting}
            value={exportConfig.clipId ?? ''}
            onChange={(e) =>
              onChangeExportConfig({ clipId: e.target.value ? e.target.value : null })
            }
            className="w-full bg-[#0e1014] border border-[#2a2e36] focus:border-[#4da3ff] px-1.5 py-1 text-[10px] font-mono text-zinc-200 outline-none"
            title="Play a rig animation clip during the camera flythrough"
          >
            <option value="">Rig Animation: None (Static Pose)</option>
            {clips.map((cl) => (
              <option key={cl.id} value={cl.id}>
                Sync Clip: {cl.name} ({cl.duration.toFixed(1)}s)
              </option>
            ))}
          </select>

          <div className="flex items-center justify-between text-[10px] text-zinc-300">
            <label className="flex items-center space-x-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={isExporting}
                checked={exportConfig.loop}
                onChange={(e) => onChangeExportConfig({ loop: e.target.checked })}
                className="accent-[#4da3ff] w-3 h-3 cursor-pointer"
              />
              <span>Loop GIF</span>
            </label>
            <label className="flex items-center space-x-1.5 cursor-pointer">
              <input
                type="checkbox"
                disabled={isExporting}
                checked={exportConfig.includeLogo}
                onChange={(e) => onChangeExportConfig({ includeLogo: e.target.checked })}
                className="accent-[#4da3ff] w-3 h-3 cursor-pointer"
              />
              <span>Logo Overlay</span>
            </label>
          </div>
        </div>

        {/* Export Progress Bar or Export Action Button */}
        {isExporting && exportProgress ? (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
              <span className="text-sky-300">
                {exportProgress.phase === 'encoding'
                  ? 'Finalizing file...'
                  : `Frame ${exportProgress.currentFrame} / ${exportProgress.totalFrames}`}
              </span>
              {typeof exportProgress.etaSeconds === 'number' && exportProgress.etaSeconds > 0 && (
                <span className="text-zinc-400">~{Math.ceil(exportProgress.etaSeconds)}s</span>
              )}
            </div>
            <div className="w-full h-1.5 bg-[#0a0c10] border border-[#262b36] overflow-hidden">
              <div
                className="h-full bg-[#4da3ff] transition-all duration-150"
                style={{
                  width: `${
                    exportProgress.totalFrames > 0
                      ? Math.min(100, Math.round((exportProgress.currentFrame / exportProgress.totalFrames) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
            <button
              type="button"
              onClick={onCancelExport}
              className="w-full py-1 px-2 bg-red-950/60 hover:bg-red-900/70 border border-red-500/60 text-[10px] font-medium text-red-200 flex items-center justify-center space-x-1 transition cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Cancel Export</span>
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            <button
              type="button"
              disabled={!canPlayOrExport}
              onClick={() => {
                onStartExport();
                sounds.playClick();
              }}
              className={`w-full py-1.5 px-2 border font-medium text-[11px] flex items-center justify-center space-x-1.5 transition ${
                !canPlayOrExport
                  ? 'bg-[#181a1f] border-[#242832] text-zinc-500 cursor-not-allowed'
                  : 'bg-[#1a2924] hover:bg-[#21362f] text-emerald-100 hover:text-white border-emerald-600/60 hover:border-emerald-400 cursor-pointer'
              }`}
              title={
                canPlayOrExport
                  ? `Render camera path as .${exportConfig.format}`
                  : 'Add at least 2 camera keyframes (or click a starter preset) first'
              }
            >
              <Video className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {canPlayOrExport
                  ? isDirectorActive
                    ? `Export Director Film (.${exportConfig.format})`
                    : `Export Flythrough (.${exportConfig.format})`
                  : isDirectorActive
                    ? 'Generate or Add Camera Shots First'
                    : 'Add 2+ Keyframes to Export'}
              </span>
            </button>
            {exportProgress?.message && !exportProgress.active && (
              <p
                className={`text-[10px] leading-snug ${
                  exportProgress.phase === 'error'
                    ? 'text-rose-400'
                    : exportProgress.phase === 'cancelled'
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }`}
              >
                {exportProgress.message}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
