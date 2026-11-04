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
    <header className="h-11 bg-[#0c1322] border border-[#1a2842] rounded-xl shadow-xl flex items-center justify-between px-3 z-30 select-none shrink-0">
      {/* Left: Branding & Persona Segmented Pills */}
      <div className="flex items-center space-x-3">
        {/* Brand */}
        <div className="flex items-center space-x-2">
          <div className="w-6 h-6 rounded-lg bg-[#121f35] border border-[#23385d] flex items-center justify-center font-mono font-black text-xs text-[#38bdf8] shadow-[0_0_10px_rgba(56,189,248,0.25)]">
            V
          </div>
          <div className="flex flex-col">
            <span className="font-bold tracking-wider text-xs text-slate-100 font-mono leading-none">
              VOXELBENCH
            </span>
            <span className="text-[9px] font-mono text-slate-500 tracking-tight">
              Studio & Rigging
            </span>
          </div>
        </div>

        {/* Persona segmented tabs */}
        <nav className="flex items-center bg-[#070c16] p-0.5 rounded-lg border border-[#1a2842] ml-2">
          {personas.map((p) => {
            const isActive = activePersona === p.id;
            return (
              <button
                key={p.id}
                onClick={() => {
                  onSelectPersona(p.id);
                  sounds.playClick();
                }}
                className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-medium transition-all ${
                  isActive
                    ? 'bg-[#121f35] text-[#38bdf8] border border-[#23385d] shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#0c1322]/60'
                }`}
              >
                <span className={isActive ? 'text-[#38bdf8]' : 'text-slate-400'}>
                  {p.icon}
                </span>
                <span>{p.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Center: History Controls */}
      <div className="flex items-center space-x-1.5">
        {/* Undo / Redo */}
        <div className="flex items-center space-x-0.5 bg-[#070c16] p-0.5 rounded-lg border border-[#1a2842]">
          <button
            onClick={() => {
              onUndo();
              sounds.playClick();
            }}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className={`flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-mono transition ${
              canUndo
                ? 'text-slate-300 hover:text-white hover:bg-[#121f35]'
                : 'text-slate-600 cursor-not-allowed'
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
            className={`flex items-center space-x-1 px-2 py-0.5 rounded text-[11px] font-mono transition ${
              canRedo
                ? 'text-slate-300 hover:text-white hover:bg-[#121f35]'
                : 'text-slate-600 cursor-not-allowed'
            }`}
          >
            <Redo2 className="w-3 h-3" />
            <span>Redo</span>
          </button>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center space-x-1.5">
        <button
          onClick={() => {
            onOpenPresets();
            sounds.playClick();
          }}
          className="flex items-center space-x-1 px-2.5 py-1 text-xs font-mono rounded-lg bg-[#070c16] text-slate-300 hover:text-[#38bdf8] border border-[#1a2842] hover:border-[#23385d] transition shadow-sm"
          title="Open Model Presets"
        >
          <Boxes className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#38bdf8]" />
          <span>Presets</span>
        </button>

        <button
          onClick={() => {
            onNew();
            sounds.playClick();
          }}
          className="flex items-center space-x-1 px-2.5 py-1 text-xs font-mono rounded-lg bg-[#070c16] text-slate-300 hover:text-white border border-[#1a2842] hover:border-[#23385d] transition shadow-sm"
          title="Create New Project"
        >
          <Plus className="w-3.5 h-3.5 text-slate-400" />
          <span>New</span>
        </button>

        <button
          onClick={() => {
            onOpenImport();
            sounds.playClick();
          }}
          className="flex items-center space-x-1 px-2.5 py-1 text-xs font-mono rounded-lg bg-[#070c16] text-slate-300 hover:text-white border border-[#1a2842] hover:border-[#23385d] transition shadow-sm"
          title="Open File (.vox, .json)"
        >
          <FolderOpen className="w-3.5 h-3.5 text-slate-400" />
          <span>Open</span>
        </button>

        <button
          onClick={() => {
            onOpenExport();
            sounds.playClick();
          }}
          className="flex items-center space-x-1.5 px-3 py-1 text-xs font-mono font-medium rounded-lg bg-[#121f35] hover:bg-[#1a2d4f] text-[#38bdf8] border border-[#23385d] hover:border-[#38bdf8]/50 transition shadow-sm"
          title="Export Model (.vox, .obj, .png)"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
