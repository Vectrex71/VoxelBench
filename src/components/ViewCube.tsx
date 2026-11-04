/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { forwardRef } from 'react';

export type ViewCubeFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right' | 'iso';

interface ViewCubeProps {
  onSnapView: (view: ViewCubeFace) => void;
  onRotateCamera: (angleDeg: number) => void;
  onResetView: () => void;
}

export const ViewCube = forwardRef<HTMLDivElement, ViewCubeProps>(({
  onSnapView,
  onRotateCamera,
}, ref) => {
  // Half-size of the 3D cube in pixels (cube is 48x48px, so translateZ is 24px)
  const half = 24;

  const faces: {
    id: ViewCubeFace;
    letter: string;
    name: string;
    transform: string;
  }[] = [
    {
      id: 'front',
      letter: 'F',
      name: 'Front',
      transform: `rotateY(0deg) translateZ(${half}px)`,
    },
    {
      id: 'back',
      letter: 'B',
      name: 'Back',
      transform: `rotateY(180deg) translateZ(${half}px)`,
    },
    {
      id: 'right',
      letter: 'R',
      name: 'Right',
      transform: `rotateY(90deg) translateZ(${half}px)`,
    },
    {
      id: 'left',
      letter: 'L',
      name: 'Left',
      transform: `rotateY(-90deg) translateZ(${half}px)`,
    },
    {
      id: 'top',
      letter: 'T',
      name: 'Top',
      transform: `rotateX(90deg) translateZ(${half}px)`,
    },
    {
      id: 'bottom',
      letter: 'D',
      name: 'Down',
      transform: `rotateX(-90deg) translateZ(${half}px)`,
    },
  ];

  return (
    <div className="absolute top-2.5 right-2.5 z-30 pointer-events-auto select-none flex items-center justify-center">
      {/* Container with 4 clickable directional quadrants around the cube */}
      <div className="relative w-24 h-24 flex items-center justify-center group">
        {/* Top Quadrant: click to view Top */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSnapView('top');
          }}
          title="Top View (T)"
          className="absolute top-0 left-0 right-0 h-6 flex items-start justify-center pt-0.5 text-[9px] font-mono text-slate-500 hover:text-[#38bdf8] hover:bg-[#38bdf8]/10 transition-colors z-20 cursor-pointer rounded-t"
        >
          ▲
        </button>

        {/* Bottom Quadrant: click to view Down */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSnapView('bottom');
          }}
          title="Down View (D)"
          className="absolute bottom-0 left-0 right-0 h-6 flex items-end justify-center pb-0.5 text-[9px] font-mono text-slate-500 hover:text-[#38bdf8] hover:bg-[#38bdf8]/10 transition-colors z-20 cursor-pointer rounded-b"
        >
          ▼
        </button>

        {/* Left Quadrant: click to orbit camera left */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRotateCamera(-90);
          }}
          title="Rotate Left (-90°)"
          className="absolute top-0 bottom-0 left-0 w-6 flex items-center justify-start pl-0.5 text-[9px] font-mono text-slate-500 hover:text-[#38bdf8] hover:bg-[#38bdf8]/10 transition-colors z-20 cursor-pointer rounded-l"
        >
          ◀
        </button>

        {/* Right Quadrant: click to orbit camera right */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRotateCamera(90);
          }}
          title="Rotate Right (+90°)"
          className="absolute top-0 bottom-0 right-0 w-6 flex items-center justify-end pr-0.5 text-[9px] font-mono text-slate-500 hover:text-[#38bdf8] hover:bg-[#38bdf8]/10 transition-colors z-20 cursor-pointer rounded-r"
        >
          ▶
        </button>

        {/* 3D Perspective Stage for the ViewCube */}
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
                title={`${f.name} View (${f.letter})`}
                className="absolute w-12 h-12 border border-[#1e2e4a] bg-[#0c1424] hover:bg-[#162744] hover:border-[#38bdf8] text-slate-300 hover:text-white flex items-center justify-center font-mono font-bold text-xs transition-colors cursor-pointer shadow-sm select-none"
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
