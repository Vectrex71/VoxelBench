/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ArrowLeft, Monitor, Tablet } from 'lucide-react';

/**
 * Detects smartphone-class devices where the full 3D VoxelBench studio is unusable.
 * Allows Desktop PCs, Macs, Linux, Laptops, Chromebooks, and Tablets (iPad, Galaxy Tab, Surface),
 * especially any device with a fine pointer (mouse/trackpad) or tablet-class viewport (>= 600px min side).
 */
export function isPhoneOnlyDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const minSide = Math.min(w, h);
  const maxSide = Math.max(w, h);

  // Any fine pointer (mouse / trackpad / stylus dock) can operate VoxelBench
  const hasFinePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(any-pointer: fine)').matches;

  const ua = navigator.userAgent || '';
  const isTabletUA =
    /iPad|Tablet|PlayBook|Silk|Kindle|SM-T|SM-X|Tab/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const isPhoneUA = /iPhone|iPod|Windows Phone|Mobile/i.test(ua) && !isTabletUA;

  if (isTabletUA) return false;

  // Classic smartphone dimensions with coarse touch input (no mouse attached)
  if (!hasFinePointer && minSide < 600 && maxSide < 960) {
    return true;
  }

  // Explicit mobile phone UA on narrow viewport without fine pointer
  if (isPhoneUA && !hasFinePointer && minSide < 640) {
    return true;
  }

  return false;
}

interface MobileGateProps {
  onReturnToLanding: () => void;
}

/**
 * Bespoke crisp voxel-art "No Smartphone" emblem rendered as sharp pixel-grid SVG.
 */
const VoxelNoPhoneEmblem: React.FC = () => (
  <svg
    viewBox="0 0 64 64"
    className="w-36 h-36 mx-auto"
    shapeRendering="crispEdges"
    aria-hidden="true"
  >
    {/* Dark inner disk */}
    <circle cx="32" cy="32" r="26" fill="#f8fafc" />

    {/* Stylized voxel/pixel character walking & staring at phone */}
    {/* Head */}
    <rect x="27" y="12" width="8" height="7" fill="#1e293b" />
    <rect x="25" y="15" width="6" height="5" fill="#f2c29b" />
    {/* Hair overhang */}
    <rect x="26" y="11" width="9" height="4" fill="#0f172a" />
    <rect x="25" y="13" width="3" height="2" fill="#0f172a" />

    {/* Torso (navy hoodie) */}
    <rect x="28" y="20" width="9" height="12" fill="#1e3a5f" />
    <rect x="29" y="21" width="6" height="9" fill="#2563eb" />
    <rect x="33" y="21" width="4" height="10" fill="#1d4ed8" />

    {/* Arm reaching forward holding glowing phone */}
    <rect x="24" y="23" width="6" height="3" fill="#2563eb" />
    <rect x="22" y="25" width="3" height="3" fill="#f2c29b" />

    {/* Glowing smartphone */}
    <rect x="19" y="22" width="4" height="7" fill="#0f172a" />
    <rect x="20" y="23" width="2" height="5" fill="#38bdf8" />
    {/* Subtle screen glow pixels */}
    <rect x="22" y="21" width="2" height="2" fill="#bae6fd" opacity="0.85" />

    {/* Legs walking */}
    <rect x="27" y="32" width="5" height="9" fill="#334155" />
    <rect x="24" y="40" width="5" height="8" fill="#475569" />
    <rect x="22" y="47" width="6" height="3" fill="#0f172a" />

    <rect x="33" y="32" width="5" height="9" fill="#475569" />
    <rect x="36" y="40" width="5" height="8" fill="#64748b" />
    <rect x="38" y="47" width="6" height="3" fill="#0f172a" />

    {/* Stepped voxel red prohibition ring */}
    <circle
      cx="32"
      cy="32"
      r="25"
      fill="none"
      stroke="#dc2626"
      strokeWidth="6"
    />
    {/* Diagonal prohibition bar */}
    <line
      x1="14"
      y1="14"
      x2="50"
      y2="50"
      stroke="#dc2626"
      strokeWidth="6"
      strokeLinecap="butt"
    />
    {/* Subtle top bevel highlight on ring */}
    <circle
      cx="32"
      cy="32"
      r="27.5"
      fill="none"
      stroke="#ef4444"
      strokeWidth="1"
      opacity="0.65"
    />
  </svg>
);

