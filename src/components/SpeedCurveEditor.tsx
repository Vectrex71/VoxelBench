/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import { CameraEasingPreset, CubicBezierPoints } from '../types/voxel';
import {
  CAMERA_EASING_BEZIERS,
  CAMERA_EASING_OPTIONS,
  getWaypointBezier,
} from '../utils/cameraPath';
import { sounds } from '../utils/audio';

interface SpeedCurveEditorProps {
  easing: CameraEasingPreset;
  bezier?: CubicBezierPoints;
  onChange: (easing: CameraEasingPreset, bezier?: CubicBezierPoints) => void;
}

const PAD = 12;
const W = 220;
const H = 92;
const INNER_W = W - PAD * 2;
const INNER_H = H - PAD * 2;

const toSvgX = (x: number) => PAD + Math.max(0, Math.min(1, x)) * INNER_W;
const toSvgY = (y: number) => PAD + (1 - Math.max(-0.2, Math.min(1.2, y))) * INNER_H;

export const SpeedCurveEditor: React.FC<SpeedCurveEditorProps> = ({
  easing,
  bezier,
  onChange,
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);

  const pts = getWaypointBezier({ easing, bezier });
  const [x1, y1, x2, y2] = pts;

  const updateFromPointer = (clientX: number, clientY: number, handle: 'p1' | 'p2') => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, ((clientX - rect.left) / rect.width * W - PAD) / INNER_W));
    const ny = Math.max(0, Math.min(1, 1 - ((clientY - rect.top) / rect.height * H - PAD) / INNER_H));
    const rx = Math.round(nx * 100) / 100;
    const ry = Math.round(ny * 100) / 100;

    const next: CubicBezierPoints =
      handle === 'p1' ? [rx, ry, x2, y2] : [x1, y1, rx, ry];
    onChange('custom', next);
  };

  const p0x = toSvgX(0);
  const p0y = toSvgY(0);
  const p1x = toSvgX(x1);
  const p1y = toSvgY(y1);
  const p2x = toSvgX(x2);
  const p2y = toSvgY(y2);
  const p3x = toSvgX(1);
  const p3y = toSvgY(1);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-zinc-400">Speed &amp; Easing Curve</span>
        <span className="font-mono tabular-nums text-[9px] text-zinc-500">
          ({x1.toFixed(2)}, {y1.toFixed(2)}, {x2.toFixed(2)}, {y2.toFixed(2)})
        </span>
      </div>

      {/* Preset Selector */}
      <div className="grid grid-cols-5 bg-[#0e1014] border border-[#2a2e36] text-[9px] font-mono">
        {CAMERA_EASING_OPTIONS.map((opt) => {
          const active = easing === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                if (opt.id === 'custom') {
                  onChange('custom', pts);
                } else {
                  onChange(opt.id, CAMERA_EASING_BEZIERS[opt.id]);
                }
                sounds.playTick();
              }}
              title={opt.label}
              className={`py-1 border-r last:border-r-0 border-[#2a2e36] transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#253244] text-[#4da3ff] font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {opt.short}
            </button>
          );
        })}
      </div>

      {/* Interactive Cubic-Bézier Curve SVG */}
      <div className="bg-[#0c0e13] border border-[#2a2e36] p-1">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-[92px] block select-none touch-none"
          onPointerMove={(e) => {
            if (!draggingHandle) return;
            updateFromPointer(e.clientX, e.clientY, draggingHandle);
          }}
          onPointerUp={(e) => {
            if (draggingHandle) {
              setDraggingHandle(null);
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }
          }}
          onPointerCancel={() => setDraggingHandle(null)}
        >
          {/* Subtle 4x4 grid */}
          {[0.25, 0.5, 0.75].map((f) => (
            <g key={f}>
              <line
                x1={toSvgX(f)}
                y1={PAD}
                x2={toSvgX(f)}
                y2={H - PAD}
                stroke="#1d222c"
                strokeWidth="1"
              />
              <line
                x1={PAD}
                y1={toSvgY(f)}
                x2={W - PAD}
                y2={toSvgY(f)}
                stroke="#1d222c"
                strokeWidth="1"
              />
            </g>
          ))}

          {/* Plot box */}
          <rect
            x={PAD}
            y={PAD}
            width={INNER_W}
            height={INNER_H}
            fill="none"
            stroke="#262c38"
            strokeWidth="1"
          />

          {/* Linear diagonal reference */}
          <line
            x1={p0x}
            y1={p0y}
            x2={p3x}
            y2={p3y}
            stroke="#2a3240"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Handle tangent lines */}
          <line x1={p0x} y1={p0y} x2={p1x} y2={p1y} stroke="#4da3ff" strokeWidth="1" opacity="0.65" />
          <line x1={p3x} y1={p3y} x2={p2x} y2={p2y} stroke="#34d399" strokeWidth="1" opacity="0.65" />

          {/* Cubic Bézier Path */}
          <path
            d={`M ${p0x} ${p0y} C ${p1x} ${p1y}, ${p2x} ${p2y}, ${p3x} ${p3y}`}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Anchor endpoints */}
          <circle cx={p0x} cy={p0y} r="2.5" fill="#64748b" />
          <circle cx={p3x} cy={p3y} r="2.5" fill="#64748b" />

          {/* Draggable Control Point P1 (Acceleration / Out-tangent) */}
          <circle
            cx={p1x}
            cy={p1y}
            r={draggingHandle === 'p1' ? 6 : 5}
            fill="#4da3ff"
            stroke="#0b0e14"
            strokeWidth="1.5"
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              svgRef.current?.setPointerCapture(e.pointerId);
              setDraggingHandle('p1');
              updateFromPointer(e.clientX, e.clientY, 'p1');
            }}
          />

          {/* Draggable Control Point P2 (Braking / In-tangent) */}
          <circle
            cx={p2x}
            cy={p2y}
            r={draggingHandle === 'p2' ? 6 : 5}
            fill="#34d399"
            stroke="#0b0e14"
            strokeWidth="1.5"
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.stopPropagation();
              svgRef.current?.setPointerCapture(e.pointerId);
              setDraggingHandle('p2');
              updateFromPointer(e.clientX, e.clientY, 'p2');
            }}
          />
        </svg>
      </div>
    </div>
  );
};
