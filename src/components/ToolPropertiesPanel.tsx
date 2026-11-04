/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  EditTool,
  PaintTool,
  PaletteColor,
  RenderSettings,
  SceneNode,
  WorkspacePersona,
} from '../types/voxel';
import {
  Paintbrush,
  Box,
  Slash,
  Maximize2,
  Eraser,
  Pipette,
  Camera,
  Volume2,
  VolumeX,
  ChevronRight,
  ChevronLeft,
  Wrench,
  Palette,
  SunMedium,
  Check,
} from 'lucide-react';
import { sounds } from '../utils/audio';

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
  brushSize: number;
  onChangeBrushSize: (size: number) => void;
  mirrorX: boolean;
  mirrorY: boolean;
  mirrorZ: boolean;
  onToggleMirror: (axis: 'x' | 'y' | 'z') => void;
  nodes: SceneNode[];
  activeNodeId: string;
  onSelectNode: (id: string) => void;
  onAddChildNode: (parentId: string) => void;
  onAddRootNode: () => void;
  onDeleteNode: (id: string) => void;
  onToggleNodeVisibility: (id: string) => void;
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
  brushSize,
  onChangeBrushSize,
  mirrorX,
  mirrorY,
  mirrorZ,
  onToggleMirror,
  nodes,
  activeNodeId,
  onSelectNode,
  onAddRootNode,
  onDeleteNode,
  onToggleNodeVisibility,
  onUpdateNodeTransform,
  onInsertKeyframe,
  onDeleteKeyframe,
  renderSettings,
  onUpdateRenderSettings,
  onCaptureSnapshot,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<'tools' | 'palette' | 'studio'>('tools');
  const [selectedPalettePage, setSelectedPalettePage] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [transparentSnapshot, setTransparentSnapshot] = useState(false);

  const activeColor = palette[activeColorIndex] || palette[1];
  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];

  const handleSoundToggle = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    sounds.enabled = next;
  };

  const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
  const gridPercent = isGridActive ? Math.round((renderSettings.edgeDarkness / 0.8) * 100) : 0;

  if (isCollapsed) {
    return (
      <div className="shrink-0 flex items-start">
        <button
          onClick={() => setIsCollapsed(false)}
          className="h-10 px-2 rounded-xl bg-[#0c1322] border border-[#1a2842] hover:border-[#38bdf8] text-slate-400 hover:text-[#38bdf8] shadow-lg flex items-center space-x-1 text-xs font-mono transition"
          title="Inspektor öffnen"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <Wrench className="w-4 h-4 text-[#38bdf8]" />
        </button>
      </div>
    );
  }

  return (
    <aside className="w-72 shrink-0 bg-[#0c1322] border border-[#1a2842] rounded-xl shadow-xl flex flex-col overflow-hidden text-xs text-slate-300 select-none">
      {/* Header bar with segmented tabs matching DAW/DCC styling */}
      <div className="h-10 px-2.5 border-b border-[#1a2842] flex items-center justify-between bg-[#080d16]/70">
        <div className="flex items-center space-x-1 bg-[#060a12] p-0.5 rounded-lg border border-[#1a2842]">
          <button
            onClick={() => setActiveTab('tools')}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold transition ${
              activeTab === 'tools'
                ? 'bg-[#121f35] border border-[#23385d] text-[#38bdf8] shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wrench className="w-3 h-3" />
            <span>Tools</span>
          </button>
          <button
            onClick={() => setActiveTab('palette')}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold transition ${
              activeTab === 'palette'
                ? 'bg-[#121f35] border border-[#23385d] text-[#38bdf8] shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Palette className="w-3 h-3" />
            <span>Palette</span>
          </button>
          <button
            onClick={() => setActiveTab('studio')}
            className={`flex items-center space-x-1 px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold transition ${
              activeTab === 'studio'
                ? 'bg-[#121f35] border border-[#23385d] text-[#38bdf8] shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <SunMedium className="w-3 h-3" />
            <span>Studio</span>
          </button>
        </div>

        <div className="flex items-center space-x-1">
          <button
            onClick={handleSoundToggle}
            className={`p-1 rounded transition ${
              soundEnabled ? 'text-slate-400 hover:text-[#38bdf8]' : 'text-slate-600 hover:text-slate-400'
            }`}
            title={soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => setIsCollapsed(true)}
            className="p-1 text-slate-500 hover:text-slate-300 rounded hover:bg-[#121f35] transition"
            title="Collapse Panel"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {/* ================= TAB: TOOLS ================= */}
        {activeTab === 'tools' && (
          <>
            {/* EDIT PERSONA */}
            {persona === 'edit' && (
              <>
                {/* Tools Grid */}
                <div>
                  <span className="text-[10px] font-mono text-slate-400 mb-1 block">Tools</span>
                  <div className="grid grid-cols-5 gap-1">
                    {[
                      { id: 'brush' as EditTool, label: 'Brush', icon: <Paintbrush className="w-3.5 h-3.5" /> },
                      { id: 'box' as EditTool, label: 'Box', icon: <Box className="w-3.5 h-3.5" /> },
                      { id: 'line' as EditTool, label: 'Line', icon: <Slash className="w-3.5 h-3.5" /> },
                      { id: 'extrude' as EditTool, label: 'Extrude', icon: <Maximize2 className="w-3.5 h-3.5" /> },
                      { id: 'eraser' as EditTool, label: 'Eraser', icon: <Eraser className="w-3.5 h-3.5" /> },
                    ].map(tool => (
                      <button
                        key={tool.id}
                        onClick={() => {
                          onSelectEditTool(tool.id);
                          sounds.playClick();
                        }}
                        className={`flex flex-col items-center justify-center p-1.5 rounded-lg border transition ${
                          editTool === tool.id
                            ? 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8] shadow-sm'
                            : 'bg-[#080d16] border-[#1a2842] text-slate-400 hover:text-slate-200'
                        }`}
                        title={tool.label}
                      >
                        {tool.icon}
                        <span className="text-[8px] mt-0.5 font-mono">{tool.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Symmetry Planes */}
                <div className="flex items-center space-x-1.5 bg-[#080d16] p-1.5 rounded-lg border border-[#1a2842]">
                  <span className="text-[10px] font-mono text-slate-500 w-14">Mirror:</span>
                  {(['x', 'y', 'z'] as const).map(axis => {
                    const active = axis === 'x' ? mirrorX : axis === 'y' ? mirrorY : mirrorZ;
                    return (
                      <button
                        key={axis}
                        onClick={() => onToggleMirror(axis)}
                        className={`flex-1 py-1 rounded font-mono font-bold text-[10px] border text-center transition ${
                          active
                            ? 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8]'
                            : 'bg-[#0c1322] border-[#1a2842] text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {axis.toUpperCase()}
                      </button>
                    );
                  })}
                </div>

                {/* Active Color Preview & Hex */}
                <div className="flex items-center space-x-2 bg-[#080d16] p-1.5 rounded-lg border border-[#1a2842]">
                  <div
                    className="w-5 h-5 rounded border border-white/20 shrink-0 shadow-sm"
                    style={{ backgroundColor: activeColor.hex }}
                  />
                  <span className="font-mono text-[11px] text-slate-200 truncate">{activeColor.hex.toUpperCase()}</span>
                  <span className="font-mono text-[9px] text-slate-500 ml-auto">#{activeColorIndex}</span>
                </div>

                {/* Mesh Mode Switch */}
                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#1a2842]">
                  <span className="text-slate-400 font-mono text-[10px]">Mesh:</span>
                  <div className="flex bg-[#080d16] p-0.5 rounded-lg border border-[#1a2842] text-[9px] font-mono">
                    <button
                      onClick={() => onUpdateRenderSettings({ meshingMode: 'cubes' })}
                      className={`px-2 py-0.5 rounded transition ${(renderSettings.meshingMode || 'cubes') === 'cubes' ? 'bg-[#38bdf8] text-black font-bold' : 'text-slate-400 hover:text-white'}`}
                    >
                      3D Cubes
                    </button>
                    <button
                      onClick={() => onUpdateRenderSettings({ meshingMode: 'greedy' })}
                      className={`px-2 py-0.5 rounded transition ${renderSettings.meshingMode === 'greedy' ? 'bg-[#38bdf8] text-black font-bold' : 'text-slate-400 hover:text-white'}`}
                    >
                      Greedy
                    </button>
                  </div>
                </div>

                {/* Compact Voxel Grid Slider */}
                <div className="space-y-1 pt-1 border-t border-[#1a2842]">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-slate-400">Voxel Grid</span>
                    <span className={isGridActive ? 'text-[#38bdf8] font-bold' : 'text-slate-500'}>
                      {isGridActive ? `${gridPercent}%` : 'Off'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="0.8"
                    step="0.02"
                    value={renderSettings.voxelGrid ? renderSettings.edgeDarkness : 0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (val <= 0.005) {
                        onUpdateRenderSettings({ voxelGrid: false, edgeDarkness: 0 });
                      } else {
                        onUpdateRenderSettings({ voxelGrid: true, edgeDarkness: val });
                      }
                    }}
                    className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                  />
                </div>
              </>
            )}

            {/* PAINT PERSONA */}
            {persona === 'paint' && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => onSelectPaintTool('paint')}
                    className={`flex items-center justify-center space-x-1.5 p-2 rounded-lg border font-mono text-[11px] transition ${
                      paintTool === 'paint'
                        ? 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8]'
                        : 'bg-[#080d16] border-[#1a2842] text-slate-400'
                    }`}
                  >
                    <Paintbrush className="w-3.5 h-3.5" />
                    <span>Brush</span>
                  </button>
                  <button
                    onClick={() => onSelectPaintTool('bucket')}
                    className={`flex items-center justify-center space-x-1.5 p-2 rounded-lg border font-mono text-[11px] transition ${
                      paintTool === 'bucket'
                        ? 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8]'
                        : 'bg-[#080d16] border-[#1a2842] text-slate-400'
                    }`}
                  >
                    <Pipette className="w-3.5 h-3.5" />
                    <span>Bucket</span>
                  </button>
                </div>

                {/* Symmetry Planes (also for Paint Mode) */}
                <div className="flex items-center space-x-1.5 bg-[#080d16] p-1.5 rounded-lg border border-[#1a2842]">
                  <span className="text-[10px] font-mono text-slate-500 w-14">Mirror:</span>
                  {(['x', 'y', 'z'] as const).map(axis => {
                    const active = axis === 'x' ? mirrorX : axis === 'y' ? mirrorY : mirrorZ;
                    return (
                      <button
                        key={axis}
                        onClick={() => onToggleMirror(axis)}
                        className={`flex-1 py-1 rounded font-mono font-bold text-[10px] border text-center transition ${
                          active
                            ? 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8]'
                            : 'bg-[#0c1322] border-[#1a2842] text-slate-500 hover:text-slate-300'
                        }`}
                        title={`Symmetric painting on ${axis.toUpperCase()} axis`}
                      >
                        {axis.toUpperCase()}
                      </button>
                    );
                  })}
                </div>

                {/* Active Color Preview & Hex */}
                <div className="flex items-center space-x-2 bg-[#080d16] p-1.5 rounded-lg border border-[#1a2842]">
                  <div
                    className="w-6 h-6 rounded border border-white/20 shrink-0"
                    style={{ backgroundColor: activeColor.hex }}
                  />
                  <div>
                    <div className="font-mono text-[11px] text-slate-200">{activeColor.hex.toUpperCase()}</div>
                    <div className="text-[9px] text-slate-500 font-mono">Index #{activeColorIndex}</div>
                  </div>
                </div>

                {/* Material Sliders */}
                <div className="space-y-2 pt-1 border-t border-[#1a2842]">
                  <span className="font-mono text-[10px] text-slate-400 block font-semibold">Material Properties</span>
                  <div>
                    <div className="flex justify-between text-[10px] font-mono mb-0.5">
                      <span className="text-slate-400">Roughness</span>
                      <span className="text-[#38bdf8]">{activeColor.roughness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={activeColor.roughness}
                      onChange={(e) =>
                        onUpdatePaletteColor(activeColorIndex, { roughness: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] font-mono mb-0.5">
                      <span className="text-slate-400">Metalness</span>
                      <span className="text-[#38bdf8]">{activeColor.metalness.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={activeColor.metalness}
                      onChange={(e) =>
                        onUpdatePaletteColor(activeColorIndex, { metalness: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] font-mono mb-0.5">
                      <span className="text-slate-400">Emissive</span>
                      <span className="text-[#38bdf8]">{activeColor.emissive.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={activeColor.emissive}
                      onChange={(e) =>
                        onUpdatePaletteColor(activeColorIndex, { emissive: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                    />
                  </div>
                </div>
              </>
            )}

            {/* BUILDER PERSONA */}
            {persona === 'builder' && (
              <div className="space-y-2.5">
                <div className="flex items-center space-x-2 bg-[#080d16] p-2 rounded-lg border border-[#1a2842]">
                  <div
                    className="w-6 h-6 rounded-sm border border-white/20 shrink-0 shadow-sm"
                    style={{ backgroundColor: activeColor.hex }}
                  />
                  <div>
                    <div className="font-mono text-[11px] text-slate-200">{activeColor.hex.toUpperCase()}</div>
                    <div className="font-mono text-[9px] text-slate-500">Block Slot #{activeColorIndex}</div>
                  </div>
                </div>

                <div className="bg-[#080d16] p-2 rounded-lg border border-[#1a2842] space-y-1 font-mono text-[10px]">
                  <div className="text-[#38bdf8] font-bold">First-Person Controls</div>
                  <div className="text-slate-400">Click in Viewport: Lock Mouse</div>
                  <div className="text-slate-400">W, A, S, D: Walk</div>
                  <div className="text-slate-400">Space: Fly Up</div>
                  <div className="text-slate-400">Shift: Fly Down</div>
                  <div className="text-slate-400">1 - 9: Select Hotbar Block</div>
                  <div className="text-slate-400">Left Click: Break Block</div>
                  <div className="text-slate-400">Right Click: Place Block</div>
                </div>

                <div className="space-y-1 pt-1 border-t border-[#1a2842]">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-slate-400">Voxel Grid</span>
                    <span className={isGridActive ? 'text-[#38bdf8] font-bold' : 'text-slate-500'}>
                      {isGridActive ? `${gridPercent}%` : 'Off'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="0.8"
                    step="0.02"
                    value={renderSettings.voxelGrid ? renderSettings.edgeDarkness : 0}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (val <= 0.005) {
                        onUpdateRenderSettings({ voxelGrid: false, edgeDarkness: 0 });
                      } else {
                        onUpdateRenderSettings({ voxelGrid: true, edgeDarkness: val });
                      }
                    }}
                    className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* ANIMATE PERSONA */}
            {persona === 'animate' && (
              <div className="space-y-2">
                <span className="font-mono text-[10px] text-slate-400 block font-semibold">Active Part: {activeNode?.name}</span>
                {activeNode && (
                  <div className="space-y-1.5">
                    {['Pitch (X)', 'Yaw (Y)', 'Roll (Z)'].map((label, i) => (
                      <div key={label}>
                        <div className="flex justify-between text-[9px] font-mono mb-0.5">
                          <span className="text-slate-500">{label}</span>
                          <span className="text-[#38bdf8]">{activeNode.rotation[i]}°</span>
                        </div>
                        <input
                          type="range"
                          min="-90"
                          max="90"
                          step="1"
                          value={activeNode.rotation[i]}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            const newRot = [...activeNode.rotation] as [number, number, number];
                            newRot[i] = val;
                            onUpdateNodeTransform(activeNode.id, activeNode.position, newRot, activeNode.pivot);
                          }}
                          className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                        />
                      </div>
                    ))}

                    <div className="pt-1 flex space-x-1">
                      <button
                        onClick={onInsertKeyframe}
                        className="flex-1 py-1.5 bg-[#121f35] hover:bg-[#1a2842] text-[#38bdf8] border border-[#23385d] rounded-lg text-[10px] font-mono font-medium transition"
                      >
                        + Add Keyframe
                      </button>
                      <button
                        onClick={onDeleteKeyframe}
                        className="px-2 py-1.5 bg-[#080d16] hover:bg-red-950/40 text-slate-400 hover:text-red-400 border border-[#1a2842] rounded-lg text-[10px] font-mono transition"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* RENDER PERSONA */}
            {persona === 'render' && (
              <div className="space-y-2.5">
                <div>
                  <span className="text-[10px] font-mono text-slate-400 mb-1 block">Backdrop Color</span>
                  <div className="grid grid-cols-5 gap-1">
                    {[
                      { hex: '#070b12', label: 'Dark' },
                      { hex: '#000000', label: 'Void' },
                      { hex: '#0f172a', label: 'Slate' },
                      { hex: '#1e293b', label: 'Grey' },
                      { hex: '#082f49', label: 'Cyan' },
                    ].map(bg => (
                      <button
                        key={bg.hex}
                        onClick={() => onUpdateRenderSettings({ backdropColor: bg.hex })}
                        className={`h-6 rounded-md border transition ${
                          renderSettings.backdropColor === bg.hex
                            ? 'border-[#38bdf8] ring-1 ring-[#38bdf8]'
                            : 'border-[#1a2842]'
                        }`}
                        style={{ backgroundColor: bg.hex }}
                        title={bg.label}
                      />
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#1a2842] space-y-1.5">
                  <label className="flex items-center space-x-1.5 cursor-pointer text-[10px] text-slate-400 font-mono">
                    <input
                      type="checkbox"
                      checked={transparentSnapshot}
                      onChange={(e) => setTransparentSnapshot(e.target.checked)}
                      className="accent-[#38bdf8] w-3 h-3 cursor-pointer"
                    />
                    <span>Transparent Background</span>
                  </label>

                  <button
                    onClick={() => onCaptureSnapshot(transparentSnapshot)}
                    className="w-full py-1.5 px-2 bg-[#0284c7] hover:bg-[#0369a1] text-white font-medium rounded-lg text-xs font-mono flex items-center justify-center space-x-1.5 transition shadow-sm"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Capture Screenshot (PNG)</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* ================= TAB: PALETTE (256 Colors) ================= */}
        {activeTab === 'palette' && (
          <div className="space-y-2.5">
            {/* Active Color Preview & Hex */}
            <div className="flex items-center space-x-2 bg-[#080d16] p-2 rounded-lg border border-[#1a2842]">
              <div
                className="w-7 h-7 rounded border border-white/20 shrink-0 shadow-sm"
                style={{ backgroundColor: activeColor.hex }}
              />
              <div className="truncate">
                <span className="font-mono text-xs font-bold text-slate-200 block truncate">{activeColor.hex.toUpperCase()}</span>
                <span className="font-mono text-[9px] text-[#38bdf8]">Index #{activeColorIndex}</span>
              </div>
            </div>

            {/* Page selection (4 pages of 64 colors) */}
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-slate-400">Palette (256):</span>
              <div className="flex space-x-1">
                {[0, 1, 2, 3].map(page => (
                  <button
                    key={page}
                    onClick={() => setSelectedPalettePage(page)}
                    className={`px-1.5 py-0.5 rounded text-[9px] border transition ${
                      selectedPalettePage === page
                        ? 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8] font-bold'
                        : 'bg-[#080d16] border-[#1a2842] text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    P{page + 1}
                  </button>
                ))}
              </div>
            </div>

            {/* 64 Color Swatches Grid (8x8) */}
            <div className="grid grid-cols-8 gap-1 bg-[#080d16] p-1.5 rounded-lg border border-[#1a2842]">
              {palette.slice(selectedPalettePage * 64, (selectedPalettePage + 1) * 64).map((c, i) => {
                const globalIndex = selectedPalettePage * 64 + i;
                const isSelected = globalIndex === activeColorIndex;
                return (
                  <button
                    key={globalIndex}
                    onClick={() => {
                      onSelectColor(globalIndex);
                      sounds.playClick();
                    }}
                    className={`w-6 h-6 rounded-sm border transition relative flex items-center justify-center ${
                      isSelected
                        ? 'border-white ring-2 ring-[#38bdf8] scale-110 z-10'
                        : 'border-black/30 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                    title={`#${globalIndex}: ${c.hex}`}
                  >
                    {isSelected && <Check className="w-3 h-3 text-white drop-shadow" />}
                  </button>
                );
              })}
            </div>

            {/* Material Sliders for Selected Color */}
            <div className="space-y-1.5 pt-1 border-t border-[#1a2842]">
              <span className="font-mono text-[10px] text-slate-400 block font-semibold">Material Properties</span>
              <div>
                <div className="flex justify-between text-[10px] font-mono mb-0.5">
                  <span className="text-slate-500">Roughness</span>
                  <span className="text-[#38bdf8]">{activeColor.roughness.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={activeColor.roughness}
                  onChange={(e) =>
                    onUpdatePaletteColor(activeColorIndex, { roughness: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] font-mono mb-0.5">
                  <span className="text-slate-500">Metalness</span>
                  <span className="text-[#38bdf8]">{activeColor.metalness.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={activeColor.metalness}
                  onChange={(e) =>
                    onUpdatePaletteColor(activeColorIndex, { metalness: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] font-mono mb-0.5">
                  <span className="text-slate-500">Emissive</span>
                  <span className="text-[#38bdf8]">{activeColor.emissive.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={activeColor.emissive}
                  onChange={(e) =>
                    onUpdatePaletteColor(activeColorIndex, { emissive: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB: STUDIO (Lighting & Grid) ================= */}
        {activeTab === 'studio' && (
          <div className="space-y-2.5">
            {/* Voxel Grid Slider */}
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-slate-400">Voxel Grid</span>
                <span className={isGridActive ? 'text-[#38bdf8] font-bold' : 'text-slate-500'}>
                  {isGridActive ? `${gridPercent}%` : 'Off'}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="0.8"
                step="0.02"
                value={renderSettings.voxelGrid ? renderSettings.edgeDarkness : 0}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (val <= 0.005) {
                    onUpdateRenderSettings({ voxelGrid: false, edgeDarkness: 0 });
                  } else {
                    onUpdateRenderSettings({ voxelGrid: true, edgeDarkness: val });
                  }
                }}
                className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
              />
            </div>

            {/* Lighting Controls */}
            <div className="space-y-1.5 pt-1 border-t border-[#1a2842]">
              <span className="font-mono text-[10px] text-slate-400 block font-semibold">Light Sources</span>
              <div>
                <div className="flex justify-between text-[10px] mb-0.5 font-mono">
                  <span className="text-slate-500">Key Light</span>
                  <span className="text-[#38bdf8]">{renderSettings.keyLightIntensity.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="4.0"
                  step="0.1"
                  value={renderSettings.keyLightIntensity}
                  onChange={(e) => onUpdateRenderSettings({ keyLightIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5 font-mono">
                  <span className="text-slate-500">Fill Light</span>
                  <span className="text-[#38bdf8]">{renderSettings.fillLightIntensity.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="2.5"
                  step="0.1"
                  value={renderSettings.fillLightIntensity}
                  onChange={(e) => onUpdateRenderSettings({ fillLightIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-[10px] mb-0.5 font-mono">
                  <span className="text-slate-500">Rim Light (Cyan Glow)</span>
                  <span className="text-[#38bdf8]">{renderSettings.rimLightIntensity.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="3.0"
                  step="0.1"
                  value={renderSettings.rimLightIntensity}
                  onChange={(e) => onUpdateRenderSettings({ rimLightIntensity: parseFloat(e.target.value) })}
                  className="w-full accent-[#38bdf8] bg-[#080d16] h-1.5 rounded cursor-pointer"
                />
              </div>
            </div>

            {/* Floor Toggles */}
            <div className="space-y-1.5 pt-1 border-t border-[#1a2842]">
              <label className="flex items-center justify-between cursor-pointer text-[11px] font-mono">
                <span className="text-slate-300">Ground Shadow</span>
                <input
                  type="checkbox"
                  checked={renderSettings.groundShadow}
                  onChange={(e) => onUpdateRenderSettings({ groundShadow: e.target.checked })}
                  className="accent-[#38bdf8] w-3.5 h-3.5 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer text-[11px] font-mono">
                <span className="text-slate-300">Ground Grid</span>
                <input
                  type="checkbox"
                  checked={renderSettings.groundGrid}
                  onChange={(e) => onUpdateRenderSettings({ groundGrid: e.target.checked })}
                  className="accent-[#38bdf8] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
            </div>

            {/* Snapshot */}
            <div className="pt-2 border-t border-[#1a2842] space-y-1.5">
              <label className="flex items-center space-x-1.5 cursor-pointer text-[10px] text-slate-400 font-mono">
                <input
                  type="checkbox"
                  checked={transparentSnapshot}
                  onChange={(e) => setTransparentSnapshot(e.target.checked)}
                  className="accent-[#38bdf8] w-3 h-3 cursor-pointer"
                />
                <span>Transparent Background</span>
              </label>

              <button
                onClick={() => onCaptureSnapshot(transparentSnapshot)}
                className="w-full py-1.5 px-2 bg-[#0284c7] hover:bg-[#0369a1] text-white font-medium rounded-lg text-xs font-mono flex items-center justify-center space-x-1.5 transition shadow-sm"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Capture Screenshot (PNG)</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
