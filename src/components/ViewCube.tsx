/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { forwardRef } from 'react';

export type ViewCubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right' | 'iso';

interface ViewCubeProps {
  onSnapView: (view: ViewCubeFace) => void;
  onRotateCamera: (angleDeg: number) => void;
  onResetView?: () => void;
}

export const ViewCube = forwardRef<HTMLDivElement, ViewCubeProps>(({
  onSnapView,
  onRotateCamera,
}, ref) => {
  // Half-size of the 3D cube in pixels (48x48px cube -> 24px translateZ)
  const half = 24;

  const faces: {
    id: ViewCubeFace;
    letter: string;
    name: string;
    transform: string;
  }[] = [
    { id: 'front', letter: 'F', name: 'Front', transform: `rotateY(0deg) translateZ(${half}px)` },
    { id: 'back', letter: 'B', name: 'Back', transform: `rotateY(180deg) translateZ(${half}px)` },
    { id: 'right', letter: 'R', name: 'Right', transform: `rotateY(90deg) translateZ(${half}px)` },
    { id: 'left', letter: 'L', name: 'Left', transform: `rotateY(-90deg) translateZ(${half}px)` },
    { id: 'top', letter: 'T', name: 'Top', transform: `rotateX(90deg) translateZ(${half}px)` },
    { id: 'bottom', letter: 'D', name: 'Down', transform: `rotateX(-90deg) translateZ(${half}px)` },
  ];

  return (
    <div className="absolute top-2.5 right-2.5 z-30 pointer-events-auto select-none flex items-center justify-center">
      {/* Container with 4 clickable directional quadrants around the cube */}
      <div className="relative w-24 h-24 flex items-center justify-center">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSnapView('top');
          }}
          title="Top View"
          className="absolute top-0 left-0 right-0 h-6 flex items-start justify-center pt-0.5 text-[9px] font-mono text-zinc-500 hover:text-[#4da3ff] transition-colors z-20 cursor-pointer"
        >
          ▲
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onSnapView('bottom');
          }}
          title="Bottom View"
          className="absolute bottom-0 left-0 right-0 h-6 flex items-end justify-center pb-0.5 text-[9px] font-mono text-zinc-500 hover:text-[#4da3ff] transition-colors z-20 cursor-pointer"
        >
          ▼
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onRotateCamera(-90);
          }}
          title="Orbit Left (-90°)"
          className="absolute top-0 bottom-0 left-0 w-6 flex items-center justify-start pl-0.5 text-[9px] font-mono text-zinc-500 hover:text-[#4da3ff] transition-colors z-20 cursor-pointer"
        >
          ◀
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onRotateCamera(90);
          }}
          title="Orbit Right (+90°)"
          className="absolute top-0 bottom-0 right-0 w-6 flex items-center justify-end pr-0.5 text-[9px] font-mono text-zinc-500 hover:text-[#4da3ff] transition-colors z-20 cursor-pointer"
        >
          ▶
        </button>

        <div
          className="w-12 h-12 flex items-center justify-center pointer-events-auto"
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
                onClick={(e) => {
                  e.stopPropagation();
                  onSnapView(f.id);
                }}
                title={`${f.name} View`}
                className="absolute w-12 h-12 border border-[#353a46] bg-[#1e2128] hover:bg-[#2a2f3a] hover:border-[#4da3ff] text-zinc-300 hover:text-white flex items-center justify-center font-mono font-semibold text-xs transition-colors cursor-pointer select-none"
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
