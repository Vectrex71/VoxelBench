/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Camera,
  Clapperboard,
  Film,
  FolderOpen,
  Hammer,
  Heart,
  Layers,
  Library,
} from 'lucide-react';
import { WorkspacePersona } from '../types/voxel';
import heroRenderImg from '../assets/images/voxelbench_hero_render_1795714564248.jpg';
import rigCharacterImg from '../assets/images/voxelbench_rig_character_1795714565243.jpg';
import modularPartsImg from '../assets/images/voxelbench_parts_dark_1795714586032.jpg';
import workflowModularPartsImg from '../assets/images/workflow_modular_parts_1795717840179.jpg';
import workflowRigAnimateImg from '../assets/images/workflow_rig_animate_1795717841869.jpg';
import workflowGiPathTracerImg from '../assets/images/workflow_gi_pathtracer_1795717842003.jpg';
import volumetricSkyImg from '../assets/images/voxel_volumetric_sky_1795946730454.jpg';
import particlesFxImg from '../assets/images/voxel_particles_fx_1795946731483.jpg';
import terrainBiomesImg from '../assets/images/voxel_terrain_biomes_1795946732340.jpg';
import panorama8kImg from '../assets/images/voxel_panorama_8k_1795946733318.jpg';

export interface StudioLaunchOptions {
  persona?: WorkspacePersona;
  modal?: 'new' | 'presets' | 'import' | 'library' | 'support' | null;
}

interface LandingPageProps {
  hasActiveSession?: boolean;
  onLaunchStudio: (options?: StudioLaunchOptions) => void;
}

interface WorkflowStage {
  id: string;
  number: string;
  label: string;
  title: string;
  summary: string;
  image: string;
  imageAlt: string;
  caption: string;
  specs: string[];
  ctaLabel: string;
  launchPersona: WorkspacePersona;
  icon: React.ReactNode;
}

