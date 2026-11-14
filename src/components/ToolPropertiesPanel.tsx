/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  EditTool,
  PaintTool,
  PaletteColor,
  RenderAspectRatio,
  RenderBackdropMode,
  RenderResolutionPreset,
  RenderSettings,
  RenderStudioFloorMode,
  SceneNode,
  TerrainFalloff,
  TerrainMode,
  TerrainToolSettings,
  VoxelMaterialType,
  WorkspacePersona,
} from '../types/voxel';
import {
  Paintbrush,
  Mountain,
  Box,
  Slash,
  Maximize2,
  Eraser,
  Pipette,
  PaintBucket,
  Camera,
  Volume2,
  VolumeX,
  ChevronRight,
  ChevronLeft,
  Wrench,
  Droplets,
  SunMedium,
  Upload,
  Trash2,
  Image as ImageIcon,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import { hexToRgb, resolveMaterialType } from '../utils/palette';
import { getRenderExportDimensions, GRADIENT_PRESETS } from '../utils/renderConfig';

interface ToolPropertiesPanelProps {
  persona: WorkspacePersona;
  editTool: EditTool;
  onSelectEditTool: (t: EditTool) => void;
  paintTool: PaintTool;
  onSelectPaintTool: (t: PaintTool) => void;
  activeColorIndex: number;
  onSelectColor: (idx: number) => void;
  palette: PaletteColor[];
  onUpdatePaletteColor: (idx: number, updates: Partial<PaletteColor>) => void;
  terrainSettings: TerrainToolSettings;
  onChangeTerrainSettings: (updates: Partial<TerrainToolSettings>) => void;
  nodes: SceneNode[];
  activeNodeId: string;
  onUpdateNodeTransform: (
    id: string,
    pos: [number, number, number],
    rot: [number, number, number],
    pivot?: [number, number, number]
  ) => void;
  onInsertKeyframe: () => void;
  onDeleteKeyframe: () => void;
  renderSettings: RenderSettings;
  onUpdateRenderSettings: (updates: Partial<RenderSettings>) => void;
  onCaptureSnapshot: (transparent?: boolean) => void;
}

export const ToolPropertiesPanel: React.FC<ToolPropertiesPanelProps> = ({
  persona,
  editTool,
  onSelectEditTool,
  paintTool,
  onSelectPaintTool,
  activeColorIndex,
  onSelectColor,
  palette,
  onUpdatePaletteColor,
  terrainSettings,
  onChangeTerrainSettings,
  nodes,
  activeNodeId,
  onUpdateNodeTransform,
  onInsertKeyframe,
  onDeleteKeyframe,
  renderSettings,
  onUpdateRenderSettings,
  onCaptureSnapshot,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<'tools' | 'matter' | 'render'>('tools');
  const [selectedPalettePage, setSelectedPalettePage] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [transparentSnapshot, setTransparentSnapshot] = useState(false);
  const [isDraggingBackdrop, setIsDraggingBackdrop] = useState(false);
  const backdropFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedPalettePage(Math.floor(activeColorIndex / 64));
  }, [activeColorIndex]);

  useEffect(() => {
    if (persona === 'render') {
      setActiveTab('tools');
    }
  }, [persona]);

  const handleBackdropImageFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl) {
        onUpdateRenderSettings({ backdropMode: 'image', backdropImage: dataUrl });
        sounds.playClick();
      }
    };
    reader.readAsDataURL(file);
  };

  const activeColor = palette[activeColorIndex] || palette[1];
  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];
  const activeMaterialType = resolveMaterialType(activeColor);
  const exportDims = getRenderExportDimensions(
    renderSettings.aspectRatio || '16:9',
    renderSettings.resolutionPreset || '1080p'
  );

  const handleSoundToggle = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    sounds.enabled = next;
  };

  const applyMaterialPreset = (mType: VoxelMaterialType) => {
    if (mType === 'diffuse') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'diffuse',
        roughness: 0.72,
        metalness: 0.0,
        emissive: 0.0,
        opacity: 1.0,
        a: 255,
      });
    } else if (mType === 'metal') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'metal',
        roughness: 0.22,
        metalness: 0.9,
        emissive: 0.0,
        opacity: 1.0,
        a: 255,
      });
    } else if (mType === 'glass') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'glass',
        roughness: 0.05,
        metalness: 0.0,
        emissive: 0.0,
        opacity: 0.42,
        ior: 1.52,
        a: 107,
      });
    } else if (mType === 'water') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'water',
        roughness: 0.05,
        metalness: 0.0,
        emissive: 0.0,
        opacity: 0.65,
        ior: 1.33,
        a: 166,
      });
    } else if (mType === 'emissive') {
      onUpdatePaletteColor(activeColorIndex, {
        materialType: 'emissive',
        roughness: 0.3,
        metalness: 0.0,
        emissive: 0.85,
        opacity: 1.0,
        a: 255,
      });
    }
    sounds.playClick();
  };

  const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
  const gridPercent = isGridActive ? Math.round((renderSettings.edgeDarkness / 0.8) * 100) : 0;

  const toggleCollapse = (collapsed: boolean) => {
    setIsCollapsed(collapsed);
    sounds.playClick();
  };

  return (
    <aside
      className={`relative shrink-0 bg-[#181a1f] border-l border-[#2a2e36] overflow-hidden text-xs text-zinc-300 select-none transition-[width] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isCollapsed ? 'w-8' : 'w-72'
      }`}
    >
      {/* Collapsed Rail Overlay */}
      <div
        onClick={() => isCollapsed && toggleCollapse(false)}
        className={`absolute inset-0 z-10 flex flex-col items-center py-2 space-y-3 bg-[#181a1f] cursor-pointer transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed
            ? 'opacity-100 translate-x-0 pointer-events-auto delay-75'
            : 'opacity-0 translate-x-2 pointer-events-none'
        }`}
        title="Open Inspector"
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(false);
          }}
          className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-[#22252c] transition"
          title="Open Inspector"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-[9px] font-mono uppercase tracking-[0.22em] text-zinc-500 [writing-mode:vertical-rl]">
          Inspector
        </span>
      </div>

      {/* Fixed-width Inner Sheet (slides without text reflow) */}
      <div
        className={`w-72 h-full flex flex-col transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCollapsed
            ? 'translate-x-6 opacity-0 pointer-events-none'
            : 'translate-x-0 opacity-100 pointer-events-auto'
        }`}
      >
        {/* Inspector Tab Bar */}
        <div className="h-9 px-2 border-b border-[#2a2e36] flex items-center justify-between bg-[#14161a] shrink-0">
          <div className="flex items-center bg-[#121418] border border-[#2a2e36]">
            <button
              onClick={() => setActiveTab('tools')}
              className={`flex items-center space-x-1 px-2.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] transition-colors ${
                activeTab === 'tools'
                  ? 'bg-[#253244] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {persona === 'render' ? <Camera className="w-3 h-3" /> : <Wrench className="w-3 h-3" />}
              <span>{persona === 'render' ? 'Studio' : 'Tools'}</span>
            </button>
            <button
              onClick={() => setActiveTab('matter')}
              className={`flex items-center space-x-1 px-2.5 py-1 text-[10px] font-medium border-r border-[#2a2e36] transition-colors ${
                activeTab === 'matter'
                  ? 'bg-[#253244] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Droplets className="w-3 h-3" />
              <span>Matter</span>
            </button>
            <button
              onClick={() => setActiveTab('render')}
              className={`flex items-center space-x-1 px-2.5 py-1 text-[10px] font-medium transition-colors ${
                activeTab === 'render'
                  ? 'bg-[#253244] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <SunMedium className="w-3 h-3" />
              <span>Render</span>
            </button>
          </div>

          <div className="flex items-center space-x-1">
            <button
              onClick={handleSoundToggle}
              className={`p-1 transition ${
                soundEnabled ? 'text-zinc-400 hover:text-zinc-100' : 'text-zinc-600'
              }`}
              title={soundEnabled ? 'Mute Audio' : 'Enable Audio'}
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => toggleCollapse(true)}
              className="p-1 text-zinc-500 hover:text-zinc-200 transition"
              title="Collapse Inspector"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
        {/* ================= TAB 1: TOOLS (Mode-Context Only, Zero Duplication) ================= */}
        {activeTab === 'tools' && (
          <>
            {persona === 'edit' && (
              <div className="space-y-3">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 block">
                    Voxel Sculpting
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { id: 'brush' as EditTool, label: 'Voxel', key: 'B', icon: <Paintbrush className="w-3.5 h-3.5" /> },
                      { id: 'terrain' as EditTool, label: 'Terrain', key: 'T', icon: <Mountain className="w-3.5 h-3.5" /> },
                      { id: 'box' as EditTool, label: 'Box', key: 'R', icon: <Box className="w-3.5 h-3.5" /> },
                      { id: 'line' as EditTool, label: 'Line', key: 'L', icon: <Slash className="w-3.5 h-3.5" /> },
                      { id: 'extrude' as EditTool, label: 'Face', key: 'X', icon: <Maximize2 className="w-3.5 h-3.5" /> },
                      { id: 'eraser' as EditTool, label: 'Erase', key: 'E', icon: <Eraser className="w-3.5 h-3.5" /> },
                    ].map(tool => (
                      <button
                        key={tool.id}
                        onClick={() => {
                          onSelectEditTool(tool.id);
                          sounds.playClick();
                        }}
                        className={`flex flex-col items-center justify-center py-1.5 border transition-colors ${
                          editTool === tool.id
                            ? 'bg-[#253244] border-[#4da3ff] text-white'
                            : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200 hover:border-[#3c424e]'
                        }`}
                        title={`${tool.label} (${tool.key})`}
                      >
                        {tool.icon}
                        <span className="text-[9px] mt-1">{tool.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Terrain Sculpt Controls (shown only when Terrain tool is active) */}
                {editTool === 'terrain' && (
                  <div className="space-y-2.5 pt-2 border-t border-[#2a2e36]">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Terrain Sculpt
                      </span>
                      <span className="text-[10px] font-mono text-[#4da3ff]">
                        1 Click = 1 Step
                      </span>
                    </div>

                    {/* Action: Raise / Carve / Flatten */}
                    <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'raise', label: 'Raise' },
                        { id: 'carve', label: 'Carve' },
                        { id: 'flatten', label: 'Flatten' },
                      ] as { id: TerrainMode; label: string }[]).map(m => (
                        <button
                          key={m.id}
                          onClick={() => {
                            onChangeTerrainSettings({ mode: m.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            terrainSettings.mode === m.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Falloff Shape: Peak / Dome / Plateau */}
                    <div className="space-y-1">
                      <span className="text-[10px] text-zinc-500 block">Profile</span>
                      <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px]">
                        {([
                          { id: 'peak', label: 'Peak' },
                          { id: 'dome', label: 'Dome' },
                          { id: 'plateau', label: 'Plateau' },
                        ] as { id: TerrainFalloff; label: string }[]).map(f => (
                          <button
                            key={f.id}
                            onClick={() => {
                              onChangeTerrainSettings({ falloff: f.id });
                              sounds.playClick();
                            }}
                            className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                              terrainSettings.falloff === f.id
                                ? 'bg-[#253244] text-white font-semibold'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Radius */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Radius</span>
                        <span className="font-mono text-zinc-200">{terrainSettings.radius} vx</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="10"
                        step="1"
                        value={terrainSettings.radius}
                        onChange={(e) => onChangeTerrainSettings({ radius: parseInt(e.target.value, 10) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    {/* Step Height */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Step Height</span>
                        <span className="font-mono text-zinc-200">{terrainSettings.height} vx</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="8"
                        step="1"
                        value={terrainSettings.height}
                        onChange={(e) => onChangeTerrainSettings({ height: parseInt(e.target.value, 10) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>

                    {/* Surface Roughness */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-zinc-400">Roughness</span>
                        <span className="font-mono text-zinc-200">{terrainSettings.roughness}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={terrainSettings.roughness}
                        onChange={(e) => onChangeTerrainSettings({ roughness: parseInt(e.target.value, 10) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {/* Geometry Mesher */}
                <div className="flex items-center justify-between pt-2 border-t border-[#2a2e36] text-[11px]">
                  <span className="text-zinc-400">Geometry</span>
                  <div className="flex bg-[#121418] border border-[#2a2e36] text-[10px]">
                    <button
                      onClick={() => onUpdateRenderSettings({ meshingMode: 'cubes' })}
                      className={`px-2 py-0.5 transition ${(renderSettings.meshingMode || 'cubes') === 'cubes' ? 'bg-[#253244] text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
                    >
                      Cubes
                    </button>
                    <button
                      onClick={() => onUpdateRenderSettings({ meshingMode: 'greedy' })}
                      className={`px-2 py-0.5 transition ${renderSettings.meshingMode === 'greedy' ? 'bg-[#253244] text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
                    >
                      Greedy
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#2a2e36] text-[10px] text-zinc-500 space-y-1">
                  <div className="flex justify-between"><span>Precision Voxel</span><span className="font-mono text-zinc-400">1 Click = 1 Voxel</span></div>
                  <div className="flex justify-between"><span>Quick Erase / Carve</span><span className="font-mono text-zinc-400">Alt + Click</span></div>
                  <div className="flex justify-between"><span>Move / Rotate Gizmo</span><span className="font-mono text-zinc-400">W / E (Q)</span></div>
                </div>
              </div>
            )}

            {persona === 'paint' && (
              <div className="space-y-3">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 block">
                    Surface Paint
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => onSelectPaintTool('paint')}
                      className={`flex flex-col items-center justify-center py-2 border text-[10px] transition ${
                        paintTool === 'paint'
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Paintbrush className="w-3.5 h-3.5 mb-1" />
                      <span>Brush</span>
                    </button>
                    <button
                      onClick={() => onSelectPaintTool('bucket')}
                      className={`flex flex-col items-center justify-center py-2 border text-[10px] transition ${
                        paintTool === 'bucket'
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <PaintBucket className="w-3.5 h-3.5 mb-1" />
                      <span>Fill</span>
                    </button>
                    <button
                      onClick={() => onSelectPaintTool('eyedropper')}
                      className={`flex flex-col items-center justify-center py-2 border text-[10px] transition ${
                        paintTool === 'eyedropper'
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Pipette className="w-3.5 h-3.5 mb-1" />
                      <span>Sample</span>
                    </button>
                  </div>
                </div>

                {/* Active Swatch Quick Link to Matter */}
                <button
                  onClick={() => setActiveTab('matter')}
                  className="w-full flex items-center justify-between bg-[#121418] hover:bg-[#1f2229] p-2 border border-[#2a2e36] transition text-left"
                >
                  <div className="flex items-center space-x-2">
                    <div
                      className="w-5 h-5 border border-white/20 shrink-0"
                      style={{ backgroundColor: activeColor.hex }}
                    />
                    <div>
                      <div className="font-mono text-[11px] text-zinc-200">{activeColor.hex.toUpperCase()}</div>
                      <div className="text-[10px] text-zinc-500 capitalize">{activeMaterialType} · #{activeColorIndex}</div>
                    </div>
                  </div>
                  <span className="text-[10px] text-[#4da3ff]">Edit Matter →</span>
                </button>
              </div>
            )}

            {persona === 'builder' && (
              <div className="space-y-2.5 text-[11px]">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                  First-Person Controls
                </span>
                <div className="bg-[#121418] p-2.5 border border-[#2a2e36] space-y-1.5 text-[11px]">
                  <div className="flex justify-between"><span className="text-zinc-400">Move</span><span className="font-mono text-zinc-200">W A S D</span></div>
                  <div className="flex justify-between"><span className="text-zinc-400">Ascend / Descend</span><span className="font-mono text-zinc-200">Space / Shift</span></div>
                  <div className="flex justify-between"><span className="text-zinc-400">Break / Place</span><span className="font-mono text-zinc-200">LMB / RMB</span></div>
                  <div className="flex justify-between"><span className="text-zinc-400">Hotbar Slot</span><span className="font-mono text-zinc-200">1 – 9</span></div>
                  <div className="flex justify-between"><span className="text-zinc-400">Release Mouse</span><span className="font-mono text-zinc-200">Esc</span></div>
                </div>
              </div>
            )}

            {persona === 'animate' && (
              <div className="space-y-2.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                  Joint Rotation: {activeNode?.name}
                </span>
                {activeNode && (
                  <div className="space-y-2">
                    {['Pitch (X)', 'Yaw (Y)', 'Roll (Z)'].map((label, i) => (
                      <div key={label}>
                        <div className="flex justify-between text-[10px] mb-0.5">
                          <span className="text-zinc-400">{label}</span>
                          <span className="font-mono text-zinc-200">{activeNode.rotation[i]}°</span>
                        </div>
                        <input
                          type="range"
                          min="-180"
                          max="180"
                          step="1"
                          value={activeNode.rotation[i]}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            const newRot = [...activeNode.rotation] as [number, number, number];
                            newRot[i] = val;
                            onUpdateNodeTransform(activeNode.id, activeNode.position, newRot, activeNode.pivot);
                          }}
                          className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                        />
                      </div>
                    ))}

                    <div className="pt-2 flex space-x-1.5 border-t border-[#2a2e36]">
                      <button
                        onClick={onInsertKeyframe}
                        className="flex-1 py-1.5 bg-[#253244] hover:bg-[#2d3d52] text-white border border-[#3b5272] text-[11px] font-medium transition"
                      >
                        + Keyframe
                      </button>
                      <button
                        onClick={onDeleteKeyframe}
                        className="px-2.5 py-1.5 bg-[#121418] hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-[#2a2e36] text-[11px] transition"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {persona === 'render' && (() => {
              const aspectRatio = renderSettings.aspectRatio || '16:9';
              const resolutionPreset = renderSettings.resolutionPreset || '1080p';
              const backdropMode = renderSettings.backdropMode || 'solid';
              const floorMode = renderSettings.studioFloorMode || 'matte';

              return (
                <div className="space-y-3.5">
                  {/* Output Format & Export Resolution */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Frame &amp; Resolution
                      </span>
                      <span className="font-mono text-[10px] text-[#4da3ff]">
                        {exportDims.width} × {exportDims.height}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {(['free', '16:9', '9:16', '1:1'] as RenderAspectRatio[]).map(ratio => (
                        <button
                          key={ratio}
                          onClick={() => {
                            onUpdateRenderSettings({ aspectRatio: ratio });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] font-mono transition-colors ${
                            aspectRatio === ratio
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {ratio === 'free' ? 'Free' : ratio}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {(['720p', '1080p', '1440p', '4k'] as RenderResolutionPreset[]).map(res => (
                        <button
                          key={res}
                          onClick={() => {
                            onUpdateRenderSettings({ resolutionPreset: res });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] font-mono uppercase transition-colors ${
                            resolutionPreset === res
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Camera Lens */}
                  <div className="pt-2 border-t border-[#2a2e36] space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-zinc-400">Camera FOV</span>
                      <span className="font-mono text-zinc-200">{renderSettings.fov}°</span>
                    </div>
                    <input
                      type="range"
                      min="20"
                      max="85"
                      step="1"
                      value={renderSettings.fov}
                      onChange={(e) => onUpdateRenderSettings({ fov: parseInt(e.target.value, 10) })}
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>

                  {/* Virtual Studio Floor */}
                  <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                      Studio Floor
                    </span>
                    <div className="grid grid-cols-4 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'matte', label: 'Matte' },
                        { id: 'reflective', label: 'Glossy' },
                        { id: 'shadow', label: 'Shadow' },
                        { id: 'off', label: 'Off' },
                      ] as { id: RenderStudioFloorMode; label: string }[]).map(f => (
                        <button
                          key={f.id}
                          onClick={() => {
                            onUpdateRenderSettings({ studioFloorMode: f.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            floorMode === f.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {(floorMode === 'matte' || floorMode === 'reflective') && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between bg-[#121418] px-2 py-1.5 border border-[#2a2e36]">
                          <span className="text-[10px] text-zinc-400">Floor Tint</span>
                          <div className="flex items-center space-x-1.5">
                            {['#14171d', '#252932', '#475569', '#d4d8df'].map(hex => (
                              <button
                                key={hex}
                                onClick={() => onUpdateRenderSettings({ studioFloorColor: hex })}
                                className={`w-4 h-4 border ${
                                  (renderSettings.studioFloorColor || '#1a1d24').toLowerCase() === hex
                                    ? 'border-[#4da3ff]'
                                    : 'border-[#2a2e36]'
                                }`}
                                style={{ backgroundColor: hex }}
                                title={hex.toUpperCase()}
                              />
                            ))}
                            <label className="relative w-5 h-4 border border-white/25 cursor-pointer overflow-hidden" title="Custom Floor Color">
                              <div className="w-full h-full" style={{ backgroundColor: renderSettings.studioFloorColor || '#1a1d24' }} />
                              <input
                                type="color"
                                value={renderSettings.studioFloorColor || '#1a1d24'}
                                onChange={(e) => onUpdateRenderSettings({ studioFloorColor: e.target.value })}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                              />
                            </label>
                          </div>
                        </div>

                        {floorMode === 'reflective' && (
                          <div>
                            <div className="flex justify-between text-[10px] mb-0.5">
                              <span className="text-zinc-400">Floor Roughness</span>
                              <span className="font-mono text-zinc-200">
                                {(renderSettings.studioFloorRoughness ?? 0.24).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min="0.06"
                              max="0.65"
                              step="0.02"
                              value={renderSettings.studioFloorRoughness ?? 0.24}
                              onChange={(e) => onUpdateRenderSettings({ studioFloorRoughness: parseFloat(e.target.value) })}
                              className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Backdrop (Solid / Gradient / Image) */}
                  <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                    <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                      Backdrop
                    </span>

                    <div className="grid grid-cols-3 bg-[#121418] border border-[#2a2e36] text-[10px]">
                      {([
                        { id: 'solid', label: 'Solid' },
                        { id: 'gradient', label: 'Gradient' },
                        { id: 'image', label: 'Image' },
                      ] as { id: RenderBackdropMode; label: string }[]).map(mode => (
                        <button
                          key={mode.id}
                          onClick={() => {
                            onUpdateRenderSettings({ backdropMode: mode.id });
                            sounds.playClick();
                          }}
                          className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                            backdropMode === mode.id
                              ? 'bg-[#253244] text-white font-semibold'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>

                    {backdropMode === 'solid' && (
                      <div className="flex items-center justify-between bg-[#121418] px-2 py-1.5 border border-[#2a2e36]">
                        <div className="flex items-center space-x-1.5">
                          {[
                            { hex: '#111317', label: 'Graphite' },
                            { hex: '#000000', label: 'Void' },
                            { hex: '#1c2026', label: 'Slate' },
                            { hex: '#2e3440', label: 'Nord' },
                            { hex: '#e5e7eb', label: 'Studio White' },
                          ].map(bg => (
                            <button
                              key={bg.hex}
                              onClick={() => onUpdateRenderSettings({ backdropColor: bg.hex })}
                              className={`w-5 h-5 border transition ${
                                renderSettings.backdropColor === bg.hex
                                  ? 'border-[#4da3ff] ring-1 ring-[#4da3ff]'
                                  : 'border-[#2a2e36]'
                              }`}
                              style={{ backgroundColor: bg.hex }}
                              title={bg.label}
                            />
                          ))}
                        </div>
                        <label className="relative w-6 h-5 border border-white/25 cursor-pointer overflow-hidden" title="Pick Solid Color">
                          <div className="w-full h-full" style={{ backgroundColor: renderSettings.backdropColor }} />
                          <input
                            type="color"
                            value={renderSettings.backdropColor}
                            onChange={(e) => onUpdateRenderSettings({ backdropColor: e.target.value })}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                        </label>
                      </div>
                    )}

                    {backdropMode === 'gradient' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between bg-[#121418] p-2 border border-[#2a2e36] space-x-2">
                          <label className="flex-1 flex items-center justify-between text-[10px] text-zinc-400 cursor-pointer">
                            <span>Top</span>
                            <span className="relative w-8 h-5 border border-white/25 overflow-hidden">
                              <span className="block w-full h-full" style={{ backgroundColor: renderSettings.backdropColor }} />
                              <input
                                type="color"
                                value={renderSettings.backdropColor}
                                onChange={(e) => onUpdateRenderSettings({ backdropColor: e.target.value })}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                              />
                            </span>
                          </label>
                          <label className="flex-1 flex items-center justify-between text-[10px] text-zinc-400 cursor-pointer">
                            <span>Bottom</span>
                            <span className="relative w-8 h-5 border border-white/25 overflow-hidden">
                              <span className="block w-full h-full" style={{ backgroundColor: renderSettings.backdropColor2 || '#232834' }} />
                              <input
                                type="color"
                                value={renderSettings.backdropColor2 || '#232834'}
                                onChange={(e) => onUpdateRenderSettings({ backdropColor2: e.target.value })}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                              />
                            </span>
                          </label>
                        </div>

                        <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                          {(['vertical', 'radial'] as const).map(style => (
                            <button
                              key={style}
                              onClick={() => onUpdateRenderSettings({ backdropGradientStyle: style })}
                              className={`py-1 capitalize border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                                (renderSettings.backdropGradientStyle || 'vertical') === style
                                  ? 'bg-[#253244] text-white font-semibold'
                                  : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {style}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-5 gap-1">
                          {GRADIENT_PRESETS.map(p => (
                            <button
                              key={p.label}
                              onClick={() =>
                                onUpdateRenderSettings({
                                  backdropColor: p.top,
                                  backdropColor2: p.bottom,
                                  backdropGradientStyle: p.style,
                                })
                              }
                              className="h-5 border border-[#2a2e36] hover:border-[#4da3ff] transition"
                              style={{
                                background: p.style === 'radial'
                                  ? `radial-gradient(circle, ${p.bottom}, ${p.top})`
                                  : `linear-gradient(to bottom, ${p.top}, ${p.bottom})`,
                              }}
                              title={p.label}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {backdropMode === 'image' && (
                      <div className="space-y-2">
                        <div
                          onClick={() => backdropFileInputRef.current?.click()}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setIsDraggingBackdrop(true);
                          }}
                          onDragLeave={() => setIsDraggingBackdrop(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setIsDraggingBackdrop(false);
                            handleBackdropImageFile(e.dataTransfer.files?.[0]);
                          }}
                          className={`border border-dashed p-3 flex flex-col items-center justify-center cursor-pointer transition text-center space-y-1 ${
                            isDraggingBackdrop
                              ? 'border-[#4da3ff] bg-[#1e2633]'
                              : 'border-[#3c424e] hover:border-[#4da3ff] bg-[#121418]'
                          }`}
                        >
                          {renderSettings.backdropImage ? (
                            <div className="w-full flex items-center space-x-2">
                              <img
                                src={renderSettings.backdropImage}
                                alt="Backdrop preview"
                                className="w-10 h-10 object-cover border border-[#2a2e36] shrink-0"
                              />
                              <div className="flex-1 text-left min-w-0">
                                <div className="text-[10px] font-medium text-zinc-200 truncate">Image loaded</div>
                                <div className="text-[9px] text-zinc-500">Click or drop to replace</div>
                              </div>
                            </div>
                          ) : (
                            <>
                              <Upload className="w-4 h-4 text-zinc-400" />
                              <span className="text-[10px] text-zinc-300 font-medium">Drop image or browse</span>
                              <span className="text-[9px] text-zinc-500">PNG · JPG · WEBP</span>
                            </>
                          )}
                          <input
                            ref={backdropFileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              handleBackdropImageFile(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </div>

                        {renderSettings.backdropImage && (
                          <div className="flex items-center space-x-1.5">
                            <div className="flex-1 grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                              {(['cover', 'contain'] as const).map(fit => (
                                <button
                                  key={fit}
                                  onClick={() => onUpdateRenderSettings({ backdropImageFit: fit })}
                                  className={`py-1 capitalize border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                                    (renderSettings.backdropImageFit || 'cover') === fit
                                      ? 'bg-[#253244] text-white font-semibold'
                                      : 'text-zinc-400 hover:text-zinc-200'
                                  }`}
                                >
                                  {fit}
                                </button>
                              ))}
                            </div>
                            <button
                              onClick={() => onUpdateRenderSettings({ backdropImage: null })}
                              className="px-2 py-1 bg-[#121418] hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-[#2a2e36] text-[10px] transition flex items-center space-x-1"
                              title="Clear Backdrop Image"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Export Action */}
                  <div className="pt-2 border-t border-[#2a2e36] space-y-2">
                    <label className="flex items-center space-x-2 cursor-pointer text-[11px] text-zinc-300">
                      <input
                        type="checkbox"
                        checked={transparentSnapshot}
                        onChange={(e) => setTransparentSnapshot(e.target.checked)}
                        className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>Transparent Alpha PNG</span>
                    </label>

                    <button
                      onClick={() => onCaptureSnapshot(transparentSnapshot)}
                      className="w-full py-1.5 px-2 bg-[#253244] hover:bg-[#2d3d52] text-white border border-[#3b5272] font-medium text-[11px] flex items-center justify-center space-x-1.5 transition"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#4da3ff]" />
                      <span>Render PNG ({exportDims.width}×{exportDims.height})</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {/* ================= TAB 2: MATTER (MagicaVoxel Palette + Physical Materials) ================= */}
        {activeTab === 'matter' && (
          <div className="space-y-3">
            {/* Active Swatch + Color Picker */}
            <div className="flex items-center space-x-2 bg-[#121418] p-2 border border-[#2a2e36]">
              <label className="relative w-7 h-7 border border-white/25 shrink-0 cursor-pointer overflow-hidden" title="Pick Custom Color">
                <div className="w-full h-full" style={{ backgroundColor: activeColor.hex }} />
                <input
                  type="color"
                  value={activeColor.hex}
                  onChange={(e) => {
                    const hex = e.target.value;
                    const rgb = hexToRgb(hex);
                    onUpdatePaletteColor(activeColorIndex, { hex, r: rgb.r, g: rgb.g, b: rgb.b });
                  }}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-zinc-100">{activeColor.hex.toUpperCase()}</span>
                  <span className="font-mono text-[10px] text-zinc-500">#{activeColorIndex}</span>
                </div>
                <div className="text-[10px] text-zinc-400 capitalize">{activeMaterialType}</div>
              </div>
            </div>

            {/* 256-Color Palette Grid */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                  Palette
                </span>
                <div className="flex space-x-1">
                  {[0, 1, 2, 3].map(page => (
                    <button
                      key={page}
                      onClick={() => setSelectedPalettePage(page)}
                      className={`px-1.5 py-0.5 text-[10px] font-mono border transition ${
                        selectedPalettePage === page
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#121418] border-[#2a2e36] text-zinc-500 hover:text-zinc-200'
                      }`}
                    >
                      {page + 1}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-8 gap-0.5 bg-[#121418] p-1 border border-[#2a2e36]">
                {palette.slice(selectedPalettePage * 64, (selectedPalettePage + 1) * 64).map((c, i) => {
                  const globalIndex = selectedPalettePage * 64 + i;
                  if (globalIndex === 0) {
                    return <div key={0} className="w-6 h-6 bg-[#181a1f] border border-dashed border-zinc-700" title="Air (#0)" />;
                  }
                  const isSelected = globalIndex === activeColorIndex;
                  const mType = resolveMaterialType(c);
                  return (
                    <button
                      key={globalIndex}
                      onClick={() => {
                        onSelectColor(globalIndex);
                        sounds.playClick();
                      }}
                      className={`w-6 h-6 relative transition-transform ${
                        isSelected
                          ? 'ring-2 ring-white z-10 scale-105'
                          : 'hover:ring-1 hover:ring-white/60'
                      }`}
                      style={{
                        backgroundColor: c.hex,
                        opacity: (mType === 'glass' || mType === 'water') ? 0.72 : 1,
                      }}
                      title={`#${globalIndex} ${c.hex.toUpperCase()} (${mType})`}
                    >
                      {/* Subtle material indicator corner dot */}
                      {mType !== 'diffuse' && (
                        <span
                          className={`absolute bottom-0.5 right-0.5 w-1.5 h-1.5 ${
                            mType === 'emissive'
                              ? 'bg-white'
                              : mType === 'water'
                              ? 'bg-sky-200'
                              : mType === 'glass'
                              ? 'bg-cyan-100 border border-black/40'
                              : 'bg-amber-300'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* MagicaVoxel Material Type Selector */}
            <div className="pt-2 border-t border-[#2a2e36] space-y-2.5">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1.5 block">
                  Material Shader
                </span>
                <div className="grid grid-cols-5 bg-[#121418] border border-[#2a2e36] text-[10px]">
                  {([
                    { id: 'diffuse', label: 'Matte' },
                    { id: 'metal', label: 'Metal' },
                    { id: 'glass', label: 'Glass' },
                    { id: 'water', label: 'Water' },
                    { id: 'emissive', label: 'Glow' },
                  ] as { id: VoxelMaterialType; label: string }[]).map(mat => (
                    <button
                      key={mat.id}
                      onClick={() => applyMaterialPreset(mat.id)}
                      className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors ${
                        activeMaterialType === mat.id
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {mat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Physical Surface Sliders */}
              <div className="space-y-2">
                <div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-zinc-400">Roughness</span>
                    <span className="font-mono text-zinc-200">{activeColor.roughness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.04"
                    max="1"
                    step="0.02"
                    value={activeColor.roughness}
                    onChange={(e) => onUpdatePaletteColor(activeColorIndex, { roughness: parseFloat(e.target.value) })}
                    className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                  />
                </div>

                {(activeMaterialType === 'diffuse' || activeMaterialType === 'metal') && (
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Metalness</span>
                      <span className="font-mono text-zinc-200">{activeColor.metalness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.02"
                      value={activeColor.metalness}
                      onChange={(e) => onUpdatePaletteColor(activeColorIndex, { metalness: parseFloat(e.target.value) })}
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                )}

                {activeMaterialType === 'emissive' && (
                  <div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span className="text-zinc-400">Emission Power</span>
                      <span className="font-mono text-zinc-200">{activeColor.emissive.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="2.0"
                      step="0.05"
                      value={activeColor.emissive}
                      onChange={(e) => onUpdatePaletteColor(activeColorIndex, { emissive: parseFloat(e.target.value) })}
                      className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                    />
                  </div>
                )}

                {(activeMaterialType === 'glass' || activeMaterialType === 'water') && (
                  <>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">Density / Opacity</span>
                        <span className="font-mono text-zinc-200">{(activeColor.opacity ?? 0.5).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min="0.15"
                        max="0.95"
                        step="0.02"
                        value={activeColor.opacity ?? 0.5}
                        onChange={(e) => {
                          const op = parseFloat(e.target.value);
                          onUpdatePaletteColor(activeColorIndex, { opacity: op, a: Math.round(op * 255) });
                        }}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-zinc-400">IOR</span>
                        <span className="font-mono text-zinc-200">{(activeColor.ior ?? 1.45).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min="1.10"
                        max="2.20"
                        step="0.02"
                        value={activeColor.ior ?? 1.45}
                        onChange={(e) => onUpdatePaletteColor(activeColorIndex, { ior: parseFloat(e.target.value) })}
                        className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 3: RENDER (Lighting, Sun, Shadows, Bloom, Seams) ================= */}
        {activeTab === 'render' && (
          <div className="space-y-3">
            {/* Sun & Lighting */}
            <div className="space-y-2">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Studio Light &amp; Sun
              </span>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Sun Intensity</span>
                  <span className="font-mono text-zinc-200">{renderSettings.keyLightIntensity.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="4.0"
                  step="0.1"
                  value={renderSettings.keyLightIntensity}
                  onChange={(e) => onUpdateRenderSettings({ keyLightIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Sun Azimuth</span>
                  <span className="font-mono text-zinc-200">{renderSettings.sunAzimuth ?? 42}°</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="2"
                  value={renderSettings.sunAzimuth ?? 42}
                  onChange={(e) => onUpdateRenderSettings({ sunAzimuth: parseInt(e.target.value, 10) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Sun Elevation</span>
                  <span className="font-mono text-zinc-200">{renderSettings.sunElevation ?? 54}°</span>
                </div>
                <input
                  type="range"
                  min="12"
                  max="85"
                  step="1"
                  value={renderSettings.sunElevation ?? 54}
                  onChange={(e) => onUpdateRenderSettings({ sunElevation: parseInt(e.target.value, 10) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Environment IBL</span>
                  <span className="font-mono text-zinc-200">{(renderSettings.envIntensity ?? 0.65).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1.5"
                  step="0.05"
                  value={renderSettings.envIntensity ?? 0.65}
                  onChange={(e) => onUpdateRenderSettings({ envIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>
            </div>

            {/* Post & Shading */}
            <div className="space-y-2 pt-2 border-t border-[#2a2e36]">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold block">
                Atmosphere &amp; Seams
              </span>

              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-300">Emissive Bloom</span>
                <input
                  type="checkbox"
                  checked={renderSettings.bloomGlow}
                  onChange={(e) => onUpdateRenderSettings({ bloomGlow: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              {renderSettings.bloomGlow && (
                <div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span className="text-zinc-400">Bloom Strength</span>
                    <span className="font-mono text-zinc-200">{renderSettings.bloomIntensity.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.05"
                    value={renderSettings.bloomIntensity}
                    onChange={(e) => onUpdateRenderSettings({ bloomIntensity: parseFloat(e.target.value) })}
                    className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                  />
                </div>
              )}

              <div>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span className="text-zinc-400">Voxel Edge Seams</span>
                  <span className="font-mono text-zinc-200">{isGridActive ? `${gridPercent}%` : 'Off'}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.8"
                  step="0.02"
                  value={renderSettings.voxelGrid ? renderSettings.edgeDarkness : 0}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (val <= 0.005) onUpdateRenderSettings({ voxelGrid: false, edgeDarkness: 0 });
                    else onUpdateRenderSettings({ voxelGrid: true, edgeDarkness: val });
                  }}
                  className="w-full accent-[#4da3ff] bg-[#121418] h-1.5 cursor-pointer"
                />
              </div>

              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-300">Cast Shadows</span>
                <input
                  type="checkbox"
                  checked={renderSettings.groundShadow}
                  onChange={(e) => onUpdateRenderSettings({ groundShadow: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              {persona !== 'render' && (
                <label className="flex items-center justify-between cursor-pointer text-[11px]">
                  <span className="text-zinc-300">Floor Grid</span>
                  <input
                    type="checkbox"
                    checked={renderSettings.groundGrid}
                    onChange={(e) => onUpdateRenderSettings({ groundGrid: e.target.checked })}
                    className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                  />
                </label>
              )}

              <label className="flex items-center justify-between cursor-pointer text-[11px]">
                <span className="text-zinc-300">Block Studs</span>
                <input
                  type="checkbox"
                  checked={renderSettings.studs}
                  onChange={(e) => onUpdateRenderSettings({ studs: e.target.checked })}
                  className="accent-[#4da3ff] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}
      </div>
      </div>
    </aside>
  );
};
