/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Box,
  Brush,
  Camera,
  ChevronRight,
  Compass,
  Film,
  FolderOpen,
  Keyboard,
  Layers,
  Play,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { sounds } from '../utils/audio';

import balloonPlateImg from '../assets/images/manual_balloon_tutorial_1796067712229.jpg';
import sculptPlateImg from '../assets/images/manual_sculpt_primitives_1796067714459.jpg';
import materialsPlateImg from '../assets/images/manual_pbr_materials_1796067715510.jpg';
import rigAnimPlateImg from '../assets/images/manual_rig_animation_1796067715793.jpg';
import giRenderPlateImg from '../assets/images/manual_gi_render_stage_1796067717420.jpg';

type ChapterId =
  | 'tutorial-balloon'
  | 'quickstart-pro'
  | 'navigation'
  | 'outliner-parts'
  | 'sculpting'
  | 'selection-booleans'
  | 'paint-matter'
  | 'rigging-animation'
  | 'render-showcase'
  | 'files-export'
  | 'shortcuts';

interface ManualSection {
  heading: string;
  body: string;
  bullets?: string[];
  callout?: { label: string; text: string };
}

interface ManualChapter {
  id: ChapterId;
  number: string;
  shortTitle: string;
  title: string;
  subtitle: string;
  group: 'Learn' | 'Core Workflow' | 'Production' | 'Reference';
  icon: React.ReactNode;
  plate?: {
    src: string;
    alt: string;
    caption: string;
  };
  diagram?: 'workspace-map' | 'navigation-controls';
  migrationTable?: Array<{ task: string; magicavoxel: string; voxedit: string; voxelbench: string }>;
  sections: ManualSection[];
  shortcuts?: Array<{ label: string; keys: string }>;
  seeAlso: Array<{ target: ChapterId; label: string }>;
  keywords: string[];
}

/**
 * Clean inline SVG architectural diagram showing the 5 core VoxelBench UI zones
 */
const WorkspaceMapDiagram: React.FC = () => (
  <div className="bg-[#0e1014] border border-[#252a34] p-4">
    <svg
      viewBox="0 0 760 310"
      className="w-full h-auto block select-none"
      role="img"
      aria-label="VoxelBench Studio Layout Map showing Top Workspace Bar, Left Outliner, Center 3D Viewport with ViewCube, Right Inspector, and Bottom Timeline"
    >
      {/* Outer Frame */}
      <rect x="6" y="6" width="748" height="298" fill="#121418" stroke="#2c3240" strokeWidth="1.5" />

      {/* 1. Top Header Bar */}
      <rect x="14" y="14" width="732" height="36" fill="#181c24" stroke="#4da3ff" strokeWidth="1.2" />
      <text x="26" y="36" fill="#e4e4e7" fontSize="11" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
        1. Top Bar: Edit · Paint · Animate · Render
      </text>
      <text x="530" y="36" fill="#93c5fd" fontSize="10" fontFamily="ui-monospace, monospace">
        Walk · Showcase · Library · Save
      </text>

      {/* 2. Left Outliner */}
      <rect x="14" y="58" width="150" height="190" fill="#151922" stroke="#38bdf8" strokeWidth="1.2" />
      <text x="24" y="78" fill="#38bdf8" fontSize="11" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
        2. Scene Outliner
      </text>
      <rect x="24" y="90" width="130" height="18" fill="#1e2633" stroke="#2f3a4d" />
      <text x="31" y="102" fill="#e4e4e7" fontSize="9.5" fontFamily="ui-monospace, monospace">
        ▾ Balloon Envelope
      </text>
      <rect x="34" y="114" width="120" height="18" fill="#181e28" stroke="#2a3240" />
      <text x="41" y="126" fill="#cbd5e1" fontSize="9.5" fontFamily="ui-monospace, monospace">
        └ Wicker Basket
      </text>
      <rect x="24" y="138" width="130" height="18" fill="#181e28" stroke="#2a3240" />
      <text x="31" y="150" fill="#fbbf24" fontSize="9.5" fontFamily="ui-monospace, monospace">
        ✦ Burner Emitter
      </text>
      <text x="24" y="178" fill="#94a3b8" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
        • Drag to parent parts
      </text>
      <text x="24" y="194" fill="#94a3b8" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
        • Isolate active part (I)
      </text>
      <text x="24" y="210" fill="#94a3b8" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
        • Rig controllers &amp; FX
      </text>

      {/* 3. Center 3D Viewport */}
      <rect x="172" y="58" width="388" height="190" fill="#0d1016" stroke="#3f4758" strokeWidth="1.2" />
      {/* Isometric grid hint */}
      <g stroke="#242b38" strokeWidth="1">
        <line x1="210" y1="220" x2="520" y2="220" />
        <line x1="240" y1="196" x2="490" y2="196" />
        <line x1="270" y1="172" x2="460" y2="172" />
        <line x1="366" y1="158" x2="366" y2="236" />
        <line x1="298" y1="168" x2="262" y2="236" />
        <line x1="434" y1="168" x2="470" y2="236" />
      </g>
      {/* Mini Gizmo Toolbar inside viewport */}
      <rect x="182" y="68" width="176" height="20" fill="#181a1f" stroke="#2e3543" />
      <text x="190" y="81" fill="#cbd5e1" fontSize="9" fontFamily="ui-monospace, monospace">
        Move(J) Rotate(K) Pivot(P)
      </text>
      {/* Mini ViewCube */}
      <rect x="506" y="68" width="44" height="44" fill="#181c24" stroke="#4da3ff" strokeWidth="1" />
      <text x="514" y="94" fill="#93c5fd" fontSize="9" fontFamily="ui-monospace, monospace">
        CUBE
      </text>
      {/* Center label */}
      <text x="275" y="132" fill="#f4f4f5" fontSize="12" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
        3. Interactive 3D Viewport
      </text>
      <text x="252" y="150" fill="#94a3b8" fontSize="10" fontFamily="ui-sans-serif, system-ui, sans-serif">
        LMB Sculpt · RMB Erase / Drag Orbit · WASD+E/Q Glide
      </text>

      {/* 4. Right Inspector */}
      <rect x="568" y="58" width="178" height="238" fill="#151922" stroke="#34d399" strokeWidth="1.2" />
      <text x="578" y="78" fill="#34d399" fontSize="11" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
        4. Right Inspector
      </text>
      {/* Tabs */}
      <rect x="578" y="88" width="158" height="20" fill="#1d2430" stroke="#2e3748" />
      <text x="584" y="101" fill="#e4e4e7" fontSize="8.8" fontFamily="ui-monospace, monospace">
        Tools · Parts · Matter · FX
      </text>
      <text x="578" y="126" fill="#cbd5e1" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
        • Sculpting &amp; Paint brushes
      </text>
      <text x="578" y="143" fill="#cbd5e1" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
        • X/Y/Z Symmetry &amp; Slice
      </text>
      <text x="578" y="160" fill="#cbd5e1" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
        • Matter PBR Swatches
      </text>
      <text x="578" y="177" fill="#cbd5e1" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
        • GI Path Tracer &amp; Sky
      </text>
      {/* Footer utility strip inside Right Inspector */}
      <rect x="578" y="264" width="158" height="22" fill="#101318" stroke="#2d3444" />
      <text x="584" y="278" fill="#94a3b8" fontSize="8.8" fontFamily="ui-monospace, monospace">
        VoxBot · Manual · (?) · Gear
      </text>

      {/* 5. Bottom Timeline Dock */}
      <rect x="14" y="256" width="546" height="40" fill="#181a21" stroke="#f59e0b" strokeWidth="1.2" />
      <text x="26" y="279" fill="#fbbf24" fontSize="11" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
        5. Bottom Dock: Color Hotbar (1–9) &amp; Animate Timeline (Keyframes / Clips / Director)
      </text>
    </svg>
    <p className="mt-2.5 text-[11px] text-zinc-400">
      VoxelBench separates scene structure (Left Outliner), active mode tools &amp; materials (Right Inspector), and time/palette controls (Bottom Dock) so the 3D viewport stays unobstructed.
    </p>
  </div>
);

