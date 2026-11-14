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
  SlidersHorizontal,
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
  onRenameNode?: (id: string, name: string) => void;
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
  onRenameNode,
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
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];

  const toggleCollapse = (collapsed: boolean) => {
    setIsCollapsed(collapsed);
    sounds.playClick();
  };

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
    if (!draggedNodeId || draggedNodeId === targetId || isDescendant(nodes, targetId, draggedNodeId)) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }
    e.dataTransfer.dropEffect = 'move';
    if (dropTargetId !== targetId) setDropTargetId(targetId);
  };

  const handleDragLeaveItem = (targetId: string) => {
    if (dropTargetId === targetId) setDropTargetId(null);
  };

  const handleDropOnItem = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedNodeId || draggedNodeId === targetId || isDescendant(nodes, targetId, draggedNodeId)) return;
    onSetNodeParent?.(draggedNodeId, targetId);
    onSelectNode(draggedNodeId);
    sounds.playClick();
    handleDragEnd();
  };

  const handleDragOverRootZone = (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggedNodeId) return;
    e.dataTransfer.dropEffect = 'move';
    setIsOverRootDropZone(true);
    setDropTargetId(null);
  };

  const handleDropOnRootZone = (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggedNodeId) return;
    onSetNodeParent?.(draggedNodeId, null);
    onSelectNode(draggedNodeId);
    sounds.playClick();
    handleDragEnd();
  };

  const commitRename = () => {
    if (editingNodeId && editingName.trim() && onRenameNode) {
      onRenameNode(editingNodeId, editingName.trim());
    }
    setEditingNodeId(null);
  };

  const draggedNode = nodes.find(n => n.id === draggedNodeId);

  return (
    <aside
      className={`relative shrink-0 bg-[#181a1f] border-r border-[#2a2e36] overflow-hidden text-xs text-zinc-300 select-none transition-[width] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isCollapsed ? 'w-8' : 'w-64'
      }`}
    >
      {/* Collapsed Rail Overlay */}
      <div
        onClick={() => isCollapsed && toggleCollapse(false)}
        className={`absolute inset-0 z-10 flex flex-col items-center py-2 space-y-3 bg-[#181a1f] cursor-pointer transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed
            ? 'opacity-100 translate-x-0 pointer-events-auto delay-75'
            : 'opacity-0 -translate-x-2 pointer-events-none'
        }`}
        title="Open Outliner"
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(false);
          }}
          className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-[#22252c] transition"
          title="Open Outliner"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <span className="text-[9px] font-mono uppercase tracking-[0.22em] text-zinc-500 [writing-mode:vertical-rl] rotate-180">
          Outliner
        </span>
      </div>

      {/* Fixed-width Inner Sheet (slides without text reflow) */}
      <div
        className={`w-64 h-full flex flex-col transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed
            ? '-translate-x-6 opacity-0 pointer-events-none'
            : 'translate-x-0 opacity-100 pointer-events-auto'
        }`}
      >
        {/* Header */}
        <div className="h-9 px-2.5 border-b border-[#2a2e36] flex items-center justify-between bg-[#14161a] shrink-0">
          <div className="flex items-center space-x-1.5">
            <FolderTree className="w-3.5 h-3.5 text-zinc-400" />
            <span className="uppercase font-semibold text-[10px] tracking-wider text-zinc-300">
              Outliner
            </span>
            <span className="text-[10px] font-mono text-zinc-500">
              {nodes.length}
            </span>
          </div>

          <div className="flex items-center space-x-1">
            {onAddControllerNode && (
              <button
                onClick={() => {
                  onAddControllerNode();
                  sounds.playClick();
                }}
                className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#1f2229] hover:bg-[#282c35] border border-[#2a2e36] hover:border-[#3c424e] text-[10px] text-zinc-300 transition"
                title="Add Rig Controller (Master)"
              >
                <SlidersHorizontal className="w-3 h-3 text-amber-400" />
                <span>Ctrl</span>
              </button>
            )}

            <button
              onClick={() => {
                onAddRootNode();
                sounds.playClick();
              }}
              className="flex items-center space-x-1 px-1.5 py-0.5 bg-[#1f2229] hover:bg-[#282c35] border border-[#2a2e36] hover:border-[#3c424e] text-[10px] text-zinc-300 transition"
              title="Add Voxel Object"
            >
              <Plus className="w-3 h-3 text-[#4da3ff]" />
              <span>Part</span>
            </button>

            <button
              onClick={() => toggleCollapse(true)}
              className="p-1 text-zinc-500 hover:text-zinc-200 transition"
              title="Collapse Outliner"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

      {/* Root Drop Target (only visible while dragging) */}
      {draggedNodeId && (
        <div
          onDragOver={handleDragOverRootZone}
          onDragLeave={() => setIsOverRootDropZone(false)}
          onDrop={handleDropOnRootZone}
          className={`mx-2 mt-2 px-2 py-1 border border-dashed transition flex items-center justify-center space-x-1.5 text-[10px] ${
            isOverRootDropZone
              ? 'border-emerald-400 bg-emerald-950/50 text-emerald-200'
              : 'border-[#4da3ff]/60 bg-[#1f2630] text-[#4da3ff]'
          }`}
        >
          <CornerUpLeft className="w-3 h-3" />
          <span>
            {isOverRootDropZone
              ? `Detach "${draggedNode?.name || 'Node'}" to Root`
              : 'Drop here for Root level'}
          </span>
        </div>
      )}

      {/* Scene Graph List */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {treeItems.map(({ node, depth }) => {
          const isSelected = node.id === activeNodeId;
          const isController = !!node.isController;
          const isDragging = node.id === draggedNodeId;
          const isDropTarget = node.id === dropTargetId && draggedNodeId !== node.id;

          return (
            <div
              key={node.id}
              draggable={editingNodeId !== node.id}
              onDragStart={(e) => handleDragStart(e, node.id)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => handleDragOverItem(e, node.id)}
              onDragLeave={() => handleDragLeaveItem(node.id)}
              onDrop={(e) => handleDropOnItem(e, node.id)}
              onClick={() => {
                onSelectNode(node.id);
                sounds.playClick();
              }}
              onDoubleClick={() => {
                if (onRenameNode) {
                  setEditingNodeId(node.id);
                  setEditingName(node.name);
                }
              }}
              style={{ paddingLeft: `${Math.max(4, depth * 12 + 4)}px` }}
              className={`group relative flex flex-col pr-1.5 py-1 cursor-pointer transition-colors select-none border ${
                isDropTarget
                  ? 'border-[#4da3ff] bg-[#253244] text-white'
                  : isDragging
                  ? 'opacity-40 border-dashed border-zinc-500 bg-[#121418]'
                  : isSelected
                  ? 'bg-[#253244] border-[#3b5272] text-white font-medium'
                  : 'bg-transparent border-transparent hover:bg-[#1f2229] text-zinc-300'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center space-x-1 truncate flex-1 min-w-0">
                  <div
                    className="p-0.5 text-zinc-600 group-hover:text-zinc-400 cursor-grab active:cursor-grabbing shrink-0"
                    title="Drag to reparent"
                  >
                    <GripVertical className="w-3 h-3" />
                  </div>

                  {depth > 0 && (
                    <CornerDownRight className="w-3 h-3 text-zinc-600 shrink-0" />
                  )}

                  {isController ? (
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  ) : (
                    <Box className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-[#4da3ff]' : 'text-zinc-500'}`} />
                  )}

                  {editingNodeId === node.id ? (
                    <input
                      autoFocus
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename();
                        if (e.key === 'Escape') setEditingNodeId(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="bg-[#121418] border border-[#4da3ff] text-zinc-100 text-[11px] px-1 py-0 outline-none flex-1 min-w-0"
                    />
                  ) : (
                    <span className="truncate text-[11px] leading-tight" title="Double-click to rename">
                      {node.name}
                    </span>
                  )}

                  {isController && (
                    <span className="text-[9px] font-mono text-amber-400/80 uppercase shrink-0">
                      [CTRL]
                    </span>
                  )}
                </div>

                <div className="flex items-center space-x-0.5 shrink-0 opacity-75 group-hover:opacity-100 ml-1">
                  {node.parentId && onSetNodeParent && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetNodeParent(node.id, null);
                        sounds.playClick();
                      }}
                      className="p-0.5 text-zinc-500 hover:text-zinc-200 transition"
                      title="Unparent to Root"
                    >
                      <CornerUpLeft className="w-3 h-3" />
                    </button>
                  )}

                  {onToggleIsolateNode && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleIsolateNode(node.id);
                      }}
                      className={`p-0.5 transition ${
                        isolatedNodeId === node.id
                          ? 'text-amber-300 bg-amber-950/80'
                          : 'text-zinc-500 hover:text-[#4da3ff]'
                      }`}
                      title={isolatedNodeId === node.id ? 'Exit Solo (Esc)' : 'Solo Edit Part (I)'}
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
                    className="p-0.5 text-zinc-400 hover:text-zinc-100 transition"
                    title={node.visible ? 'Hide' : 'Show'}
                  >
                    {node.visible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-zinc-600" />
                    )}
                  </button>

                  {nodes.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNode(node.id);
                        sounds.playClick();
                      }}
                      className="p-0.5 text-zinc-500 hover:text-red-400 transition"
                      title="Delete Node"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isDropTarget && (
                <div className="mt-1 px-1.5 py-0.5 bg-[#121418] border border-[#4da3ff]/50 text-[9px] font-mono flex items-center space-x-1 text-zinc-200">
                  <ArrowDownToDot className="w-3 h-3 text-[#4da3ff]" />
                  <span>Parent under &quot;{node.name}&quot;</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Active Node Transform Inspector */}
      {activeNode && (
        <div className="p-2.5 border-t border-[#2a2e36] bg-[#14161a] flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-1.5 truncate max-w-[145px]">
              {activeNode.isController ? (
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Box className="w-3.5 h-3.5 text-[#4da3ff] shrink-0" />
              )}
              <span className="text-[11px] text-zinc-200 font-medium truncate">
                {activeNode.name}
              </span>
            </div>

            <button
              onClick={() => {
                onAddChildNode(activeNode.id);
                sounds.playClick();
              }}
              className="px-1.5 py-0.5 bg-[#1f2229] hover:bg-[#282c35] border border-[#2a2e36] text-[10px] text-zinc-300 hover:text-white"
              title="Add Child Part"
            >
              + Child
            </button>
          </div>

          {onSetNodeParent && (
            <div className="flex items-center space-x-1.5 bg-[#121418] px-2 py-1 border border-[#2a2e36]">
              <Link className="w-3 h-3 text-zinc-500 shrink-0" />
              <span className="text-[10px] text-zinc-500 shrink-0">Parent</span>
              <select
                value={activeNode.parentId || ''}
                onChange={(e) => {
                  const val = e.target.value === '' ? null : e.target.value;
                  onSetNodeParent(activeNode.id, val);
                }}
                className="bg-transparent text-[10px] text-zinc-200 outline-none cursor-pointer flex-1 truncate"
              >
                <option value="" className="bg-[#181a1f] text-zinc-300">
                  Root (None)
                </option>
                {nodes
                  .filter(n => n.id !== activeNode.id && !isDescendant(nodes, n.id, activeNode.id))
                  .map(n => (
                    <option key={n.id} value={n.id} className="bg-[#181a1f] text-zinc-300">
                      {n.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {/* Numeric Transform */}
          <div className="space-y-1.5 pt-1 border-t border-[#2a2e36]">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-400 flex items-center space-x-1">
                <Move className="w-3 h-3 text-zinc-500" />
                <span>Pos</span>
              </span>
              <div className="flex items-center space-x-1">
                {['X', 'Y', 'Z'].map((axis, i) => (
                  <div key={axis} className="flex items-center bg-[#121418] px-1 py-0.5 border border-[#2a2e36]">
                    <span className="text-[9px] font-mono text-zinc-500 mr-1">{axis}</span>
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
                      className="w-9 bg-transparent text-[10px] font-mono text-zinc-200 outline-none text-right"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-400 flex items-center space-x-1">
                <RotateCw className="w-3 h-3 text-zinc-500" />
                <span>Rot</span>
              </span>
              <div className="flex items-center space-x-1">
                {['X', 'Y', 'Z'].map((axis, i) => (
                  <div key={axis} className="flex items-center bg-[#121418] px-1 py-0.5 border border-[#2a2e36]">
                    <span className="text-[9px] font-mono text-zinc-500 mr-1">{axis}</span>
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
                      className="w-9 bg-transparent text-[10px] font-mono text-zinc-200 outline-none text-right"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </aside>
  );
};
