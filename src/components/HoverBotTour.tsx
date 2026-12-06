/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Minimize2,
  Maximize2,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { sounds } from '../utils/audio';
import balloonThumbImg from '../assets/images/manual_balloon_tutorial_1796067712229.jpg';

export type TourMode = 'gui-tour' | 'balloon-tutorial';

export type TourTargetId =
  | 'viewport'
  | 'persona-bar'
  | 'outliner'
  | 'inspector-tabs'
  | 'inspector-tools'
  | 'file-actions'
  | 'bottom-help'
  | 'footer-timeline';

export interface TourStepAction {
  persona?: 'edit' | 'paint' | 'animate' | 'render';
  editTool?: 'brush' | 'box' | 'sphere';
  expandTimeline?: boolean;
}

interface TourStep {
  id: TourTargetId;
  title: string;
  badge?: string;
  body: React.ReactNode;
  placement: 'center' | 'bottom' | 'right' | 'left' | 'top-left' | 'top-center';
  botSide: 'left' | 'right';
  action?: TourStepAction;
  showBalloonStarterCta?: boolean;
}

const GUI_TOUR_STEPS: TourStep[] = [
  {
    id: 'viewport',
    title: 'Hi! I’m VoxBot — Let’s Build!',
    body: (
      <>
        Click right here in the 3D viewport: <strong className="text-white">Left Click</strong> places a voxel,{' '}
        <strong className="text-white">Right Click</strong> erases it, and{' '}
        <strong className="text-white">Right Drag</strong> orbits. Glide smoothly with{' '}
        <span className="font-mono text-[#4da3ff]">WASD</span> +{' '}
        <span className="font-mono text-[#4da3ff]">E / Q</span> (hold Shift for boost) &amp;{' '}
        <span className="font-mono text-[#4da3ff]">O</span> toggles Ortho view.
      </>
    ),
    placement: 'center',
    botSide: 'left',
  },
  {
    id: 'persona-bar',
    title: '4 Focused Studio Modes',
    body: (
      <>
        Switch your workflow here anytime: <strong className="text-white">Edit</strong> to sculpt,{' '}
        <strong className="text-white">Paint</strong> for colors, <strong className="text-white">Animate</strong> for rigs &amp; keyframes, and{' '}
        <strong className="text-white">Render</strong> for Real-Time PBR or GI Path Tracing.
      </>
    ),
    placement: 'bottom',
    botSide: 'left',
  },
  {
    id: 'outliner',
    title: 'Scene Outliner & Parts',
    body: (
      <>
        This is your <strong className="text-white">Outliner</strong>. Add voxel parts, drag child parts onto parents for rigging, toggle visibility, or isolate one part (<span className="font-mono text-[#4da3ff]">I</span>). Transform selected parts with{' '}
        <span className="font-mono text-[#4da3ff]">J</span> (Move),{' '}
        <span className="font-mono text-[#4da3ff]">K</span> (Rotate), and{' '}
        <span className="font-mono text-[#4da3ff]">P</span> (Pivot).
      </>
    ),
    placement: 'right',
    botSide: 'left',
  },
  {
    id: 'inspector-tabs',
    title: 'Tools, Parts, Matter, Light & Cam',
    body: (
      <>
        Up here are your main tabs: <strong className="text-white">Tools</strong> (brushes),{' '}
        <strong className="text-white">Parts</strong> (kitbash, booleans &amp; stamps),{' '}
        <strong className="text-white">Matter</strong> (palette &amp; PBR Metal/Glass/Emissive/Water),{' '}
        <strong className="text-white">Light</strong>, and <strong className="text-white">Cam</strong>.
      </>
    ),
    placement: 'left',
    botSide: 'right',
  },
  {
    id: 'inspector-tools',
    title: 'Sculpting Brushes & Symmetry',
    body: (
      <>
        Pick your brush — <strong className="text-white">Voxel (B)</strong>,{' '}
        <strong className="text-white">Terrain (T)</strong>,{' '}
        <strong className="text-white">Box (R)</strong>,{' '}
        <strong className="text-white">Sphere (U)</strong>,{' '}
        <strong className="text-white">Line (L)</strong>, or{' '}
        <strong className="text-white">Face (X)</strong> — plus{' '}
        <strong className="text-white">X/Y/Z Symmetry</strong> and Selection tools (<span className="font-mono text-[#4da3ff]">V / G / C</span>).
      </>
    ),
    placement: 'left',
    botSide: 'right',
    action: { persona: 'edit' },
  },
  {
    id: 'file-actions',
    title: 'Library, Open & Save / Export',
    body: (
      <>
        Store quick browser snapshots in <strong className="text-white">Library</strong>, open{' '}
        <span className="font-mono text-[#4da3ff]">.vxbn / .vox / .qb</span>, or export 3D models &amp;{' '}
        <strong className="text-white">Animated Sprite Sheets</strong>. Press{' '}
        <span className="font-mono text-[#4da3ff]">Ctrl+S</span> anytime to overwrite directly.
      </>
    ),
    placement: 'bottom',
    botSide: 'right',
  },
  {
    id: 'bottom-help',
    title: 'Manual, Shortcuts & Balloon Workshop',
    body: (
      <>
        Open the full <strong className="text-white">Manual</strong> or click <strong className="text-white">(?)</strong> anytime. Want to practice live right now? Switch to the{' '}
        <strong className="text-[#4da3ff]">Balloon Tutorial</strong> tab at the top of my card!
      </>
    ),
    placement: 'top-left',
    botSide: 'right',
  },
];

