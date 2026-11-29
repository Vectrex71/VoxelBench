/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { sounds } from '../utils/audio';

export type TourTargetId =
  | 'viewport'
  | 'persona-bar'
  | 'outliner'
  | 'inspector-tabs'
  | 'inspector-tools'
  | 'file-actions'
  | 'bottom-help';

interface TourStep {
  id: TourTargetId;
  title: string;
  body: React.ReactNode;
  placement: 'center' | 'bottom' | 'right' | 'left' | 'top-left';
  botSide: 'left' | 'right';
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'viewport',
    title: 'Hi! I’m VoxBot — Let’s Build!',
    body: (
      <>
        Click right here in the 3D viewport: <strong className="text-white">Left Click</strong> places a voxel,{' '}
        <strong className="text-white">Right Click</strong> erases it, and{' '}
        <strong className="text-white">Right Drag</strong> orbits the camera. Scroll zooms &amp;{' '}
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
        <strong className="text-white">Render</strong> for GI Path Tracing &amp; video.
      </>
    ),
    placement: 'bottom',
    botSide: 'left',
  },
  {
    id: 'outliner',
    title: 'Scene Outliner',
    body: (
      <>
        This is your <strong className="text-white">Outliner</strong>. Add voxel parts, drag limbs onto parents for rigging, toggle visibility, or isolate a single part (<span className="font-mono text-[#4da3ff]">I</span>).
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
        <strong className="text-white">Parts</strong> (kitbash &amp; world), <strong className="text-white">Matter</strong> (palette &amp; PBR Metal/Glass/Water),{' '}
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
        Pick your brush — <strong className="text-white">Voxel</strong>, <strong className="text-white">Terrain</strong>,{' '}
        <strong className="text-white">Box</strong>, <strong className="text-white">Sphere</strong>,{' '}
        <strong className="text-white">Line</strong>, or <strong className="text-white">Face</strong> — plus{' '}
        <strong className="text-white">X/Y/Z Symmetry</strong> and Selection tools (<span className="font-mono text-[#4da3ff]">V / G / C</span>).
      </>
    ),
    placement: 'left',
    botSide: 'right',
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
    title: 'Shortcuts, Manual & VoxBot',
    body: (
      <>
        Click <strong className="text-white">(?)</strong> or the <strong className="text-white">Manual</strong> button down here anytime for instant shortcuts, searchable help, or to call me back. Have fun creating!
      </>
    ),
    placement: 'top-left',
    botSide: 'right',
  },
];

/**
 * Custom legless floating voxel hover-robot ("VoxBot") SVG
 */
