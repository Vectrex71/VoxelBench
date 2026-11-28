/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useMemo, useState } from 'react';
import { PaletteColor, SceneNode } from '../types/voxel';
import {
  Box,
  Copy,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import {
  countNodeVoxels,
  getPaletteThumbSignature,
  renderPartThumbnail,
} from '../utils/partThumbnail';

interface PartsLibraryViewProps {
  nodes: SceneNode[];
  activeNodeId: string;
  isolatedNodeId?: string | null;
  palette: PaletteColor[];
  onSelectNode: (id: string) => void;
  onSoloEditNode: (id: string) => void;
  onDuplicateNode: (id: string) => void;
  onMirrorDuplicateNode: (id: string) => void;
  onDuplicateLinkedNode?: (id: string) => void;
  onToggleNodeVisibility: (id: string) => void;
  onDeleteNode: (id: string) => void;
  onAddPart: () => void;
  onRenameNode?: (id: string, name: string) => void;
}

interface PartCardProps {
  node: SceneNode;
  isSelected: boolean;
  isSoloed: boolean;
  canDelete: boolean;
  palette: PaletteColor[];
  paletteSig: string;
  onSelect: () => void;
  onSoloEdit: () => void;
  onDuplicate: () => void;
  onMirrorDuplicate: () => void;
  onDuplicateLinked?: () => void;
  onToggleVisibility: () => void;
  onDelete: () => void;
  onRename?: (name: string) => void;
}

const PartCard: React.FC<PartCardProps> = memo(({
  node,
  isSelected,
  isSoloed,
  canDelete,
  palette,
  paletteSig,
  onSelect,
  onSoloEdit,
  onDuplicate,
  onMirrorDuplicate,
  onDuplicateLinked,
  onToggleVisibility,
  onDelete,
  onRename,
}) => {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(node.name);

  const { thumbUrl, voxelCount } = useMemo(() => {
    return {
      thumbUrl: renderPartThumbnail(node, palette, paletteSig, 144),
      voxelCount: countNodeVoxels(node),
    };
  }, [node.id, node.voxelVersion, node.voxels, node.size, paletteSig]);

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== node.name && onRename) {
      onRename(trimmed);
    }
    setEditing(false);
  };

  return (
    <div
      className={`group flex flex-col border transition-colors overflow-hidden ${
        isSoloed
          ? 'bg-[#211d15] border-amber-400/80'
          : isSelected
            ? 'bg-[#1a2433] border-[#4da3ff]'
            : 'bg-[#121418] border-[#2a2e36] hover:border-[#3e4654]'
      } ${!node.visible ? 'opacity-50' : ''}`}
    >
      {/* 3D Isometric Part Preview */}
      <div
        onClick={() => {
          onSelect();
          sounds.playClick();
        }}
        onDoubleClick={() => {
          onSoloEdit();
          sounds.playClick();
        }}
        title={`${node.name} — Click to select, double-click to Solo Edit`}
        className="relative aspect-square w-full cursor-pointer flex items-center justify-center overflow-hidden border-b border-[#232730]"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, #232833 0%, #161920 62%, #101217 100%)',
        }}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={node.name}
            draggable={false}
            className="w-full h-full object-contain p-1 select-none group-hover:scale-105 transition-transform duration-150"
          />
        ) : (
          <div className="flex flex-col items-center justify-center space-y-1 text-zinc-600">
            <Box className="w-6 h-6 opacity-60" />
            <span className="text-[9px] font-mono uppercase">Empty</span>
          </div>
        )}

        {/* Top-left Badges (Solo / Linked) */}
        <div className="absolute top-1 left-1 flex items-center space-x-1 pointer-events-none">
          {isSoloed && (
            <span className="px-1 py-0 bg-amber-500/90 text-black text-[8px] font-mono font-bold uppercase tracking-wide">
              SOLO
            </span>
          )}
          {node.linkedGroupId && (
            <span className="px-1 py-0 bg-cyan-950/90 border border-cyan-500/50 text-cyan-300 text-[8px] font-mono uppercase">
              LINK
            </span>
          )}
        </div>

        {/* Top-right Quick Visibility Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleVisibility();
            sounds.playClick();
          }}
          className={`absolute top-1 right-1 p-0.5 bg-[#121418]/80 border border-[#2a2e36] transition ${
            node.visible
              ? 'text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-white'
              : 'text-zinc-500 opacity-100 hover:text-zinc-200'
          }`}
          title={node.visible ? 'Hide Part' : 'Show Part'}
        >
          {node.visible ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
        </button>

        {/* Bottom-right Voxel Count Badge */}
        {voxelCount > 0 && (
          <span className="absolute bottom-1 right-1 px-1 py-0 bg-black/70 text-[8px] font-mono text-zinc-400 pointer-events-none">
            {voxelCount.toLocaleString()}
          </span>
        )}
      </div>

      {/* Part Title */}
      <div className="px-1.5 pt-1 pb-0.5">
        {editing ? (
          <input
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') setEditing(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-[#0e1014] border border-[#4da3ff] text-[10px] text-zinc-100 px-1 py-0 outline-none"
          />
        ) : (
          <div
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (onRename) {
                setDraftName(node.name);
                setEditing(true);
              }
            }}
            className={`text-[10px] truncate text-center font-medium ${
              isSoloed ? 'text-amber-200' : isSelected ? 'text-white' : 'text-zinc-300'
            }`}
            title={`${node.name} (double-click to rename)`}
          >
            {node.name}
          </div>
        )}
      </div>

      {/* VoxEdit-style Quick Action Strip */}
      <div className="grid grid-cols-5 border-t border-[#232730] bg-[#15181e]">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSoloEdit();
            sounds.playClick();
          }}
          className={`flex items-center justify-center py-1 border-r border-[#232730] transition ${
            isSoloed
              ? 'bg-amber-500/20 text-amber-300'
              : 'text-zinc-400 hover:text-[#4da3ff] hover:bg-[#1e2430]'
          }`}
          title={isSoloed ? 'Exit Solo Edit' : 'Solo Edit Part (isolate & sculpt)'}
        >
          <Pencil className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMirrorDuplicate();
            sounds.playClick();
          }}
          className="flex items-center justify-center py-1 border-r border-[#232730] text-zinc-400 hover:text-emerald-300 hover:bg-[#1e2430] transition"
          title="Mirror Copy L↔R (duplicate + X-flip + smart Left/Right rename)"
        >
          <FlipHorizontal2 className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDuplicate();
            sounds.playClick();
          }}
          className="flex items-center justify-center py-1 border-r border-[#232730] text-zinc-400 hover:text-white hover:bg-[#1e2430] transition"
          title="Duplicate Part"
        >
          <Copy className="w-3 h-3" />
        </button>

        <button
          type="button"
          disabled={!onDuplicateLinked}
          onClick={(e) => {
            e.stopPropagation();
            onDuplicateLinked?.();
            sounds.playClick();
          }}
          className={`flex items-center justify-center py-1 border-r border-[#232730] transition ${
            node.linkedGroupId
              ? 'text-cyan-400 hover:text-cyan-200 hover:bg-[#1e2430]'
              : 'text-zinc-400 hover:text-cyan-300 hover:bg-[#1e2430]'
          }`}
          title="Duplicate Linked Instance (edits sync live across linked copies)"
        >
          <Link2 className="w-3 h-3" />
        </button>

        <button
          type="button"
          disabled={!canDelete}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
            sounds.playClick();
          }}
          className={`flex items-center justify-center py-1 transition ${
            canDelete
              ? 'text-zinc-500 hover:text-red-400 hover:bg-red-950/40'
              : 'text-zinc-700 cursor-not-allowed'
          }`}
          title={canDelete ? 'Delete Part' : 'Cannot delete last node'}
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
});

