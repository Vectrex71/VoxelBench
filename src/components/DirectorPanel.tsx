/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AtmosphereKeyframe,
  DirectorCutClip,
  DirectorProject,
  DirectorTransitionType,
  RenderSettings,
  TimeRemapKeyframe,
} from '../types/voxel';
import {
  Camera,
  Clapperboard,
  Flame,
  Gauge,
  Plus,
  Scissors,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  captureAtmosphereKeyframeFromSettings,
  createDayToNightAtmospherePreset,
  createSlowMoDipPreset,
  createTimelapsePreset,
  DIRECTOR_CAMERA_COLORS,
  makeDirectorId,
  sampleTimeRemapSpeed,
  sortAtmosphereKeyframes,
  sortDirectorCuts,
  sortTimeRemapKeyframes,
} from '../utils/director';
import { sounds } from '../utils/audio';

interface DirectorPanelProps {
  director: DirectorProject;
  onChangeDirector: (updater: (prev: DirectorProject) => DirectorProject) => void;
  onSelectCamera: (cameraId: string) => void;
  onAddCamera: () => void;
  onDeleteCamera: (cameraId: string) => void;
  onGenerateAutoFilm: () => void;
  movieTime: number;
  onScrubMovieTime: (t: number) => void;
  renderSettings: RenderSettings;
}

