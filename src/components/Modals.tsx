/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import {
  X,
  FolderKanban,
  FileCode,
  Box,
  Image,
  Upload,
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
      setErrorMessage('Unsupported format. Select a .vox or .voxbench file.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 select-none p-4">
      <div className="w-full max-w-lg bg-[#181a1f] border border-[#2a2e36] overflow-hidden flex flex-col text-zinc-200">
        {errorMessage && (
          <div className="bg-red-950/90 border-b border-red-800 text-red-200 px-4 py-2 text-xs font-mono flex items-center justify-between">
            <span>{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)} className="text-red-400 hover:text-white ml-2 text-sm">×</button>
          </div>
        )}

        <div className="h-10 px-4 border-b border-[#2a2e36] flex items-center justify-between bg-[#14161a]">
          <span className="font-semibold text-xs text-zinc-100 uppercase tracking-wider">
            {activeModal === 'new' && 'New Scene'}
            {activeModal === 'presets' && 'Sample Scenes'}
            {activeModal === 'export' && 'Export Scene'}
            {activeModal === 'import' && 'Open File'}
          </span>
          <button
            onClick={onClose}
            className="p-1 text-zinc-500 hover:text-zinc-200 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          {activeModal === 'new' && (
            <div className="space-y-3">
              <p className="text-xs text-zinc-400">
                Select initial voxel grid dimensions:
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { size: [16, 16, 16] as [number, number, number], label: '16³', desc: 'Prop' },
                  { size: [32, 32, 32] as [number, number, number], label: '32³', desc: 'Standard' },
                  { size: [64, 64, 64] as [number, number, number], label: '64³', desc: 'Large' },
                ].map(item => (
                  <button
                    key={item.label}
                    onClick={() => {
                      const { nodes: newNodes, palette: newPal } = createEmptyModel(item.size);
                      onLoadProject(newNodes, newPal, 'Untitled Project');
                      onClose();
                    }}
                    className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-0.5"
                  >
                    <span className="font-mono font-semibold text-xs text-zinc-100">{item.label}</span>
                    <span className="text-[11px] text-zinc-500">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeModal === 'presets' && (
            <div className="space-y-2">
              <button
                onClick={() => {
                  const { nodes: newNodes, palette: newPal } = createRiggedRobotPreset();
                  onLoadProject(newNodes, newPal, 'Cyber Mech (Rigged)');
                  onClose();
                }}
                className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
              >
                <div className="p-2 bg-[#1f2229] text-[#4da3ff] border border-[#2a2e36]">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-xs text-zinc-100">
                    Cyber Mech Robot
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Rigged hierarchy with pivot joints, emissive core, metallic trims, and 60-frame walk cycle.
                  </p>
                </div>
              </button>

              <button
                onClick={() => {
                  const { nodes: newNodes, palette: newPal } = createSkyIslandPreset();
                  onLoadProject(newNodes, newPal, 'Sky Island Diorama');
                  onClose();
                }}
                className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
              >
                <div className="p-2 bg-[#1f2229] text-emerald-400 border border-[#2a2e36]">
                  <Mountain className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-xs text-zinc-100">
                    Sky Island Diorama
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Animated translucent spring water &amp; waterfall, refractive shrine glass, and glowing lantern.
                  </p>
                </div>
              </button>

              <button
                onClick={() => {
                  const { nodes: newNodes, palette: newPal } = createStarfighterPreset();
                  onLoadProject(newNodes, newPal, 'Voxel Starfighter');
                  onClose();
                }}
                className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
              >
                <div className="p-2 bg-[#1f2229] text-amber-400 border border-[#2a2e36]">
                  <Plane className="w-4 h-4" />
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-xs text-zinc-100">
                    Voxel Starfighter
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Tinted cyan glass canopy, emissive HUD &amp; thrusters, and banking flight keyframes.
                  </p>
                </div>
              </button>
            </div>
          )}

          {activeModal === 'export' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  const bytes = exportToVoxFile(nodes, palette);
                  downloadFile(`${(activeNode.name || 'voxelbench').toLowerCase().replace(/\s+/g, '_')}.vox`, bytes, 'application/octet-stream');
                  onClose();
                }}
                className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
              >
                <div className="flex items-center space-x-1.5 text-[#4da3ff]">
                  <Box className="w-4 h-4" />
                  <span className="font-semibold text-xs text-zinc-100">MagicaVoxel (.vox)</span>
                </div>
                <p className="text-[11px] text-zinc-400">Standard binary VOX scene.</p>
              </button>

              <button
                onClick={() => {
                  const objStr = exportToObj(activeNode, palette);
                  downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.obj`, objStr, 'text/plain');
                  onClose();
                }}
                className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
              >
                <div className="flex items-center space-x-1.5 text-emerald-400">
                  <FileCode className="w-4 h-4" />
                  <span className="font-semibold text-xs text-zinc-100">Wavefront (.obj)</span>
                </div>
                <p className="text-[11px] text-zinc-400">Mesh with vertex colors.</p>
              </button>

              <button
                onClick={() => {
                  const jsonStr = exportToVoxbench(nodes, palette, { name: activeNode.name });
                  downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.voxbench`, jsonStr, 'application/json');
                  onClose();
                }}
                className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
              >
                <div className="flex items-center space-x-1.5 text-amber-400">
                  <FolderKanban className="w-4 h-4" />
                  <span className="font-semibold text-xs text-zinc-100">Project (.voxbench)</span>
                </div>
                <p className="text-[11px] text-zinc-400">Hierarchy, materials &amp; animation.</p>
              </button>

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
                className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
              >
                <div className="flex items-center space-x-1.5 text-sky-400">
                  <Boxes className="w-4 h-4" />
                  <span className="font-semibold text-xs text-zinc-100">glTF Binary (.glb)</span>
                </div>
                <p className="text-[11px] text-zinc-400">Game-ready rigged asset.</p>
              </button>

              <button
                onClick={() => {
                  onCaptureSnapshot(false);
                  onClose();
                }}
                className="col-span-2 p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-center justify-between"
              >
                <div className="flex items-center space-x-2">
                  <Image className="w-4 h-4 text-zinc-300" />
                  <span className="font-semibold text-xs text-zinc-100">Render Snapshot (PNG)</span>
                </div>
                <span className="text-[11px] text-zinc-500">Viewport Capture</span>
              </button>
            </div>
          )}

          {activeModal === 'import' && (
            <div className="space-y-3">
              <p className="text-xs text-zinc-400">
                Open a <span className="text-zinc-200 font-mono">.vox</span> or <span className="text-zinc-200 font-mono">.voxbench</span> file:
              </p>

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border border-dashed border-[#3c424e] hover:border-[#4da3ff] bg-[#121418] p-8 flex flex-col items-center justify-center cursor-pointer transition text-center space-y-2"
              >
                <Upload className="w-7 h-7 text-zinc-400" />
                <span className="text-xs font-medium text-zinc-200">
                  Click to browse files
                </span>
                <span className="text-[11px] font-mono text-zinc-500">
                  .vox · .voxbench · .json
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