const WORKFLOW_STAGES: WorkflowStage[] = [
  {
    id: 'sculpt',
    number: '01',
    label: 'Sculpt & Terrain',
    title: 'Precision voxel modeling, terrain sculpting, auto-biomes, and mesh/image voxelizing.',
    summary:
      'Carve volumes up to 256³ with Voxel, Box, Sphere, Line, Face Extrude, and full Terrain brushes (Raise, Carve, Flatten, Smooth, Erode) plus 1-click Auto-Biome painting. Trace over 2D Blueprint reference planes, isolate 2D slices, run CSG booleans, or voxelize any 3D mesh (.OBJ/.GLB/.STL) or 2D image.',
    image: heroRenderImg,
    imageAlt: 'Voxel mech workshop diorama with studio lighting',
    caption: 'Voxel, Paint & Terrain brushes · Auto-Biome strata · 2D Blueprints · Draggable 3D ViewCube',
    specs: [
      'Terrain Sculpting (Raise, Carve, Flatten, Smooth, Erode) + automatic Snow/Rock/Grass/Sand biome painting',
      '256-slot PBR palette with Matte, Metal, Glass, Water (with Ripples), and Glow (0.00–4.00× Emission)',
      'X / Y / Z symmetry, 2D Blueprint reference planes, 3D Stamps, CSG booleans, and W×H×D Scale Ruler',
    ],
    ctaLabel: 'Open Edit Workspace',
    launchPersona: 'edit',
    icon: <Hammer className="w-3.5 h-3.5" />,
  },
  {
    id: 'parts',
    number: '02',
    label: 'Parts & World',
    title: 'Modular outliner hierarchy paired with a Large-World & City Builder.',
    summary:
      'Organize complex characters, vehicles, or sprawling modular worlds with drag-and-drop parenting, Solo Edit isolation (I), L↔R mirror cloning, and linked volume instances. Kitbash external scenes together with Tile-Grid snapping, 3D Array Cloning, Smart Merge, and Auto-Split tiling.',
    image: workflowModularPartsImg,
    imageAlt: 'Exploded isometric breakdown of a modular voxel reconnaissance rover with symmetric wheel pods and thrusters',
    caption: 'Outliner hierarchy · Linked instances · Tile & edge snapping · 3D Array Clone & Auto-Split',
    specs: [
      'Parts Library with Solo Edit, L↔R Mirror Duplicate, and live linked geometry instances',
      'World Builder tools: Ground-to-Floor, Edge Snap, 3D Array Clone, Smart Merge, and 32³–128³ Auto-Split',
      'Real-world unit scales: Voxels, VoxEdit (32 vx/m), Block (16 vx/m), Metric, and World',
    ],
    ctaLabel: 'Open Parts & World',
    launchPersona: 'edit',
    icon: <Layers className="w-3.5 h-3.5" />,
  },
  {
    id: 'animate',
    number: '03',
    label: 'Rig & FX',
    title: 'Hierarchical keyframe rigging, 3D voxel particle emitters, and playable scale testing.',
    summary:
      'Bind sub-volumes under Rig Controllers, refine 3D joint pivots, and author multi-clip animation libraries with per-keyframe easing curves, Pose Copy/Paste, L↔R Pose Mirroring, and Onion Skinning. Attach transformable Fire, Smoke, Sparks, Rain, or Snow particle emitters to any rig part, then jump into Play Mode.',
    image: workflowRigAnimateImg,
    imageAlt: 'Articulated mechanical voxel quadruped hound in sprint stride with translucent onion-skin keyframe silhouette',
    caption: 'Rig controllers · Multi-clip timeline · Parentable 3D Particle FX · First-Person Play Mode',
    specs: [
      'Multi-clip manager (Idle, Walk, Run, Attack) with Linear, Ease In/Out/InOut & Step curves',
      '3D Voxel Particle Emitters (Fire, Smoke, Sparks, Rain, Snow) with Move/Rotate/Scale gizmos & rig parenting',
      'Built-in Rig presets (Cyber Hound, Armored Scout, Robot) + Play Mode with real-time voxel collision',
    ],
    ctaLabel: 'Open Animate Workspace',
    launchPersona: 'animate',
    icon: <Film className="w-3.5 h-3.5" />,
  },
  {
    id: 'director',
    number: '04',
    label: 'Camera & Director',
    title: '3D spline camera flythroughs, Multi-Camera Director, and movie export.',
    summary:
      'Plot smooth 3D Catmull-Rom camera paths with draggable Camera and Look-At handles, cubic-bezier speed curves, and live Cam View preview. Sequence multi-camera edits with Cut, Fade, and Crossfade transitions, animated Time-of-Day atmosphere, Time Remapping, and 1-click Auto-Film.',
    image: panorama8kImg,
    imageAlt: 'Wide-angle blue-hour voxel courtyard pavilion with glowing amber lanterns and wet slate reflections',
    caption: '3D Camera Paths · Multi-Cam Director · Atmosphere & Time Remap · MP4 / WebM / GIF Export',
    specs: [
      'Speed-colored 3D spline paths with draggable position/target handles and cubic-bezier timing',
      'Multi-Camera Director: multiple cameras, Cut/Fade/Crossfade edits, sun/fog keyframes & Slow-Mo',
      'Native MP4 (H.264), WebM, and GIF movie export plus 360° Turntables with custom PNG logo overlay',
    ],
    ctaLabel: 'Open Camera Director',
    launchPersona: 'render',
    icon: <Clapperboard className="w-3.5 h-3.5" />,
  },
  {
    id: 'render',
    number: '05',
    label: 'GI & Showcase',
    title: 'Denoised WebGL2 GI path tracing, volumetric atmosphere, 8K/360° output, and showcase.',
    summary:
      'Switch seamlessly between PBR and progressive GPU global illumination with Volumetric Fog & God-Rays, Procedural Sky & Clouds, animated Water Ripples, and a G-Buffer À-Trous Wavelet Denoiser. Render up to 8K tiled stills or 360° equirectangular panoramas, place the interactive "X" Focus Target, or present fullscreen.',
    image: workflowGiPathTracerImg,
    imageAlt: 'Path-traced twilight voxel courtyard pavilion with glowing amber lanterns, glass atrium, and illuminated water caustics',
    caption: 'WebGL2 3D DDA GI · Volumetric God-Rays & Clouds · 8K & 360° Panorama · Fullscreen Showcase',
    specs: [
      'Volumetric Fog, Sun God-Rays, Procedural Sky & Clouds, animated Water Ripples & 6 HDRI studio rigs',
      'Material-ID + Normal + Depth À-Trous denoiser and interactive "X" Focus Target (Circle, Box & Tilt-Shift)',
      'Up to 8K tiled GI stills, 360° equirectangular panoramas, shadow-catcher Alpha PNGs & Showcase Mode',
    ],
    ctaLabel: 'Open Render Studio',
    launchPersona: 'render',
    icon: <Camera className="w-3.5 h-3.5" />,
  },
];