const BALLOON_TUTORIAL_STEPS: TourStep[] = [
  {
    id: 'inspector-tools',
    title: '1. Build the Wicker Basket (Box R)',
    badge: 'Box Tool',
    showBalloonStarterCta: true,
    body: (
      <>
        Let’s build a floating <strong className="text-white">Hot-Air Balloon</strong>! Click{' '}
        <strong className="text-[#4da3ff]">Prepare Blank Balloon Canvas</strong> below (starts in{' '}
        <strong className="text-white">Perspective</strong> view — press{' '}
        <span className="font-mono text-[#4da3ff]">O</span> or use the top-right{' '}
        <strong className="text-white">Persp / Ortho / Iso</strong> toggle &amp; ViewCube anytime for flat or angled views). With{' '}
        <strong className="text-white">Wicker Basket</strong> selected and <strong className="text-white">Box (R)</strong> active, pick Wicker Brown (slot <span className="font-mono text-[#4da3ff]">1</span>) and drag a <span className="font-mono text-zinc-100">6×5×6</span> basket on the floor — then carve out the top center!
      </>
    ),
    placement: 'left',
    botSide: 'right',
    action: { persona: 'edit', editTool: 'box' },
  },
  {
    id: 'inspector-tools',
    title: '2. 4 Ropes & Burner (Voxel B + Symmetry)',
    badge: 'Voxel + Mirror',
    body: (
      <>
        Scroll down in <strong className="text-white">Tools</strong> and toggle{' '}
        <strong className="text-white">X &amp; Z Symmetry</strong> on. Pick Rope Tan (slot <span className="font-mono text-[#4da3ff]">3</span>) with{' '}
        <strong className="text-white">Voxel (B)</strong> and stack 1 corner rope 6 voxels high — symmetry builds all 4 ropes automatically! Then place a glowing orange <strong className="text-amber-300">Burner Flame</strong> (slot <span className="font-mono text-[#4da3ff]">8</span>) centered above the basket.
      </>
    ),
    placement: 'left',
    botSide: 'right',
    action: { persona: 'edit', editTool: 'brush' },
  },
  {
    id: 'outliner',
    title: '3. Switch to Balloon Envelope Part',
    badge: 'Multi-Part',
    body: (
      <>
        In the <strong className="text-white">Outliner</strong> on the left, click{' '}
        <strong className="text-white">Balloon Envelope</strong> (or click <span className="font-mono text-[#4da3ff]">+</span> to add a new part). Splitting the envelope and basket into separate parts lets you edit each cleanly and animate them together!
      </>
    ),
    placement: 'right',
    botSide: 'left',
    action: { persona: 'edit' },
  },
  {
    id: 'inspector-tools',
    title: '4. Sculpt the Dome (Sphere U)',
    badge: 'Sphere Tool',
    body: (
      <>
        Activate <strong className="text-white">Sphere (U)</strong> — choose{' '}
        <strong className="text-white">3D Sphere</strong> and <strong className="text-white">Stamp</strong> or{' '}
        <strong className="text-white">Drag</strong> (diameter ~14–18). Pick Warm Cream (slot <span className="font-mono text-[#4da3ff]">5</span>) and place the round balloon envelope centered right above your 4 ropes!
      </>
    ),
    placement: 'left',
    botSide: 'right',
    action: { persona: 'edit', editTool: 'sphere' },
  },
  {
    id: 'viewport',
    title: '5. Taper the Neck (WASD + Voxel B)',
    badge: 'Detail & Glide',
    body: (
      <>
        Use <span className="font-mono text-[#4da3ff]">W A S D</span> + <span className="font-mono text-[#4da3ff]">Q / E</span> to glide smoothly underneath your sphere! With{' '}
        <strong className="text-white">Voxel (B)</strong>, add a tapered ring neck down toward the burner flame and tap{' '}
        <strong className="text-white">Right Click</strong> to carve a clean bottom opening.
      </>
    ),
    placement: 'top-left',
    botSide: 'right',
    action: { persona: 'edit', editTool: 'brush' },
  },
  {
    id: 'persona-bar',
    title: '6. Paint Stripes & Glow Materials',
    badge: 'Paint & PBR',
    body: (
      <>
        Now in <strong className="text-white">Paint</strong> mode, keep <strong className="text-white">X/Z Symmetry</strong> on and paint vertical stripes in Crimson (slot <span className="font-mono text-[#4da3ff]">4</span>) and Cobalt Blue (slot <span className="font-mono text-[#4da3ff]">6</span>) without changing your geometry! Open the <strong className="text-white">Matter</strong> tab anytime to tweak the Burner’s <strong className="text-amber-300">Emissive</strong> glow.
      </>
    ),
    placement: 'bottom',
    botSide: 'left',
    action: { persona: 'paint' },
  },
  {
    id: 'outliner',
    title: '7. Parent Basket to Envelope',
    badge: 'Hierarchy',
    body: (
      <>
        In the <strong className="text-white">Outliner</strong>, drag{' '}
        <strong className="text-white">Wicker Basket</strong> directly onto{' '}
        <strong className="text-white">Balloon Envelope</strong> so it indents underneath as a child part. Now whenever you move or gently tilt the envelope, the basket &amp; ropes follow automatically!
      </>
    ),
    placement: 'right',
    botSide: 'left',
    action: { persona: 'edit' },
  },
  {
    id: 'footer-timeline',
    title: '8. Animate Slow Up & Down Floating',
    badge: 'Animation',
    body: (
      <>
        Select <strong className="text-white">Balloon Envelope</strong>, press <span className="font-mono text-[#4da3ff]">J</span> (Move Gizmo):
        <div className="mt-1.5 space-y-0.5 text-[10.5px] text-zinc-200">
          <div>• At <span className="font-mono text-[#4da3ff]">0.0s</span>: Click <strong className="text-white">Insert Keyframe</strong></div>
          <div>• Scrub to <span className="font-mono text-[#4da3ff]">1.5s</span>: Drag green Y arrow up +6 vx → <strong className="text-white">Insert Keyframe</strong></div>
          <div>• Scrub to <span className="font-mono text-[#4da3ff]">3.0s</span>: Drag back to start Y → <strong className="text-white">Insert Keyframe</strong></div>
        </div>
        <div className="mt-1.5">
          Pick <strong className="text-white">Ease In-Out</strong> and press <span className="font-mono text-[#4da3ff]">Space</span> to watch your balloon float smoothly!
        </div>
      </>
    ),
    placement: 'top-center',
    botSide: 'left',
    action: { persona: 'animate', expandTimeline: true },
  },
  {
    id: 'persona-bar',
    title: '9. Render in the Sky & Showcase!',
    badge: 'Complete',
    body: (
      <>
        Awesome work! In <strong className="text-white">Render</strong> mode, try switching Backdrop to{' '}
        <strong className="text-white">Sky</strong> for volumetric clouds, turn on{' '}
        <strong className="text-white">Bloom</strong> so your burner glows warmly, or click{' '}
        <strong className="text-[#4da3ff]">Showcase</strong> in the top bar while your balloon floats!
      </>
    ),
    placement: 'bottom',
    botSide: 'left',
    action: { persona: 'render' },
  },
];