/**
 * Clean inline SVG keyboard + mouse diagram for WASD/QE + Mouse navigation
 */
const NavigationControlsDiagram: React.FC = () => (
  <div className="bg-[#0e1014] border border-[#252a34] p-4">
    <svg
      viewBox="0 0 760 190"
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Keyboard WASD and Q/E movement diagram alongside Mouse Orbit, Pan, Zoom, and Sculpt bindings"
    >
      {/* Left Half: Keyboard Cluster */}
      <text x="16" y="22" fill="#e4e4e7" fontSize="11.5" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
        Keyboard Camera Glide (All Studio Modes)
      </text>

      {/* Q W E */}
      {[
        { x: 24, y: 40, key: 'Q', sub: 'Down', accent: '#38bdf8' },
        { x: 96, y: 40, key: 'W', sub: 'Forward', accent: '#4da3ff' },
        { x: 168, y: 40, key: 'E', sub: 'Up', accent: '#38bdf8' },
      ].map((k) => (
        <g key={k.key}>
          <rect x={k.x} y={k.y} width="62" height="48" fill="#161a22" stroke={k.accent} strokeWidth="1.3" />
          <text x={k.x + 31} y={k.y + 24} textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="700" fontFamily="ui-monospace, monospace">
            {k.key}
          </text>
          <text x={k.x + 31} y={k.y + 40} textAnchor="middle" fill="#93c5fd" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
            {k.sub}
          </text>
        </g>
      ))}

      {/* A S D */}
      {[
        { x: 42, y: 98, key: 'A', sub: 'Strafe L', accent: '#4da3ff' },
        { x: 114, y: 98, key: 'S', sub: 'Back', accent: '#4da3ff' },
        { x: 186, y: 98, key: 'D', sub: 'Strafe R', accent: '#4da3ff' },
      ].map((k) => (
        <g key={k.key}>
          <rect x={k.x} y={k.y} width="62" height="48" fill="#161a22" stroke={k.accent} strokeWidth="1.3" />
          <text x={k.x + 31} y={k.y + 24} textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="700" fontFamily="ui-monospace, monospace">
            {k.key}
          </text>
          <text x={k.x + 31} y={k.y + 40} textAnchor="middle" fill="#93c5fd" fontSize="9.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
            {k.sub}
          </text>
        </g>
      ))}

      {/* Shift & F / O */}
      <rect x="24" y="154" width="136" height="28" fill="#1b2331" stroke="#3b4960" />
      <text x="92" y="172" textAnchor="middle" fill="#e4e4e7" fontSize="10" fontFamily="ui-monospace, monospace">
        SHIFT = 2.4× Fast Glide
      </text>
      <rect x="170" y="154" width="84" height="28" fill="#161a22" stroke="#334155" />
      <text x="212" y="172" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontFamily="ui-monospace, monospace">
        F Frame · O Ortho
      </text>

      {/* Divider */}
      <line x1="292" y1="16" x2="292" y2="180" stroke="#252a34" strokeWidth="1" />

      {/* Right Half: Mouse & Cursor Sync */}
      <text x="316" y="22" fill="#e4e4e7" fontSize="11.5" fontWeight="600" fontFamily="ui-sans-serif, system-ui, sans-serif">
        Mouse Sculpting &amp; Precision Orbit
      </text>

      {[
        { y: 40, key: 'Left Click / Drag', desc: 'Place voxel, paint stroke, or drag Box / Sphere / Line shape' },
        { y: 74, key: 'Right Click (tap)', desc: 'Erase single voxel cleanly without changing active brush' },
        { y: 108, key: 'Right Drag', desc: 'Smoothly orbit camera around current 3D pivot target' },
        { y: 142, key: 'Middle / Shift+RMB', desc: 'Pan view laterally · Mouse Wheel zooms toward target' },
      ].map((row) => (
        <g key={row.key}>
          <rect x="316" y={row.y} width="140" height="26" fill="#161a22" stroke="#2d3444" />
          <text x="326" y={row.y + 17} fill="#4da3ff" fontSize="10" fontWeight="600" fontFamily="ui-monospace, monospace">
            {row.key}
          </text>
          <text x="468" y={row.y + 17} fill="#cbd5e1" fontSize="10.5" fontFamily="ui-sans-serif, system-ui, sans-serif">
            {row.desc}
          </text>
        </g>
      ))}
    </svg>
    <p className="mt-2.5 text-[11px] text-zinc-400">
      Speed scales automatically with zoom distance — glide slowly voxel-by-voxel up close, or hold <span className="font-mono text-zinc-200">Shift</span> to cross large scenes. The 3D voxel cursor updates continuously under your pointer as you move.
    </p>
  </div>
);

const MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: 'tutorial-balloon',
    number: '00',
    shortTitle: 'Hot-Air Balloon Tutorial',
    title: 'Guided Workshop: Build & Animate a Hot-Air Balloon',
    subtitle:
      'A compact 9-step hands-on project accompanied by VoxBot that teaches Box, Sphere, Voxel Symmetry, Paint/PBR, Multi-Part Parenting, and Looping Keyframe Animation.',
    group: 'Learn',
    icon: <Bot className="w-3.5 h-3.5" />,
    plate: {
      src: balloonPlateImg,
      alt: 'Isometric 3D voxel hot-air balloon with red, cream, and blue striped envelope, four ropes, brown wicker basket, and glowing orange burner flame',
      caption: 'Target build: Two linked parts (Balloon Envelope + Wicker Basket) with emissive burner flame and gentle vertical float animation.',
    },
    sections: [
      {
        heading: 'What You Will Master in 5 Minutes',
        body: 'This guided build is specifically designed so even experienced voxel artists immediately internalize how VoxelBench combines sculpting, multi-part hierarchies, physical PBR materials, and keyframe animation in one continuous workflow.',
        bullets: [
          'Block the 6×5×6 wicker basket using Box (R) in Add and Carve mode.',
          'Enable X & Z Mirror Symmetry to build all 4 suspension ropes in a single stroke with Voxel (B) and drop a glowing Emissive burner voxel.',
          'Switch to a second Outliner part (Balloon Envelope) and stamp the dome with Sphere (U).',
          'Use WASD + E/Q camera glide to taper the balloon throat cleanly from underneath.',
          'Paint vertical crimson, cream, and blue stripes in Paint mode and inspect PBR Emissive / Metal swatches in the Matter tab.',
          'Drag Wicker Basket onto Balloon Envelope in the Outliner to parent it, then record a 3-second looping float animation in Animate mode.',
        ],
      },
      {
        heading: 'How VoxBot Guides You Live',
        body: 'Click "Start Guided Balloon Tutorial" above. VoxBot floats non-intrusively beside the active panel while your 3D viewport stays 100% interactive. On Step 1, you can click "Load Blank Balloon Canvas" to initialize a fresh 2-part scene with a curated Hot-Air Balloon PBR palette and a 3.0s Float Loop timeline.',
        callout: {
          label: 'Pro Tip',
          text: 'The workshop starts in natural 3D Perspective view — press O or click Persp / Ortho / Iso below the ViewCube anytime for flat orthographic or angled isometric alignment. You can also fold VoxBot’s card away while sculpting.',
        },
      },
    ],
    shortcuts: [
      { label: 'Box / Sphere / Voxel', keys: 'R / U / B' },
      { label: 'Glide Camera', keys: 'W A S D + E / Q' },
      { label: 'Move Gizmo / Play', keys: 'J / Space' },
    ],
    seeAlso: [
      { target: 'sculpting', label: 'Sculpting Primitives & Symmetry' },
      { target: 'outliner-parts', label: 'Parts & Parent-Child Hierarchy' },
      { target: 'rigging-animation', label: 'Keyframe Animation & Easing' },
    ],
    keywords: ['tutorial', 'balloon', 'heissluftballon', 'ballon', 'voxbot', 'robot', 'learn', 'guide', 'workshop', 'lernen', 'anleitung'],
  },
  {
    id: 'quickstart-pro',
    number: '01',
    shortTitle: 'Quickstart & Pro Map',
    title: 'Studio Architecture & Pro Voxel Migration Guide',
    subtitle:
      'Coming from MagicaVoxel, Sandbox VoxEdit, or Qubicle? Here is the exact mental model of how VoxelBench organizes workspaces, parts, materials, and renders.',
    group: 'Core Workflow',
    icon: <Compass className="w-3.5 h-3.5" />,
    diagram: 'workspace-map',
    migrationTable: [
      {
        task: 'Sculpting vs. Scene Assembly',
        magicavoxel: 'Tab switches Model ↔ World',
        voxedit: 'Modeler ↔ Animator apps',
        voxelbench: 'Always live in one 3D scene — click any part in Outliner or press I to Isolate',
      },
      {
        task: 'Part Bounding Volume',
        magicavoxel: 'Fixed box (max 256³)',
        voxedit: 'Separate .vxm rig parts',
        voxelbench: 'Independent Part grids in Outliner + 1-click Trim / Fit Part Bounds',
      },
      {
        task: 'Materials (Glass / Glow / Metal)',
        magicavoxel: 'Render-mode Matter panel',
        voxedit: 'Emissive palette flags',
        voxelbench: 'Matter tab on every swatch — live in BOTH Real-Time PBR and GI Path Tracer',
      },
      {
        task: 'Rigging & Keyframes',
        magicavoxel: 'Not built-in',
        voxedit: 'Skeleton + Timeline',
        voxelbench: 'Drag-to-parent in Outliner + Pivot (P) + multi-clip Timeline in Animate mode',
      },
      {
        task: 'Path Tracing & Presentation',
        magicavoxel: 'Render tab (progressive PT)',
        voxedit: 'External renderer',
        voxelbench: 'Render tab (Real-Time PBR or WebGL GI Path Tracer + Denoiser) & Showcase mode',
      },
    ],
    sections: [
      {
        heading: 'The 4 Focused Workspaces (Top-Left Bar)',
        body: 'Instead of crowding every slider onto one screen, VoxelBench adapts the Right Inspector and Bottom Dock to the workspace you pick at top-left:',
        bullets: [
          'Edit — Geometry creation (Voxel, Terrain, Box, Sphere, Line, Face Extrude), Symmetry, 2D Slice, Selections, Stamps, Booleans, and Kitbash/World tools.',
          'Paint — Pure surface coloring without altering geometry: Paint Brush, Flood Fill, Color Replace, 3D Eyedropper, Noise/Jitter brushes, and Auto-Biome Painter.',
          'Animate — Rig pivots, parent-child limb posing, multi-clip Keyframe Timeline (Idle, Walk, Float…), Onion Skinning, and 3D Camera Path Director.',
          'Render — Studio Stage & Pedestal, Real-Time PBR vs. WebGL GI Path Tracer, Volumetric Sky & Clouds, GPU Voxel Particles, Focus/Tilt-Shift, and Video/Panorama export.',
        ],
      },
      {
        heading: 'Walk Mode vs. Showcase Mode (Top-Right Bar)',
        body: 'Two special full-viewport modes sit next to Library in the top bar and are frequently confused by first-time pros:',
        bullets: [
          'Walk Mode — Drops you into first-person 6-voxel-tall player scale (WASD + Mouse Look + Space to jump, double-Space to fly) so you can inspect architectural scale and corridors from eye level.',
          'Showcase Mode — Hides all editor panels for clean client presentations, turntables, camera bookmarks (keys 1–9), and fast PBR or optional GI Path Traced display. Press Esc to exit or H to hide the floating HUD.',
        ],
      },
    ],
    seeAlso: [
      { target: 'navigation', label: 'Camera Controls & WASD Glide' },
      { target: 'outliner-parts', label: 'Scene Outliner & Hierarchy' },
      { target: 'render-showcase', label: 'PBR vs. GI Path Tracing & Showcase' },
    ],
    keywords: ['quickstart', 'overview', 'pro', 'magicavoxel', 'voxedit', 'qubicle', 'migration', 'workspace', 'walk', 'showcase', 'layout', 'ui', 'überblick'],
  },
  {
    id: 'navigation',
    number: '02',
    shortTitle: 'Camera & WASD Glide',
    title: 'Viewport Navigation, WASD Glide & ViewCube',
    subtitle:
      'Combine mouse orbit/pan with fluid WASD + E/Q camera flight to position the 3D voxel cursor effortlessly inside tight interiors or across large worlds.',
    group: 'Core Workflow',
    icon: <Box className="w-3.5 h-3.5" />,
    diagram: 'navigation-controls',
    sections: [
      {
        heading: 'WASD + E/Q Camera Flight (All Modes)',
        body: 'Available in Edit, Paint, Animate, Render, and Showcase alongside standard mouse orbit controls. Movement translates both the camera and your orbit pivot together so orbiting afterward stays centered right where you are working.',
        bullets: [
          'W / S glides straight forward and backward along your 3D view direction (and zooms smoothly in Orthographic mode); A / D strafes left and right.',
          'E / Q raises and lowers camera elevation smoothly (ideal for inspecting tall structures or underside details like a hot-air balloon throat).',
          'Hold Shift while moving for a 2.4× speed boost. Normal speed automatically scales to your zoom distance for pixel-level precision up close.',
          'Hover Cursor Sync: In Edit and Paint modes, the 3D voxel cursor continuously re-raycasts beneath your mouse while you glide with WASD.',
        ],
      },
      {
        heading: 'ViewCube, Framing & Orthographic Mode',
        body: 'Use the interactive 3D ViewCube in the top-right corner of the viewport to snap cleanly to Front, Back, Left, Right, Top, Bottom, or isometric corners.',
        bullets: [
          'Press F anytime to frame the active part (or entire scene) cleanly inside the viewport.',
          'Press O to toggle between Perspective and Orthographic projection — essential for pixel-accurate alignment and blueprint tracing.',
          'Unit Scale & Floor Grid: Configure voxel scale (VoxEdit 32 vx/m, Block 16, Metric 10) and ground grid brightness in the bottom-right Settings (Gear) drawer.',
        ],
      },
    ],
    shortcuts: [
      { label: 'Move Camera', keys: 'W A S D' },
      { label: 'Elevation Up / Down', keys: 'E / Q' },
      { label: 'Fast Glide Boost', keys: 'Shift + WASD' },
      { label: 'Frame / Persp-Ortho', keys: 'F / O' },
    ],
    seeAlso: [
      { target: 'sculpting', label: 'Voxel Sculpting Tools' },
      { target: 'shortcuts', label: 'Complete Keyboard Shortcut Table' },
    ],
    keywords: ['camera', 'wasd', 'wsad', 'navigate', 'orbit', 'pan', 'zoom', 'ortho', 'viewcube', 'frame', 'cursor', 'steuerung', 'kamera'],
  },
  {
    id: 'outliner-parts',
    number: '03',
    shortTitle: 'Outliner, Parts & Gizmo',
    title: 'Scene Outliner, Multi-Part Hierarchy & Transform Gizmo',
    subtitle:
      'Build modular scenes and articulated rigs by splitting models into named Parts, parenting child parts, and transforming them with the 3D Gizmo.',
    group: 'Core Workflow',
    icon: <Layers className="w-3.5 h-3.5" />,
    sections: [
      {
        heading: 'Parts, Parent-Child Rigging & Controllers',
        body: 'Every entry in the Left Outliner is either a Voxel Part (with its own local grid, position, rotation, and pivot), an empty Rig Controller (great for master root animation), or a Particle Emitter.',
        bullets: [
          'Add Part (+): Creates a new independent voxel volume. Splitting a build into parts (e.g. Balloon Envelope + Wicker Basket, or Torso + Head + Arms) prevents accidental edits to adjacent geometry and enables animation.',
          'Drag & Drop Parenting: Drag any part onto another part in the Outliner to make it a child. Children automatically inherit parent movement and rotation.',
          'Isolate Active Part (I): Temporarily hides every other part so you can sculpt hidden seams or undersides without distraction. Press I or Esc to reveal all parts again.',
          'Fit Part Bounds: Clicking the Fit Bounds button in the top-left viewport strip trims unused empty air around a part to keep memory lean and bounds tight.',
        ],
      },
      {
        heading: '3D Transform Gizmo (Browser-Safe Hotkeys)',
        body: 'Move, rotate, or adjust the rotation pivot of the selected part directly in the 3D viewport using the top-left Gizmo bar or single-key shortcuts:',
        bullets: [
          'J — Move Gizmo (translate X / Y / Z arrows).',
          'K — Rotate Gizmo (pitch / yaw / roll rings; switch Local vs. World axes in Animate mode).',
          'P — Edit Pivot Point: Drags the 3D hinge/pivot point while keeping the voxel mesh stationary in world space — critical before animating limbs or floating objects.',
          'N — Toggle Gizmo visibility on/off (also switches to Scale Gizmo when a Particle Emitter is selected).',
        ],
      },
    ],
    shortcuts: [
      { label: 'Move / Rotate Gizmo', keys: 'J / K' },
      { label: 'Edit 3D Pivot', keys: 'P' },
      { label: 'Toggle Gizmo (Scale FX)', keys: 'N' },
      { label: 'Isolate Active Part', keys: 'I' },
    ],
    seeAlso: [
      { target: 'rigging-animation', label: 'Keyframe Animation & Multi-Clip Timeline' },
      { target: 'selection-booleans', label: 'Booleans Between Multiple Parts' },
    ],
    keywords: ['outliner', 'parts', 'hierarchy', 'parent', 'child', 'rig', 'gizmo', 'pivot', 'isolate', 'controller', 'bounds', 'teile'],
  },
  {
    id: 'sculpting',
    number: '04',
    shortTitle: 'Sculpting & Symmetry',
    title: 'Voxel Sculpting Tools, Terrain, Symmetry & 2D Slice',
    subtitle:
      'Six dedicated geometry tools cover everything from single-voxel pixel detailing to procedural terrain sculpting and cutaway interior editing.',
    group: 'Core Workflow',
    icon: <Wrench className="w-3.5 h-3.5" />,
    plate: {
      src: sculptPlateImg,
      alt: 'Six 3D voxel sculpting primitives side by side: stepped brush, blue solid box, hollow cutaway orange sphere, emerald diagonal line, extruded cyan face, and symmetric twin arch',
      caption: 'From left to right: Voxel Brush (B), Box (R), Hollow Sphere (U), 3D Line (L), Face Extrude (X), and X-Axis Symmetry.',
    },
    sections: [
      {
        heading: 'The 6 Core Sculpting Brushes',
        body: 'Select brushes in the Right Inspector (Tools tab) or via single-key shortcuts in Edit mode. Right-Click always erases a single voxel cleanly without switching tools.',
        bullets: [
          'Voxel (B) — Classic additive/subtractive voxel brush with adjustable size. Ideal for fine details, ropes, bevels, and cleanup.',
          'Terrain (T) — Organic heightfield brush with Raise, Carve, Flatten, Smooth, and Erode modes plus Peak / Dome / Plateau falloff curves.',
          'Box (R) — Interactive 3D Box or 2D Rectangle in Drag or Fixed Stamp mode, with Solid/Hollow toggle and Add/Carve actions (great for walls, rooms, and baskets).',
          'Sphere (U) — 3D Sphere or 2D Circle (1-voxel disc) with Solid/Hollow toggle and Perfect Sphere vs. 2-Step Free-Height Ellipsoid drag (ideal for balloons, domes, and foliage).',
          'Line (L) — Crisp 3D Bresenham voxel line between any two points for diagonal struts, cables, roofs, and bridges.',
          'Face Extrude (X) — Click any contiguous coplanar color face to pull an entire surface outward by 1 voxel (or push inward with Right-Click).',
        ],
      },
      {
        heading: 'Symmetry, 2D Slice Layer & Blueprint Reference',
        body: 'Located at the bottom of the Edit → Tools panel to supercharge precision builds:',
        bullets: [
          'X / Y / Z Symmetry (M toggles X): Mirrors every voxel stroke, box, sphere, and paint dab across the active part’s center axis.',
          '2D Slice Layer: Slices open the active part along X, Y, or Z up to a chosen layer index so you can sculpt hollow interiors, rooms, or furnace cores without deleting outer walls.',
          'Blueprint Overlay: Load front/side/top reference PNG/JPG images directly into the 3D scene with adjustable opacity and scale to trace accurate proportions.',
        ],
      },
    ],
    shortcuts: [
      { label: 'Voxel / Terrain', keys: 'B / T' },
      { label: 'Box / Sphere / Line', keys: 'R / U / L' },
      { label: 'Face Extrude / Mirror X', keys: 'X / M' },
    ],
    seeAlso: [
      { target: 'tutorial-balloon', label: 'Practice These Tools on the Hot-Air Balloon' },
      { target: 'selection-booleans', label: 'Selections, Stamps & Booleans' },
    ],
    keywords: ['sculpt', 'voxel', 'brush', 'terrain', 'box', 'sphere', 'circle', 'ellipsoid', 'line', 'extrude', 'face', 'symmetry', 'mirror', 'slice', 'blueprint', 'hollow'],
  },
  {
    id: 'selection-booleans',
    number: '05',
    shortTitle: 'Selections, Stamps & Booleans',
    title: '3D Selections, Custom Stamps, Booleans & World Builder',
    subtitle:
      'Manipulate whole voxel regions at once, save reusable architectural stamps, combine parts with boolean math, and assemble large worlds.',
    group: 'Core Workflow',
    icon: <Box className="w-3.5 h-3.5" />,
    sections: [
      {
        heading: 'Selection Modes & 3D Nudging',
        body: 'Switch to Selection in Edit mode to isolate specific clusters of voxels inside the active part:',
        bullets: [
          'Box Select (V) — Drag a 3D bounding marquee around any region.',
          'Magic Wand (G) — Flood-selects all connected voxels sharing the clicked color.',
          'Select by Color (C) — Grabs every voxel of the clicked palette index across the active part.',
          'Nudge & Clipboard — Once selected, nudge voxels with Arrow keys (Shift+Up/Down or PageUp/PageDown for Y), press Delete to erase, or use Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D to copy, cut, paste, and duplicate.',
        ],
      },
      {
        heading: 'Stamps, Volume Ops, Booleans & Kitbash Parts',
        body: 'Open the Parts tab in the Right Inspector to access advanced assembly tools:',
        bullets: [
          'Save as Stamp: Turn any selection into a reusable 3D brush stamp. Press R while stamping to rotate 90° on Y.',
          'Volume Ops: 1-click Rotate 90°, Flip X/Y/Z, Hollow shell, Scale 2× / 0.5×, and Auto-Crop.',
          'Part Booleans: Run Union, Subtract, or Intersect between two overlapping Outliner parts to carve crisp windows, arches, or sockets.',
          'World Builder & Kitbash: Snap large city/environment tiles on a macro grid and drop pre-built kitbash assets directly into your scene.',
        ],
      },
    ],
    shortcuts: [
      { label: 'Box / Wand / Color', keys: 'V / G / C' },
      { label: 'Copy / Cut / Paste / Dup', keys: 'Ctrl+C / X / V / D' },
      { label: 'Nudge Selection (Y)', keys: 'Arrows (PgUp/PgDn)' },
      { label: 'Rotate Active Stamp', keys: 'R' },
    ],
    seeAlso: [
      { target: 'outliner-parts', label: 'Scene Outliner & Parts' },
      { target: 'paint-matter', label: 'Paint Mode & Physical PBR Materials' },
    ],
    keywords: ['select', 'selection', 'box', 'wand', 'color', 'copy', 'paste', 'cut', 'duplicate', 'nudge', 'stamp', 'boolean', 'union', 'subtract', 'intersect', 'kitbash', 'world'],
  },
  {
    id: 'paint-matter',
    number: '06',
    shortTitle: 'Paint & PBR Matter',
    title: 'Paint Workspace, Auto-Biome & Physical PBR Materials',
    subtitle:
      'Every palette swatch carries physical surface shading — Matte, Metal, Glass, Emissive, or Animated Water — synced live between Real-Time PBR and GI Path Tracing.',
    group: 'Production',
    icon: <Brush className="w-3.5 h-3.5" />,
    plate: {
      src: materialsPlateImg,
      alt: 'Five voxel material calibration cubes: terracotta matte clay, brushed gold metal, clear cyan refractive glass, glowing orange emissive lantern, and translucent rippled blue water',
      caption: 'The 5 physical material shaders per palette swatch: Matte, Metal, Glass (IOR), Emissive Glow, and Animated Water.',
    },
    sections: [
      {
        heading: 'Paint Workspace Tools',
        body: 'Switch to Paint in the top-left bar whenever you want to colorize without risking accidental geometry additions or deletions:',
        bullets: [
          'Paint Brush — Recolors existing voxel surfaces with adjustable radius, optional Noise Palette randomization (multi-swatch organic mottling!), Density, and Color Jitter.',
          'Bucket Fill — Flood-recolors connected same-color surfaces in one click.',
          'Eyedropper — Samples any voxel color directly from the 3D model into your active slot and Hotbar (keys 1–9).',
          'Auto-Biome Painter — Procedurally paints terrain parts using slope and altitude rules (Alpine, Coastal, Desert, Volcanic, Meadow) including cliff rock, snowline, and optional basin water fill.',
        ],
      },
      {
        heading: 'Matter Tab: Per-Swatch PBR Properties',
        body: 'Open the Matter tab in the Right Inspector to edit the color and physical shader of any palette slot. Changes immediately update every voxel using that swatch:',
        bullets: [
          'Matte — Diffuse clay, wood, stone, fabric; dial Roughness from satin (0.3) to chalky (0.95).',
          'Metal — Reflective gold, chrome, iron; tune Metalness and Roughness for mirror or brushed finishes.',
          'Glass — Refractive transparent glass with adjustable Opacity and Index of Refraction (IOR ~1.52).',
          'Emissive — Self-illuminating voxels (lamps, neon, hot-air balloon burners) that trigger Bloom in PBR and cast real soft bounce light in the GI Path Tracer!',
          'Water — Translucent animated fluid surface with live ripples and physical refraction (IOR ~1.33).',
        ],
      },
    ],
    shortcuts: [
      { label: 'Color Hotbar Slots', keys: '1 – 9' },
      { label: 'Mirror X Painting', keys: 'M' },
    ],
    seeAlso: [
      { target: 'render-showcase', label: 'GI Path Tracing, Bloom & Volumetric Sky' },
      { target: 'tutorial-balloon', label: 'Paint Striped Hot-Air Balloon Tutorial' },
    ],
    keywords: ['paint', 'color', 'palette', 'matter', 'pbr', 'material', 'matte', 'metal', 'glass', 'emissive', 'glow', 'water', 'ior', 'biome', 'noise', 'eyedropper', 'bucket'],
  },
  {
    id: 'rigging-animation',
    number: '07',
    shortTitle: 'Rigging & Animation',
    title: 'Keyframe Animation, Multi-Clip Timeline & Camera Director',
    subtitle:
      'Bring characters, vehicles, and floating dioramas to life with hierarchical part animation, easing curves, onion skinning, and multi-camera cinematic cuts.',
    group: 'Production',
    icon: <Film className="w-3.5 h-3.5" />,
    plate: {
      src: rigAnimPlateImg,
      alt: 'Striped voxel hot-air balloon hovering with translucent blue onion-skin frames above and below, centered 3D transform gizmo triad, and golden motion trajectory arc',
      caption: 'Animate mode combines 3D Pivot/Move/Rotate Gizmos with live Onion Skinning and smooth Ease In-Out keyframes.',
    },
    sections: [
      {
        heading: 'Rigging & Keyframe Workflow',
        body: 'Switch to Animate at top-left. The Bottom Dock expands into a full multi-clip keyframe timeline:',
        bullets: [
          '1. Set Pivots First (P): Position each limb or part’s pivot at its real hinge (shoulder, hip, wheel axle, or balloon center) before recording poses.',
          '2. Record Keyframes: Scrub the timeline playhead, move/rotate your part with J / K, and click Insert Keyframe (diamond button).',
          '3. Smooth Looping: To create a seamless loop (like our gently bobbing Hot-Air Balloon), match your final keyframe (e.g. 3.0s) to 0.0s, place the peak pose at 1.5s, and choose Ease In-Out!',
          '4. Multiple Clips & Onion Skin: Create separate clips (Idle, Walk, Attack, Float), copy/paste/mirror poses across left/right limbs, and toggle Onion Skin to see ghost previews of neighboring poses.',
        ],
      },
      {
        heading: '3D Camera Paths & Multi-Camera Director',
        body: 'Inside Animate → Cam Path & Director, drop 3D camera waypoints to build smooth Catmull-Rom spline flythroughs:',
        bullets: [
          'Add Waypoints directly from your current viewport camera angle, drag position/look-at handles in 3D, and toggle Camera Preview to watch the exact lens framing.',
          'Multi-Camera Director lets you sequence cuts across multiple camera paths and animate Sun Elevation, Fog Density, and Emissive Intensity over time.',
          'Export the final movie as WebM / MP4 video or animated GIF from Render → Export.',
        ],
      },
    ],
    shortcuts: [
      { label: 'Play / Pause Timeline', keys: 'Space' },
      { label: 'Move / Rotate / Pivot', keys: 'J / K / P' },
    ],
    seeAlso: [
      { target: 'outliner-parts', label: 'Parent-Child Hierarchy & Pivots' },
      { target: 'files-export', label: 'Export Animated glTF & Sprite Sheets' },
    ],
    keywords: ['animate', 'animation', 'rig', 'keyframe', 'timeline', 'clip', 'easing', 'onion', 'loop', 'pivot', 'camera', 'path', 'director', 'spline', 'schweben'],
  },
  {
    id: 'render-showcase',
    number: '08',
    shortTitle: 'Render, GI & Showcase',
    title: 'Real-Time PBR, GI Path Tracing, Volumetric Sky & Particles',
    subtitle:
      'Produce crisp studio product shots or warm global illumination renders directly in the browser — with zero external render farm.',
    group: 'Production',
    icon: <Camera className="w-3.5 h-3.5" />,
    plate: {
      src: giRenderPlateImg,
      alt: 'Split comparison of a voxel lighthouse and hot-air balloon diorama showing crisp Real-Time PBR shading on the left and warm GI Path Tracing with glowing windows, volumetric clouds, embers, and depth of field on the right',
      caption: 'Left: Instant 60 FPS Real-Time PBR. Right: Progressive WebGL GI Path Tracing with bounce illumination, volumetric clouds, and particles.',
    },
    sections: [
      {
        heading: 'Real-Time PBR vs. WebGL GI Path Tracer',
        body: 'In Render → Stage, you can toggle freely between two engines depending on your GPU and goal:',
        bullets: [
          'Real-Time PBR (Default) — Runs at instant 60 FPS on any GPU (including laptops & older cards), supporting Studio HDRI lighting, Ambient Occlusion, Bloom, Selective Focus / Tilt-Shift, Volumetric Sky, and GPU Particles.',
          'WebGL GI Path Tracer — Compiles asynchronously in the background (while keeping live PBR interactive!) and traces physical multi-bounce global illumination, soft area sun shadows, glass refraction, and real emissive light casting, finished with an À-Trous Wavelet Denoiser.',
          'GPU-Friendly Pacing: While orbiting or gliding with WASD, the Path Tracer automatically drops to responsive preview resolution and refines progressively once you pause.',
        ],
      },
      {
        heading: 'Atmosphere, Particles & Showcase Mode',
        body: 'Use the Light and Cam sub-tabs in Render mode to dial in cinematic polish:',
        bullets: [
          'Stage & Pedestal — Choose Matte, Reflective, or Shadow-Catcher floors, custom backdrops, and museum/bevel turntables.',
          'Volumetric Sky & Fog — Switch Backdrop to Sky for physically-based sun elevation, golden-hour scattering, volumetric voxel clouds, and distance haze.',
          'Voxel Particle Emitters — Add GPU-instanced Fire, Smoke, Sparks, Rain, Snow, or Dust emitters, parent them to parts (like a balloon burner!), and transform them with J / K / N.',
          'Focus / Tilt-Shift & Showcase — Pick a focus point with the interactive X target for miniature tilt-shift bokeh, then click Showcase in the top bar for full-bleed presentation with saved camera bookmarks (keys 1–9).',
        ],
      },
    ],
    shortcuts: [
      { label: 'Exit Showcase / Hide HUD', keys: 'Esc / H' },
      { label: 'Showcase Auto-Orbit', keys: 'Space' },
      { label: 'Jump to Camera Bookmark', keys: '1 – 9' },
    ],
    seeAlso: [
      { target: 'paint-matter', label: 'Configure Emissive & Glass Materials' },
      { target: 'files-export', label: 'Snapshots, 360° Panoramas & Video Export' },
    ],
    keywords: ['render', 'pbr', 'pathtracer', 'gi', 'denoiser', 'lighting', 'sky', 'clouds', 'fog', 'particles', 'fire', 'smoke', 'bloom', 'dof', 'tiltshift', 'showcase', 'pedestal', 'hdri'],
  },
  {
    id: 'files-export',
    number: '09',
    shortTitle: 'Files, Library & Export',
    title: 'Project Saving (.vxbn), Local Library & Game Engine Exports',
    subtitle:
      'Keep lossless studio projects on disk with direct Ctrl+S overwrite, store instant browser snapshots in Library, or export ready-to-use 3D and 2D assets.',
    group: 'Reference',
    icon: <FolderOpen className="w-3.5 h-3.5" />,
    sections: [
      {
        heading: 'Disk Save (.vxbn) vs. Local Browser Library',
        body: 'VoxelBench gives you two distinct storage workflows so you never lose work:',
        bullets: [
          'Save & Export (.vxbn) — Saves your complete studio project (all parts, hierarchy, PBR materials, keyframes, clips, camera paths, particles, and render settings) via your OS file picker. Once linked, Ctrl+S overwrites the disk file directly.',
          'Local Library — Fast browser-internal shelf (IndexedDB) with automatic 3D thumbnails. Ideal for quick iterations, 1-click Overwrite, or Save Copy without touching OS dialogs.',
        ],
      },
      {
        heading: 'Supported Import & Export Formats',
        body: 'Interoperate seamlessly with Unity, Unreal, Godot, Blender, MagicaVoxel, The Sandbox, and 2D pixel/voxel engines:',
        bullets: [
          'Voxel Formats — Import & Export MagicaVoxel (.vox), Qubicle (.qb), and Sandbox VoxEdit (.vxr / .vxm / .vxa rigs).',
          '3D Mesh & Print — Greedy-meshed Wavefront (.obj + .mtl), Rigged & Animated glTF / GLB (.glb / .gltf), and watertight 3D Print (.stl).',
          '2D & Media Exports — High-Res Transparent PNG Snapshots (up to 8K), 360° Equirectangular Panoramas, Turntable Videos (WebM/MP4/GIF), and Animated Sprite Sheets (PNG + JSON Atlas).',
        ],
      },
    ],
    shortcuts: [
      { label: 'Save (Overwrite Disk)', keys: 'Ctrl+S' },
      { label: 'Save As / Export Dialog', keys: 'Ctrl+Shift+S' },
      { label: 'Undo / Redo', keys: 'Ctrl+Z / Ctrl+Y' },
    ],
    seeAlso: [
      { target: 'quickstart-pro', label: 'Pro Voxel Migration Table' },
      { target: 'render-showcase', label: 'Render Quality & Snapshot Resolution' },
    ],
    keywords: ['save', 'open', 'import', 'export', 'overwrite', 'library', 'vxbn', 'vox', 'qb', 'qubicle', 'vxr', 'vxm', 'glb', 'gltf', 'obj', 'stl', 'spritesheet', 'atlas', 'png', 'mp4', 'webm', 'gif', 'speichern'],
  },
  {
    id: 'shortcuts',
    number: '10',
    shortTitle: 'All Keyboard Shortcuts',
    title: 'Complete Keyboard & Mouse Shortcut Reference',
    subtitle:
      'Every shortcut in VoxelBench is designed to stay 100% conflict-free with Chrome/Edge/Firefox browser menus and German QWERTZ / US QWERTY layouts.',
    group: 'Reference',
    icon: <Keyboard className="w-3.5 h-3.5" />,
    sections: [
      {
        heading: 'Viewport & Camera Controls',
        body: 'Works identically across Edit, Paint, Animate, Render, and Showcase modes:',
        bullets: [
          'W / A / S / D — Glide camera horizontally forward, left, back, right (syncs voxel cursor automatically).',
          'E / Q — Move camera Up / Down · Hold Shift for 2.4× Fast Glide.',
          'Right Drag — Orbit camera · Middle Drag or Shift + Right Drag — Pan · Mouse Wheel — Zoom.',
          'F — Frame Scene / Active Part · O — Toggle Perspective / Orthographic.',
        ],
      },
      {
        heading: 'Sculpting, Selection & Gizmo',
        body: 'Single-key bindings active in Edit mode (and Gizmo bindings across all non-Walk modes):',
        bullets: [
          'Left Click / Drag — Place voxel or drag shape · Right Click (tap) — Erase single voxel.',
          'B — Voxel · T — Terrain · R — Box (or Rotate Stamp) · U — Sphere · L — Line · X — Face Extrude.',
          'V — Box Select · G — Magic Wand · C — Color Select · M — Toggle X Symmetry · I — Isolate Active Part.',
          'J — Move Gizmo · K — Rotate Gizmo · P — Edit 3D Pivot · N — Toggle Gizmo (or Scale Particle Emitter).',
        ],
      },
      {
        heading: 'Clipboard, Timeline, Showcase & Files',
        body: 'Standard studio editing and playback controls:',
        bullets: [
          '1 – 9 — Select Color Hotbar slot (or jump to Camera Bookmark 1–9 in Showcase mode).',
          'Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) — Undo / Redo · Ctrl+S — Direct Overwrite Save · Ctrl+Shift+S — Save As / Export.',
          'Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D / Ctrl+A — Copy, Cut, Paste, Duplicate, Select All voxels.',
          'Space — Play/Pause Timeline (Animate) or Auto-Orbit (Showcase) · H — Hide Showcase HUD · Esc — Clear Selection / Exit Isolate / Exit Showcase.',
        ],
      },
    ],
    seeAlso: [
      { target: 'navigation', label: 'Visual WASD + Mouse Diagram' },
      { target: 'tutorial-balloon', label: 'Practice Shortcuts in the Balloon Workshop' },
    ],
    keywords: ['shortcuts', 'hotkeys', 'keys', 'keyboard', 'mouse', 'wasd', 'gizmo', 'tastatur', 'kürzel'],
  },
];

