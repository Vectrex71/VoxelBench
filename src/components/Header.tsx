/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo } from 'react';
import { WorkspacePersona } from '../types/voxel';
import {
  Hammer,
  Palette,
  Film,
  Camera,
  FolderOpen,
  Save,
  Plus,
  Undo2,
  Redo2,
  Boxes,
  Square,
  Library,
  Maximize2,
  Heart,
} from 'lucide-react';
import { sounds } from '../utils/audio';

const WalkIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="13" cy="4.5" r="2" />
    <path d="M12.5 8.5 10.5 14l4 3 1 4.5" />
    <path d="M10.5 14 7.5 21.5" />
    <path d="M8 12.5 11.5 9.5 15 11l2.5-1.5" />
  </svg>
);

interface HeaderProps {
  activePersona: WorkspacePersona;
  onSelectPersona: (persona: WorkspacePersona) => void;
  isPlayMode: boolean;
  onTogglePlayMode: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onNew: () => void;
  onOpenLibrary?: () => void;
  onOpenPresets: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
  onOpenLanding?: () => void;
  onEnterShowcase?: () => void;
  onOpenSupport?: () => void;
  showPlayMode?: boolean;
}

export const Header: React.FC<HeaderProps> = memo(({
  activePersona,
  onSelectPersona,
  isPlayMode,
  onTogglePlayMode,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onNew,
  onOpenLibrary,
  onOpenPresets,
  onOpenImport,
  onOpenExport,
  onOpenLanding,
  onEnterShowcase,
  onOpenSupport,
  showPlayMode = true,
}) => {
  const personas: { id: WorkspacePersona; label: string; icon: React.ReactNode }[] = [
    { id: 'edit', label: 'Edit', icon: <Hammer className="w-3.5 h-3.5" /> },
    { id: 'paint', label: 'Paint', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'animate', label: 'Animate', icon: <Film className="w-3.5 h-3.5" /> },
    { id: 'render', label: 'Render', icon: <Camera className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="h-10 bg-[#181a1f] border-b border-[#2a2e36] flex items-center justify-between px-3 z-30 select-none shrink-0">
      {/* Left: Sober DCC Wordmark & Workspace Mode Switcher */}
      <div className="flex items-center space-x-4">
        {onOpenLanding ? (
          <button
            type="button"
            onClick={() => {
              onOpenLanding();
              sounds.playClick();
            }}
            title="Back to VoxelBench Overview"
            className="font-semibold tracking-[0.14em] text-[11px] text-zinc-200 hover:text-[#4da3ff] transition-colors uppercase cursor-pointer"
          >
            VOXELBENCH
          </button>
        ) : (
          <span className="font-semibold tracking-[0.14em] text-[11px] text-zinc-200 uppercase">
            VOXELBENCH
          </span>
        )}

        <nav data-tour="persona-bar" className="flex items-center bg-[#121418] border border-[#2a2e36]">
          {personas.map((p) => {
            const isActive = !isPlayMode && activePersona === p.id;
            return (
              <button
                key={p.id}
                type="button"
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
          type="button"
          onClick={() => {
            onUndo();
          }}
          disabled={!canUndo}
          title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          aria-label="Undo"
          className={`flex items-center justify-center px-2 py-1.5 border-r border-[#2a2e36] transition-colors ${
            canUndo
              ? 'text-zinc-300 hover:text-white hover:bg-[#1e2128] cursor-pointer'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            onRedo();
          }}
          disabled={!canRedo}
          title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y / Ctrl+Shift+Z)` : 'Redo (Ctrl+Y / Ctrl+Shift+Z)'}
          aria-label="Redo"
          className={`flex items-center justify-center px-2 py-1.5 transition-colors ${
            canRedo
              ? 'text-zinc-300 hover:text-white hover:bg-[#1e2128] cursor-pointer'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Right: Project & Export */}
      <div data-tour="file-actions" className="flex items-center space-x-1.5">
        {showPlayMode && (
          <button
            onClick={() => {
              onTogglePlayMode();
              sounds.playClick();
            }}
            className={`flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium border transition-colors ${
              isPlayMode
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/70 hover:bg-emerald-900/80'
                : 'bg-[#1f2229] text-zinc-300 hover:text-white border-[#2a2e36] hover:border-emerald-500/50'
            }`}
            title={isPlayMode ? 'Exit 1st-Person Walk Mode' : '1st-Person Walk, Jump & Fly Around Scene (6-Voxel Scale)'}
          >
            {isPlayMode ? (
              <Square className="w-3 h-3 fill-current text-emerald-300" />
            ) : (
              <WalkIcon className="w-3.5 h-3.5 text-emerald-400" />
            )}
            <span>{isPlayMode ? 'Exit Walk' : 'Walk'}</span>
          </button>
        )}

        {onEnterShowcase && !isPlayMode && (
          <button
            onClick={() => {
              onEnterShowcase();
              sounds.playClick();
            }}
            className="flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#1f2229] text-zinc-200 hover:text-white border border-[#2a2e36] hover:border-[#4da3ff] transition-colors"
            title="Fullscreen Lighttracer-Style Showcase Mode"
          >
            <Maximize2 className="w-3 h-3 text-[#4da3ff]" />
            <span>Showcase</span>
          </button>
        )}

        {onOpenLibrary && (
          <button
            onClick={() => {
              onOpenLibrary();
              sounds.playClick();
            }}
            className="flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#1f2229] text-zinc-300 hover:text-white border border-[#2a2e36] hover:border-[#3c424e] transition-colors"
            title="Local Project Browser & Saved Library"
          >
            <Library className="w-3.5 h-3.5 text-[#4da3ff]" />
            <span>Library</span>
          </button>
        )}

        <button
          onClick={() => {
            onOpenPresets();
            sounds.playClick();
          }}
          className="flex items-center space-x-1.5 px-2.5 py-1 text-[11px] font-medium bg-[#1f2229] text-zinc-300 hover:text-white border border-[#2a2e36] hover:border-[#3c424e] transition-colors"
          title="Open Rig Templates & Examples"
        >
          <Boxes className="w-3.5 h-3.5 text-zinc-400" />
          <span>Examples</span>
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
          title="Open (.vxbn, .vox)"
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
          title="Export (.vxbn, .vox, .obj, .glb, .gltf, .png)"
        >
          <Save className="w-3.5 h-3.5 text-[#4da3ff]" />
          <span>Export</span>
        </button>

        {onOpenSupport && (
          <button
            onClick={() => {
              onOpenSupport();
              sounds.playClick();
            }}
            className="flex items-center justify-center px-2 py-1 text-[11px] font-medium bg-[#1f2229] text-zinc-400 hover:text-rose-300 border border-[#2a2e36] hover:border-rose-400/50 transition-colors"
            title="Support VoxelBench (100% Free & Voluntary)"
            aria-label="Support VoxelBench"
          >
            <Heart className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </header>
  );
});
