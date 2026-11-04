/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  PaletteColor,
  SceneNode,
  VoxelCoord,
  WorkspacePersona,
} from '../types/voxel';
import {
  Play,
  Pause,
  Square,
  Repeat,
  ChevronDown,
  ChevronUp,
  Layers,
  Key,
} from 'lucide-react';
import { sounds } from '../utils/audio';

interface FooterDockProps {
  persona: WorkspacePersona;
  cursorCoord: VoxelCoord | null;
  stats: { voxels: number; triangles: number };
  activeNode: SceneNode | undefined;
  palette: PaletteColor[];
  hotbarSlots: number[]; // 9 palette color indices
  activeHotbarIndex: number; // 0..8
  onSelectHotbarIndex: (slotIndex: number) => void;
  currentFrame: number;
  totalFrames: number;
  isPlaying: boolean;
  fps: number;
  isLooping: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onToggleLoop: () => void;
  onChangeFps: (fps: number) => void;
  onScrubFrame: (frame: number) => void;
  onInsertKeyframe: () => void;
  onApplyAnimationPreset: (presetName: 'walk' | 'idle' | 'wave') => void;
  isCollapsed: boolean;
  onToggleCollapsed: () => void;
}

export const FooterDock: React.FC<FooterDockProps> = ({
  persona,
  cursorCoord,
  stats,
  activeNode,
  palette,
  hotbarSlots,
  activeHotbarIndex,
  onSelectHotbarIndex,
  currentFrame,
  totalFrames,
  isPlaying,
  fps,
  isLooping,
  onTogglePlay,
  onStop,
  onToggleLoop,
  onChangeFps,
  onScrubFrame,
  onInsertKeyframe,
  onApplyAnimationPreset,
  isCollapsed,
  onToggleCollapsed,
}) => {
  // Keyframe ticks set for current active node
  const keyframeFrames = new Set(activeNode?.keyframes?.map(k => k.frame) || []);

  // In Edit, Paint, and Render personas, viewport stats are shown as clean unboxed text in the top-left HUD
  if (persona !== 'animate' && persona !== 'builder') {
    return null;
  }

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none max-w-[94vw]">
      {/* Collapse / Expand Tab Button */}
      <button
        onClick={onToggleCollapsed}
        className="pointer-events-auto mb-1 px-3 py-0.5 rounded-t bg-[#0d1420]/90 border border-b-0 border-[#1a273e] text-slate-400 hover:text-[#38bdf8] text-[10px] font-mono flex items-center space-x-1 shadow-md transition"
        title="Toggle Dock"
      >
        {isCollapsed ? (
          <>
            <ChevronUp className="w-3 h-3" />
            <span>Show Dock</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3 h-3" />
            <span>Hide Dock</span>
          </>
        )}
      </button>

      {!isCollapsed && (
        <div className={`pointer-events-auto bg-[#0d1420]/95 border border-[#1a273e] rounded-lg shadow-2xl p-2.5 text-slate-300 font-mono text-xs backdrop-blur-md ${persona === 'animate' ? 'w-[660px] max-w-[92vw]' : ''}`}>

          {/* ================= BUILDER HOTBAR (Minecraft 9-slot) ================= */}
          {persona === 'builder' && (
            <div className="flex flex-col items-center space-y-1.5">
              <div className="flex items-center space-x-1 bg-[#070b12] p-1 rounded border border-[#1a273e]">
                {hotbarSlots.map((colIdx, slotIndex) => {
                  const col = palette[colIdx] || palette[1];
                  const isActive = activeHotbarIndex === slotIndex;
                  return (
                    <button
                      key={slotIndex}
                      onClick={() => {
                        onSelectHotbarIndex(slotIndex);
                        sounds.playClick();
                      }}
                      className={`relative w-10 h-10 rounded border transition-all flex items-center justify-center ${
                        isActive
                          ? 'border-[#38bdf8] bg-[#121c2d] ring-2 ring-[#38bdf8] shadow-[0_0_12px_rgba(56,189,248,0.4)] scale-105 z-10'
                          : 'border-[#1a273e] bg-[#0d1420] hover:border-[#243555]'
                      }`}
                      title={`Slot ${slotIndex + 1}: ${col.hex} (Press ${slotIndex + 1})`}
                    >
                      {/* Slot Number */}
                      <span className="absolute top-0.5 left-1 text-[9px] font-mono font-bold text-slate-400">
                        {slotIndex + 1}
                      </span>
                      {/* Voxel Block Graphic */}
                      <div
                        className="w-5 h-5 rounded-sm shadow-sm border border-black/30"
                        style={{ backgroundColor: col.hex }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= ANIMATE DOPESHEET TIMELINE ================= */}
          {persona === 'animate' && (
            <div className="flex flex-col space-y-2 w-full">
              {/* Playback Controls & Settings */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    onClick={onTogglePlay}
                    className={`flex items-center justify-center space-x-1.5 w-[86px] h-7 px-2.5 rounded font-bold transition shrink-0 select-none border ${
                      isPlaying
                        ? 'border-red-500/80 bg-red-500/20 text-red-400 hover:bg-red-500/30'
                        : 'border-[#22c55e]/80 bg-[#22c55e]/20 text-[#22c55e] hover:bg-[#22c55e]/30 shadow-[0_0_8px_rgba(34,197,94,0.25)]'
                    }`}
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current shrink-0" /> : <Play className="w-3.5 h-3.5 fill-current shrink-0" />}
                    <span className="w-10 text-center">{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>

                  <button
                    onClick={onStop}
                    className="w-7 h-7 flex items-center justify-center rounded bg-[#070b12] border border-[#1a273e] text-slate-300 hover:text-white shrink-0"
                    title="Stop (Reset to Frame 0)"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>

                  <button
                    onClick={onToggleLoop}
                    className={`w-7 h-7 flex items-center justify-center rounded border transition shrink-0 ${
                      isLooping
                        ? 'bg-[#121c2d] border-[#38bdf8] text-[#38bdf8]'
                        : 'bg-[#070b12] border-[#1a273e] text-slate-500 hover:text-slate-300'
                    }`}
                    title="Loop Toggle"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center space-x-1 pl-2 border-l border-[#1a273e] text-[11px] shrink-0">
                    <span className="text-slate-500">FPS:</span>
                    {[24, 30, 60].map((f) => (
                      <button
                        key={f}
                        onClick={() => onChangeFps(f)}
                        className={`px-1.5 py-0.5 rounded ${
                          fps === f
                            ? 'bg-[#121c2d] text-[#38bdf8] font-bold'
                            : 'text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center space-x-2.5 shrink-0">
                  {/* Preset animations */}
                  <div className="flex items-center space-x-1 shrink-0">
                    <span className="text-slate-500 text-[10px]">Preset:</span>
                    <button
                      onClick={() => onApplyAnimationPreset('walk')}
                      className="px-2 py-0.5 rounded bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-[10px] text-slate-300 hover:text-[#38bdf8]"
                    >
                      Walk
                    </button>
                    <button
                      onClick={() => onApplyAnimationPreset('idle')}
                      className="px-2 py-0.5 rounded bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-[10px] text-slate-300 hover:text-[#38bdf8]"
                    >
                      Idle
                    </button>
                    <button
                      onClick={() => onApplyAnimationPreset('wave')}
                      className="px-2 py-0.5 rounded bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-[10px] text-slate-300 hover:text-[#38bdf8]"
                    >
                      Wave
                    </button>
                  </div>

                  {/* Frame Counter - fixed width and whitespace-nowrap to never wrap */}
                  <div className="bg-[#070b12] w-[76px] py-1 rounded border border-[#1a273e] font-mono text-[#38bdf8] font-bold text-center whitespace-nowrap shrink-0">
                    {String(currentFrame).padStart(2, '0')} / {totalFrames}
                  </div>

                  <button
                    onClick={onInsertKeyframe}
                    className="flex items-center space-x-1 px-2.5 py-1 bg-[#121c2d] hover:bg-[#243555] text-[#38bdf8] border border-[#243555] rounded text-xs transition shrink-0"
                  >
                    <Key className="w-3 h-3" />
                    <span>+ Key</span>
                  </button>
                </div>
              </div>

              {/* Scrubber Track with Keyframe Diamonds */}
              <div className="relative pt-3 pb-1">
                {/* Frame number markings */}
                <div className="flex justify-between text-[9px] text-slate-500 font-mono mb-1">
                  <span>00</span>
                  <span>15</span>
                  <span>30</span>
                  <span>45</span>
                  <span>60</span>
                </div>

                {/* Timeline bar track */}
                <div
                  className="relative h-6 bg-[#070b12] rounded border border-[#1a273e] cursor-pointer flex items-center px-1"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const frame = Math.round(ratio * totalFrames);
                    onScrubFrame(frame);
                  }}
                >
                  {/* Progress fill */}
                  <div
                    className="absolute left-0 top-0 bottom-0 bg-[#38bdf8]/15 rounded-l pointer-events-none"
                    style={{ width: `${(currentFrame / totalFrames) * 100}%` }}
                  />

                  {/* Keyframe diamonds */}
                  {Array.from(keyframeFrames).map((f) => (
                    <div
                      key={f}
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-[#38bdf8] rotate-45 shadow-[0_0_6px_rgba(56,189,248,0.7)] pointer-events-none"
                      style={{ left: `${(f / totalFrames) * 100}%` }}
                    />
                  ))}

                  {/* Scrubber Playhead cursor */}
                  <div
                    className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_8px_white] -translate-x-1/2 pointer-events-none z-10"
                    style={{ left: `${(currentFrame / totalFrames) * 100}%` }}
                  >
                    <div className="w-2.5 h-2 bg-white rounded-t-sm -translate-x-[4px] -top-2 absolute" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