export const MobileGate: React.FC<MobileGateProps> = ({ onReturnToLanding }) => {
  return (
    <div className="relative min-h-screen w-full overflow-y-auto bg-[#090b10] text-zinc-100 select-none flex flex-col">
      {/* Full-bleed studio backdrop matching Landing Page */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <img
          src="/LandingBackGround.jpg"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover scale-105 opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#090b10]/85 via-[#0b0e16]/80 to-[#090b10]/95 backdrop-blur-md" />
      </div>

      {/* Minimal Header */}
      <header className="relative z-10 flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div className="flex flex-col">
          <span className="font-semibold tracking-[0.16em] text-xs text-white uppercase whitespace-nowrap">
            VOXELBENCH
          </span>
          <span className="text-[11px] text-zinc-400">Desktop Studio</span>
        </div>
        <span className="font-mono text-[11px] text-[#4da3ff] tracking-wide whitespace-nowrap">
          Mobile Gate
        </span>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-8 max-w-md mx-auto w-full text-center">
        {/* Framed Voxel Emblem */}
        <div className="w-44 h-44 rounded-2xl bg-[#0e1118]/90 border border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex items-center justify-center mb-6">
          <VoxelNoPhoneEmblem />
        </div>

        {/* Clean Unboxed Kicker */}
        <p className="font-mono text-[11px] font-semibold tracking-[0.14em] text-amber-400 uppercase mb-2.5">
          Mouse, Keyboard &amp; Desktop Required
        </p>

        {/* Headline */}
        <h1 className="text-2xl font-semibold text-white tracking-tight leading-snug mb-2.5 [text-wrap:balance]">
          Studio Optimized for Desktop &amp; Keyboard
        </h1>

        <p className="text-sm text-zinc-300 leading-relaxed mb-6">
          VoxelBench is a full-featured 3D voxel modeling suite, rigging workstation, and WebGL2 path tracer.
        </p>

        {/* Frosted Specification Card */}
        <div className="w-full rounded-xl bg-[#111520]/85 border border-white/10 p-5 text-left space-y-4 shadow-xl mb-6">
          <p className="text-xs text-zinc-300 leading-relaxed">
            Precision 3D voxel sculpting, multi-part rigging, keyframe timelines, and interactive path tracing require a larger display with mouse and keyboard controls.
          </p>

          <div className="border-t border-white/10 pt-3.5 space-y-2">
            <div className="text-xs font-semibold text-zinc-100">
              Recommended Devices
            </div>
            <ul className="space-y-2 text-xs text-zinc-300">
              <li className="flex items-start gap-2.5">
                <Monitor className="w-3.5 h-3.5 text-[#4da3ff] shrink-0 mt-0.5" />
                <span>Desktop PC · Mac · Linux · Laptop · Chromebook</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Tablet className="w-3.5 h-3.5 text-[#4da3ff] shrink-0 mt-0.5" />
                <span>Tablets with physical keyboard &amp; mouse (iPad, Galaxy Tab, Surface)</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Return CTA (>= 48px touch target) */}
        <button
          type="button"
          onClick={onReturnToLanding}
          className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#1a2232]/90 hover:bg-[#253244] active:scale-[0.99] border border-white/15 hover:border-[#4da3ff]/60 text-sm font-medium text-white flex items-center justify-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4da3ff]"
        >
          <ArrowLeft className="w-4 h-4 text-[#4da3ff]" />
          <span className="whitespace-nowrap">Return to Landing Page</span>
        </button>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 py-4 px-5 text-center border-t border-white/5 text-[11px] text-zinc-500">
        VoxelBench · Browser-Native 3D Voxel Suite
      </footer>
    </div>
  );
};
