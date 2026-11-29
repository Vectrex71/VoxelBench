/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Box,
  Brush,
  Camera,
  Film,
  FolderOpen,
  Keyboard,
  Layers,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { sounds } from '../utils/audio';

type ManualCategory = 'all' | 'start' | 'sculpt' | 'animate' | 'render' | 'files';

interface ManualEntry {
  id: string;
  category: Exclude<ManualCategory, 'all'>;
  title: string;
  summary: string;
  tips: string[];
  shortcuts?: Array<{ label: string; keys: string }>;
  keywords: string[];
}

const MANUAL_ENTRIES: ManualEntry[] = [
  {
    id: 'place-erase-orbit',
    category: 'start',
    title: 'Place, Erase & Navigate the 3D Viewport',
    summary:
      'Build directly on the grid or on any existing voxel face. Camera controls work consistently across every studio mode.',
    tips: [
      'Left Click places a voxel (or drags a stroke/shape with active brush).',
      'Right Click erases a single voxel cleanly; Right Drag orbits the camera.',
      'Middle Drag or Shift + Right Drag pans; Mouse Wheel zooms; press O to toggle Perspective / Orthographic.',
    ],
    shortcuts: [
      { label: 'Place / Sculpt', keys: 'Left Click' },
      { label: 'Erase Voxel', keys: 'Right Click' },
      { label: 'Orbit / Pan', keys: 'Right Drag / Middle' },
      { label: 'Persp / Ortho', keys: 'O' },
    ],
    keywords: ['start', 'basics', 'voxel', 'place', 'add', 'delete', 'erase', 'camera', 'orbit', 'pan', 'zoom', 'ortho', 'setzen', 'löschen'],
  },
  {
    id: 'workspaces',
    category: 'start',
    title: '4 Focused Workspaces (Edit · Paint · Animate · Render)',
    summary:
      'Switch workspaces in the top-left bar to keep only the tools relevant to your current step.',
    tips: [
      'Edit: Sculpt volumes, terrain, symmetry, selections, stamps, and boolean operations.',
      'Paint: Recolor surfaces with Brush, Fill, Color Replace, Eyedropper, and Auto-Biome.',
      'Animate: Rig parent-child limbs, set pivots, animate keyframes, and direct camera paths.',
      'Render: Switch between Real-Time PBR and GI Path Tracing, Volumetric Sky, Particles, and Video export.',
    ],
    keywords: ['workspace', 'mode', 'persona', 'edit', 'paint', 'animate', 'render', 'tabs', 'overview'],
  },
  {
    id: 'outliner',
    category: 'start',
    title: 'Scene Outliner & Part Hierarchy',
    summary:
      'The left Outliner lists every voxel part, rig controller, and particle emitter in your scene.',
    tips: [
      'Add new root parts or child parts for articulated characters and multi-part builds.',
      'Drag parts onto each other to parent limbs — children automatically follow parent transforms.',
      'Click the eye icon to hide/show, or press I (Isolate) to focus editing on a single part.',
    ],
    shortcuts: [
      { label: 'Isolate Active Part', keys: 'I' },
      { label: 'Undo / Redo', keys: 'Ctrl+Z / Ctrl+Y' },
    ],
    keywords: ['outliner', 'hierarchy', 'parts', 'nodes', 'parent', 'child', 'isolate', 'visibility', 'controller', 'rig'],
  },
  {
    id: 'sculpt-tools',
    category: 'sculpt',
    title: 'Voxel Sculpting, Terrain & Symmetry',
    summary:
      'Create fast geometry using 6 sculpting modes, mirror axes, and 2D slice layers.',
    tips: [
      'Voxel (B), Terrain (T), Box (R), Sphere (S), Line (L), and Face Extrude (X) speed up blocking and detailing.',
      'Enable X / Y / Z Symmetry at the bottom of the Tools tab to sculpt mirrored builds automatically.',
      'Use Slice Layer to cut open interiors and edit hidden layers inside closed buildings or characters.',
    ],
    shortcuts: [
      { label: 'Voxel / Terrain', keys: 'B / T' },
      { label: 'Box / Sphere / Line', keys: 'R / S / L' },
      { label: 'Face Extrude', keys: 'X' },
    ],
    keywords: ['sculpt', 'brush', 'terrain', 'box', 'sphere', 'line', 'extrude', 'symmetry', 'mirror', 'slice', 'layer', 'blueprint'],
  },
  {
    id: 'selection-gizmo',
    category: 'sculpt',
    title: 'Selection, Copy/Paste, Stamps & Gizmo',
    summary:
      'Select regions of voxels to duplicate, nudge, rotate, save as stamps, or run boolean operations.',
    tips: [
      'Box Select (V), Magic Wand (G), or Select by Color (C) grabs voxels inside the active part.',
      'Copy (Ctrl+C), Cut (Ctrl+X), and Paste (Ctrl+V) work directly in 3D space.',
      'Toggle Move (W) or Rotate (E) Gizmo (Q to hide) to reposition whole parts precisely.',
    ],
    shortcuts: [
      { label: 'Box / Wand / Color', keys: 'V / G / C' },
      { label: 'Copy / Cut / Paste', keys: 'Ctrl+C / X / V' },
      { label: 'Move / Rotate / Off', keys: 'W / E / Q' },
    ],
    keywords: ['selection', 'box', 'wand', 'copy', 'cut', 'paste', 'stamp', 'gizmo', 'move', 'rotate', 'boolean'],
  },
  {
    id: 'matter-pbr',
    category: 'sculpt',
    title: 'Matter Tab: Palette & Physical PBR Materials',
    summary:
      'Every palette slot stores both color and physical material properties rendered in real time and in GI Path Tracing.',
    tips: [
      'Assign Matte, Metal, Glass, Emissive (glow), or animated Water to any color swatch.',
      'Fine-tune Roughness, Metalness, Emission Strength, IOR, and Transparency per slot.',
      'Use the Paint workspace and Auto-Biome Painter to apply natural grass, rock, snow, and moss gradients.',
    ],
    keywords: ['matter', 'material', 'palette', 'color', 'pbr', 'metal', 'glass', 'emissive', 'glow', 'water', 'biome', 'paint'],
  },
  {
    id: 'rig-animate',
    category: 'animate',
    title: 'Keyframe Animation, Pivots & Multi-Clip Timeline',
    summary:
      'Animate hierarchical voxel rigs with multiple clips (Idle, Walk, Attack), easing curves, and onion skinning.',
    tips: [
      'Set each limb pivot point at its joint (shoulder, hip, knee) so rotations swing naturally.',
      'Scrub the bottom Timeline, pose parts, and record keyframes with Linear, Ease In/Out, or Bounce curves.',
      'Enable Onion Skin to preview previous/next poses and use Inverse Symmetry to mirror walk cycles.',
    ],
    shortcuts: [
      { label: 'Play / Pause Timeline', keys: 'Space' },
    ],
    keywords: ['animate', 'animation', 'timeline', 'keyframe', 'clip', 'pivot', 'rig', 'onion', 'easing', 'walk', 'cycle'],
  },
  {
    id: 'camera-director',
    category: 'animate',
    title: '3D Camera Paths & Multi-Camera Director',
    summary:
      'Choreograph cinematic flythroughs with Catmull-Rom splines, multi-camera cuts, and atmosphere keyframes.',
    tips: [
      'Drop camera waypoints along your scene and preview smooth spline flight in real time.',
      'Use the Director track to cut between multiple camera paths and animate sun elevation or fog over time.',
      'Export the finished sequence directly as WebM/MP4 video or animated GIF from the Render → Export tab.',
    ],
    keywords: ['camera', 'path', 'waypoint', 'director', 'flythrough', 'cinematic', 'movie', 'video', 'gif', 'turntable'],
  },
  {
    id: 'render-gi-fx',
    category: 'render',
    title: 'GI Path Tracer, Volumetric Sky & Voxel Particles',
    summary:
      'Switch from instant Real-Time PBR to progressive WebGL Global Illumination Path Tracing with volumetric lighting and FX.',
    tips: [
      'Stage tab: Pick Real-Time PBR or WebGL GI Path Tracer (with À-Trous Wavelet Denoiser) plus Studio Floor/Backdrop.',
      'Light tab: Adjust Sun Angle, Studio Lighting Rigs, Volumetric Sky & Clouds, Fog, and Voxel Particles (Fire, Smoke, Sparks, Rain, Snow).',
      'Cam tab: Dial in Exposure, Bloom, Depth of Field, Focus/Tilt-Shift, or enter full-bleed Showcase Mode from the top bar.',
    ],
    shortcuts: [
      { label: 'Exit Showcase / Hide HUD', keys: 'Esc / H' },
    ],
    keywords: ['render', 'pathtracer', 'gi', 'lighting', 'sky', 'clouds', 'particles', 'fire', 'smoke', 'bloom', 'dof', 'tiltshift', 'showcase', '360', 'panorama'],
  },
  {
    id: 'save-library-export',
    category: 'files',
    title: 'Save (.vxbn), Local Library & 3D / Sprite Exports',
    summary:
      'Save full studio projects to disk with direct overwrite, keep quick browser snapshots in Library, or export to game engines.',
    tips: [
      'Save & Export (.vxbn): Uses your OS Save Dialog so you can pick folders and overwrite existing files. Once linked, press Ctrl+S to overwrite directly.',
      'Local Library: Quick browser-internal shelf (IndexedDB) with thumbnails — supports 1-click Overwrite or Save Copy, separate from disk files.',
      'Formats: MagicaVoxel (.vox), Qubicle (.qb), Sandbox VoxEdit (.vxr/.vxm/.vxa), Wavefront (.obj), Animated glTF (.glb/.gltf), 3D Print (.stl), and Animated Sprite Sheets (PNG + JSON Atlas).',
    ],
    shortcuts: [
      { label: 'Save (Overwrite)', keys: 'Ctrl+S' },
      { label: 'Save As / Export', keys: 'Ctrl+Shift+S' },
    ],
    keywords: ['save', 'export', 'import', 'open', 'overwrite', 'library', 'vxbn', 'vox', 'qb', 'qubicle', 'vxr', 'vxm', 'glb', 'gltf', 'obj', 'stl', 'spritesheet', 'sprite', 'json', 'atlas', 'speichern'],
  },
];

