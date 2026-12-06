/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BookOpen, Bot, HelpCircle, X } from 'lucide-react';
import type { WorkspacePersona } from '../../types/voxel';
import { sounds } from '../../utils/audio';

interface ShortcutsDrawerProps {
  open: boolean;
  persona: WorkspacePersona;
  onClose: () => void;
  onOpenManual?: () => void;
  onStartTour?: () => void;
}

export const ShortcutsDrawer: React.FC<ShortcutsDrawerProps> = ({
  open,
  persona,
  onClose,
  onOpenManual,
  onStartTour,
}) => (
  <div
    aria-hidden={!open}
    className={`absolute left-0 right-0 bottom-8 z-30 rounded-t-xl overflow-hidden bg-[#14161a]/98 backdrop-blur-md border-t border-[#3b5272] shadow-[0_-12px_32px_rgba(0,0,0,0.72)] transition-all duration-200 ease-out ${
      open
        ? 'translate-y-0 opacity-100 pointer-events-auto'
        : 'translate-y-4 opacity-0 pointer-events-none'
    }`}
  >
    <div className="px-3 py-2 border-b border-[#2a2e36] flex items-center justify-between bg-[#111317]">
      <div className="flex items-center space-x-1.5">
        <HelpCircle className="w-3.5 h-3.5 text-[#4da3ff]" />
        <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-100">
          Controls &amp; Shortcuts
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          onClose();
          sounds.playClick();
        }}
        className="p-0.5 text-zinc-500 hover:text-zinc-200 transition"
        title="Close Shortcuts (Esc)"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
    <div className="px-3 py-2.5 max-h-[340px] overflow-y-auto space-y-2.5 text-[10px]">
      <div className="space-y-1 text-zinc-400">
        <div className="text-[9px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">
          Sculpt &amp; Selection
        </div>
        <div className="flex justify-between"><span>Place / Sculpt</span><span className="font-mono text-zinc-200">Left Click</span></div>
        <div className="flex justify-between"><span>Erase Voxel</span><span className="font-mono text-zinc-200">Right Click</span></div>
        <div className="flex justify-between"><span>Box / Wand / Color</span><span className="font-mono text-zinc-200">V / G / C</span></div>
        <div className="flex justify-between"><span>Copy / Cut / Paste</span><span className="font-mono text-zinc-200">Ctrl+C / X / V</span></div>
        <div className="flex justify-between"><span>Move / Rotate Gizmo</span><span className="font-mono text-zinc-200">J / K (N)</span></div>
      </div>

      <div className="pt-2 border-t border-[#232730] space-y-1 text-zinc-400">
        <div className="text-[9px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">
          Camera &amp; Studio
        </div>
        <div className="flex justify-between"><span>Move Camera</span><span className="font-mono text-zinc-200">W A S D</span></div>
        <div className="flex justify-between"><span>Camera Up / Down (Fast)</span><span className="font-mono text-zinc-200">E / Q (+ Shift)</span></div>
        <div className="flex justify-between"><span>Orbit Camera</span><span className="font-mono text-zinc-200">Right Drag</span></div>
        <div className="flex justify-between"><span>Pan Camera</span><span className="font-mono text-zinc-200">Middle / Shift+R</span></div>
        <div className="flex justify-between"><span>Persp / Ortho</span><span className="font-mono text-zinc-200">O</span></div>
        <div className="flex justify-between"><span>Undo / Redo</span><span className="font-mono text-zinc-200">Ctrl+Z / Ctrl+Y</span></div>
        <div className="flex justify-between"><span>Save / Save As</span><span className="font-mono text-zinc-200">Ctrl+S / Shift+S</span></div>
        {persona === 'animate' && (
          <div className="flex justify-between"><span>Play / Pause Timeline</span><span className="font-mono text-zinc-200">Space</span></div>
        )}
      </div>

      {(onOpenManual || onStartTour) && (
        <div className="pt-2 border-t border-[#232730] grid grid-cols-2 gap-1.5">
          {onOpenManual && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenManual();
                sounds.playClick();
              }}
              className="flex items-center justify-center space-x-1.5 py-1.5 px-2 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] font-medium text-zinc-200 hover:text-white transition"
            >
              <BookOpen className="w-3 h-3 text-[#4da3ff]" />
              <span>Open Manual</span>
            </button>
          )}
          {onStartTour && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartTour();
                sounds.playClick();
              }}
              className="flex items-center justify-center space-x-1.5 py-1.5 px-2 bg-[#253244] hover:bg-[#2d3e54] border border-[#4da3ff] text-[10px] font-semibold text-white transition"
            >
              <Bot className="w-3 h-3 text-[#4da3ff]" />
              <span>VoxBot Tour</span>
            </button>
          )}
        </div>
      )}
    </div>
  </div>
);