const VoxBotSprite: React.FC<{ facingLeft?: boolean; bankDeg?: number }> = ({
  facingLeft = false,
  bankDeg = 0,
}) => (
  <div
    className="vb-bot-hover select-none pointer-events-none"
    style={{
      width: 68,
      height: 78,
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
      <svg viewBox="0 0 68 78" width="68" height="78" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Hover plasma thrust beam underneath (no legs — pure hover unit!) */}
        <g className="vb-bot-thruster">
          <ellipse cx="34" cy="64" rx="13" ry="3.5" fill="#4da3ff" fillOpacity="0.22" />
          <path d="M26 57 L42 57 L38 71 L30 71 Z" fill="url(#vbThrustGrad)" />
          <path d="M30 57 L38 57 L36 66 L32 66 Z" fill="#a8dcff" fillOpacity="0.88" />
        </g>

        {/* Top antenna */}
        <rect x="32.5" y="4" width="3" height="9" fill="#525b6e" />
        <rect x="30.5" y="1" width="7" height="5" rx="1.5" fill="#4da3ff" />
        <rect x="32" y="2.2" width="4" height="2" fill="#d8f0ff" />

        {/* Floating mini side hover fins (arms/stabilizers) */}
        <rect x="4" y="27" width="7" height="14" rx="2" fill="#232833" stroke="#4da3ff" strokeOpacity="0.55" strokeWidth="1.2" />
        <rect x="57" y="27" width="7" height="14" rx="2" fill="#232833" stroke="#4da3ff" strokeOpacity="0.55" strokeWidth="1.2" />
        <rect x="6" y="30" width="3" height="8" rx="1" fill="#4da3ff" fillOpacity="0.7" />
        <rect x="59" y="30" width="3" height="8" rx="1" fill="#4da3ff" fillOpacity="0.7" />

        {/* Main Voxel Chassis Head/Body */}
        <rect x="13" y="12" width="42" height="36" rx="5" fill="url(#vbBodyGrad)" stroke="#5b667c" strokeWidth="1.5" />
        {/* Top metallic bevel highlight */}
        <rect x="15" y="13.5" width="38" height="4" rx="2" fill="#ffffff" fillOpacity="0.1" />

        {/* Dark Glass Visor */}
        <rect x="18" y="19" width="32" height="18" rx="3" fill="#0b0e14" stroke="#364154" strokeWidth="1.2" />

        {/* Expressive Glowing Cyan Voxel Eyes */}
        <g className="vb-bot-eye">
          <rect x="23" y="24" width="7" height="8" rx="1.5" fill="#4da3ff" />
          <rect x="24.5" y="25.2" width="2.5" height="2.5" rx="0.6" fill="#e0f4ff" />
          <rect x="38" y="24" width="7" height="8" rx="1.5" fill="#4da3ff" />
          <rect x="39.5" y="25.2" width="2.5" height="2.5" rx="0.6" fill="#e0f4ff" />
        </g>

        {/* Subtle friendly digital smile / status bar */}
        <rect x="28" y="41" width="12" height="2.5" rx="1.2" fill="#4da3ff" fillOpacity="0.75" />
        <rect x="19" y="41" width="4" height="2.5" rx="1" fill="#34d399" />

        {/* Tapered Anti-Gravity Hover Skirt / Jet Ring (legless!) */}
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
  onClose: () => void;
  onOpenManual: () => void;
  onPrepareStep?: (targetId: TourTargetId) => void;
}

export const HoverBotTour: React.FC<HoverBotTourProps> = ({
  isOpen,
  onClose,
  onOpenManual,
  onPrepareStep,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [highlightRect, setHighlightRect] = useState<RectBox | null>(null);
  const [unitPos, setUnitPos] = useState<{ x: number; y: number }>({ x: 320, y: 180 });
  const [bankDeg, setBankDeg] = useState(0);
  const prevPosRef = useRef<{ x: number; y: number }>({ x: 320, y: 180 });
  const bankTimerRef = useRef<number | null>(null);

  const step = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];

  const computeLayout = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bubbleW = 296;
    const botW = 68;
    const gap = 10;
    const totalW = bubbleW + botW + gap;
    const approxH = 158;

    const el = document.querySelector(`[data-tour="${step.id}"]`) as HTMLElement | null;
    let rect: RectBox | null = null;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        rect = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    }
    setHighlightRect(step.id === 'viewport' ? null : rect);

    let x = Math.round((vw - totalW) * 0.5);
    let y = Math.round((vh - approxH) * 0.44);

    if (rect) {
      if (step.placement === 'bottom') {
        x = Math.round(rect.left + rect.width * 0.5 - totalW * 0.5);
        y = Math.round(rect.top + rect.height + 16);
      } else if (step.placement === 'right') {
        x = Math.round(rect.left + rect.width + 18);
        y = Math.round(rect.top + Math.min(rect.height * 0.28, 150));
      } else if (step.placement === 'left') {
        x = Math.round(rect.left - totalW - 18);
        y = Math.round(rect.top + Math.min(rect.height * 0.25, 130));
      } else if (step.placement === 'top-left') {
        x = Math.round(rect.left - totalW - 14);
        y = Math.round(rect.top - approxH - 14);
      }
    }

    // Always clamp cleanly inside the viewport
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
  }, [step]);

  useEffect(() => {
    if (!isOpen) {
      setStepIndex(0);
      return;
    }
    onPrepareStep?.(step.id);
    // Allow side panels to open/layout cleanly before measuring
    const t1 = window.setTimeout(computeLayout, 60);
    const t2 = window.setTimeout(computeLayout, 320);
    window.addEventListener('resize', computeLayout);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', computeLayout);
    };
  }, [isOpen, step.id, computeLayout, onPrepareStep]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (stepIndex < TOUR_STEPS.length - 1) {
          setStepIndex((i) => i + 1);
          sounds.playClick();
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (stepIndex > 0) {
          setStepIndex((i) => i - 1);
          sounds.playClick();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, stepIndex, onClose]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;
  const botOnRight = step.botSide === 'right';

  return (
    <div className="fixed inset-0 z-[80] pointer-events-none select-none">
      {/* Crisp glowing CAD spotlight outline around the active UI target */}
      {highlightRect && (
        <div
          className="fixed border-2 border-[#4da3ff] bg-[#4da3ff]/[0.06] pointer-events-none"
          style={{
            left: highlightRect.left - 3,
            top: highlightRect.top - 3,
            width: highlightRect.width + 6,
            height: highlightRect.height + 6,
            boxShadow: '0 0 0 1px rgba(77,163,255,0.45), 0 0 28px rgba(77,163,255,0.28)',
            transition: 'all 420ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      )}

      {/* Flying VoxBot + Connected Speech Bubble Unit */}
      <div
        className={`fixed pointer-events-auto flex items-start gap-2.5 ${
          botOnRight ? 'flex-row-reverse' : 'flex-row'
        }`}
        style={{
          transform: `translate3d(${unitPos.x}px, ${unitPos.y}px, 0)`,
          transition: 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }}
      >
        {/* Legless Hover-Robot */}
        <div className="pt-1 shrink-0">
          <VoxBotSprite facingLeft={botOnRight} bankDeg={bankDeg} />
        </div>

        {/* Connected Speech Bubble */}
        <div className="relative w-[296px] bg-[#14161a]/98 backdrop-blur-md border border-[#4da3ff] shadow-[0_18px_48px_rgba(0,0,0,0.78)] text-zinc-200">
          {/* Speech Bubble Pointer Tail toward VoxBot */}
          <div
            className={`absolute top-6 w-2.5 h-2.5 bg-[#14161a] border-[#4da3ff] rotate-45 ${
              botOnRight
                ? '-right-[6px] border-t border-r'
                : '-left-[6px] border-b border-l'
            }`}
          />

          {/* Bubble Header */}
          <div className="px-3 py-2 border-b border-[#252a34] bg-[#111317] flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2 min-w-0">
              <span className="font-mono text-[9px] px-1.5 py-0.5 bg-[#253244] border border-[#4da3ff]/60 text-[#4da3ff] shrink-0">
                {stepIndex + 1} / {TOUR_STEPS.length}
              </span>
              <span className="text-[11px] font-semibold text-zinc-100 truncate">
                {step.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onClose();
              }}
              className="p-0.5 text-zinc-500 hover:text-zinc-200 transition shrink-0"
              title="Close Tour (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Bubble Body */}
          <div className="px-3 py-2.5 text-[11px] text-zinc-300 leading-relaxed">
            {step.body}
          </div>

          {/* Bubble Controls */}
          <div className="px-3 py-2 border-t border-[#232730] bg-[#111317]/80 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                onClose();
                onOpenManual();
              }}
              className="flex items-center space-x-1 text-[10px] text-zinc-400 hover:text-[#4da3ff] transition"
              title="Open full searchable Manual"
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
                  className="flex items-center space-x-0.5 px-2 py-1 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] text-[10px] font-medium text-zinc-200 transition"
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
                className="flex items-center space-x-0.5 px-2.5 py-1 bg-[#253244] hover:bg-[#2d3e54] border border-[#4da3ff] text-[10px] font-semibold text-white transition"
              >
                <span>{isLast ? 'Finish' : 'Next'}</span>
                {!isLast && <ChevronRight className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
