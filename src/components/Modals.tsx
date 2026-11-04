/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import {
  X,
  Sparkles,
  FileCode,
  Box,
  Image,
  Upload,
  Plus,
  Bot,
  Mountain,
  Plane,
  Boxes,
} from 'lucide-react';
import { PaletteColor, SceneNode } from '../types/voxel';
import {
  downloadFile,
  exportToGlb,
  exportToObj,
  exportToVoxbench,
  exportToVoxFile,
  importFromVoxbench,
  parseVoxFile,
} from '../utils/voxFormat';
import {
  createEmptyModel,
  createRiggedRobotPreset,
  createSkyIslandPreset,
  createStarfighterPreset,
} from '../utils/presets';

interface ModalsProps {
  activeModal: 'new' | 'presets' | 'export' | 'import' | null;
  onClose: () => void;
  nodes: SceneNode[];
  activeNodeId: string;
  palette: PaletteColor[];
  onLoadProject: (newNodes: SceneNode[], newPalette: PaletteColor[], name: string) => void;
  onCaptureSnapshot: (transparent: boolean) => void;
}

export const Modals: React.FC<ModalsProps> = ({
  activeModal,
  onClose,
  nodes,
  activeNodeId,
  palette,
  onLoadProject,
  onCaptureSnapshot,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!activeModal) return null;

  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);

    const reader = new FileReader();
    const filename = file.name.toLowerCase();

    if (filename.endsWith('.vox')) {
      reader.onload = (evt) => {
        try {
          const buffer = evt.target?.result as ArrayBuffer;
          const { nodes: importedNodes, palette: importedPal } = parseVoxFile(
            buffer,
            file.name.replace(/\.[^/.]+$/, '')
          );
          if (!importedNodes || importedNodes.length === 0) {
            throw new Error('No voxel models found in this .vox file.');
          }
          onLoadProject(importedNodes, importedPal, file.name);
          onClose();
        } catch (err) {
          setErrorMessage('Error opening .vox file: ' + (err as Error).message);
        }
      };
      reader.readAsArrayBuffer(file);
    } else if (filename.endsWith('.voxbench') || filename.endsWith('.json')) {
      reader.onload = (evt) => {
        try {
          const text = evt.target?.result as string;
          const { nodes: loadedNodes, palette: loadedPal, name } = importFromVoxbench(text);
          if (!loadedNodes || loadedNodes.length === 0) {
            throw new Error('No scene nodes found in this project file.');
          }
          onLoadProject(loadedNodes, loadedPal, name);
          onClose();
        } catch (err) {
          setErrorMessage('Error opening project file: ' + (err as Error).message);
        }
      };
      reader.readAsText(file);
    } else {
      setErrorMessage('Unsupported format. Please select a .vox or .voxbench file.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm select-none p-4">
      <div className="w-full max-w-lg bg-[#0d1420] border border-[#1a273e] rounded-xl shadow-2xl overflow-hidden flex flex-col text-slate-200">
        {/* Error message banner */}
        {errorMessage && (
          <div className="bg-red-950/90 border-b border-red-800 text-red-200 px-4 py-2 text-xs font-mono flex items-center justify-between">
            <span>{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)} className="text-red-400 hover:text-white ml-2 text-sm">×</button>
          </div>
        )}

        {/* Modal Header */}
        <div className="h-12 px-4 border-b border-[#1a273e] flex items-center justify-between bg-[#070b12]/60">
          <div className="flex items-center space-x-2">
            <span className="font-mono font-bold text-sm text-[#38bdf8]">
              {activeModal === 'new' && 'Create New Scene'}
              {activeModal === 'presets' && 'Preset Models & Dioramas'}
              {activeModal === 'export' && 'Export & Share'}
              {activeModal === 'import' && 'Open / Import File'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-500 hover:text-slate-200 hover:bg-[#121c2d] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* ================= NEW SCENE MODAL ================= */}
          {activeModal === 'new' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Choose canvas grid dimensions for your new voxel project:
              </p>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { size: [16, 16, 16] as [number, number, number], label: '16³ Mini Prop', desc: '4,096 voxels' },
                  { size: [32, 32, 32] as [number, number, number], label: '32³ Standard', desc: '32,768 voxels' },
                  { size: [64, 64, 64] as [number, number, number], label: '64³ Detailed', desc: '262,144 voxels' },
                ].map(item => (
                  <button
                    key={item.label}
                    onClick={() => {
                      const { nodes: newNodes, palette: newPal } = createEmptyModel(item.size);
                      onLoadProject(newNodes, newPal, 'Untitled Project');
                      onClose();
                    }}
                    className="p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/40 flex flex-col space-y-1"
                  >
                    <span className="font-mono font-bold text-xs text-[#38bdf8]">{item.label}</span>
                    <span className="text-[10px] text-slate-400">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ================= PRESETS MODAL ================= */}
          {activeModal === 'presets' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Explore pre-crafted scenes ready for modeling, rigging, animation, or rendering:
              </p>

              <div className="space-y-2">
                {/* Preset 1: Rigged Robot */}
                <button
                  onClick={() => {
                    const { nodes: newNodes, palette: newPal } = createRiggedRobotPreset();
                    onLoadProject(newNodes, newPal, 'Cyber Mech (Rigged)');
                    onClose();
                  }}
                  className="w-full p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex items-start space-x-3"
                >
                  <div className="p-2.5 rounded bg-[#121c2d] text-[#38bdf8] border border-[#1a273e]">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-xs text-slate-200">
                        Cyber Mech Robot (Rigged & Animated)
                      </span>
                      <span className="text-[9px] uppercase font-mono px-1.5 py-0.2 rounded bg-cyan-950 text-[#38bdf8] border border-cyan-800">
                        Rigged
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      6 articulated body nodes with custom pivot joints, cyan glowing reactor, and an active 60-frame walk/idle animation.
                    </p>
                  </div>
                </button>

                {/* Preset 2: Sky Island Diorama */}
                <button
                  onClick={() => {
                    const { nodes: newNodes, palette: newPal } = createSkyIslandPreset();
                    onLoadProject(newNodes, newPal, 'Sky Island Diorama');
                    onClose();
                  }}
                  className="w-full p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex items-start space-x-3"
                >
                  <div className="p-2.5 rounded bg-[#121c2d] text-green-400 border border-[#1a273e]">
                    <Mountain className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-xs text-slate-200">
                        Sky Island Diorama
                      </span>
                      <span className="text-[9px] uppercase font-mono px-1.5 py-0.2 rounded bg-green-950 text-green-400 border border-green-800">
                        Diorama
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Floating island terrain with stone cliffs, lush voxel trees, mountain stream, and an emissive glowing shrine lantern.
                    </p>
                  </div>
                </button>

                {/* Preset 3: Starfighter */}
                <button
                  onClick={() => {
                    const { nodes: newNodes, palette: newPal } = createStarfighterPreset();
                    onLoadProject(newNodes, newPal, 'Voxel Starfighter');
                    onClose();
                  }}
                  className="w-full p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex items-start space-x-3"
                >
                  <div className="p-2.5 rounded bg-[#121c2d] text-amber-400 border border-[#1a273e]">
                    <Plane className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-xs text-slate-200">
                        Voxel Starfighter
                      </span>
                      <span className="text-[9px] uppercase font-mono px-1.5 py-0.2 rounded bg-amber-950 text-amber-400 border border-amber-800">
                        Vehicles
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Futuristic delta-wing starcraft with cyan cockpit canopy, twin thruster exhaust glow, and banking flight animation.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* ================= EXPORT MODAL ================= */}
          {activeModal === 'export' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Choose format to export your model:
              </p>

              <div className="grid grid-cols-2 gap-3">
                {/* 1. MagicaVoxel .vox */}
                <button
                  onClick={() => {
                    const bytes = exportToVoxFile(nodes, palette);
                    downloadFile(`${(activeNode.name || 'voxelbench').toLowerCase().replace(/\s+/g, '_')}.vox`, bytes, 'application/octet-stream');
                    onClose();
                  }}
                  className="p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex flex-col space-y-1.5"
                >
                  <div className="flex items-center space-x-1.5 text-[#38bdf8]">
                    <Box className="w-4 h-4" />
                    <span className="font-mono font-bold text-xs">MagicaVoxel (.vox)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Standard binary VOX format for MagicaVoxel & VoxEdit (complete model with all parts).
                  </p>
                </button>

                {/* 2. Wavefront .obj */}
                <button
                  onClick={() => {
                    const objStr = exportToObj(activeNode, palette);
                    downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.obj`, objStr, 'text/plain');
                    onClose();
                  }}
                  className="p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex flex-col space-y-1.5"
                >
                  <div className="flex items-center space-x-1.5 text-green-400">
                    <FileCode className="w-4 h-4" />
                    <span className="font-mono font-bold text-xs">Wavefront (.obj)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Standard 3D mesh with per-vertex colors for Blender, Unity, or Unreal Engine.
                  </p>
                </button>

                {/* 3. Native .voxbench */}
                <button
                  onClick={() => {
                    const jsonStr = exportToVoxbench(nodes, palette, { name: activeNode.name });
                    downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.voxbench`, jsonStr, 'application/json');
                    onClose();
                  }}
                  className="p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex flex-col space-y-1.5"
                >
                  <div className="flex items-center space-x-1.5 text-purple-400">
                    <Sparkles className="w-4 h-4" />
                    <span className="font-mono font-bold text-xs">Project (.voxbench)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Full project save with scene hierarchy, joints, rigging, and keyframe animations.
                  </p>
                </button>

                {/* 4. glTF 2.0 Binary (.glb) */}
                <button
                  onClick={async () => {
                    try {
                      const glbBytes = await exportToGlb(nodes, palette);
                      downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.glb`, glbBytes, 'model/gltf-binary');
                      onClose();
                    } catch (err) {
                      console.error('Error exporting GLB:', err);
                    }
                  }}
                  className="p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex flex-col space-y-1.5"
                >
                  <div className="flex items-center space-x-1.5 text-cyan-400">
                    <Boxes className="w-4 h-4" />
                    <span className="font-mono font-bold text-xs">glTF Binary (.glb)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Game-ready 3D asset for Godot, Unity, Unreal Engine, Blender, and Web 3D.
                  </p>
                </button>

                {/* 5. PNG Snapshot */}
                <button
                  onClick={() => {
                    onCaptureSnapshot(false);
                    onClose();
                  }}
                  className="p-3 rounded-lg bg-[#070b12] border border-[#1a273e] hover:border-[#38bdf8] text-left transition hover:bg-[#121c2d]/50 flex flex-col space-y-1.5"
                >
                  <div className="flex items-center space-x-1.5 text-amber-400">
                    <Image className="w-4 h-4" />
                    <span className="font-mono font-bold text-xs">Beauty Shot (PNG)</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Rendered high-resolution snapshot with studio lighting and soft shadows.
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* ================= IMPORT MODAL ================= */}
          {activeModal === 'import' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Upload a MagicaVoxel <span className="text-[#38bdf8] font-mono">.vox</span> file or a native <span className="text-purple-400 font-mono">.voxbench</span> project:
              </p>

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#1a273e] hover:border-[#38bdf8] bg-[#070b12] rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition text-center space-y-2"
              >
                <Upload className="w-8 h-8 text-[#38bdf8]" />
                <span className="font-mono text-xs font-bold text-slate-200">
                  Click or drag file here
                </span>
                <span className="text-[10px] text-slate-500">
                  Supported formats: .vox, .voxbench, .json
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".vox,.voxbench,.json"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