export const PartsLibraryView: React.FC<PartsLibraryViewProps> = memo(({
  nodes,
  activeNodeId,
  isolatedNodeId,
  palette,
  onSelectNode,
  onSoloEditNode,
  onDuplicateNode,
  onMirrorDuplicateNode,
  onDuplicateLinkedNode,
  onToggleNodeVisibility,
  onDeleteNode,
  onAddPart,
  onRenameNode,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const paletteSig = useMemo(() => getPaletteThumbSignature(palette), [palette]);

  const voxelParts = useMemo(
    () => nodes.filter(n => !n.isController),
    [nodes]
  );

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return voxelParts;
    return voxelParts.filter(n => n.name.toLowerCase().includes(q));
  }, [voxelParts, searchQuery]);

  return (
    <div className="space-y-2.5">
      {/* Header Row: Count + Add Part */}
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
          Parts Library ({voxelParts.length})
        </span>
        <button
          type="button"
          onClick={() => {
            onAddPart();
            sounds.playClick();
          }}
          className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] text-[10px] font-medium text-white transition"
          title="Add New Voxel Part"
        >
          <Plus className="w-3 h-3 text-[#4da3ff]" />
          <span>New Part</span>
        </button>
      </div>

      {/* Compact Filter Bar */}
      {voxelParts.length > 4 && (
        <div className="flex items-center bg-[#121418] border border-[#2a2e36] focus-within:border-[#4da3ff] px-1.5 py-1 space-x-1.5">
          <Search className="w-3 h-3 text-zinc-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter parts..."
            className="flex-1 bg-transparent text-[10px] text-zinc-200 placeholder:text-zinc-600 outline-none min-w-0"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-zinc-500 hover:text-zinc-200"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* 2-Column Isometric Thumbnail Grid */}
      {filteredParts.length === 0 ? (
        <div className="p-4 bg-[#121418] border border-[#2a2e36] text-center text-[10px] text-zinc-500 font-mono">
          {voxelParts.length === 0 ? 'No voxel parts in scene.' : 'No matching parts.'}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          {filteredParts.map(node => (
            <PartCard
              key={node.id}
              node={node}
              isSelected={node.id === activeNodeId}
              isSoloed={isolatedNodeId === node.id}
              canDelete={nodes.length > 1}
              palette={palette}
              paletteSig={paletteSig}
              onSelect={() => onSelectNode(node.id)}
              onSoloEdit={() => onSoloEditNode(node.id)}
              onDuplicate={() => onDuplicateNode(node.id)}
              onMirrorDuplicate={() => onMirrorDuplicateNode(node.id)}
              onDuplicateLinked={
                onDuplicateLinkedNode ? () => onDuplicateLinkedNode(node.id) : undefined
              }
              onToggleVisibility={() => onToggleNodeVisibility(node.id)}
              onDelete={() => onDeleteNode(node.id)}
              onRename={onRenameNode ? (name) => onRenameNode(node.id, name) : undefined}
            />
          ))}
        </div>
      )}

      {/* Quick Hint Legend */}
      <div className="pt-1.5 border-t border-[#232730] text-[9px] text-zinc-500 leading-relaxed flex flex-wrap gap-x-2.5 gap-y-0.5">
        <span><strong className="text-zinc-400">2× Click / Pencil</strong>: Solo Edit</span>
        <span><strong className="text-zinc-400">Mirror</strong>: L↔R Copy</span>
      </div>
    </div>
  );
});