/**
 * Custom legless floating voxel hover-robot ("VoxBot") SVG
 */
const VoxBotSprite: React.FC<{ facingLeft?: boolean; bankDeg?: number; compact?: boolean }> = ({
  facingLeft = false,
  bankDeg = 0,
  compact = false,
}) => (
  <div
    className="vb-bot-hover select-none pointer-events-none"
    style={{
      width: compact ? 52 : 68,
      height: compact ? 60 : 78,
      filter: 'drop-shadow(0 12px 18px rgba(0, 0, 0, 0.65)) drop-shadow(0 0 14px rgba(77, 163, 255, 0.28))',
    }}
  >
    <div
      style={{
        transform: `rotate(${bankDeg}deg) scaleX(${facingLeft ? -1 : 1})`,
        transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
        width: '100%',
        height: '100%',
      }}
    >
      <svg viewBox="0 0 68 78" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
        <g className="vb-bot-thruster">
          <ellipse cx="34" cy="64" rx="13" ry="3.5" fill="#4da3ff" fillOpacity="0.22" />
          <path d="M26 57 L42 57 L38 71 L30 71 Z" fill="url(#vbThrustGrad)" />
          <path d="M30 57 L38 57 L36 66 L32 66 Z" fill="#a8dcff" fillOpacity="0.88" />
        </g>
        <rect x="32.5" y="4" width="3" height="9" fill="#525b6e" />
        <rect x="30.5" y="1" width="7" height="5" rx="1.5" fill="#4da3ff" />
        <rect x="32" y="2.2" width="4" height="2" fill="#d8f0ff" />
        <rect x="4" y="27" width="7" height="14" rx="2" fill="#232833" stroke="#4da3ff" strokeOpacity="0.55" strokeWidth="1.2" />
        <rect x="57" y="27" width="7" height="14" rx="2" fill="#232833" stroke="#4da3ff" strokeOpacity="0.55" strokeWidth="1.2" />
        <rect x="6" y="30" width="3" height="8" rx="1" fill="#4da3ff" fillOpacity="0.7" />
        <rect x="59" y="30" width="3" height="8" rx="1" fill="#4da3ff" fillOpacity="0.7" />
        <rect x="13" y="12" width="42" height="36" rx="5" fill="url(#vbBodyGrad)" stroke="#5b667c" strokeWidth="1.5" />
        <rect x="15" y="13.5" width="38" height="4" rx="2" fill="#ffffff" fillOpacity="0.1" />
        <rect x="18" y="19" width="32" height="18" rx="3" fill="#0b0e14" stroke="#364154" strokeWidth="1.2" />
        <g className="vb-bot-eye">
          <rect x="23" y="24" width="7" height="8" rx="1.5" fill="#4da3ff" />
          <rect x="24.5" y="25.2" width="2.5" height="2.5" rx="0.6" fill="#e0f4ff" />
          <rect x="38" y="24" width="7" height="8" rx="1.5" fill="#4da3ff" />
          <rect x="39.5" y="25.2" width="2.5" height="2.5" rx="0.6" fill="#e0f4ff" />
        </g>
        <rect x="28" y="41" width="12" height="2.5" rx="1.2" fill="#4da3ff" fillOpacity="0.75" />
        <rect x="19" y="41" width="4" height="2.5" rx="1" fill="#34d399" />
        <path d="M19 48 L49 48 L44 55 L24 55 Z" fill="#1a1e27" stroke="#475266" strokeWidth="1.2" />
        <rect x="24" y="54.5" width="20" height="3.2" rx="1.4" fill="#3b82f6" />
        <defs>
          <linearGradient id="vbBodyGrad" x1="13" y1="12" x2="55" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#2c3240" />
            <stop offset="1" stopColor="#181c24" />
          </linearGradient>
          <linearGradient id="vbThrustGrad" x1="34" y1="57" x2="34" y2="72" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4da3ff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#4da3ff" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  </div>
);

interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface HoverBotTourProps {
  isOpen: boolean;
  mode: TourMode;
  onChangeMode: (mode: TourMode) => void;
  onClose: () => void;
  onOpenManual: () => void;
  onPrepareStep?: (targetId: TourTargetId, action?: TourStepAction) => void;
  onPrepareBalloonCanvas?: () => void;
}

export const HoverBotTour: React.FC<HoverBotTourProps> = ({
  isOpen,
  mode,
  onChangeMode,
  onClose,
  onOpenManual,
  onPrepareStep,
  onPrepareBalloonCanvas,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [isMinimized, setIsMinimized] = useState(false);
  const [balloonCanvasReady, setBalloonCanvasReady] = useState(false);
  const [highlightRect, setHighlightRect] = useState<RectBox | null>(null);
  const [unitPos, setUnitPos] = useState<{ x: number; y: number }>({ x: 320, y: 180 });
  const [bankDeg, setBankDeg] = useState(0);
  const prevPosRef = useRef<{ x: number; y: number }>({ x: 320, y: 180 });
  const bankTimerRef = useRef<number | null>(null);

  const steps = mode === 'balloon-tutorial' ? BALLOON_TUTORIAL_STEPS : GUI_TOUR_STEPS;
  const step = steps[stepIndex] || steps[0];

  // Reset step index when switching between GUI Tour and Balloon Tutorial
  useEffect(() => {
    setStepIndex(0);
    setIsMinimized(false);
    setBalloonCanvasReady(false);
  }, [mode, isOpen]);

  const computeLayout = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isBalloon = mode === 'balloon-tutorial';
    const bubbleW = isMinimized ? 210 : isBalloon ? 336 : 304;
    const botW = isMinimized ? 52 : 68;
    const gap = 10;
    const totalW = bubbleW + botW + gap;
    const approxH = isMinimized ? 68 : step.showBalloonStarterCta ? 286 : isBalloon ? 218 : 176;

    const el = document.querySelector(`[data-tour="${step.id}"]`) as HTMLElement | null;
    let rect: RectBox | null = null;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        rect = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    }
    setHighlightRect(step.id === 'viewport' || isMinimized ? null : rect);

    let x = Math.round((vw - totalW) * 0.5);
    let y = Math.round((vh - approxH) * 0.44);

    if (isMinimized) {
      x = Math.max(18, vw - totalW - 356);
      y = 58;
    } else if (rect) {
      if (step.placement === 'bottom') {
        x = Math.round(rect.left + rect.width * 0.5 - totalW * 0.5);
        y = Math.round(rect.top + rect.height + 16);
      } else if (step.placement === 'right') {
        x = Math.round(rect.left + rect.width + 18);
        y = Math.round(rect.top + Math.min(rect.height * 0.24, 130));
      } else if (step.placement === 'left') {
        x = Math.round(rect.left - totalW - 18);
        y = Math.round(rect.top + Math.min(rect.height * 0.2, 110));
      } else if (step.placement === 'top-left') {
        x = Math.round(rect.left - totalW - 14);
        y = Math.round(rect.top - approxH - 14);
      } else if (step.placement === 'top-center') {
        x = Math.round(rect.left + rect.width * 0.5 - totalW * 0.5);
        y = Math.round(rect.top - approxH - 18);
      }
    } else if (step.placement === 'top-left') {
      // Keep viewport completely clear in center while gliding in Step 5
      x = Math.max(274, vw - totalW - 352);
      y = 60;
    }

    // Clamp cleanly inside viewport
    x = Math.max(14, Math.min(vw - totalW - 14, x));
    y = Math.max(52, Math.min(vh - approxH - 18, y));

    const dx = x - prevPosRef.current.x;
    if (Math.abs(dx) > 12) {
      setBankDeg(dx > 0 ? 11 : -11);
      if (bankTimerRef.current !== null) window.clearTimeout(bankTimerRef.current);
      bankTimerRef.current = window.setTimeout(() => {
        setBankDeg(0);
        bankTimerRef.current = null;
      }, 540);
    }
    prevPosRef.current = { x, y };
    setUnitPos({ x, y });
  }, [step, mode, isMinimized]);

  useEffect(() => {
    if (!isOpen) return;
    onPrepareStep?.(step.id, step.action);
    const t1 = window.setTimeout(computeLayout, 70);
    const t2 = window.setTimeout(computeLayout, 360);
    window.addEventListener('resize', computeLayout);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', computeLayout);
    };
  }, [isOpen, step.id, step.action, computeLayout, onPrepareStep]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // In hands-on Balloon Tutorial mode, don't hijack Space/Enter/WASD while user is sculpting or playing timeline!
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'Escape' && mode === 'gui-tour') {
        e.preventDefault();
        onClose();
      } else if (mode === 'gui-tour' && (e.key === 'ArrowRight' || e.key === 'Enter')) {
        e.preventDefault();
        if (stepIndex < steps.length - 1) {
          setStepIndex((i) => i + 1);
          sounds.playClick();
        } else {
          onClose();
        }
      } else if (mode === 'gui-tour' && e.key === 'ArrowLeft') {
        e.preventDefault();
        if (stepIndex > 0) {
          setStepIndex((i) => i - 1);
          sounds.playClick();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, mode, stepIndex, steps.length, onClose]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const botOnRight = step.botSide === 'right';
  const isBalloon = mode === 'balloon-tutorial';

  return (
    <div className="fixed inset-0 z-[80] pointer-events-none select-none">
      {/* Crisp glowing CAD spotlight outline around the active UI target */}
      {highlightRect && (
        <div
          className="fixed border-2 border-[#4da3ff] bg-[#4da3ff]/[0.05] pointer-events-none"
          style={{
            left: highlightRect.left - 3,
            top: highlightRect.top - 3,
            width: highlightRect.width + 6,
            height: highlightRect.height + 6,
            boxShadow: '0 0 0 1px rgba(77,163,255,0.45), 0 0 28px rgba(77,163,255,0.24)',
            transition: 'all 420ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      )}

      {/* Flying VoxBot + Connected Speech Bubble Unit */}
      <div
        className={`fixed pointer-events-auto flex items-start gap-2.5 ${
          botOnRight && !isMinimized ? 'flex-row-reverse' : 'flex-row'
        }`}
        style={{
          transform: `translate3d(${unitPos.x}px, ${unitPos.y}px, 0)`,
          transition: 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }}
      >
        {/* Legless Hover-Robot */}
        <div className="pt-1 shrink-0">
          <VoxBotSprite facingLeft={botOnRight && !isMinimized} bankDeg={bankDeg} compact={isMinimized} />
        </div>

        {/* Minimized Floating Bar (lets user sculpt freely without hiding VoxBot) */}
        {isMinimized ? (
          <div className="w-[210px] rounded-xl bg-[#14161a]/95 backdrop-blur-md border border-[#4da3ff] shadow-[0_14px_36px_rgba(0,0,0,0.72)] text-zinc-200 px-3 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setIsMinimized(false);
              }}
              className="flex items-center space-x-2 min-w-0 text-left hover:text-white transition"
              title="Expand VoxBot Guide"
            >
              <span className="font-mono text-[10px] text-[#4da3ff] tabular-nums shrink-0">
                {stepIndex + 1}/{steps.length}
              </span>
              <span className="text-[11px] font-semibold truncate">
                {isBalloon ? 'Balloon Workshop' : 'VoxBot Tour'}
              </span>
            </button>
            <div className="flex items-center space-x-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  setIsMinimized(false);
                }}
                className="p-1 rounded text-zinc-400 hover:text-white transition"
                title="Expand"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  onClose();
                }}
                className="p-1 rounded text-zinc-500 hover:text-zinc-200 transition"
                title="Close"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        ) : (
          /* Expanded Speech Bubble */
          <div
            className={`relative rounded-xl ${
              isBalloon ? 'w-[336px]' : 'w-[304px]'
            } bg-[#14161a]/98 backdrop-blur-md border border-[#4da3ff] shadow-[0_18px_48px_rgba(0,0,0,0.78)] text-zinc-200`}
          >
            {/* Pointer Tail toward VoxBot */}
            <div
              className={`absolute top-6 w-2.5 h-2.5 bg-[#14161a] border-[#4da3ff] rotate-45 ${
                botOnRight
                  ? '-right-[6px] border-t border-r'
                  : '-left-[6px] border-b border-l'
              }`}
            />

            {/* Mode Switcher Strip (GUI Tour vs Hot-Air Balloon Workshop) */}
            <div className="px-2.5 pt-2 pb-1.5 rounded-t-xl border-b border-[#222730] bg-[#101216] flex items-center justify-between gap-2">
              <div className="flex items-center rounded-md bg-[#181b22] border border-[#292f3b] p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    if (mode !== 'gui-tour') {
                      sounds.playClick();
                      onChangeMode('gui-tour');
                    }
                  }}
                  className={`px-2 py-0.5 rounded font-medium transition whitespace-nowrap ${
                    mode === 'gui-tour'
                      ? 'bg-[#253244] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  GUI Tour
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (mode !== 'balloon-tutorial') {
                      sounds.playClick();
                      onChangeMode('balloon-tutorial');
                    }
                  }}
                  className={`px-2 py-0.5 rounded font-medium transition whitespace-nowrap flex items-center space-x-1 ${
                    mode === 'balloon-tutorial'
                      ? 'bg-[#253244] text-[#93c5fd]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Balloon Tutorial</span>
                </button>
              </div>

              <div className="flex items-center space-x-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setIsMinimized(true);
                  }}
                  className="p-0.5 text-zinc-500 hover:text-zinc-200 transition"
                  title="Tuck card away while sculpting"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    onClose();
                  }}
                  className="p-0.5 text-zinc-500 hover:text-zinc-200 transition"
                  title="Close VoxBot"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Step Title Row */}
            <div className="px-3 py-2 border-b border-[#232833] bg-[#12151b] flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                <span className="font-mono text-[10px] text-[#4da3ff] tabular-nums shrink-0">
                  {stepIndex + 1}/{steps.length}
                </span>
                <span className="text-[11.5px] font-semibold text-zinc-100 truncate">
                  {step.title}
                </span>
              </div>
            </div>

            {/* Step Body */}
            <div className="px-3 py-2.5 space-y-2.5 text-[11px] text-zinc-300 leading-relaxed">
              {/* Step 1 preview thumbnail + 1-click blank balloon canvas button */}
              {step.showBalloonStarterCta && (
                <div className="flex items-center gap-2.5 p-2 rounded-lg bg-[#0e1014] border border-[#252b36]">
                  <img
                    src={balloonThumbImg}
                    alt="Hot-air balloon voxel target build"
                    referrerPolicy="no-referrer"
                    className="w-16 h-12 rounded-md object-cover border border-[#2c3340] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[10.5px] font-semibold text-zinc-100 leading-tight">
                      Hands-On 9-Step Workshop
                    </div>
                    {onPrepareBalloonCanvas && (
                      <button
                        type="button"
                        onClick={() => {
                          sounds.playClick();
                          onPrepareBalloonCanvas();
                          setBalloonCanvasReady(true);
                        }}
                        className="inline-flex items-center space-x-1 px-2 py-1 rounded-md bg-[#1f2e42] hover:bg-[#2a3e59] border border-[#4da3ff]/80 text-[10px] font-semibold text-white transition"
                      >
                        <Wrench className="w-2.5 h-2.5 text-[#4da3ff]" />
                        <span>
                          {balloonCanvasReady
                            ? 'Blank Balloon Canvas Loaded'
                            : 'Prepare Blank Balloon Canvas'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>{step.body}</div>
            </div>

            {/* Bubble Controls */}
            <div className="px-3 py-2 rounded-b-xl border-t border-[#232730] bg-[#111317]/90 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  sounds.playClick();
                  onClose();
                  onOpenManual();
                }}
                className="flex items-center space-x-1 text-[10.5px] text-zinc-400 hover:text-[#4da3ff] transition"
                title="Open full Studio Reference Manual"
              >
                <BookOpen className="w-3 h-3" />
                <span>Manual</span>
              </button>

              <div className="flex items-center space-x-1.5">
                {!isFirst && (
                  <button
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setStepIndex((i) => Math.max(0, i - 1));
                    }}
                    className="flex items-center space-x-0.5 px-2 py-1 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] text-[10.5px] font-medium text-zinc-200 transition"
                  >
                    <ChevronLeft className="w-3 h-3" />
                    <span>Back</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    if (isLast) {
                      onClose();
                    } else {
                      setStepIndex((i) => i + 1);
                    }
                  }}
                  className="flex items-center space-x-0.5 px-2.5 py-1 bg-[#253244] hover:bg-[#2d3e54] border border-[#4da3ff] text-[10.5px] font-semibold text-white transition"
                >
                  <span>{isLast ? 'Finish' : 'Next'}</span>
                  {!isLast && <ChevronRight className="w-3 h-3" />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
