/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { WorkspacePersona } from '../types/voxel';
import {
  Hammer,
  Palette,
  Crosshair,
  Film,
  Camera,
  FolderOpen,
  Save,
  Plus,
  Undo2,
  Redo2,
  Boxes,
} from 'lucide-react';
import { sounds } from '../utils/audio';

interface HeaderProps {
  activePersona: WorkspacePersona;
  onSelectPersona: (persona: WorkspacePersona) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNew: () => void;
  onOpenPresets: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activePersona,
  onSelectPersona,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNew,
  onOpenPresets,
  onOpenImport,
  onOpenExport,
}) => {
  const personas: { id: WorkspacePersona; label: string; icon: React.ReactNode }[] = [
    { id: 'edit', label: 'Edit', icon: <Hammer className="w-3.5 h-3.5" /> },
    { id: 'paint', label: 'Paint', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'builder', label: 'Builder', icon: <Crosshair className="w-3.5 h-3.5" /> },
    { id: 'animate', label: 'Animate', icon: <Film className="w-3.5 h-3.5" /> },
    { id: 'render', label: 'Render', icon: <Camera className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="h-10 bg-[#181a1f] border-b border-[#2a2e36] flex items-center justify-between px-3 z-30 select-none shrink-0">
      {/* Left: Sober DCC Wordmark & Workspace Mode Switcher */}
      <div className="flex items-center space-x-4">
        <span className="font-semibold tracking-[0.14em] text-[11px] text-zinc-200 uppercase">
          VOXELBENCH
        </span>

        <nav className="flex items-center bg-[#121418] border border-[#2a2e36]">
          {personas.map((p) => {
            const isActive = activePersona === p.id;
            return (
              <button
                key={p.id}
                onClick={() => {
                  onSelectPersona(p.id);
                  sounds.playClick();
                }}
                className={`flex items-center space-x-1.5 px-3 py-1 text-[11px] font-medium transition-colors border-r last:border-r-0 border-[#2a2e36] ${
                  isActive
                    ? 'bg-[#253244] text-white'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#1e2128]'
                }`}
              >
                <span className={isActive ? 'text-[#4da3ff]' : 'text-zinc-500'}>
                  {p.icon}
                </span>
                <span>{p.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Center: Undo / Redo */}
      <div className="flex items-center bg-[#121418] border border-[#2a2e36]">
        <button
          onClick={() => {
            onUndo();
            sounds.playClick();
          }}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          className={`flex items-center space-x-1 px-2.5 py-1 text-[11px] border-r border-[#2a2e36] transition-colors ${
            canUndo
              ? 'text-zinc-300 hover:text-white hover:bg-[#1e2128]'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Undo2 className="w-3 h-3" />
          <span>Undo</span>
        </button>
        <button
          onClick={() => {
            onRedo();
            sounds.playClick();
          }}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          className={`flex items-center space-x-1 px-2.5 py-1 text-[11px] transition-colors ${
            canRedo
              ? 'text-zinc-300 hover:text-white hover:bg-[#1e2128]'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Redo2 className="w-3 h-3" />
          <span>Redo</span>
        </button>
      </div>

      {/* Right: Project & Export */}
      <div className="flex items-center space-x-1.5">
        <button
          onClick={() => {
            onOpenPresets();
            sounds.playClick();
          }}
          className="flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#1f2229] text-zinc-300 hover:text-white border border-[#2a2e36] hover:border-[#3c424e] transition-colors"
          title="Open Model Presets"
        >
          <Boxes className="w-3.5 h-3.5 text-zinc-400" />
          <span>Presets</span>
        </button>

        <button
          onClick={() => {
            onNew();
            sounds.playClick();
          }}
          className="flex items-center space-x-1 px-2.5 py-1 text-[11px] font-medium bg-[#1f2229] text-zinc-300 hover:text-white border border-[#2a2e36] hover:border-[#3c424e] transition-colors"
          title="New Project"
        >
          <Plus className="w-3.5 h-3.5 text-zinc-400" />
          <span>New</span>
        </button>

        <button
          onClick={() => {
            onOpenImport();
            sounds.playClick();
          }}
          className="flex items-center space-x-1 px-2.5 py-1 text-[11px] font-medium bg-[#1f2229] text-zinc-300 hover:text-white border border-[#2a2e36] hover:border-[#3c424e] transition-colors"
          title="Open (.vox, .voxbench)"
        >
          <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
          <span>Open</span>
        </button>

        <button
          onClick={() => {
            onOpenExport();
            sounds.playClick();
          }}
          className="flex items-center space-x-1.5 px-3 py-1 text-[11px] font-semibold bg-[#253244] hover:bg-[#2d3e54] text-white border border-[#3b5272] transition-colors"
          title="Export (.vox, .obj, .glb, .png)"
        >
          <Save className="w-3.5 h-3.5 text-[#4da3ff]" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