interface StudioManualModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartTour: () => void;
}

export const StudioManualModal: React.FC<StudioManualModalProps> = ({
  isOpen,
  onClose,
  onStartTour,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ManualCategory>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => searchInputRef.current?.focus(), 40);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MANUAL_ENTRIES.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!q) return true;
      const haystack = [
        entry.title,
        entry.summary,
        ...entry.tips,
        ...(entry.shortcuts?.map((s) => `${s.label} ${s.keys}`) || []),
        ...entry.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return q.split(/\s+/).every((token) => haystack.includes(token));
    });
  }, [query, category]);

  if (!isOpen) return null;

  const categories: Array<{ id: ManualCategory; label: string; icon: React.ReactNode }> = [
    { id: 'all', label: 'All', icon: <BookOpen className="w-3 h-3" /> },
    { id: 'start', label: 'Start', icon: <Box className="w-3 h-3" /> },
    { id: 'sculpt', label: 'Sculpt & Paint', icon: <Brush className="w-3 h-3" /> },
    { id: 'animate', label: 'Animate', icon: <Film className="w-3 h-3" /> },
    { id: 'render', label: 'Render & FX', icon: <Camera className="w-3 h-3" /> },
    { id: 'files', label: 'Files & Export', icon: <FolderOpen className="w-3 h-3" /> },
  ];

  const badgeColors: Record<Exclude<ManualCategory, 'all'>, string> = {
    start: 'text-[#4da3ff] border-[#4da3ff]/40 bg-[#1a2636]',
    sculpt: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/50',
    animate: 'text-amber-300 border-amber-500/40 bg-amber-950/50',
    render: 'text-purple-300 border-purple-500/40 bg-purple-950/50',
    files: 'text-cyan-300 border-cyan-500/40 bg-cyan-950/50',
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#181a1f] border border-[#2a2e36] shadow-[0_24px_70px_rgba(0,0,0,0.8)] flex flex-col max-h-[84vh] text-zinc-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="h-11 px-4 border-b border-[#2a2e36] bg-[#14161a] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-2">
            <BookOpen className="w-4 h-4 text-[#4da3ff]" />
            <span className="font-semibold text-xs uppercase tracking-wider text-zinc-100">
              VoxelBench Studio Manual
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onClose();
                onStartTour();
              }}
              className="flex items-center space-x-1.5 px-2.5 py-1 bg-[#253244] hover:bg-[#2d3e54] border border-[#4da3ff] text-[11px] font-semibold text-white transition"
              title="Let VoxBot fly across the workspace and point out the key tools"
            >
              <Bot className="w-3.5 h-3.5 text-[#4da3ff]" />
              <span>Start VoxBot Tour</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-zinc-500 hover:text-zinc-200 transition"
              title="Close Manual (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar + Category Filter */}
        <div className="p-3 border-b border-[#2a2e36] bg-[#121418] space-y-2.5 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search manual (e.g. erase, symmetry, glass, spritesheet, Ctrl+S, outliner)..."
              className="w-full bg-[#0e1014] border border-[#2a2e36] focus:border-[#4da3ff] pl-8 pr-8 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 p-0.5 text-zinc-500 hover:text-zinc-200"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id);
                    sounds.playClick();
                  }}
                  className={`flex items-center space-x-1 px-2 py-1 border text-[10px] font-medium transition ${
                    category === cat.id
                      ? 'bg-[#253244] border-[#4da3ff] text-white'
                      : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {cat.icon}
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
            <span className="font-mono text-[10px] text-zinc-500">
              {filteredEntries.length} {filteredEntries.length === 1 ? 'topic' : 'topics'}
            </span>
          </div>
        </div>

        {/* Entries List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 select-text">
          {filteredEntries.length === 0 ? (
            <div className="p-8 bg-[#121418] border border-[#2a2e36] text-center space-y-1.5">
              <Search className="w-5 h-5 text-zinc-600 mx-auto" />
              <p className="text-xs text-zinc-300">No manual topics match &ldquo;{query}&rdquo;.</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
                className="text-[11px] text-[#4da3ff] hover:underline"
              >
                Reset search &amp; filters
              </button>
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className="bg-[#121418] border border-[#2a2e36] p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-100">{entry.title}</h3>
                  <span
                    className={`px-1.5 py-0.5 border font-mono text-[9px] uppercase tracking-wider shrink-0 ${badgeColors[entry.category]}`}
                  >
                    {entry.category}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{entry.summary}</p>
                <ul className="space-y-1 pt-1 border-t border-[#1e222b]">
                  {entry.tips.map((tip, i) => (
                    <li
                      key={i}
                      className="text-[11px] text-zinc-300 flex items-start space-x-2 leading-snug"
                    >
                      <span className="text-[#4da3ff] font-mono text-[10px] mt-0.5">›</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
                {entry.shortcuts && entry.shortcuts.length > 0 && (
                  <div className="pt-1.5 border-t border-[#1e222b] flex flex-wrap gap-1.5">
                    {entry.shortcuts.map((sc) => (
                      <div
                        key={sc.label}
                        className="flex items-center space-x-1.5 bg-[#181a1f] border border-[#2a2e36] px-2 py-0.5 text-[10px]"
                      >
                        <Keyboard className="w-2.5 h-2.5 text-zinc-500" />
                        <span className="text-zinc-400">{sc.label}:</span>
                        <span className="font-mono text-[#4da3ff] font-semibold">{sc.keys}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-[#2a2e36] bg-[#14161a] flex items-center justify-between text-[10px] text-zinc-500 shrink-0">
          <div className="flex items-center space-x-1.5">
            <Layers className="w-3 h-3 text-zinc-500" />
            <span>Tip: Click (?) next to Settings anytime for live shortcuts.</span>
          </div>
          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              onClose();
              onStartTour();
            }}
            className="flex items-center space-x-1 text-[#4da3ff] hover:text-sky-300 font-medium transition"
          >
            <Sparkles className="w-3 h-3" />
            <span>Interactive GUI Tour</span>
          </button>
        </div>
      </div>
    </div>
  );
};
