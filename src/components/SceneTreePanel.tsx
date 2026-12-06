/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ParticlePresetType,
  SceneNode,
  UnitScalePreset,
  VoxelParticleEmitter,
  WorkspacePersona,
} from '../types/voxel';
import {
  Plus,
  Eye,
  EyeOff,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  FolderTree,
  Box,
  RotateCw,
  RotateCcw,
  Move,
  SlidersHorizontal,
  Link,
  GripVertical,
  CornerUpLeft,
  ArrowDownToDot,
  Focus,
  Ruler,
  Crosshair,
  Link2,
  Crop,
  Check,
  Pencil,
  Flame,
  X,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import {
  computeOccupiedVoxelBounds,
  formatMetersFixed,
  formatMetricDimensions,
  getUnitScaleConfig,
} from '../utils/units';
import { computePivotWithCompensation } from '../utils/volumeOperations';
import { PARTICLE_PRESETS } from '../utils/voxelParticles';
import { ScrubNumberInput } from './ScrubNumberInput';

interface SceneTreePanelProps {
  persona?: WorkspacePersona;
  nodes: SceneNode[];
  activeNodeId: string;
  isolatedNodeId?: string | null;
  onToggleIsolateNode?: (id: string) => void;
  onSelectNode: (id: string) => void;
  onRenameNode?: (id: string, name: string) => void;
  onAddChildNode: (parentId: string, options?: { name?: string; size?: [number, number, number] }) => void;
  onAddRootNode: (options?: { name?: string; size?: [number, number, number]; placeOnActive?: boolean }) => void;
  onAddControllerNode?: () => void;
  onDuplicateLinkedNode?: (id: string) => void;
  onSetNodeParent?: (nodeId: string, parentId: string | null) => void;
  onDeleteNode: (id: string) => void;
  onToggleNodeVisibility: (id: string) => void;
  onUpdateNodeTransform: (
    id: string,
    pos: [number, number, number],
    rot: [number, number, number],
    pivot?: [number, number, number]
  ) => void;
  onResizeNode?: (nodeId: string, size: [number, number, number]) => void;
  onFitPartBounds?: (nodeId?: string) => void;
  onFitAllPartsBounds?: () => void;
  onAutoPivotToOrigin?: (nodeId?: string, mode?: 'center' | 'bottom' | 'top' | 'origin') => void;
  unitScale?: UnitScalePreset;
  isCollapsed?: boolean;
  onToggleCollapsed?: (collapsed: boolean) => void;
  particleEmitters?: VoxelParticleEmitter[];
  selectedEmitterId?: string | null;
  onSelectEmitter?: (id: string | null) => void;
  onUpdateParticleEmitter?: (id: string, patch: Partial<VoxelParticleEmitter>) => void;
  onDeleteParticleEmitter?: (id: string) => void;
  onReparentParticleEmitter?: (id: string, newParentId: string | null) => void;
  onAddParticleEmitter?: (type: ParticlePresetType, parentId?: string | null) => void;
}

export const SceneTreePanel: React.FC<SceneTreePanelProps> = memo(({
  persona = 'edit',
  nodes,
  activeNodeId,
  isolatedNodeId,
  onToggleIsolateNode,
  onSelectNode,
  onRenameNode,
  onAddChildNode,
  onAddRootNode,
  onAddControllerNode,
  onDuplicateLinkedNode,
  onSetNodeParent,
  onDeleteNode,
  onToggleNodeVisibility,
  onUpdateNodeTransform,
  onResizeNode,
  onFitPartBounds,
  onFitAllPartsBounds,
  onAutoPivotToOrigin,
  unitScale = 'voxedit32',
  isCollapsed: controlledCollapsed,
  onToggleCollapsed,
  particleEmitters = [],
  selectedEmitterId = null,
  onSelectEmitter,
  onUpdateParticleEmitter,
  onDeleteParticleEmitter,
  onReparentParticleEmitter,
  onAddParticleEmitter,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed = controlledCollapsed ?? internalCollapsed;
  const prevCollapsedRef = useRef(isCollapsed);
  const [animMode, setAnimMode] = useState<'none' | 'in' | 'out'>('none');

  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [draggedEmitterId, setDraggedEmitterId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [isOverRootDropZone, setIsOverRootDropZone] = useState(false);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [rotStep, setRotStep] = useState<number>(15);
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(() => new Set());
  const [showTransformDetails, setShowTransformDetails] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('voxelbench_outliner_transform_v1');
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {
      // ignore
    }
    return true;
  });
  useEffect(() => {
    try {
      localStorage.setItem('voxelbench_outliner_transform_v1', showTransformDetails ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showTransformDetails]);
  const [openActionMenu, setOpenActionMenu] = useState<{
    nodeId: string;
    top: number;
    left: number;
  } | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);

  const [newPartPopover, setNewPartPopover] = useState<{ mode: 'root' | 'child'; parentId?: string } | null>(null);
  const [newPartName, setNewPartName] = useState('New Object');
  const [newPartSize, setNewPartSize] = useState<[string, string, string]>(['32', '32', '32']);
  const [newPartPlaceOnActive, setNewPartPlaceOnActive] = useState(true);
  const [gridDraft, setGridDraft] = useState<[string, string, string]>(['32', '32', '32']);

  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];
  const activeOccupiedBounds = useMemo(() => {
    if (!activeNode || activeNode.isController || activeNode.voxels.length === 0) return null;
    return computeOccupiedVoxelBounds(activeNode.voxels, activeNode.size);
  }, [activeNode?.id, activeNode?.voxels, activeNode?.voxelVersion, activeNode?.size, activeNode?.isController]);

  useEffect(() => {
    if (activeNode && !activeNode.isController) {
      setGridDraft([
        String(activeNode.size[0]),
        String(activeNode.size[1]),
        String(activeNode.size[2]),
      ]);
    }
  }, [activeNode?.id, activeNode?.size[0], activeNode?.size[1], activeNode?.size[2], activeNode?.isController]);

  const openNewPartCreator = (mode: 'root' | 'child', parentId?: string) => {
    if (mode === 'child' && parentId) {
      const parent = nodes.find(n => n.id === parentId);
      setNewPartName(parent ? `${parent.name} Child` : 'Child Part');
      setNewPartSize(['16', '16', '16']);
      setNewPartPopover({ mode: 'child', parentId });
    } else {
      setNewPartName('New Object');
      setNewPartPlaceOnActive(Boolean(activeOccupiedBounds));
      setNewPartPopover(prev => (prev?.mode === 'root' ? null : { mode: 'root' }));
    }
    sounds.playClick();
  };

  const commitNewPartCreator = () => {
    if (!newPartPopover) return;
    const parseAxis = (raw: string, fallback: number) => {
      const n = parseInt(raw, 10);
      return Math.max(4, Math.min(256, Number.isFinite(n) ? n : fallback));
    };
    const w = parseAxis(newPartSize[0], newPartPopover.mode === 'child' ? 16 : 32);
    const h = parseAxis(newPartSize[1], newPartPopover.mode === 'child' ? 16 : 32);
    const d = parseAxis(newPartSize[2], newPartPopover.mode === 'child' ? 16 : 32);
    setNewPartSize([String(w), String(h), String(d)]);

    if (newPartPopover.mode === 'child' && newPartPopover.parentId) {
      const pid = newPartPopover.parentId;
      setCollapsedGroupIds(prev => {
        if (!prev.has(pid)) return prev;
        const next = new Set(prev);
        next.delete(pid);
        return next;
      });
      onAddChildNode(pid, { name: newPartName.trim() || undefined, size: [w, h, d] });
    } else {
      onAddRootNode({
        name: newPartName.trim() || 'New Object',
        size: [w, h, d],
        placeOnActive: Boolean(newPartPlaceOnActive && activeNode && !activeNode.isController),
      });
    }
    setNewPartPopover(null);
  };

  const commitGridResize = () => {
    if (!activeNode || activeNode.isController || !onResizeNode) return;
    const parseAxis = (raw: string, fallback: number) => {
      const n = parseInt(raw, 10);
      return Math.max(4, Math.min(256, Number.isFinite(n) ? n : fallback));
    };
    const w = parseAxis(gridDraft[0], activeNode.size[0]);
    const h = parseAxis(gridDraft[1], activeNode.size[1]);
    const d = parseAxis(gridDraft[2], activeNode.size[2]);
    setGridDraft([String(w), String(h), String(d)]);
    onResizeNode(activeNode.id, [w, h, d]);
  };

  const activeHasEmptyPadding = Boolean(
    activeNode &&
    !activeNode.isController &&
    activeOccupiedBounds &&
    (activeOccupiedBounds.width < activeNode.size[0] ||
      activeOccupiedBounds.height < activeNode.size[1] ||
      activeOccupiedBounds.depth < activeNode.size[2])
  );

  const solidPartCount = useMemo(
    () => nodes.reduce((acc, n) => acc + (!n.isController && n.voxels.length > 0 ? 1 : 0), 0),
    [nodes]
  );

  // Direct children map & total descendant count per node for folding UI
  const { directChildrenMap, descendantCountMap, foldableGroupIds } = useMemo(() => {
    const childrenMap = new Map<string, SceneNode[]>();
    for (const n of nodes) {
      if (n.parentId) {
        const list = childrenMap.get(n.parentId);
        if (list) list.push(n);
        else childrenMap.set(n.parentId, [n]);
      }
    }

    const descMap = new Map<string, number>();
    const countDesc = (id: string, stack = new Set<string>()): number => {
      if (descMap.has(id)) return descMap.get(id)!;
      if (stack.has(id)) return 0;
      stack.add(id);
      const kids = childrenMap.get(id) || [];
      let total = kids.length;
      for (const k of kids) {
        total += countDesc(k.id, stack);
      }
      descMap.set(id, total);
      return total;
    };

    const foldable: string[] = [];
    for (const n of nodes) {
      if ((childrenMap.get(n.id)?.length || 0) > 0) {
        foldable.push(n.id);
        countDesc(n.id);
      }
    }

    return {
      directChildrenMap: childrenMap,
      descendantCountMap: descMap,
      foldableGroupIds: foldable,
    };
  }, [nodes]);

  const toggleGroupFold = (id: string) => {
    setCollapsedGroupIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    sounds.playClick();
  };

  const expandNodeAncestors = (id: string) => {
    const toExpand: string[] = [];
    let cur = nodes.find(n => n.id === id)?.parentId || null;
    const guard = new Set<string>();
    while (cur && !guard.has(cur)) {
      guard.add(cur);
      toExpand.push(cur);
      cur = nodes.find(n => n.id === cur)?.parentId || null;
    }
    if (toExpand.length === 0) return;
    setCollapsedGroupIds(prev => {
      if (!toExpand.some(pid => prev.has(pid))) return prev;
      const next = new Set(prev);
      toExpand.forEach(pid => next.delete(pid));
      return next;
    });
  };

  // Auto-unfold ancestors if a hidden child node gets selected from the 3D viewport
  useEffect(() => {
    if (activeNodeId) {
      expandNodeAncestors(activeNodeId);
    }
  }, [activeNodeId]);

  const allFolded =
    foldableGroupIds.length > 0 && foldableGroupIds.every(id => collapsedGroupIds.has(id));

  const handleToggleFoldAll = () => {
    if (allFolded) {
      setCollapsedGroupIds(new Set());
    } else {
      setCollapsedGroupIds(new Set(foldableGroupIds));
    }
    sounds.playClick();
  };

  useLayoutEffect(() => {
    if (prevCollapsedRef.current !== isCollapsed) {
      setAnimMode(isCollapsed ? 'out' : 'in');
      prevCollapsedRef.current = isCollapsed;
    }
  }, [isCollapsed]);

  const toggleCollapse = (collapsed: boolean) => {
    if (collapsed) setOpenActionMenu(null);
    if (onToggleCollapsed) {
      onToggleCollapsed(collapsed);
    } else {
      setInternalCollapsed(collapsed);
    }
    sounds.playClick();
  };

  // Close rightward row action flyout on outside click, Escape, or panel collapse
  useEffect(() => {
    if (!openActionMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (flyoutRef.current?.contains(target)) return;
      if (target?.closest('[data-outliner-flyout-trigger="true"]')) return;
      setOpenActionMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenActionMenu(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openActionMenu]);

  useEffect(() => {
    if (isCollapsed && openActionMenu) {
      setOpenActionMenu(null);
    }
  }, [isCollapsed, openActionMenu]);

  const openRowActionMenu = (nodeId: string, anchorEl: HTMLElement) => {
    setOpenActionMenu(prev => {
      if (prev && prev.nodeId === nodeId) {
        return null;
      }
      const rowRect = anchorEl.getBoundingClientRect();
      const panelRect = panelRef.current?.getBoundingClientRect();
      const left = (panelRect ? panelRect.right : rowRect.right) + 4;
      const rawTop = rowRect.top + rowRect.height * 0.5;
      const top = Math.max(24, Math.min(window.innerHeight - 24, rawTop));
      return { nodeId, top, left };
    });
    sounds.playTick();
  };

  const flyoutNode = useMemo(
    () => (openActionMenu ? nodes.find(n => n.id === openActionMenu.nodeId) || null : null),
    [openActionMenu, nodes]
  );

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

  const markDescendantsVisited = (parentId: string, visited: Set<string>) => {
    const kids = directChildrenMap.get(parentId) || [];
    for (const k of kids) {
      if (visited.has(k.id)) continue;
      visited.add(k.id);
      markDescendantsVisited(k.id, visited);
    }
  };

  const flattenTree = (
    allNodes: SceneNode[],
    parentId: string | null = null,
    depth: number = 0,
    visited: Set<string> = new Set()
  ): { node: SceneNode; depth: number; hasChildren: boolean; descendantCount: number }[] => {
    const directChildren = allNodes.filter(n => n.parentId === parentId);
    let result: { node: SceneNode; depth: number; hasChildren: boolean; descendantCount: number }[] = [];

    directChildren.forEach(child => {
      if (visited.has(child.id)) return;
      visited.add(child.id);
      const hasChildren = (directChildrenMap.get(child.id)?.length || 0) > 0;
      const descendantCount = descendantCountMap.get(child.id) || 0;
      result.push({ node: child, depth, hasChildren, descendantCount });
      if (hasChildren && collapsedGroupIds.has(child.id)) {
        markDescendantsVisited(child.id, visited);
      } else {
        result = result.concat(flattenTree(allNodes, child.id, depth + 1, visited));
      }
    });

    if (parentId === null) {
      allNodes.forEach(orphan => {
        if (!visited.has(orphan.id)) {
          visited.add(orphan.id);
          const hasChildren = (directChildrenMap.get(orphan.id)?.length || 0) > 0;
          const descendantCount = descendantCountMap.get(orphan.id) || 0;
          result.push({ node: orphan, depth: 0, hasChildren, descendantCount });
          if (hasChildren && collapsedGroupIds.has(orphan.id)) {
            markDescendantsVisited(orphan.id, visited);
          } else {
            result = result.concat(flattenTree(allNodes, orphan.id, 1, visited));
          }
        }
      });
    }

    return result;
  };

  const treeItems = flattenTree(nodes);

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedEmitterId(null);
    setDraggedNodeId(id);
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleEmitterDragStart = (e: React.DragEvent, emitterId: string) => {
    setDraggedNodeId(null);
    setDraggedEmitterId(emitterId);
    e.dataTransfer.setData('text/plain', emitterId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setDraggedNodeId(null);
    setDraggedEmitterId(null);
    setDropTargetId(null);
    setIsOverRootDropZone(false);
  };

  const handleDragOverItem = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (draggedEmitterId) {
      e.dataTransfer.dropEffect = 'move';
      if (dropTargetId !== targetId) setDropTargetId(targetId);
      return;
    }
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
    if (draggedEmitterId) {
      onReparentParticleEmitter?.(draggedEmitterId, targetId);
      setCollapsedGroupIds(prev => {
        if (!prev.has(targetId)) return prev;
        const next = new Set(prev);
        next.delete(targetId);
        return next;
      });
      onSelectEmitter?.(draggedEmitterId);
      handleDragEnd();
      return;
    }
    if (!draggedNodeId || draggedNodeId === targetId || isDescendant(nodes, targetId, draggedNodeId)) return;
    onSetNodeParent?.(draggedNodeId, targetId);
    setCollapsedGroupIds(prev => {
      if (!prev.has(targetId)) return prev;
      const next = new Set(prev);
      next.delete(targetId);
      return next;
    });
    onSelectNode(draggedNodeId);
    sounds.playClick();
    handleDragEnd();
  };

  const handleDragOverRootZone = (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggedNodeId && !draggedEmitterId) return;
    e.dataTransfer.dropEffect = 'move';
    setIsOverRootDropZone(true);
    setDropTargetId(null);
  };

  const handleDropOnRootZone = (e: React.DragEvent) => {
    e.preventDefault();
    if (draggedEmitterId) {
      onReparentParticleEmitter?.(draggedEmitterId, null);
      onSelectEmitter?.(draggedEmitterId);
      handleDragEnd();
      return;
    }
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
  const draggedEmitter = particleEmitters.find(e => e.id === draggedEmitterId);
  const validNodeIdSet = useMemo(() => new Set(nodes.map(n => n.id)), [nodes]);
  const rootEmitters = useMemo(
    () => particleEmitters.filter(em => !em.parentId || !validNodeIdSet.has(em.parentId)),
    [particleEmitters, validNodeIdSet]
  );
  const emittersByParent = useMemo(() => {
    const map = new Map<string, VoxelParticleEmitter[]>();
    for (const em of particleEmitters) {
      if (em.parentId && validNodeIdSet.has(em.parentId)) {
        const list = map.get(em.parentId);
        if (list) list.push(em);
        else map.set(em.parentId, [em]);
      }
    }
    return map;
  }, [particleEmitters, validNodeIdSet]);

  const panelAnimClass =
    animMode === 'in'
      ? 'vb-panel-left-in'
      : animMode === 'out'
        ? 'vb-panel-left-out'
        : '';

  return (
    <aside className="absolute top-0 bottom-0 left-0 z-20 pointer-events-none text-xs text-zinc-300 select-none">
      {/* Collapsed Rail Overlay (bounces cleanly from left edge when collapsed) */}
      <div
        onClick={() => isCollapsed && toggleCollapse(false)}
        className={`absolute top-0 bottom-0 left-0 w-8 z-10 flex flex-col items-center py-2 space-y-3 bg-[#181a1f] border-r border-[#2a2e36] cursor-pointer ${
          isCollapsed
            ? `pointer-events-auto ${animMode === 'out' ? 'vb-rail-left-in' : ''}`
            : 'pointer-events-none opacity-0'
        }`}
        style={isCollapsed && animMode === 'out' ? { animationDelay: '120ms' } : undefined}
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

      {/* Fixed-width GPU-Sliding Panel (zero width/layout reflow) */}
      <div
        ref={panelRef}
        data-tour="outliner"
        aria-hidden={isCollapsed}
        className={`relative z-20 w-64 h-full bg-[#181a1f] border-r border-[#2a2e36] flex flex-col ${panelAnimClass} ${
          isCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
        style={
          animMode === 'none' && isCollapsed
            ? { transform: 'translate3d(-256px, 0, 0)' }
            : undefined
        }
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
            {foldableGroupIds.length > 0 && (
              <button
                onClick={handleToggleFoldAll}
                className="p-0.5 text-zinc-500 hover:text-zinc-200 transition"
                title={allFolded ? 'Expand All Groups' : 'Collapse All Groups'}
              >
                {allFolded ? (
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                )}
              </button>
            )}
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
              onClick={() => openNewPartCreator('root')}
              className={`flex items-center space-x-1 px-1.5 py-0.5 border text-[10px] transition ${
                newPartPopover?.mode === 'root'
                  ? 'bg-[#253244] border-[#4da3ff] text-white'
                  : 'bg-[#1f2229] hover:bg-[#282c35] border-[#2a2e36] hover:border-[#3c424e] text-zinc-300'
              }`}
              title="Add Voxel Part with Custom Size (W × H × D)"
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

      {/* Custom New Part / Child Creator Popover */}
      {newPartPopover && (() => {
        const parseDim = (s: string, fb: number) => {
          const n = parseInt(s, 10);
          return Math.max(4, Math.min(256, Number.isFinite(n) ? n : fb));
        };
        const previewW = parseDim(newPartSize[0], 32);
        const previewH = parseDim(newPartSize[1], 32);
        const previewD = parseDim(newPartSize[2], 32);
        const scaleCfg = getUnitScaleConfig(unitScale);
        const vpm = scaleCfg.voxelsPerMeter;
        const parentNode = newPartPopover.parentId
          ? nodes.find(n => n.id === newPartPopover.parentId)
          : null;
        return (
          <div
            className="mx-2 mt-2 p-2.5 rounded-lg bg-[#121418] border border-[#4da3ff]/70 space-y-2 shrink-0"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setNewPartPopover(null);
              if (e.key === 'Enter') commitNewPartCreator();
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#4da3ff] truncate">
                {newPartPopover.mode === 'child'
                  ? `New Child · ${parentNode?.name || 'Parent'}`
                  : 'New Part'}
              </span>
              <button
                type="button"
                onClick={() => setNewPartPopover(null)}
                className="p-0.5 text-zinc-500 hover:text-zinc-200 transition"
                title="Close"
              >
                <X className="w-3 h-3" />
              </button>
            </div>

            <input
              autoFocus
              type="text"
              value={newPartName}
              onChange={(e) => setNewPartName(e.target.value)}
              placeholder="Part Name (e.g. Bed)"
              className="w-full bg-[#181a1f] border border-[#2a2e36] focus:border-[#4da3ff] text-zinc-100 text-[11px] px-2 py-1 outline-none"
            />

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[9px] text-zinc-400">
                <span className="uppercase tracking-wider">Grid Size (4–256)</span>
                <span className="font-mono text-zinc-500">
                  {vpm ? formatMetricDimensions([previewW, previewH, previewD], vpm) : `${previewW}×${previewH}×${previewD}`}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {([
                  { label: 'W', idx: 0, color: 'text-red-400/90' },
                  { label: 'H', idx: 1, color: 'text-emerald-400/90' },
                  { label: 'D', idx: 2, color: 'text-sky-400/90' },
                ] as const).map(({ label, idx, color }) => (
                  <label
                    key={label}
                    className="flex items-center bg-[#181a1f] border border-[#2a2e36] focus-within:border-[#4da3ff] px-1.5 py-0.5"
                  >
                    <span className={`text-[9px] font-mono font-semibold mr-1 ${color}`}>{label}</span>
                    <input
                      type="number"
                      min={4}
                      max={256}
                      value={newPartSize[idx]}
                      onChange={(e) => {
                        const next: [string, string, string] = [...newPartSize] as [string, string, string];
                        next[idx] = e.target.value;
                        setNewPartSize(next);
                      }}
                      className="w-full bg-transparent text-[11px] font-mono text-zinc-100 outline-none text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-1 pt-0.5">
                {([
                  { label: '16³', sz: ['16', '16', '16'] },
                  { label: '32³', sz: ['32', '32', '32'] },
                  { label: '48×24', sz: ['48', '24', '64'] },
                  { label: '64³', sz: ['64', '64', '64'] },
                  { label: '128³', sz: ['128', '128', '128'] },
                ] as const).map((preset) => {
                  const isMatch =
                    newPartSize[0] === preset.sz[0] &&
                    newPartSize[1] === preset.sz[1] &&
                    newPartSize[2] === preset.sz[2];
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setNewPartSize([preset.sz[0], preset.sz[1], preset.sz[2]])}
                      className={`py-0.5 text-[9px] font-mono border transition ${
                        isMatch
                          ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                          : 'bg-[#181a1f] hover:bg-[#1f2229] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                      title={`Set grid to ${preset.sz[0]}×${preset.sz[1]}×${preset.sz[2]}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {newPartPopover.mode === 'root' && activeNode && !activeNode.isController && (
              <label className="flex items-center space-x-1.5 text-[10px] text-zinc-300 cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={newPartPlaceOnActive}
                  onChange={(e) => setNewPartPlaceOnActive(e.target.checked)}
                  className="accent-[#4da3ff] cursor-pointer"
                />
                <span className="truncate" title={`Spawn flush on top of "${activeNode.name}" instead of World Origin (0,0,0)`}>
                  Place on top of <span className="text-[#4da3ff]">{activeNode.name}</span>
                </span>
              </label>
            )}

            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={commitNewPartCreator}
                className="flex-1 py-1 bg-[#253244] hover:bg-[#2f4159] border border-[#4da3ff] text-[#7cc0ff] hover:text-white text-[10px] font-semibold transition"
              >
                Create ({previewW}×{previewH}×{previewD})
              </button>
              <button
                type="button"
                onClick={() => setNewPartPopover(null)}
                className="px-2 py-1 bg-[#181a1f] hover:bg-[#22252c] border border-[#2a2e36] text-[10px] text-zinc-400 hover:text-zinc-200 transition"
              >
                Cancel
              </button>
            </div>
          </div>
        );
      })()}

      {/* Root Drop Target (only visible while dragging a Node or FX Emitter) */}
      {(draggedNodeId || draggedEmitterId) && (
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
              ? `Detach "${draggedNode?.name || draggedEmitter?.name || 'Item'}" to Root`
              : 'Drop here for World Root'}
          </span>
        </div>
      )}

      {/* Scene Graph List */}
      <div
        onScroll={() => {
          if (openActionMenu) setOpenActionMenu(null);
        }}
        className="flex-1 overflow-y-auto p-1.5 space-y-0.5"
      >
        {treeItems.map(({ node, depth, hasChildren, descendantCount }) => {
          const isSelected = node.id === activeNodeId && !selectedEmitterId;
          const isController = !!node.isController;
          const isDragging = node.id === draggedNodeId;
          const isDropTarget = node.id === dropTargetId && draggedNodeId !== node.id;
          const isFolded = hasChildren && collapsedGroupIds.has(node.id);
          const isMenuOpen = openActionMenu?.nodeId === node.id;
          const isIsolated = isolatedNodeId === node.id;
          const childEmitters = emittersByParent.get(node.id) || [];

          return (
            <React.Fragment key={node.id}>
              <div
                draggable={editingNodeId !== node.id}
                onDragStart={(e) => {
                  if (openActionMenu) setOpenActionMenu(null);
                  handleDragStart(e, node.id);
                }}
                onDragEnd={handleDragEnd}
                onDragOver={(e) => handleDragOverItem(e, node.id)}
                onDragLeave={() => handleDragLeaveItem(node.id)}
                onDrop={(e) => handleDropOnItem(e, node.id)}
                onClick={() => {
                  onSelectNode(node.id);
                  sounds.playClick();
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onSelectNode(node.id);
                  openRowActionMenu(node.id, e.currentTarget);
                }}
                onDoubleClick={() => {
                  if (onRenameNode) {
                    setOpenActionMenu(null);
                    setEditingNodeId(node.id);
                    setEditingName(node.name);
                  }
                }}
                style={{ paddingLeft: `${Math.max(4, depth * 10 + 4)}px` }}
                className={`group relative flex flex-col pr-1 py-1 cursor-pointer transition-colors select-none border ${
                  isDropTarget
                    ? 'border-[#4da3ff] bg-[#253244] text-white'
                    : isDragging
                    ? 'opacity-40 border-dashed border-zinc-500 bg-[#121418]'
                    : isSelected
                    ? 'bg-[#253244] border-[#3b5272] text-white font-medium'
                    : isMenuOpen
                    ? 'bg-[#1f2633] border-[#3b5272]/70 text-zinc-100'
                    : 'bg-transparent border-transparent hover:bg-[#1f2229] text-zinc-300'
                }`}
              >
                {/* Subtle vertical hierarchy guide lines for nested nodes */}
                {depth > 0 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#2a2e36]/80"
                    style={{ left: `${depth * 10 - 2}px` }}
                  />
                )}

                <div className="flex items-center justify-between w-full gap-1">
                  <div className="flex items-center space-x-1 truncate flex-1 min-w-0">
                    <div
                      className="p-0.5 -ml-0.5 text-zinc-600 group-hover:text-zinc-400 cursor-grab active:cursor-grabbing shrink-0"
                      title="Drag to reparent"
                    >
                      <GripVertical className="w-3 h-3" />
                    </div>

                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleGroupFold(node.id);
                        }}
                        onDoubleClick={(e) => e.stopPropagation()}
                        className="p-0.5 -ml-0.5 text-zinc-400 hover:text-white transition shrink-0"
                        title={isFolded ? 'Expand group' : 'Collapse group'}
                      >
                        {isFolded ? (
                          <ChevronRight className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    ) : (
                      <span className="w-2.5 shrink-0" />
                    )}

                    {isController ? (
                      <SlidersHorizontal
                        className={`w-3.5 h-3.5 shrink-0 ${
                          !node.visible ? 'text-amber-400/40' : 'text-amber-400'
                        }`}
                      />
                    ) : (
                      <Box
                        className={`w-3.5 h-3.5 shrink-0 ${
                          !node.visible
                            ? 'text-zinc-600'
                            : isIsolated
                            ? 'text-amber-400'
                            : node.linkedGroupId
                            ? 'text-cyan-400'
                            : isSelected
                            ? 'text-[#4da3ff]'
                            : 'text-zinc-500'
                        }`}
                      />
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
                      <span
                        className={`truncate text-[11px] leading-tight ${
                          !node.visible ? 'opacity-45 line-through decoration-zinc-500' : ''
                        }`}
                        title={`${node.name}${isController ? ' (Controller)' : ''}${node.linkedGroupId ? ' (Linked)' : ''}${!node.visible ? ' — Hidden' : ''} • Double-click to rename, drag to reparent`}
                      >
                        {node.name}
                      </span>
                    )}

                    {isFolded && (
                      <span
                        className="px-1 py-0 bg-[#121418] border border-[#2a2e36] text-[9px] font-mono text-zinc-400 shrink-0"
                        title={`${descendantCount} nested ${descendantCount === 1 ? 'part' : 'parts'}`}
                      >
                        {descendantCount}
                      </span>
                    )}
                  </div>

                  {/* Single compact trigger icon — unfolds full action bar to the right */}
                  <button
                    type="button"
                    data-outliner-flyout-trigger="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      openRowActionMenu(node.id, e.currentTarget);
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className={`p-0.5 shrink-0 border transition ${
                      isMenuOpen
                        ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                        : isIsolated
                        ? 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                        : !node.visible
                        ? 'border-transparent text-zinc-600 hover:text-zinc-200 hover:bg-[#252a34]'
                        : 'border-transparent text-zinc-500 opacity-70 group-hover:opacity-100 hover:text-zinc-100 hover:bg-[#252a34]'
                    }`}
                    title={isMenuOpen ? 'Close Actions' : 'Open Node Actions →'}
                  >
                    {isMenuOpen ? (
                      <ChevronLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {isDropTarget && (
                  <div className="mt-1 px-1.5 py-0.5 bg-[#121418] border border-[#4da3ff]/50 text-[9px] font-mono flex items-center space-x-1 text-zinc-200">
                    <ArrowDownToDot className="w-3 h-3 text-[#4da3ff]" />
                    <span>Parent under &quot;{node.name}&quot;</span>
                  </div>
                )}
              </div>

              {/* Nested Child Particle Emitters attached to this SceneNode */}
              {!isFolded &&
                childEmitters.map((em) => {
                  const isEmSel = selectedEmitterId === em.id;
                  const meta = PARTICLE_PRESETS.find((p) => p.type === em.type);
                  const accent = em.colorHex || meta?.accentHex || '#ff9f38';
                  const emDepth = depth + 1;
                  return (
                    <div
                      key={em.id}
                      draggable
                      onDragStart={(e) => handleEmitterDragStart(e, em.id)}
                      onDragEnd={handleDragEnd}
                      onClick={() => {
                        onSelectEmitter?.(isEmSel ? null : em.id);
                        sounds.playClick();
                      }}
                      style={{ paddingLeft: `${Math.max(4, emDepth * 10 + 4)}px` }}
                      className={`group relative flex items-center justify-between pr-1 py-1 cursor-pointer transition-colors select-none border ${
                        draggedEmitterId === em.id
                          ? 'opacity-40 border-dashed border-amber-400 bg-[#121418]'
                          : isEmSel
                          ? 'bg-amber-950/45 border-amber-500/70 text-amber-100 font-medium'
                          : 'bg-transparent border-transparent hover:bg-[#1f2229] text-zinc-300'
                      }`}
                      title={`${em.name} (Child FX of ${node.name}) • Click to Move / Rotate / Scale, drag to reparent`}
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#2a2e36]/80"
                        style={{ left: `${emDepth * 10 - 2}px` }}
                      />
                      <div className="flex items-center space-x-1 truncate flex-1 min-w-0">
                        <div className="p-0.5 -ml-0.5 text-zinc-600 group-hover:text-zinc-400 cursor-grab active:cursor-grabbing shrink-0">
                          <GripVertical className="w-3 h-3" />
                        </div>
                        <span className="w-2.5 shrink-0" />
                        <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: em.enabled ? accent : '#52525b' }} />
                        <span className={`truncate text-[11px] leading-tight ${!em.enabled ? 'opacity-45 line-through' : ''}`}>
                          {em.name}
                        </span>
                        <span className="px-1 py-0 bg-[#121418] border border-amber-500/30 text-[8px] font-mono text-amber-400/90 shrink-0">
                          FX
                        </span>
                      </div>
                      <div className="flex items-center space-x-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateParticleEmitter?.(em.id, { enabled: !em.enabled });
                            sounds.playTick();
                          }}
                          className="p-0.5 text-zinc-500 hover:text-zinc-100"
                          title={em.enabled ? 'Mute FX' : 'Enable FX'}
                        >
                          {em.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-zinc-600" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteParticleEmitter?.(em.id);
                          }}
                          className="p-0.5 text-zinc-500 hover:text-red-400"
                          title="Delete FX Emitter"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </React.Fragment>
          );
        })}

        {/* Standalone World Particle Emitters (not parented to a SceneNode) */}
        {rootEmitters.length > 0 && (
          <div className="pt-1.5 mt-1.5 border-t border-[#2a2e36]/80 space-y-0.5">
            <div className="px-1.5 py-0.5 text-[9px] font-mono uppercase tracking-wider text-zinc-500 flex items-center justify-between">
              <span>World FX Emitters</span>
              <span>{rootEmitters.length}</span>
            </div>
            {rootEmitters.map((em) => {
              const isEmSel = selectedEmitterId === em.id;
              const meta = PARTICLE_PRESETS.find((p) => p.type === em.type);
              const accent = em.colorHex || meta?.accentHex || '#ff9f38';
              return (
                <div
                  key={em.id}
                  draggable
                  onDragStart={(e) => handleEmitterDragStart(e, em.id)}
                  onDragEnd={handleDragEnd}
                  onClick={() => {
                    onSelectEmitter?.(isEmSel ? null : em.id);
                    sounds.playClick();
                  }}
                  className={`group flex items-center justify-between pl-1.5 pr-1 py-1 cursor-pointer transition-colors select-none border ${
                    draggedEmitterId === em.id
                      ? 'opacity-40 border-dashed border-amber-400 bg-[#121418]'
                      : isEmSel
                      ? 'bg-amber-950/45 border-amber-500/70 text-amber-100 font-medium'
                      : 'bg-transparent border-transparent hover:bg-[#1f2229] text-zinc-300'
                  }`}
                  title={`${em.name} (World FX) • Click to Move / Rotate / Scale, drag onto a Part to attach as Child`}
                >
                  <div className="flex items-center space-x-1 truncate flex-1 min-w-0">
                    <div className="p-0.5 -ml-0.5 text-zinc-600 group-hover:text-zinc-400 cursor-grab active:cursor-grabbing shrink-0">
                      <GripVertical className="w-3 h-3" />
                    </div>
                    <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: em.enabled ? accent : '#52525b' }} />
                    <span className={`truncate text-[11px] leading-tight ${!em.enabled ? 'opacity-45 line-through' : ''}`}>
                      {em.name}
                    </span>
                    <span className="px-1 py-0 bg-[#121418] border border-amber-500/30 text-[8px] font-mono text-amber-400/90 shrink-0">
                      FX
                    </span>
                  </div>
                  <div className="flex items-center space-x-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateParticleEmitter?.(em.id, { enabled: !em.enabled });
                        sounds.playTick();
                      }}
                      className="p-0.5 text-zinc-500 hover:text-zinc-100"
                      title={em.enabled ? 'Mute FX' : 'Enable FX'}
                    >
                      {em.enabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-zinc-600" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteParticleEmitter?.(em.id);
                      }}
                      className="p-0.5 text-zinc-500 hover:text-red-400"
                      title="Delete FX Emitter"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Active Node Transform Inspector (Collapsible so Outliner Tree stays spacious) */}
      {activeNode && (
        <div className="p-2 border-t border-[#2a2e36] bg-[#14161a] flex flex-col gap-2 shrink-0">
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => {
                setShowTransformDetails(v => !v);
                sounds.playClick();
              }}
              className="flex items-center space-x-1.5 min-w-0 flex-1 text-left group py-0.5"
              title={showTransformDetails ? 'Hide Transform & Size' : 'Show Transform & Size'}
            >
              {showTransformDetails ? (
                <ChevronDown className="w-3 h-3 text-zinc-500 group-hover:text-zinc-200 shrink-0" />
              ) : (
                <ChevronRight className="w-3 h-3 text-zinc-500 group-hover:text-zinc-200 shrink-0" />
              )}
              {activeNode.isController ? (
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Box className="w-3.5 h-3.5 text-[#4da3ff] shrink-0" />
              )}
              <span className="text-[11px] text-zinc-200 group-hover:text-white font-medium truncate">
                {activeNode.name}
              </span>
              {!showTransformDetails && (
                <span className="text-[8px] uppercase tracking-wider font-mono text-zinc-500 group-hover:text-amber-300 border border-[#2a2e36] bg-[#121418] px-1 py-0 shrink-0 transition">
                  Pos/Pivot
                </span>
              )}
            </button>

            {onFitPartBounds && !activeNode.isController && activeOccupiedBounds && (
              <button
                type="button"
                onClick={() => onFitPartBounds(activeNode.id)}
                className={`flex items-center space-x-1 px-1.5 py-0.5 border text-[10px] shrink-0 transition ${
                  activeHasEmptyPadding
                    ? 'bg-[#1c2838] hover:bg-[#25354a] border-[#4da3ff]/70 text-[#4da3ff]'
                    : 'bg-[#1f2229] hover:bg-[#282c35] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                }`}
                title={
                  activeHasEmptyPadding
                    ? `Fit Bounds to Voxels (${activeNode.size[0]}×${activeNode.size[1]}×${activeNode.size[2]} → ${activeOccupiedBounds.width}×${activeOccupiedBounds.height}×${activeOccupiedBounds.depth}) — trims empty air & keeps world position`
                    : `Bounds Already Tight (${activeNode.size[0]}×${activeNode.size[1]}×${activeNode.size[2]})`
                }
              >
                <Crop className="w-3 h-3" />
                <span>Fit</span>
              </button>
            )}

            <button
              onClick={() => openNewPartCreator('child', activeNode.id)}
              className="px-1.5 py-0.5 bg-[#1f2229] hover:bg-[#282c35] border border-[#2a2e36] text-[10px] text-zinc-300 hover:text-white shrink-0"
              title="Add Child Part with Custom Size"
            >
              + Child
            </button>

            {onAddParticleEmitter && (
              <button
                onClick={() => {
                  setCollapsedGroupIds(prev => {
                    if (!prev.has(activeNode.id)) return prev;
                    const next = new Set(prev);
                    next.delete(activeNode.id);
                    return next;
                  });
                  onAddParticleEmitter('fire', activeNode.id);
                }}
                className="flex items-center space-x-0.5 px-1.5 py-0.5 bg-[#1f2229] hover:bg-amber-950/50 border border-[#2a2e36] hover:border-amber-500/60 text-[10px] text-amber-300 shrink-0 transition"
                title={`Attach Child FX Particle Emitter to "${activeNode.name}"`}
              >
                <Flame className="w-2.5 h-2.5" />
                <span>+FX</span>
              </button>
            )}
          </div>

          {showTransformDetails && (
            <div className="flex flex-col gap-2 pt-0.5">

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

          {/* Dimensions & Optional Unit Scale */}
          {!activeNode.isController && (() => {
            const scaleCfg = getUnitScaleConfig(unitScale);
            const vpm = scaleCfg.voxelsPerMeter;
            return (
              <div className="bg-[#121418] border border-[#2a2e36] px-2 py-1.5 space-y-1 text-[10px]">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500 flex items-center space-x-1">
                    <Ruler className="w-3 h-3 text-[#4da3ff]" />
                    <span>Size</span>
                  </span>
                  <span className="font-mono text-[9px] text-zinc-500">
                    {vpm ? scaleCfg.shortLabel : 'Voxels'}
                  </span>
                </div>
                {activeOccupiedBounds && (
                  <div className="flex items-center justify-between font-mono">
                    <span className="text-zinc-400">Model</span>
                    {vpm ? (
                      <span className="text-[#4da3ff] font-semibold">
                        {formatMetricDimensions(
                          [
                            activeOccupiedBounds.width,
                            activeOccupiedBounds.height,
                            activeOccupiedBounds.depth,
                          ],
                          vpm
                        )}
                        <span className="text-zinc-500 font-normal ml-1">
                          ({activeOccupiedBounds.width}×{activeOccupiedBounds.height}×{activeOccupiedBounds.depth})
                        </span>
                      </span>
                    ) : (
                      <span className="text-[#4da3ff] font-semibold">
                        {activeOccupiedBounds.width}×{activeOccupiedBounds.height}×{activeOccupiedBounds.depth} vx
                      </span>
                    )}
                  </div>
                )}
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between font-mono">
                    <span className="text-zinc-500">Grid</span>
                    {vpm ? (
                      <span className="text-zinc-400 text-[9px]">
                        {formatMetricDimensions(activeNode.size, vpm)}
                      </span>
                    ) : (
                      <span className="text-zinc-500 text-[9px]">4–256 vx</span>
                    )}
                  </div>
                  {onResizeNode ? (() => {
                    const draftDirty =
                      parseInt(gridDraft[0], 10) !== activeNode.size[0] ||
                      parseInt(gridDraft[1], 10) !== activeNode.size[1] ||
                      parseInt(gridDraft[2], 10) !== activeNode.size[2];
                    return (
                      <div
                        className="flex items-center gap-1"
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') commitGridResize();
                          if (e.key === 'Escape') {
                            setGridDraft([
                              String(activeNode.size[0]),
                              String(activeNode.size[1]),
                              String(activeNode.size[2]),
                            ]);
                          }
                        }}
                      >
                        {([
                          { label: 'W', idx: 0, color: 'text-red-400/80' },
                          { label: 'H', idx: 1, color: 'text-emerald-400/80' },
                          { label: 'D', idx: 2, color: 'text-sky-400/80' },
                        ] as const).map(({ label, idx, color }) => (
                          <label
                            key={label}
                            className="flex-1 min-w-0 flex items-center bg-[#181a1f] border border-[#2a2e36] focus-within:border-[#4da3ff] px-1 py-0.5"
                            title={`Resize Part ${label === 'W' ? 'Width (X)' : label === 'H' ? 'Height (Y)' : 'Depth (Z)'} (4–256 vx)`}
                          >
                            <span className={`text-[9px] font-mono mr-0.5 ${color}`}>{label}</span>
                            <input
                              type="number"
                              min={4}
                              max={256}
                              value={gridDraft[idx]}
                              onChange={(e) => {
                                const next: [string, string, string] = [...gridDraft] as [string, string, string];
                                next[idx] = e.target.value;
                                setGridDraft(next);
                              }}
                              className="w-full min-w-0 bg-transparent text-[10px] font-mono text-zinc-100 outline-none text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </label>
                        ))}
                        <button
                          type="button"
                          onClick={commitGridResize}
                          disabled={!draftDirty}
                          className={`px-1.5 py-0.5 border text-[9px] font-medium shrink-0 transition ${
                            draftDirty
                              ? 'bg-[#253244] hover:bg-[#2f4159] border-[#4da3ff] text-[#7cc0ff] hover:text-white cursor-pointer'
                              : 'bg-[#181a1f] border-[#2a2e36] text-zinc-600 cursor-default'
                          }`}
                          title="Apply new W × H × D grid bounds (Enter)"
                        >
                          Set
                        </button>
                      </div>
                    );
                  })() : (
                    <div className="flex items-center justify-end font-mono text-zinc-300">
                      {activeNode.size[0]}×{activeNode.size[1]}×{activeNode.size[2]} vx
                    </div>
                  )}
                </div>
                {onFitPartBounds && activeOccupiedBounds && (
                  <div className="pt-1 mt-1 border-t border-[#232730] flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onFitPartBounds(activeNode.id)}
                      className={`flex-1 flex items-center justify-center space-x-1.5 py-1 px-2 border text-[10px] font-medium transition ${
                        activeHasEmptyPadding
                          ? 'bg-[#1c2838] hover:bg-[#25354a] border-[#4da3ff]/70 text-[#4da3ff]'
                          : 'bg-[#181b21] hover:bg-[#1f232b] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                      title="Auto-trim empty padding so the part grid matches its exact voxel bounds while locking world position"
                    >
                      {activeHasEmptyPadding ? (
                        <>
                          <Crop className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            Fit Bounds ({activeOccupiedBounds.width}×{activeOccupiedBounds.height}×{activeOccupiedBounds.depth})
                          </span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3 h-3 shrink-0 text-emerald-400" />
                          <span>Bounds Tight</span>
                        </>
                      )}
                    </button>
                    {onFitAllPartsBounds && solidPartCount > 1 && (
                      <button
                        type="button"
                        onClick={onFitAllPartsBounds}
                        className="px-2 py-1 bg-[#181b21] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff]/70 text-[10px] text-zinc-300 hover:text-[#4da3ff] shrink-0 transition"
                        title="Auto-trim empty padding on every part in the scene (single Undo step)"
                      >
                        Fit All
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Numeric Transform (hidden in Animate mode where the right Animate Inspector owns Position & Pitch/Yaw/Roll) */}
          {persona !== 'animate' && (
          <div className="space-y-1.5 pt-1 border-t border-[#2a2e36]">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-400 flex items-center space-x-1">
                  <Move className="w-3 h-3 text-zinc-500" />
                  <span>Pos</span>
                </span>
                <div className="flex items-center space-x-1">
                  {([
                    { axis: 'X', color: 'text-red-400/80' },
                    { axis: 'Y', color: 'text-emerald-400/80' },
                    { axis: 'Z', color: 'text-sky-400/80' },
                  ] as const).map(({ axis, color }, i) => (
                    <ScrubNumberInput
                      key={axis}
                      label={axis}
                      labelClassName={color}
                      value={activeNode.position[i]}
                      step={0.5}
                      decimals={2}
                      dragSensitivity={0.25}
                      onChange={(val) => {
                        const pos = [...activeNode.position] as [number, number, number];
                        pos[i] = val;
                        onUpdateNodeTransform(activeNode.id, pos, activeNode.rotation, activeNode.pivot);
                      }}
                    />
                  ))}
                </div>
              </div>
              {(() => {
                const vpm = getUnitScaleConfig(unitScale).voxelsPerMeter;
                if (!vpm) return null;
                return (
                  <div className="text-right font-mono text-[9px] text-zinc-500">
                    {formatMetersFixed(activeNode.position[0], vpm)}, {formatMetersFixed(activeNode.position[1], vpm)}, {formatMetersFixed(activeNode.position[2], vpm)}
                  </div>
                );
              })()}
            </div>

            <div className="space-y-1.5 pt-1 border-t border-[#2a2e36]/60">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-400 flex items-center space-x-1">
                  <RotateCw className="w-3 h-3 text-zinc-500" />
                  <span>Rot</span>
                </span>
                <div className="flex items-center space-x-1">
                  {[15, 45, 90].map(step => (
                    <button
                      key={step}
                      onClick={() => {
                        setRotStep(step);
                        sounds.playClick();
                      }}
                      className={`px-1 py-0 text-[9px] font-mono border transition ${
                        rotStep === step
                          ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-200'
                      }`}
                      title={`Rotation Step ${step}°`}
                    >
                      {step}°
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      onUpdateNodeTransform(activeNode.id, activeNode.position, [0, 0, 0], activeNode.pivot);
                      sounds.playClick();
                    }}
                    className="px-1 py-0 text-[9px] bg-[#121418] border border-[#2a2e36] text-zinc-500 hover:text-zinc-200 transition"
                    title="Reset Rotation to 0°"
                  >
                    0°
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {([
                  { axis: 'X', color: 'text-red-400' },
                  { axis: 'Y', color: 'text-emerald-400' },
                  { axis: 'Z', color: 'text-sky-400' },
                ] as const).map(({ axis, color }, i) => (
                  <div
                    key={axis}
                    className="flex flex-col bg-[#121418] border border-[#2a2e36] p-1 space-y-1"
                  >
                    <ScrubNumberInput
                      label={axis}
                      labelClassName={`font-semibold ${color}`}
                      value={activeNode.rotation[i]}
                      step={1}
                      decimals={1}
                      dragSensitivity={0.6}
                      className="border-0 bg-transparent px-0 py-0 justify-between"
                      inputClassName="w-10"
                      title={`Drag ${axis} to scrub rotation (Shift = fine)`}
                      onChange={(val) => {
                        const rot = [...activeNode.rotation] as [number, number, number];
                        rot[i] = val;
                        onUpdateNodeTransform(activeNode.id, activeNode.position, rot, activeNode.pivot);
                      }}
                    />
                    <div className="grid grid-cols-2 gap-0.5">
                      <button
                        onClick={() => {
                          const rot = [...activeNode.rotation] as [number, number, number];
                          rot[i] = Math.round(rot[i] - rotStep);
                          onUpdateNodeTransform(activeNode.id, activeNode.position, rot, activeNode.pivot);
                          sounds.playClick();
                        }}
                        className="flex items-center justify-center py-0.5 bg-[#1a1d24] hover:bg-[#253244] border border-[#2a2e36] text-zinc-400 hover:text-white transition"
                        title={`Rotate ${axis} -${rotStep}°`}
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                      </button>
                      <button
                        onClick={() => {
                          const rot = [...activeNode.rotation] as [number, number, number];
                          rot[i] = Math.round(rot[i] + rotStep);
                          onUpdateNodeTransform(activeNode.id, activeNode.position, rot, activeNode.pivot);
                          sounds.playClick();
                        }}
                        className="flex items-center justify-center py-0.5 bg-[#1a1d24] hover:bg-[#253244] border border-[#2a2e36] text-zinc-400 hover:text-white transition"
                        title={`Rotate ${axis} +${rotStep}°`}
                      >
                        <RotateCw className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* VE-2 Pivot Point Presets & Numeric Offset (mesh stays locked in place) */}
            {!activeNode.isController && (
              <div className="space-y-1.5 pt-1 border-t border-[#2a2e36]/60">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-400 flex items-center space-x-1">
                    <Crosshair className="w-3 h-3 text-amber-400" />
                    <span>Pivot</span>
                  </span>
                  <div className="flex items-center space-x-1">
                    {onAutoPivotToOrigin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onAutoPivotToOrigin(activeNode.id, 'center')}
                          className="px-1.5 py-0 text-[9px] font-medium bg-[#221d14] hover:bg-[#332919] border border-amber-500/50 hover:border-amber-400 text-amber-300 hover:text-amber-200 transition"
                          title="Auto Pivot → Exact 3D Center of Part (keeps voxels, children & animations stationary)"
                        >
                          Auto
                        </button>
                        {(
                          [
                            { id: 'bottom', label: 'Bottom', tip: 'Pivot → Bottom Center of Part' },
                            { id: 'top', label: 'Top', tip: 'Pivot → Top Center of Part' },
                            { id: 'origin', label: '0,0,0', tip: 'Pivot → World Origin (0, 0, 0)' },
                          ] as const
                        ).map(preset => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onAutoPivotToOrigin(activeNode.id, preset.id)}
                            className="px-1.5 py-0 text-[9px] bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-zinc-400 hover:text-[#4da3ff] transition"
                            title={`${preset.tip} (keeps voxels & children stationary)`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </>
                    ) : (
                      (
                        [
                          { id: 'center', label: 'Center' },
                          { id: 'bottom', label: 'Bottom' },
                          { id: 'top', label: 'Top' },
                        ] as const
                      ).map(preset => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            const bounds = activeOccupiedBounds;
                            const cx = bounds
                              ? (bounds.minX + bounds.maxX + 1) * 0.5
                              : activeNode.size[0] * 0.5;
                            const cz = bounds
                              ? (bounds.minZ + bounds.maxZ + 1) * 0.5
                              : activeNode.size[2] * 0.5;
                            const cy =
                              preset.id === 'bottom'
                                ? bounds
                                  ? bounds.minY
                                  : 0
                                : preset.id === 'top'
                                  ? bounds
                                    ? bounds.maxY + 1
                                    : activeNode.size[1]
                                  : bounds
                                    ? (bounds.minY + bounds.maxY + 1) * 0.5
                                    : activeNode.size[1] * 0.5;

                            const comp = computePivotWithCompensation(
                              activeNode.position,
                              activeNode.rotation,
                              activeNode.pivot,
                              [cx, cy, cz]
                            );
                            onUpdateNodeTransform(
                              activeNode.id,
                              comp.position,
                              activeNode.rotation,
                              comp.pivot
                            );
                            sounds.playClick();
                          }}
                          className="px-1.5 py-0 text-[9px] bg-[#121418] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-zinc-400 hover:text-[#4da3ff] transition"
                          title={`Set Pivot to ${preset.label} (keeps voxels stationary)`}
                        >
                          {preset.label}
                        </button>
                      ))
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-end space-x-1">
                  {['X', 'Y', 'Z'].map((axis, i) => (
                    <ScrubNumberInput
                      key={axis}
                      label={axis}
                      labelClassName="text-amber-400/80"
                      value={activeNode.pivot[i]}
                      step={0.5}
                      decimals={2}
                      dragSensitivity={0.25}
                      title={`Drag ${axis} to scrub pivot offset (keeps voxels stationary)`}
                      onChange={(val) => {
                        const nextPiv = [...activeNode.pivot] as [number, number, number];
                        nextPiv[i] = val;
                        const comp = computePivotWithCompensation(
                          activeNode.position,
                          activeNode.rotation,
                          activeNode.pivot,
                          nextPiv
                        );
                        onUpdateNodeTransform(
                          activeNode.id,
                          comp.position,
                          activeNode.rotation,
                          comp.pivot
                        );
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          )}
            </div>
          )}
        </div>
      )}
      </div>

      {/* Horizontal Rightward-Unfolding Node Action Flyout */}
      {openActionMenu && flyoutNode && !isCollapsed && (
        <div
          ref={flyoutRef}
          style={{ top: `${openActionMenu.top}px`, left: `${openActionMenu.left}px` }}
          className="fixed z-50 pointer-events-auto vb-flyout-right flex items-center space-x-0.5 px-1.5 py-1 bg-[#16191f] border border-[#3b5272] shadow-2xl"
        >
          {/* Left connector notch pointing back to the active row */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-[5px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-[#16191f] border-l border-b border-[#3b5272]"
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleNodeVisibility(flyoutNode.id);
              sounds.playClick();
            }}
            className={`p-1 transition ${
              flyoutNode.visible
                ? 'text-zinc-200 hover:text-white hover:bg-[#253244]'
                : 'text-zinc-500 bg-[#101216] hover:text-zinc-200'
            }`}
            title={flyoutNode.visible ? 'Hide Part' : 'Show Part'}
          >
            {flyoutNode.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>

          {onToggleIsolateNode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleIsolateNode(flyoutNode.id);
              }}
              className={`p-1 transition ${
                isolatedNodeId === flyoutNode.id
                  ? 'text-amber-300 bg-amber-950/80'
                  : 'text-zinc-400 hover:text-[#4da3ff] hover:bg-[#253244]'
              }`}
              title={isolatedNodeId === flyoutNode.id ? 'Exit Solo (Esc)' : 'Solo Edit Part (I)'}
            >
              <Focus className="w-3.5 h-3.5" />
            </button>
          )}

          {!flyoutNode.isController && onDuplicateLinkedNode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicateLinkedNode(flyoutNode.id);
                setOpenActionMenu(null);
                sounds.playClick();
              }}
              className={`p-1 transition ${
                flyoutNode.linkedGroupId
                  ? 'text-cyan-400 hover:text-cyan-200 hover:bg-[#253244]'
                  : 'text-zinc-400 hover:text-cyan-300 hover:bg-[#253244]'
              }`}
              title="Duplicate Linked Instance (edits sync live)"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenActionMenu(null);
              openNewPartCreator('child', flyoutNode.id);
            }}
            className="p-1 text-zinc-400 hover:text-[#4da3ff] hover:bg-[#253244] transition"
            title="Add Child Part with Custom Size"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {onAutoPivotToOrigin && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAutoPivotToOrigin(flyoutNode.id, 'center');
                setOpenActionMenu(null);
              }}
              className="p-1 text-amber-400/90 hover:text-amber-200 hover:bg-[#253244] transition"
              title="Auto Pivot → Exact 3D Center of Part"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
          )}

          {onRenameNode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpenActionMenu(null);
                setEditingNodeId(flyoutNode.id);
                setEditingName(flyoutNode.name);
                sounds.playClick();
              }}
              className="p-1 text-zinc-400 hover:text-zinc-100 hover:bg-[#253244] transition"
              title="Rename Part"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}

          {flyoutNode.parentId && onSetNodeParent && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSetNodeParent(flyoutNode.id, null);
                setOpenActionMenu(null);
                sounds.playClick();
              }}
              className="p-1 text-zinc-400 hover:text-zinc-100 hover:bg-[#253244] transition"
              title="Unparent to Root"
            >
              <CornerUpLeft className="w-3.5 h-3.5" />
            </button>
          )}

          {nodes.length > 1 && (
            <>
              <span className="w-px h-4 bg-[#2a2e36] mx-0.5" />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenu(null);
                  onDeleteNode(flyoutNode.id);
                  sounds.playClick();
                }}
                className="p-1 text-zinc-400 hover:text-red-400 hover:bg-red-950/50 transition"
                title="Delete Part"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
});