const FORMAT_ROWS = [
  {
    ext: '.vox',
    direction: 'Import & Export',
    target: 'MagicaVoxel',
    details: 'Full multi-model scene graph (nTRN / nGRP / nSHP), 256-color palette, and PBR MATL material chunks.',
  },
  {
    ext: '.vxr · .vxm · .vxa',
    direction: 'Import',
    target: 'The Sandbox VoxEdit',
    details: 'Full skeletal rig hierarchies (.vxr), layered models with emissive materials (.vxm), and 24 FPS animation clips (.vxa) via folder or .zip.',
  },
  {
    ext: '.qb',
    direction: 'Import & Export',
    target: 'Qubicle Binary',
    details: 'Direct multi-matrix Qubicle Binary voxel interchange preserving part names, world offsets, and full RGB palette quantization.',
  },
  {
    ext: '.obj · .glb · .stl · .png',
    direction: 'Voxelizer Import',
    target: '3D Meshes & 2D Images',
    details: 'Convert textured 3D meshes (.OBJ, .GLB, .GLTF, .STL) or 2D pixel art and photos (.PNG, .JPG) directly into editable voxel volumes.',
  },
  {
    ext: '.glb · .obj · .stl',
    direction: 'Mesh Export',
    target: 'Godot · Unity · Unreal · 3D Print',
    details: 'Greedy-meshed binary glTF 2.0 with baked palette atlas & rig animations, Wavefront OBJ + MTL, and watertight manifold STL for 3D slicing.',
  },
  {
    ext: '.png · .mp4 · .webm · .gif',
    direction: 'Render & Movie Export',
    target: '8K Stills · 360° · Movies · Sprites',
    details: 'Up to 8K tiled path-traced stills, 360° equirectangular panoramas, shadow-catcher Alpha PNGs, 4/8-dir spritesheets, 360° turntables, and Multi-Cam MP4/WebM/GIF movies.',
  },
  {
    ext: '.vxbn',
    direction: 'Native Archive',
    target: 'Local Library & Autosave',
    details: 'Complete project archive preserving all parts, palettes, animation clips, particle emitters, camera paths, director cuts, bookmarks, and IndexedDB library state.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  hasActiveSession = false,
  onLaunchStudio,
}) => {
  const [activeStageId, setActiveStageId] = useState<string>('sculpt');
  const [heroSrc, setHeroSrc] = useState<string>('/Screenshot.jpg');
  const [bgFailed, setBgFailed] = useState<boolean>(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    let rafId = 0;
    let currentScale = 1;
    let targetScale = 1;
    let running = false;

    const computeTargetScale = () => {
      const maxScroll = Math.max(1, container.scrollHeight - container.clientHeight);
      const progress = Math.min(1, Math.max(0, container.scrollTop / maxScroll));
      targetScale = 1 + progress * 0.24;
    };

    const tick = () => {
      currentScale += (targetScale - currentScale) * 0.1;
      if (Math.abs(targetScale - currentScale) < 0.0003) {
        currentScale = targetScale;
        running = false;
      }
      if (bgImageRef.current) {
        bgImageRef.current.style.transform = `scale(${currentScale.toFixed(4)})`;
      }
      if (running) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleScroll = () => {
      computeTargetScale();
      if (!running) {
        running = true;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    computeTargetScale();
    if (bgImageRef.current) {
      bgImageRef.current.style.transform = `scale(${targetScale.toFixed(4)})`;
    }

    container.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });

    return () => {
      container.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const activeStage =
    WORKFLOW_STAGES.find((stage) => stage.id === activeStageId) || WORKFLOW_STAGES[0];

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0c0f15] text-zinc-100 select-text">
      {/* Fixed Atmospheric Background with Smooth Scroll-Driven Slow Zoom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#0b0e14]"
      >
        {!bgFailed && (
          <img
            ref={bgImageRef}
            src="/LandingBackGround.jpg"
            alt=""
            onError={() => setBgFailed(true)}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-55 will-change-transform origin-center scale-100"
          />
        )}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(12,16,24,0.32)_0%,rgba(10,13,20,0.68)_70%,rgba(9,11,16,0.88)_100%)]" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b0e15]/55 via-[#0d1118]/30 to-[#0b0e15]/80" />
      </div>

      {/* Scrollable Content Shell */}
      <div
        ref={scrollContainerRef}
        className="relative z-10 w-full h-full overflow-y-auto overflow-x-hidden scroll-smooth"
      >
        {/* Top Bar — Strict 3-Zone Contract */}
        <header className="sticky top-0 z-40 h-14 bg-[#0d1017]/75 backdrop-blur-md border-b border-white/[0.09]">
          <div className="max-w-7xl mx-auto h-full px-6 md:px-10 flex items-center justify-between gap-8">
            {/* Left: Clean Brand Wordmark */}
            <button
              type="button"
              onClick={() => scrollToSection('top')}
              className="font-semibold tracking-[0.16em] text-[12px] text-zinc-100 uppercase hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              VOXELBENCH
            </button>

            {/* Center: Single-Line Navigation */}
            <nav aria-label="Primary" className="hidden md:flex items-center space-x-8">
              <button
                type="button"
                onClick={() => scrollToSection('workflow')}
                className="text-[13px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Workflow
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pathtracer')}
                className="text-[13px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Path Tracer
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('rigging')}
                className="text-[13px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Director & Rig
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('formats')}
                className="text-[13px] font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Formats
              </button>
            </nav>

            {/* Right: GitHub + Primary CTA */}
            <div className="flex items-center space-x-2.5 shrink-0">
              <a
                href="https://github.com/Vectrex71/VoxelBench"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center w-9 h-9 rounded-md bg-[#121620]/80 hover:bg-[#1a2232] text-zinc-300 hover:text-white border border-white/[0.12] hover:border-[#4da3ff]/50 transition-colors"
                title="VoxelBench on GitHub"
                aria-label="VoxelBench on GitHub"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                </svg>
              </a>
              <button
                type="button"
                onClick={() => onLaunchStudio({ persona: 'edit' })}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-md text-[12px] font-semibold bg-[#1d334d]/85 hover:bg-[#254263]/95 backdrop-blur-sm text-white border border-[#4da3ff]/45 transition-colors whitespace-nowrap shrink-0"
              >
                <span>{hasActiveSession ? 'Return to Studio' : 'Launch Studio'}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#4da3ff]" />
              </button>
            </div>
          </div>
        </header>

        {/* Hero Section */}
        <section
          id="top"
          className="relative border-b border-white/[0.08]"
        >
          <div className="max-w-[1680px] mx-auto px-5 md:px-8 lg:px-10 py-8 md:py-10 lg:py-12">
            <div className="relative flex flex-col lg:flex-row lg:items-center gap-8 lg:gap-10 xl:gap-12">
              {/* Left Copy Column (sits cleanly beside the screenshot with zero overlap) */}
              <div className="relative z-20 lg:w-[40%] xl:w-[37%] shrink-0 flex flex-col justify-between space-y-6 lg:py-4">
                <div className="space-y-4">
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-300 drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                    SYN-Suite · Browser Voxel Workstation
                  </p>

                  <h1 className="text-[clamp(2.05rem,3vw,3.15rem)] font-semibold tracking-tight leading-[1.06] text-white drop-shadow-[0_4px_22px_rgba(0,0,0,0.9)] [text-wrap:balance]">
                    Sculpt, rig, animate, and path-trace voxels in your browser.
                  </h1>

                  <p className="text-[14.5px] leading-relaxed text-zinc-200 max-w-md drop-shadow-[0_2px_14px_rgba(0,0,0,0.92)]">
                    A focused, zero-install 3D voxel workstation uniting volumetric GI path tracing, terrain sculpting with auto-biomes, VoxEdit-style rigging, 3D particle emitters, Multi-Camera Director, and native exports up to 8K, 360°, .glb, and MP4.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ persona: 'edit' })}
                    className="inline-flex items-center space-x-2.5 px-5 py-3 rounded-lg text-[13px] font-semibold bg-[#1f3652]/95 hover:bg-[#284569] backdrop-blur-sm text-white border border-[#4da3ff]/70 shadow-[0_10px_28px_rgba(0,0,0,0.55)] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{hasActiveSession ? 'Resume Workbench' : 'Launch Workbench'}</span>
                    <ArrowRight className="w-4 h-4 text-[#4da3ff]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ persona: 'edit', modal: 'presets' })}
                    className="inline-flex items-center space-x-2 px-4 py-3 rounded-lg text-[13px] font-medium text-zinc-100 hover:text-white border border-white/[0.18] hover:border-white/[0.3] bg-[#0e121a]/82 hover:bg-[#19202d]/92 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Boxes className="w-4 h-4 text-zinc-300" />
                    <span>Browse Rig Templates</span>
                  </button>
                </div>

                <div className="pt-4 border-t border-white/[0.14] flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-zinc-300 drop-shadow-[0_1px_8px_rgba(0,0,0,0.9)]">
                  <span className="whitespace-nowrap">Volumetric GI & 8K/360°</span>
                  <span className="text-zinc-500">·</span>
                  <span className="whitespace-nowrap">Terrain & Particle FX</span>
                  <span className="text-zinc-500">·</span>
                  <span className="whitespace-nowrap">Multi-Cam Director</span>
                  <span className="text-zinc-500">·</span>
                  <span className="whitespace-nowrap">.vox / .vxr / .qb / .glb</span>
                  <span className="text-zinc-500">·</span>
                  <span className="whitespace-nowrap">Local-First</span>
                </div>
              </div>

              {/* Right Uncropped Studio Screenshot (cleanly separated, no overlap with CTA buttons) */}
              <div className="relative z-10 w-full lg:flex-1 min-w-0">
                <div className="relative rounded-xl bg-[#0c0f15]/90 border border-white/[0.14] shadow-[0_28px_75px_rgba(0,0,0,0.65)] overflow-hidden">
                  <img
                    src={heroSrc}
                    onError={() => {
                      if (heroSrc !== heroRenderImg) setHeroSrc(heroRenderImg);
                    }}
                    alt="VoxelBench studio showcase"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto block"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive 4-Stage Studio Workflow */}
        <section id="workflow" className="border-b border-white/[0.08] bg-[#0b0e14]/25">
          <div className="max-w-7xl mx-auto px-6 md:px-10 py-20 md:py-24">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
              <div className="space-y-3 min-w-0 max-w-xl">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-300">
                  Five Unified Studio Pillars
                </p>
                <h2 className="text-[clamp(1.75rem,2.6vw,2.35rem)] font-semibold tracking-tight leading-[1.15] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] [text-wrap:balance]">
                  One viewport from first voxel to final path-traced film.
                </h2>
              </div>

              {/* Segmented Mode Selector matching Header.tsx */}
              <div
                role="tablist"
                aria-label="VoxelBench workspaces"
                className="inline-flex flex-nowrap shrink-0 overflow-x-auto max-w-full rounded-lg overflow-hidden bg-[#0d1017]/72 backdrop-blur-md border border-white/[0.11]"
              >
                {WORKFLOW_STAGES.map((stage) => {
                  const isActive = stage.id === activeStage.id;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveStageId(stage.id)}
                      className={`flex items-center space-x-2 px-3.5 py-2.5 text-[12px] font-medium transition-colors border-r last:border-r-0 border-white/[0.09] whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[#1f3652]/85 text-white'
                          : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      <span className={isActive ? 'text-[#4da3ff]' : 'text-zinc-400'}>
                        {stage.icon}
                      </span>
                      <span>{stage.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Stage Showcase */}
            <div className="grid grid-cols-1 lg:grid-cols-12 rounded-xl overflow-hidden border border-white/[0.11] bg-[#11151d]/72 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
              <div className="lg:col-span-7 bg-[#0c0f15]/75 border-b lg:border-b-0 lg:border-r border-white/[0.09] flex flex-col">
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0b0e14]/80">
                  <img
                    key={activeStage.id}
                    src={activeStage.image}
                    alt={activeStage.imageAlt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="px-4 py-2.5 border-t border-white/[0.09] bg-[#0c0f15]/78 font-mono text-[11px] text-zinc-300">
                  {activeStage.caption}
                </div>
              </div>

              <div className="lg:col-span-5 p-7 md:p-9 flex flex-col justify-between space-y-8">
                <div className="space-y-5">
                  <div className="font-mono text-[12px] text-[#4da3ff] tracking-[0.12em]">
                    {activeStage.number}. {activeStage.label.toUpperCase()}
                  </div>

                  <h3 className="text-[22px] md:text-[24px] font-semibold tracking-tight leading-[1.2] text-zinc-50">
                    {activeStage.title}
                  </h3>

                  <p className="text-[14px] leading-relaxed text-zinc-300">
                    {activeStage.summary}
                  </p>

                  <ul className="space-y-3 pt-2 border-t border-white/[0.09]">
                    {activeStage.specs.map((spec) => (
                      <li
                        key={spec}
                        className="flex items-start space-x-2.5 text-[13px] leading-snug text-zinc-200"
                      >
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-[2px] bg-[#4da3ff] shrink-0" />
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ persona: activeStage.launchPersona })}
                    className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-md text-[12px] font-semibold bg-[#1f3652]/85 hover:bg-[#284569] text-white border border-[#4da3ff]/50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{activeStage.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#4da3ff]" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric Capabilities Architecture (Path Tracer + Rigging) */}
        <section className="border-b border-white/[0.08]">
          <div className="max-w-7xl mx-auto px-6 md:px-10 py-20 md:py-24 space-y-10">
            <div className="space-y-3 max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-300">
                Engine Architecture
              </p>
              <h2 className="text-[clamp(1.75rem,2.6vw,2.35rem)] font-semibold tracking-tight leading-[1.15] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] [text-wrap:balance]">
                Built for real production geometry, lighting, and motion.
              </h2>
            </div>

            {/* Row 1: Path Tracer & Volumetric Atmosphere (7 cols) + Studio Stage, 8K/360° & Showcase (5 cols) */}
            <div id="pathtracer" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <article className="lg:col-span-7 rounded-xl bg-[#11151d]/72 hover:bg-[#141923]/78 backdrop-blur-md border border-white/[0.1] hover:border-white/[0.18] shadow-[0_18px_44px_rgba(0,0,0,0.4)] transition-colors flex flex-col justify-between overflow-hidden">
                <div className="p-7 md:p-8 space-y-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#4da3ff]">
                    01 · WebGL2 GI Path Tracer & Volumetric Atmosphere
                  </p>
                  <h3 className="text-[20px] font-semibold tracking-tight text-zinc-50">
                    Volumetric god-rays, procedural sky & clouds, and denoised voxel GI on the GPU.
                  </h3>
                  <p className="text-[14px] leading-relaxed text-zinc-300">
                    Every rigged voxel node is packed into a 3D GPU volume and traversed via 3D DDA raymarching. R2 Quasi-Monte Carlo sampling and a 3-scale Material-ID + Normal + Depth À-Trous Wavelet Denoiser combine with Volumetric Fog, Sun God-Rays, Procedural Sky & Clouds, animated Water Ripples, metallic reflections, and 0–4× emissive glow.
                  </p>
                </div>

                <div className="grid grid-cols-3 border-t border-b border-white/[0.09] bg-[#0c0f15]/60 font-mono">
                  <div className="p-4 border-r border-white/[0.09]">
                    <div className="text-[18px] font-semibold text-zinc-100 tabular-nums">8K · 360°</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">Tiled GI & Panoramas</div>
                  </div>
                  <div className="p-4 border-r border-white/[0.09]">
                    <div className="text-[18px] font-semibold text-zinc-100 tabular-nums">Volumetric</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">God-Rays & Clouds</div>
                  </div>
                  <div className="p-4">
                    <div className="text-[18px] font-semibold text-zinc-100 tabular-nums">À-Trous</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">G-Buffer Denoiser</div>
                  </div>
                </div>

                <div className="aspect-[16/9] bg-gradient-to-br from-[#141a26] to-[#0b0e14] overflow-hidden">
                  <img
                    src={volumetricSkyImg}
                    alt="Path-traced voxel sanctuary archway with diagonal golden-hour volumetric god-rays, procedural cumulus clouds, and rippled turquoise voxel water"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </article>

              <article className="lg:col-span-5 rounded-xl bg-[#11151d]/72 hover:bg-[#141923]/78 backdrop-blur-md border border-white/[0.1] hover:border-white/[0.18] shadow-[0_18px_44px_rgba(0,0,0,0.4)] transition-colors p-7 md:p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#4da3ff]">
                    02 · Studio Stage, 8K/360° & Showcase
                  </p>
                  <h3 className="text-[20px] font-semibold tracking-tight text-zinc-50">
                    Pedestals, interactive focus optics, 8K panoramas, and fullscreen showcase.
                  </h3>
                  <p className="text-[14px] leading-relaxed text-zinc-300">
                    Frame shots with aspect safe guides, click anywhere to place the "X" focus target for Tilt-Shift or Circle/Box DoF, present live in Fullscreen Showcase Mode with Camera Bookmarks, and capture up to 8K stills, 360° equirectangular panoramas, or multi-cam movies.
                  </p>
                </div>

                <dl className="divide-y divide-white/[0.09] border-t border-b border-white/[0.09] text-[12.5px]">
                  <div className="py-3 flex items-baseline justify-between gap-3">
                    <dt className="text-zinc-400 whitespace-nowrap">Still & 360° Output</dt>
                    <dd className="font-mono text-zinc-100 text-right tabular-nums whitespace-nowrap">
                      720p – 8K PNG · 360° Pano
                    </dd>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-3">
                    <dt className="text-zinc-400 whitespace-nowrap">Movies & Turntables</dt>
                    <dd className="font-mono text-zinc-100 text-right whitespace-nowrap">
                      MP4 · WebM · GIF · 360° Spin
                    </dd>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-3">
                    <dt className="text-zinc-400 whitespace-nowrap">Atmosphere & Sky</dt>
                    <dd className="font-mono text-zinc-100 text-right whitespace-nowrap">
                      Volumetric Fog · Clouds · Ripples
                    </dd>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-3">
                    <dt className="text-zinc-400 whitespace-nowrap">Focus & Optics</dt>
                    <dd className="font-mono text-zinc-100 text-right whitespace-nowrap">
                      Circle · Box · Tilt-Shift ("X")
                    </dd>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-3">
                    <dt className="text-zinc-400 whitespace-nowrap">Showcase Mode</dt>
                    <dd className="font-mono text-zinc-100 text-right whitespace-nowrap">
                      Bookmarks · Auto-Orbit · GI/PBR
                    </dd>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-3">
                    <dt className="text-zinc-400 whitespace-nowrap">Stage & Branding</dt>
                    <dd className="font-mono text-zinc-100 text-right whitespace-nowrap">
                      6 HDRIs · 4 Pedestals · PNG Logo
                    </dd>
                  </div>
                </dl>

                <div>
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ persona: 'render' })}
                    className="inline-flex items-center space-x-2 text-[13px] font-medium text-zinc-100 hover:text-[#4da3ff] transition-colors"
                  >
                    <span>Try Path Tracer & Showcase</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            </div>

            {/* Row 2: Rigging & Multi-Cam Director (5 cols) + Modular World Builder & Precision Viewport (7 cols) */}
            <div id="rigging" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <article className="lg:col-span-5 rounded-xl bg-[#11151d]/72 hover:bg-[#141923]/78 backdrop-blur-md border border-white/[0.1] hover:border-white/[0.18] shadow-[0_18px_44px_rgba(0,0,0,0.4)] transition-colors flex flex-col justify-between overflow-hidden">
                <div className="p-7 md:p-8 space-y-4">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#4da3ff]">
                    03 · Rigging, Multi-Cam Director & Play Mode
                  </p>
                  <h3 className="text-[20px] font-semibold tracking-tight text-zinc-50">
                    Articulate characters, direct multi-cam films, and playtest at scale.
                  </h3>
                  <p className="text-[14px] leading-relaxed text-zinc-300">
                    Start from humanoid, Cyber Hound quadruped, or mech rig templates. Author looping clips with easing curves, pose mirroring, and onion skinning, then direct 3D spline flythroughs with multi-camera cuts, animated sun/fog atmosphere, slow-mo time remapping, and 1-click Auto-Film.
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onLaunchStudio({ persona: 'animate' })}
                      className="inline-flex items-center space-x-2 text-[13px] font-medium text-zinc-100 hover:text-[#4da3ff] transition-colors"
                    >
                      <span>Inspect Rig Timeline & Director</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="aspect-[16/11] bg-[#0c0f15]/80 border-t border-white/[0.09] overflow-hidden">
                  <img
                    src={rigCharacterImg}
                    alt="Articulated voxel scout rig in stride pose"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </article>

              <article className="lg:col-span-7 rounded-xl bg-[#11151d]/72 hover:bg-[#141923]/78 backdrop-blur-md border border-white/[0.1] hover:border-white/[0.18] shadow-[0_18px_44px_rgba(0,0,0,0.4)] transition-colors flex flex-col justify-between overflow-hidden">
                <div className="p-7 md:p-8 space-y-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#4da3ff]">
                    04 · Modular Parts, World Builder & Precision Viewport
                  </p>
                  <h3 className="text-[20px] font-semibold tracking-tight text-zinc-50">
                    Solo-edit parts, kitbash entire cities, and navigate with tactile 3D tools.
                  </h3>
                  <p className="text-[14px] leading-relaxed text-zinc-300">
                    Combine Solo Edit isolation (I) and linked volume instances with the Large-World Builder: snap tiles edge-to-edge, 3D Array Clone structures, import scenes for kitbashing, Smart Merge, or Auto-Split into seamless chunks. Orbit freely by dragging the 3D ViewCube and measure exact dimensions with the live W×H×D metric Scale Ruler.
                  </p>
                </div>

                <div className="aspect-[16/10] bg-[#0c0f15]/80 border-t border-white/[0.09] overflow-hidden">
                  <img
                    src={modularPartsImg}
                    alt="Modular voxel hovercraft separated into sub-assemblies"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </article>
            </div>

            {/* Row 3: Terrain Sculpting & Auto-Biomes (7 cols) + 3D Voxel Particle Emitters (5 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <article className="lg:col-span-7 rounded-xl bg-[#11151d]/72 hover:bg-[#141923]/78 backdrop-blur-md border border-white/[0.1] hover:border-white/[0.18] shadow-[0_18px_44px_rgba(0,0,0,0.4)] transition-colors flex flex-col justify-between overflow-hidden">
                <div className="p-7 md:p-8 space-y-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#4da3ff]">
                    05 · Terrain Sculpting, Auto-Biome & Blueprints
                  </p>
                  <h3 className="text-[20px] font-semibold tracking-tight text-zinc-50">
                    Sculpt landscapes organically and paint elevation biomes in one click.
                  </h3>
                  <p className="text-[14px] leading-relaxed text-zinc-300">
                    Shape mountains, terraced plateaus, and river valleys with Raise, Carve, Flatten, Smooth, and Erode terrain brushes. Run Auto-Biome Painting to automatically layer snow peaks, steep rock cliffs, grass meadows, and sandy shores by height and slope — or drop 2D Front, Side, and Top Blueprint planes for exact model tracing.
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onLaunchStudio({ persona: 'edit' })}
                      className="inline-flex items-center space-x-2 text-[13px] font-medium text-zinc-100 hover:text-[#4da3ff] transition-colors"
                    >
                      <span>Sculpt Terrain & Biomes</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="aspect-[16/9] bg-gradient-to-br from-[#141a26] to-[#0b0e14] border-t border-white/[0.09] overflow-hidden">
                  <img
                    src={terrainBiomesImg}
                    alt="Isometric voxel island terrain cutaway with snow peaks, rock cliffs, green meadows, sand beaches, and translucent turquoise water"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </article>

              <article className="lg:col-span-5 rounded-xl bg-[#11151d]/72 hover:bg-[#141923]/78 backdrop-blur-md border border-white/[0.1] hover:border-white/[0.18] shadow-[0_18px_44px_rgba(0,0,0,0.4)] transition-colors flex flex-col justify-between overflow-hidden">
                <div className="p-7 md:p-8 space-y-3">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#4da3ff]">
                    06 · 3D Voxel Particle Emitters & Water FX
                  </p>
                  <h3 className="text-[20px] font-semibold tracking-tight text-zinc-50">
                    Transformable fire, smoke, sparks, and weather attached to any part.
                  </h3>
                  <p className="text-[14px] leading-relaxed text-zinc-300">
                    Add GPU-instanced Fire, Smoke, Sparks, Rain, and Snow voxel emitters as full 3D scene objects. Move, rotate, and scale every emitter directly in the viewport or parent it to any moving rig limb, thruster, or torch — paired with animated Water Surface Ripples.
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onLaunchStudio({ persona: 'render' })}
                      className="inline-flex items-center space-x-2 text-[13px] font-medium text-zinc-100 hover:text-[#4da3ff] transition-colors"
                    >
                      <span>Open Particle & Render FX</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="aspect-[16/9] bg-gradient-to-br from-[#1b1512] to-[#0b0e14] border-t border-white/[0.09] overflow-hidden">
                  <img
                    src={particlesFxImg}
                    alt="Path-traced dark slate voxel forge hearth with cubic fire particles, rising smoke puffs, and glowing orange sparks"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Formats & Pipeline Matrix */}
        <section id="formats" className="border-b border-white/[0.08] bg-[#0b0e14]/25">
          <div className="max-w-7xl mx-auto px-6 md:px-10 py-20 md:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-10">
              <div className="space-y-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-300">
                  Production Pipeline
                </p>
                <h2 className="text-[clamp(1.65rem,2.4vw,2.2rem)] font-semibold tracking-tight leading-[1.15] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] [text-wrap:balance]">
                  Drop directly into your game engine or DCC stack.
                </h2>
                <p className="text-[14px] leading-relaxed text-zinc-300">
                  All processing happens locally in your browser with greedy-meshed geometry, baked color atlases, and zero cloud lock-in.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onLaunchStudio({ persona: 'edit', modal: 'import' })}
                    className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-md text-[12px] font-medium bg-[#11151d]/70 hover:bg-[#19202d]/85 backdrop-blur-md text-zinc-100 border border-white/[0.12] hover:border-white/[0.22] transition-colors whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#4da3ff]" />
                    <span>Import .vox, .vxr, .qb, Mesh or Image</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl overflow-hidden bg-[#11151d]/72 backdrop-blur-md border border-white/[0.1] shadow-[0_18px_44px_rgba(0,0,0,0.4)] px-6 md:px-7 divide-y divide-white/[0.08]">
                {FORMAT_ROWS.map((row) => (
                  <div
                    key={row.ext}
                    className="py-5 grid grid-cols-1 md:grid-cols-[208px_188px_minmax(0,1fr)] gap-3 md:gap-5 items-baseline"
                  >
                    <div className="font-mono text-[12px] font-semibold text-zinc-100 whitespace-nowrap">
                      {row.ext}
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-[12px] font-medium text-[#4da3ff] whitespace-nowrap">
                        {row.direction}
                      </div>
                      <div className="text-[11px] text-zinc-400 whitespace-nowrap">{row.target}</div>
                    </div>
                    <div className="text-[13px] leading-relaxed text-zinc-200">
                      {row.details}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Final Launch Band */}
        <section className="border-b border-white/[0.08]">
          <div className="max-w-7xl mx-auto px-6 md:px-10 py-20 md:py-24">
            <div className="rounded-xl bg-[#11151d]/74 backdrop-blur-md border border-white/[0.11] shadow-[0_24px_60px_rgba(0,0,0,0.45)] p-8 md:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="space-y-3 max-w-2xl">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#4da3ff]">
                  Ready in One Click
                </p>
                <h2 className="text-[clamp(1.75rem,2.6vw,2.35rem)] font-semibold tracking-tight leading-[1.15] text-zinc-50 [text-wrap:balance]">
                  Start sculpting, rigging, and path-tracing now.
                </h2>
                <p className="text-[14px] text-zinc-300">
                  Runs locally in your browser with automatic autosave and full offline-ready storage. No account required.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onLaunchStudio({ persona: 'edit' })}
                  className="inline-flex items-center space-x-2.5 px-5 py-3 rounded-lg text-[13px] font-semibold bg-[#1f3652]/90 hover:bg-[#284569] text-white border border-[#4da3ff]/60 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{hasActiveSession ? 'Return to Studio' : 'Launch VoxelBench'}</span>
                  <ArrowRight className="w-4 h-4 text-[#4da3ff]" />
                </button>

                <button
                  type="button"
                  onClick={() => onLaunchStudio({ persona: 'edit', modal: 'library' })}
                  className="inline-flex items-center space-x-2 px-4 py-3 rounded-lg text-[13px] font-medium text-zinc-200 hover:text-white border border-white/[0.13] hover:border-white/[0.24] bg-[#0d1017]/65 hover:bg-[#171c26]/80 backdrop-blur-sm transition-colors whitespace-nowrap shrink-0"
                >
                  <Library className="w-4 h-4 text-[#4da3ff]" />
                  <span>Local Library</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Quiet Minimal Footer */}
        <footer className="bg-[#0b0e14]/80 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-6 md:px-10 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-1">
              <div className="font-semibold tracking-[0.16em] text-[12px] text-zinc-200 uppercase">
                VOXELBENCH
              </div>
              <p className="text-[12px] text-zinc-400">
                Part of the SYN-Suite · Local-first WebGL2 Voxel Workstation
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-[12px] text-zinc-300">
              <button
                type="button"
                onClick={() => scrollToSection('workflow')}
                className="hover:text-white transition-colors"
              >
                Workflow
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pathtracer')}
                className="hover:text-white transition-colors"
              >
                Path Tracer
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('rigging')}
                className="hover:text-white transition-colors"
              >
                Director & Rig
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('formats')}
                className="hover:text-white transition-colors"
              >
                Formats
              </button>
              <button
                type="button"
                onClick={() => onLaunchStudio({ persona: 'edit', modal: 'new' })}
                className="hover:text-white transition-colors"
              >
                New Project
              </button>
              <a
                href="https://github.com/Vectrex71/VoxelBench"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center space-x-1.5 text-zinc-300 hover:text-white transition-colors"
                title="VoxelBench Repository on GitHub"
              >
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current" aria-hidden="true">
                  <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                </svg>
                <span>GitHub</span>
              </a>
              <a
                href="https://buymeacoffee.com/hj_wuethrich"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center space-x-1.5 text-zinc-300 hover:text-rose-300 transition-colors"
                title="100% Free — Voluntary Support on Buy Me a Coffee"
              >
                <Heart className="w-3.5 h-3.5 text-rose-400" />
                <span>Support VoxelBench</span>
              </a>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
