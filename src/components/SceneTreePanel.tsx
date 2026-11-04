/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { SceneNode } from '../types/voxel';
import {
  Plus,
  Eye,
  EyeOff,
  Trash2,
  ChevronLeft,
  ChevronRight,
  FolderTree,
  Box,
  RotateCw,
  Move,
  CornerDownRight,
  Gamepad2,
  Link,
  GripVertical,
  CornerUpLeft,
  ArrowDownToDot,
  Focus,
} from 'lucide-react';
import { sounds } from '../utils/audio';

interface SceneTreePanelProps {
  nodes: SceneNode[];
  activeNodeId: string;
  isolatedNodeId?: string | null;
  onToggleIsolateNode?: (id: string) => void;
  onSelectNode: (id: string) => void;
  onAddChildNode: (parentId: string) => void;
  onAddRootNode: () => void;
  onAddControllerNode?: () => void;
  onSetNodeParent?: (nodeId: string, parentId: string | null) => void;
  onDeleteNode: (id: string) => void;
  onToggleNodeVisibility: (id: string) => void;
  onUpdateNodeTransform: (
    id: string,
    pos: [number, number, number],
    rot: [number, number, number],
    pivot?: [number, number, number]
  ) => void;
}

export const SceneTreePanel: React.FC<SceneTreePanelProps> = ({
  nodes,
  activeNodeId,
  isolatedNodeId,
  onToggleIsolateNode,
  onSelectNode,
  onAddChildNode,
  onAddRootNode,
  onAddControllerNode,
  onSetNodeParent,
  onDeleteNode,
  onToggleNodeVisibility,
  onUpdateNodeTransform,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [isOverRootDropZone, setIsOverRootDropZone] = useState(false);

  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];

  if (isCollapsed) {
    return (
      <div className="shrink-0 flex items-start">
        <button
          onClick={() => setIsCollapsed(false)}
          className="h-10 px-2 rounded-xl bg-[#0c1322] border border-[#1a2842] hover:border-[#38bdf8] text-slate-400 hover:text-[#38bdf8] shadow-lg flex items-center space-x-1 text-xs font-mono transition"
          title="Open Scene Hierarchy"
        >
          <FolderTree className="w-4 h-4 text-[#38bdf8]" />
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // Prevent circular hierarchy: returns true if targetId is the ancestorId or is descendant of ancestorId
  const isDescendant = (allNodes: SceneNode[], targetId: string, ancestorId: string): boolean => {
    if (targetId === ancestorId) return true;
    let curr: string | null = targetId;
    const visited = new Set<string>();
    while (curr) {
      if (curr === ancestorId) return true;
      if (visited.has(curr)) return false;
      visited.add(curr);
      const n = allNodes.find(item => item.id === curr);
      curr = n ? n.parentId : null;
    }
    return false;
  };

  // Build hierarchical tree list with depth for clear visual nesting
  const flattenTree = (
    allNodes: SceneNode[],
    parentId: string | null = null,
    depth: number = 0,
    visited: Set<string> = new Set()
  ): { node: SceneNode; depth: number }[] => {
    const directChildren = allNodes.filter(n => n.parentId === parentId);
    let result: { node: SceneNode; depth: number }[] = [];

    directChildren.forEach(child => {
      if (visited.has(child.id)) return;
      visited.add(child.id);
      result.push({ node: child, depth });
      result = result.concat(flattenTree(allNodes, child.id, depth + 1, visited));
    });

    // If root level, also include any orphaned nodes whose parents don't exist
    if (parentId === null) {
      allNodes.forEach(orphan => {
        if (!visited.has(orphan.id)) {
          visited.add(orphan.id);
          result.push({ node: orphan, depth: 0 });
          result = result.concat(flattenTree(allNodes, orphan.id, 1, visited));
        }
      });
    }

    return result;
  };

  const treeItems = flattenTree(nodes);

  // Drag and Drop handlers
  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedNodeId(id);
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setDraggedNodeId(null);
    setDropTargetId(null);
    setIsOverRootDropZone(false);
  };

  const handleDragOverItem = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedNodeId || draggedNodeId === targetId) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    // Prevent cycles
    if (isDescendant(nodes, targetId, draggedNodeId)) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    e.dataTransfer.dropEffect = 'move';
    if (dropTargetId !== targetId) {
      setDropTargetId(targetId);
    }
  };

  const handleDragLeaveItem = (targetId: string) => {
    if (dropTargetId === targetId) {
      setDropTargetId(null);
    }
  };

  const handleDropOnItem = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedNodeId || draggedNodeId === targetId) return;
    if (isDescendant(nodes, targetId, draggedNodeId)) return;

    onSetNodeParent?.(draggedNodeId, targetId);
    onSelectNode(draggedNodeId);
    sounds.playClick();

    setDraggedNodeId(null);
    setDropTargetId(null);
    setIsOverRootDropZone(false);
  };

  const handleDragOverRootZone = (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggedNodeId) return;
    e.dataTransfer.dropEffect = 'move';
    setIsOverRootDropZone(true);
    setDropTargetId(null);
  };

  const handleDragLeaveRootZone = () => {
    setIsOverRootDropZone(false);
  };

  const handleDropOnRootZone = (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggedNodeId) return;

    onSetNodeParent?.(draggedNodeId, null);
    onSelectNode(draggedNodeId);
    sounds.playClick();

    setDraggedNodeId(null);
    setDropTargetId(null);
    setIsOverRootDropZone(false);
  };

  const draggedNode = nodes.find(n => n.id === draggedNodeId);

  return (
    <aside className="w-68 shrink-0 bg-[#0c1322] border border-[#1a2842] rounded-xl shadow-xl flex flex-col overflow-hidden text-xs text-slate-300 select-none">
      {/* Panel Header */}
      <div className="h-10 px-3 border-b border-[#1a2842] flex items-center justify-between bg-[#080d16]/70">
        <div className="flex items-center space-x-1.5">
          <FolderTree className="w-3.5 h-3.5 text-[#38bdf8]" />
          <span className="font-mono uppercase font-bold text-[10px] tracking-wider text-slate-300">
            Hierarchy
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#121c2d] border border-[#1a2842] text-[#38bdf8]">
            {nodes.length}
          </span>
        </div>

        <div className="flex items-center space-x-1">
          {/* + Controller Button (VoxEdit Master Container) */}
          {onAddControllerNode && (
            <button
              onClick={() => {
                onAddControllerNode();
                sounds.playClick();
              }}
              className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#1e1435] hover:bg-[#2c1d4d] border border-purple-800/60 hover:border-purple-400 text-[10px] text-purple-300 hover:text-white transition"
              title="Create Master Controller node"
            >
              <Gamepad2 className="w-3 h-3 text-purple-400" />
              <span>+ Ctrl</span>
            </button>
          )}

          {/* + Part Button */}
          <button
            onClick={() => {
              onAddRootNode();
              sounds.playClick();
            }}
            className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#121c2d] hover:bg-[#1a2842] border border-[#1a2842] hover:border-[#38bdf8] text-[10px] text-slate-300 hover:text-white transition"
            title="Add new voxel part"
          >
            <Plus className="w-3 h-3 text-[#38bdf8]" />
            <span>+ Part</span>
          </button>

          <button
            onClick={() => setIsCollapsed(true)}
            className="p-1 text-slate-500 hover:text-slate-300 rounded hover:bg-[#121c2d] transition ml-0.5"
            title="Collapse Panel"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Drop Zone for Root Level (Visible when dragging or subtle always) */}
      <div
        onDragOver={handleDragOverRootZone}
        onDragLeave={handleDragLeaveRootZone}
        onDrop={handleDropOnRootZone}
        className={`mx-2 mt-2 px-2 py-1.5 rounded-lg border border-dashed transition flex items-center justify-center space-x-1.5 text-[10px] font-mono ${
          isOverRootDropZone
            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-500/40 shadow-lg scale-[1.01]'
            : draggedNodeId
            ? 'border-[#38bdf8]/50 bg-[#38bdf8]/5 text-[#38bdf8] animate-pulse'
            : 'border-[#1a2842]/70 bg-[#080d16]/40 text-slate-500 hover:border-[#243555]'
        }`}
      >
        <CornerUpLeft className={`w-3 h-3 ${isOverRootDropZone ? 'text-emerald-400' : 'text-slate-500'}`} />
        <span>
          {isOverRootDropZone
            ? `↳ Make "${draggedNode?.name || 'Part'}" a Root object`
            : draggedNodeId
            ? 'Drop here for Root level'
            : 'Root Level (Drop Target)'}
        </span>
      </div>

      {/* Nodes Tree List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {treeItems.map(({ node, depth }) => {
          const isSelected = node.id === activeNodeId;
          const isController = !!node.isController;
          const isDragging = node.id === draggedNodeId;
          const isDropTarget = node.id === dropTargetId && draggedNodeId !== node.id;
          const isInvalidDropTarget =
            !!draggedNodeId && (node.id === draggedNodeId || isDescendant(nodes, node.id, draggedNodeId));

          return (
            <div
              key={node.id}
              draggable={true}
              onDragStart={(e) => handleDragStart(e, node.id)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => handleDragOverItem(e, node.id)}
              onDragLeave={() => handleDragLeaveItem(node.id)}
              onDrop={(e) => handleDropOnItem(e, node.id)}
              onClick={() => {
                onSelectNode(node.id);
                sounds.playClick();
              }}
              style={{ paddingLeft: `${Math.max(4, depth * 14 + 4)}px` }}
              className={`group relative flex flex-col pr-1.5 py-1.5 rounded-lg cursor-pointer transition select-none border ${
                isDropTarget
                  ? isController
                    ? 'border-2 border-purple-400 bg-purple-950/70 text-purple-200 ring-2 ring-purple-500/50 shadow-lg scale-[1.02]'
                    : 'border-2 border-[#38bdf8] bg-[#38bdf8]/20 text-white ring-2 ring-[#38bdf8]/50 shadow-lg scale-[1.02]'
                  : isDragging
                  ? 'opacity-40 border-dashed border-slate-500 bg-[#070b12] scale-[0.98]'
                  : isSelected
                  ? isController
                    ? 'bg-[#1e153b] border-purple-500 text-purple-300 shadow-[0_0_8px_rgba(168,85,247,0.25)] font-medium'
                    : 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8] shadow-sm font-medium'
                  : isController
                  ? 'bg-[#150f28]/60 border-purple-900/40 hover:border-purple-600/70 text-purple-300/90'
                  : 'bg-[#080d16]/50 border-transparent hover:border-[#1a2842] hover:bg-[#0f1828] text-slate-300'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center space-x-1 truncate flex-1 min-w-0">
                  {/* Drag Handle */}
                  <div
                    className="p-0.5 text-slate-600 group-hover:text-slate-400 cursor-grab active:cursor-grabbing hover:bg-[#121c2d] rounded transition shrink-0"
                    title="Drag to reorder hierarchy"
                  >
                    <GripVertical className="w-3 h-3" />
                  </div>

                  {depth > 0 && (
                    <CornerDownRight className="w-3 h-3 text-slate-600 shrink-0" />
                  )}

                  {isController ? (
                    <Gamepad2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-purple-400' : 'text-purple-500'
                      }`}
                    />
                  ) : (
                    <Box
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-[#38bdf8]' : 'text-slate-500'
                      }`}
                    />
                  )}

                  <span className="truncate text-[11px] font-mono leading-tight">
                    {node.name}
                  </span>

                  {isController && (
                    <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-purple-950/80 border border-purple-800 text-purple-300 uppercase shrink-0 font-bold">
                      Master
                    </span>
                  )}
                </div>

                <div className="flex items-center space-x-0.5 shrink-0 opacity-80 group-hover:opacity-100 ml-1">
                  {/* Quick Unparent Button if node is child */}
                  {node.parentId && onSetNodeParent && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetNodeParent(node.id, null);
                        sounds.playClick();
                      }}
                      className="p-0.5 text-slate-500 hover:text-emerald-400 transition"
                      title="Detach to Root Level"
                    >
                      <CornerUpLeft className="w-3 h-3" />
                    </button>
                  )}

                  {/* Solo Focus / Isolation Button */}
                  {onToggleIsolateNode && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleIsolateNode(node.id);
                      }}
                      className={`p-0.5 rounded transition ${
                        isolatedNodeId === node.id
                          ? 'text-amber-300 bg-amber-500/20 border border-amber-500/50 shadow-[0_0_8px_rgba(245,158,11,0.3)]'
                          : 'text-slate-500 hover:text-[#38bdf8] hover:bg-[#121c2d]'
                      }`}
                      title={isolatedNodeId === node.id ? 'Exit Solo Mode (Esc)' : 'Isolate part for solo editing'}
                    >
                      <Focus className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleNodeVisibility(node.id);
                      sounds.playClick();
                    }}
                    className="p-0.5 text-slate-400 hover:text-slate-200 transition"
                    title={node.visible ? 'Hide' : 'Show'}
                  >
                    {node.visible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                    )}
                  </button>

                  {nodes.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNode(node.id);
                        sounds.playClick();
                      }}
                      className="p-0.5 text-slate-500 hover:text-red-400 transition"
                      title="Delete part"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Active Drop Highlight Hint */}
              {isDropTarget && (
                <div className="mt-1 px-1.5 py-0.5 rounded bg-black/60 border border-current text-[9px] font-mono flex items-center space-x-1 text-white animate-pulse">
                  <ArrowDownToDot className="w-3 h-3 text-[#38bdf8]" />
                  <span>
                    ↳ Reparent under &quot;{node.name}&quot;
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Helper text at bottom */}
      <div className="px-2.5 py-1 text-[9px] font-mono text-slate-500 border-t border-[#1a2842]/50 bg-[#070b12]/50 flex items-center justify-between">
        <span>💡 Drag &amp; Drop to reparent nodes</span>
      </div>

      {/* Selected Node Transform Inspector & Parenting at Bottom */}
      {activeNode && (
        <div className="p-2.5 border-t border-[#1a2842] bg-[#080d16]/80 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-1 truncate max-w-[140px]">
              {activeNode.isController ? (
                <Gamepad2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              ) : (
                <Box className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
              )}
              <span className="font-mono text-[10px] text-slate-200 font-semibold truncate">
                {activeNode.name}
              </span>
            </div>

            <button
              onClick={() => {
                onAddChildNode(activeNode.id);
                sounds.playClick();
              }}
              className="px-1.5 py-0.5 rounded bg-[#121c2d] hover:bg-[#1a2842] border border-[#1a2842] text-[9px] font-mono text-[#38bdf8] flex items-center space-x-1"
              title="Add child part to this node"
            >
              <span>+ Sub-part</span>
            </button>
          </div>

          {/* Parent Controller Selector & Unparent Button */}
          {onSetNodeParent && (
            <div className="flex items-center space-x-1 bg-[#0d1627] px-2 py-1 rounded border border-[#1a2842]">
              <Link className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="text-[9px] font-mono text-slate-400 shrink-0">Parent:</span>
              <select
                value={activeNode.parentId || ''}
                onChange={(e) => {
                  const val = e.target.value === '' ? null : e.target.value;
                  onSetNodeParent(activeNode.id, val);
                }}
                className="bg-transparent text-[10px] font-mono text-[#38bdf8] outline-none cursor-pointer flex-1 truncate"
              >
                <option value="" className="bg-[#0c1322] text-slate-300">
                  (No Parent / Root)
                </option>
                {nodes
                  .filter(n => n.id !== activeNode.id && !isDescendant(nodes, n.id, activeNode.id))
                  .map(n => (
                    <option key={n.id} value={n.id} className="bg-[#0c1322] text-slate-300">
                      {n.isController ? `🎮 ${n.name}` : n.name}
                    </option>
                  ))}
              </select>

              {activeNode.parentId && (
                <button
                  onClick={() => onSetNodeParent(activeNode.id, null)}
                  className="px-1 py-0.2 rounded bg-[#121c2d] hover:bg-[#1a2842] border border-[#1a2842] text-[9px] font-mono text-emerald-400 shrink-0"
                  title="Detach from parent"
                >
                  Unparent
                </button>
              )}
            </div>
          )}

          {/* Transform Numeric Controls */}
          <div className="space-y-1.5 pt-1 border-t border-[#1a2842]/60">
            {/* Position */}
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-slate-400 flex items-center space-x-1">
                <Move className="w-3 h-3 text-[#38bdf8]" />
                <span>Position</span>
              </span>
              <div className="flex items-center space-x-1">
                {['X', 'Y', 'Z'].map((axis, i) => (
                  <div key={axis} className="flex items-center bg-[#070c16] px-1 py-0.5 rounded border border-[#1a2842]">
                    <span className="text-[9px] text-slate-500 mr-1">{axis}</span>
                    <input
                      type="number"
                      step="0.5"
                      value={activeNode.position[i]}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        const pos = [...activeNode.position] as [number, number, number];
                        pos[i] = val;
                        onUpdateNodeTransform(activeNode.id, pos, activeNode.rotation, activeNode.pivot);
                      }}
                      className="w-8 bg-transparent text-[10px] font-mono text-slate-200 outline-none text-right"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Rotation */}
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-slate-400 flex items-center space-x-1">
                <RotateCw className="w-3 h-3 text-emerald-400" />
                <span>Rotation</span>
              </span>
              <div className="flex items-center space-x-1">
                {['X', 'Y', 'Z'].map((axis, i) => (
                  <div key={axis} className="flex items-center bg-[#070c16] px-1 py-0.5 rounded border border-[#1a2842]">
                    <span className="text-[9px] text-slate-500 mr-1">{axis}</span>
                    <input
                      type="number"
                      step="5"
                      value={activeNode.rotation[i]}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        const rot = [...activeNode.rotation] as [number, number, number];
                        rot[i] = val;
                        onUpdateNodeTransform(activeNode.id, activeNode.position, rot, activeNode.pivot);
                      }}
                      className="w-8 bg-transparent text-[10px] font-mono text-slate-200 outline-none text-right"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
