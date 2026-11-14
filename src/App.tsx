/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  EditTool,
  HistoryState,
  PaintTool,
  PaletteColor,
  RenderSettings,
  SceneNode,
  TerrainToolSettings,
  VoxelCoord,
  WorkspacePersona,
} from './types/voxel';
import { createRiggedRobotPreset } from './utils/presets';
import { Header } from './components/Header';
import { SceneTreePanel } from './components/SceneTreePanel';
import { ToolPropertiesPanel } from './components/ToolPropertiesPanel';
import { FooterDock } from './components/FooterDock';
import { VoxelViewport } from './components/VoxelViewport';
import { Modals } from './components/Modals';
import { sounds } from './utils/audio';
import { exportToVoxbench, importFromVoxbench } from './utils/voxFormat';

export default function App() {
  const initialData = useRef(() => {
    try {
      const saved = localStorage.getItem('voxelbench_autosave_v1');
      if (saved) {
        const { nodes: loadedNodes, palette: loadedPal } = importFromVoxbench(saved);
        if (loadedNodes && loadedNodes.length > 0) {
          return { nodes: loadedNodes, palette: loadedPal, activeNodeId: loadedNodes[0].id };
        }
      }
    } catch {
      // storage disabled
    }
    const preset = createRiggedRobotPreset();
    return { nodes: preset.nodes, palette: preset.palette, activeNodeId: preset.nodes[0].id };
  }).current();

  const [nodes, setNodes] = useState<SceneNode[]>(initialData.nodes);
  const [activeNodeId, setActiveNodeId] = useState<string>(initialData.activeNodeId);
  const [palette, setPalette] = useState<PaletteColor[]>(initialData.palette);

  const [persona, setPersona] = useState<WorkspacePersona>('edit');
  const [editTool, setEditTool] = useState<EditTool>('brush');
  const [paintTool, setPaintTool] = useState<PaintTool>('paint');
  const [activeColorIndex, setActiveColorIndex] = useState<number>(7);
  const [terrainSettings, setTerrainSettings] = useState<TerrainToolSettings>({
    mode: 'raise',
    falloff: 'dome',
    radius: 3,
    height: 3,
    roughness: 15,
  });

  const [mirrorX, setMirrorX] = useState<boolean>(false);
  const [mirrorY, setMirrorY] = useState<boolean>(false);
  const [mirrorZ, setMirrorZ] = useState<boolean>(false);

  const [hotbarSlots, setHotbarSlots] = useState<number[]>([7, 10, 52, 68, 17, 21, 25, 82, 114]);
  const [activeHotbarIndex, setActiveHotbarIndex] = useState<number>(0);

  const [renderSettings, setRenderSettings] = useState<RenderSettings>({
    ambientIntensity: 0.7,
    keyLightIntensity: 1.9,
    keyLightColor: '#ffffff',
    fillLightIntensity: 0.5,
    rimLightIntensity: 0.45,
    envIntensity: 0.45,
    sunAzimuth: 42,
    sunElevation: 54,
    groundShadow: true,
    groundGrid: true,
    backdropColor: '#111317',
    backdropMode: 'solid',
    backdropColor2: '#232834',
    backdropGradientStyle: 'vertical',
    backdropImage: null,
    backdropImageFit: 'cover',
    studioFloorMode: 'matte',
    studioFloorColor: '#1a1d24',
    studioFloorRoughness: 0.24,
    aspectRatio: '16:9',
    resolutionPreset: '1080p',
    bloomGlow: true,
    bloomIntensity: 0.45,
    fov: 45,
    voxelGrid: true,
    edgeDarkness: 0.45,
    studs: false,
    meshingMode: 'cubes',
  });

  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [totalFrames] = useState<number>(60);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [fps, setFps] = useState<number>(30);
  const [isLooping, setIsLooping] = useState<boolean>(true);
  const [isolatedNodeId, setIsolatedNodeId] = useState<string | null>(null);

  const snapshotHandlerRef = useRef<((transparent: boolean) => string | null) | null>(null);

  const handleToggleIsolate = useCallback((targetId?: string) => {
    const id = targetId || activeNodeId;
    setIsolatedNodeId(prev => {
      const next = prev === id ? null : id;
      if (next) setActiveNodeId(next);
      return next;
    });
    sounds.playClick();
  }, [activeNodeId]);

  const handleToggleMirror = useCallback((axis: 'x' | 'y' | 'z') => {
    if (axis === 'x') setMirrorX(m => !m);
    if (axis === 'y') setMirrorY(m => !m);
    if (axis === 'z') setMirrorZ(m => !m);
    sounds.playClick();
  }, []);

  const [cursorCoord, setCursorCoord] = useState<VoxelCoord | null>(null);
  const [stats, setStats] = useState<{ voxels: number; triangles: number }>({ voxels: 0, triangles: 0 });
  const [isDockCollapsed, setIsDockCollapsed] = useState<boolean>(false);
  const [activeModal, setActiveModal] = useState<'new' | 'presets' | 'export' | 'import' | null>(null);

  const [undoStack, setUndoStack] = useState<HistoryState[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryState[]>([]);

  const pushUndo = useCallback((description: string) => {
    setUndoStack(prev => {
      const snapshot: HistoryState = {
        description,
        nodes: nodes.map(n => ({
          id: n.id,
          voxels: new Uint8Array(n.voxels),
          size: [...n.size] as [number, number, number],
          pivot: [...n.pivot] as [number, number, number],
        })),
      };
      return [...prev.slice(-29), snapshot];
    });
    setRedoStack([]);
  }, [nodes]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];

    setRedoStack(prev => [
      ...prev,
      {
        description: 'Redo state',
        nodes: nodes.map(n => ({
          id: n.id,
          voxels: new Uint8Array(n.voxels),
          size: [...n.size] as [number, number, number],
          pivot: [...n.pivot] as [number, number, number],
        })),
      },
    ]);

    setNodes(prevNodes =>
      prevNodes.map(node => {
        const saved = last.nodes.find(sn => sn.id === node.id);
        if (saved) {
          return {
            ...node,
            voxels: new Uint8Array(saved.voxels),
            size: saved.size || node.size,
            pivot: saved.pivot || node.pivot,
          };
        }
        return node;
      })
    );

    setUndoStack(prev => prev.slice(0, -1));
    sounds.playClick();
  }, [undoStack, nodes]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];

    setUndoStack(prev => [
      ...prev,
      {
        description: 'Undo state',
        nodes: nodes.map(n => ({
          id: n.id,
          voxels: new Uint8Array(n.voxels),
          size: [...n.size] as [number, number, number],
          pivot: [...n.pivot] as [number, number, number],
        })),
      },
    ]);

    setNodes(prevNodes =>
      prevNodes.map(node => {
        const saved = next.nodes.find(sn => sn.id === node.id);
        if (saved) {
          return {
            ...node,
            voxels: new Uint8Array(saved.voxels),
            size: saved.size || node.size,
            pivot: saved.pivot || node.pivot,
          };
        }
        return node;
      })
    );

    setRedoStack(prev => prev.slice(0, -1));
    sounds.playClick();
  }, [redoStack, nodes]);

  const handleModifyNodeVoxels = useCallback((
    nodeId: string,
    newVoxels: Uint8Array,
    description: string,
    newSize?: [number, number, number],
    newPivot?: [number, number, number]
  ) => {
    pushUndo(description);
    setNodes(prev =>
      prev.map(node => (node.id === nodeId ? {
        ...node,
        voxels: newVoxels,
        size: newSize || node.size,
        pivot: newPivot || node.pivot,
      } : node))
    );
  }, [pushUndo]);

  const handleUpdatePaletteColor = useCallback((idx: number, updates: Partial<PaletteColor>) => {
    setPalette(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...updates };
      return next;
    });
  }, []);

  const handleRenameNode = useCallback((id: string, name: string) => {
    setNodes(prev => prev.map(n => (n.id === id ? { ...n, name } : n)));
  }, []);

  const handleUpdateNodeTransform = useCallback((
    id: string,
    pos: [number, number, number],
    rot: [number, number, number],
    pivot?: [number, number, number]
  ) => {
    setNodes(prev =>
      prev.map(node => {
        if (node.id !== id) return node;

        let updatedKeyframes = node.keyframes || [];
        if (persona === 'animate') {
          const exists = updatedKeyframes.some(k => k.frame === currentFrame);
          if (exists) {
            updatedKeyframes = updatedKeyframes.map(k =>
              k.frame === currentFrame ? { ...k, position: pos, rotation: rot } : k
            );
          } else if (updatedKeyframes.length > 0) {
            updatedKeyframes = [
              ...updatedKeyframes,
              { frame: currentFrame, position: pos, rotation: rot },
            ].sort((a, b) => a.frame - b.frame);
          }
        }

        return {
          ...node,
          position: pos,
          rotation: rot,
          pivot: pivot || node.pivot,
          keyframes: updatedKeyframes,
        };
      })
    );
  }, [persona, currentFrame]);

  const handleAddControllerNode = useCallback(() => {
    const newId = `node-controller-${Date.now().toString(36)}`;
    const activeNode = nodes.find(n => n.id === activeNodeId);
    const newNode: SceneNode = {
      id: newId,
      name: 'Rig Controller',
      parentId: null,
      children: activeNode && activeNode.parentId === null ? [activeNode.id] : [],
      size: [1, 1, 1],
      voxels: new Uint8Array(0),
      position: activeNode ? [...activeNode.position] : [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [0, 0, 0],
      visible: true,
      locked: false,
      keyframes: [],
      isController: true,
    };

    setNodes(prev => {
      if (activeNode && activeNode.parentId === null) {
        return [
          newNode,
          ...prev.map(n => (n.id === activeNode.id ? { ...n, parentId: newId } : n)),
        ];
      }
      return [newNode, ...prev];
    });
    setActiveNodeId(newId);
    sounds.playClick();
  }, [nodes, activeNodeId]);

  const handleSetNodeParent = useCallback((nodeId: string, newParentId: string | null) => {
    if (nodeId === newParentId) return;

    if (newParentId) {
      let curr: string | null = newParentId;
      const visited = new Set<string>();
      while (curr) {
        if (curr === nodeId || visited.has(curr)) return;
        visited.add(curr);
        const parentNode = nodes.find(n => n.id === curr);
        curr = parentNode ? parentNode.parentId : null;
      }
    }

    const getWorldPos = (allNodes: SceneNode[], id: string | null): [number, number, number] => {
      if (!id) return [0, 0, 0];
      const target = allNodes.find(n => n.id === id);
      if (!target) return [0, 0, 0];
      const pw = getWorldPos(allNodes, target.parentId);
      return [pw[0] + target.position[0], pw[1] + target.position[1], pw[2] + target.position[2]];
    };

    const targetNode = nodes.find(n => n.id === nodeId);
    if (!targetNode) return;

    const oldWorld = getWorldPos(nodes, nodeId);
    const newParentWorld = getWorldPos(nodes, newParentId);
    const newLocalPos: [number, number, number] = [
      parseFloat((oldWorld[0] - newParentWorld[0]).toFixed(2)),
      parseFloat((oldWorld[1] - newParentWorld[1]).toFixed(2)),
      parseFloat((oldWorld[2] - newParentWorld[2]).toFixed(2)),
    ];

    const deltaX = newLocalPos[0] - targetNode.position[0];
    const deltaY = newLocalPos[1] - targetNode.position[1];
    const deltaZ = newLocalPos[2] - targetNode.position[2];

    setNodes(prev =>
      prev.map(n => {
        if (n.id !== nodeId) return n;
        const updatedKeyframes = (n.keyframes || []).map(kf => ({
          ...kf,
          position: [
            parseFloat((kf.position[0] + deltaX).toFixed(2)),
            parseFloat((kf.position[1] + deltaY).toFixed(2)),
            parseFloat((kf.position[2] + deltaZ).toFixed(2)),
          ] as [number, number, number],
        }));
        return {
          ...n,
          parentId: newParentId,
          position: newLocalPos,
          keyframes: updatedKeyframes,
        };
      })
    );
    sounds.playClick();
  }, [nodes]);

  const handleAddChildNode = useCallback((parentId: string) => {
    const parent = nodes.find(n => n.id === parentId);
    if (!parent) return;

    const newId = `node-part-${Date.now().toString(36)}`;
    const newNode: SceneNode = {
      id: newId,
      name: `${parent.name} Child`,
      parentId,
      children: [],
      size: [16, 16, 16],
      voxels: new Uint8Array(16 * 16 * 16),
      position: [0, 8, 0],
      rotation: [0, 0, 0],
      pivot: [8, 0, 8],
      visible: true,
      locked: false,
      keyframes: [],
    };

    setNodes(prev => [
      ...prev.map(n => (n.id === parentId ? { ...n, children: [...n.children, newId] } : n)),
      newNode,
    ]);
    setActiveNodeId(newId);
    sounds.playClick();
  }, [nodes]);

  const handleAddRootNode = useCallback(() => {
    const newId = `node-root-${Date.now().toString(36)}`;
    const newNode: SceneNode = {
      id: newId,
      name: 'New Object',
      parentId: null,
      children: [],
      size: [32, 32, 32],
      voxels: new Uint8Array(32 * 32 * 32),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [16, 0, 16],
      visible: true,
      locked: false,
      keyframes: [],
    };

    setNodes(prev => [...prev, newNode]);
    setActiveNodeId(newId);
    sounds.playClick();
  }, []);

  const handleDeleteNode = useCallback((id: string) => {
    if (nodes.length <= 1) return;
    setNodes(prev => prev.filter(n => n.id !== id));
    setActiveNodeId(prev => (prev === id ? nodes.find(n => n.id !== id)!.id : prev));
    sounds.playClick();
  }, [nodes]);

  const handleToggleNodeVisibility = useCallback((id: string) => {
    setNodes(prev =>
      prev.map(n => (n.id === id ? { ...n, visible: !n.visible } : n))
    );
  }, []);

  const handleInsertKeyframe = useCallback(() => {
    const activeNode = nodes.find(n => n.id === activeNodeId);
    if (!activeNode) return;

    const newKeyframe = {
      frame: currentFrame,
      position: [...activeNode.position] as [number, number, number],
      rotation: [...activeNode.rotation] as [number, number, number],
    };

    setNodes(prev =>
      prev.map(n => {
        if (n.id === activeNodeId) {
          const filtered = (n.keyframes || []).filter(k => k.frame !== currentFrame);
          return {
            ...n,
            keyframes: [...filtered, newKeyframe].sort((a, b) => a.frame - b.frame),
          };
        }
        return n;
      })
    );
    sounds.playTick();
  }, [nodes, activeNodeId, currentFrame]);

  const handleDeleteKeyframe = useCallback(() => {
    setNodes(prev =>
      prev.map(n => {
        if (n.id === activeNodeId) {
          return {
            ...n,
            keyframes: (n.keyframes || []).filter(k => k.frame !== currentFrame),
          };
        }
        return n;
      })
    );
    sounds.playClick();
  }, [activeNodeId, currentFrame]);

  const handleApplyAnimationPreset = useCallback((preset: 'walk' | 'idle' | 'wave') => {
    setNodes(prev =>
      prev.map(node => {
        if (preset === 'walk') {
          if (node.name.includes('Torso')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: [0, 14, 0], rotation: [0, 0, 0] },
                { frame: 15, position: [0, 14.5, 0], rotation: [2, 0, 0] },
                { frame: 30, position: [0, 14, 0], rotation: [0, 0, 0] },
                { frame: 45, position: [0, 14.5, 0], rotation: [2, 0, 0] },
                { frame: 60, position: [0, 14, 0], rotation: [0, 0, 0] },
              ],
            };
          }
          if (node.name.includes('Left Arm')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: node.position, rotation: [-25, 0, 0] },
                { frame: 30, position: node.position, rotation: [25, 0, 0] },
                { frame: 60, position: node.position, rotation: [-25, 0, 0] },
              ],
            };
          }
          if (node.name.includes('Right Arm')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: node.position, rotation: [25, 0, 0] },
                { frame: 30, position: node.position, rotation: [-25, 0, 0] },
                { frame: 60, position: node.position, rotation: [25, 0, 0] },
              ],
            };
          }
          if (node.name.includes('Left Leg')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: node.position, rotation: [25, 0, 0] },
                { frame: 30, position: node.position, rotation: [-25, 0, 0] },
                { frame: 60, position: node.position, rotation: [25, 0, 0] },
              ],
            };
          }
          if (node.name.includes('Right Leg')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: node.position, rotation: [-25, 0, 0] },
                { frame: 30, position: node.position, rotation: [25, 0, 0] },
                { frame: 60, position: node.position, rotation: [-25, 0, 0] },
              ],
            };
          }
        } else if (preset === 'idle') {
          if (node.name.includes('Torso')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: [0, 14, 0], rotation: [0, 0, 0] },
                { frame: 30, position: [0, 14.8, 0], rotation: [-1, 0, 0] },
                { frame: 60, position: [0, 14, 0], rotation: [0, 0, 0] },
              ],
            };
          }
          if (node.name.includes('Left Arm') || node.name.includes('Right Arm')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: node.position, rotation: [0, 0, 0] },
                { frame: 30, position: node.position, rotation: [4, 0, 0] },
                { frame: 60, position: node.position, rotation: [0, 0, 0] },
              ],
            };
          }
        } else if (preset === 'wave') {
          if (node.name.includes('Right Arm')) {
            return {
              ...node,
              keyframes: [
                { frame: 0, position: node.position, rotation: [0, 0, 0] },
                { frame: 15, position: node.position, rotation: [-140, 0, -20] },
                { frame: 30, position: node.position, rotation: [-140, 0, 20] },
                { frame: 45, position: node.position, rotation: [-140, 0, -20] },
                { frame: 60, position: node.position, rotation: [0, 0, 0] },
              ],
            };
          }
        }
        return node;
      })
    );
    sounds.playTick();
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const interval = 1000 / fps;
    const timer = setInterval(() => {
      setCurrentFrame(prev => {
        if (prev >= totalFrames) {
          if (isLooping) return 0;
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, interval);
    return () => clearInterval(timer);
  }, [isPlaying, fps, totalFrames, isLooping]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const json = exportToVoxbench(nodes, palette, { name: 'Voxelbench Project' });
        localStorage.setItem('voxelbench_autosave_v1', json);
      } catch {
        // Ignore quota limits
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [nodes, palette]);

  // Capture PNG Snapshot (supports true transparent alpha background!)
  const handleCaptureSnapshot = useCallback((transparent: boolean = false) => {
    const dataUrl = snapshotHandlerRef.current?.(transparent);
    const fallbackCanvas = !dataUrl ? document.querySelector('canvas') : null;
    const finalUrl = dataUrl || fallbackCanvas?.toDataURL('image/png');
    if (!finalUrl) return;

    const a = document.createElement('a');
    a.href = finalUrl;
    a.download = `voxelbench_${transparent ? 'alpha_' : ''}${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    sounds.playClick();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(e.key)) {
        const slotIdx = parseInt(e.key, 10) - 1;
        setActiveHotbarIndex(slotIdx);
        setActiveColorIndex(hotbarSlots[slotIdx]);
        sounds.playClick();
        return;
      }

      if (persona === 'edit' && !e.ctrlKey && !e.metaKey) {
        if (e.key.toLowerCase() === 'b') setEditTool('brush');
        if (e.key.toLowerCase() === 't') setEditTool('terrain');
        if (e.key.toLowerCase() === 'r') setEditTool('box');
        if (e.key.toLowerCase() === 'l') setEditTool('line');
        if (e.key.toLowerCase() === 'x') setEditTool('extrude');
        if (e.key.toLowerCase() === 'e') setEditTool('eraser');
      }

      if (e.key.toLowerCase() === 'i' && !e.ctrlKey && !e.metaKey && persona !== 'builder') {
        e.preventDefault();
        handleToggleIsolate();
        return;
      }
      if (e.key === 'Escape' && isolatedNodeId) {
        e.preventDefault();
        setIsolatedNodeId(null);
        sounds.playClick();
        return;
      }

      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && (persona === 'edit' || persona === 'paint')) {
        e.preventDefault();
        handleToggleMirror('x');
        return;
      }

      if (persona === 'animate' && e.code === 'Space') {
        e.preventDefault();
        setIsPlaying(p => !p);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, persona, hotbarSlots, handleToggleIsolate, isolatedNodeId, handleToggleMirror]);

  const handleLoadProject = useCallback((
    newNodes: SceneNode[],
    newPalette: PaletteColor[],
    name: string
  ) => {
    setNodes(newNodes);
    setActiveNodeId(newNodes[0].id);
    setPalette(newPalette);
    if (name.toLowerCase().includes('empty')) {
      setActiveColorIndex(7); // Matte neutral stone instead of bright emissive glow
    }
    setUndoStack([]);
    setRedoStack([]);
    setIsolatedNodeId(null);
    sounds.playClick();
  }, []);

  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];

  return (
    <div className="flex flex-col w-screen h-screen bg-[#111317] text-zinc-100 overflow-hidden select-none">
      {/* Flush DCC Top Bar */}
      <Header
        activePersona={persona}
        onSelectPersona={(p) => {
          setPersona(p);
          sounds.playClick();
        }}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onNew={() => setActiveModal('new')}
        onOpenPresets={() => setActiveModal('presets')}
        onOpenImport={() => setActiveModal('import')}
        onOpenExport={() => setActiveModal('export')}
      />

      {/* Flush Docked DCC Panes (Zero Floating Card Gaps) */}
      <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
        <SceneTreePanel
          nodes={nodes}
          activeNodeId={activeNodeId}
          isolatedNodeId={isolatedNodeId}
          onToggleIsolateNode={handleToggleIsolate}
          onSelectNode={setActiveNodeId}
          onRenameNode={handleRenameNode}
          onAddChildNode={handleAddChildNode}
          onAddRootNode={handleAddRootNode}
          onAddControllerNode={handleAddControllerNode}
          onSetNodeParent={handleSetNodeParent}
          onDeleteNode={handleDeleteNode}
          onToggleNodeVisibility={handleToggleNodeVisibility}
          onUpdateNodeTransform={handleUpdateNodeTransform}
        />

        <main className="flex-1 bg-[#111317] overflow-hidden relative min-h-0 min-w-0">
          <VoxelViewport
            nodes={nodes}
            activeNodeId={activeNodeId}
            isolatedNodeId={isolatedNodeId}
            onToggleIsolateNode={handleToggleIsolate}
            onToggleMirror={handleToggleMirror}
            palette={palette}
            persona={persona}
            editTool={editTool}
            paintTool={paintTool}
            activeColorIndex={activeColorIndex}
            terrainSettings={terrainSettings}
            mirrorX={mirrorX}
            mirrorY={mirrorY}
            mirrorZ={mirrorZ}
            renderSettings={renderSettings}
            onUpdateRenderSettings={(updates) =>
              setRenderSettings(prev => ({ ...prev, ...updates }))
            }
            currentFrame={currentFrame}
            isPlaying={isPlaying}
            onUpdateNodeTransform={handleUpdateNodeTransform}
            onModifyNodeVoxels={handleModifyNodeVoxels}
            onSelectColor={(idx: number) => {
              setActiveColorIndex(idx);
              setHotbarSlots(prev => {
                const copy = [...prev];
                copy[activeHotbarIndex] = idx;
                return copy;
              });
            }}
            onCursorCoordChange={setCursorCoord}
            onStatsChange={setStats}
            stats={stats}
            cursorCoord={cursorCoord}
            activeNode={activeNode}
            onSelectNode={setActiveNodeId}
            onRegisterSnapshotHandler={(fn) => {
              snapshotHandlerRef.current = fn;
            }}
          />

          <FooterDock
            persona={persona}
            cursorCoord={cursorCoord}
            stats={stats}
            activeNode={activeNode}
            palette={palette}
            hotbarSlots={hotbarSlots}
            activeHotbarIndex={activeHotbarIndex}
            onSelectHotbarIndex={(idx) => {
              setActiveHotbarIndex(idx);
              setActiveColorIndex(hotbarSlots[idx]);
            }}
            currentFrame={currentFrame}
            totalFrames={totalFrames}
            isPlaying={isPlaying}
            fps={fps}
            isLooping={isLooping}
            onTogglePlay={() => setIsPlaying(p => !p)}
            onStop={() => {
              setIsPlaying(false);
              setCurrentFrame(0);
            }}
            onToggleLoop={() => setIsLooping(l => !l)}
            onChangeFps={setFps}
            onScrubFrame={setCurrentFrame}
            onInsertKeyframe={handleInsertKeyframe}
            onApplyAnimationPreset={handleApplyAnimationPreset}
            isCollapsed={isDockCollapsed}
            onToggleCollapsed={() => setIsDockCollapsed(c => !c)}
          />
        </main>

        <ToolPropertiesPanel
          persona={persona}
          editTool={editTool}
          onSelectEditTool={setEditTool}
          paintTool={paintTool}
          onSelectPaintTool={setPaintTool}
          activeColorIndex={activeColorIndex}
          onSelectColor={(idx) => {
            setActiveColorIndex(idx);
            setHotbarSlots(prev => {
              const copy = [...prev];
              copy[activeHotbarIndex] = idx;
              return copy;
            });
          }}
          palette={palette}
          onUpdatePaletteColor={handleUpdatePaletteColor}
          terrainSettings={terrainSettings}
          onChangeTerrainSettings={(updates) =>
            setTerrainSettings(prev => ({ ...prev, ...updates }))
          }
          nodes={nodes}
          activeNodeId={activeNodeId}
          onUpdateNodeTransform={handleUpdateNodeTransform}
          onInsertKeyframe={handleInsertKeyframe}
          onDeleteKeyframe={handleDeleteKeyframe}
          renderSettings={renderSettings}
          onUpdateRenderSettings={(updates) =>
            setRenderSettings(prev => ({ ...prev, ...updates }))
          }
          onCaptureSnapshot={handleCaptureSnapshot}
        />
      </div>

      <Modals
        activeModal={activeModal}
        onClose={() => setActiveModal(null)}
        nodes={nodes}
        activeNodeId={activeNodeId}
        palette={palette}
        onLoadProject={handleLoadProject}
        onCaptureSnapshot={handleCaptureSnapshot}
      />
    </div>
  );
}
