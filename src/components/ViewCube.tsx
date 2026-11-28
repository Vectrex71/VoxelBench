/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { forwardRef, useRef, useState } from 'react';

export type ViewCubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right' | 'iso';

interface ViewCubeProps {
  onSnapView: (view: ViewCubeFace) => void;
  onRotateCamera: (angleDeg: number) => void;
  onOrbitDrag?: (deltaX: number, deltaY: number) => void;
  onOrbitDragStateChange?: (dragging: boolean) => void;
  onResetView?: () => void;
}

export const ViewCube = forwardRef<HTMLDivElement, ViewCubeProps>(({
  onSnapView,
  onRotateCamera,
  onOrbitDrag,
  onOrbitDragStateChange,
}, ref) => {
  // Half-size of the 3D cube in pixels (48x48px cube -> 24px translateZ)
  const half = 24;
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    pressedFace: null as ViewCubeFace | null,
  });
  const lastTapRef = useRef<{ face: ViewCubeFace; time: number } | null>(null);

  const handleCubePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const faceAttr = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-face]')?.dataset.face as
      | ViewCubeFace
      | undefined;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      pressedFace: faceAttr ?? null,
    };
  };

  const handleCubePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId || !onOrbitDrag) return;
    e.stopPropagation();
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
      d.moved = true;
      // Only capture pointer once drag threshold is exceeded so face clicks/double-clicks are never swallowed
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer already released
      }
      setIsDragging(true);
      onOrbitDragStateChange?.(true);
    }
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    onOrbitDrag(dx, dy);
  };

  const finishCubeDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasMoved = d.moved;
    const pressedFace = d.pressedFace;
    d.active = false;
    d.pointerId = -1;
    d.moved = false;
    d.pressedFace = null;

    if (wasMoved) {
      setIsDragging(false);
      onOrbitDragStateChange?.(false);
      return;
    }

    // Reliable tap / double-click alignment onto the targeted cube face
    if (e.type === 'pointerup') {
      const now = performance.now();
      const recentTap = lastTapRef.current;
      // If user rapidly double-clicks while the cube has already started rotating toward click #1's face,
      // lock onto that same intended face so click #2 never snaps to an adjacent face by accident.
      const targetFace =
        recentTap && now - recentTap.time < 420
          ? recentTap.face
          : pressedFace;
      if (targetFace) {
        lastTapRef.current = { face: targetFace, time: now };
        onSnapView(targetFace);
      }
    }
  };

  const faces: {
    id: ViewCubeFace;
    letter: string;
    name: string;
    transform: string;
    axisClasses: string;
  }[] = [
    {
      id: 'front',
      letter: 'F',
      name: 'Front (+Z)',
      transform: `rotateY(0deg) translateZ(${half}px)`,
      axisClasses: 'bg-[#1a2434] border-[#3b82f6]/80 text-[#93c5fd] hover:bg-[#22324a] hover:border-[#60a5fa]',
    },
    {
      id: 'back',
      letter: 'B',
      name: 'Back (-Z)',
      transform: `rotateY(180deg) translateZ(${half}px)`,
      axisClasses: 'bg-[#161c26] border-[#2563eb]/45 text-[#60a5fa]/90 hover:bg-[#1e2838] hover:border-[#3b82f6]',
    },
    {
      id: 'right',
      letter: 'R',
      name: 'Right (+X)',
      transform: `rotateY(90deg) translateZ(${half}px)`,
      axisClasses: 'bg-[#2c1b1f] border-[#ef4444]/80 text-[#fca5a5] hover:bg-[#3a2228] hover:border-[#f87171]',
    },
    {
      id: 'left',
      letter: 'L',
      name: 'Left (-X)',
      transform: `rotateY(-90deg) translateZ(${half}px)`,
      axisClasses: 'bg-[#21171a] border-[#dc2626]/45 text-[#f87171]/90 hover:bg-[#2d1d21] hover:border-[#ef4444]',
    },
    {
      id: 'top',
      letter: 'T',
      name: 'Top (+Y)',
      transform: `rotateX(90deg) translateZ(${half}px)`,
      axisClasses: 'bg-[#182920] border-[#22c55e]/80 text-[#86efac] hover:bg-[#20382b] hover:border-[#4ade80]',
    },
    {
      id: 'bottom',
      letter: 'D',
      name: 'Down (-Y)',
      transform: `rotateX(-90deg) translateZ(${half}px)`,
      axisClasses: 'bg-[#15201a] border-[#16a34a]/45 text-[#4ade80]/90 hover:bg-[#1b2b22] hover:border-[#22c55e]',
    },
  ];

  return (
    <div className="absolute top-2.5 right-2.5 z-30 pointer-events-auto select-none flex items-center justify-center">
      {/* Container with 4 clickable directional quadrants around the draggable 3D cube */}
      <div className="relative w-24 h-24 flex items-center justify-center">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSnapView('top');
          }}
          title="Top View (+Y)"
          className="absolute top-0 left-6 right-6 h-5 flex items-start justify-center pt-0.5 text-[9px] font-mono text-[#4ade80]/70 hover:text-[#86efac] transition-colors z-20 cursor-pointer"
        >
          ▲
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSnapView('bottom');
          }}
          title="Down View (-Y)"
          className="absolute bottom-0 left-6 right-6 h-5 flex items-end justify-center pb-0.5 text-[9px] font-mono text-[#4ade80]/50 hover:text-[#86efac] transition-colors z-20 cursor-pointer"
        >
          ▼
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRotateCamera(-90);
          }}
          title="Orbit Left (-90°)"
          className="absolute top-6 bottom-6 left-0 w-5 flex items-center justify-start pl-0.5 text-[9px] font-mono text-zinc-500 hover:text-[#fca5a5] transition-colors z-20 cursor-pointer"
        >
          ◀
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRotateCamera(90);
          }}
          title="Orbit Right (+90°)"
          className="absolute top-6 bottom-6 right-0 w-5 flex items-center justify-end pr-0.5 text-[9px] font-mono text-zinc-500 hover:text-[#fca5a5] transition-colors z-20 cursor-pointer"
        >
          ▶
        </button>

        {/* Interactive Orbit Halo + 3D Cube (Drag to orbit freely · Click or 2× click face to align) */}
        <div
          onPointerDown={handleCubePointerDown}
          onPointerMove={handleCubePointerMove}
          onPointerUp={finishCubeDrag}
          onPointerCancel={finishCubeDrag}
          title="Drag to orbit · Click or 2× click face to align exact view"
          className={`w-16 h-16 flex items-center justify-center pointer-events-auto rounded-full border transition-colors touch-none ${
            isDragging
              ? 'cursor-grabbing border-[#4da3ff]/75 bg-[#121926]/55'
              : 'cursor-grab border-transparent hover:border-white/15 hover:bg-white/[0.03]'
          }`}
          style={{ perspective: '300px' }}
        >
          <div
            ref={ref}
            className="relative w-12 h-12"
            style={{
              transformStyle: 'preserve-3d',
              transformOrigin: 'center center center',
            }}
          >
            {faces.map((f) => (
              <button
                key={f.id}
                type="button"
                data-face={f.id}
                onClick={(e) => {
                  e.stopPropagation();
                  // Pointer clicks are handled in finishCubeDrag; keep keyboard activation working (detail === 0)
                  if (e.detail === 0) {
                    onSnapView(f.id);
                  }
                }}
                title={`${f.name} — Click or 2× click to align · Drag to orbit`}
                className={`absolute w-12 h-12 border flex items-center justify-center font-mono font-semibold text-xs transition-colors select-none ${
                  isDragging ? 'cursor-grabbing' : 'cursor-pointer'
                } ${f.axisClasses}`}
                style={{
                  transform: f.transform,
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                }}
              >
                {f.letter}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

ViewCube.displayName = 'ViewCube';
