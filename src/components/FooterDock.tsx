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
  Key,
} from 'lucide-react';
import { sounds } from '../utils/audio';

interface FooterDockProps {
  persona: WorkspacePersona;
  cursorCoord: VoxelCoord | null;
  stats: { voxels: number; triangles: number };
  activeNode: SceneNode | undefined;
  palette: PaletteColor[];
  hotbarSlots: number[];
  activeHotbarIndex: number;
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
  const keyframeFrames = new Set(activeNode?.keyframes?.map(k => k.frame) || []);

  if (persona !== 'animate' && persona !== 'builder') {
    return null;
  }

  return (
    <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none max-w-[94vw]">
      <button
        onClick={onToggleCollapsed}
        className="pointer-events-auto px-2.5 py-0.5 bg-[#181a1f] border border-b-0 border-[#2a2e36] text-zinc-400 hover:text-zinc-100 text-[10px] font-medium flex items-center space-x-1 transition"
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
        <div className={`pointer-events-auto bg-[#181a1f] border border-[#2a2e36] p-2 text-zinc-300 text-xs ${persona === 'animate' ? 'w-[640px] max-w-[92vw]' : ''}`}>

          {/* BUILDER 9-SLOT HOTBAR */}
          {persona === 'builder' && (
            <div className="flex items-center space-x-1 bg-[#121418] p-1 border border-[#2a2e36]">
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
                    className={`relative w-9 h-9 border transition-colors flex items-center justify-center ${
                      isActive
                        ? 'border-[#4da3ff] bg-[#253244]'
                        : 'border-[#2a2e36] bg-[#181a1f] hover:border-[#3c424e]'
                    }`}
                    title={`Slot ${slotIndex + 1}: ${col.hex}`}
                  >
                    <span className="absolute top-0.5 left-1 text-[9px] font-mono text-zinc-400">
                      {slotIndex + 1}
                    </span>
                    <div
                      className="w-4 h-4 border border-black/40"
                      style={{ backgroundColor: col.hex }}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* ANIMATE TIMELINE */}
          {persona === 'animate' && (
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
                    title="Stop (Frame 0)"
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

                  <div className="flex items-center space-x-0.5 pl-2 border-l border-[#2a2e36] text-[10px] font-mono">
                    <span className="text-zinc-500 mr-1">FPS</span>
                    {[24, 30, 60].map((f) => (
                      <button
                        key={f}
                        onClick={() => onChangeFps(f)}
                        className={`px-1.5 py-0.5 ${
                          fps === f
                            ? 'bg-[#253244] text-[#4da3ff] font-semibold'
                            : 'text-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  <div className="flex items-center space-x-1">
                    {(['walk', 'idle', 'wave'] as const).map(p => (
                      <button
                        key={p}
                        onClick={() => onApplyAnimationPreset(p)}
                        className="px-2 py-0.5 bg-[#121418] border border-[#2a2e36] hover:border-[#3c424e] text-[10px] text-zinc-300 hover:text-white capitalize"
                      >
                        {p}
                      </button>
                    ))}
                  </div>

                  <div className="bg-[#121418] w-[68px] py-1 border border-[#2a2e36] font-mono text-[11px] text-[#4da3ff] font-semibold text-center whitespace-nowrap">
                    {String(currentFrame).padStart(2, '0')} / {totalFrames}
                  </div>

                  <button
                    onClick={onInsertKeyframe}
                    className="flex items-center space-x-1 px-2.5 py-1 bg-[#253244] hover:bg-[#2e3e54] text-zinc-100 border border-[#3b5272] text-[11px] font-medium transition"
                  >
                    <Key className="w-3 h-3 text-[#4da3ff]" />
                    <span>Key</span>
                  </button>
                </div>
              </div>

              <div className="relative pt-2 pb-0.5">
                <div className="flex justify-between text-[9px] text-zinc-500 font-mono mb-1">
                  <span>00</span>
                  <span>15</span>
                  <span>30</span>
                  <span>45</span>
                  <span>60</span>
                </div>

                <div
                  className="relative h-5 bg-[#121418] border border-[#2a2e36] cursor-pointer flex items-center"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    onScrubFrame(Math.round(ratio * totalFrames));
                  }}
                >
                  <div
                    className="absolute left-0 top-0 bottom-0 bg-[#4da3ff]/15 pointer-events-none"
                    style={{ width: `${(currentFrame / totalFrames) * 100}%` }}
                  />

                  {Array.from(keyframeFrames).map((f) => (
                    <div
                      key={f}
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 bg-[#4da3ff] rotate-45 pointer-events-none"
                      style={{ left: `${(f / totalFrames) * 100}%` }}
                    />
                  ))}

                  <div
                    className="absolute top-0 bottom-0 w-[2px] bg-white -translate-x-1/2 pointer-events-none z-10"
                    style={{ left: `${(currentFrame / totalFrames) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