export const DirectorPanel: React.FC<DirectorPanelProps> = ({
  director,
  onChangeDirector,
  onSelectCamera,
  onAddCamera,
  onDeleteCamera,
  onGenerateAutoFilm,
  movieTime,
  onScrubMovieTime,
  renderSettings,
}) => {
  const [selectedCutId, setSelectedCutId] = useState<string | null>(
    director.cuts[0]?.id || null
  );
  const [selectedAtmoId, setSelectedAtmoId] = useState<string | null>(null);
  const [selectedSpeedId, setSelectedSpeedId] = useState<string | null>(null);

  const sortedCuts = useMemo(() => sortDirectorCuts(director.cuts), [director.cuts]);
  const sortedAtmo = useMemo(
    () => sortAtmosphereKeyframes(director.atmosphereKeyframes),
    [director.atmosphereKeyframes]
  );
  const sortedSpeed = useMemo(
    () => sortTimeRemapKeyframes(director.timeRemapKeyframes),
    [director.timeRemapKeyframes]
  );

  const selectedCut = useMemo(
    () => sortedCuts.find((c) => c.id === selectedCutId) || sortedCuts[0] || null,
    [sortedCuts, selectedCutId]
  );
  const selectedAtmo = useMemo(
    () => sortedAtmo.find((a) => a.id === selectedAtmoId) || null,
    [sortedAtmo, selectedAtmoId]
  );
  const selectedSpeed = useMemo(
    () => sortedSpeed.find((s) => s.id === selectedSpeedId) || null,
    [sortedSpeed, selectedSpeedId]
  );

  const currentSpeed = useMemo(
    () => sampleTimeRemapSpeed(director.timeRemapKeyframes, movieTime),
    [director.timeRemapKeyframes, movieTime]
  );

  const duration = Math.max(1, director.duration);
  const playheadPct = Math.min(100, Math.max(0, (movieTime / duration) * 100));

  const getCam = (id: string) =>
    director.cameras.find((c) => c.id === id) || director.cameras[0];

  const handleSetMovieDuration = (newDur: number) => {
    onChangeDirector((prev) => {
      const scale = prev.duration > 0 ? newDur / prev.duration : 1;
      return {
        ...prev,
        duration: newDur,
        cuts: prev.cuts.map((c) => ({
          ...c,
          startTime: Math.round(c.startTime * scale * 100) / 100,
          endTime: Math.round(c.endTime * scale * 100) / 100,
        })),
        atmosphereKeyframes: prev.atmosphereKeyframes.map((k) => ({
          ...k,
          time: Math.round(k.time * scale * 100) / 100,
        })),
        timeRemapKeyframes: prev.timeRemapKeyframes.map((k) => ({
          ...k,
          time: Math.round(k.time * scale * 100) / 100,
        })),
      };
    });
    sounds.playTick();
  };

  const handleSplitCutAtPlayhead = () => {
    const t = Math.round(Math.max(0.25, Math.min(duration - 0.25, movieTime)) * 100) / 100;
    onChangeDirector((prev) => {
      const cuts = sortDirectorCuts(prev.cuts);
      const idx = cuts.findIndex((c) => t > c.startTime + 0.15 && t < c.endTime - 0.15);
      if (idx === -1) {
        // Append evenly by splitting the last cut in half
        const last = cuts[cuts.length - 1];
        if (!last || last.endTime - last.startTime < 0.6) return prev;
        const mid = Math.round(((last.startTime + last.endTime) * 0.5) * 100) / 100;
        const nextCamIdx =
          (prev.cameras.findIndex((c) => c.id === last.cameraId) + 1) %
          Math.max(1, prev.cameras.length);
        const newCut: DirectorCutClip = {
          id: makeDirectorId('cut'),
          cameraId: prev.cameras[nextCamIdx]?.id || last.cameraId,
          startTime: mid,
          endTime: last.endTime,
          transition: 'cut',
          transitionDuration: 0.5,
        };
        setSelectedCutId(newCut.id);
        return {
          ...prev,
          enabled: true,
          cuts: [
            ...cuts.slice(0, -1),
            { ...last, endTime: mid },
            newCut,
          ],
        };
      }
      const target = cuts[idx];
      const nextCamIdx =
        (prev.cameras.findIndex((c) => c.id === target.cameraId) + 1) %
        Math.max(1, prev.cameras.length);
      const newCut: DirectorCutClip = {
        id: makeDirectorId('cut'),
        cameraId: prev.cameras[nextCamIdx]?.id || target.cameraId,
        startTime: t,
        endTime: target.endTime,
        transition: 'cut',
        transitionDuration: 0.5,
      };
      setSelectedCutId(newCut.id);
      return {
        ...prev,
        enabled: true,
        cuts: [
          ...cuts.slice(0, idx),
          { ...target, endTime: t },
          newCut,
          ...cuts.slice(idx + 1),
        ],
      };
    });
    sounds.playClick();
  };

  const updateCut = (cutId: string, updates: Partial<DirectorCutClip>) => {
    onChangeDirector((prev) => ({
      ...prev,
      cuts: prev.cuts.map((c) => (c.id === cutId ? { ...c, ...updates } : c)),
    }));
  };

  const deleteCut = (cutId: string) => {
    onChangeDirector((prev) => {
      const cuts = sortDirectorCuts(prev.cuts);
      if (cuts.length <= 1) return prev;
      const idx = cuts.findIndex((c) => c.id === cutId);
      if (idx === -1) return prev;
      const removed = cuts[idx];
      const next = cuts.filter((c) => c.id !== cutId);
      // Close the gap seamlessly by extending neighbor
      if (idx > 0) {
        next[idx - 1] = { ...next[idx - 1], endTime: removed.endTime };
      } else if (next.length > 0) {
        next[0] = { ...next[0], startTime: 0 };
      }
      setSelectedCutId(next[0]?.id || null);
      return { ...prev, cuts: next };
    });
    sounds.playClick();
  };

  const handleCaptureAtmosphere = () => {
    const kf = captureAtmosphereKeyframeFromSettings(renderSettings, movieTime);
    onChangeDirector((prev) => ({
      ...prev,
      enabled: true,
      atmosphereKeyframes: [...prev.atmosphereKeyframes, kf],
    }));
    setSelectedAtmoId(kf.id);
    sounds.playClick();
  };

  const updateAtmo = (id: string, updates: Partial<AtmosphereKeyframe>) => {
    onChangeDirector((prev) => ({
      ...prev,
      atmosphereKeyframes: prev.atmosphereKeyframes.map((k) =>
        k.id === id ? { ...k, ...updates } : k
      ),
    }));
  };

  const deleteAtmo = (id: string) => {
    onChangeDirector((prev) => ({
      ...prev,
      atmosphereKeyframes: prev.atmosphereKeyframes.filter((k) => k.id !== id),
    }));
    if (selectedAtmoId === id) setSelectedAtmoId(null);
    sounds.playClick();
  };

  const handleAddSpeedKey = () => {
    const kf: TimeRemapKeyframe = {
      id: makeDirectorId('tr'),
      time: Math.round(movieTime * 100) / 100,
      speed: Math.round(currentSpeed * 100) / 100,
    };
    onChangeDirector((prev) => ({
      ...prev,
      enabled: true,
      timeRemapKeyframes: [...prev.timeRemapKeyframes, kf],
    }));
    setSelectedSpeedId(kf.id);
    sounds.playClick();
  };

  const updateSpeedKey = (id: string, updates: Partial<TimeRemapKeyframe>) => {
    onChangeDirector((prev) => ({
      ...prev,
      timeRemapKeyframes: prev.timeRemapKeyframes.map((k) =>
        k.id === id ? { ...k, ...updates } : k
      ),
    }));
  };

  const deleteSpeedKey = (id: string) => {
    onChangeDirector((prev) => ({
      ...prev,
      timeRemapKeyframes: prev.timeRemapKeyframes.filter((k) => k.id !== id),
    }));
    if (selectedSpeedId === id) setSelectedSpeedId(null);
    sounds.playClick();
  };

  // Build SVG polyline for Time Remapping speed curve (0.15x..3.2x)
  const speedPolyline = useMemo(() => {
    const samples = 40;
    const pts: string[] = [];
    for (let i = 0; i <= samples; i++) {
      const frac = i / samples;
      const spd = sampleTimeRemapSpeed(director.timeRemapKeyframes, frac * duration);
      const x = frac * 220;
      const normY = Math.max(0, Math.min(1, (spd - 0.15) / (3.2 - 0.15)));
      const y = 44 - normY * 38;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [director.timeRemapKeyframes, duration]);

  const normalSpeedY = 44 - ((1.0 - 0.15) / (3.2 - 0.15)) * 38;

  return (
    <div className="space-y-2.5">
      {/* Master Director Switch + 1-Click Auto Film */}
      <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => {
              onChangeDirector((prev) => ({ ...prev, enabled: !prev.enabled }));
              sounds.playClick();
            }}
            className={`px-2 py-1 border text-[10px] font-medium flex items-center space-x-1.5 transition cursor-pointer ${
              director.enabled
                ? 'bg-[#253244] border-[#4da3ff] text-white'
                : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
            }`}
            title="Enable Multi-Camera Cut Track, Animated Atmosphere & Time Remapping for Preview and Movie Export"
          >
            <Clapperboard className="w-3 h-3 text-[#4da3ff]" />
            <span>{director.enabled ? 'Director On' : 'Director Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onGenerateAutoFilm();
              sounds.playClick();
            }}
            className="px-2 py-1 bg-[#1b2b25] hover:bg-[#233a31] border border-emerald-600/60 text-[10px] font-medium text-emerald-200 flex items-center space-x-1 transition cursor-pointer"
            title="Generate a 3-camera short film with Cut/Crossfade/Fade and Day-to-Night lighting"
          >
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>Auto 3-Cam Film</span>
          </button>
        </div>

        {/* Master Movie Duration */}
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-zinc-500">Movie Length</span>
          <div className="flex items-center space-x-1">
            {[6, 10, 12, 20].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => handleSetMovieDuration(sec)}
                className={`px-1.5 py-0 font-mono tabular-nums text-[9px] border transition cursor-pointer ${
                  Math.abs(director.duration - sec) < 0.05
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

      {/* 1. Multi-Camera Roster + Cut Sequence */}
      <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1">
            <Camera className="w-3 h-3 text-[#4da3ff]" />
            <span>Cameras ({director.cameras.length})</span>
          </span>
          <button
            type="button"
            onClick={() => {
              onAddCamera();
              sounds.playClick();
            }}
            className="px-1.5 py-0.5 bg-[#1c2432] hover:bg-[#253244] border border-[#3b5272] text-[9px] text-sky-200 flex items-center space-x-1 transition cursor-pointer"
            title="Add a new camera track"
          >
            <Plus className="w-2.5 h-2.5" />
            <span>Add Cam</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {director.cameras.map((cam, idx) => {
            const isActive = cam.id === director.activeCameraId;
            const col = cam.color || DIRECTOR_CAMERA_COLORS[idx % DIRECTOR_CAMERA_COLORS.length];
            return (
              <div
                key={cam.id}
                className={`flex items-center border text-[10px] transition ${
                  isActive
                    ? 'bg-[#202c3d] border-[#4da3ff] text-white'
                    : 'bg-[#161920] border-[#262b36] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectCamera(cam.id);
                    sounds.playTick();
                  }}
                  className="px-1.5 py-0.5 flex items-center space-x-1.5 cursor-pointer"
                  title={`Edit ${cam.name} spline (${cam.path.waypoints.length} pts)`}
                >
                  <span
                    className="w-2 h-2 shrink-0"
                    style={{ backgroundColor: col }}
                  />
                  <span className="max-w-[82px] truncate">{cam.name}</span>
                  <span className="font-mono tabular-nums text-[9px] text-zinc-500">
                    {cam.path.waypoints.length}p
                  </span>
                </button>
                {director.cameras.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteCamera(cam.id);
                      sounds.playClick();
                    }}
                    className="px-1 py-0.5 text-zinc-500 hover:text-red-400 border-l border-[#262b36] cursor-pointer"
                    title={`Delete ${cam.name}`}
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Visual Cut Track Bar */}
        <div className="space-y-1 pt-1 border-t border-[#232730]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-zinc-400 font-medium">Cut Track</span>
            <button
              type="button"
              onClick={handleSplitCutAtPlayhead}
              className="px-1.5 py-0.5 bg-[#181a1f] hover:bg-[#253244] border border-[#2a2e36] text-[9px] text-zinc-200 flex items-center space-x-1 transition cursor-pointer"
              title="Split the shot at the current playhead to cut to the next camera"
            >
              <Scissors className="w-2.5 h-2.5 text-amber-400" />
              <span>Split Cut</span>
            </button>
          </div>

          <div className="relative h-7 bg-[#0b0d11] border border-[#262b36] flex overflow-hidden">
            {sortedCuts.map((cut) => {
              const cam = getCam(cut.cameraId);
              const leftPct = (cut.startTime / duration) * 100;
              const widthPct = Math.max(4, ((cut.endTime - cut.startTime) / duration) * 100);
              const isSel = selectedCut?.id === cut.id;
              return (
                <button
                  key={cut.id}
                  type="button"
                  onClick={() => {
                    setSelectedCutId(cut.id);
                    onSelectCamera(cut.cameraId);
                    onScrubMovieTime(cut.startTime);
                    sounds.playTick();
                  }}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    borderColor: isSel ? '#ffffff' : cam?.color || '#4da3ff',
                    backgroundColor: isSel ? '#243449' : '#161b24',
                  }}
                  className="absolute top-0 bottom-0 border text-[9px] px-1 flex flex-col justify-center overflow-hidden text-left cursor-pointer transition-colors"
                  title={`${cam?.name || 'Cam'} (${cut.startTime.toFixed(1)}s–${cut.endTime.toFixed(1)}s · ${cut.transition})`}
                >
                  <span
                    className="font-semibold truncate leading-tight"
                    style={{ color: cam?.color || '#4da3ff' }}
                  >
                    {cam?.name || 'Cam'}
                  </span>
                  <span className="font-mono text-[8px] text-zinc-400 truncate leading-tight">
                    {cut.transition === 'cut'
                      ? 'Cut'
                      : cut.transition === 'fadeBlack'
                        ? `Fade ${cut.transitionDuration.toFixed(1)}s`
                        : `X-Fade ${cut.transitionDuration.toFixed(1)}s`}
                  </span>
                </button>
              );
            })}
            {/* Playhead needle */}
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-white pointer-events-none z-20"
              style={{ left: `${playheadPct}%` }}
            />
          </div>

          {/* Selected Cut Settings */}
          {selectedCut && (
            <div className="bg-[#0e1014] border border-[#232730] p-1.5 space-y-1.5 text-[10px]">
              <div className="flex items-center justify-between gap-1.5">
                <select
                  value={selectedCut.cameraId}
                  onChange={(e) => {
                    updateCut(selectedCut.id, { cameraId: e.target.value });
                    onSelectCamera(e.target.value);
                  }}
                  className="flex-1 bg-[#121418] border border-[#2a2e36] px-1.5 py-0.5 text-[10px] text-zinc-100 outline-none"
                >
                  {director.cameras.map((cam) => (
                    <option key={cam.id} value={cam.id}>
                      {cam.name}
                    </option>
                  ))}
                </select>
                {sortedCuts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteCut(selectedCut.id)}
                    className="p-1 text-zinc-500 hover:text-red-400 transition cursor-pointer"
                    title="Remove this cut clip"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[9px]">
                {(
                  [
                    { id: 'cut', label: 'Hard Cut' },
                    { id: 'fadeBlack', label: 'Fade Black' },
                    { id: 'crossfade', label: 'Crossfade' },
                  ] as { id: DirectorTransitionType; label: string }[]
                ).map((tr, i) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      updateCut(selectedCut.id, { transition: tr.id });
                      sounds.playTick();
                    }}
                    className={`py-0.5 transition cursor-pointer ${
                      i < 2 ? 'border-r border-[#2a2e36]' : ''
                    } ${
                      selectedCut.transition === tr.id
                        ? 'bg-[#253244] text-white font-semibold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>

              {selectedCut.transition !== 'cut' && (
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[9px]">
                    <span className="text-zinc-400">Transition Duration</span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {selectedCut.transitionDuration.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1.5}
                    step={0.05}
                    value={selectedCut.transitionDuration}
                    onChange={(e) =>
                      updateCut(selectedCut.id, {
                        transitionDuration: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-[#4da3ff] h-1 cursor-pointer"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. Animated Lighting & Atmosphere Keyframes */}
      <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1">
            <Sun className="w-3 h-3 text-amber-400" />
            <span>Atmosphere Keys</span>
          </span>
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={() => {
                const preset = createDayToNightAtmospherePreset(duration);
                onChangeDirector((prev) => ({
                  ...prev,
                  enabled: true,
                  atmosphereKeyframes: preset,
                }));
                setSelectedAtmoId(preset[1]?.id || preset[0]?.id || null);
                sounds.playClick();
              }}
              className="px-1.5 py-0.5 bg-[#241d15] hover:bg-[#33271a] border border-amber-600/50 text-[9px] text-amber-200 transition cursor-pointer"
              title="Apply Daylight -> Golden Sunset -> Night Streetlights lighting arc"
            >
              Day→Night
            </button>
            <button
              type="button"
              onClick={handleCaptureAtmosphere}
              className="px-1.5 py-0.5 bg-[#1c2432] hover:bg-[#253244] border border-[#3b5272] text-[9px] text-sky-200 flex items-center space-x-0.5 transition cursor-pointer"
              title="Add an atmosphere keyframe at current playhead from active render lighting"
            >
              <Plus className="w-2.5 h-2.5" />
              <span>Key</span>
            </button>
          </div>
        </div>

        {sortedAtmo.length === 0 ? (
          <p className="text-[10px] text-zinc-500 leading-snug">
            Animate sun angle, fog &amp; emissive streetlights across your film. Click{' '}
            <span className="text-amber-300">Day→Night</span> or <span className="text-sky-300">+ Key</span>.
          </p>
        ) : (
          <>
            <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
              {sortedAtmo.map((kf, idx) => {
                const isSel = selectedAtmo?.id === kf.id;
                return (
                  <div
                    key={kf.id}
                    onClick={() => {
                      setSelectedAtmoId(kf.id);
                      onScrubMovieTime(kf.time);
                      sounds.playTick();
                    }}
                    className={`flex items-center justify-between px-1.5 py-1 border text-[10px] cursor-pointer transition ${
                      isSel
                        ? 'bg-[#252218] border-amber-400 text-white'
                        : 'bg-[#161920] border-[#242934] text-zinc-300 hover:border-[#3c4354]'
                    }`}
                  >
                    <div className="flex items-center space-x-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 border border-white/20 shrink-0"
                        style={{ backgroundColor: kf.keyLightColor }}
                      />
                      <span className="font-mono tabular-nums text-[9px] text-amber-300">
                        {kf.time.toFixed(1)}s
                      </span>
                      <span className="truncate text-[10px]">
                        {kf.label || `Mood #${idx + 1}`}
                      </span>
                      <span className="font-mono tabular-nums text-[9px] text-zinc-500">
                        {Math.round(kf.sunElevation)}° · {kf.emissiveMultiplier.toFixed(1)}×
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteAtmo(kf.id);
                      }}
                      className="p-0.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                      title="Delete atmosphere keyframe"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {selectedAtmo && (
              <div className="bg-[#0e1014] border border-[#232730] p-1.5 space-y-1.5 text-[10px]">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[9px]">
                      <span className="text-zinc-400">Sun Elev</span>
                      <span className="font-mono tabular-nums text-zinc-200">
                        {Math.round(selectedAtmo.sunElevation)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={85}
                      step={1}
                      value={selectedAtmo.sunElevation}
                      onChange={(e) =>
                        updateAtmo(selectedAtmo.id, { sunElevation: parseFloat(e.target.value) })
                      }
                      className="w-full accent-amber-400 h-1 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[9px]">
                      <span className="text-zinc-400">Sun Azim</span>
                      <span className="font-mono tabular-nums text-zinc-200">
                        {Math.round(selectedAtmo.sunAzimuth)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={2}
                      value={selectedAtmo.sunAzimuth}
                      onChange={(e) =>
                        updateAtmo(selectedAtmo.id, { sunAzimuth: parseFloat(e.target.value) })
                      }
                      className="w-full accent-amber-400 h-1 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[9px]">
                      <span className="text-zinc-400 flex items-center space-x-0.5">
                        <Flame className="w-2.5 h-2.5 text-orange-400" />
                        <span>Emissive</span>
                      </span>
                      <span className="font-mono tabular-nums text-orange-300">
                        {selectedAtmo.emissiveMultiplier.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3}
                      step={0.05}
                      value={selectedAtmo.emissiveMultiplier}
                      onChange={(e) =>
                        updateAtmo(selectedAtmo.id, {
                          emissiveMultiplier: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-orange-400 h-1 cursor-pointer"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between text-[9px]">
                      <span className="text-zinc-400">Fog</span>
                      <span className="font-mono tabular-nums text-zinc-200">
                        {(selectedAtmo.fogEnabled ? selectedAtmo.fogDensity * 1000 : 0).toFixed(0)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.03}
                      step={0.001}
                      value={selectedAtmo.fogEnabled ? selectedAtmo.fogDensity : 0}
                      onChange={(e) => {
                        const d = parseFloat(e.target.value);
                        updateAtmo(selectedAtmo.id, {
                          fogEnabled: d > 0.0005,
                          fogDensity: d,
                        });
                      }}
                      className="w-full accent-sky-400 h-1 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[9px] pt-0.5">
                  <label className="flex items-center space-x-1 text-zinc-400 cursor-pointer">
                    <span>Sun</span>
                    <input
                      type="color"
                      value={selectedAtmo.keyLightColor}
                      onChange={(e) =>
                        updateAtmo(selectedAtmo.id, { keyLightColor: e.target.value })
                      }
                      className="w-4 h-4 bg-transparent border border-[#2a2e36] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center space-x-1 text-zinc-400 cursor-pointer">
                    <span>Sky</span>
                    <input
                      type="color"
                      value={selectedAtmo.backdropColor}
                      onChange={(e) =>
                        updateAtmo(selectedAtmo.id, {
                          backdropColor: e.target.value,
                          fogColor: e.target.value,
                        })
                      }
                      className="w-4 h-4 bg-transparent border border-[#2a2e36] cursor-pointer"
                    />
                  </label>
                  <div className="flex items-center space-x-1">
                    <span className="text-zinc-400">Sun Int</span>
                    <input
                      type="number"
                      min={0}
                      max={3.5}
                      step={0.1}
                      value={selectedAtmo.keyLightIntensity}
                      onChange={(e) =>
                        updateAtmo(selectedAtmo.id, {
                          keyLightIntensity: Math.max(0, Math.min(3.5, parseFloat(e.target.value) || 0)),
                        })
                      }
                      className="w-11 bg-[#121418] border border-[#2a2e36] px-1 py-0 text-right font-mono tabular-nums text-zinc-200 outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 3. Time Remapping (Slow-Mo & Timelapse) */}
      <div className="bg-[#121418] border border-[#2a2e36] p-2 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1">
            <Gauge className="w-3 h-3 text-emerald-400" />
            <span>Time Remapping</span>
          </span>
          <span className="font-mono tabular-nums text-[10px] text-emerald-300">
            {currentSpeed.toFixed(2)}×{' '}
            {currentSpeed < 0.85 ? 'Slow-Mo' : currentSpeed > 1.25 ? 'Timelapse' : 'Normal'}
          </span>
        </div>

        {/* Speed Curve Graph */}
        <div className="relative bg-[#0a0c10] border border-[#242832] p-1">
          <svg
            viewBox="0 0 220 48"
            className="w-full h-12 block overflow-visible"
            preserveAspectRatio="none"
          >
            {/* 1.0x reference line */}
            <line
              x1={0}
              y1={normalSpeedY}
              x2={220}
              y2={normalSpeedY}
              stroke="#334155"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <polyline
              fill="none"
              stroke="#10b981"
              strokeWidth={1.75}
              points={speedPolyline}
            />
            {/* Playhead */}
            <line
              x1={(playheadPct / 100) * 220}
              y1={0}
              x2={(playheadPct / 100) * 220}
              y2={48}
              stroke="#ffffff"
              strokeOpacity={0.75}
              strokeWidth={1}
            />
            {sortedSpeed.map((kf) => {
              const cx = (kf.time / duration) * 220;
              const normY = Math.max(0, Math.min(1, (kf.speed - 0.15) / (3.2 - 0.15)));
              const cy = 44 - normY * 38;
              const isSel = selectedSpeed?.id === kf.id;
              return (
                <circle
                  key={kf.id}
                  cx={cx}
                  cy={cy}
                  r={isSel ? 4 : 3}
                  fill={isSel ? '#fbbf24' : '#34d399'}
                  stroke="#0a0c10"
                  strokeWidth={1}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelectedSpeedId(kf.id);
                    onScrubMovieTime(kf.time);
                    sounds.playTick();
                  }}
                />
              );
            })}
          </svg>
        </div>

        <div className="grid grid-cols-4 gap-1 text-[9px]">
          <button
            type="button"
            onClick={() => {
              const p = createSlowMoDipPreset(duration);
              onChangeDirector((prev) => ({
                ...prev,
                enabled: true,
                timeRemapKeyframes: p,
              }));
              setSelectedSpeedId(p[2]?.id || null);
              sounds.playClick();
            }}
            className="py-1 bg-[#181a1f] hover:bg-[#253244] border border-[#2a2e36] text-zinc-200 transition cursor-pointer"
          >
            Slow-Mo
          </button>
          <button
            type="button"
            onClick={() => {
              const p = createTimelapsePreset(duration);
              onChangeDirector((prev) => ({
                ...prev,
                enabled: true,
                timeRemapKeyframes: p,
              }));
              setSelectedSpeedId(p[1]?.id || null);
              sounds.playClick();
            }}
            className="py-1 bg-[#181a1f] hover:bg-[#253244] border border-[#2a2e36] text-zinc-200 transition cursor-pointer"
          >
            Timelapse
          </button>
          <button
            type="button"
            onClick={handleAddSpeedKey}
            className="py-1 bg-[#1c2432] hover:bg-[#253244] border border-[#3b5272] text-sky-200 transition cursor-pointer"
          >
            + Key
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeDirector((prev) => ({ ...prev, timeRemapKeyframes: [] }));
              setSelectedSpeedId(null);
              sounds.playClick();
            }}
            className="py-1 bg-[#181a1f] hover:bg-[#281b1e] border border-[#2a2e36] text-zinc-400 hover:text-red-300 transition cursor-pointer"
          >
            Reset 1×
          </button>
        </div>

        {selectedSpeed && (
          <div className="bg-[#0e1014] border border-[#232730] p-1.5 space-y-1 text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400 text-[9px]">
                Speed at {selectedSpeed.time.toFixed(2)}s
              </span>
              <div className="flex items-center space-x-1.5">
                <span className="font-mono tabular-nums text-emerald-300 text-[10px]">
                  {selectedSpeed.speed.toFixed(2)}×
                </span>
                <button
                  type="button"
                  onClick={() => deleteSpeedKey(selectedSpeed.id)}
                  className="text-zinc-500 hover:text-red-400 cursor-pointer"
                  title="Delete speed keyframe"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0.15}
              max={3.2}
              step={0.05}
              value={selectedSpeed.speed}
              onChange={(e) =>
                updateSpeedKey(selectedSpeed.id, { speed: parseFloat(e.target.value) })
              }
              className="w-full accent-emerald-400 h-1 cursor-pointer"
            />
          </div>
        )}
      </div>
    </div>
  );
};
