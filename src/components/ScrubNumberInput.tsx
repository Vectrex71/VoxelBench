/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';

interface ScrubNumberInputProps {
  label: string;
  labelClassName?: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  decimals?: number;
  /** Value change per pixel dragged (defaults to step * 0.25) */
  dragSensitivity?: number;
  onChange: (nextValue: number) => void;
  className?: string;
  inputClassName?: string;
  title?: string;
}

/**
 * Blender / Cinema4D-style numeric field:
 * - Drag left/right on the axis label to scrub smoothly (Shift = 0.1x precision, Alt = 5x speed)
 * - Click the number to type directly; Enter commits, Escape reverts
 */
export const ScrubNumberInput: React.FC<ScrubNumberInputProps> = ({
  label,
  labelClassName = 'text-zinc-500',
  value,
  step = 0.5,
  min,
  max,
  decimals = 2,
  dragSensitivity,
  onChange,
  className = '',
  inputClassName = 'w-9',
  title,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    startX: number;
    startVal: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraft(String(value));
    }
  }, [value, isEditing]);

  const clampAndRound = (raw: number): number => {
    let v = raw;
    if (min !== undefined && v < min) v = min;
    if (max !== undefined && v > max) v = max;
    const factor = Math.pow(10, decimals);
    const rounded = Math.round(v * factor) / factor;
    return Object.is(rounded, -0) ? 0 : rounded;
  };

  const handleLabelPointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      startX: e.clientX,
      startVal: value,
      moved: false,
    };
    setIsDragging(true);
  };

  const handleLabelPointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const state = dragStateRef.current;
    if (!state) return;
    const dx = e.clientX - state.startX;
    if (!state.moved && Math.abs(dx) < 2) return;
    state.moved = true;

    const baseSens = dragSensitivity ?? Math.max(0.05, step * 0.25);
    const mult = e.shiftKey ? 0.1 : e.altKey ? 5 : 1;
    const rawNext = state.startVal + dx * baseSens * mult;
    // Snap softly to step increments unless Shift precision is held
    const snapped = e.shiftKey
      ? clampAndRound(rawNext)
      : clampAndRound(Math.round(rawNext / step) * step);
    if (snapped !== value) {
      onChange(snapped);
    }
  };

  const handleLabelPointerUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!dragStateRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const commitDraft = () => {
    const parsed = parseFloat(draft);
    if (Number.isFinite(parsed)) {
      const next = clampAndRound(parsed);
      if (next !== value) onChange(next);
      setDraft(String(next));
    } else {
      setDraft(String(value));
    }
    setIsEditing(false);
  };

  return (
    <div
      className={`flex items-center bg-[#121418] px-1 py-0.5 border transition ${
        isDragging
          ? 'border-[#4da3ff] bg-[#17212e]'
          : 'border-[#2a2e36] focus-within:border-[#4da3ff]/70'
      } ${className}`}
      title={title ?? `Drag ${label} left/right to scrub (Shift = fine) or click to type`}
    >
      <span
        onPointerDown={handleLabelPointerDown}
        onPointerMove={handleLabelPointerMove}
        onPointerUp={handleLabelPointerUp}
        onPointerCancel={handleLabelPointerUp}
        className={`text-[9px] font-mono mr-1 select-none cursor-ew-resize hover:brightness-125 ${labelClassName}`}
      >
        {label}
      </span>
      <input
        type="number"
        step={step}
        value={isEditing ? draft : value}
        onFocus={(e) => {
          setIsEditing(true);
          setDraft(String(value));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const parsed = parseFloat(e.target.value);
          if (Number.isFinite(parsed)) {
            onChange(clampAndRound(parsed));
          }
        }}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(value));
            setIsEditing(false);
            e.currentTarget.blur();
          }
        }}
        className={`${inputClassName} bg-transparent text-[10px] font-mono text-zinc-200 outline-none text-right`}
      />
    </div>
  );
};