interface StudioManualModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartTour: () => void;
  onStartBalloonTutorial: () => void;
}

export const StudioManualModal: React.FC<StudioManualModalProps> = ({
  isOpen,
  onClose,
  onStartTour,
  onStartBalloonTutorial,
}) => {
  const [query, setQuery] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<ChapterId>('quickstart-pro');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);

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

  const jumpToChapter = (id: ChapterId) => {
    setActiveChapterId(id);
    setQuery('');
    sounds.playClick();
    requestAnimationFrame(() => {
      contentScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return MANUAL_CHAPTERS;
    const tokens = q.split(/\s+/);
    return MANUAL_CHAPTERS.filter((ch) => {
      const haystack = [
        ch.title,
        ch.shortTitle,
        ch.subtitle,
        ...ch.sections.flatMap((s) => [s.heading, s.body, ...(s.bullets || []), s.callout?.text || '']),
        ...(ch.shortcuts?.map((sc) => `${sc.label} ${sc.keys}`) || []),
        ...ch.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [query]);

  const activeChapter = useMemo(() => {
    if (query.trim()) {
      return filteredChapters.find((c) => c.id === activeChapterId) || filteredChapters[0] || null;
    }
    return MANUAL_CHAPTERS.find((c) => c.id === activeChapterId) || MANUAL_CHAPTERS[0];
  }, [activeChapterId, filteredChapters, query]);

  if (!isOpen) return null;

  const groups: Array<ManualChapter['group']> = ['Learn', 'Core Workflow', 'Production', 'Reference'];

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/78 p-3 sm:p-5 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[86vh] rounded-xl bg-[#14161a] border border-[#2a2e36] shadow-[0_28px_90px_rgba(0,0,0,0.85)] flex flex-col text-zinc-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Studio Manual Header */}
        <div className="h-12 px-4 border-b border-[#252a34] bg-[#111317] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-[#4da3ff] shrink-0" />
            <span className="font-semibold text-[13px] tracking-tight text-zinc-100 whitespace-nowrap">
              VoxelBench Studio Reference Manual
            </span>
            <span className="hidden md:inline text-xs text-zinc-500 whitespace-nowrap">
              · Complete Pro Guide &amp; Interactive Workshop
            </span>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onClose();
                onStartBalloonTutorial();
              }}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-md bg-[#253244] hover:bg-[#2f425c] border border-[#4da3ff] text-[11px] font-semibold text-white transition whitespace-nowrap"
              title="Build and animate a Hot-Air Balloon step-by-step with VoxBot"
            >
              <Play className="w-3 h-3 text-[#4da3ff] fill-[#4da3ff]" />
              <span>Balloon Tutorial (VoxBot)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onClose();
                onStartTour();
              }}
              className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-md bg-[#1a1d24] hover:bg-[#222732] border border-[#2d3442] text-[11px] font-medium text-zinc-200 transition whitespace-nowrap"
              title="Quick 7-step GUI overview with VoxBot"
            >
              <Bot className="w-3.5 h-3.5 text-[#4da3ff]" />
              <span>Quick GUI Tour</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 transition"
              title="Close Manual (Esc)"
              aria-label="Close Manual"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Two-Pane Manual Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Navigation Sidebar */}
          <aside className="w-64 lg:w-72 border-r border-[#252a34] bg-[#111317] flex flex-col shrink-0">
            {/* Search Box */}
            <div className="p-3 border-b border-[#232730]">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search topics, tools, keys..."
                  className="w-full bg-[#0c0e12] border border-[#2a2e36] focus:border-[#4da3ff] pl-8 pr-7 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition"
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
              {query.trim() && (
                <div className="mt-1.5 text-[11px] text-zinc-500 tabular-nums">
                  {filteredChapters.length} matching {filteredChapters.length === 1 ? 'chapter' : 'chapters'}
                </div>
              )}
            </div>

            {/* Chapter List */}
            <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-4">
              {groups.map((groupName) => {
                const items = filteredChapters.filter((ch) => ch.group === groupName);
                if (items.length === 0) return null;
                return (
                  <div key={groupName}>
                    <div className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                      {groupName}
                    </div>
                    <div className="space-y-0.5">
                      {items.map((ch) => {
                        const isActive = activeChapter?.id === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              setActiveChapterId(ch.id);
                              sounds.playClick();
                              requestAnimationFrame(() => {
                                contentScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                              });
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs transition ${
                              isActive
                                ? 'bg-[#1f2b3d] text-white border border-[#4da3ff]/70'
                                : 'text-zinc-300 hover:bg-[#191d25] hover:text-white border border-transparent'
                            }`}
                          >
                            <span className="flex items-center space-x-2 min-w-0">
                              <span
                                className={`font-mono text-[10px] tabular-nums shrink-0 ${
                                  isActive ? 'text-[#4da3ff]' : 'text-zinc-500'
                                }`}
                              >
                                {ch.number}
                              </span>
                              <span className="truncate font-medium">{ch.shortTitle}</span>
                            </span>
                            {isActive && <ChevronRight className="w-3.5 h-3.5 text-[#4da3ff] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {filteredChapters.length === 0 && (
                <div className="px-3 py-6 text-center space-y-2">
                  <p className="text-xs text-zinc-400">No chapters match &ldquo;{query}&rdquo;.</p>
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-xs text-[#4da3ff] hover:underline"
                  >
                    Reset search
                  </button>
                </div>
              )}
            </nav>

            {/* Compact Hands-On Callout at bottom of left rail */}
            <div className="p-3 border-t border-[#232730] bg-[#0e1014]">
              <div className="text-[11px] font-semibold text-zinc-200 mb-1">
                Learn by Building
              </div>
              <p className="text-[11px] text-zinc-400 leading-snug mb-2.5">
                Build &amp; animate a floating voxel Hot-Air Balloon live in 9 short steps with VoxBot.
              </p>
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  onClose();
                  onStartBalloonTutorial();
                }}
                className="w-full flex items-center justify-center space-x-1.5 py-1.5 px-3 bg-[#1d2a3d] hover:bg-[#253650] border border-[#4da3ff]/80 text-[11px] font-semibold text-zinc-100 transition"
              >
                <Bot className="w-3.5 h-3.5 text-[#4da3ff]" />
                <span>Launch Balloon Workshop</span>
              </button>
            </div>
          </aside>

          {/* Right Reading Pane */}
          <main
            ref={contentScrollRef}
            className="flex-1 overflow-y-auto bg-[#15181e] px-6 py-6 sm:px-8 select-text"
          >
            {activeChapter ? (
              <article className="max-w-3xl mx-auto space-y-6 pb-8">
                {/* Chapter Header */}
                <header className="space-y-2 pb-5 border-b border-[#252a34]">
                  <div className="flex items-center space-x-2 text-xs text-zinc-400">
                    <span className="font-mono text-[#4da3ff] tabular-nums">
                      Chapter {activeChapter.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeChapter.group}</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-50 leading-snug">
                    {activeChapter.title}
                  </h2>
                  <p className="text-[13px] text-zinc-400 leading-relaxed max-w-2xl">
                    {activeChapter.subtitle}
                  </p>

                  {/* Special primary CTA when viewing the Hot-Air Balloon Tutorial chapter */}
                  {activeChapter.id === 'tutorial-balloon' && (
                    <div className="pt-2 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          sounds.playClick();
                          onClose();
                          onStartBalloonTutorial();
                        }}
                        className="inline-flex items-center space-x-2 px-4 py-2 bg-[#253244] hover:bg-[#2f425c] border border-[#4da3ff] text-xs font-semibold text-white transition"
                      >
                        <Play className="w-3.5 h-3.5 text-[#4da3ff] fill-[#4da3ff]" />
                        <span>Start Interactive Balloon Tutorial Now</span>
                      </button>
                      <span className="text-xs text-zinc-400">
                        Includes optional 1-click blank 2-part balloon workspace &amp; PBR palette
                      </span>
                    </div>
                  )}
                </header>

                {/* Visual Plate (Generated High-Res Studio Render with Zero-Broken-Image Fallback) */}
                {activeChapter.plate && (
                  <figure className="space-y-2">
                    <div className="rounded-lg overflow-hidden border border-[#29303d] bg-[#0e1014]">
                      {!failedImages[activeChapter.id] ? (
                        <img
                          src={activeChapter.plate.src}
                          alt={activeChapter.plate.alt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [activeChapter.id]: true }))
                          }
                          className="w-full aspect-video object-cover block"
                        />
                      ) : (
                        <div className="w-full aspect-video bg-gradient-to-br from-[#141923] to-[#0c0e13] flex flex-col items-center justify-center p-6 text-center space-y-2">
                          <Sparkles className="w-6 h-6 text-[#4da3ff]" />
                          <span className="text-xs font-medium text-zinc-200">
                            {activeChapter.shortTitle}
                          </span>
                          <span className="text-[11px] text-zinc-400 max-w-md">
                            {activeChapter.plate.caption}
                          </span>
                        </div>
                      )}
                    </div>
                    <figcaption className="text-[11px] text-zinc-400 leading-relaxed">
                      {activeChapter.plate.caption}
                    </figcaption>
                  </figure>
                )}

                {/* Inline Architectural / Controls SVG Diagram */}
                {activeChapter.diagram === 'workspace-map' && <WorkspaceMapDiagram />}
                {activeChapter.diagram === 'navigation-controls' && <NavigationControlsDiagram />}

                {/* Pro Migration Matrix (MagicaVoxel / VoxEdit -> VoxelBench) */}
                {activeChapter.migrationTable && (
                  <section className="space-y-2.5">
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Pro Voxel Editor Comparison (MagicaVoxel &amp; VoxEdit → VoxelBench)
                    </h3>
                    <div className="rounded-lg overflow-hidden overflow-x-auto border border-[#262c36]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#111419] border-b border-[#262c36] text-[11px] text-zinc-400">
                            <th className="py-2.5 px-3 font-semibold">Concept</th>
                            <th className="py-2.5 px-3 font-semibold">MagicaVoxel</th>
                            <th className="py-2.5 px-3 font-semibold">VoxEdit</th>
                            <th className="py-2.5 px-3 font-semibold text-[#4da3ff]">VoxelBench</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#20252f] text-[12px]">
                          {activeChapter.migrationTable.map((row) => (
                            <tr key={row.task} className="bg-[#13161c] hover:bg-[#171b23] transition-colors">
                              <td className="py-2.5 px-3 font-medium text-zinc-100 align-top">
                                {row.task}
                              </td>
                              <td className="py-2.5 px-3 text-zinc-400 align-top">{row.magicavoxel}</td>
                              <td className="py-2.5 px-3 text-zinc-400 align-top">{row.voxedit}</td>
                              <td className="py-2.5 px-3 text-zinc-200 align-top">{row.voxelbench}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* Detailed Sections */}
                <div className="space-y-6">
                  {activeChapter.sections.map((sec) => (
                    <section key={sec.heading} className="space-y-2.5">
                      <h3 className="text-sm font-semibold text-zinc-100 tracking-tight">
                        {sec.heading}
                      </h3>
                      <p className="text-[13px] text-zinc-300 leading-relaxed">{sec.body}</p>
                      {sec.bullets && sec.bullets.length > 0 && (
                        <ul className="space-y-2 pt-1">
                          {sec.bullets.map((bullet, idx) => {
                            const dashIdx = bullet.indexOf(' — ');
                            const hasLead = dashIdx > 0 && dashIdx < 48;
                            return (
                              <li
                                key={idx}
                                className="flex items-start space-x-2.5 text-[12.5px] text-zinc-300 leading-relaxed"
                              >
                                <span className="text-[#4da3ff] font-mono text-xs mt-0.5 shrink-0">
                                  ›
                                </span>
                                <span>
                                  {hasLead ? (
                                    <>
                                      <strong className="text-zinc-100 font-semibold">
                                        {bullet.slice(0, dashIdx)}
                                      </strong>
                                      <span className="text-zinc-400"> — </span>
                                      {bullet.slice(dashIdx + 3)}
                                    </>
                                  ) : (
                                    bullet
                                  )}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {sec.callout && (
                        <div className="mt-3 p-3.5 rounded-lg bg-[#11151d] border border-[#2a364a] text-xs text-zinc-300 leading-relaxed">
                          <span className="font-semibold text-[#4da3ff] mr-2">
                            {sec.callout.label}:
                          </span>
                          <span>{sec.callout.text}</span>
                        </div>
                      )}
                    </section>
                  ))}
                </div>

                {/* Chapter Quick Shortcut Strip */}
                {activeChapter.shortcuts && activeChapter.shortcuts.length > 0 && (
                  <section className="pt-4 border-t border-[#232833] space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Key Shortcuts for This Chapter
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeChapter.shortcuts.map((sc) => (
                        <div
                          key={sc.label}
                          className="flex items-center justify-between px-3 py-2 rounded-md bg-[#111419] border border-[#252a34] text-xs"
                        >
                          <span className="text-zinc-300">{sc.label}</span>
                          <span className="font-mono text-[#4da3ff] font-semibold tabular-nums">
                            {sc.keys}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Cross-References ("See Also") */}
                {activeChapter.seeAlso.length > 0 && (
                  <section className="pt-5 border-t border-[#232833] space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Related Chapters &amp; Cross-References
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeChapter.seeAlso.map((ref) => (
                        <button
                          key={ref.target}
                          type="button"
                          onClick={() => jumpToChapter(ref.target)}
                          className="flex items-center justify-between px-3 py-2.5 rounded-md bg-[#111419] hover:bg-[#19212f] border border-[#252a34] hover:border-[#4da3ff]/60 text-left text-xs text-zinc-200 transition group"
                        >
                          <span className="truncate font-medium">{ref.label}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-[#4da3ff] shrink-0 ml-2 transition-colors" />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </article>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-zinc-400">
                <Search className="w-6 h-6 text-zinc-600" />
                <p className="text-sm">No matching chapters found.</p>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs text-[#4da3ff] hover:underline"
                >
                  Clear search filter
                </button>
              </div>
            )}
          </main>
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-[#252a34] bg-[#111317] flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
          <div className="flex items-center space-x-2">
            <Keyboard className="w-3.5 h-3.5 text-zinc-500" />
            <span>Press (?) next to Settings anytime for live quick shortcuts, or Esc to close.</span>
          </div>
          <button
            type="button"
            onClick={() => jumpToChapter('shortcuts')}
            className="text-[#4da3ff] hover:text-sky-300 font-medium transition whitespace-nowrap"
          >
            Full Shortcut Matrix →
          </button>
        </div>
      </div>
    </div>
  );
};
