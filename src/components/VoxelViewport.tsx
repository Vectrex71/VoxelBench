/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ViewCube, ViewCubeFace } from './ViewCube';
import { X, FlipHorizontal2, Move, RotateCw, Eye, EyeOff, Ruler, Crosshair, Play, Pause, Sparkles, Camera, Crop, Pipette, Flame, Maximize2 } from 'lucide-react';
import { resolveMaterialType } from '../utils/palette';
import { VoxelPathTracer, PathTracerStatus } from '../utils/voxelPathTracer';
import { evaluateAtmosphereState } from '../utils/atmosphere';
import {
  AnimationClip,
  BlueprintOverlaySettings,
  BlueprintPlaneId,
  BoxToolSettings,
  CameraExportConfig,
  CameraExportProgress,
  CameraPath,
  CameraProjectionMode,
  CameraWaypoint,
  DEFAULT_BLUEPRINT_SETTINGS,
  DirectorProject,
  EditTool,
  PaintBrushSettings,
  PaintTool,
  PaletteColor,
  ParticleGizmoMode,
  RenderSettings,
  SceneNode,
  SelectionMode,
  SliceSettings,
  SnapshotCaptureOptions,
  SnapshotRenderProgress,
  SphereToolSettings,
  SpriteSheetExportOptions,
  SpriteSheetExportResult,
  TerrainToolSettings,
  TurntableExportConfig,
  VoxelCoord,
  VoxelDelta,
  VoxelParticleEmitter,
  VoxelSelection,
  VoxelStamp,
  DEFAULT_WORLD_BUILDER_SETTINGS,
  WorldBuilderSettings,
  WorkspacePersona,
} from '../types/voxel';
import {
  VoxelParticleSystem,
  getEmitterRotation,
  getEmitterScale,
} from '../utils/voxelParticles';
import { snapNodePositionInWorld } from '../utils/worldBuilder';
import {
  applyCameraPoseToThree,
  sampleCameraPath,
  sampleSpeedColoredSpline,
  sortCameraWaypoints,
  speedToColor,
} from '../utils/cameraPath';
import {
  applyAtmosphereToRenderSettings,
  evaluateDirectorFrame,
} from '../utils/director';
import {
  createCameraFrameEncoder,
  getCameraExportDimensions,
} from '../utils/cameraVideoExport';
import {
  buildVoxelChunkMeshes,
  CHUNK_SIZE,
  collectDirtyChunksForCoords,
  createGeometryFromMeshData,
  getChunkKey,
  parseChunkKey,
} from '../utils/mesher';
import { createVoxelMaterial, createVoxelFluidMaterial } from '../utils/voxelMaterial';
import {
  bresenham3D,
  computeTerrainSculpt,
  faceExtrude,
  floodFill3D,
  getBoxStampVoxels,
  getBoxVoxels,
  getEllipsoidVoxels,
  getSphereVoxels,
} from '../utils/voxelAlgorithms';
import {
  buildSlicedVoxels,
  computePivotWithCompensation,
  findJitteredPaletteColor,
  getRotatedStampOffsets,
  mergeSelectionIndices,
  selectBoxVoxels,
  selectByColor,
  selectMagicWand,
} from '../utils/volumeOperations';
import { applyKeyframeEasing } from '../utils/easing';
import { getAspectRatioNumber, getPanoramaDimensions, getRenderExportDimensions } from '../utils/renderConfig';
import { sounds } from '../utils/audio';
import {
  computeOccupiedVoxelBounds,
  formatMetersFixed,
  getUnitScaleConfig,
} from '../utils/units';
import {
  computePedestalDimensions,
  createProceduralStudioEnvMap,
  disposeGroupChildren,
  populateStudioPedestalGroup,
} from '../utils/studioPresets';
import type { StudioHdriPreset } from '../types/voxel';

// Selective Focus / Tilt-Shift 24-tap Golden-Angle HDR Vogel-Disc Bokeh Shader (PBR parity with GI Path Tracer)
const FOCUS_TILTSHIFT_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uInvResolution: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uFocusMode: { value: 0 },
    uFocusPoint: { value: new THREE.Vector2(0.5, 0.5) },
    uFocusSize: { value: 0.18 },
    uFocusFeather: { value: 0.22 },
    uFocusBlur: { value: 0.65 },
    uFocusAngle: { value: 0.0 },
    uFocusAspect: { value: 1.35 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 uInvResolution;
    uniform int uFocusMode;
    uniform vec2 uFocusPoint;
    uniform float uFocusSize;
    uniform float uFocusFeather;
    uniform float uFocusBlur;
    uniform float uFocusAngle;
    uniform float uFocusAspect;
    varying vec2 vUv;

    float evalFocusBlurAmount(vec2 uv) {
      if (uFocusMode == 0 || uFocusBlur <= 0.001) return 0.0;
      float aspect = uInvResolution.y / max(uInvResolution.x, 1e-6);
      vec2 delta = (uv - uFocusPoint) * vec2(aspect, 1.0);
      float ca = cos(uFocusAngle);
      float sa = sin(uFocusAngle);
      vec2 p = vec2(delta.x * ca - delta.y * sa, delta.x * sa + delta.y * ca);

      float dist = 0.0;
      if (uFocusMode == 1) {
        dist = length(p) - uFocusSize;
      } else if (uFocusMode == 2) {
        vec2 halfExt = vec2(uFocusSize * max(0.3, uFocusAspect), uFocusSize);
        vec2 q = abs(p) - halfExt;
        dist = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0);
      } else {
        dist = abs(p.y) - uFocusSize * 0.55;
      }

      float t = smoothstep(0.0, max(0.02, uFocusFeather), dist);
      return t * t;
    }

    void main() {
      vec4 center = texture2D(tDiffuse, vUv);
      float blurFactor = evalFocusBlurAmount(vUv);
      if (blurFactor <= 0.002) {
        gl_FragColor = center;
        return;
      }

      float resScale = clamp(1.0 / max(uInvResolution.y * 900.0, 0.35), 0.55, 2.5);
      float radiusPx = blurFactor * uFocusBlur * 18.0 * resScale;
      if (radiusPx <= 0.35) {
        gl_FragColor = center;
        return;
      }

      vec3 bRgb = max(center.rgb, vec3(0.0));
      float bAlpha = center.a;
      float wRgb = 1.0;
      float wAlpha = 1.0;
      const float GOLDEN_ANGLE = 2.39996323;
      const int TAPS = 24;
      for (int i = 1; i <= TAPS; i++) {
        float fi = float(i);
        float rNorm = sqrt((fi - 0.5) / float(TAPS));
        float theta = fi * GOLDEN_ANGLE;
        vec2 offset = vec2(cos(theta), sin(theta)) * (rNorm * radiusPx) * uInvResolution;
        vec2 suv = clamp(vUv + offset, vec2(0.001), vec2(0.999));
        vec4 s = texture2D(tDiffuse, suv);
        vec3 sRgb = max(s.rgb, vec3(0.0));
        float sLuma = dot(sRgb, vec3(0.2126, 0.7152, 0.0722));
        float bokehW = 1.0 + clamp(sLuma * 0.24, 0.0, 1.4);
        bRgb += sRgb * bokehW;
        wRgb += bokehW;
        bAlpha += s.a;
        wAlpha += 1.0;
      }
      gl_FragColor = vec4(bRgb / max(wRgb, 0.0001), bAlpha / max(wAlpha, 0.0001));
    }
  `,
};

interface SceneRulerBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  hasContent: boolean;
}

function createRulerLabelSprite(
  text: string,
  color = '#93c5fd',
  fontSize = 24,
  options?: { align?: 'left' | 'center' | 'right'; borderColor?: string; scale?: number }
): THREE.Sprite {
  const align = options?.align ?? 'right';
  const scaleMult = options?.scale ?? 1;
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textBaseline = 'middle';
    const metrics = ctx.measureText(text);
    const padX = 12;
    const boxW = Math.min(canvas.width - 10, Math.ceil(metrics.width + padX * 2));
    const boxH = 38;
    const boxY = (canvas.height - boxH) * 0.5;
    let boxX = canvas.width - 6 - boxW;
    if (align === 'center') boxX = (canvas.width - boxW) * 0.5;
    else if (align === 'left') boxX = 6;

    ctx.fillStyle = 'rgba(11, 13, 18, 0.84)';
    ctx.fillRect(boxX, boxY, boxW, boxH);
    if (options?.borderColor) {
      ctx.strokeStyle = options.borderColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2);
    }
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, boxX + boxW * 0.5, canvas.height * 0.5 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(12.0 * scaleMult, 2.66 * scaleMult, 1);
  sprite.renderOrder = 25;
  return sprite;
}

function disposeRulerGroup(group: THREE.Group) {
  group.traverse((obj) => {
    if (obj instanceof THREE.LineSegments || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    } else if (obj instanceof THREE.Sprite) {
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  });
  group.clear();
}

function computeSceneRulerBounds(
  nodes: SceneNode[],
  isolatedNodeId: string | null | undefined
): SceneRulerBounds {
  const nodeMap = new Map<string, SceneNode>();
  for (let i = 0; i < nodes.length; i++) nodeMap.set(nodes[i].id, nodes[i]);

  const worldPosCache = new Map<string, [number, number, number]>();
  const getWorldPos = (n: SceneNode): [number, number, number] => {
    const cached = worldPosCache.get(n.id);
    if (cached) return cached;
    let x = n.position[0];
    let y = n.position[1];
    let z = n.position[2];
    if (n.parentId) {
      const parent = nodeMap.get(n.parentId);
      if (parent) {
        const p = getWorldPos(parent);
        x += p[0];
        y += p[1];
        z += p[2];
      }
    }
    const res: [number, number, number] = [x, y, z];
    worldPosCache.set(n.id, res);
    return res;
  };

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = 0;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let hasContent = false;

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.isController || node.voxels.length === 0) continue;
    const isVisible = isolatedNodeId ? node.id === isolatedNodeId : node.visible;
    if (!isVisible) continue;

    const [wx, wy, wz] = getWorldPos(node);
    const [W, H, D] = node.size;
    const [px, py, pz] = node.pivot;

    if (node.voxels.length <= 262144) {
      let nMinX = W;
      let nMaxX = -1;
      let nMinY = H;
      let nMaxY = -1;
      let nMinZ = D;
      let nMaxZ = -1;
      const WH = W * H;
      for (let z = 0; z < D; z++) {
        const zOff = z * WH;
        for (let y = 0; y < H; y++) {
          const yzOff = zOff + y * W;
          for (let x = 0; x < W; x++) {
            if (node.voxels[yzOff + x] !== 0) {
              if (x < nMinX) nMinX = x;
              if (x > nMaxX) nMaxX = x;
              if (y < nMinY) nMinY = y;
              if (y > nMaxY) nMaxY = y;
              if (z < nMinZ) nMinZ = z;
              if (z > nMaxZ) nMaxZ = z;
            }
          }
        }
      }
      if (nMaxX >= 0) {
        hasContent = true;
        minX = Math.min(minX, wx + nMinX - px);
        maxX = Math.max(maxX, wx + nMaxX + 1 - px);
        minY = Math.min(minY, wy + nMinY - py);
        maxY = Math.max(maxY, wy + nMaxY + 1 - py);
        minZ = Math.min(minZ, wz + nMinZ - pz);
        maxZ = Math.max(maxZ, wz + nMaxZ + 1 - pz);
      }
    } else {
      hasContent = true;
      minX = Math.min(minX, wx - px);
      maxX = Math.max(maxX, wx + W - px);
      minY = Math.min(minY, wy - py);
      maxY = Math.max(maxY, wy + H - py);
      minZ = Math.min(minZ, wz - pz);
      maxZ = Math.max(maxZ, wz + D - pz);
    }
  }

  if (!hasContent) {
    return { minX: -16, maxX: 16, minY: 0, maxY: 32, minZ: -16, maxZ: 16, hasContent: false };
  }
  return { minX, maxX, minY: Math.max(0, minY), maxY, minZ, maxZ, hasContent: true };
}

function populateScaleRulerGroup(
  group: THREE.Group,
  bounds: SceneRulerBounds,
  voxelsPerMeter: number | null
) {
  disposeRulerGroup(group);

  const minX = Math.floor(bounds.minX + 1e-4);
  const maxX = Math.ceil(bounds.maxX - 1e-4);
  const minZ = Math.floor(bounds.minZ + 1e-4);
  const maxZ = Math.ceil(bounds.maxZ - 1e-4);
  const modelW = bounds.hasContent ? Math.max(1, maxX - minX) : 0;
  const modelH = bounds.hasContent ? Math.max(1, Math.round(bounds.maxY)) : 0;
  const modelD = bounds.hasContent ? Math.max(1, maxZ - minZ) : 0;
  const targetH = Math.max(32, modelH);
  const maxDim = Math.max(32, modelW, targetH, modelD);

  const pad = Math.max(5, Math.min(10, Math.round(maxDim * 0.085)));
  const yFloor = 0.06;
  const spriteScale = Math.max(0.85, Math.min(2.0, maxDim / 52));
  const xMast = minX - pad;
  const zMast = Math.round((minZ + maxZ) * 0.5);
  const zWidthBar = maxZ + pad;
  const xDepthBar = maxX + pad;

  const isMetric = voxelsPerMeter !== null;
  const metersPerMajorTick = isMetric ? (voxelsPerMeter <= 2 ? 10 : 1) : 1;
  const majorStep = isMetric
    ? metersPerMajorTick * voxelsPerMeter
    : maxDim > 128
      ? 32
      : 16;
  const minorStep = Math.max(1, majorStep / 4);
  const maxMajors = isMetric
    ? Math.max(2, Math.min(8, Math.ceil(Math.max(targetH, majorStep) / majorStep)))
    : Math.max(2, Math.min(16, Math.ceil(targetH / majorStep)));
  const maxY = Math.min(256, maxMajors * majorStep);

  const formatMetricVal = (vx: number): string => {
    if (!voxelsPerMeter) return `${vx}vx`;
    const m = vx / voxelsPerMeter;
    const str = m.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    return `${str}m`;
  };
  const formatAxisBadge = (axis: 'W' | 'H' | 'D', vx: number): string => {
    if (!voxelsPerMeter) return `${axis} ${vx}vx`;
    return `${axis} ${formatMetricVal(vx)} (${vx}vx)`;
  };

  const addLineSegments = (verts: number[], color: number, opacity: number) => {
    if (verts.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    group.add(
      new THREE.LineSegments(
        geo,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
      )
    );
  };

  // 1. Subtle Floor Footprint Guide & Witness Extension Lines
  const guideVerts: number[] = [];
  if (bounds.hasContent) {
    // Ground footprint outline around occupied model bounds
    guideVerts.push(
      minX, 0.04, minZ, maxX, 0.04, minZ,
      maxX, 0.04, minZ, maxX, 0.04, maxZ,
      maxX, 0.04, maxZ, minX, 0.04, maxZ,
      minX, 0.04, maxZ, minX, 0.04, minZ
    );
    // Witness lines connecting model footprint to Width (front +Z) bar
    guideVerts.push(
      minX, yFloor, maxZ + 0.3, minX, yFloor, zWidthBar + 1.6,
      maxX, yFloor, maxZ + 0.3, maxX, yFloor, zWidthBar + 1.6
    );
    // Witness lines connecting model footprint to Depth (right +X) bar
    guideVerts.push(
      maxX + 0.3, yFloor, minZ, xDepthBar + 1.6, yFloor, minZ,
      maxX + 0.3, yFloor, maxZ, xDepthBar + 1.6, yFloor, maxZ
    );
  }
  addLineSegments(guideVerts, 0x64748b, 0.38);

  // 2. Vertical HEIGHT (Y) Graduated Ruler Mast on the Left
  const minorVerts: number[] = [
    xMast, 0, zMast, xMast, maxY, zMast,
    xMast, yFloor, zMast, minX, yFloor, zMast,
  ];
  for (let vx = minorStep; vx <= maxY; vx += minorStep) {
    if (Math.abs(vx % majorStep) < 0.01) continue;
    const isHalf = Math.abs((vx % majorStep) - majorStep * 0.5) < 0.01;
    const tickLen = isHalf ? 2.2 : 1.25;
    minorVerts.push(xMast - tickLen, vx, zMast, xMast, vx, zMast);
  }
  addLineSegments(minorVerts, 0x4b5563, 0.75);

  const majorVerts: number[] = [];
  for (let i = 0; i <= maxMajors; i++) {
    const y = i * majorStep;
    if (y > maxY + 0.01) break;
    majorVerts.push(xMast - 3.4, y, zMast, xMast + 0.8, y, zMast);
    const labelStr = isMetric ? `${i * metersPerMajorTick}m` : `${Math.round(y)}vx`;
    const isExactH = modelH > 0 && Math.abs(y - modelH) < 0.5;
    if (!isExactH) {
      const label = createRulerLabelSprite(
        labelStr,
        i === 0 ? '#94a3b8' : isMetric ? '#7dd3fc' : '#cbd5e1',
        22,
        { align: 'right', scale: spriteScale * 0.88 }
      );
      label.position.set(xMast - 9.2 * spriteScale * 0.88, y, zMast);
      group.add(label);
    }
  }
  addLineSegments(majorVerts, isMetric ? 0x4da3ff : 0x64748b, 0.85);

  // Exact Model HEIGHT (Y) Highlight Marker
  if (modelH > 0 && modelH <= maxY) {
    addLineSegments(
      [
        xMast - 3.2, modelH, zMast, minX, modelH, zMast,
        minX, modelH, zMast - 1.2, minX, modelH, zMast + 1.2,
      ],
      0xf59e0b,
      0.92
    );
    const nearestMajorY = Math.round(modelH / majorStep) * majorStep;
    const tooCloseToMajor = Math.abs(modelH - nearestMajorY) < 4 && Math.abs(modelH - nearestMajorY) > 0.5;
    const hLabel = createRulerLabelSprite(formatAxisBadge('H', modelH), '#fbbf24', 23, {
      align: tooCloseToMajor ? 'left' : 'right',
      borderColor: 'rgba(245, 158, 11, 0.55)',
      scale: spriteScale,
    });
    hLabel.position.set(
      tooCloseToMajor ? xMast + 6.4 * spriteScale : xMast - 9.4 * spriteScale,
      modelH,
      zMast
    );
    group.add(hLabel);
  } else if (isMetric && voxelsPerMeter >= 8) {
    const humanY = 1.75 * voxelsPerMeter;
    if (humanY <= maxY) {
      addLineSegments([xMast - 2.8, humanY, zMast, xMast + 1.2, humanY, zMast], 0xf59e0b, 0.75);
      const hLabel = createRulerLabelSprite('1.75m', '#fbbf24', 22, {
        align: 'right',
        scale: spriteScale * 0.9,
      });
      hLabel.position.set(xMast - 9.0 * spriteScale * 0.9, humanY, zMast);
      group.add(hLabel);
    }
  }

  // 3. WIDTH (X) Graduated Dimension Bar along Front (+Z)
  if (modelW > 0) {
    const wMinor: number[] = [];
    const wMajor: number[] = [
      // Main Width bar
      minX, yFloor, zWidthBar, maxX, yFloor, zWidthBar,
      // Architectural end-cap ticks
      minX, yFloor, zWidthBar - 1.3, minX, yFloor, zWidthBar + 1.5,
      maxX, yFloor, zWidthBar - 1.3, maxX, yFloor, zWidthBar + 1.5,
      // Subtle 45-degree end slashes
      minX - 0.8, yFloor, zWidthBar - 0.8, minX + 0.8, yFloor, zWidthBar + 0.8,
      maxX - 0.8, yFloor, zWidthBar - 0.8, maxX + 0.8, yFloor, zWidthBar + 0.8,
    ];
    for (let dx = minorStep; dx < modelW - 0.01; dx += minorStep) {
      const xPos = minX + dx;
      const isMajor = Math.abs(dx % majorStep) < 0.01;
      const isHalf = Math.abs((dx % majorStep) - majorStep * 0.5) < 0.01;
      if (isMajor) {
        wMajor.push(xPos, yFloor, zWidthBar, xPos, yFloor, zWidthBar + 2.0);
      } else {
        wMinor.push(xPos, yFloor, zWidthBar, xPos, yFloor, zWidthBar + (isHalf ? 1.4 : 0.9));
      }
    }
    addLineSegments(wMinor, 0x994a4a, 0.72);
    addLineSegments(wMajor, 0xf87171, 0.92);

    const wLabel = createRulerLabelSprite(formatAxisBadge('W', modelW), '#fca5a5', 23, {
      align: 'center',
      borderColor: 'rgba(248, 113, 113, 0.55)',
      scale: spriteScale,
    });
    wLabel.position.set((minX + maxX) * 0.5, yFloor + 0.4, zWidthBar + 3.4 * spriteScale);
    group.add(wLabel);
  }

  // 4. DEPTH (Z) Graduated Dimension Bar along Right (+X)
  if (modelD > 0) {
    const dMinor: number[] = [];
    const dMajor: number[] = [
      // Main Depth bar
      xDepthBar, yFloor, minZ, xDepthBar, yFloor, maxZ,
      // Architectural end-cap ticks
      xDepthBar - 1.3, yFloor, minZ, xDepthBar + 1.5, yFloor, minZ,
      xDepthBar - 1.3, yFloor, maxZ, xDepthBar + 1.5, yFloor, maxZ,
      // Subtle 45-degree end slashes
      xDepthBar - 0.8, yFloor, minZ - 0.8, xDepthBar + 0.8, yFloor, minZ + 0.8,
      xDepthBar - 0.8, yFloor, maxZ - 0.8, xDepthBar + 0.8, yFloor, maxZ + 0.8,
    ];
    for (let dz = minorStep; dz < modelD - 0.01; dz += minorStep) {
      const zPos = minZ + dz;
      const isMajor = Math.abs(dz % majorStep) < 0.01;
      const isHalf = Math.abs((dz % majorStep) - majorStep * 0.5) < 0.01;
      if (isMajor) {
        dMajor.push(xDepthBar, yFloor, zPos, xDepthBar + 2.0, yFloor, zPos);
      } else {
        dMinor.push(xDepthBar, yFloor, zPos, xDepthBar + (isHalf ? 1.4 : 0.9), yFloor, zPos);
      }
    }
    addLineSegments(dMinor, 0x3b6ca8, 0.72);
    addLineSegments(dMajor, 0x60a5fa, 0.92);

    const dLabel = createRulerLabelSprite(formatAxisBadge('D', modelD), '#93c5fd', 23, {
      align: 'center',
      borderColor: 'rgba(96, 165, 250, 0.55)',
      scale: spriteScale,
    });
    dLabel.position.set(xDepthBar + 4.4 * spriteScale, yFloor + 0.4, (minZ + maxZ) * 0.5);
    group.add(dLabel);
  }
}

interface VoxelViewportProps {
  nodes: SceneNode[];
  activeNodeId: string;
  isolatedNodeId?: string | null;
  onToggleIsolateNode?: (id?: string) => void;
  onToggleMirror?: (axis: 'x' | 'y' | 'z') => void;
  palette: PaletteColor[];
  persona: WorkspacePersona;
  editTool: EditTool;
  brushAction?: 'add' | 'erase';
  selectionMode?: SelectionMode;
  selection?: VoxelSelection | null;
  onChangeSelection?: (sel: VoxelSelection | null) => void;
  activeStamp?: VoxelStamp | null;
  stampRotation?: number;
  sliceSettings?: SliceSettings;
  paintTool: PaintTool;
  activeColorIndex: number;
  terrainSettings: TerrainToolSettings;
  boxSettings: BoxToolSettings;
  sphereSettings: SphereToolSettings;
  paintSettings?: PaintBrushSettings;
  mirrorX: boolean;
  mirrorY: boolean;
  mirrorZ: boolean;
  renderSettings: RenderSettings;
  onUpdateRenderSettings?: (updates: Partial<RenderSettings>) => void;
  currentTime: number;
  isPlaying: boolean;
  stats?: { voxels: number; triangles: number };
  activeNode?: SceneNode;
  leftInsetPx?: number;
  rightInsetPx?: number;
  isPlayMode?: boolean;
  onExitPlayMode?: () => void;
  onModifyNodeVoxels: (
    nodeId: string,
    newVoxels: Uint8Array,
    description: string,
    newSize?: [number, number, number],
    newPivot?: [number, number, number],
    options?: { dirtyChunks?: string[]; delta?: VoxelDelta; strokeId?: string }
  ) => void;
  onSelectColor: (colorIndex: number) => void;
  onStatsChange: (stats: { voxels: number; triangles: number }) => void;
  onSelectNode?: (nodeId: string) => void;
  onUpdateNodeTransform?: (
    nodeId: string,
    position: [number, number, number],
    rotation: [number, number, number],
    pivot?: [number, number, number]
  ) => void;
  onFitPartBounds?: (nodeId?: string) => void;
  onAutoPivotToOrigin?: (nodeId?: string, mode?: 'center' | 'bottom' | 'top' | 'origin') => void;
  clips?: AnimationClip[];
  turntableConfig?: TurntableExportConfig;
  onionSkinEnabled?: boolean;
  ptResetNonce?: number;
  onPathTracerStatus?: (status: PathTracerStatus) => void;
  onTogglePlay?: () => void;
  onRegisterSnapshotHandler?: (
    fn: (
      transparent: boolean,
      onProgress?: (
        progress: Omit<SnapshotRenderProgress, 'active' | 'transparent' | 'done'>
      ) => void,
      options?: SnapshotCaptureOptions
    ) => Promise<Blob | string | null>
  ) => void;
  onRegisterSpriteSheetHandler?: (fn: (options: SpriteSheetExportOptions) => SpriteSheetExportResult | null) => void;
  onRegisterTurntableHandler?: (
    fn: (
      config: TurntableExportConfig,
      onProgress?: (progress: { currentFrame: number; totalFrames: number; percent: number }) => void
    ) => Promise<Blob | null>
  ) => void;
  // CAM-1 & CAM-2: 3D Camera Path & Movie Export
  cameraPath?: CameraPath;
  cameraTime?: number;
  isCameraPlaying?: boolean;
  isCameraPreview?: boolean;
  onExitCameraPreview?: () => void;
  selectedCameraWaypointId?: string | null;
  selectedCameraHandle?: 'position' | 'target';
  onSelectCameraWaypoint?: (id: string | null, handle?: 'position' | 'target') => void;
  onUpdateCameraWaypoint?: (
    id: string,
    updates: Partial<Pick<CameraWaypoint, 'position' | 'target'>>
  ) => void;
  onRegisterCameraHelperApi?: (api: {
    getCurrentView: () => {
      position: [number, number, number];
      target: [number, number, number];
      fov: number;
    };
    jumpToPose: (
      position: [number, number, number],
      target: [number, number, number],
      fov?: number
    ) => void;
    smoothFlyToPose: (
      position: [number, number, number],
      target: [number, number, number],
      fov?: number
    ) => void;
    getSceneBounds: () => { center: [number, number, number]; radius: number };
  }) => void;
  onRegisterCameraExportHandler?: (
    fn: (
      path: CameraPath,
      config: CameraExportConfig,
      onProgress: (progress: CameraExportProgress) => void,
      abortSignal: { aborted: boolean },
      directorProject?: DirectorProject
    ) => Promise<{ blob: Blob; ext: 'mp4' | 'webm' | 'gif' } | null>
  ) => void;
  // DIR-1: Multi-Camera Director
  director?: DirectorProject;
  // WORLD-1: Large-World & City Builder snapping + tile grid
  worldSettings?: WorldBuilderSettings;
  // PRES-1: Lighttracer-Style Fullscreen Showcase & Presentation Mode
  isShowcaseMode?: boolean;
  showcaseAutoOrbit?: boolean;
  showcaseOrbitSpeed?: number;
  onShowcaseUserInteract?: () => void;
  // MOD-1: 2D Blueprint / Reference Image Overlay
  blueprints?: BlueprintOverlaySettings;
  // FX-1: GPU-Instanced Voxel Particle Emitters
  particleEmitters?: VoxelParticleEmitter[];
  selectedEmitterId?: string | null;
  onSelectEmitter?: (id: string | null) => void;
  particleGizmoMode?: ParticleGizmoMode;
  onChangeParticleGizmoMode?: (mode: ParticleGizmoMode) => void;
  onUpdateParticleEmitter?: (id: string, patch: Partial<VoxelParticleEmitter>) => void;
  // Interactive Renderer Focus / Tilt-Shift ("X" Target)
  isPickingFocus?: boolean;
  onTogglePickFocus?: (active: boolean) => void;
  isPickingColor?: boolean;
  onTogglePickColor?: (active: boolean) => void;
  // Disable editor WASD/hotkey camera movement while modals or overlays are open
  disableKeyboardNav?: boolean;
}

const DEFAULT_PAINT_SETTINGS: PaintBrushSettings = {
  radius: 1,
  noiseEnabled: false,
  noisePalette: [],
  density: 100,
  jitter: 0,
};

const DEFAULT_SLICE_SETTINGS: SliceSettings = {
  axis: 'off',
  layer: 0,
};

export const VoxelViewport: React.FC<VoxelViewportProps> = ({
  nodes,
  activeNodeId,
  isolatedNodeId,
  onToggleIsolateNode,
  onToggleMirror,
  palette,
  persona,
  editTool,
  brushAction = 'add',
  selectionMode = 'box',
  selection = null,
  onChangeSelection,
  activeStamp = null,
  stampRotation = 0,
  sliceSettings = DEFAULT_SLICE_SETTINGS,
  paintTool,
  activeColorIndex,
  terrainSettings,
  boxSettings,
  sphereSettings,
  paintSettings = DEFAULT_PAINT_SETTINGS,
  mirrorX,
  mirrorY,
  mirrorZ,
  renderSettings,
  onUpdateRenderSettings,
  currentTime,
  isPlaying,
  stats,
  leftInsetPx = 256,
  rightInsetPx = 328,
  isPlayMode = false,
  onExitPlayMode,
  onModifyNodeVoxels,
  onSelectColor,
  onStatsChange,
  onSelectNode,
  onUpdateNodeTransform,
  onFitPartBounds,
  onAutoPivotToOrigin,
  clips = [],
  turntableConfig,
  onionSkinEnabled = false,
  ptResetNonce = 0,
  onPathTracerStatus,
  onTogglePlay,
  onRegisterSnapshotHandler,
  onRegisterSpriteSheetHandler,
  onRegisterTurntableHandler,
  cameraPath,
  cameraTime = 0,
  isCameraPlaying = false,
  isCameraPreview = false,
  onExitCameraPreview,
  selectedCameraWaypointId = null,
  selectedCameraHandle = 'position',
  onSelectCameraWaypoint,
  onUpdateCameraWaypoint,
  onRegisterCameraHelperApi,
  onRegisterCameraExportHandler,
  director,
  worldSettings = DEFAULT_WORLD_BUILDER_SETTINGS,
  isShowcaseMode = false,
  showcaseAutoOrbit = false,
  showcaseOrbitSpeed = 0.35,
  onShowcaseUserInteract,
  blueprints = DEFAULT_BLUEPRINT_SETTINGS,
  particleEmitters = [],
  selectedEmitterId = null,
  onSelectEmitter,
  particleGizmoMode = 'translate',
  onChangeParticleGizmoMode,
  onUpdateParticleEmitter,
  isPickingFocus = false,
  onTogglePickFocus,
  isPickingColor = false,
  onTogglePickColor,
  disableKeyboardNav = false,
}) => {
  const outerStageRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coordDisplayWrapRef = useRef<HTMLSpanElement | null>(null);
  const coordDisplayTextRef = useRef<HTMLSpanElement | null>(null);
  const gizmoReadoutWrapRef = useRef<HTMLSpanElement | null>(null);
  const gizmoReadoutTextRef = useRef<HTMLSpanElement | null>(null);
  const lastCoordKeyRef = useRef<string>('');

  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'pivot'>('translate');
  const [gizmoSpace, setGizmoSpace] = useState<'local' | 'world'>('local');
  const [showGizmo, setShowGizmo] = useState(true);
  const [isDraggingImageDrop, setIsDraggingImageDrop] = useState(false);
  const [viewportPxSize, setViewportPxSize] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });
  const [isDraggingFocusX, setIsDraggingFocusX] = useState(false);
  const [webglContextLost, setWebglContextLost] = useState(false);
  const [showHintBar, setShowHintBar] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('voxelbench_viewport_hints_v1');
      if (saved === '0') return false;
    } catch {
      // ignore
    }
    return true;
  });
  const adaptiveDprScaleRef = useRef<number>(1.0);
  const emaFrameMsRef = useRef<number>(16.6);
  const slowFrameStreakRef = useRef<number>(0);
  const fastFrameStreakRef = useRef<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem('voxelbench_viewport_hints_v1', showHintBar ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showHintBar]);

  // Track exact container pixel dimensions for pixel-accurate Focus / Tilt-Shift SVG guide alignment
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncSize = () => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      setViewportPxSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cancel Focus X or Model Color Pipette mode cleanly with Escape
  useEffect(() => {
    if (!isPickingFocus && !isPickingColor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isPickingColor) onTogglePickColor?.(false);
        if (isPickingFocus) onTogglePickFocus?.(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPickingFocus, onTogglePickFocus, isPickingColor, onTogglePickColor]);

  // DOM refs for zero-rerender 60fps floating Color Pipette swatch loupe
  const pipetteTipRef = useRef<HTMLDivElement | null>(null);
  const pipetteSwatchRef = useRef<HTMLDivElement | null>(null);
  const pipetteHexRef = useRef<HTMLSpanElement | null>(null);
  const pipetteMetaRef = useRef<HTMLSpanElement | null>(null);

  const updatePipettePreview = useCallback(
    (clientX: number, clientY: number, colorIdx: number | null) => {
      const tip = pipetteTipRef.current;
      if (!tip) return;
      if (colorIdx === null || colorIdx <= 0) {
        tip.style.display = 'none';
        return;
      }
      const pal = paletteRef.current[colorIdx];
      if (!pal) {
        tip.style.display = 'none';
        return;
      }
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) {
        tip.style.display = 'none';
        return;
      }
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const placeLeft = localX > rect.width - 170;
      const placeAbove = localY > rect.height - 64;
      const x = placeLeft ? Math.max(8, localX - 156) : Math.min(rect.width - 156, localX + 16);
      const y = placeAbove ? Math.max(8, localY - 46) : Math.min(rect.height - 46, localY + 16);
      tip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      tip.style.display = 'flex';
      if (pipetteSwatchRef.current) {
        pipetteSwatchRef.current.style.backgroundColor = pal.hex;
      }
      if (pipetteHexRef.current) {
        pipetteHexRef.current.textContent = pal.hex.toUpperCase();
      }
      if (pipetteMetaRef.current) {
        const mType = resolveMaterialType(pal);
        const mLabel = mType === 'diffuse' ? 'Matte' : mType.charAt(0).toUpperCase() + mType.slice(1);
        pipetteMetaRef.current.textContent = `#${colorIdx} · ${mLabel}`;
      }
    },
    []
  );

  // Hide pipette preview & adjust OrbitControls left-button when entering/leaving Color Pick mode
  useEffect(() => {
    if (!isPickingColor && !(persona === 'paint' && paintTool === 'eyedropper')) {
      updatePipettePreview(0, 0, null);
    }
    if (orbitControlsRef.current && !isPlayMode) {
      orbitControlsRef.current.mouseButtons.LEFT =
        persona === 'render' && !isPickingColor
          ? THREE.MOUSE.ROTATE
          : (null as unknown as THREE.MOUSE);
    }
  }, [isPickingColor, persona, paintTool, isPlayMode, updatePipettePreview]);

  const currentActiveNode = useMemo(
    () => nodes.find(n => n.id === activeNodeId) || null,
    [nodes, activeNodeId]
  );

  const activeTrimMeta = useMemo(() => {
    if (!currentActiveNode || currentActiveNode.isController || currentActiveNode.voxels.length === 0) return null;
    const occ = computeOccupiedVoxelBounds(currentActiveNode.voxels, currentActiveNode.size);
    if (!occ) return null;
    const hasPadding =
      occ.width < currentActiveNode.size[0] ||
      occ.height < currentActiveNode.size[1] ||
      occ.depth < currentActiveNode.size[2];
    return {
      hasPadding,
      occLabel: `${occ.width}×${occ.height}×${occ.depth}`,
      gridLabel: `${currentActiveNode.size[0]}×${currentActiveNode.size[1]}×${currentActiveNode.size[2]}`,
    };
  }, [
    currentActiveNode?.id,
    currentActiveNode?.voxels,
    currentActiveNode?.voxelVersion,
    currentActiveNode?.size,
    currentActiveNode?.isController,
  ]);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | THREE.OrthographicCamera | null>(null);
  const perspCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const orthoFrustumHeightRef = useRef<number>(60);
  const activeProjectionRef = useRef<CameraProjectionMode>('perspective');
  const savedModeCamerasRef = useRef<
    Partial<
      Record<
        CameraProjectionMode,
        {
          position: THREE.Vector3;
          target: THREE.Vector3;
          orthoFrustumHeight?: number;
          orthoZoom?: number;
        }
      >
    >
  >({});
  const isoCornerIndexRef = useRef<number>(0);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const renderPassRef = useRef<RenderPass | null>(null);
  const bokehPassRef = useRef<BokehPass | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const focusPassRef = useRef<ShaderPass | null>(null);
  const onionPrevGroupRef = useRef<THREE.Group | null>(null);
  const onionNextGroupRef = useRef<THREE.Group | null>(null);
  const onionPrevMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const onionNextMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const orbitControlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const tcHelperRef = useRef<THREE.Object3D | null>(null);
  const isGizmoDraggingRef = useRef(false);
  const viewCubeRef = useRef<HTMLDivElement | null>(null);

  const onUpdateNodeTransformRef = useRef(onUpdateNodeTransform);
  onUpdateNodeTransformRef.current = onUpdateNodeTransform;

  const onUpdateRenderSettingsRef = useRef(onUpdateRenderSettings);
  onUpdateRenderSettingsRef.current = onUpdateRenderSettings;

  const isolatedNodeIdSnapRef = useRef(isolatedNodeId);
  isolatedNodeIdSnapRef.current = isolatedNodeId;

  const clipsRef = useRef<AnimationClip[]>(clips);
  clipsRef.current = clips;

  const turntableConfigRef = useRef<TurntableExportConfig | undefined>(turntableConfig);
  turntableConfigRef.current = turntableConfig;

  // CAM-1 & CAM-2 refs
  const cameraOverlaySceneRef = useRef<THREE.Scene | null>(null);
  const cameraPathGroupRef = useRef<THREE.Group | null>(null);
  const cameraFrustumGroupRef = useRef<THREE.Group | null>(null);
  const cameraHandleMeshesRef = useRef<THREE.Object3D[]>([]);
  const cameraGizmoProxyRef = useRef<THREE.Group | null>(null);
  const isCameraExportingRef = useRef<boolean>(false);
  const savedPrePreviewCamRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    fov: number;
  } | null>(null);

  const cameraPathRef = useRef<CameraPath | undefined>(cameraPath);
  cameraPathRef.current = cameraPath;
  const cameraTimeRef = useRef<number>(cameraTime);
  cameraTimeRef.current = cameraTime;
  const isCameraPlayingRef = useRef<boolean>(isCameraPlaying);
  isCameraPlayingRef.current = isCameraPlaying;
  const isCameraPreviewRef = useRef<boolean>(isCameraPreview);
  isCameraPreviewRef.current = isCameraPreview;
  const selectedCameraWaypointIdRef = useRef<string | null>(selectedCameraWaypointId);
  selectedCameraWaypointIdRef.current = selectedCameraWaypointId;
  const onSelectCameraWaypointRef = useRef(onSelectCameraWaypoint);
  onSelectCameraWaypointRef.current = onSelectCameraWaypoint;
  const onUpdateCameraWaypointRef = useRef(onUpdateCameraWaypoint);
  onUpdateCameraWaypointRef.current = onUpdateCameraWaypoint;
  const directorRef = useRef<DirectorProject | undefined>(director);
  directorRef.current = director;
  const directorFadeOverlayRef = useRef<HTMLDivElement | null>(null);

  // Lighting & Ground refs
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const gridHelperRef = useRef<THREE.Mesh | null>(null);
  const worldTileGridRef = useRef<THREE.LineSegments | null>(null);
  const worldSettingsRef = useRef<WorldBuilderSettings>(worldSettings);
  worldSettingsRef.current = worldSettings;
  const scaleRulerGroupRef = useRef<THREE.Group | null>(null);
  const scaleRulerKeyRef = useRef<string>('');
  const groundShadowMeshRef = useRef<THREE.Mesh | null>(null);
  const studioFloorMeshRef = useRef<THREE.Mesh | null>(null);
  const studioFloorAlphaTexRef = useRef<THREE.CanvasTexture | null>(null);
  const studioPedestalGroupRef = useRef<THREE.Group | null>(null);
  const studioPedestalKeyRef = useRef<string>('');
  const studioEnvMapCacheRef = useRef<Map<StudioHdriPreset, THREE.Texture>>(new Map());
  const defaultRoomEnvTexRef = useRef<THREE.Texture | null>(null);
  const sceneBoundsRadiusRef = useRef<number>(28);
  const pedestalCenterRef = useRef<[number, number]>([0, 0]);

  // PRES-1 Showcase refs (smooth bookmark fly-to + auto-orbit turntable)
  const isShowcaseModeRef = useRef<boolean>(isShowcaseMode);
  isShowcaseModeRef.current = isShowcaseMode;
  const showcaseAutoOrbitRef = useRef<boolean>(showcaseAutoOrbit);
  showcaseAutoOrbitRef.current = showcaseAutoOrbit;
  const showcaseOrbitSpeedRef = useRef<number>(showcaseOrbitSpeed);
  showcaseOrbitSpeedRef.current = showcaseOrbitSpeed;
  const onShowcaseUserInteractRef = useRef(onShowcaseUserInteract);
  onShowcaseUserInteractRef.current = onShowcaseUserInteract;
  const flyToAnimRef = useRef<{
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
    targetFov: number | null;
    active: boolean;
  }>({
    targetPos: new THREE.Vector3(),
    targetLook: new THREE.Vector3(),
    targetFov: null,
    active: false,
  });
  const viewSnapAnimRef = useRef<{
    active: boolean;
    face: ViewCubeFace | null;
    elapsed: number;
    duration: number;
    startDir: THREE.Vector3;
    targetDir: THREE.Vector3;
    target: THREE.Vector3;
    dist: number;
    tmpDir: THREE.Vector3;
    tmpAxis: THREE.Vector3;
    tmpQuat: THREE.Quaternion;
  }>({
    active: false,
    face: null,
    elapsed: 0,
    duration: 0.28,
    startDir: new THREE.Vector3(0, 0, 1),
    targetDir: new THREE.Vector3(0, 0, 1),
    target: new THREE.Vector3(),
    dist: 30,
    tmpDir: new THREE.Vector3(),
    tmpAxis: new THREE.Vector3(),
    tmpQuat: new THREE.Quaternion(),
  });

  // Backdrop Canvas/Image Texture caches
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasTexRef = useRef<THREE.CanvasTexture | null>(null);
  const bgImageTexRef = useRef<THREE.Texture | null>(null);
  const bgImageUrlRef = useRef<string | null>(null);
  const bgImageElRef = useRef<HTMLImageElement | null>(null);
  const bgTexVersionRef = useRef<number>(0);

  // Per-node shared PBR materials + 32x32x32 incremental chunk mesh maps
  const nodeRenderStatesRef = useRef<
    Map<
      string,
      {
        opaqueMat: THREE.MeshStandardMaterial;
        fluidMat: THREE.MeshPhysicalMaterial;
        chunks: Map<
          string,
          {
            opaque: THREE.Mesh | null;
            fluid: THREE.Mesh | null;
            voxelCount: number;
            triangleCount: number;
          }
        >;
        lastVoxelsRef: Uint8Array | null;
        lastVoxelVersion: number;
        lastSizeKey: string;
        lastPivotKey: string;
        lastSliceKey: string;
        lastMeshingMode: string;
        lastPaletteRef: PaletteColor[] | null;
        totalVoxels: number;
        totalTriangles: number;
      }
    >
  >(new Map());
  const nodeGroupsRef = useRef<Map<string, THREE.Group>>(new Map());

  // 3D Voxel Cursor & Mirror Indicators
  const cursorGroupRef = useRef<THREE.Group | null>(null);
  const cursorPreviewMeshRef = useRef<THREE.Mesh | null>(null);
  const cursorWireMeshRef = useRef<THREE.LineSegments | null>(null);
  const eraseTargetGroupRef = useRef<THREE.Group | null>(null);
  const eraseTargetMeshRef = useRef<THREE.Mesh | null>(null);
  const eraseTargetWireRef = useRef<THREE.LineSegments | null>(null);
  const lastHoverPointerRef = useRef<{ x: number; y: number } | null>(null);
  const multiPreviewMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const multiPreviewGhostMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const multiPreviewSolidMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const selectionMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const selectionBoundsRef = useRef<THREE.LineSegments | null>(null);
  const mirrorCursorGroupRef = useRef<THREE.Group | null>(null);
  const mirrorPlaneMeshRef = useRef<THREE.Mesh | null>(null);
  const slicePlaneMeshRef = useRef<THREE.Mesh | null>(null);
  const blueprintGroupRef = useRef<THREE.Group | null>(null);
  const particleSystemRef = useRef<VoxelParticleSystem | null>(null);
  const particleOverlaySceneRef = useRef<THREE.Scene | null>(null);
  const particleGizmoProxyRef = useRef<THREE.Group | null>(null);
  const particleEmittersRef = useRef<VoxelParticleEmitter[]>(particleEmitters);
  particleEmittersRef.current = particleEmitters;
  const selectedEmitterIdRef = useRef<string | null>(selectedEmitterId);
  selectedEmitterIdRef.current = selectedEmitterId;
  const onSelectEmitterRef = useRef(onSelectEmitter);
  onSelectEmitterRef.current = onSelectEmitter;
  const onChangeParticleGizmoModeRef = useRef(onChangeParticleGizmoMode);
  onChangeParticleGizmoModeRef.current = onChangeParticleGizmoMode;
  const onUpdateParticleEmitterRef = useRef(onUpdateParticleEmitter);
  onUpdateParticleEmitterRef.current = onUpdateParticleEmitter;
  const blueprintEntriesRef = useRef<
    Record<
      BlueprintPlaneId,
      {
        mesh: THREE.Mesh;
        mat: THREE.MeshBasicMaterial;
        geo: THREE.PlaneGeometry;
        url: string | null;
        tex: THREE.Texture | null;
        aspect: number;
      }
    > | null
  >(null);

  const boundingBoxRef = useRef<THREE.LineSegments | null>(null);
  const pivotMarkerRef = useRef<THREE.Group | null>(null);
  const pivotProxyRef = useRef<THREE.Group | null>(null);

  // Interaction state
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [isPlayFlying, setIsPlayFlying] = useState(false);
  const isPlayFlyingRef = useRef(false);
  isPlayFlyingRef.current = isPlayFlying;

  const isDraggingRef = useRef(false);
  const isDrawingRef = useRef(false);
  const paintStrokeIdRef = useRef<string | null>(null);
  const paintedKeysInStrokeRef = useRef<Set<string>>(new Set());
  const lastPaintSoundTimeRef = useRef(0);
  const isTerrainSculptingRef = useRef(false);
  const terrainStrokeIdRef = useRef<string | null>(null);
  const terrainStrokeNodeIdRef = useRef<string | null>(null);
  const terrainStrokeModeRef = useRef<TerrainToolSettings['mode']>('raise');
  const terrainFlattenTargetYRef = useRef<number | null>(null);
  const lastTerrainDabXZRef = useRef<{ x: number; z: number } | null>(null);
  const lastTerrainSoundTimeRef = useRef(0);
  const dragStartCoordRef = useRef<VoxelCoord | null>(null);
  const shapeDragRef = useRef<{
    active: boolean;
    tool: 'box' | 'sphere';
    shape: 'box' | 'rectangle' | 'sphere' | 'circle';
    phase: 'base' | 'height';
    nodeId: string;
    carve: boolean;
    hollow: boolean;
    freeHeight: boolean;
    anchor: VoxelCoord;
    normal: [number, number, number];
    p0: VoxelCoord;
    p1: VoxelCoord;
    baseMin: VoxelCoord;
    baseMax: VoxelCoord;
  } | null>(null);
  const [shapeDragHud, setShapeDragHud] = useState<{
    label: string;
    hint: string;
    carve: boolean;
  } | null>(null);
  const lastShapeHudKeyRef = useRef<string>('');
  const currentHoverCoordRef = useRef<{
    nodeId: string;
    placeCoord: VoxelCoord;
    hitCoord: VoxelCoord;
    normal: [number, number, number];
  } | null>(null);

  // Minecraft-style 6-voxel Play Mode physics refs
  const keysPressedRef = useRef<{ [key: string]: boolean }>({});
  const playPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 22));
  const playVelYRef = useRef(0);
  const playOnGroundRef = useRef(true);
  const playYawRef = useRef(0);
  const playPitchRef = useRef(0.08);
  const playWalkPhaseRef = useRef(0);
  const playStepVisualOffsetRef = useRef(0);
  const lastSpacePressTimeRef = useRef(0);
  const playSolidCellsRef = useRef<Set<string>>(new Set());
  const savedEditorCameraRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    up: THREE.Vector3;
    projection: CameraProjectionMode;
    orthoZoom: number;
    orthoFrustumHeight: number;
  } | null>(null);

  const handlePointerMoveRef = useRef<((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => void) | null>(null);
  const handlePointerDownRef = useRef<((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => void) | null>(null);
  const handlePointerUpRef = useRef<((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => void) | null>(null);
  const handlePointerLeaveRef = useRef<(() => void) | null>(null);

  // Editor WASD + Q/E camera navigation refs (pre-allocated for zero per-frame GC)
  const disableKeyboardNavRef = useRef(disableKeyboardNav);
  disableKeyboardNavRef.current = disableKeyboardNav;
  const lastPointerPosRef = useRef<{ x: number; y: number; inside: boolean }>({ x: 0, y: 0, inside: false });
  const lastWasdHoverRefreshRef = useRef<number>(0);
  const wasdVelocityRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const wasdForwardRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const wasdRightRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const wasdMoveDirRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const wasdDeltaRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const wasdWorldUpRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 1, 0));

  useEffect(() => {
    if (disableKeyboardNav) {
      keysPressedRef.current = {};
      wasdVelocityRef.current.set(0, 0, 0);
    }
  }, [disableKeyboardNav]);

  const personaRef = useRef(persona);
  personaRef.current = persona;

  const isPlayModeRef = useRef(isPlayMode);
  isPlayModeRef.current = isPlayMode;

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const activeNodeIdRef = useRef(activeNodeId);
  activeNodeIdRef.current = activeNodeId;

  const activeColorIndexRef = useRef(activeColorIndex);
  activeColorIndexRef.current = activeColorIndex;

  const isolatedNodeIdRef = useRef(isolatedNodeId);
  isolatedNodeIdRef.current = isolatedNodeId;

  const renderSettingsRef = useRef(renderSettings);
  renderSettingsRef.current = renderSettings;

  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const onPathTracerStatusRef = useRef(onPathTracerStatus);
  onPathTracerStatusRef.current = onPathTracerStatus;

  const pathTracerRef = useRef<VoxelPathTracer | null>(null);
  const ptLastCamHashRef = useRef<string>('');
  const ptLastTransformHashRef = useRef<string>('');
  const ptLastSettingsHashRef = useRef<string>('');
  const ptLastInteractTimeRef = useRef<number>(0);
  const ptOrbitDraggingRef = useRef<boolean>(false);
  const ptWheelUntilRef = useRef<number>(0);
  const ptWasActiveRef = useRef<boolean>(false);
  const ptLastReportedSamplesRef = useRef<number>(-1);
  const ptResetNonceRef = useRef<number>(ptResetNonce);

  const leftInsetRef = useRef(leftInsetPx);
  leftInsetRef.current = leftInsetPx;

  const rightInsetRef = useRef(rightInsetPx);
  rightInsetRef.current = rightInsetPx;

  const currentViewShiftXRef = useRef((leftInsetPx - rightInsetPx) / 2);

  const prevNodeIdsRef = useRef<string>('');
  const isPointerLockedRef = useRef(false);
  const isSoftwareGlRef = useRef(false);
  const fluidTimeRef = useRef(0);

  const applyBackdropToScene = useCallback((targetW: number, targetH: number, forceRenderBackdrop = false) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const rs = renderSettingsRef.current;
    const useRenderBackdrop = forceRenderBackdrop || personaRef.current === 'render';
    const mode = useRenderBackdrop ? (rs.backdropMode || 'solid') : (rs.editorBgMode || 'gradient');
    const c1 = useRenderBackdrop ? (rs.backdropColor || '#111317') : (rs.editorBgColor || '#06070a');
    const c2 = useRenderBackdrop ? (rs.backdropColor2 || '#232834') : (rs.editorBgColor2 || '#181e28');
    const gradStyle = useRenderBackdrop
      ? (rs.backdropGradientStyle || 'vertical')
      : (rs.editorBgGradientStyle || 'vertical');
    const w = Math.max(1, targetW);
    const h = Math.max(1, targetH);

    if (mode === 'solid') {
      scene.background = new THREE.Color(c1);
      return;
    }

    const ensureBgCanvas = (cw: number, ch: number) => {
      if (!bgCanvasRef.current) {
        bgCanvasRef.current = document.createElement('canvas');
      }
      const sizeChanged = bgCanvasRef.current.width !== cw || bgCanvasRef.current.height !== ch;
      if (sizeChanged) {
        bgCanvasRef.current.width = cw;
        bgCanvasRef.current.height = ch;
        // Recreate CanvasTexture when dimensions change so WebGL2 immutable storage never mismatches
        if (bgCanvasTexRef.current) {
          bgCanvasTexRef.current.dispose();
          bgCanvasTexRef.current = null;
        }
      }
      if (!bgCanvasTexRef.current) {
        const tex = new THREE.CanvasTexture(bgCanvasRef.current);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        bgCanvasTexRef.current = tex;
      }
      return { canvas: bgCanvasRef.current, tex: bgCanvasTexRef.current };
    };

    if (mode === 'gradient') {
      const aspect = w / h;
      const cw = aspect >= 1 ? 512 : Math.max(180, Math.round(512 * aspect));
      const ch = aspect >= 1 ? Math.max(180, Math.round(512 / aspect)) : 512;
      const { canvas, tex } = ensureBgCanvas(cw, ch);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        let grad: CanvasGradient;
        if (gradStyle === 'radial') {
          const cx = cw * 0.5;
          const cy = ch * 0.48;
          const radius = Math.hypot(cw, ch) * 0.56;
          grad = ctx.createRadialGradient(cx, cy, Math.min(cw, ch) * 0.04, cx, cy, radius);
          grad.addColorStop(0, c2);
          grad.addColorStop(1, c1);
        } else {
          grad = ctx.createLinearGradient(0, 0, 0, ch);
          grad.addColorStop(0, c1);
          grad.addColorStop(1, c2);
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cw, ch);
        tex.repeat.set(1, 1);
        tex.offset.set(0, 0);
        tex.needsUpdate = true;
      }
      scene.background = tex;
      return;
    }

    if (mode === 'sky') {
      const atmo = evaluateAtmosphereState(rs);
      const aspect = w / h;
      const cw = aspect >= 1 ? 512 : Math.max(180, Math.round(512 * aspect));
      const ch = aspect >= 1 ? Math.max(180, Math.round(512 / aspect)) : 512;
      const { canvas, tex } = ensureBgCanvas(cw, ch);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 0, ch);
        grad.addColorStop(0, atmo.zenithHex);
        grad.addColorStop(0.58, atmo.horizonHex);
        grad.addColorStop(1, atmo.groundHex);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cw, ch);

        // Subtle starfield preview for PBR mode at night
        if (atmo.nightFactor > 0.2) {
          ctx.fillStyle = `rgba(220, 236, 255, ${(atmo.nightFactor * 0.72).toFixed(2)})`;
          for (let i = 0; i < 64; i++) {
            const sx = ((Math.sin(i * 127.1 + 31.7) * 43758.5453) % 1 + 1) % 1;
            const sy = (((Math.sin(i * 269.5 + 18.3) * 28461.1234) % 1 + 1) % 1) * 0.52;
            const r = i % 5 === 0 ? 1.3 : 0.8;
            ctx.beginPath();
            ctx.arc(sx * cw, sy * ch, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        tex.repeat.set(1, 1);
        tex.offset.set(0, 0);
        tex.needsUpdate = true;
      }
      scene.background = tex;
      return;
    }

    if (mode === 'image') {
      const imgUrl = rs.backdropImage;
      if (!imgUrl) {
        scene.background = new THREE.Color(rs.backdropColor || '#111317');
        return;
      }

      const applyLoadedImage = (img: HTMLImageElement, targetViewW: number, targetViewH: number) => {
        const fit = rs.backdropImageFit || 'cover';
        const viewAspect = targetViewW / Math.max(1, targetViewH);
        const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        // Bake both 'cover' and 'contain' cleanly onto bgCanvas so PBR & GI Path Tracer match 1:1
        const maxDim = 1440;
        const cw = viewAspect >= 1 ? maxDim : Math.max(360, Math.round(maxDim * viewAspect));
        const ch = viewAspect >= 1 ? Math.max(360, Math.round(maxDim / viewAspect)) : maxDim;
        const { canvas, tex } = ensureBgCanvas(cw, ch);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = rs.backdropColor || '#111317';
          ctx.fillRect(0, 0, cw, ch);
          let drawW = cw;
          let drawH = ch;
          if (fit === 'cover') {
            if (viewAspect > imgAspect) {
              drawW = cw;
              drawH = cw / imgAspect;
            } else {
              drawH = ch;
              drawW = ch * imgAspect;
            }
          } else {
            if (viewAspect > imgAspect) {
              drawH = ch;
              drawW = ch * imgAspect;
            } else {
              drawW = cw;
              drawH = cw / imgAspect;
            }
          }
          ctx.drawImage(img, (cw - drawW) / 2, (ch - drawH) / 2, drawW, drawH);
          tex.repeat.set(1, 1);
          tex.offset.set(0, 0);
          tex.needsUpdate = true;
        }
        scene.background = tex;
        bgTexVersionRef.current += 1;
      };

      if (bgImageUrlRef.current === imgUrl && bgImageElRef.current?.complete) {
        applyLoadedImage(bgImageElRef.current, w, h);
      } else {
        bgImageUrlRef.current = imgUrl;
        const img = new Image();
        img.onload = () => {
          if (bgImageUrlRef.current !== imgUrl) return;
          bgImageElRef.current = img;
          const curW = containerRef.current?.clientWidth || w;
          const curH = containerRef.current?.clientHeight || h;
          applyLoadedImage(img, curW, curH);
        };
        img.src = imgUrl;
      }
    }
  }, []);

  // 1. Initial Scene, Shadows, RoomEnvironment IBL & Selective Bloom Setup
  useEffect(() => {
    if (!containerRef.current) return;

    const glProbe = document.createElement('canvas').getContext('webgl2');
    if (glProbe) {
      const ext = glProbe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : glProbe.RENDERER;
      const gpu = String(glProbe.getParameter(param));
      glProbe.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGlRef.current = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(renderSettings.backdropColor || '#111317');
    sceneRef.current = scene;

    const width = Math.max(1, containerRef.current.clientWidth);
    const height = Math.max(1, containerRef.current.clientHeight);
    const initAspect = width / height;

    const camera = new THREE.PerspectiveCamera(renderSettings.fov || 45, initAspect, 0.1, 2400);
    camera.position.set(38, 28, 48);
    perspCameraRef.current = camera;

    const initHalfH = orthoFrustumHeightRef.current * 0.5;
    const initHalfW = initHalfH * initAspect;
    const orthoCamera = new THREE.OrthographicCamera(
      -initHalfW,
      initHalfW,
      initHalfH,
      -initHalfH,
      -2400,
      2400
    );
    orthoCamera.position.copy(camera.position);
    orthoCameraRef.current = orthoCamera;

    cameraRef.current = camera;
    activeProjectionRef.current = 'perspective';

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGlRef.current,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(isSoftwareGlRef.current ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGlRef.current;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    rendererRef.current = renderer;
    containerRef.current.appendChild(renderer.domElement);
    canvasRef.current = renderer.domElement;

    const handleWebGLContextLost = (e: Event) => {
      e.preventDefault();
      setWebglContextLost(true);
    };
    const handleWebGLContextRestored = () => {
      setWebglContextLost(false);
      adaptiveDprScaleRef.current = 1.0;
      renderer.setSize(
        Math.max(1, containerRef.current?.clientWidth || width),
        Math.max(1, containerRef.current?.clientHeight || height),
        false
      );
      if (sceneRef.current && cameraRef.current) {
        renderer.render(sceneRef.current, cameraRef.current);
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', handleWebGLContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleWebGLContextRestored, false);

    // Studio RoomEnvironment IBL for Metal, Glass & Water reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    defaultRoomEnvTexRef.current = envRT.texture;
    scene.environment = envRT.texture;
    (scene as any).environmentIntensity = renderSettings.envIntensity ?? 0.65;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Post-processing Depth of Field (Bokeh) & Selective HDR Bloom (hardware WebGL only)
    let composer: EffectComposer | null = null;
    if (!isSoftwareGlRef.current) {
      composer = new EffectComposer(renderer);
      composer.setSize(width, height);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);
      renderPassRef.current = renderPass;

      const bokehPass = new BokehPass(scene, camera, {
        focus: renderSettings.dofFocus ?? 48,
        aperture: (renderSettings.dofAperture ?? 0.25) * 0.0006,
        maxblur: 0.014,
      });
      bokehPass.enabled = Boolean(renderSettings.dofEnabled);
      composer.addPass(bokehPass);
      bokehPassRef.current = bokehPass;

      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        (renderSettings.bloomIntensity ?? 0.45) * 0.24,
        0.24,
        1.06 // Tight, crisp selective bloom only on true HDR emitters
      );
      bloomPass.enabled = Boolean(renderSettings.bloomGlow && (renderSettings.bloomIntensity ?? 0) > 0.005);
      composer.addPass(bloomPass);
      bloomPassRef.current = bloomPass;

      const focusPass = new ShaderPass(FOCUS_TILTSHIFT_SHADER);
      focusPass.uniforms.uInvResolution.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
      const initFMode = renderSettings.focusMode || 'off';
      focusPass.uniforms.uFocusMode.value =
        initFMode === 'circle' ? 1 : initFMode === 'box' ? 2 : initFMode === 'tiltshift' ? 3 : 0;
      const initFp = renderSettings.focusPoint || [0.5, 0.5];
      focusPass.uniforms.uFocusPoint.value.set(initFp[0], 1.0 - initFp[1]);
      focusPass.uniforms.uFocusSize.value = renderSettings.focusSize ?? 0.18;
      focusPass.uniforms.uFocusFeather.value = renderSettings.focusFeather ?? 0.22;
      focusPass.uniforms.uFocusBlur.value = renderSettings.focusBlur ?? 0.65;
      focusPass.uniforms.uFocusAngle.value = THREE.MathUtils.degToRad(renderSettings.focusAngle ?? 0);
      focusPass.uniforms.uFocusAspect.value = renderSettings.focusAspect ?? 1.35;
      focusPass.enabled = initFMode !== 'off';
      composer.addPass(focusPass);
      focusPassRef.current = focusPass;

      const outputPass = new OutputPass();
      composer.addPass(outputPass);
      composerRef.current = composer;
    }

    // Onion Skinning Ghost Groups & Materials (VE-1)
    onionPrevGroupRef.current = new THREE.Group();
    onionNextGroupRef.current = new THREE.Group();
    onionPrevMatRef.current = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    onionNextMatRef.current = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Native pointer event listeners on canvas
    const onCanvasPointerMove = (e: PointerEvent) => {
      lastPointerPosRef.current.x = e.clientX;
      lastPointerPosRef.current.y = e.clientY;
      lastPointerPosRef.current.inside = true;
      handlePointerMoveRef.current?.(e);
    };
    const onCanvasPointerDown = (e: PointerEvent) => {
      lastPointerPosRef.current.x = e.clientX;
      lastPointerPosRef.current.y = e.clientY;
      lastPointerPosRef.current.inside = true;
      handlePointerDownRef.current?.(e);
    };
    const onCanvasPointerUp = (e: PointerEvent) => handlePointerUpRef.current?.(e);
    const onCanvasPointerLeave = () => {
      lastPointerPosRef.current.inside = false;
      handlePointerLeaveRef.current?.();
    };

    const onCanvasMouseDown = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };
    const onCanvasAuxClick = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };

    const canvas = renderer.domElement;
    canvas.addEventListener('pointermove', onCanvasPointerMove);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    canvas.addEventListener('pointerup', onCanvasPointerUp);
    canvas.addEventListener('pointerleave', onCanvasPointerLeave);
    canvas.addEventListener('mousedown', onCanvasMouseDown);
    canvas.addEventListener('auxclick', onCanvasAuxClick);

    const onWindowPointerUp = (e: PointerEvent) => {
      if (e.button === 0 || e.button === 2) {
        isDrawingRef.current = false;
        paintedKeysInStrokeRef.current.clear();
        if (orbitControlsRef.current && !isPlayModeRef.current && !isGizmoDraggingRef.current) {
          orbitControlsRef.current.enabled = true;
        }
      }
    };
    window.addEventListener('pointerup', onWindowPointerUp);

    // OrbitControls: Right-click rotates camera, Middle-click pans horizontally & vertically, Scroll zooms
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGlRef.current;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.58;
    controls.panSpeed = 0.85;
    controls.minPolarAngle = 0.002;
    controls.maxPolarAngle = Math.PI - 0.002;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.target.set(0, 8, 0);
    controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controls.addEventListener('start', () => {
      ptOrbitDraggingRef.current = true;
      ptLastInteractTimeRef.current = performance.now();
      flyToAnimRef.current.active = false;
      viewSnapAnimRef.current.active = false;
      viewSnapAnimRef.current.face = null;
      if (isShowcaseModeRef.current && showcaseAutoOrbitRef.current) {
        onShowcaseUserInteractRef.current?.();
      }
    });
    controls.addEventListener('end', () => {
      ptOrbitDraggingRef.current = false;
      ptLastInteractTimeRef.current = 0;
    });
    const onCanvasWheelPt = () => {
      ptWheelUntilRef.current = performance.now() + 180;
    };
    renderer.domElement.addEventListener('wheel', onCanvasWheelPt, { passive: true });
    orbitControlsRef.current = controls;

    // Progressive WebGL2 GPU Voxel Path Tracer (MagicaVoxel GI Engine)
    if (renderer.capabilities.isWebGL2) {
      try {
        pathTracerRef.current = new VoxelPathTracer(renderer);
      } catch {
        pathTracerRef.current = null;
      }
    }

    // 3D TransformControls Gizmo + Dedicated Pivot & Camera Handle Proxies
    const pivotProxy = new THREE.Group();
    pivotProxy.userData = { isPivotProxy: true };
    pivotProxyRef.current = pivotProxy;

    const cameraOverlayScene = new THREE.Scene();
    const cameraPathGroup = new THREE.Group();
    cameraPathGroup.name = 'camera-path-group';
    const cameraFrustumGroup = new THREE.Group();
    cameraFrustumGroup.name = 'camera-frustum-group';
    const cameraGizmoProxy = new THREE.Group();
    cameraGizmoProxy.userData = { isCameraHandleProxy: true };
    cameraOverlayScene.add(cameraPathGroup);
    cameraOverlayScene.add(cameraFrustumGroup);
    cameraOverlayScene.add(cameraGizmoProxy);
    cameraOverlaySceneRef.current = cameraOverlayScene;
    cameraPathGroupRef.current = cameraPathGroup;
    cameraFrustumGroupRef.current = cameraFrustumGroup;
    cameraGizmoProxyRef.current = cameraGizmoProxy;

    const particleOverlayScene = new THREE.Scene();
    const particleGizmoProxy = new THREE.Group();
    particleGizmoProxy.userData = { isParticleProxy: true };
    scene.add(particleGizmoProxy);
    particleOverlaySceneRef.current = particleOverlayScene;
    particleGizmoProxyRef.current = particleGizmoProxy;

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.size = 0.82;
    const tcHelper = (transformControls as any).getHelper ? (transformControls as any).getHelper() : transformControls;
    scene.add(tcHelper);
    transformControlsRef.current = transformControls;
    tcHelperRef.current = tcHelper;

    transformControls.addEventListener('dragging-changed', (event: any) => {
      const isDragging = !!event.value;
      isGizmoDraggingRef.current = isDragging;
      if (isDragging) {
        isDrawingRef.current = false;
        isDraggingRef.current = false;
        dragStartCoordRef.current = null;
        if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
        if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
      } else if (gizmoReadoutWrapRef.current) {
        gizmoReadoutWrapRef.current.style.display = 'none';
      }
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = !isDragging && !isPlayModeRef.current && !isCameraPreviewRef.current;
      }
    });

    transformControls.addEventListener('objectChange', () => {
      if (!isGizmoDraggingRef.current) return;
      const obj = transformControls.object;
      if (!obj) return;
      if (obj.userData?.isCameraHandleProxy) {
        const wpId = obj.userData.waypointId as string | undefined;
        const handleType = obj.userData.handleType as 'position' | 'target' | undefined;
        const nextPt: [number, number, number] = [
          parseFloat(obj.position.x.toFixed(2)),
          parseFloat(obj.position.y.toFixed(2)),
          parseFloat(obj.position.z.toFixed(2)),
        ];
        if (gizmoReadoutWrapRef.current && gizmoReadoutTextRef.current) {
          gizmoReadoutWrapRef.current.style.display = 'inline-flex';
          gizmoReadoutTextRef.current.textContent =
            handleType === 'target'
              ? `LOOK-AT (${nextPt[0].toFixed(1)}, ${nextPt[1].toFixed(1)}, ${nextPt[2].toFixed(1)})`
              : `CAM POS (${nextPt[0].toFixed(1)}, ${nextPt[1].toFixed(1)}, ${nextPt[2].toFixed(1)})`;
        }
        if (wpId && handleType) {
          onUpdateCameraWaypointRef.current?.(
            wpId,
            handleType === 'target' ? { target: nextPt } : { position: nextPt }
          );
        }
        return;
      }
      if (obj.userData?.isParticleProxy) {
        const emitterId = obj.userData.emitterId as string | undefined;
        const nextPos: [number, number, number] = [
          parseFloat(obj.position.x.toFixed(2)),
          parseFloat(obj.position.y.toFixed(2)),
          parseFloat(obj.position.z.toFixed(2)),
        ];
        const nextRot: [number, number, number] = [
          Math.round(THREE.MathUtils.radToDeg(obj.rotation.x)),
          Math.round(THREE.MathUtils.radToDeg(obj.rotation.y)),
          Math.round(THREE.MathUtils.radToDeg(obj.rotation.z)),
        ];
        const nextScale: [number, number, number] = [
          parseFloat(Math.max(0.05, Math.min(20, obj.scale.x)).toFixed(2)),
          parseFloat(Math.max(0.05, Math.min(20, obj.scale.y)).toFixed(2)),
          parseFloat(Math.max(0.05, Math.min(20, obj.scale.z)).toFixed(2)),
        ];
        if (gizmoReadoutWrapRef.current && gizmoReadoutTextRef.current) {
          gizmoReadoutWrapRef.current.style.display = 'inline-flex';
          const mode = transformControls.getMode();
          if (mode === 'rotate') {
            gizmoReadoutTextRef.current.textContent = `FX ROT (${nextRot[0]}°, ${nextRot[1]}°, ${nextRot[2]}°)`;
          } else if (mode === 'scale') {
            gizmoReadoutTextRef.current.textContent = `FX SCALE (${nextScale[0].toFixed(2)}, ${nextScale[1].toFixed(2)}, ${nextScale[2].toFixed(2)})`;
          } else {
            gizmoReadoutTextRef.current.textContent = `FX POS (${nextPos[0].toFixed(1)}, ${nextPos[1].toFixed(1)}, ${nextPos[2].toFixed(1)})`;
          }
        }
        if (emitterId) {
          onUpdateParticleEmitterRef.current?.(emitterId, {
            position: nextPos,
            rotation: nextRot,
            scale: nextScale,
          });
        }
        return;
      }
      if (!gizmoReadoutWrapRef.current || !gizmoReadoutTextRef.current) return;
      gizmoReadoutWrapRef.current.style.display = 'inline-flex';
      if (obj.userData?.isPivotProxy) {
        const node = nodesRef.current.find(n => n.id === obj.userData.nodeId);
        if (node) {
          const px = (node.pivot[0] + obj.position.x).toFixed(1);
          const py = (node.pivot[1] + obj.position.y).toFixed(1);
          const pz = (node.pivot[2] + obj.position.z).toFixed(1);
          gizmoReadoutTextRef.current.textContent = `PIVOT (${px}, ${py}, ${pz})`;
        }
        return;
      }
      if (transformControls.getMode() === 'rotate') {
        const rx = Math.round(THREE.MathUtils.radToDeg(obj.rotation.x));
        const ry = Math.round(THREE.MathUtils.radToDeg(obj.rotation.y));
        const rz = Math.round(THREE.MathUtils.radToDeg(obj.rotation.z));
        gizmoReadoutTextRef.current.textContent = `ROT (${rx}°, ${ry}°, ${rz}°)`;
      } else {
        let snapSuffix = '';
        const ws = worldSettingsRef.current;
        const nodeId = obj.userData?.nodeId as string | undefined;
        if (nodeId && (ws.tileGridSize > 0 || ws.edgeSnapEnabled)) {
          const snapped = snapNodePositionInWorld(
            nodeId,
            [obj.position.x, obj.position.y, obj.position.z],
            nodesRef.current,
            ws
          );
          obj.position.set(snapped.position[0], snapped.position[1], snapped.position[2]);
          if (snapped.snapLabel) {
            snapSuffix = ` · ${snapped.snapLabel}`;
          }
        }
        const px = obj.position.x.toFixed(1);
        const py = obj.position.y.toFixed(1);
        const pz = obj.position.z.toFixed(1);
        const vpm = getUnitScaleConfig(renderSettingsRef.current.unitScale).voxelsPerMeter;
        gizmoReadoutTextRef.current.textContent = vpm
          ? `POS (${px}, ${py}, ${pz}) · ${formatMetersFixed(obj.position.x, vpm)}, ${formatMetersFixed(obj.position.y, vpm)}, ${formatMetersFixed(obj.position.z, vpm)}${snapSuffix}`
          : `POS (${px}, ${py}, ${pz})${snapSuffix}`;
      }
    });

    transformControls.addEventListener('mouseUp', () => {
      const obj = transformControls.object;
      if (!obj) return;
      if (obj.userData?.isCameraHandleProxy) {
        const wpId = obj.userData.waypointId as string | undefined;
        const handleType = obj.userData.handleType as 'position' | 'target' | undefined;
        if (wpId && handleType) {
          const nextPt: [number, number, number] = [
            parseFloat(obj.position.x.toFixed(2)),
            parseFloat(obj.position.y.toFixed(2)),
            parseFloat(obj.position.z.toFixed(2)),
          ];
          onUpdateCameraWaypointRef.current?.(
            wpId,
            handleType === 'target' ? { target: nextPt } : { position: nextPt }
          );
        }
        return;
      }
      if (obj.userData?.isParticleProxy) {
        const emitterId = obj.userData.emitterId as string | undefined;
        if (emitterId) {
          onUpdateParticleEmitterRef.current?.(emitterId, {
            position: [
              parseFloat(obj.position.x.toFixed(2)),
              parseFloat(obj.position.y.toFixed(2)),
              parseFloat(obj.position.z.toFixed(2)),
            ],
            rotation: [
              Math.round(THREE.MathUtils.radToDeg(obj.rotation.x)),
              Math.round(THREE.MathUtils.radToDeg(obj.rotation.y)),
              Math.round(THREE.MathUtils.radToDeg(obj.rotation.z)),
            ],
            scale: [
              parseFloat(Math.max(0.05, Math.min(20, obj.scale.x)).toFixed(2)),
              parseFloat(Math.max(0.05, Math.min(20, obj.scale.y)).toFixed(2)),
              parseFloat(Math.max(0.05, Math.min(20, obj.scale.z)).toFixed(2)),
            ],
          });
        }
        return;
      }
      if (!obj.userData?.nodeId) return;
      const nodeId = obj.userData.nodeId;
      const node = nodesRef.current.find(n => n.id === nodeId);
      if (!node) return;

      if (obj.userData?.isPivotProxy) {
        const dx = obj.position.x;
        const dy = obj.position.y;
        const dz = obj.position.z;
        obj.position.set(0, 0, 0);
        if (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(dz) > 1e-4) {
          const nextPivot: [number, number, number] = [
            parseFloat((node.pivot[0] + dx).toFixed(2)),
            parseFloat((node.pivot[1] + dy).toFixed(2)),
            parseFloat((node.pivot[2] + dz).toFixed(2)),
          ];
          const comp = computePivotWithCompensation(node.position, node.rotation, node.pivot, nextPivot);
          onUpdateNodeTransformRef.current?.(nodeId, comp.position, node.rotation, comp.pivot);
        }
        return;
      }

      let rawPos: [number, number, number] = [
        parseFloat(obj.position.x.toFixed(2)),
        parseFloat(obj.position.y.toFixed(2)),
        parseFloat(obj.position.z.toFixed(2)),
      ];
      if (transformControls.getMode() === 'translate') {
        const ws = worldSettingsRef.current;
        if (ws.tileGridSize > 0 || ws.edgeSnapEnabled) {
          const snapped = snapNodePositionInWorld(nodeId, rawPos, nodesRef.current, ws);
          rawPos = [
            parseFloat(snapped.position[0].toFixed(2)),
            parseFloat(snapped.position[1].toFixed(2)),
            parseFloat(snapped.position[2].toFixed(2)),
          ];
          obj.position.set(rawPos[0], rawPos[1], rawPos[2]);
        }
      }
      const pos: [number, number, number] = rawPos;
      const rot: [number, number, number] = [
        Math.round(THREE.MathUtils.radToDeg(obj.rotation.x)),
        Math.round(THREE.MathUtils.radToDeg(obj.rotation.y)),
        Math.round(THREE.MathUtils.radToDeg(obj.rotation.z)),
      ];

      onUpdateNodeTransformRef.current?.(nodeId, pos, rot);
    });

    // Studio 3-Point + Hemisphere Lighting + Real Soft Shadows
    const keyLight = new THREE.DirectionalLight(0xffffff, renderSettings.keyLightIntensity);
    const az = THREE.MathUtils.degToRad(renderSettings.sunAzimuth ?? 42);
    const el = THREE.MathUtils.degToRad(renderSettings.sunElevation ?? 54);
    const sunDist = 64;
    keyLight.position.set(
      Math.cos(el) * Math.sin(az) * sunDist,
      Math.sin(el) * sunDist,
      Math.cos(el) * Math.cos(az) * sunDist
    );
    keyLight.castShadow = !isSoftwareGlRef.current;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 160;
    const d = 38;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const fillLight = new THREE.DirectionalLight(0xcbd5e1, renderSettings.fillLightIntensity);
    fillLight.position.set(-34, 22, -24);
    scene.add(fillLight);
    fillLightRef.current = fillLight;

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, renderSettings.rimLightIntensity);
    rimLight.position.set(-10, 28, -42);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x181a1f, 0.25);
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const ambientLight = new THREE.AmbientLight(0xd1d5db, renderSettings.ambientIntensity * 0.3);
    scene.add(ambientLight);
    ambientLightRef.current = ambientLight;

    // Infinite Anti-Aliased Floor Pixel Grid with Extended Horizon Distance Fade
    const infiniteGridGeo = new THREE.PlaneGeometry(4800, 4800);
    infiniteGridGeo.rotateX(-Math.PI / 2);
    const infiniteGridMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uOpacity: { value: renderSettings.groundGridBrightness ?? 0.06 },
        uFadeRange: { value: renderSettings.groundGridRange ?? 0.5 },
        uColorMinor: { value: new THREE.Color(0xa0abb8) },
        uColorMajor: { value: new THREE.Color(0xdbe4f0) },
        uColorMeter: { value: new THREE.Color(0x60a5fa) },
        uMeterScale: { value: 0.0 },
        uAxisXColor: { value: new THREE.Color(0xef4444) },
        uAxisZColor: { value: new THREE.Color(0x3b82f6) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform float uFadeRange;
        uniform vec3 uColorMinor;
        uniform vec3 uColorMajor;
        uniform vec3 uColorMeter;
        uniform float uMeterScale;
        uniform vec3 uAxisXColor;
        uniform vec3 uAxisZColor;
        varying vec3 vWorldPos;

        float gridLine(vec2 coord, float scale, float lineWidth) {
          vec2 p = coord / scale;
          vec2 deriv = max(fwidth(p), vec2(0.0001));
          vec2 grid = abs(fract(p - 0.5) - 0.5) / deriv;
          float line = min(grid.x, grid.y);
          return 1.0 - min(line / lineWidth, 1.0);
        }

        void main() {
          vec2 coord = vWorldPos.xz;
          float dist = length(cameraPosition.xz - coord);
          float camHeight = max(abs(cameraPosition.y), 12.0);
          float range = max(0.35, uFadeRange);

          // Extended horizon attenuation so low-angle shots stay firmly grounded
          float fadeNear = max(65.0, camHeight * 2.2) * range;
          float fadeFar = max(520.0, camHeight * 18.0) * range;
          float distFade = 1.0 - smoothstep(fadeNear, fadeFar, dist);
          distFade = pow(max(0.0, distFade), 1.25);

          // Only fade at extreme sub-horizon slivers to prevent moire without erasing low-angle floor
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float angleFade = smoothstep(0.002, 0.04, abs(viewDir.y));

          // 1-voxel minor grid + 8-voxel major grid + optional metric block grid
          float minorFade = 1.0 - smoothstep(60.0 * range, 210.0 * range, dist);
          float majorFade = 1.0 - smoothstep(160.0 * range, 480.0 * range, dist);
          float minor = gridLine(coord, 1.0, 1.0) * minorFade;
          float major = gridLine(coord, 8.0, 1.15) * (uMeterScale > 0.5 ? majorFade : 1.0);
          float meter = uMeterScale > 0.5 ? gridLine(coord, uMeterScale, 1.45) : 0.0;

          // Subtle world origin X/Z reference axes
          vec2 axisDeriv = max(fwidth(coord), vec2(0.0001));
          float xAxis = 1.0 - min(abs(coord.y) / (axisDeriv.y * 1.35), 1.0);
          float zAxis = 1.0 - min(abs(coord.x) / (axisDeriv.x * 1.35), 1.0);
          float axisFade = 1.0 - smoothstep(90.0 * range, 420.0 * range, dist);

          float lineStrength = max(max(minor * 0.85, major), meter * 1.35);
          vec3 col = mix(uColorMinor, uColorMajor, major);
          if (meter > 0.01) {
            col = mix(col, uColorMeter, meter * 0.75);
          }

          if (xAxis > 0.01) {
            col = mix(col, uAxisXColor, xAxis * 0.65 * axisFade);
            lineStrength = max(lineStrength, xAxis * axisFade);
          }
          if (zAxis > 0.01) {
            col = mix(col, uAxisZColor, zAxis * 0.65 * axisFade);
            lineStrength = max(lineStrength, zAxis * axisFade);
          }

          float alpha = min(1.0, lineStrength * distFade * angleFade * uOpacity);
          if (alpha < 0.0015) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const grid = new THREE.Mesh(infiniteGridGeo, infiniteGridMat);
    grid.position.y = -0.015;
    grid.frustumCulled = false;
    grid.renderOrder = -10;
    grid.visible = personaRef.current !== 'render' && renderSettings.groundGrid;
    scene.add(grid);
    gridHelperRef.current = grid;

    // 3D Scale Ruler (Width X, Height Y, Depth Z — hidden by default; toggled via Ruler button or Settings)
    const rulerGroup = new THREE.Group();
    const initVpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
    const initBounds = computeSceneRulerBounds(nodesRef.current, isolatedNodeIdRef.current);
    populateScaleRulerGroup(rulerGroup, initBounds, initVpm);
    scaleRulerKeyRef.current = `${Math.floor(initBounds.minX)}:${Math.ceil(initBounds.maxX)}:${Math.round(initBounds.maxY)}:${Math.floor(initBounds.minZ)}:${Math.ceil(initBounds.maxZ)}:${initBounds.hasContent ? 1 : 0}:${initVpm ?? 'none'}`;
    rulerGroup.position.set(0, 0, 0);
    rulerGroup.visible = personaRef.current !== 'render' && !isPlayModeRef.current && !!renderSettings.showScaleRuler;
    scene.add(rulerGroup);
    scaleRulerGroupRef.current = rulerGroup;

    // Virtual Studio Floor (radial feathered circular cyclorama for Render Studio)
    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = 512;
    alphaCanvas.height = 512;
    const aCtx = alphaCanvas.getContext('2d');
    if (aCtx) {
      const grad = aCtx.createRadialGradient(256, 256, 70, 256, 256, 252);
      grad.addColorStop(0.0, '#ffffff');
      grad.addColorStop(0.42, '#efefef');
      grad.addColorStop(0.75, '#555555');
      grad.addColorStop(1.0, '#000000');
      aCtx.fillStyle = grad;
      aCtx.fillRect(0, 0, 512, 512);
    }
    const floorAlphaTex = new THREE.CanvasTexture(alphaCanvas);
    studioFloorAlphaTexRef.current = floorAlphaTex;

    const studioFloorGeo = new THREE.CircleGeometry(78, 96);
    const studioFloorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(renderSettings.studioFloorColor || '#1a1d24'),
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.35,
      alphaMap: floorAlphaTex,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    const studioFloorMesh = new THREE.Mesh(studioFloorGeo, studioFloorMat);
    studioFloorMesh.rotation.x = -Math.PI / 2;
    studioFloorMesh.position.y = -0.06;
    studioFloorMesh.renderOrder = -5;
    studioFloorMesh.receiveShadow = !isSoftwareGlRef.current;
    studioFloorMesh.visible = personaRef.current === 'render';
    scene.add(studioFloorMesh);
    studioFloorMeshRef.current = studioFloorMesh;

    // Real Shadow-Catcher Ground Plane (expanded to 420x420 for 256-scale islands & dioramas!)
    const shadowGeo = new THREE.PlaneGeometry(420, 420);
    const shadowMat = new THREE.ShadowMaterial({
      color: 0x000000,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = -0.03;
    shadowMesh.renderOrder = -4;
    shadowMesh.receiveShadow = !isSoftwareGlRef.current;
    scene.add(shadowMesh);
    groundShadowMeshRef.current = shadowMesh;

    // PRES-1 Studio Turntable Pedestal Group (sits flush beneath Y = 0)
    const studioPedestalGroup = new THREE.Group();
    studioPedestalGroup.name = 'studio-pedestal-group';
    studioPedestalGroup.visible = false;
    scene.add(studioPedestalGroup);
    studioPedestalGroupRef.current = studioPedestalGroup;

    // MagicaVoxel-style 2D Face-Aligned Surface Cursor (zero 3D parallax offset!)
    // Renders a razor-sharp 1×1 2D square flush on the exact hovered voxel face or ground cell.
    const cursorGroup = new THREE.Group();
    cursorGroup.visible = false;

    const previewGeo = new THREE.PlaneGeometry(0.98, 0.98);
    const previewMat = new THREE.MeshBasicMaterial({
      color: 0x4da3ff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const previewMesh = new THREE.Mesh(previewGeo, previewMat);
    previewMesh.renderOrder = 998;
    cursorGroup.add(previewMesh);
    cursorPreviewMeshRef.current = previewMesh;

    const wirePlaneGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const wireGeo = new THREE.EdgesGeometry(wirePlaneGeo);
    wirePlaneGeo.dispose();
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x4da3ff,
      transparent: true,
      opacity: 1.0,
      depthTest: false,
    });
    const wireMesh = new THREE.LineSegments(wireGeo, wireMat);
    wireMesh.renderOrder = 999;
    cursorGroup.add(wireMesh);
    cursorWireMeshRef.current = wireMesh;

    scene.add(cursorGroup);
    cursorGroupRef.current = cursorGroup;

    // Dedicated Red Erase-Target Highlight: hugs exact hitVoxel (1.028 scale, zero z-fighting)
    // Shows unambiguously which existing voxel will be deleted (glowing red in Erase/Carve, crisp red outline in Add)
    const eraseTargetGroup = new THREE.Group();
    eraseTargetGroup.visible = false;
    const eraseTargetGeo = new THREE.BoxGeometry(1.028, 1.028, 1.028);
    const eraseTargetMat = new THREE.MeshBasicMaterial({
      color: 0xff2e2e,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const eraseTargetMesh = new THREE.Mesh(eraseTargetGeo, eraseTargetMat);
    eraseTargetMesh.renderOrder = 1000;
    eraseTargetGroup.add(eraseTargetMesh);
    eraseTargetMeshRef.current = eraseTargetMesh;

    const eraseTargetWireGeo = new THREE.EdgesGeometry(eraseTargetGeo);
    const eraseTargetWireMat = new THREE.LineBasicMaterial({
      color: 0xff4d4d,
      transparent: true,
      opacity: 1.0,
      depthTest: false,
    });
    const eraseTargetWire = new THREE.LineSegments(eraseTargetWireGeo, eraseTargetWireMat);
    eraseTargetWire.renderOrder = 1001;
    eraseTargetGroup.add(eraseTargetWire);
    eraseTargetWireRef.current = eraseTargetWire;

    scene.add(eraseTargetGroup);
    eraseTargetGroupRef.current = eraseTargetGroup;

    // Multi-voxel preview InstancedMesh (Solid lit voxels for Box/Rectangle/Sphere/Circle Add; Ghost for Carve/Terrain/Select)
    const maxPreviewInstances = 32768;
    const multiPreviewGeo = new THREE.BoxGeometry(1, 1, 1);
    const multiPreviewGhostMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const multiPreviewSolidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.05,
      transparent: false,
      opacity: 1.0,
      depthWrite: true,
    });
    multiPreviewGhostMatRef.current = multiPreviewGhostMat;
    multiPreviewSolidMatRef.current = multiPreviewSolidMat;
    const multiPreviewMesh = new THREE.InstancedMesh(multiPreviewGeo, multiPreviewGhostMat, maxPreviewInstances);
    multiPreviewMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const initColor = new THREE.Color(0x4da3ff);
    for (let i = 0; i < maxPreviewInstances; i++) {
      multiPreviewMesh.setColorAt(i, initColor);
    }
    if (multiPreviewMesh.instanceColor) {
      multiPreviewMesh.instanceColor.needsUpdate = true;
    }
    multiPreviewMesh.frustumCulled = false;
    multiPreviewMesh.renderOrder = 997;
    multiPreviewMesh.visible = false;
    scene.add(multiPreviewMesh);
    multiPreviewMeshRef.current = multiPreviewMesh;

    // 3D Selection Highlight Overlay (translucent cyan InstancedMesh + crisp wireframe bounding box)
    const maxSelectionInstances = 32768;
    const selectionGeo = new THREE.BoxGeometry(1.035, 1.035, 1.035);
    const selectionMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const selectionMesh = new THREE.InstancedMesh(selectionGeo, selectionMat, maxSelectionInstances);
    selectionMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    selectionMesh.frustumCulled = false;
    selectionMesh.renderOrder = 995;
    selectionMesh.visible = false;
    scene.add(selectionMesh);
    selectionMeshRef.current = selectionMesh;

    const selBoundsBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const selBoundsEdgesGeo = new THREE.EdgesGeometry(selBoundsBoxGeo);
    selBoundsBoxGeo.dispose();
    const selBoundsMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    const selectionBounds = new THREE.LineSegments(selBoundsEdgesGeo, selBoundsMat);
    selectionBounds.renderOrder = 996;
    selectionBounds.visible = false;
    scene.add(selectionBounds);
    selectionBoundsRef.current = selectionBounds;

    // Symmetrical Mirror Ghost Cursor
    const mirrorCursorGroup = new THREE.Group();
    mirrorCursorGroup.visible = false;
    const mirrorPreviewMesh = new THREE.Mesh(previewGeo.clone(), previewMat.clone());
    mirrorPreviewMesh.renderOrder = 998;
    mirrorCursorGroup.add(mirrorPreviewMesh);
    const mirrorWireMesh = new THREE.LineSegments(wireGeo.clone(), wireMat.clone());
    mirrorWireMesh.renderOrder = 999;
    mirrorCursorGroup.add(mirrorWireMesh);
    scene.add(mirrorCursorGroup);
    mirrorCursorGroupRef.current = mirrorCursorGroup;

    // Symmetry Guide Plane
    const mirrorPlaneGeo = new THREE.PlaneGeometry(32, 32);
    const mirrorPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x4da3ff,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mirrorPlaneMesh = new THREE.Mesh(mirrorPlaneGeo, mirrorPlaneMat);
    mirrorPlaneMesh.visible = false;
    scene.add(mirrorPlaneMesh);
    mirrorPlaneMeshRef.current = mirrorPlaneMesh;

    // 2D Slice / Layer Cutting Guide Plane
    const slicePlaneGeo = new THREE.PlaneGeometry(1, 1);
    const slicePlaneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const slicePlaneMesh = new THREE.Mesh(slicePlaneGeo, slicePlaneMat);
    const slicePlaneEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(slicePlaneGeo),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 })
    );
    slicePlaneMesh.add(slicePlaneEdges);
    slicePlaneMesh.renderOrder = 20;
    slicePlaneMesh.visible = false;
    scene.add(slicePlaneMesh);
    slicePlaneMeshRef.current = slicePlaneMesh;

    // Bounding Box outline
    const boundGeo = new THREE.BoxGeometry(1, 1, 1);
    const boundWire = new THREE.WireframeGeometry(boundGeo);
    const boundingBox = new THREE.LineSegments(
      boundWire,
      new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.3 })
    );
    scene.add(boundingBox);
    boundingBoxRef.current = boundingBox;

    // Pivot marker
    const pivotGroup = new THREE.Group();
    const pivotSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x4da3ff, wireframe: true })
    );
    const axesHelper = new THREE.AxesHelper(1.8);
    pivotGroup.add(pivotSphere);
    pivotGroup.add(axesHelper);
    pivotGroup.visible = false;
    scene.add(pivotGroup);
    pivotMarkerRef.current = pivotGroup;

    // MOD-1: 2D Blueprint Reference Planes (non-raycastable, hidden in Render/Play/Showcase)
    const blueprintGroup = new THREE.Group();
    blueprintGroup.name = 'voxelbench_blueprints';
    blueprintGroup.visible = false;
    const makeBlueprintEntry = (id: BlueprintPlaneId) => {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `blueprint_${id}`;
      mesh.visible = false;
      mesh.renderOrder = 8;
      mesh.raycast = () => {};
      if (id === 'side') {
        mesh.rotation.set(0, Math.PI / 2, 0);
      } else if (id === 'top') {
        mesh.rotation.set(-Math.PI / 2, 0, 0);
      } else {
        mesh.rotation.set(0, 0, 0);
      }
      blueprintGroup.add(mesh);
      return { mesh, mat, geo, url: null as string | null, tex: null as THREE.Texture | null, aspect: 1 };
    };
    blueprintEntriesRef.current = {
      front: makeBlueprintEntry('front'),
      side: makeBlueprintEntry('side'),
      top: makeBlueprintEntry('top'),
    };
    scene.add(blueprintGroup);
    blueprintGroupRef.current = blueprintGroup;

    // FX-1: GPU-Instanced Voxel Particle System (Fire, Smoke, Sparks, Rain, Snow)
    const particleSystem = new VoxelParticleSystem();
    scene.add(particleSystem.group);
    particleOverlayScene.add(particleSystem.helperGroup);
    particleSystemRef.current = particleSystem;

    // Register Studio Snapshot Capture Handler (async chunked GI/PBR with live progress bar!)
    if (onRegisterSnapshotHandler) {
      onRegisterSnapshotHandler(async (transparent: boolean, onProgress, options?: SnapshotCaptureOptions) => {
        if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return null;
        if (isCameraExportingRef.current) return null;
        isCameraExportingRef.current = true;

        const r = rendererRef.current;
        const s = sceneRef.current;
        const c = cameraRef.current;
        const rs = renderSettingsRef.current;
        const isPano = Boolean(options?.panorama360);
        const effTransparent = isPano ? false : transparent;
        const abortSignal = options?.abortSignal;

        const prevSize = r.getSize(new THREE.Vector2());
        const prevPixelRatio = r.getPixelRatio();
        const isPerspSnap = c instanceof THREE.PerspectiveCamera;
        const prevAspect = isPerspSnap ? c.aspect : 1;
        const prevOrthoBounds = !isPerspSnap
          ? { left: c.left, right: c.right, top: c.top, bottom: c.bottom }
          : null;
        const prevView = c.view ? { ...c.view } : null;

        const { width: rawTargetW, height: rawTargetH } = isPano
          ? getPanoramaDimensions(options?.panoramaResolution || '4k')
          : getRenderExportDimensions(
              rs.aspectRatio || '16:9',
              rs.resolutionPreset || '1080p',
              prevSize.x,
              prevSize.y
            );
        const targetW = Math.min(8192, Math.max(64, rawTargetW));
        const targetH = Math.min(8192, Math.max(64, rawTargetH));

        const prevBg = s.background;
        const prevFog = s.fog;
        const prevGrid = gridHelperRef.current?.visible ?? false;
        const prevStudioFloor = studioFloorMeshRef.current?.visible ?? false;
        const prevBound = boundingBoxRef.current?.visible ?? false;
        const prevGizmo = tcHelperRef.current?.visible ?? false;
        const prevCursor = cursorGroupRef.current?.visible ?? false;
        const prevMultiPreview = multiPreviewMeshRef.current?.visible ?? false;
        const prevSelectionMesh = selectionMeshRef.current?.visible ?? false;
        const prevSelectionBounds = selectionBoundsRef.current?.visible ?? false;
        const prevMirrorCursor = mirrorCursorGroupRef.current?.visible ?? false;
        const prevEraseTarget = eraseTargetGroupRef.current?.visible ?? false;
        const prevMirrorPlane = mirrorPlaneMeshRef.current?.visible ?? false;
        const prevSlicePlane = slicePlaneMeshRef.current?.visible ?? false;
        const prevBlueprints = blueprintGroupRef.current?.visible ?? false;
        const prevPivot = pivotMarkerRef.current?.visible ?? false;
        const prevOnionPrev = onionPrevGroupRef.current?.visible ?? false;
        const prevOnionNext = onionNextGroupRef.current?.visible ?? false;

        const usePathTracer = Boolean(
          pathTracerRef.current &&
            (isPano ||
              (personaRef.current === 'render' &&
                (rs.renderEngine || 'pathtracer') === 'pathtracer'))
        );
        const exportSamples = usePathTracer
          ? (isSoftwareGlRef.current
              ? 24
              : (rs.ptQuality === 'ultra' ? 96 : rs.ptQuality === 'fast' ? 36 : 64))
          : 1;

        const maxTileDim = isSoftwareGlRef.current ? 512 : 768;
        const usePtTiled = usePathTracer && (isPano || targetW > 1920 || targetH > 1920);
        const tileCols = usePtTiled ? Math.ceil(targetW / maxTileDim) : 1;
        const tileRows = usePtTiled ? Math.ceil(targetH / maxTileDim) : 1;
        const totalTiles = tileCols * tileRows;

        let prevPtTargetSamples: number | null = null;
        let resultPayload: Blob | string | null = null;

        const canvasToPngBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
          new Promise((resolve) => {
            canvas.toBlob((blob) => resolve(blob), 'image/png');
          });

        try {
          onProgress?.({
            engine: usePathTracer ? 'pathtracer' : 'pbr',
            currentSample: 0,
            totalSamples: exportSamples,
            currentTile: usePtTiled ? 1 : undefined,
            totalTiles: usePtTiled ? totalTiles : undefined,
            panorama360: isPano,
            percent: 0,
            width: targetW,
            height: targetH,
          });
          // Yield 1 paint frame immediately so the progress bar renders before WebGL work starts
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

          if (gridHelperRef.current) gridHelperRef.current.visible = false;
          if (boundingBoxRef.current) boundingBoxRef.current.visible = false;
          if (tcHelperRef.current) tcHelperRef.current.visible = false;
          if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
          if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
          if (selectionMeshRef.current) selectionMeshRef.current.visible = false;
          if (selectionBoundsRef.current) selectionBoundsRef.current.visible = false;
          if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
          if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
          if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
          if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = false;
          if (blueprintGroupRef.current) blueprintGroupRef.current.visible = false;
          if (pivotMarkerRef.current) pivotMarkerRef.current.visible = false;
          if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = false;
          if (onionNextGroupRef.current) onionNextGroupRef.current.visible = false;

          c.clearViewOffset();
          if (c instanceof THREE.PerspectiveCamera) {
            c.aspect = targetW / targetH;
          } else {
            const halfH = (c.top - c.bottom) * 0.5;
            const halfW = halfH * (targetW / targetH);
            c.left = -halfW;
            c.right = halfW;
            c.top = halfH;
            c.bottom = -halfH;
          }
          c.updateProjectionMatrix();

          const useComposer = Boolean(
            composerRef.current &&
            !isSoftwareGlRef.current &&
            (
              (rs.bloomGlow && (rs.bloomIntensity ?? 0) > 0.005) ||
              Boolean(rs.dofEnabled) ||
              (rs.focusMode || 'off') !== 'off'
            )
          );

          if (usePathTracer && pathTracerRef.current) {
            const pt = pathTracerRef.current;
            await pt.waitUntilReady(r);

            if (!effTransparent && rs.backdropMode === 'image') {
              applyBackdropToScene(Math.min(2048, targetW), Math.min(2048, targetH), true);
            }

            const snapNodes = nodesRef.current;
            pt.syncSceneVoxels(snapNodes, isolatedNodeIdRef.current, r);
            pt.syncPalette(paletteRef.current);
            pt.syncNodeTransformsAndLights(snapNodes, nodeGroupsRef.current, paletteRef.current);

            const activeBgTex =
              rs.backdropMode === 'image' ? (bgCanvasTexRef.current || bgImageTexRef.current || null) : null;
            const snapBounds = computeSceneRulerBounds(snapNodes, isolatedNodeIdRef.current);
            const snapSpanX = snapBounds.hasContent ? Math.max(16, snapBounds.maxX - snapBounds.minX) : 32;
            const snapSpanZ = snapBounds.hasContent ? Math.max(16, snapBounds.maxZ - snapBounds.minZ) : 32;
            sceneBoundsRadiusRef.current = Math.max(14, Math.hypot(snapSpanX, snapSpanZ) * 0.52);
            pedestalCenterRef.current = snapBounds.hasContent
              ? [(snapBounds.minX + snapBounds.maxX) * 0.5, (snapBounds.minZ + snapBounds.maxZ) * 0.5]
              : [0, 0];

            pt.syncSettings(
              rs,
              c,
              activeBgTex,
              effTransparent,
              sceneBoundsRadiusRef.current,
              pedestalCenterRef.current
            );
            prevPtTargetSamples = pt.targetSamples;
            pt.targetSamples = exportSamples;

            // Compute level-horizon horizontal yaw for 360° VR / Skybox camera
            const fwdVec = new THREE.Vector3();
            c.getWorldDirection(fwdVec);
            const panoYaw = Math.atan2(fwdVec.x, -fwdVec.z);

            if (usePtTiled) {
              // AV-3 / AV-4: Seamless Tiled 4K / 8K & 360° Panorama Renderer (zero GPU timeout!)
              const outCanvas = document.createElement('canvas');
              outCanvas.width = targetW;
              outCanvas.height = targetH;
              const outCtx = outCanvas.getContext('2d');
              if (!outCtx) throw new Error('Unable to allocate high-resolution output canvas.');

              const PAD = 12; // overlap border so denoiser & bokeh stay 100% seamless across tiles
              const totalWorkUnits = totalTiles * exportSamples;
              let tileIndex = 0;

              r.setPixelRatio(1);

              outerTileLoop: for (let ty = 0; ty < tileRows; ty++) {
                const y0 = ty * maxTileDim;
                const y1 = Math.min(targetH, y0 + maxTileDim);
                const tileH = y1 - y0;
                const padY0 = Math.max(0, y0 - PAD);
                const padY1 = Math.min(targetH, y1 + PAD);
                const renderH = padY1 - padY0;

                for (let tx = 0; tx < tileCols; tx++) {
                  if (abortSignal?.aborted) break outerTileLoop;
                  tileIndex++;

                  const x0 = tx * maxTileDim;
                  const x1 = Math.min(targetW, x0 + maxTileDim);
                  const tileW = x1 - x0;
                  const padX0 = Math.max(0, x0 - PAD);
                  const padX1 = Math.min(targetW, x1 + PAD);
                  const renderW = padX1 - padX0;

                  // Map top-down 2D canvas coordinates to bottom-up WebGL UV space
                  const u0 = padX0 / targetW;
                  const u1 = padX1 / targetW;
                  const v0 = 1.0 - padY1 / targetH;
                  const v1 = 1.0 - padY0 / targetH;

                  pt.setTileRegion(u0, v0, u1, v1, targetW, targetH, isPano ? 1 : 0, panoYaw);
                  pt.resize(renderW, renderH);
                  pt.resetAccumulation(r);

                  let lastYieldMs = performance.now();
                  for (let sIdx = 0; sIdx < exportSamples - 1; sIdx++) {
                    if (abortSignal?.aborted) break outerTileLoop;
                    pt.renderSample(r, false);
                    const nowMs = performance.now();
                    if (isSoftwareGlRef.current || sIdx === 0 || nowMs - lastYieldMs >= 32) {
                      const doneUnits = (tileIndex - 1) * exportSamples + (sIdx + 1);
                      onProgress?.({
                        engine: 'pathtracer',
                        currentSample: sIdx + 1,
                        totalSamples: exportSamples,
                        currentTile: tileIndex,
                        totalTiles,
                        panorama360: isPano,
                        percent: Math.min(99, Math.round((doneUnits / totalWorkUnits) * 100)),
                        width: targetW,
                        height: targetH,
                      });
                      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
                      lastYieldMs = performance.now();
                    }
                  }

                  if (abortSignal?.aborted) break outerTileLoop;

                  // Final sample + denoised blit to small tile-sized WebGL canvas -> stitch interior crop!
                  r.setSize(renderW, renderH, false);
                  pt.renderSample(r, true);

                  const srcX = x0 - padX0;
                  const srcY = y0 - padY0;
                  outCtx.drawImage(r.domElement, srcX, srcY, tileW, tileH, x0, y0, tileW, tileH);

                  const completedUnits = tileIndex * exportSamples;
                  onProgress?.({
                    engine: 'pathtracer',
                    currentSample: exportSamples,
                    totalSamples: exportSamples,
                    currentTile: tileIndex,
                    totalTiles,
                    panorama360: isPano,
                    percent: Math.min(99, Math.round((completedUnits / totalWorkUnits) * 100)),
                    width: targetW,
                    height: targetH,
                  });
                  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
                }
              }

              if (!abortSignal?.aborted) {
                resultPayload = (await canvasToPngBlob(outCanvas)) || outCanvas.toDataURL('image/png');
                onProgress?.({
                  engine: 'pathtracer',
                  currentSample: exportSamples,
                  totalSamples: exportSamples,
                  currentTile: totalTiles,
                  totalTiles,
                  panorama360: isPano,
                  percent: 100,
                  width: targetW,
                  height: targetH,
                });
              }
            } else {
              // Fast single-pass Path Tracer export for <= 1080p / 1440p standard shots
              pt.resetTileRegion();
              pt.resize(targetW, targetH);
              pt.resetAccumulation(r);

              let lastYieldMs = performance.now();
              for (let sIdx = 0; sIdx < exportSamples - 1; sIdx++) {
                if (abortSignal?.aborted) break;
                pt.renderSample(r, false);
                const nowMs = performance.now();
                if (isSoftwareGlRef.current || sIdx === 0 || nowMs - lastYieldMs >= 32) {
                  const doneSamples = sIdx + 1;
                  onProgress?.({
                    engine: 'pathtracer',
                    currentSample: doneSamples,
                    totalSamples: exportSamples,
                    percent: Math.min(99, Math.round((doneSamples / exportSamples) * 100)),
                    width: targetW,
                    height: targetH,
                  });
                  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
                  lastYieldMs = performance.now();
                }
              }

              if (!abortSignal?.aborted) {
                r.setPixelRatio(1);
                r.setSize(targetW, targetH, false);
                pt.renderSample(r, true);
                resultPayload = (await canvasToPngBlob(r.domElement)) || r.domElement.toDataURL('image/png');
                onProgress?.({
                  engine: 'pathtracer',
                  currentSample: exportSamples,
                  totalSamples: exportSamples,
                  percent: 100,
                  width: targetW,
                  height: targetH,
                });
              }
            }
          } else {
            // Realtime PBR / Native glTF Stage Export (automatically tiles 4K/8K via camera.setViewOffset!)
            const maxPbrTile = Math.min(2048, r.capabilities.maxTextureSize || 2048);
            const usePbrTiled = targetW > maxPbrTile || targetH > maxPbrTile;

            if (usePbrTiled) {
              const cols = Math.ceil(targetW / maxPbrTile);
              const rows = Math.ceil(targetH / maxPbrTile);
              const tot = cols * rows;
              const outCanvas = document.createElement('canvas');
              outCanvas.width = targetW;
              outCanvas.height = targetH;
              const outCtx = outCanvas.getContext('2d');
              if (!outCtx) throw new Error('Unable to allocate high-resolution PBR canvas.');

              r.setPixelRatio(1);
              let tIdx = 0;
              pbrTileLoop: for (let ty = 0; ty < rows; ty++) {
                const y0 = ty * maxPbrTile;
                const th = Math.min(maxPbrTile, targetH - y0);
                for (let tx = 0; tx < cols; tx++) {
                  if (abortSignal?.aborted) break pbrTileLoop;
                  tIdx++;
                  const x0 = tx * maxPbrTile;
                  const tw = Math.min(maxPbrTile, targetW - x0);

                  r.setSize(tw, th, false);
                  c.setViewOffset(targetW, targetH, x0, y0, tw, th);
                  c.updateProjectionMatrix();

                  if (effTransparent) {
                    s.background = null;
                    s.fog = null;
                    r.setClearColor(0x000000, 0);
                    if (studioFloorMeshRef.current) studioFloorMeshRef.current.visible = false;
                    if (groundShadowMeshRef.current && (rs.studioFloorMode || 'matte') === 'shadow') {
                      groundShadowMeshRef.current.visible = true;
                    }
                    r.render(s, c);
                  } else {
                    applyBackdropToScene(tw, th, true);
                    r.render(s, c);
                  }

                  outCtx.drawImage(r.domElement, 0, 0, tw, th, x0, y0, tw, th);
                  onProgress?.({
                    engine: 'pbr',
                    currentSample: 1,
                    totalSamples: 1,
                    currentTile: tIdx,
                    totalTiles: tot,
                    percent: Math.min(99, Math.round((tIdx / tot) * 100)),
                    width: targetW,
                    height: targetH,
                  });
                  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
                }
              }

              if (!abortSignal?.aborted) {
                resultPayload = (await canvasToPngBlob(outCanvas)) || outCanvas.toDataURL('image/png');
                onProgress?.({
                  engine: 'pbr',
                  currentSample: 1,
                  totalSamples: 1,
                  currentTile: tot,
                  totalTiles: tot,
                  percent: 100,
                  width: targetW,
                  height: targetH,
                });
              }
            } else {
              r.setPixelRatio(1);
              r.setSize(targetW, targetH, false);
              if (composerRef.current) {
                composerRef.current.setPixelRatio(1);
                composerRef.current.setSize(targetW, targetH);
              }
              if (bloomPassRef.current) {
                bloomPassRef.current.resolution.set(targetW, targetH);
              }
              if (focusPassRef.current) {
                focusPassRef.current.uniforms.uInvResolution.value.set(1 / Math.max(1, targetW), 1 / Math.max(1, targetH));
              }

              if (effTransparent) {
                s.background = null;
                s.fog = null;
                r.setClearColor(0x000000, 0);
                if (studioFloorMeshRef.current) studioFloorMeshRef.current.visible = false;
                if (groundShadowMeshRef.current && (rs.studioFloorMode || 'matte') === 'shadow') {
                  groundShadowMeshRef.current.visible = true;
                }
                r.render(s, c);
              } else {
                applyBackdropToScene(targetW, targetH, true);
                if (useComposer && composerRef.current) {
                  composerRef.current.render();
                } else {
                  r.render(s, c);
                }
              }

              resultPayload = (await canvasToPngBlob(r.domElement)) || r.domElement.toDataURL('image/png');
              onProgress?.({
                engine: 'pbr',
                currentSample: 1,
                totalSamples: 1,
                percent: 100,
                width: targetW,
                height: targetH,
              });
            }
          }
        } finally {
          if (usePathTracer && pathTracerRef.current) {
            pathTracerRef.current.resetTileRegion();
            if (prevPtTargetSamples !== null) {
              pathTracerRef.current.targetSamples = prevPtTargetSamples;
            }
            pathTracerRef.current.resetAccumulation(r);
            ptLastCamHashRef.current = '';
            ptLastReportedSamplesRef.current = -1;
          }

          // Restore live viewport dimensions & state cleanly
          if (c instanceof THREE.PerspectiveCamera) {
            c.aspect = prevAspect;
          } else if (prevOrthoBounds) {
            c.left = prevOrthoBounds.left;
            c.right = prevOrthoBounds.right;
            c.top = prevOrthoBounds.top;
            c.bottom = prevOrthoBounds.bottom;
          }
          if (prevView && prevView.enabled) {
            c.setViewOffset(
              prevView.fullWidth,
              prevView.fullHeight,
              prevView.offsetX,
              prevView.offsetY,
              prevView.width,
              prevView.height
            );
          } else {
            c.clearViewOffset();
            c.updateProjectionMatrix();
          }
          r.setPixelRatio(prevPixelRatio);
          r.setSize(prevSize.x, prevSize.y, false);
          if (composerRef.current) {
            composerRef.current.setPixelRatio(prevPixelRatio);
            composerRef.current.setSize(prevSize.x, prevSize.y);
          }
          if (bloomPassRef.current) {
            bloomPassRef.current.resolution.set(prevSize.x, prevSize.y);
          }
          if (focusPassRef.current) {
            focusPassRef.current.uniforms.uInvResolution.value.set(1 / Math.max(1, prevSize.x), 1 / Math.max(1, prevSize.y));
          }

          s.background = prevBg;
          s.fog = prevFog;
          applyBackdropToScene(prevSize.x, prevSize.y);
          if (gridHelperRef.current) gridHelperRef.current.visible = prevGrid;
          if (studioFloorMeshRef.current) studioFloorMeshRef.current.visible = prevStudioFloor;
          if (boundingBoxRef.current) boundingBoxRef.current.visible = prevBound;
          if (tcHelperRef.current) tcHelperRef.current.visible = prevGizmo;
          if (cursorGroupRef.current) cursorGroupRef.current.visible = prevCursor;
          if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = prevMultiPreview;
          if (selectionMeshRef.current) selectionMeshRef.current.visible = prevSelectionMesh;
          if (selectionBoundsRef.current) selectionBoundsRef.current.visible = prevSelectionBounds;
          if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = prevMirrorCursor;
          if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = prevEraseTarget;
          if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = prevMirrorPlane;
          if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = prevSlicePlane;
          if (blueprintGroupRef.current) blueprintGroupRef.current.visible = prevBlueprints;
          if (pivotMarkerRef.current) pivotMarkerRef.current.visible = prevPivot;
          if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = prevOnionPrev;
          if (onionNextGroupRef.current) onionNextGroupRef.current.visible = prevOnionNext;
          isCameraExportingRef.current = false;
        }

        return resultPayload;
      });
    }

    // Register Static & Animated Multi-Angle Transparent Sprite-Sheet Renderer (1 / 4 / 8 Directions × N Animation Frames)
    if (onRegisterSpriteSheetHandler) {
      onRegisterSpriteSheetHandler((options: SpriteSheetExportOptions) => {
        if (!rendererRef.current || !sceneRef.current) return null;
        const r = rendererRef.current;
        const s = sceneRef.current;
        const prevSize = r.getSize(new THREE.Vector2());
        const prevPixelRatio = r.getPixelRatio();

        const tileSize = options.tileSize || 128;
        const directions = options.directions || 4;
        const cameraStyle = options.cameraStyle || 'iso';

        const selectedClip = options.clipId
          ? clipsRef.current.find(cl => cl.id === options.clipId) || null
          : null;
        const effectiveFrames = selectedClip
          ? Math.max(1, Math.min(24, Math.round(options.frameCount || 8)))
          : 1;
        const clipDuration = Math.max(0.05, selectedClip?.duration ?? 1);

        // Snapshot live node transforms & fluid time so animation sampling restores cleanly afterwards
        const savedNodeTransforms = new Map<
          string,
          { pos: THREE.Vector3; rot: THREE.Euler }
        >();
        nodeGroupsRef.current.forEach((grp, id) => {
          savedNodeTransforms.set(id, {
            pos: grp.position.clone(),
            rot: grp.rotation.clone(),
          });
        });
        const prevFluidTime = fluidTimeRef.current;

        const prevBg = s.background;
        const prevFog = s.fog;
        const prevGrid = gridHelperRef.current?.visible ?? false;
        const prevStudioFloor = studioFloorMeshRef.current?.visible ?? false;
        const prevGroundShadow = groundShadowMeshRef.current?.visible ?? false;
        const prevScaleRuler = scaleRulerGroupRef.current?.visible ?? false;
        const prevBound = boundingBoxRef.current?.visible ?? false;
        const prevGizmo = tcHelperRef.current?.visible ?? false;
        const prevCursor = cursorGroupRef.current?.visible ?? false;
        const prevEraseTarget = eraseTargetGroupRef.current?.visible ?? false;
        const prevMultiPreview = multiPreviewMeshRef.current?.visible ?? false;
        const prevSelectionMesh = selectionMeshRef.current?.visible ?? false;
        const prevSelectionBounds = selectionBoundsRef.current?.visible ?? false;
        const prevMirrorCursor = mirrorCursorGroupRef.current?.visible ?? false;
        const prevMirrorPlane = mirrorPlaneMeshRef.current?.visible ?? false;
        const prevSlicePlane = slicePlaneMeshRef.current?.visible ?? false;
        const prevBlueprints = blueprintGroupRef.current?.visible ?? false;
        const prevPivot = pivotMarkerRef.current?.visible ?? false;
        const prevOnionPrev = onionPrevGroupRef.current?.visible ?? false;
        const prevOnionNext = onionNextGroupRef.current?.visible ?? false;

        if (gridHelperRef.current) gridHelperRef.current.visible = false;
        if (studioFloorMeshRef.current) studioFloorMeshRef.current.visible = false;
        if (groundShadowMeshRef.current) groundShadowMeshRef.current.visible = false;
        if (scaleRulerGroupRef.current) scaleRulerGroupRef.current.visible = false;
        if (boundingBoxRef.current) boundingBoxRef.current.visible = false;
        if (tcHelperRef.current) tcHelperRef.current.visible = false;
        if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
        if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
        if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
        if (selectionMeshRef.current) selectionMeshRef.current.visible = false;
        if (selectionBoundsRef.current) selectionBoundsRef.current.visible = false;
        if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
        if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
        if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = false;
        if (blueprintGroupRef.current) blueprintGroupRef.current.visible = false;
        if (pivotMarkerRef.current) pivotMarkerRef.current.visible = false;
        if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = false;
        if (onionNextGroupRef.current) onionNextGroupRef.current.visible = false;

        s.background = null;
        s.fog = null;
        r.setClearColor(0x000000, 0);
        r.setPixelRatio(1);
        r.setSize(tileSize, tileSize, false);

        const bounds = computeSceneRulerBounds(nodesRef.current, isolatedNodeIdSnapRef.current);
        const cx = bounds.hasContent ? (bounds.minX + bounds.maxX) * 0.5 : 0;
        const cy = bounds.hasContent ? Math.max(1, bounds.maxY) * 0.5 : 16;
        const cz = bounds.hasContent ? (bounds.minZ + bounds.maxZ) * 0.5 : 0;
        const spanX = bounds.hasContent ? bounds.maxX - bounds.minX : 32;
        const spanY = bounds.hasContent ? Math.max(1, bounds.maxY) : 32;
        const spanZ = bounds.hasContent ? bounds.maxZ - bounds.minZ : 32;
        const diag = Math.max(8, Math.hypot(spanX, spanY, spanZ));
        // Slight extra margin when animated so swinging limbs/weapons never clip tile edges
        const halfExtent = diag * (effectiveFrames > 1 ? 0.64 : 0.58);
        const dist = diag * 2.2;
        const elevRad =
          cameraStyle === 'side'
            ? 0
            : cameraStyle === 'dimetric'
              ? THREE.MathUtils.degToRad(30)
              : Math.atan(1 / Math.SQRT2);

        const isoCam = new THREE.OrthographicCamera(
          -halfExtent,
          halfExtent,
          halfExtent,
          -halfExtent,
          0.1,
          Math.max(1000, dist * 4)
        );
        isoCam.up.set(0, 1, 0);

        const anglesDeg =
          directions === 1
            ? cameraStyle === 'side'
              ? [90]
              : [45]
            : directions === 4
              ? [45, 135, 225, 315]
              : [0, 45, 90, 135, 180, 225, 270, 315];

        const directionLabels =
          directions === 1
            ? [cameraStyle === 'side' ? 'side' : 'se']
            : directions === 4
              ? ['se', 'ne', 'nw', 'sw']
              : ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw'];

        // Static pose → classic horizontal strip (cols = directions, rows = 1)
        // Animated clip → standard game-engine grid (cols = frames, rows = directions)
        const isAnimated = effectiveFrames > 1;
        const columns = isAnimated ? effectiveFrames : anglesDeg.length;
        const rows = isAnimated ? anglesDeg.length : 1;

        const sheetCanvas = document.createElement('canvas');
        sheetCanvas.width = tileSize * columns;
        sheetCanvas.height = tileSize * rows;
        const ctx = sheetCanvas.getContext('2d');

        // Pre-sort animation tracks once for fast sampling
        const sortedTracks = new Map<string, AnimationClip['tracks'][string]>();
        if (selectedClip) {
          Object.entries(selectedClip.tracks).forEach(([nodeId, kfs]) => {
            if (kfs && kfs.length > 0) {
              sortedTracks.set(nodeId, [...kfs].sort((a, b) => a.time - b.time));
            }
          });
        }

        const qPrev = new THREE.Quaternion();
        const qNext = new THREE.Quaternion();
        const qRes = new THREE.Quaternion();
        const eTmp = new THREE.Euler();

        const applyClipPoseAt = (animTime: number) => {
          if (!selectedClip) return;
          sortedTracks.forEach((sorted, nodeId) => {
            const grp = nodeGroupsRef.current.get(nodeId);
            if (!grp || sorted.length === 0) return;

            let prev = sorted[0];
            let next = sorted[sorted.length - 1];
            for (let i = 0; i < sorted.length; i++) {
              if (sorted[i].time <= animTime) prev = sorted[i];
              if (sorted[i].time >= animTime) {
                next = sorted[i];
                break;
              }
            }

            const span = next.time - prev.time;
            if (prev === next || span <= 1e-6) {
              grp.position.set(prev.position[0], prev.position[1], prev.position[2]);
              grp.rotation.set(
                THREE.MathUtils.degToRad(prev.rotation[0]),
                THREE.MathUtils.degToRad(prev.rotation[1]),
                THREE.MathUtils.degToRad(prev.rotation[2])
              );
            } else {
              const rawT = Math.max(0, Math.min(1, (animTime - prev.time) / span));
              const easedT = applyKeyframeEasing(rawT, prev.easing);
              grp.position.set(
                THREE.MathUtils.lerp(prev.position[0], next.position[0], easedT),
                THREE.MathUtils.lerp(prev.position[1], next.position[1], easedT),
                THREE.MathUtils.lerp(prev.position[2], next.position[2], easedT)
              );
              eTmp.set(
                THREE.MathUtils.degToRad(prev.rotation[0]),
                THREE.MathUtils.degToRad(prev.rotation[1]),
                THREE.MathUtils.degToRad(prev.rotation[2])
              );
              qPrev.setFromEuler(eTmp);
              eTmp.set(
                THREE.MathUtils.degToRad(next.rotation[0]),
                THREE.MathUtils.degToRad(next.rotation[1]),
                THREE.MathUtils.degToRad(next.rotation[2])
              );
              qNext.setFromEuler(eTmp);
              qRes.copy(qPrev).slerp(qNext, easedT);
              eTmp.setFromQuaternion(qRes, 'XYZ');
              grp.rotation.copy(eTmp);
            }
          });
          // Advance water & voxel particles seamlessly across animation frames too
          nodeRenderStatesRef.current.forEach((st) => {
            if (st.fluidMat?.userData?.fluidUniforms) {
              st.fluidMat.userData.fluidUniforms.uTime.value = animTime;
            }
          });
          particleSystemRef.current?.update(
            particleEmittersRef.current,
            animTime,
            nodeGroupsRef.current,
            null,
            false
          );
          s.updateMatrixWorld(true);
        };

        if (ctx) {
          ctx.clearRect(0, 0, sheetCanvas.width, sheetCanvas.height);
          const cosEl = Math.cos(elevRad);
          const sinEl = Math.sin(elevRad);

          for (let f = 0; f < effectiveFrames; f++) {
            if (selectedClip) {
              const animTime = effectiveFrames > 1 ? (f / effectiveFrames) * clipDuration : 0;
              applyClipPoseAt(animTime);
            }

            anglesDeg.forEach((deg, dirIdx) => {
              const rad = THREE.MathUtils.degToRad(deg);
              isoCam.position.set(
                cx + Math.sin(rad) * cosEl * dist,
                cy + sinEl * dist,
                cz + Math.cos(rad) * cosEl * dist
              );
              isoCam.lookAt(cx, cy, cz);
              isoCam.updateProjectionMatrix();
              isoCam.updateMatrixWorld(true);
              r.clear();
              r.render(s, isoCam);

              const col = isAnimated ? f : dirIdx;
              const row = isAnimated ? dirIdx : 0;
              ctx.drawImage(r.domElement, col * tileSize, row * tileSize, tileSize, tileSize);
            });
          }
        }

        const sheetUrl = sheetCanvas.toDataURL('image/png');

        // Restore live viewport state & node transforms cleanly
        savedNodeTransforms.forEach((tr, id) => {
          const grp = nodeGroupsRef.current.get(id);
          if (grp) {
            grp.position.copy(tr.pos);
            grp.rotation.copy(tr.rot);
          }
        });
        nodeRenderStatesRef.current.forEach((st) => {
          if (st.fluidMat?.userData?.fluidUniforms) {
            st.fluidMat.userData.fluidUniforms.uTime.value = prevFluidTime;
          }
        });
        particleSystemRef.current?.update(
          particleEmittersRef.current,
          prevFluidTime,
          nodeGroupsRef.current,
          selectedEmitterIdRef.current,
          Boolean(selectedEmitterIdRef.current)
        );
        s.updateMatrixWorld(true);

        r.setPixelRatio(prevPixelRatio);
        r.setSize(prevSize.x, prevSize.y, false);
        s.background = prevBg;
        s.fog = prevFog;
        applyBackdropToScene(prevSize.x, prevSize.y);
        if (gridHelperRef.current) gridHelperRef.current.visible = prevGrid;
        if (studioFloorMeshRef.current) studioFloorMeshRef.current.visible = prevStudioFloor;
        if (groundShadowMeshRef.current) groundShadowMeshRef.current.visible = prevGroundShadow;
        if (scaleRulerGroupRef.current) scaleRulerGroupRef.current.visible = prevScaleRuler;
        if (boundingBoxRef.current) boundingBoxRef.current.visible = prevBound;
        if (tcHelperRef.current) tcHelperRef.current.visible = prevGizmo;
        if (cursorGroupRef.current) cursorGroupRef.current.visible = prevCursor;
        if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = prevEraseTarget;
        if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = prevMultiPreview;
        if (selectionMeshRef.current) selectionMeshRef.current.visible = prevSelectionMesh;
        if (selectionBoundsRef.current) selectionBoundsRef.current.visible = prevSelectionBounds;
        if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = prevMirrorCursor;
        if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = prevMirrorPlane;
        if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = prevSlicePlane;
        if (blueprintGroupRef.current) blueprintGroupRef.current.visible = prevBlueprints;
        if (pivotMarkerRef.current) pivotMarkerRef.current.visible = prevPivot;
        if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = prevOnionPrev;
        if (onionNextGroupRef.current) onionNextGroupRef.current.visible = prevOnionNext;

        return {
          dataUrl: sheetUrl,
          width: sheetCanvas.width,
          height: sheetCanvas.height,
          tileSize,
          columns,
          rows,
          directionLabels,
          frameCount: effectiveFrames,
          clipName: selectedClip ? selectedClip.name : null,
          fps: selectedClip ? Number((effectiveFrames / clipDuration).toFixed(2)) : 0,
          cameraStyle,
        };
      });
    }

    // Register Studio Video Recorder (.webm): 360° Orbit OR Fixed Angle + Animation Clip + Logo Watermark
    if (onRegisterTurntableHandler) {
      onRegisterTurntableHandler(async (config: TurntableExportConfig, onProgress) => {
        const r = rendererRef.current;
        const s = sceneRef.current;
        const c = cameraRef.current;
        const ctrl = orbitControlsRef.current;
        if (!r || !s || !c || !ctrl) return null;

        isCameraExportingRef.current = true;

        // Preload optional logo watermark image before starting export
        let logoImg: HTMLImageElement | null = null;
        if (config.logoDataUrl) {
          logoImg = await new Promise<HTMLImageElement | null>((res) => {
            const img = new Image();
            img.onload = () => res(img);
            img.onerror = () => res(null);
            img.src = config.logoDataUrl!;
          });
        }

        const prevCamPos = c.position.clone();
        const prevTarget = ctrl.target.clone();
        const prevControlsEnabled = ctrl.enabled;
        const prevPixelRatio = r.getPixelRatio();
        const prevSize = new THREE.Vector2();
        r.getSize(prevSize);
        const isPerspTt = c instanceof THREE.PerspectiveCamera;
        const prevAspect = isPerspTt ? c.aspect : 1;
        const prevOrthoBounds = !isPerspTt
          ? { left: c.left, right: c.right, top: c.top, bottom: c.bottom }
          : null;
        const prevView = c.view ? { ...c.view } : null;

        // Snapshot current node transforms so any animation playback restores cleanly afterwards
        const savedNodeTransforms = new Map<
          string,
          { pos: THREE.Vector3; rot: THREE.Euler }
        >();
        nodeGroupsRef.current.forEach((grp, id) => {
          savedNodeTransforms.set(id, {
            pos: grp.position.clone(),
            rot: grp.rotation.clone(),
          });
        });

        const prevGrid = gridHelperRef.current?.visible ?? false;
        const prevBound = boundingBoxRef.current?.visible ?? false;
        const prevGizmo = tcHelperRef.current?.visible ?? false;
        const prevCursor = cursorGroupRef.current?.visible ?? false;
        const prevEraseTarget = eraseTargetGroupRef.current?.visible ?? false;
        const prevMultiPreview = multiPreviewMeshRef.current?.visible ?? false;
        const prevSelectionMesh = selectionMeshRef.current?.visible ?? false;
        const prevSelectionBounds = selectionBoundsRef.current?.visible ?? false;
        const prevMirrorCursor = mirrorCursorGroupRef.current?.visible ?? false;
        const prevMirrorPlane = mirrorPlaneMeshRef.current?.visible ?? false;
        const prevSlicePlane = slicePlaneMeshRef.current?.visible ?? false;
        const prevBlueprints = blueprintGroupRef.current?.visible ?? false;
        const prevPivot = pivotMarkerRef.current?.visible ?? false;
        const prevOnionPrev = onionPrevGroupRef.current?.visible ?? false;
        const prevOnionNext = onionNextGroupRef.current?.visible ?? false;
        const prevRuler = scaleRulerGroupRef.current?.visible ?? false;

        if (gridHelperRef.current) gridHelperRef.current.visible = false;
        if (boundingBoxRef.current) boundingBoxRef.current.visible = false;
        if (tcHelperRef.current) tcHelperRef.current.visible = false;
        if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
        if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
        if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
        if (selectionMeshRef.current) selectionMeshRef.current.visible = false;
        if (selectionBoundsRef.current) selectionBoundsRef.current.visible = false;
        if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
        if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
        if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = false;
        if (blueprintGroupRef.current) blueprintGroupRef.current.visible = false;
        if (pivotMarkerRef.current) pivotMarkerRef.current.visible = false;
        if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = false;
        if (onionNextGroupRef.current) onionNextGroupRef.current.visible = false;
        if (scaleRulerGroupRef.current) scaleRulerGroupRef.current.visible = false;
        ctrl.enabled = false;

        const restoreAll = () => {
          c.position.copy(prevCamPos);
          ctrl.target.copy(prevTarget);
          c.lookAt(prevTarget);
          if (c instanceof THREE.PerspectiveCamera) {
            c.aspect = prevAspect;
          } else if (prevOrthoBounds) {
            c.left = prevOrthoBounds.left;
            c.right = prevOrthoBounds.right;
            c.top = prevOrthoBounds.top;
            c.bottom = prevOrthoBounds.bottom;
          }
          if (prevView && prevView.enabled) {
            c.setViewOffset(
              prevView.fullWidth,
              prevView.fullHeight,
              prevView.offsetX,
              prevView.offsetY,
              prevView.width,
              prevView.height
            );
          } else {
            c.clearViewOffset();
            c.updateProjectionMatrix();
          }

          r.setPixelRatio(prevPixelRatio);
          r.setSize(prevSize.x, prevSize.y, false);
          if (composerRef.current) {
            composerRef.current.setPixelRatio(prevPixelRatio);
            composerRef.current.setSize(prevSize.x, prevSize.y);
          }
          if (bloomPassRef.current) {
            bloomPassRef.current.resolution.set(prevSize.x, prevSize.y);
          }
          if (focusPassRef.current) {
            focusPassRef.current.uniforms.uInvResolution.value.set(
              1 / Math.max(1, prevSize.x),
              1 / Math.max(1, prevSize.y)
            );
          }
          applyBackdropToScene(prevSize.x, prevSize.y);

          ctrl.enabled = prevControlsEnabled;
          ctrl.update();

          savedNodeTransforms.forEach((tr, id) => {
            const grp = nodeGroupsRef.current.get(id);
            if (grp) {
              grp.position.copy(tr.pos);
              grp.rotation.copy(tr.rot);
            }
          });
          s.updateMatrixWorld(true);

          if (gridHelperRef.current) gridHelperRef.current.visible = prevGrid;
          if (boundingBoxRef.current) boundingBoxRef.current.visible = prevBound;
          if (tcHelperRef.current) tcHelperRef.current.visible = prevGizmo;
          if (cursorGroupRef.current) cursorGroupRef.current.visible = prevCursor;
          if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = prevEraseTarget;
          if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = prevMultiPreview;
          if (selectionMeshRef.current) selectionMeshRef.current.visible = prevSelectionMesh;
          if (selectionBoundsRef.current) selectionBoundsRef.current.visible = prevSelectionBounds;
          if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = prevMirrorCursor;
          if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = prevMirrorPlane;
          if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = prevSlicePlane;
          if (blueprintGroupRef.current) blueprintGroupRef.current.visible = prevBlueprints;
          if (pivotMarkerRef.current) pivotMarkerRef.current.visible = prevPivot;
          if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = prevOnionPrev;
          if (onionNextGroupRef.current) onionNextGroupRef.current.visible = prevOnionNext;
          if (scaleRulerGroupRef.current) scaleRulerGroupRef.current.visible = prevRuler;

          if (pathTracerRef.current) {
            pathTracerRef.current.resetAccumulation(r);
            ptLastCamHashRef.current = '';
            ptLastTransformHashRef.current = '';
            ptLastSettingsHashRef.current = '';
            ptLastReportedSamplesRef.current = -1;
          }
          isCameraExportingRef.current = false;
        };

        const selectedClip = config.clipId
          ? clipsRef.current.find(cl => cl.id === config.clipId) || null
          : null;
        const clipDuration = Math.max(0.05, selectedClip?.duration ?? 1);
        const sortedTracks = new Map<string, AnimationClip['tracks'][string]>();
        if (selectedClip) {
          Object.entries(selectedClip.tracks).forEach(([nodeId, kfs]) => {
            if (kfs && kfs.length > 0) {
              sortedTracks.set(nodeId, [...kfs].sort((a, b) => a.time - b.time));
            }
          });
        }

        const offset = prevCamPos.clone().sub(prevTarget);
        const radiusXZ = Math.max(4, Math.hypot(offset.x, offset.z));
        const startAngle = Math.atan2(offset.x, offset.z);
        const yOffset = offset.y;

        const rs = renderSettingsRef.current;

        // Respect Render Frame & Aspect Ratio (1:1, 9:16, 16:9, or Free) with codec-safe even dimensions (max 1280px edge)
        const { width: rawOutW, height: rawOutH } = getRenderExportDimensions(
          rs.aspectRatio || 'free',
          rs.resolutionPreset || '1080p',
          Math.max(64, prevSize.x),
          Math.max(64, prevSize.y)
        );
        const capScale = Math.min(1, 1280 / Math.max(rawOutW, rawOutH));
        const outW = Math.max(64, Math.floor((rawOutW * capScale) / 2) * 2);
        const outH = Math.max(64, Math.floor((rawOutH * capScale) / 2) * 2);

        const compCanvas = document.createElement('canvas');
        compCanvas.width = outW;
        compCanvas.height = outH;
        const compCtx = compCanvas.getContext('2d');
        if (!compCtx) {
          restoreAll();
          return null;
        }

        // Configure renderer, composer, backdrop, and camera projection to exact output aspect ratio
        c.clearViewOffset();
        if (c instanceof THREE.PerspectiveCamera) {
          c.aspect = outW / outH;
        } else {
          const halfH = (c.top - c.bottom) * 0.5;
          const halfW = halfH * (outW / outH);
          c.left = -halfW;
          c.right = halfW;
          c.top = halfH;
          c.bottom = -halfH;
        }
        c.updateProjectionMatrix();

        r.setPixelRatio(1);
        r.setSize(outW, outH, false);
        if (composerRef.current) {
          composerRef.current.setPixelRatio(1);
          composerRef.current.setSize(outW, outH);
        }
        if (bloomPassRef.current) {
          bloomPassRef.current.resolution.set(outW, outH);
        }
        if (focusPassRef.current) {
          focusPassRef.current.uniforms.uInvResolution.value.set(
            1 / Math.max(1, outW),
            1 / Math.max(1, outH)
          );
        }
        if (rs.backdropMode === 'image') {
          applyBackdropToScene(outW, outH, true);
        }

        const usePtVideo = Boolean(
          personaRef.current === 'render' &&
          (rs.renderEngine || 'pathtracer') === 'pathtracer' &&
          pathTracerRef.current
        );

        const durationSec = Math.max(1, Math.min(15, config.durationSec || 4));
        const fps: 24 | 30 = usePtVideo ? 24 : 30;
        const totalFrames = Math.max(12, Math.round(durationSec * fps));

        // Quality-matched Path Tracer convergence per frame (+ 3-pass À-Trous Wavelet Denoiser!)
        const ptQuality = rs.ptQuality || 'balanced';
        const spp = isSoftwareGlRef.current
          ? (ptQuality === 'ultra' ? 16 : 12)
          : ptQuality === 'ultra'
            ? 44
            : ptQuality === 'fast'
              ? 16
              : 28;

        const qPrev = new THREE.Quaternion();
        const qNext = new THREE.Quaternion();
        const qRes = new THREE.Quaternion();
        const eTmp = new THREE.Euler();

        const applyClipPose = (animTime: number) => {
          if (!selectedClip) return;
          sortedTracks.forEach((sorted, nodeId) => {
            const grp = nodeGroupsRef.current.get(nodeId);
            if (!grp || sorted.length === 0) return;

            let prev = sorted[0];
            let next = sorted[sorted.length - 1];
            for (let i = 0; i < sorted.length; i++) {
              if (sorted[i].time <= animTime) prev = sorted[i];
              if (sorted[i].time >= animTime) {
                next = sorted[i];
                break;
              }
            }

            const span = next.time - prev.time;
            if (prev === next || span <= 1e-6) {
              grp.position.set(prev.position[0], prev.position[1], prev.position[2]);
              grp.rotation.set(
                THREE.MathUtils.degToRad(prev.rotation[0]),
                THREE.MathUtils.degToRad(prev.rotation[1]),
                THREE.MathUtils.degToRad(prev.rotation[2])
              );
            } else {
              const rawT = Math.max(0, Math.min(1, (animTime - prev.time) / span));
              const easedT = applyKeyframeEasing(rawT, prev.easing);
              grp.position.set(
                THREE.MathUtils.lerp(prev.position[0], next.position[0], easedT),
                THREE.MathUtils.lerp(prev.position[1], next.position[1], easedT),
                THREE.MathUtils.lerp(prev.position[2], next.position[2], easedT)
              );
              eTmp.set(
                THREE.MathUtils.degToRad(prev.rotation[0]),
                THREE.MathUtils.degToRad(prev.rotation[1]),
                THREE.MathUtils.degToRad(prev.rotation[2])
              );
              qPrev.setFromEuler(eTmp);
              eTmp.set(
                THREE.MathUtils.degToRad(next.rotation[0]),
                THREE.MathUtils.degToRad(next.rotation[1]),
                THREE.MathUtils.degToRad(next.rotation[2])
              );
              qNext.setFromEuler(eTmp);
              qRes.slerpQuaternions(qPrev, qNext, easedT);
              eTmp.setFromQuaternion(qRes);
              grp.rotation.set(eTmp.x, eTmp.y, eTmp.z);
            }
          });
          s.updateMatrixWorld(true);
        };

        const activeBgTex =
          rs.backdropMode === 'image' ? (bgCanvasTexRef.current || bgImageTexRef.current || null) : null;

        let encoder: Awaited<ReturnType<typeof createCameraFrameEncoder>> | null = null;
        try {
          encoder = await createCameraFrameEncoder(
            {
              format: 'webm',
              engine: usePtVideo ? 'pathtracer' : 'pbr',
              resolution: '720p',
              fps,
              ptSamplesPerFrame: spp,
              loop: true,
              clipId: config.clipId,
              includeLogo: Boolean(config.logoDataUrl),
            },
            outW,
            outH
          );

          if (usePtVideo && pathTracerRef.current) {
            const pt = pathTracerRef.current;
            await pt.waitUntilReady(r);
            pt.syncSceneVoxels(nodesRef.current, isolatedNodeIdRef.current, r);
            pt.syncPalette(paletteRef.current);
            const vScale = isSoftwareGlRef.current ? 0.72 : 1.0;
            pt.resize(
              Math.max(2, Math.round(outW * vScale)),
              Math.max(2, Math.round(outH * vScale))
            );
            pt.syncNodeTransformsAndLights(nodesRef.current, nodeGroupsRef.current, paletteRef.current);
          }

          for (let frame = 0; frame < totalFrames; frame++) {
            const t = frame / totalFrames;

            if (config.spinEnabled) {
              const angle = startAngle + t * Math.PI * 2;
              c.position.set(
                prevTarget.x + Math.sin(angle) * radiusXZ,
                prevTarget.y + yOffset,
                prevTarget.z + Math.cos(angle) * radiusXZ
              );
              c.lookAt(prevTarget);
              c.updateMatrixWorld(true);
            }

            if (selectedClip) {
              applyClipPose((t * durationSec) % clipDuration);
            }

            particleSystemRef.current?.update(
              particleEmittersRef.current,
              t * durationSec,
              nodeGroupsRef.current,
              null,
              false
            );

            if (usePtVideo && pathTracerRef.current) {
              const pt = pathTracerRef.current;
              if (selectedClip) {
                pt.syncNodeTransformsAndLights(nodesRef.current, nodeGroupsRef.current, paletteRef.current);
              }
              pt.syncSettings(
                rs,
                c,
                activeBgTex,
                false,
                sceneBoundsRadiusRef.current,
                pedestalCenterRef.current,
                t * durationSec
              );
              pt.targetSamples = Math.max(pt.targetSamples, spp);
              pt.resetAccumulation(r);

              for (let k = 0; k < spp; k++) {
                pt.renderSample(r, k === spp - 1);
                // Yield briefly mid-frame so browser UI stays smooth and responsive on Chromebooks
                if (k > 0 && k % 8 === 0 && k < spp - 1) {
                  await new Promise(res => setTimeout(res, 0));
                }
              }
            } else {
              const useComposer = Boolean(
                composerRef.current &&
                !isSoftwareGlRef.current &&
                (
                  (rs.bloomGlow && (rs.bloomIntensity ?? 0) > 0.005) ||
                  Boolean(rs.dofEnabled) ||
                  (rs.focusMode || 'off') !== 'off'
                )
              );
              if (useComposer && composerRef.current) {
                composerRef.current.render();
              } else {
                r.render(s, c);
              }
            }

            compCtx.clearRect(0, 0, outW, outH);
            compCtx.drawImage(r.domElement, 0, 0, outW, outH);

            if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
              const scaleFrac = Math.max(0.05, Math.min(0.4, config.logoScale ?? 0.14));
              let drawW = outW * scaleFrac;
              let drawH = drawW * (logoImg.naturalHeight / logoImg.naturalWidth);
              const maxH = outH * 0.35;
              if (drawH > maxH) {
                drawH = maxH;
                drawW = drawH * (logoImg.naturalWidth / logoImg.naturalHeight);
              }
              const margin = Math.round(Math.min(outW, outH) * 0.035);
              let lx = outW - drawW - margin;
              let ly = outH - drawH - margin;
              if (config.logoPosition === 'top-left') {
                lx = margin;
                ly = margin;
              } else if (config.logoPosition === 'top-right') {
                lx = outW - drawW - margin;
                ly = margin;
              } else if (config.logoPosition === 'bottom-left') {
                lx = margin;
                ly = outH - drawH - margin;
              }
              compCtx.save();
              compCtx.globalAlpha = Math.max(0.1, Math.min(1, config.logoOpacity ?? 0.85));
              compCtx.drawImage(logoImg, lx, ly, drawW, drawH);
              compCtx.restore();
            }

            await encoder.addFrame(compCanvas, frame, fps);
            onProgress?.({
              currentFrame: frame + 1,
              totalFrames,
              percent: Math.round(((frame + 1) / totalFrames) * 100),
            });

            await new Promise(res => setTimeout(res, 0));
          }

          const blob = await encoder.finalize();
          restoreAll();
          return blob;
        } catch (err) {
          console.error('Turntable export failed:', err);
          try {
            encoder?.abort();
          } catch {
            // ignore
          }
          restoreAll();
          return null;
        }
      });
    }

    // CAM-1: Register Camera View capture, jump-to-keyframe, and scene bounds helper API
    if (onRegisterCameraHelperApi) {
      onRegisterCameraHelperApi({
        getCurrentView: () => {
          const cam = perspCameraRef.current || (cameraRef.current as THREE.PerspectiveCamera);
          const ctrl = orbitControlsRef.current;
          const pos: [number, number, number] = cam
            ? [
                parseFloat(cam.position.x.toFixed(2)),
                parseFloat(cam.position.y.toFixed(2)),
                parseFloat(cam.position.z.toFixed(2)),
              ]
            : [32, 24, 32];
          const tgt: [number, number, number] = ctrl
            ? [
                parseFloat(ctrl.target.x.toFixed(2)),
                parseFloat(ctrl.target.y.toFixed(2)),
                parseFloat(ctrl.target.z.toFixed(2)),
              ]
            : [0, 8, 0];
          const fov = cam instanceof THREE.PerspectiveCamera ? Math.round(cam.fov) : 45;
          return { position: pos, target: tgt, fov };
        },
        jumpToPose: (position, target, fov) => {
          const cam = perspCameraRef.current;
          const ctrl = orbitControlsRef.current;
          if (!cam || !ctrl) return;
          flyToAnimRef.current.active = false;
          cam.position.set(position[0], position[1], position[2]);
          cam.up.set(0, 1, 0);
          ctrl.target.set(target[0], target[1], target[2]);
          if (typeof fov === 'number' && Number.isFinite(fov)) {
            cam.fov = Math.max(15, Math.min(110, fov));
            cam.updateProjectionMatrix();
          }
          cam.lookAt(ctrl.target);
          ctrl.update();
        },
        smoothFlyToPose: (position, target, fov) => {
          flyToAnimRef.current.targetPos.set(position[0], position[1], position[2]);
          flyToAnimRef.current.targetLook.set(target[0], target[1], target[2]);
          flyToAnimRef.current.targetFov = typeof fov === 'number' && Number.isFinite(fov) ? Math.max(15, Math.min(110, fov)) : null;
          flyToAnimRef.current.active = true;
        },
        getSceneBounds: () => {
          const box = new THREE.Box3();
          nodeGroupsRef.current.forEach((grp) => {
            if (grp.visible) box.expandByObject(grp);
          });
          if (box.isEmpty()) {
            return { center: [0, 12, 0] as [number, number, number], radius: 18 };
          }
          const c = new THREE.Vector3();
          const s = new THREE.Vector3();
          box.getCenter(c);
          box.getSize(s);
          const rad = Math.max(8, s.length() * 0.55);
          return {
            center: [
              parseFloat(c.x.toFixed(2)),
              parseFloat(c.y.toFixed(2)),
              parseFloat(c.z.toFixed(2)),
            ] as [number, number, number],
            radius: rad,
          };
        },
      });
    }

    // CAM-2 + DIR-1: Register Deterministic Frame-by-Frame Camera Path & Multi-Camera Director Exporter
    if (onRegisterCameraExportHandler) {
      onRegisterCameraExportHandler(async (path, config, onProgress, abortSignal, directorProject) => {
        const r = rendererRef.current;
        const s = sceneRef.current;
        const pCam = perspCameraRef.current;
        const ctrl = orbitControlsRef.current;
        if (!r || !s || !pCam || !ctrl) return null;
        const useDirector = Boolean(
          directorProject?.enabled &&
            directorProject.cameras.some((c) => c.path.waypoints.length >= 1)
        );
        if (!useDirector && path.waypoints.length < 2) return null;

        const { width: outW, height: outH } = getCameraExportDimensions(config.resolution, config.format);
        const effectiveFps = config.format === 'gif' ? Math.min(config.fps, 24) : config.fps;
        const duration =
          useDirector && directorProject
            ? Math.max(0.5, directorProject.duration)
            : Math.max(0.5, path.duration);
        const totalFrames = Math.max(2, Math.round(duration * effectiveFps));

        // Optional Logo watermark preload
        let logoImg: HTMLImageElement | null = null;
        const ttCfg = turntableConfigRef.current;
        if (config.includeLogo && ttCfg?.logoDataUrl) {
          logoImg = await new Promise<HTMLImageElement | null>((res) => {
            const img = new Image();
            img.onload = () => res(img);
            img.onerror = () => res(null);
            img.src = ttCfg.logoDataUrl!;
          });
        }

        // Snapshot full renderer, camera, helpers, and node transforms for spotless restore
        const prevCamPos = pCam.position.clone();
        const prevCamQuat = pCam.quaternion.clone();
        const prevCamUp = pCam.up.clone();
        const prevCamFov = pCam.fov;
        const prevCamAspect = pCam.aspect;
        const prevActiveCam = cameraRef.current;
        const prevTarget = ctrl.target.clone();
        const prevControlsEnabled = ctrl.enabled;
        const prevPixelRatio = r.getPixelRatio();
        const prevSize = new THREE.Vector2();
        r.getSize(prevSize);

        const savedNodeTransforms = new Map<string, { pos: THREE.Vector3; rot: THREE.Euler }>();
        nodeGroupsRef.current.forEach((grp, id) => {
          savedNodeTransforms.set(id, {
            pos: grp.position.clone(),
            rot: grp.rotation.clone(),
          });
        });

        const prevGrid = gridHelperRef.current?.visible ?? false;
        const prevBound = boundingBoxRef.current?.visible ?? false;
        const prevGizmo = tcHelperRef.current?.visible ?? false;
        const prevCursor = cursorGroupRef.current?.visible ?? false;
        const prevEraseTarget = eraseTargetGroupRef.current?.visible ?? false;
        const prevMultiPreview = multiPreviewMeshRef.current?.visible ?? false;
        const prevSelectionMesh = selectionMeshRef.current?.visible ?? false;
        const prevSelectionBounds = selectionBoundsRef.current?.visible ?? false;
        const prevMirrorCursor = mirrorCursorGroupRef.current?.visible ?? false;
        const prevMirrorPlane = mirrorPlaneMeshRef.current?.visible ?? false;
        const prevSlicePlane = slicePlaneMeshRef.current?.visible ?? false;
        const prevBlueprints = blueprintGroupRef.current?.visible ?? false;
        const prevPivot = pivotMarkerRef.current?.visible ?? false;
        const prevOnionPrev = onionPrevGroupRef.current?.visible ?? false;
        const prevOnionNext = onionNextGroupRef.current?.visible ?? false;
        const prevRuler = scaleRulerGroupRef.current?.visible ?? false;

        isCameraExportingRef.current = true;
        if (gridHelperRef.current) gridHelperRef.current.visible = false;
        if (boundingBoxRef.current) boundingBoxRef.current.visible = false;
        if (tcHelperRef.current) tcHelperRef.current.visible = false;
        if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
        if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
        if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
        if (selectionMeshRef.current) selectionMeshRef.current.visible = false;
        if (selectionBoundsRef.current) selectionBoundsRef.current.visible = false;
        if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
        if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
        if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = false;
        if (blueprintGroupRef.current) blueprintGroupRef.current.visible = false;
        if (pivotMarkerRef.current) pivotMarkerRef.current.visible = false;
        if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = false;
        if (onionNextGroupRef.current) onionNextGroupRef.current.visible = false;
        if (scaleRulerGroupRef.current) scaleRulerGroupRef.current.visible = false;
        ctrl.enabled = false;

        const prevKeyPos = keyLightRef.current?.position.clone() ?? null;
        const prevKeyIntensity = keyLightRef.current?.intensity ?? 1;
        const prevKeyColor = keyLightRef.current?.color.clone() ?? null;
        const prevAmbientIntensity = ambientLightRef.current?.intensity ?? 0.3;
        const prevSceneFog = s.fog;
        const prevEmissiveMult = renderSettingsRef.current.emissiveMultiplier ?? 1.0;

        const applyExportPbrAtmosphere = (effRs: RenderSettings) => {
          if (keyLightRef.current) {
            keyLightRef.current.intensity = effRs.keyLightIntensity;
            keyLightRef.current.color.set(effRs.keyLightColor || '#ffffff');
            const az = THREE.MathUtils.degToRad(effRs.sunAzimuth ?? 42);
            const el = THREE.MathUtils.degToRad(effRs.sunElevation ?? 54);
            const sunDist = 64;
            keyLightRef.current.position.set(
              Math.cos(el) * Math.sin(az) * sunDist,
              Math.sin(el) * sunDist,
              Math.cos(el) * Math.cos(az) * sunDist
            );
          }
          if (ambientLightRef.current) {
            ambientLightRef.current.intensity = effRs.ambientIntensity * 0.3;
          }
          if (effRs.fogEnabled) {
            s.fog = new THREE.FogExp2(
              effRs.backdropColor || '#111317',
              Math.max(0.0005, Math.min(0.08, effRs.fogDensity ?? 0.008))
            );
          } else {
            s.fog = null;
          }
          if ((effRs.backdropMode || 'solid') === 'solid') {
            s.background = new THREE.Color(effRs.backdropColor || '#111317');
          }
          const emVal = Math.max(0, effRs.emissiveMultiplier ?? 1.0);
          nodeRenderStatesRef.current.forEach((st) => {
            if (st.opaqueMat?.userData?.voxelUniforms?.uEmissiveMultiplier) {
              st.opaqueMat.userData.voxelUniforms.uEmissiveMultiplier.value = emVal;
            }
          });
        };

        const restoreAll = () => {
          pCam.position.copy(prevCamPos);
          pCam.quaternion.copy(prevCamQuat);
          pCam.up.copy(prevCamUp);
          pCam.fov = prevCamFov;
          pCam.aspect = prevCamAspect;
          pCam.clearViewOffset();
          pCam.updateProjectionMatrix();
          cameraRef.current = prevActiveCam;

          r.setPixelRatio(prevPixelRatio);
          r.setSize(prevSize.x, prevSize.y, false);
          if (composerRef.current) {
            composerRef.current.setPixelRatio(prevPixelRatio);
            composerRef.current.setSize(prevSize.x, prevSize.y);
          }
          if (bloomPassRef.current) {
            bloomPassRef.current.resolution.set(prevSize.x, prevSize.y);
          }
          if (focusPassRef.current) {
            focusPassRef.current.uniforms.uInvResolution.value.set(1 / Math.max(1, prevSize.x), 1 / Math.max(1, prevSize.y));
          }
          if (renderPassRef.current && prevActiveCam) {
            renderPassRef.current.camera = prevActiveCam;
          }
          applyBackdropToScene(prevSize.x, prevSize.y);

          if (keyLightRef.current && prevKeyPos && prevKeyColor) {
            keyLightRef.current.position.copy(prevKeyPos);
            keyLightRef.current.intensity = prevKeyIntensity;
            keyLightRef.current.color.copy(prevKeyColor);
          }
          if (ambientLightRef.current) {
            ambientLightRef.current.intensity = prevAmbientIntensity;
          }
          s.fog = prevSceneFog;
          nodeRenderStatesRef.current.forEach((st) => {
            if (st.opaqueMat?.userData?.voxelUniforms?.uEmissiveMultiplier) {
              st.opaqueMat.userData.voxelUniforms.uEmissiveMultiplier.value = prevEmissiveMult;
            }
          });

          ctrl.target.copy(prevTarget);
          ctrl.enabled = prevControlsEnabled;
          ctrl.update();

          savedNodeTransforms.forEach((tr, id) => {
            const grp = nodeGroupsRef.current.get(id);
            if (grp) {
              grp.position.copy(tr.pos);
              grp.rotation.copy(tr.rot);
            }
          });
          s.updateMatrixWorld(true);

          if (gridHelperRef.current) gridHelperRef.current.visible = prevGrid;
          if (boundingBoxRef.current) boundingBoxRef.current.visible = prevBound;
          if (tcHelperRef.current) tcHelperRef.current.visible = prevGizmo;
          if (cursorGroupRef.current) cursorGroupRef.current.visible = prevCursor;
          if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = prevEraseTarget;
          if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = prevMultiPreview;
          if (selectionMeshRef.current) selectionMeshRef.current.visible = prevSelectionMesh;
          if (selectionBoundsRef.current) selectionBoundsRef.current.visible = prevSelectionBounds;
          if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = prevMirrorCursor;
          if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = prevMirrorPlane;
          if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = prevSlicePlane;
          if (blueprintGroupRef.current) blueprintGroupRef.current.visible = prevBlueprints;
          if (pivotMarkerRef.current) pivotMarkerRef.current.visible = prevPivot;
          if (onionPrevGroupRef.current) onionPrevGroupRef.current.visible = prevOnionPrev;
          if (onionNextGroupRef.current) onionNextGroupRef.current.visible = prevOnionNext;
          if (scaleRulerGroupRef.current) scaleRulerGroupRef.current.visible = prevRuler;

          if (pathTracerRef.current) {
            pathTracerRef.current.resetAccumulation(r);
            ptLastCamHashRef.current = '';
            ptLastTransformHashRef.current = '';
            ptLastSettingsHashRef.current = '';
            ptLastReportedSamplesRef.current = -1;
          }
          isCameraExportingRef.current = false;
        };

        // Configure renderer to exact export dimensions & aspect
        cameraRef.current = pCam;
        pCam.clearViewOffset();
        pCam.aspect = outW / outH;
        pCam.updateProjectionMatrix();
        r.setPixelRatio(1);
        r.setSize(outW, outH, false);
        if (composerRef.current) {
          composerRef.current.setPixelRatio(1);
          composerRef.current.setSize(outW, outH);
        }
        if (bloomPassRef.current) {
          bloomPassRef.current.resolution.set(outW, outH);
        }
        if (focusPassRef.current) {
          focusPassRef.current.uniforms.uInvResolution.value.set(1 / Math.max(1, outW), 1 / Math.max(1, outH));
        }
        if (renderPassRef.current) {
          renderPassRef.current.camera = pCam;
        }
        applyBackdropToScene(outW, outH);

        // Prepare optional synced rig animation clip
        const selectedClip = config.clipId
          ? clipsRef.current.find(cl => cl.id === config.clipId) || null
          : null;
        const clipDuration = Math.max(0.05, selectedClip?.duration ?? 1);
        const sortedTracks = new Map<string, AnimationClip['tracks'][string]>();
        if (selectedClip) {
          Object.entries(selectedClip.tracks).forEach(([nodeId, kfs]) => {
            if (kfs && kfs.length > 0) {
              sortedTracks.set(nodeId, [...kfs].sort((a, b) => a.time - b.time));
            }
          });
        }
        const qPrev = new THREE.Quaternion();
        const qNext = new THREE.Quaternion();
        const qRes = new THREE.Quaternion();
        const eTmp = new THREE.Euler();

        const applyClipPose = (animTime: number) => {
          if (!selectedClip) return;
          sortedTracks.forEach((sorted, nodeId) => {
            const grp = nodeGroupsRef.current.get(nodeId);
            if (!grp || sorted.length === 0) return;
            let prev = sorted[0];
            let next = sorted[sorted.length - 1];
            for (let i = 0; i < sorted.length; i++) {
              if (sorted[i].time <= animTime) prev = sorted[i];
              if (sorted[i].time >= animTime) {
                next = sorted[i];
                break;
              }
            }
            const span = next.time - prev.time;
            if (prev === next || span <= 1e-6) {
              grp.position.set(prev.position[0], prev.position[1], prev.position[2]);
              grp.rotation.set(
                THREE.MathUtils.degToRad(prev.rotation[0]),
                THREE.MathUtils.degToRad(prev.rotation[1]),
                THREE.MathUtils.degToRad(prev.rotation[2])
              );
            } else {
              const rawT = Math.max(0, Math.min(1, (animTime - prev.time) / span));
              const easedT = applyKeyframeEasing(rawT, prev.easing);
              grp.position.set(
                THREE.MathUtils.lerp(prev.position[0], next.position[0], easedT),
                THREE.MathUtils.lerp(prev.position[1], next.position[1], easedT),
                THREE.MathUtils.lerp(prev.position[2], next.position[2], easedT)
              );
              eTmp.set(
                THREE.MathUtils.degToRad(prev.rotation[0]),
                THREE.MathUtils.degToRad(prev.rotation[1]),
                THREE.MathUtils.degToRad(prev.rotation[2])
              );
              qPrev.setFromEuler(eTmp);
              eTmp.set(
                THREE.MathUtils.degToRad(next.rotation[0]),
                THREE.MathUtils.degToRad(next.rotation[1]),
                THREE.MathUtils.degToRad(next.rotation[2])
              );
              qNext.setFromEuler(eTmp);
              qRes.slerpQuaternions(qPrev, qNext, easedT);
              eTmp.setFromQuaternion(qRes);
              grp.rotation.set(eTmp.x, eTmp.y, eTmp.z);
            }
          });
          s.updateMatrixWorld(true);
        };

        const compCanvas = document.createElement('canvas');
        compCanvas.width = outW;
        compCanvas.height = outH;
        const compCtx = compCanvas.getContext('2d', { willReadFrequently: config.format === 'gif' });
        if (!compCtx) {
          restoreAll();
          return null;
        }

        let encoder: Awaited<ReturnType<typeof createCameraFrameEncoder>> | null = null;
        try {
          encoder = await createCameraFrameEncoder(config, outW, outH);

          const usePt =
            config.engine === 'pathtracer' &&
            Boolean(pathTracerRef.current);
          const pt = pathTracerRef.current;
          const rs = renderSettingsRef.current;

          if (usePt && pt) {
            await pt.waitUntilReady(r);
            pt.syncSceneVoxels(nodesRef.current, isolatedNodeIdRef.current, r);
            pt.syncPalette(paletteRef.current);
            const ptScale = isSoftwareGlRef.current ? 0.5 : outW >= 1920 ? 0.72 : 0.85;
            pt.resize(
              Math.max(2, Math.round(outW * ptScale)),
              Math.max(2, Math.round(outH * ptScale))
            );
          }

          const startPerf = performance.now();
          const activeBgTex =
            rs.backdropMode === 'image'
              ? bgCanvasTexRef.current || bgImageTexRef.current || null
              : null;

          let outgoingCanvas: HTMLCanvasElement | null = null;
          let outgoingCtx: CanvasRenderingContext2D | null = null;

          const renderCurrentFramePose = (
            poseToRender: ReturnType<typeof sampleCameraPath>,
            frameRs: RenderSettings,
            syncTransformsNow: boolean
          ) => {
            if (poseToRender) {
              applyCameraPoseToThree(pCam, poseToRender);
            }
            if (usePt && pt) {
              if (syncTransformsNow) {
                pt.syncNodeTransformsAndLights(
                  nodesRef.current,
                  nodeGroupsRef.current,
                  paletteRef.current
                );
              }
              pt.syncSettings(
                frameRs,
                pCam,
                activeBgTex,
                false,
                sceneBoundsRadiusRef.current,
                pedestalCenterRef.current
              );
              pt.resetAccumulation(r);
              const spp = Math.max(
                2,
                isSoftwareGlRef.current
                  ? Math.min(4, config.ptSamplesPerFrame)
                  : config.ptSamplesPerFrame
              );
              for (let k = 0; k < spp; k++) {
                pt.renderSample(r, k === spp - 1);
              }
            } else {
              const useComposer = Boolean(
                composerRef.current &&
                !isSoftwareGlRef.current &&
                (
                  (frameRs.bloomGlow && (frameRs.bloomIntensity ?? 0) > 0.005) ||
                  Boolean(frameRs.dofEnabled) ||
                  (frameRs.focusMode || 'off') !== 'off'
                )
              );
              if (useComposer && composerRef.current) {
                composerRef.current.render();
              } else {
                r.render(s, pCam);
              }
            }
          };

          for (let frame = 0; frame < totalFrames; frame++) {
            if (abortSignal.aborted) {
              encoder.abort();
              restoreAll();
              onProgress({
                active: false,
                phase: 'cancelled',
                currentFrame: frame,
                totalFrames,
                message: 'Export cancelled.',
              });
              return null;
            }

            const t = (frame / totalFrames) * duration;
            const dirEval =
              useDirector && directorProject
                ? evaluateDirectorFrame(directorProject, t)
                : null;
            const frameRs =
              dirEval?.atmosphere
                ? applyAtmosphereToRenderSettings(rs, dirEval.atmosphere)
                : rs;

            if (selectedClip) {
              const rigTime = dirEval ? dirEval.remappedTime : t;
              applyClipPose(((rigTime % clipDuration) + clipDuration) % clipDuration);
            }

            particleSystemRef.current?.update(
              particleEmittersRef.current,
              dirEval ? dirEval.remappedTime : t,
              nodeGroupsRef.current,
              null,
              false
            );

            if (dirEval && !usePt) {
              applyExportPbrAtmosphere(frameRs);
            }

            const primaryPose = dirEval ? dirEval.primaryPose : sampleCameraPath(path, t);
            const needTransformsSync = Boolean(selectedClip || frame === 0);

            compCtx.clearRect(0, 0, outW, outH);

            if (dirEval && dirEval.outgoingPose && dirEval.crossfadeAlpha < 0.999) {
              if (!outgoingCanvas) {
                outgoingCanvas = document.createElement('canvas');
                outgoingCanvas.width = outW;
                outgoingCanvas.height = outH;
                outgoingCtx = outgoingCanvas.getContext('2d');
              }
              renderCurrentFramePose(dirEval.outgoingPose, frameRs, needTransformsSync);
              if (outgoingCtx) {
                outgoingCtx.clearRect(0, 0, outW, outH);
                outgoingCtx.drawImage(r.domElement, 0, 0, outW, outH);
              }
              renderCurrentFramePose(primaryPose, frameRs, false);
              if (outgoingCanvas) {
                compCtx.drawImage(outgoingCanvas, 0, 0, outW, outH);
              }
              compCtx.save();
              compCtx.globalAlpha = Math.max(0, Math.min(1, dirEval.crossfadeAlpha));
              compCtx.drawImage(r.domElement, 0, 0, outW, outH);
              compCtx.restore();
            } else {
              renderCurrentFramePose(primaryPose, frameRs, needTransformsSync);
              compCtx.drawImage(r.domElement, 0, 0, outW, outH);
            }

            if (dirEval && dirEval.fadeBlackAlpha > 0.005) {
              compCtx.save();
              compCtx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, Math.max(0, dirEval.fadeBlackAlpha))})`;
              compCtx.fillRect(0, 0, outW, outH);
              compCtx.restore();
            }

            if (logoImg && ttCfg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
              const scaleFrac = Math.max(0.05, Math.min(0.4, ttCfg.logoScale ?? 0.14));
              let drawW = outW * scaleFrac;
              let drawH = drawW * (logoImg.naturalHeight / logoImg.naturalWidth);
              const maxH = outH * 0.35;
              if (drawH > maxH) {
                drawH = maxH;
                drawW = drawH * (logoImg.naturalWidth / logoImg.naturalHeight);
              }
              const margin = Math.round(Math.min(outW, outH) * 0.035);
              let lx = outW - drawW - margin;
              let ly = outH - drawH - margin;
              if (ttCfg.logoPosition === 'top-left') {
                lx = margin;
                ly = margin;
              } else if (ttCfg.logoPosition === 'top-right') {
                lx = outW - drawW - margin;
                ly = margin;
              } else if (ttCfg.logoPosition === 'bottom-left') {
                lx = margin;
                ly = outH - drawH - margin;
              }
              compCtx.save();
              compCtx.globalAlpha = Math.max(0.1, Math.min(1, ttCfg.logoOpacity ?? 0.85));
              compCtx.drawImage(logoImg, lx, ly, drawW, drawH);
              compCtx.restore();
            }

            await encoder.addFrame(compCanvas, frame, effectiveFps);

            const elapsedSec = (performance.now() - startPerf) / 1000;
            const done = frame + 1;
            const eta = done > 0 ? (elapsedSec / done) * (totalFrames - done) : undefined;
            onProgress({
              active: true,
              phase: 'rendering',
              currentFrame: done,
              totalFrames,
              etaSeconds: eta,
            });

            // Yield to browser UI thread so progress updates & Cancel stays snappy
            await new Promise((res) => setTimeout(res, 0));
          }

          onProgress({
            active: true,
            phase: 'encoding',
            currentFrame: totalFrames,
            totalFrames,
            etaSeconds: 0,
          });
          await new Promise((res) => setTimeout(res, 0));

          const blob = await encoder.finalize();
          const ext = encoder.actualExtension;
          restoreAll();
          onProgress({
            active: false,
            phase: 'done',
            currentFrame: totalFrames,
            totalFrames,
            message: `Saved .${ext} (${outW}×${outH}, ${totalFrames} frames).`,
          });
          return { blob, ext };
        } catch (err) {
          encoder?.abort();
          restoreAll();
          onProgress({
            active: false,
            phase: 'error',
            currentFrame: 0,
            totalFrames,
            message: (err as Error).message || 'Camera export failed.',
          });
          return null;
        }
      });
    }

    let lastSyncedW = width;
    let lastSyncedH = height;
    let lastSyncedDpr = renderer.getPixelRatio();
    let lastAppliedShiftX = Number.NaN;
    let lastAppliedViewW = 0;
    let lastAppliedViewH = 0;
    let lastAppliedCam: THREE.Camera | null = null;

    const applyOpticalCenterOffset = (w: number, h: number, shiftX: number) => {
      const activeCam = cameraRef.current;
      if (!activeCam || w <= 0 || h <= 0) return;
      if (
        activeCam === lastAppliedCam &&
        Math.abs(shiftX - lastAppliedShiftX) < 0.02 &&
        w === lastAppliedViewW &&
        h === lastAppliedViewH
      ) {
        return;
      }
      lastAppliedCam = activeCam;
      lastAppliedShiftX = shiftX;
      lastAppliedViewW = w;
      lastAppliedViewH = h;
      if (Math.abs(shiftX) < 0.05) {
        activeCam.clearViewOffset();
        activeCam.updateProjectionMatrix();
      } else {
        activeCam.setViewOffset(w, h, -shiftX, 0, w, h);
      }
    };

    const syncRendererAndCamera = () => {
      const activeCam = cameraRef.current;
      if (!containerRef.current || !rendererRef.current || !activeCam) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      if (w <= 0 || h <= 0) return;

      const baseDpr = isSoftwareGlRef.current ? 1 : Math.min(window.devicePixelRatio, 1.5);
      const targetDpr = isSoftwareGlRef.current
        ? 1
        : Math.max(0.75, Math.min(baseDpr, parseFloat((baseDpr * adaptiveDprScaleRef.current).toFixed(2))));
      const nextAspect = w / h;

      const camAspectMismatch =
        activeCam instanceof THREE.PerspectiveCamera
          ? Math.abs(activeCam.aspect - nextAspect) > 0.0005
          : Math.abs((activeCam.right - activeCam.left) / Math.max(0.0001, activeCam.top - activeCam.bottom) - nextAspect) > 0.0005;

      if (
        w !== lastSyncedW ||
        h !== lastSyncedH ||
        targetDpr !== lastSyncedDpr ||
        camAspectMismatch
      ) {
        lastSyncedW = w;
        lastSyncedH = h;
        lastSyncedDpr = targetDpr;
        if (perspCameraRef.current) {
          perspCameraRef.current.aspect = nextAspect;
          perspCameraRef.current.updateProjectionMatrix();
        }
        if (orthoCameraRef.current) {
          const halfH = orthoFrustumHeightRef.current * 0.5;
          const halfW = halfH * nextAspect;
          orthoCameraRef.current.left = -halfW;
          orthoCameraRef.current.right = halfW;
          orthoCameraRef.current.top = halfH;
          orthoCameraRef.current.bottom = -halfH;
          orthoCameraRef.current.updateProjectionMatrix();
        }
        rendererRef.current.setPixelRatio(targetDpr);
        rendererRef.current.setSize(w, h, false);
        if (composerRef.current) {
          composerRef.current.setPixelRatio(targetDpr);
          composerRef.current.setSize(w, h);
        }
        if (bloomPassRef.current) {
          bloomPassRef.current.resolution.set(w, h);
        }
        if (focusPassRef.current) {
          focusPassRef.current.uniforms.uInvResolution.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
        }
        applyBackdropToScene(w, h);
        applyOpticalCenterOffset(w, h, currentViewShiftXRef.current);
      }
    };

    // Animation Loop
    let animationFrameId: number;
    let lastFrameTime = performance.now();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      if (isCameraExportingRef.current) return;
      const now = performance.now();
      const rawFrameMs = Math.min(250, Math.max(1, now - lastFrameTime));
      const delta = Math.min(Math.max(rawFrameMs / 1000, 0), 0.1);
      lastFrameTime = now;

      // Adaptive GPU DPR protection: gently scale down DPR on sustained <26 FPS (e.g. older GPUs), restore when smooth
      const isPtActive =
        (personaRef.current === 'render' || isShowcaseModeRef.current) &&
        (renderSettingsRef.current.renderEngine || 'pathtracer') === 'pathtracer';
      if (!isSoftwareGlRef.current && !document.hidden && !isPtActive) {
        const ema = emaFrameMsRef.current * 0.9 + rawFrameMs * 0.1;
        emaFrameMsRef.current = ema;
        if (ema > 38) {
          slowFrameStreakRef.current += 1;
          fastFrameStreakRef.current = 0;
          if (slowFrameStreakRef.current >= 28 && adaptiveDprScaleRef.current > 0.72) {
            adaptiveDprScaleRef.current = Math.max(0.72, parseFloat((adaptiveDprScaleRef.current - 0.14).toFixed(2)));
            slowFrameStreakRef.current = 0;
          }
        } else if (ema < 20) {
          fastFrameStreakRef.current += 1;
          slowFrameStreakRef.current = 0;
          if (fastFrameStreakRef.current >= 75 && adaptiveDprScaleRef.current < 1.0) {
            adaptiveDprScaleRef.current = Math.min(1.0, parseFloat((adaptiveDprScaleRef.current + 0.14).toFixed(2)));
            fastFrameStreakRef.current = 0;
          }
        }
      }

      syncRendererAndCamera();
      fluidTimeRef.current += delta;
      const showParticleHelper = Boolean(
        selectedEmitterIdRef.current &&
          !isShowcaseModeRef.current &&
          !isPlayModeRef.current &&
          !isCameraPreviewRef.current &&
          !isCameraExportingRef.current
      );
      particleSystemRef.current?.update(
        particleEmittersRef.current,
        fluidTimeRef.current,
        nodeGroupsRef.current,
        selectedEmitterIdRef.current,
        showParticleHelper
      );

      // Smoothly keep optical orbit center aligned with visible gap between open side panels (1:1 across all modes!)
      const targetShiftX = (leftInsetRef.current - rightInsetRef.current) / 2;
      const prevShift = currentViewShiftXRef.current;
      const alpha = 1 - Math.exp(-14 * Math.max(delta, 0.001));
      const nextShift =
        Math.abs(targetShiftX - prevShift) < 0.05
          ? targetShiftX
          : prevShift + (targetShiftX - prevShift) * alpha;
      currentViewShiftXRef.current = nextShift;
      applyOpticalCenterOffset(lastSyncedW, lastSyncedH, nextShift);

      // Update animated water uTime uniform across all node shared fluid materials
      nodeRenderStatesRef.current.forEach(state => {
        if (state.fluidMat?.userData?.fluidUniforms) {
          state.fluidMat.userData.fluidUniforms.uTime.value = fluidTimeRef.current;
        }
      });

      // Minecraft-style 6-voxel 1st-Person Play Mode: walk, 1-voxel auto-step, jump & double-space flight
      if (isPlayModeRef.current && cameraRef.current) {
        const cam = cameraRef.current;
        const pos = playPosRef.current;
        const yaw = playYawRef.current;
        const pitch = playPitchRef.current;
        const solidCells = playSolidCellsRef.current;
        const isFlying = isPlayFlyingRef.current;

        const PLAYER_RADIUS = 0.42;
        const PLAYER_HEIGHT = 5.85;

        const collidesAt = (px: number, py: number, pz: number) => {
          const minX = Math.floor(px - PLAYER_RADIUS);
          const maxX = Math.floor(px + PLAYER_RADIUS);
          const minY = Math.floor(py + 0.002);
          const maxY = Math.floor(py + PLAYER_HEIGHT - 0.002);
          const minZ = Math.floor(pz - PLAYER_RADIUS);
          const maxZ = Math.floor(pz + PLAYER_RADIUS);
          for (let ix = minX; ix <= maxX; ix++) {
            for (let iy = minY; iy <= maxY; iy++) {
              for (let iz = minZ; iz <= maxZ; iz++) {
                if (solidCells.has(`${ix},${iy},${iz}`)) return true;
              }
            }
          }
          return false;
        };

        // Exact top-down swept floor query: detects supporting voxel tops
        const findLandingTopY = (px: number, fromY: number, toY: number, pz: number): number | null => {
          const minX = Math.floor(px - PLAYER_RADIUS);
          const maxX = Math.floor(px + PLAYER_RADIUS);
          const minZ = Math.floor(pz - PLAYER_RADIUS);
          const maxZ = Math.floor(pz + PLAYER_RADIUS);
          const topCell = Math.floor(fromY - 0.001);
          const botCell = Math.floor(toY - 0.001);
          for (let iy = topCell; iy >= botCell; iy--) {
            for (let ix = minX; ix <= maxX; ix++) {
              for (let iz = minZ; iz <= maxZ; iz++) {
                if (solidCells.has(`${ix},${iy},${iz}`)) {
                  return iy + 1;
                }
              }
            }
          }
          return null;
        };

        // Exact bottom-up swept ceiling query when jumping or ascending
        const findCeilingBottomY = (px: number, fromY: number, toY: number, pz: number): number | null => {
          const minX = Math.floor(px - PLAYER_RADIUS);
          const maxX = Math.floor(px + PLAYER_RADIUS);
          const minZ = Math.floor(pz - PLAYER_RADIUS);
          const maxZ = Math.floor(pz + PLAYER_RADIUS);
          const startCell = Math.floor(fromY + PLAYER_HEIGHT - 0.001);
          const endCell = Math.floor(toY + PLAYER_HEIGHT - 0.001);
          for (let iy = startCell; iy <= endCell; iy++) {
            for (let ix = minX; ix <= maxX; ix++) {
              for (let iz = minZ; iz <= maxZ; iz++) {
                if (solidCells.has(`${ix},${iy},${iz}`)) {
                  return iy;
                }
              }
            }
          }
          return null;
        };

        const tryMoveHorizontal = (dx: number, dz: number) => {
          const canStepUp = playOnGroundRef.current || isFlying;
          if (dx !== 0) {
            if (!collidesAt(pos.x + dx, pos.y, pos.z)) {
              pos.x += dx;
            } else if (canStepUp) {
              const stepY = Math.floor(pos.y + 0.002) + 1;
              if (
                stepY - pos.y <= 1.002 &&
                !collidesAt(pos.x, stepY, pos.z) &&
                !collidesAt(pos.x + dx, stepY, pos.z)
              ) {
                playStepVisualOffsetRef.current = Math.max(-1.15, playStepVisualOffsetRef.current - (stepY - pos.y));
                pos.y = stepY;
                pos.x += dx;
              }
            }
          }
          if (dz !== 0) {
            if (!collidesAt(pos.x, pos.y, pos.z + dz)) {
              pos.z += dz;
            } else if (canStepUp) {
              const stepY = Math.floor(pos.y + 0.002) + 1;
              if (
                stepY - pos.y <= 1.002 &&
                !collidesAt(pos.x, stepY, pos.z) &&
                !collidesAt(pos.x, stepY, pos.z + dz)
              ) {
                playStepVisualOffsetRef.current = Math.max(-1.15, playStepVisualOffsetRef.current - (stepY - pos.y));
                pos.y = stepY;
                pos.z += dz;
              }
            }
          }
        };

        const keys = keysPressedRef.current;
        const isSprinting = !isFlying && Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
        const moveSpeed = (isFlying ? 19.5 : isSprinting ? 18.5 : 11.5) * delta;

        const forwardX = -Math.sin(yaw);
        const forwardZ = -Math.cos(yaw);
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);

        let moveX = 0;
        let moveZ = 0;
        if (keys['KeyW'] || keys['w'] || keys['W'] || keys['ArrowUp']) {
          moveX += forwardX;
          moveZ += forwardZ;
        }
        if (keys['KeyS'] || keys['s'] || keys['S'] || keys['ArrowDown']) {
          moveX -= forwardX;
          moveZ -= forwardZ;
        }
        if (keys['KeyD'] || keys['d'] || keys['D'] || keys['ArrowRight']) {
          moveX += rightX;
          moveZ += rightZ;
        }
        if (keys['KeyA'] || keys['a'] || keys['A'] || keys['ArrowLeft']) {
          moveX -= rightX;
          moveZ -= rightZ;
        }

        const moveLen = Math.hypot(moveX, moveZ);
        if (moveLen > 0.0001) {
          const dx = (moveX / moveLen) * moveSpeed;
          const dz = (moveZ / moveLen) * moveSpeed;
          tryMoveHorizontal(dx, dz);
          if (!isFlying && playOnGroundRef.current) {
            playWalkPhaseRef.current += delta * (isSprinting ? 14.5 : 10.5);
          }
        }

        if (isFlying) {
          // Minecraft Creative Flight: Space = Ascend, Shift = Descend, landing exits flight
          let targetVelY = 0;
          if (keys['Space']) targetVelY += 15.5;
          if (keys['ShiftLeft'] || keys['ShiftRight']) targetVelY -= 15.5;
          const flyLerp = 1 - Math.exp(-14 * delta);
          playVelYRef.current += (targetVelY - playVelYRef.current) * flyLerp;

          const nextY = pos.y + playVelYRef.current * delta;
          if (nextY <= 0) {
            pos.y = 0;
            if (playVelYRef.current < -0.5) {
              isPlayFlyingRef.current = false;
              setIsPlayFlying(false);
              sounds.playClick();
            }
            playVelYRef.current = 0;
            playOnGroundRef.current = true;
          } else if (playVelYRef.current < 0) {
            const landY = findLandingTopY(pos.x, pos.y, nextY, pos.z);
            if (landY !== null) {
              if (!collidesAt(pos.x, landY, pos.z)) {
                pos.y = landY;
              }
              if (playVelYRef.current < -0.5) {
                isPlayFlyingRef.current = false;
                setIsPlayFlying(false);
                playOnGroundRef.current = true;
                sounds.playClick();
              }
              playVelYRef.current = 0;
            } else {
              pos.y = nextY;
              playOnGroundRef.current = false;
            }
          } else if (playVelYRef.current > 0) {
            const ceilY = findCeilingBottomY(pos.x, pos.y, nextY, pos.z);
            if (ceilY !== null) {
              pos.y = Math.min(nextY, Math.max(pos.y, ceilY - PLAYER_HEIGHT));
              playVelYRef.current = 0;
            } else {
              pos.y = nextY;
            }
            playOnGroundRef.current = false;
          }
        } else {
          // Standard Jump & Gravity (~2.75 voxels jump height)
          if (keys['Space'] && playOnGroundRef.current) {
            playVelYRef.current = 15.2;
            playOnGroundRef.current = false;
            sounds.playTick();
          }

          playVelYRef.current -= 42.0 * delta;
          const nextY = pos.y + playVelYRef.current * delta;

          if (playVelYRef.current <= 0) {
            const landY = findLandingTopY(pos.x, pos.y, nextY, pos.z);
            if (landY !== null && landY >= 0) {
              if (!playOnGroundRef.current && playVelYRef.current < -10) {
                sounds.playClick();
              }
              pos.y = landY;
              playVelYRef.current = 0;
              playOnGroundRef.current = true;
            } else if (nextY <= 0) {
              if (!playOnGroundRef.current && playVelYRef.current < -10) {
                sounds.playClick();
              }
              pos.y = 0;
              playVelYRef.current = 0;
              playOnGroundRef.current = true;
            } else {
              pos.y = nextY;
              playOnGroundRef.current = false;
            }
          } else {
            const ceilY = findCeilingBottomY(pos.x, pos.y, nextY, pos.z);
            if (ceilY !== null) {
              pos.y = Math.min(nextY, Math.max(pos.y, ceilY - PLAYER_HEIGHT));
              playVelYRef.current = 0;
            } else {
              pos.y = nextY;
            }
            playOnGroundRef.current = false;
          }
        }

        // Smooth camera step-up ease + subtle walking head-bob
        playStepVisualOffsetRef.current *= Math.exp(-18 * delta);
        if (Math.abs(playStepVisualOffsetRef.current) < 0.002) {
          playStepVisualOffsetRef.current = 0;
        }
        const bob = !isFlying && moveLen > 0.0001 && playOnGroundRef.current
          ? Math.sin(playWalkPhaseRef.current * 2) * 0.11
          : 0;
        cam.position.set(pos.x, pos.y + 5.2 + playStepVisualOffsetRef.current + bob, pos.z);
        cam.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      } else if (
        isCameraPreviewRef.current &&
        perspCameraRef.current &&
        ((directorRef.current?.enabled &&
          directorRef.current.cameras.some((c) => c.path.waypoints.length >= 1)) ||
          (cameraPathRef.current && cameraPathRef.current.waypoints.length >= 2))
      ) {
        if (cameraRef.current !== perspCameraRef.current) {
          cameraRef.current = perspCameraRef.current;
          if (renderPassRef.current) renderPassRef.current.camera = perspCameraRef.current;
        }
        if (
          directorRef.current?.enabled &&
          directorRef.current.cameras.some((c) => c.path.waypoints.length >= 1)
        ) {
          const dirEval = evaluateDirectorFrame(directorRef.current, cameraTimeRef.current);
          if (dirEval.primaryPose) {
            applyCameraPoseToThree(perspCameraRef.current, dirEval.primaryPose);
          }
          if (directorFadeOverlayRef.current) {
            directorFadeOverlayRef.current.style.opacity =
              dirEval.fadeBlackAlpha > 0.005 ? dirEval.fadeBlackAlpha.toFixed(3) : '0';
          }
        } else if (cameraPathRef.current) {
          const pose = sampleCameraPath(cameraPathRef.current, cameraTimeRef.current);
          if (pose) {
            applyCameraPoseToThree(perspCameraRef.current, pose);
          }
          if (directorFadeOverlayRef.current) {
            directorFadeOverlayRef.current.style.opacity = '0';
          }
        }
      } else {
        if (directorFadeOverlayRef.current && directorFadeOverlayRef.current.style.opacity !== '0') {
          directorFadeOverlayRef.current.style.opacity = '0';
        }
        // Smooth spherical ViewCube face alignment ("einpendeln" onto exact FRONT/BACK/LEFT/RIGHT/TOP/DOWN)
        if (viewSnapAnimRef.current.active && cameraRef.current && orbitControlsRef.current) {
          const snap = viewSnapAnimRef.current;
          const vCam = cameraRef.current;
          const ctrl = orbitControlsRef.current;
          snap.elapsed += Math.min(delta, 0.05);
          const t = Math.min(1, snap.elapsed / Math.max(0.05, snap.duration));
          // Smooth cubic ease-out settle
          const ease = 1 - Math.pow(1 - t, 3);
          const dot = THREE.MathUtils.clamp(snap.startDir.dot(snap.targetDir), -1, 1);
          const angle = Math.acos(dot);

          if (t >= 1 || angle < 0.0002) {
            vCam.up.set(0, 1, 0);
            vCam.position.copy(snap.target).addScaledVector(snap.targetDir, snap.dist);
            ctrl.target.copy(snap.target);
            vCam.lookAt(snap.target);
            snap.active = false;
            snap.face = null;
          } else {
            if (dot < -0.9995) {
              // Deterministic 180-degree orbit arc (horizontal around Y for side-to-side, or via +Z/+X for top-to-bottom)
              if (Math.abs(snap.startDir.y) < 0.9) {
                snap.tmpAxis.set(0, 1, 0);
              } else {
                snap.tmpAxis.set(1, 0, 0);
              }
            } else {
              snap.tmpAxis.crossVectors(snap.startDir, snap.targetDir).normalize();
            }
            snap.tmpQuat.setFromAxisAngle(snap.tmpAxis, angle * ease);
            snap.tmpDir.copy(snap.startDir).applyQuaternion(snap.tmpQuat).normalize();
            vCam.up.set(0, 1, 0);
            vCam.position.copy(snap.target).addScaledVector(snap.tmpDir, snap.dist);
            ctrl.target.copy(snap.target);
            vCam.lookAt(snap.target);
          }
          const prevDamp = ctrl.enableDamping;
          ctrl.enableDamping = false;
          ctrl.update();
          ctrl.enableDamping = prevDamp;
        } else {
          // Editor WASD + Q/E smooth camera navigation (works across Edit, Paint, Animate, Render & Showcase)
          const keys = keysPressedRef.current;
          const navAllowed = !disableKeyboardNavRef.current;
          const moveForward = navAllowed ? (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0) : 0;
          const moveRight = navAllowed ? (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0) : 0;
          const moveUp = navAllowed ? (keys['KeyE'] ? 1 : 0) - (keys['KeyQ'] ? 1 : 0) : 0;
          const hasWasdInput = moveForward !== 0 || moveRight !== 0 || moveUp !== 0;

          if (hasWasdInput) {
            if (viewSnapAnimRef.current.active) viewSnapAnimRef.current.active = false;
            if (flyToAnimRef.current.active) flyToAnimRef.current.active = false;
            if (isShowcaseModeRef.current && showcaseAutoOrbitRef.current) {
              onShowcaseUserInteractRef.current?.();
            }
          }

          if (flyToAnimRef.current.active && perspCameraRef.current && orbitControlsRef.current) {
            // PRES-1: Smooth Showcase Camera Bookmark fly-to interpolation
            const fCam = perspCameraRef.current;
            const ctrl = orbitControlsRef.current;
            const lambda = 7.5;
            fCam.position.x = THREE.MathUtils.damp(fCam.position.x, flyToAnimRef.current.targetPos.x, lambda, delta);
            fCam.position.y = THREE.MathUtils.damp(fCam.position.y, flyToAnimRef.current.targetPos.y, lambda, delta);
            fCam.position.z = THREE.MathUtils.damp(fCam.position.z, flyToAnimRef.current.targetPos.z, lambda, delta);
            ctrl.target.x = THREE.MathUtils.damp(ctrl.target.x, flyToAnimRef.current.targetLook.x, lambda, delta);
            ctrl.target.y = THREE.MathUtils.damp(ctrl.target.y, flyToAnimRef.current.targetLook.y, lambda, delta);
            ctrl.target.z = THREE.MathUtils.damp(ctrl.target.z, flyToAnimRef.current.targetLook.z, lambda, delta);
            if (flyToAnimRef.current.targetFov !== null) {
              fCam.fov = THREE.MathUtils.damp(fCam.fov, flyToAnimRef.current.targetFov, lambda, delta);
              fCam.updateProjectionMatrix();
            }
            if (
              fCam.position.distanceTo(flyToAnimRef.current.targetPos) < 0.08 &&
              ctrl.target.distanceTo(flyToAnimRef.current.targetLook) < 0.08
            ) {
              fCam.position.copy(flyToAnimRef.current.targetPos);
              ctrl.target.copy(flyToAnimRef.current.targetLook);
              if (flyToAnimRef.current.targetFov !== null) {
                fCam.fov = flyToAnimRef.current.targetFov;
                fCam.updateProjectionMatrix();
              }
              flyToAnimRef.current.active = false;
            }
            orbitControlsRef.current.update();
          } else {
            let movedByWasd = false;
            const isShiftHeld = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
            if (cameraRef.current && orbitControlsRef.current) {
              const camNow = cameraRef.current;
              const ctrl = orbitControlsRef.current;
              const vel = wasdVelocityRef.current;
              const isOrthoCam = Boolean((camNow as THREE.OrthographicCamera).isOrthographicCamera);

              if (isOrthoCam && moveForward !== 0) {
                // In Orthographic projection, moving along the parallel view ray causes no foreshortening,
                // so W / S smoothly zooms in / out ("forward / backward") along the viewing axis.
                const oCam = camNow as THREE.OrthographicCamera;
                const zoomRate = isShiftHeld ? 2.1 : 1.05;
                oCam.zoom = THREE.MathUtils.clamp(
                  oCam.zoom * Math.exp(moveForward * zoomRate * delta),
                  0.12,
                  32
                );
                oCam.updateProjectionMatrix();
                movedByWasd = true;
                ptWheelUntilRef.current = performance.now() + 180;
              }

              const hasTranslateInput = (!isOrthoCam && moveForward !== 0) || moveRight !== 0 || moveUp !== 0;

              if (hasTranslateInput) {
                // Full 3D camera forward ray so W / S flies straight forward / backward into the view
                const fwd = wasdForwardRef.current;
                camNow.getWorldDirection(fwd).normalize();

                // Camera-relative screen right axis (works cleanly at every pitch angle)
                const right = wasdRightRef.current;
                right.set(1, 0, 0).applyQuaternion(camNow.quaternion).normalize();

                const dir = wasdMoveDirRef.current;
                dir.set(0, 0, 0);
                if (!isOrthoCam && moveForward !== 0) dir.addScaledVector(fwd, moveForward);
                if (moveRight !== 0) dir.addScaledVector(right, moveRight);
                if (moveUp !== 0) dir.y += moveUp;
                if (dir.lengthSq() > 1e-6) dir.normalize();

                let baseSpeed = 24;
                if (isOrthoCam) {
                  const oCam = camNow as THREE.OrthographicCamera;
                  const orthoSpan = (oCam.top - oCam.bottom) / Math.max(0.05, oCam.zoom);
                  baseSpeed = Math.max(8, orthoSpan * 0.72);
                } else {
                  const dist = Math.max(4, camNow.position.distanceTo(ctrl.target));
                  baseSpeed = Math.max(8, dist * 0.9);
                }
                const targetSpeed = baseSpeed * (isShiftHeld ? 2.4 : 1.0);
                const accelLambda = 16;
                vel.x = THREE.MathUtils.damp(vel.x, dir.x * targetSpeed, accelLambda, delta);
                vel.y = THREE.MathUtils.damp(vel.y, dir.y * targetSpeed, accelLambda, delta);
                vel.z = THREE.MathUtils.damp(vel.z, dir.z * targetSpeed, accelLambda, delta);
              } else if (vel.lengthSq() > 1e-5) {
                const stopLambda = 18;
                vel.x = THREE.MathUtils.damp(vel.x, 0, stopLambda, delta);
                vel.y = THREE.MathUtils.damp(vel.y, 0, stopLambda, delta);
                vel.z = THREE.MathUtils.damp(vel.z, 0, stopLambda, delta);
                if (vel.lengthSq() < 0.0004) {
                  vel.set(0, 0, 0);
                }
              }

              if (vel.lengthSq() > 1e-5) {
                const step = wasdDeltaRef.current;
                step.copy(vel).multiplyScalar(delta);
                camNow.position.add(step);
                ctrl.target.add(step);
                movedByWasd = true;
                ptWheelUntilRef.current = performance.now() + 180;
              }
            }

            if (
              !movedByWasd &&
              isShowcaseModeRef.current &&
              showcaseAutoOrbitRef.current &&
              !ptOrbitDraggingRef.current &&
              cameraRef.current &&
              orbitControlsRef.current
            ) {
              // PRES-1: Smooth Showcase Turntable Auto-Orbit around target
              const camNow = cameraRef.current;
              const ctrl = orbitControlsRef.current;
              const angle = delta * 0.42 * Math.max(0.05, showcaseOrbitSpeedRef.current);
              const off = camNow.position.clone().sub(ctrl.target);
              off.applyAxisAngle(wasdWorldUpRef.current, angle);
              camNow.position.copy(ctrl.target).add(off);
            }

            if (orbitControlsRef.current) {
              orbitControlsRef.current.update();
            }

            // Keep 3D voxel hover cursor synchronized beneath stationary mouse while gliding with WASD
            if (
              movedByWasd &&
              cameraRef.current &&
              lastPointerPosRef.current.inside &&
              !isDrawingRef.current &&
              !shapeDragRef.current &&
              !isGizmoDraggingRef.current &&
              !ptOrbitDraggingRef.current &&
              !isShowcaseModeRef.current &&
              personaRef.current !== 'render'
            ) {
              const nowMs = performance.now();
              if (nowMs - lastWasdHoverRefreshRef.current >= 28) {
                lastWasdHoverRefreshRef.current = nowMs;
                cameraRef.current.updateMatrixWorld();
                const lp = lastPointerPosRef.current;
                handlePointerMoveRef.current?.({
                  clientX: lp.x,
                  clientY: lp.y,
                  buttons: 0,
                  shiftKey: isShiftHeld,
                  altKey: false,
                  ctrlKey: false,
                  metaKey: false,
                } as unknown as PointerEvent);
              }
            }
          }
        }
      }

      // Keep infinite floor grid plane centered beneath camera on X/Z
      if (gridHelperRef.current && cameraRef.current) {
        gridHelperRef.current.position.x = cameraRef.current.position.x;
        gridHelperRef.current.position.z = cameraRef.current.position.z;
      }

      // Sync ViewCube 3D CSS matrix (proper S * R * S basis change from Three.js Y-up to CSS Y-down)
      if (viewCubeRef.current && cameraRef.current) {
        const mat = new THREE.Matrix4();
        mat.extractRotation(cameraRef.current.matrixWorldInverse);
        const e = mat.elements;
        viewCubeRef.current.style.transform = `matrix3d(${e[0].toFixed(5)}, ${(-e[1]).toFixed(5)}, ${e[2].toFixed(5)}, 0, ${(-e[4]).toFixed(5)}, ${e[5].toFixed(5)}, ${(-e[6]).toFixed(5)}, 0, ${e[8].toFixed(5)}, ${(-e[9]).toFixed(5)}, ${e[10].toFixed(5)}, 0, 0, 0, 0, 1)`;
      }

      const activeCam = cameraRef.current || camera;
      const rsLive = renderSettingsRef.current;
      const usePathTracer = Boolean(
        personaRef.current === 'render' &&
        !isPlayModeRef.current &&
        (rsLive.renderEngine || 'pathtracer') === 'pathtracer' &&
        pathTracerRef.current
      );

      const renderRealtimePbrFrame = () => {
        const useComposer = Boolean(
          composerRef.current &&
          !isSoftwareGlRef.current &&
          (
            (rsLive.bloomGlow &&
              (rsLive.bloomIntensity ?? 0) > 0.005) ||
            Boolean(rsLive.dofEnabled) ||
            (rsLive.focusMode || 'off') !== 'off'
          )
        );
        if (useComposer && composerRef.current) {
          composerRef.current.render();
        } else {
          renderer.render(scene, activeCam);
        }
      };

      const ptReady = usePathTracer && pathTracerRef.current
        ? pathTracerRef.current.ensureCompiledAsync(renderer)
        : false;

      if (usePathTracer && pathTracerRef.current && !ptReady) {
        // Non-blocking background shader compile (or graceful PBR fallback if compile fails):
        // keep rendering live 60 FPS PBR while GI shaders finish compiling.
        const pt = pathTracerRef.current;
        if (onPathTracerStatusRef.current && ptLastReportedSamplesRef.current !== -2) {
          ptLastReportedSamplesRef.current = -2;
          onPathTracerStatusRef.current({
            samples: 0,
            targetSamples: pt.targetSamples,
            converged: false,
            compiling: pt.isCompiling(),
          });
        }
        renderRealtimePbrFrame();
      } else if (usePathTracer && pathTracerRef.current && ptReady) {
        const pt = pathTracerRef.current;

        // GPU frame pacing: if the GPU/compositor is still catching up from the previous
        // Path Tracer sample, skip queuing another pass this tick so input never stalls.
        if (pt.sampleCount > 0 && pt.isGpuBusy(renderer)) {
          return;
        }

        // Disable OrbitControls damping while Path Tracer is active so releasing drag/wheel
        // stops camera motion immediately instead of triggering a 30+ second damping reset loop.
        if (orbitControlsRef.current && orbitControlsRef.current.enableDamping) {
          orbitControlsRef.current.enableDamping = false;
          orbitControlsRef.current.update();
        }

        // Clean full reset whenever entering Render / Path Tracer mode from another mode or PBR
        if (!ptWasActiveRef.current) {
          ptWasActiveRef.current = true;
          ptOrbitDraggingRef.current = false;
          ptWheelUntilRef.current = 0;
          ptLastInteractTimeRef.current = 0;
          ptLastCamHashRef.current = '';
          ptLastTransformHashRef.current = '';
          ptLastSettingsHashRef.current = '';
          ptLastReportedSamplesRef.current = -1;
          pt.resetAccumulation(renderer);
        }

        const voxChanged = pt.syncSceneVoxels(nodesRef.current, isolatedNodeIdRef.current, renderer);
        const palChanged = pt.syncPalette(paletteRef.current);

        // Detect posed/animated transform changes across all visible scene groups
        let trHash = '';
        nodeGroupsRef.current.forEach((grp, id) => {
          trHash += `${id}:${grp.position.x.toFixed(3)},${grp.position.y.toFixed(3)},${grp.position.z.toFixed(3)},${grp.rotation.x.toFixed(3)},${grp.rotation.y.toFixed(3)},${grp.rotation.z.toFixed(3)}|`;
        });
        const trChanged = trHash !== ptLastTransformHashRef.current || voxChanged || palChanged;
        if (trChanged) {
          ptLastTransformHashRef.current = trHash;
          pt.syncNodeTransformsAndLights(nodesRef.current, nodeGroupsRef.current, paletteRef.current);
          pt.resetAccumulation(renderer);
        }

        activeCam.updateMatrixWorld(true);
        const cwE = activeCam.matrixWorld.elements;
        const pmE = activeCam.projectionMatrix.elements;
        const camHash =
          `${cwE[0].toFixed(4)},${cwE[1].toFixed(4)},${cwE[2].toFixed(4)},${cwE[4].toFixed(4)},${cwE[5].toFixed(4)},${cwE[6].toFixed(4)},${cwE[8].toFixed(4)},${cwE[9].toFixed(4)},${cwE[10].toFixed(4)},${cwE[12].toFixed(3)},${cwE[13].toFixed(3)},${cwE[14].toFixed(3)}|` +
          `${pmE[0].toFixed(4)},${pmE[5].toFixed(4)},${pmE[8].toFixed(4)},${pmE[9].toFixed(4)},${pmE[10].toFixed(4)}`;
        if (camHash !== ptLastCamHashRef.current) {
          const hadPrevCam = ptLastCamHashRef.current !== '';
          ptLastCamHashRef.current = camHash;
          if (hadPrevCam && (ptOrbitDraggingRef.current || performance.now() < ptWheelUntilRef.current)) {
            ptLastInteractTimeRef.current = performance.now();
          }
          pt.resetAccumulation(renderer);
        }

        const setHash = [
          rsLive.ptQuality || 'balanced',
          rsLive.ptBounces ?? 3,
          rsLive.ptSunSoftness ?? 5.5,
          rsLive.ptExposure ?? 1.08,
          rsLive.sunAzimuth ?? 42,
          rsLive.sunElevation ?? 54,
          rsLive.keyLightIntensity,
          rsLive.keyLightColor,
          rsLive.envIntensity ?? 0.45,
          rsLive.ambientIntensity,
          rsLive.voxelGrid ? 1 : 0,
          rsLive.edgeDarkness,
          rsLive.studioFloorMode || 'matte',
          rsLive.studioFloorColor || '#1a1d24',
          rsLive.studioFloorRoughness ?? 0.24,
          rsLive.studioPedestal || 'none',
          rsLive.studioPedestalColor || '#1e222b',
          rsLive.studioHdriPreset || 'studio',
          Math.round(sceneBoundsRadiusRef.current),
          Math.round(pedestalCenterRef.current[0]),
          Math.round(pedestalCenterRef.current[1]),
          rsLive.backdropMode || 'solid',
          rsLive.backdropGradientStyle || 'vertical',
          rsLive.backdropColor,
          rsLive.backdropColor2 || '',
          rsLive.backdropImage ? rsLive.backdropImage.length : 0,
          rsLive.backdropImageFit || 'cover',
          bgTexVersionRef.current,
          rsLive.dofEnabled ? 1 : 0,
          rsLive.dofFocus ?? 48,
          rsLive.dofAperture ?? 0.25,
          rsLive.fogEnabled ? 1 : 0,
          rsLive.fogDensity ?? 0.008,
          rsLive.volumetricFog ? 1 : 0,
          rsLive.volFogDensity ?? 0.014,
          rsLive.volFogAnisotropy ?? 0.72,
          rsLive.volFogHeight ?? 22,
          rsLive.volFogGodRays ?? 1.4,
          rsLive.volFogColor || '#c8def6',
          rsLive.skyTimeOfDay ?? 15.5,
          rsLive.skyCloudCoverage ?? 0.48,
          rsLive.skyCloudDensity ?? 0.68,
          rsLive.skySyncSun !== false ? 1 : 0,
          rsLive.waterWaves !== false ? 1 : 0,
          rsLive.waterWaveStrength ?? 0.42,
          ptResetNonceRef.current,
        ].join('|');
        if (setHash !== ptLastSettingsHashRef.current) {
          ptLastSettingsHashRef.current = setHash;
          pt.resetAccumulation(renderer);
        }

        // Adaptive resolution scaling: ultra-snappy during drag/wheel/playback/orbit, crisp immediately on settle
        const nowMs = performance.now();
        const isInteracting =
          ptOrbitDraggingRef.current ||
          nowMs < ptWheelUntilRef.current ||
          isPlayingRef.current ||
          isCameraPlayingRef.current ||
          flyToAnimRef.current.active ||
          viewSnapAnimRef.current.active ||
          (isShowcaseModeRef.current && showcaseAutoOrbitRef.current);
        const isLowPower =
          isSoftwareGlRef.current || /Android|iPad|iPhone|CrOS|Firefox\//i.test(navigator.userAgent);
        const q = rsLive.ptQuality || 'balanced';
        const targetScale = isInteracting
          ? isLowPower
            ? 0.42
            : 0.52
          : q === 'fast'
            ? 0.75
            : q === 'ultra'
              ? 1.0
              : isLowPower
                ? 0.80
                : 0.92;
        const maxSide = isLowPower ? 1280 : 1920;
        const rawW = renderer.domElement.width * targetScale;
        const rawH = renderer.domElement.height * targetScale;
        const clampRatio = Math.min(1, maxSide / Math.max(1, rawW, rawH));
        pt.resize(Math.max(2, Math.round(rawW * clampRatio)), Math.max(2, Math.round(rawH * clampRatio)));

        const activeBgTex =
          rsLive.backdropMode === 'image'
            ? bgCanvasTexRef.current || bgImageTexRef.current || null
            : null;
        pt.syncSettings(
          rsLive,
          activeCam,
          activeBgTex,
          false,
          sceneBoundsRadiusRef.current,
          pedestalCenterRef.current
        );

        // Strictly 1 sample per GPU turn + adaptive fence/time pacing (prevents GPU queue saturation!)
        const prevSamples = pt.sampleCount;
        const sampleStartMs = performance.now();
        const ptStatus = pt.renderSample(renderer, true);
        if (pt.sampleCount !== prevSamples) {
          pt.markGpuFence(renderer, performance.now() - sampleStartMs);
        }

        if (
          onPathTracerStatusRef.current &&
          (ptLastReportedSamplesRef.current === -2 ||
            ptStatus.samples <= 2 ||
            ptStatus.samples % 4 === 0 ||
            ptStatus.converged !== (ptLastReportedSamplesRef.current >= ptStatus.targetSamples)) &&
          ptStatus.samples !== ptLastReportedSamplesRef.current
        ) {
          ptLastReportedSamplesRef.current = ptStatus.samples;
          onPathTracerStatusRef.current({ ...ptStatus, compiling: false });
        }
      } else {
        if (ptWasActiveRef.current) {
          ptWasActiveRef.current = false;
          ptOrbitDraggingRef.current = false;
          ptWheelUntilRef.current = 0;
          if (orbitControlsRef.current) {
            orbitControlsRef.current.enableDamping = !isSoftwareGlRef.current;
          }
        }
        renderRealtimePbrFrame();
      }

      // CAM-1: Render 3D speed-colored camera spline, handles & live frustum overlay cleanly on top of PBR & Path Tracer (Animate & Render only)
      if (
        cameraOverlaySceneRef.current &&
        (personaRef.current === 'animate' || personaRef.current === 'render') &&
        !isShowcaseModeRef.current &&
        cameraPathRef.current?.enabled &&
        cameraPathRef.current.waypoints.length > 0 &&
        !isCameraPreviewRef.current &&
        !isPlayModeRef.current &&
        !isCameraExportingRef.current
      ) {
        const prevAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(cameraOverlaySceneRef.current, activeCam);
        renderer.autoClear = prevAutoClear;
      }

      // FX-1: Render selected Particle Emitter wireframe helper + 3D Move/Rotate/Scale gizmo cleanly on top of PBR & Path Tracer
      if (
        particleOverlaySceneRef.current &&
        selectedEmitterIdRef.current &&
        !isShowcaseModeRef.current &&
        !isPlayModeRef.current &&
        !isCameraPreviewRef.current &&
        !isCameraExportingRef.current
      ) {
        if (particleGizmoProxyRef.current) {
          particleGizmoProxyRef.current.parent?.updateMatrixWorld(true);
          particleGizmoProxyRef.current.updateMatrixWorld(true);
        }
        const prevAutoClear = renderer.autoClear;
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(particleOverlaySceneRef.current, activeCam);
        renderer.autoClear = prevAutoClear;
      }
    };

    animate();

    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      containerRef.current.style.width = '100%';
      containerRef.current.style.height = '100%';
      syncRendererAndCamera();
    };

    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(() => handleResize());
    if (outerStageRef.current) resizeObserver.observe(outerStageRef.current);
    if (containerRef.current) resizeObserver.observe(containerRef.current);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      window.removeEventListener('pointerup', onWindowPointerUp);
      canvas.removeEventListener('pointermove', onCanvasPointerMove);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas.removeEventListener('pointerup', onCanvasPointerUp);
      canvas.removeEventListener('pointerleave', onCanvasPointerLeave);
      canvas.removeEventListener('mousedown', onCanvasMouseDown);
      canvas.removeEventListener('auxclick', onCanvasAuxClick);
      canvas.removeEventListener('wheel', onCanvasWheelPt);
      canvas.removeEventListener('webglcontextlost', handleWebGLContextLost, false);
      canvas.removeEventListener('webglcontextrestored', handleWebGLContextRestored, false);

      nodeRenderStatesRef.current.forEach(state => {
        state.chunks.forEach(entry => {
          entry.opaque?.geometry.dispose();
          entry.fluid?.geometry.dispose();
        });
        state.chunks.clear();
        state.opaqueMat.dispose();
        state.fluidMat.dispose();
      });
      nodeRenderStatesRef.current.clear();

      studioFloorGeo.dispose();
      studioFloorMat.dispose();
      floorAlphaTex.dispose();
      multiPreviewGeo.dispose();
      multiPreviewGhostMat.dispose();
      multiPreviewSolidMat.dispose();
      eraseTargetGeo.dispose();
      eraseTargetMat.dispose();
      eraseTargetWireGeo.dispose();
      eraseTargetWireMat.dispose();
      eraseTargetGroupRef.current = null;
      eraseTargetMeshRef.current = null;
      eraseTargetWireRef.current = null;
      multiPreviewGhostMatRef.current = null;
      multiPreviewSolidMatRef.current = null;
      selectionGeo.dispose();
      selectionMat.dispose();
      selBoundsEdgesGeo.dispose();
      selBoundsMat.dispose();
      bgCanvasTexRef.current?.dispose();
      bgImageTexRef.current?.dispose();
      studioEnvMapCacheRef.current.forEach((tex) => tex.dispose());
      studioEnvMapCacheRef.current.clear();
      if (studioPedestalGroupRef.current) {
        disposeGroupChildren(studioPedestalGroupRef.current);
      }
      envRT.dispose();
      onionPrevMatRef.current?.dispose();
      onionNextMatRef.current?.dispose();
      bokehPassRef.current?.dispose?.();
      composerRef.current?.dispose();
      pathTracerRef.current?.dispose();
      pathTracerRef.current = null;
      if (blueprintEntriesRef.current) {
        (['front', 'side', 'top'] as BlueprintPlaneId[]).forEach((id) => {
          const entry = blueprintEntriesRef.current?.[id];
          if (!entry) return;
          entry.tex?.dispose();
          entry.mat.dispose();
          entry.geo.dispose();
        });
        blueprintEntriesRef.current = null;
      }
      if (blueprintGroupRef.current) {
        scene.remove(blueprintGroupRef.current);
        blueprintGroupRef.current = null;
      }
      if (particleSystemRef.current) {
        scene.remove(particleSystemRef.current.group);
        particleOverlaySceneRef.current?.remove(particleSystemRef.current.helperGroup);
        particleSystemRef.current.dispose();
        particleSystemRef.current = null;
      }
      transformControls.dispose();
      renderer.dispose();
      rendererRef.current = null;
      composerRef.current = null;
      bokehPassRef.current = null;
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  // FX-1: Immediately reflect emitter edits & selection even when viewport is idle
  useEffect(() => {
    const showHelper = Boolean(
      selectedEmitterId && !isShowcaseMode && !isPlayMode && !isCameraPreview
    );
    particleSystemRef.current?.update(
      particleEmitters,
      fluidTimeRef.current,
      nodeGroupsRef.current,
      selectedEmitterId,
      showHelper
    );
  }, [particleEmitters, selectedEmitterId, isShowcaseMode, isPlayMode, isCameraPreview]);

  // MOD-1: Sync 2D Blueprint Reference Planes (textures, scale, opacity, flip, offsets)
  useEffect(() => {
    const group = blueprintGroupRef.current;
    const entries = blueprintEntriesRef.current;
    if (!group || !entries) return;

    const showAny =
      Boolean(blueprints?.enabled) &&
      persona !== 'render' &&
      !isPlayMode &&
      !isShowcaseMode;
    group.visible = showAny;

    const maxAniso = rendererRef.current?.capabilities?.getMaxAnisotropy?.() || 1;
    let cancelled = false;

    (['front', 'side', 'top'] as BlueprintPlaneId[]).forEach((id) => {
      const entry = entries[id];
      const cfg = blueprints?.[id];
      if (!entry || !cfg) return;

      const applyTransform = () => {
        const baseH = 32 * Math.max(0.1, cfg.scale || 1);
        const baseW = baseH * Math.max(0.1, entry.aspect || 1);
        entry.mesh.scale.set(cfg.flipX ? -baseW : baseW, baseH, 1);
        entry.mesh.position.set(cfg.offsetX || 0, cfg.offsetY || 0, cfg.offsetZ || 0);
        entry.mat.opacity = Math.max(0.05, Math.min(1, cfg.opacity ?? 0.45));
        entry.mat.needsUpdate = true;
        entry.mesh.visible = showAny && Boolean(cfg.visible && cfg.imageDataUrl && entry.tex);
      };

      const nextUrl = cfg.imageDataUrl || null;
      if (entry.url !== nextUrl) {
        entry.url = nextUrl;
        if (entry.tex) {
          entry.tex.dispose();
          entry.tex = null;
        }
        entry.mat.map = null;
        entry.mat.needsUpdate = true;
        entry.mesh.visible = false;

        if (nextUrl) {
          const img = new Image();
          img.onload = () => {
            if (cancelled || entry.url !== nextUrl) return;
            const tex = new THREE.Texture(img);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = Math.min(4, maxAniso);
            tex.needsUpdate = true;
            entry.tex = tex;
            entry.aspect = img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
            entry.mat.map = tex;
            applyTransform();
          };
          img.src = nextUrl;
          return;
        }
      }

      applyTransform();
    });

    return () => {
      cancelled = true;
    };
  }, [blueprints, persona, isPlayMode, isShowcaseMode]);

  useEffect(() => {
    ptResetNonceRef.current = ptResetNonce;
    if (pathTracerRef.current) {
      pathTracerRef.current.invalidateCache();
      pathTracerRef.current.resetAccumulation(rendererRef.current || undefined);
    }
    ptLastCamHashRef.current = '';
    ptLastTransformHashRef.current = '';
    ptLastSettingsHashRef.current = '';
    ptLastReportedSamplesRef.current = -1;
  }, [ptResetNonce]);

  const switchCameraProjection = useCallback(
    (
      mode: CameraProjectionMode,
      snapIso = false,
      options?: { cycleIsoCorner?: boolean; snapOrthoCardinal?: boolean; skipMemory?: boolean }
    ) => {
      const persp = perspCameraRef.current;
      const ortho = orthoCameraRef.current;
      const controls = orbitControlsRef.current;
      if (!persp || !ortho || !controls) return;

      const ISO_POLAR_ANGLE = Math.acos(1 / Math.sqrt(3)); // 54.7356° from +Y (exact 35.264° elevation)
      const ISO_CORNERS: [number, number][] = [
        [1, 1],   // Front-Right (45°)
        [1, -1],  // Back-Right (135°)
        [-1, -1], // Back-Left (225°)
        [-1, 1],  // Front-Left (315°)
      ];

      const w = Math.max(1, containerRef.current?.clientWidth || 1280);
      const h = Math.max(1, containerRef.current?.clientHeight || 720);
      const aspect = w / h;
      const prevMode = activeProjectionRef.current;
      const wantsOrtho = !isPlayModeRef.current && (mode === 'orthographic' || mode === 'isometric');
      const prevCam = cameraRef.current;
      const useMemory = !isPlayModeRef.current && !options?.skipMemory;

      // Save the departing mode's exact camera pose so returning to it restores the user's last view
      if (useMemory && prevMode !== mode && prevCam) {
        savedModeCamerasRef.current[prevMode] = {
          position: prevCam.position.clone(),
          target: controls.target.clone(),
          orthoFrustumHeight:
            prevCam instanceof THREE.OrthographicCamera ? orthoFrustumHeightRef.current : undefined,
          orthoZoom: prevCam instanceof THREE.OrthographicCamera ? prevCam.zoom : undefined,
        };
      }

      const saved = useMemory && prevMode !== mode ? savedModeCamerasRef.current[mode] : undefined;

      const applyOrthoFrustum = () => {
        const halfH = orthoFrustumHeightRef.current * 0.5;
        const halfW = halfH * aspect;
        ortho.left = -halfW;
        ortho.right = halfW;
        ortho.top = halfH;
        ortho.bottom = -halfH;
        ortho.updateProjectionMatrix();
      };

      if (!wantsOrtho) {
        // Switching to PERSPECTIVE
        if (saved) {
          persp.position.copy(saved.position);
          controls.target.copy(saved.target);
        } else if (prevCam !== persp) {
          const visH = orthoFrustumHeightRef.current / Math.max(0.05, ortho.zoom);
          const targetDist = Math.max(
            4,
            visH / (2 * Math.tan(THREE.MathUtils.degToRad(persp.fov * 0.5)))
          );
          const dir = ortho.position.clone().sub(controls.target);
          if (dir.lengthSq() < 0.0001) {
            dir.set(0.7, 0.6, 0.9);
          }
          dir.normalize();
          persp.position.copy(controls.target).addScaledVector(dir, targetDist);
        }
        persp.up.set(0, 1, 0);
        persp.aspect = aspect;
        persp.lookAt(controls.target);
        persp.updateProjectionMatrix();
        cameraRef.current = persp;
      } else {
        // Switching to ORTHOGRAPHIC or ISOMETRIC
        if (saved && !options?.cycleIsoCorner && !options?.snapOrthoCardinal) {
          ortho.position.copy(saved.position);
          controls.target.copy(saved.target);
          if (saved.orthoFrustumHeight !== undefined) {
            orthoFrustumHeightRef.current = saved.orthoFrustumHeight;
          }
          ortho.zoom = saved.orthoZoom ?? 1;
          ortho.up.set(0, 1, 0);
          applyOrthoFrustum();
          ortho.lookAt(controls.target);
          cameraRef.current = ortho;
        } else if (prevCam !== ortho) {
          ortho.position.copy(persp.position);
          ortho.up.set(0, 1, 0);
          const dist = Math.max(4, persp.position.distanceTo(controls.target));
          const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(persp.fov * 0.5));
          orthoFrustumHeightRef.current = Math.max(4, visH);
          ortho.zoom = 1;
          applyOrthoFrustum();
          ortho.lookAt(controls.target);
          cameraRef.current = ortho;
        } else {
          applyOrthoFrustum();
          cameraRef.current = ortho;
        }
      }

      const nextCam = cameraRef.current || persp;
      if (personaRef.current === 'render' && Math.abs(currentViewShiftXRef.current) < 0.05) {
        nextCam.clearViewOffset();
        nextCam.updateProjectionMatrix();
      } else {
        nextCam.setViewOffset(w, h, -currentViewShiftXRef.current, 0, w, h);
      }

      controls.object = nextCam;
      if (transformControlsRef.current) {
        (transformControlsRef.current as any).camera = nextCam;
      }
      if (renderPassRef.current) {
        renderPassRef.current.camera = nextCam;
      }
      if (bokehPassRef.current) {
        bokehPassRef.current.camera = nextCam;
      }

      const target = controls.target.clone();
      const dist = Math.max(24, nextCam.position.distanceTo(target));

      if (mode === 'isometric' && !isPlayModeRef.current) {
        // Lock OrbitControls vertical tilt to exact true isometric elevation (35.264°)
        controls.minPolarAngle = ISO_POLAR_ANGLE;
        controls.maxPolarAngle = ISO_POLAR_ANGLE;

        // Only snap on first entry (no saved ISO pose yet) or explicit re-click corner cycle
        if ((snapIso && !saved) || options?.cycleIsoCorner) {
          let cornerIdx = isoCornerIndexRef.current;
          if (options?.cycleIsoCorner) {
            cornerIdx = (cornerIdx + 1) % ISO_CORNERS.length;
          } else {
            const curDir = nextCam.position.clone().sub(target);
            const curH = Math.hypot(curDir.x, curDir.z);
            if (curH > 0.001) {
              let bestDot = -Infinity;
              for (let i = 0; i < ISO_CORNERS.length; i++) {
                const [cx, cz] = ISO_CORNERS[i];
                const dot = (curDir.x * cx + curDir.z * cz) / (curH * Math.SQRT2);
                if (dot > bestDot) {
                  bestDot = dot;
                  cornerIdx = i;
                }
              }
            } else {
              cornerIdx = 0;
            }
          }
          isoCornerIndexRef.current = cornerIdx;
          const [cx, cz] = ISO_CORNERS[cornerIdx];
          const isoDir = new THREE.Vector3(cx, 1, cz).normalize();
          nextCam.up.set(0, 1, 0);
          nextCam.position.copy(target).addScaledVector(isoDir, dist);
          nextCam.lookAt(target);
        }
      } else {
        // Free vertical orbit for Perspective & Orthographic modes
        controls.minPolarAngle = 0.002;
        controls.maxPolarAngle = Math.PI - 0.002;

        // Snap to clean flat cardinal elevation ONLY on explicit ORTHO re-click,
        // or on very first ORTHO entry coming directly from ISO (when no prior ORTHO view exists).
        if (
          mode === 'orthographic' &&
          !isPlayModeRef.current &&
          (options?.snapOrthoCardinal || (!saved && prevMode === 'isometric'))
        ) {
          const curDir = nextCam.position.clone().sub(target).normalize();
          const poleEps = 0.015;
          let flatDir: THREE.Vector3;
          if (options?.snapOrthoCardinal && curDir.y > 0.78) {
            flatDir = new THREE.Vector3(0, Math.cos(poleEps), Math.sin(poleEps));
          } else if (Math.abs(curDir.z) >= Math.abs(curDir.x)) {
            flatDir = new THREE.Vector3(0, 0, curDir.z >= 0 ? 1 : -1);
          } else {
            flatDir = new THREE.Vector3(curDir.x >= 0 ? 1 : -1, 0, 0);
          }
          nextCam.up.set(0, 1, 0);
          nextCam.position.copy(target).addScaledVector(flatDir, dist);
          nextCam.lookAt(target);
        }
      }

      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamping;

      activeProjectionRef.current = mode;
    },
    []
  );

  // 2. Update Render Settings, Studio Floor, Backdrop, Aspect Frame, Sun, Shadows, Bloom & Materials
  useEffect(() => {
    personaRef.current = persona;
    renderSettingsRef.current = renderSettings;
    if (!sceneRef.current) return;
    const isRenderMode = persona === 'render';
    const cw = containerRef.current?.clientWidth || 1280;
    const ch = containerRef.current?.clientHeight || 720;

    // Keep containerRef 100% full-bleed across all modes (1:1 MagicaVoxel transition, zero camera/FOV jump)
    if (containerRef.current) {
      containerRef.current.style.width = '100%';
      containerRef.current.style.height = '100%';
    }
    applyBackdropToScene(cw, ch);

    // Compute dynamic scene bounds for 256-scale shadows, studio floor scaling, and Studio Pedestal fit
    const rulerBounds = computeSceneRulerBounds(nodesRef.current, isolatedNodeId);
    const spanX = rulerBounds.hasContent ? Math.max(16, rulerBounds.maxX - rulerBounds.minX) : 32;
    const spanZ = rulerBounds.hasContent ? Math.max(16, rulerBounds.maxZ - rulerBounds.minZ) : 32;
    const sceneRadius = Math.max(14, Math.hypot(spanX, spanZ) * 0.52);
    const pedCenterX = rulerBounds.hasContent ? (rulerBounds.minX + rulerBounds.maxX) * 0.5 : 0;
    const pedCenterZ = rulerBounds.hasContent ? (rulerBounds.minZ + rulerBounds.maxZ) * 0.5 : 0;
    sceneBoundsRadiusRef.current = sceneRadius;
    pedestalCenterRef.current = [pedCenterX, pedCenterZ];

    // PRES-1: Procedural Studio HDRI Environment Map per preset (cached, zero external URLs)
    const hdriPreset: StudioHdriPreset = renderSettings.studioHdriPreset || 'studio';
    if (isRenderMode && hdriPreset !== 'studio' && rendererRef.current) {
      let cachedEnv = studioEnvMapCacheRef.current.get(hdriPreset);
      if (!cachedEnv) {
        cachedEnv = createProceduralStudioEnvMap(rendererRef.current, hdriPreset);
        studioEnvMapCacheRef.current.set(hdriPreset, cachedEnv);
      }
      sceneRef.current.environment = cachedEnv;
    } else if (defaultRoomEnvTexRef.current) {
      sceneRef.current.environment = defaultRoomEnvTexRef.current;
    }
    (sceneRef.current as any).environmentIntensity = renderSettings.envIntensity ?? 0.65;

    const atmo = evaluateAtmosphereState(renderSettings);

    if (renderSettings.volumetricFog || renderSettings.fogEnabled) {
      const fogHex = renderSettings.volumetricFog
        ? (renderSettings.volFogColor || atmo.horizonHex)
        : isRenderMode
          ? (renderSettings.backdropMode === 'sky' ? atmo.horizonHex : (renderSettings.backdropColor || '#111317'))
          : (renderSettings.editorBgColor2 || renderSettings.editorBgColor || '#111317');
      const fogDensity = renderSettings.volumetricFog
        ? Math.max(0.001, Math.min(0.05, (renderSettings.volFogDensity ?? 0.014) * 0.65))
        : Math.max(0.0005, Math.min(0.08, renderSettings.fogDensity ?? 0.008));
      sceneRef.current.fog = new THREE.FogExp2(fogHex, fogDensity);
    } else {
      sceneRef.current.fog = null;
    }

    if (keyLightRef.current) {
      keyLightRef.current.intensity = renderSettings.keyLightIntensity * atmo.activeLightIntensityScale;
      keyLightRef.current.color = new THREE.Color(atmo.activeLightColorHex);
      keyLightRef.current.castShadow = !isSoftwareGlRef.current && renderSettings.groundShadow;

      const sunDist = Math.max(64, sceneRadius * 2.2);
      keyLightRef.current.position.set(
        atmo.activeLightDir.x * sunDist,
        atmo.activeLightDir.y * sunDist,
        atmo.activeLightDir.z * sunDist
      );
      const shadowHalf = Math.max(42, sceneRadius * 1.48);
      if (Math.abs(keyLightRef.current.shadow.camera.right - shadowHalf) > 2) {
        keyLightRef.current.shadow.camera.left = -shadowHalf;
        keyLightRef.current.shadow.camera.right = shadowHalf;
        keyLightRef.current.shadow.camera.top = shadowHalf;
        keyLightRef.current.shadow.camera.bottom = -shadowHalf;
        keyLightRef.current.shadow.camera.far = Math.max(180, sunDist * 3.2);
        keyLightRef.current.shadow.camera.updateProjectionMatrix();
      }
      keyLightRef.current.shadow.bias = -0.00045;
      keyLightRef.current.shadow.normalBias = Math.max(0.03, Math.min(0.28, sceneRadius * 0.0014));
    }
    if (fillLightRef.current) {
      fillLightRef.current.intensity = renderSettings.fillLightIntensity;
      fillLightRef.current.color.set(renderSettings.fillLightColor || '#cbd5e1');
    }
    if (rimLightRef.current) {
      rimLightRef.current.intensity = renderSettings.rimLightIntensity;
      rimLightRef.current.color.set(renderSettings.rimLightColor || '#e2e8f0');
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = renderSettings.ambientIntensity * 0.3;
    }

    const floorMode = renderSettings.studioFloorMode || 'matte';
    const pedStyle = isRenderMode ? (renderSettings.studioPedestal || 'none') : 'none';
    const pedColor = renderSettings.studioPedestalColor || '#1e222b';
    const pedRough = renderSettings.studioFloorRoughness ?? 0.24;
    const pedDims = computePedestalDimensions(pedStyle, sceneRadius);

    if (studioPedestalGroupRef.current) {
      const nextPedKey = `${pedStyle}:${pedColor}:${Math.round(sceneRadius)}:${pedRough.toFixed(2)}`;
      if (studioPedestalKeyRef.current !== nextPedKey) {
        populateStudioPedestalGroup(
          studioPedestalGroupRef.current,
          pedStyle,
          pedColor,
          sceneRadius,
          pedRough
        );
        studioPedestalKeyRef.current = nextPedKey;
      }
      studioPedestalGroupRef.current.position.set(pedCenterX, 0, pedCenterZ);
      studioPedestalGroupRef.current.visible = isRenderMode && pedStyle !== 'none';
    }

    const floorY = isRenderMode && pedStyle !== 'none' ? -pedDims.height : 0;
    const vpmGrid = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = !isRenderMode && renderSettings.groundGrid;
      const gMat = gridHelperRef.current.material as THREE.ShaderMaterial;
      if (gMat.uniforms?.uOpacity) {
        gMat.uniforms.uOpacity.value = Math.max(0.01, Math.min(1, renderSettings.groundGridBrightness ?? 0.06));
      }
      if (gMat.uniforms?.uFadeRange) {
        gMat.uniforms.uFadeRange.value = Math.max(0.35, Math.min(4.0, renderSettings.groundGridRange ?? 0.5));
      }
      if (gMat.uniforms?.uMeterScale) {
        gMat.uniforms.uMeterScale.value =
          vpmGrid === null ? 0.0 : vpmGrid <= 2 ? 10.0 : vpmGrid;
      }
    }
    if (scaleRulerGroupRef.current) {
      scaleRulerGroupRef.current.visible =
        !isRenderMode && !isPlayMode && !!renderSettings.showScaleRuler;
      const bounds = rulerBounds;
      const nextKey = `${Math.floor(bounds.minX)}:${Math.ceil(bounds.maxX)}:${Math.round(bounds.maxY)}:${Math.floor(bounds.minZ)}:${Math.ceil(bounds.maxZ)}:${bounds.hasContent ? 1 : 0}:${vpmGrid ?? 'none'}`;
      if (scaleRulerKeyRef.current !== nextKey) {
        populateScaleRulerGroup(scaleRulerGroupRef.current, bounds, vpmGrid);
        scaleRulerKeyRef.current = nextKey;
      }
      scaleRulerGroupRef.current.position.set(0, 0, 0);
    }
    const showStudioFloor = isRenderMode && (floorMode === 'matte' || floorMode === 'reflective');
    if (studioFloorMeshRef.current) {
      studioFloorMeshRef.current.visible = showStudioFloor;
      studioFloorMeshRef.current.position.set(pedCenterX, floorY - 0.06, pedCenterZ);
      const floorOuterR = Math.max(96, sceneRadius * 3.1);
      const floorScale = floorOuterR / 78;
      studioFloorMeshRef.current.scale.set(floorScale, floorScale, 1);
      studioFloorMeshRef.current.receiveShadow = !isSoftwareGlRef.current && showStudioFloor && renderSettings.groundShadow;
      if (showStudioFloor) {
        const sMat = studioFloorMeshRef.current.material as THREE.MeshStandardMaterial;
        sMat.color.set(renderSettings.studioFloorColor || '#1a1d24');
        if (floorMode === 'reflective') {
          sMat.roughness = renderSettings.studioFloorRoughness ?? 0.24;
          sMat.metalness = 0.55;
          sMat.envMapIntensity = 1.25;
        } else {
          sMat.roughness = 0.88;
          sMat.metalness = 0.04;
          sMat.envMapIntensity = 0.35;
        }
        sMat.needsUpdate = true;
      }
    }
    if (groundShadowMeshRef.current) {
      // Never render groundShadowMesh coplanar on top of studioFloorMesh (studioFloorMesh already receives shadows!)
      const showShadow =
        renderSettings.groundShadow &&
        !showStudioFloor &&
        (!isRenderMode || floorMode === 'shadow');
      groundShadowMeshRef.current.visible = showShadow;
      groundShadowMeshRef.current.position.y = floorY - 0.03;
      const shadowScale = Math.max(1.0, (sceneRadius * 3.2) / 210);
      groundShadowMeshRef.current.scale.set(shadowScale, shadowScale, 1);
      groundShadowMeshRef.current.receiveShadow = !isSoftwareGlRef.current && showShadow;
    }

    if (orbitControlsRef.current && !isPlayMode) {
      orbitControlsRef.current.mouseButtons.LEFT =
        isRenderMode && !isPickingColor
          ? THREE.MOUSE.ROTATE
          : (null as unknown as THREE.MOUSE);
    }

    if (isRenderMode) {
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
    }

    if (bokehPassRef.current) {
      const dofOn = Boolean(renderSettings.dofEnabled && !isSoftwareGlRef.current);
      bokehPassRef.current.enabled = dofOn;
      const u = bokehPassRef.current.uniforms as Record<string, THREE.IUniform>;
      if (u.focus) u.focus.value = renderSettings.dofFocus ?? 48;
      if (u.aperture) u.aperture.value = (renderSettings.dofAperture ?? 0.25) * 0.0006;
      if (u.maxblur) u.maxblur.value = 0.014;
    }
    if (bloomPassRef.current) {
      const bloomOn = Boolean(renderSettings.bloomGlow && (renderSettings.bloomIntensity ?? 0) > 0.005);
      bloomPassRef.current.enabled = bloomOn;
      bloomPassRef.current.strength = bloomOn
        ? (renderSettings.bloomIntensity ?? 0.45) * 0.24
        : 0.0;
    }
    if (focusPassRef.current) {
      const fMode = renderSettings.focusMode || 'off';
      const fModeInt = fMode === 'circle' ? 1 : fMode === 'box' ? 2 : fMode === 'tiltshift' ? 3 : 0;
      const fp = renderSettings.focusPoint || [0.5, 0.5];
      focusPassRef.current.enabled = fModeInt !== 0 && !isSoftwareGlRef.current;
      focusPassRef.current.uniforms.uFocusMode.value = fModeInt;
      focusPassRef.current.uniforms.uFocusPoint.value.set(fp[0], 1.0 - fp[1]);
      focusPassRef.current.uniforms.uFocusSize.value = Math.max(0.02, Math.min(0.85, renderSettings.focusSize ?? 0.18));
      focusPassRef.current.uniforms.uFocusFeather.value = Math.max(0.02, Math.min(0.85, renderSettings.focusFeather ?? 0.22));
      focusPassRef.current.uniforms.uFocusBlur.value = Math.max(0, Math.min(1, renderSettings.focusBlur ?? 0.65));
      focusPassRef.current.uniforms.uFocusAngle.value = THREE.MathUtils.degToRad(renderSettings.focusAngle ?? 0);
      focusPassRef.current.uniforms.uFocusAspect.value = Math.max(0.3, Math.min(3.0, renderSettings.focusAspect ?? 1.35));
    }
    if (perspCameraRef.current) {
      perspCameraRef.current.fov = renderSettings.fov;
      perspCameraRef.current.updateProjectionMatrix();
    }

    const desiredProj: CameraProjectionMode = renderSettings.cameraProjection || 'perspective';
    if (!isPlayModeRef.current && activeProjectionRef.current !== desiredProj) {
      switchCameraProjection(desiredProj, desiredProj === 'isometric');
    }

    const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
    const aoIntensity = renderSettings.aoIntensity ?? 0.65;
    const emissiveMult = Math.max(0, renderSettings.emissiveMultiplier ?? 1.0);
    nodeRenderStatesRef.current.forEach(state => {
      if (state.opaqueMat?.userData?.voxelUniforms) {
        state.opaqueMat.userData.voxelUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
        state.opaqueMat.userData.voxelUniforms.uGridDarkness.value = renderSettings.edgeDarkness;
        state.opaqueMat.userData.voxelUniforms.uStudsEnabled.value = renderSettings.studs ? 1.0 : 0.0;
        if (state.opaqueMat.userData.voxelUniforms.uAoIntensity) {
          state.opaqueMat.userData.voxelUniforms.uAoIntensity.value = aoIntensity;
        }
        if (state.opaqueMat.userData.voxelUniforms.uEmissiveMultiplier) {
          state.opaqueMat.userData.voxelUniforms.uEmissiveMultiplier.value = emissiveMult;
        }
      }
      if (state.fluidMat?.userData?.fluidUniforms) {
        state.fluidMat.userData.fluidUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
        state.fluidMat.userData.fluidUniforms.uGridDarkness.value = renderSettings.edgeDarkness * 0.5;
      }
    });
  }, [renderSettings, persona, nodes, isolatedNodeId, applyBackdropToScene, switchCameraProjection]);

  // WORLD-1: Configurable World Tile-Grid Overlay (16 / 32 / 64 / 128 / 256 vx)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (worldTileGridRef.current) {
      scene.remove(worldTileGridRef.current);
      worldTileGridRef.current.geometry.dispose();
      (worldTileGridRef.current.material as THREE.Material).dispose();
      worldTileGridRef.current = null;
    }
    const tileSize = worldSettings.tileGridSize;
    const showWorldGrid =
      persona !== 'render' && !isPlayMode && worldSettings.showTileGrid && tileSize >= 16;
    if (showWorldGrid) {
      const halfCells = tileSize >= 128 ? 6 : 10;
      const halfExtent = halfCells * tileSize;
      const verts: number[] = [];
      const y = 0.04;
      for (let i = -halfCells; i <= halfCells; i++) {
        const coord = i * tileSize;
        verts.push(-halfExtent, y, coord, halfExtent, y, coord);
        verts.push(coord, y, -halfExtent, coord, y, halfExtent);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      const tileLines = new THREE.LineSegments(geo, mat);
      tileLines.frustumCulled = false;
      tileLines.renderOrder = -8;
      scene.add(tileLines);
      worldTileGridRef.current = tileLines;
    }
    return () => {
      if (worldTileGridRef.current && sceneRef.current) {
        sceneRef.current.remove(worldTileGridRef.current);
        worldTileGridRef.current.geometry.dispose();
        (worldTileGridRef.current.material as THREE.Material).dispose();
        worldTileGridRef.current = null;
      }
    };
  }, [worldSettings.tileGridSize, worldSettings.showTileGrid, persona, isPlayMode]);

  // VE-1: Onion Skinning / Ghost Frames for prev & next keyframe poses in Animate mode
  useEffect(() => {
    const prevGroup = onionPrevGroupRef.current;
    const nextGroup = onionNextGroupRef.current;
    const prevMat = onionPrevMatRef.current;
    const nextMat = onionNextMatRef.current;
    if (!prevGroup || !nextGroup || !prevMat || !nextMat) return;

    // Clear previous ghost meshes without disposing shared chunk geometries
    while (prevGroup.children.length > 0) prevGroup.remove(prevGroup.children[0]);
    while (nextGroup.children.length > 0) nextGroup.remove(nextGroup.children[0]);
    prevGroup.parent?.remove(prevGroup);
    nextGroup.parent?.remove(nextGroup);
    prevGroup.visible = false;
    nextGroup.visible = false;

    if (persona !== 'animate' || !onionSkinEnabled || isPlaying) return;

    const activeNode = nodes.find(n => n.id === activeNodeId);
    if (!activeNode || !activeNode.keyframes || activeNode.keyframes.length < 2) {
      return;
    }

    const activeGroup = nodeGroupsRef.current.get(activeNodeId);
    const parentObj = activeGroup?.parent || sceneRef.current;
    if (!parentObj) return;

    const sortedKfs = [...activeNode.keyframes].sort((a, b) => a.time - b.time);
    let prevKf = null as (typeof sortedKfs)[number] | null;
    let nextKf = null as (typeof sortedKfs)[number] | null;
    for (const kf of sortedKfs) {
      if (kf.time < currentTime - 0.015) prevKf = kf;
      if (!nextKf && kf.time > currentTime + 0.015) nextKf = kf;
    }

    const evalNodePoseAtTime = (
      node: SceneNode,
      t: number
    ): { position: [number, number, number]; rotation: [number, number, number] } => {
      const kfs = node.keyframes;
      if (!kfs || kfs.length === 0) {
        return { position: node.position, rotation: node.rotation };
      }
      const sorted = [...kfs].sort((a, b) => a.time - b.time);
      if (t <= sorted[0].time) {
        return { position: sorted[0].position, rotation: sorted[0].rotation };
      }
      const last = sorted[sorted.length - 1];
      if (t >= last.time) {
        return { position: last.position, rotation: last.rotation };
      }
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (t >= a.time && t <= b.time) {
          const span = Math.max(1e-6, b.time - a.time);
          const rawT = Math.max(0, Math.min(1, (t - a.time) / span));
          const eased = applyKeyframeEasing(rawT, a.easing);
          return {
            position: [
              THREE.MathUtils.lerp(a.position[0], b.position[0], eased),
              THREE.MathUtils.lerp(a.position[1], b.position[1], eased),
              THREE.MathUtils.lerp(a.position[2], b.position[2], eased),
            ],
            rotation: [
              THREE.MathUtils.lerp(a.rotation[0], b.rotation[0], eased),
              THREE.MathUtils.lerp(a.rotation[1], b.rotation[1], eased),
              THREE.MathUtils.lerp(a.rotation[2], b.rotation[2], eased),
            ],
          };
        }
      }
      return { position: node.position, rotation: node.rotation };
    };

    const attachNodeSubtree = (
      node: SceneNode,
      targetGroup: THREE.Group,
      sampleTime: number,
      mat: THREE.MeshBasicMaterial,
      isRoot: boolean
    ): number => {
      let meshCount = 0;
      const host = isRoot ? targetGroup : new THREE.Group();
      if (!isRoot) {
        const pose = evalNodePoseAtTime(node, sampleTime);
        host.position.set(pose.position[0], pose.position[1], pose.position[2]);
        host.rotation.set(
          THREE.MathUtils.degToRad(pose.rotation[0]),
          THREE.MathUtils.degToRad(pose.rotation[1]),
          THREE.MathUtils.degToRad(pose.rotation[2]),
          'XYZ'
        );
        targetGroup.add(host);
      }

      // Chunk geometries already have -node.pivot baked into their vertex positions (zero extra pivot offset!)
      const renderState = nodeRenderStatesRef.current.get(node.id);
      if (renderState && renderState.chunks.size > 0 && node.visible) {
        renderState.chunks.forEach(entry => {
          if (entry.opaque) {
            const m = new THREE.Mesh(entry.opaque.geometry, mat);
            m.renderOrder = 2;
            host.add(m);
            meshCount++;
          }
          if (entry.fluid) {
            const m = new THREE.Mesh(entry.fluid.geometry, mat);
            m.renderOrder = 2;
            host.add(m);
            meshCount++;
          }
        });
      }

      // Include visible child parts attached to this node so hierarchical rigs stay intact
      for (const child of nodes) {
        if (child.parentId === node.id && child.visible) {
          meshCount += attachNodeSubtree(child, host, sampleTime, mat, false);
        }
      }
      return meshCount;
    };

    const populateGhost = (
      ghostRoot: THREE.Group,
      kf: (typeof sortedKfs)[number],
      mat: THREE.MeshBasicMaterial
    ) => {
      ghostRoot.position.set(kf.position[0], kf.position[1], kf.position[2]);
      ghostRoot.rotation.set(
        THREE.MathUtils.degToRad(kf.rotation[0]),
        THREE.MathUtils.degToRad(kf.rotation[1]),
        THREE.MathUtils.degToRad(kf.rotation[2]),
        'XYZ'
      );
      const count = attachNodeSubtree(activeNode, ghostRoot, kf.time, mat, true);
      if (count > 0) {
        ghostRoot.visible = true;
        parentObj.add(ghostRoot);
      }
    };

    if (prevKf) populateGhost(prevGroup, prevKf, prevMat);
    if (nextKf) populateGhost(nextGroup, nextKf, nextMat);
  }, [persona, onionSkinEnabled, isPlaying, activeNodeId, currentTime, nodes]);

  // Auto-fit camera around target nodes
  const fitCameraToNodes = useCallback((targetNodes: SceneNode[]) => {
    if (!cameraRef.current || !orbitControlsRef.current) return;
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;

    if (sceneRef.current) {
      sceneRef.current.updateMatrixWorld(true);
    }

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let hasVoxels = false;

    const cornerVec = new THREE.Vector3();
    targetNodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (group) group.updateWorldMatrix(true, false);
      const [w, h, d] = node.size;
      const wh = w * h;
      const vox = node.voxels;
      if (vox.length === 0) return;

      let lMinX = Infinity, lMinY = Infinity, lMinZ = Infinity;
      let lMaxX = -Infinity, lMaxY = -Infinity, lMaxZ = -Infinity;
      let nodeHasVoxels = false;

      for (let z = 0; z < d; z++) {
        const zBase = z * wh;
        for (let y = 0; y < h; y++) {
          const rowBase = zBase + y * w;
          for (let x = 0; x < w; x++) {
            if (vox[rowBase + x] > 0) {
              if (x < lMinX) lMinX = x;
              if (y < lMinY) lMinY = y;
              if (z < lMinZ) lMinZ = z;
              if (x > lMaxX) lMaxX = x;
              if (y > lMaxY) lMaxY = y;
              if (z > lMaxZ) lMaxZ = z;
              nodeHasVoxels = true;
            }
          }
        }
      }

      if (nodeHasVoxels) {
        hasVoxels = true;
        const [px, py, pz] = node.pivot;
        const xs = [lMinX - px, lMaxX + 1 - px];
        const ys = [lMinY - py, lMaxY + 1 - py];
        const zs = [lMinZ - pz, lMaxZ + 1 - pz];
        for (let ix = 0; ix < 2; ix++) {
          for (let iy = 0; iy < 2; iy++) {
            for (let iz = 0; iz < 2; iz++) {
              cornerVec.set(xs[ix], ys[iy], zs[iz]);
              if (group) {
                cornerVec.applyMatrix4(group.matrixWorld);
              } else {
                cornerVec.x += node.position[0];
                cornerVec.y += node.position[1];
                cornerVec.z += node.position[2];
              }
              if (cornerVec.x < minX) minX = cornerVec.x;
              if (cornerVec.y < minY) minY = cornerVec.y;
              if (cornerVec.z < minZ) minZ = cornerVec.z;
              if (cornerVec.x > maxX) maxX = cornerVec.x;
              if (cornerVec.y > maxY) maxY = cornerVec.y;
              if (cornerVec.z > maxZ) maxZ = cornerVec.z;
            }
          }
        }
      }
    });

    if (!hasVoxels) {
      const first = targetNodes[0];
      if (first) {
        const group = nodeGroupsRef.current.get(first.id);
        if (group) group.updateWorldMatrix(true, false);
        const corners = [
          new THREE.Vector3(-first.pivot[0], -first.pivot[1], -first.pivot[2]),
          new THREE.Vector3(first.size[0] - first.pivot[0], first.size[1] - first.pivot[1], first.size[2] - first.pivot[2]),
        ];
        corners.forEach(corner => {
          const wCorner = group ? corner.applyMatrix4(group.matrixWorld) : corner.add(new THREE.Vector3(...first.position));
          minX = Math.min(minX, wCorner.x);
          minY = Math.min(minY, wCorner.y);
          minZ = Math.min(minZ, wCorner.z);
          maxX = Math.max(maxX, wCorner.x);
          maxY = Math.max(maxY, wCorner.y);
          maxZ = Math.max(maxZ, wCorner.z);
        });
      } else {
        minX = -16; minY = 0; minZ = -16;
        maxX = 16; maxY = 32; maxZ = 16;
      }
    }

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const centerZ = (minZ + maxZ) / 2;

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const spanZ = maxZ - minZ;
    const maxSpan = Math.max(spanX, spanY, spanZ, 8);

    controls.target.set(centerX, centerY, centerZ);
    const dist = maxSpan * 1.8;
    camera.up.set(0, 1, 0);
    if (activeProjectionRef.current === 'isometric') {
      const isoDir = new THREE.Vector3(1, 1, 1).normalize();
      camera.position.set(
        centerX + isoDir.x * dist,
        centerY + isoDir.y * dist,
        centerZ + isoDir.z * dist
      );
    } else {
      camera.position.set(centerX + dist * 0.7, centerY + dist * 0.6, centerZ + dist * 0.9);
    }
    if (camera instanceof THREE.OrthographicCamera) {
      const w = Math.max(1, containerRef.current?.clientWidth || 1280);
      const h = Math.max(1, containerRef.current?.clientHeight || 720);
      const aspect = w / h;
      orthoFrustumHeightRef.current = Math.max(8, maxSpan * 1.55);
      const halfH = orthoFrustumHeightRef.current * 0.5;
      const halfW = halfH * aspect;
      camera.left = -halfW;
      camera.right = halfW;
      camera.top = halfH;
      camera.bottom = -halfH;
      camera.zoom = 1;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(centerX, centerY, centerZ);
    // Clear per-mode camera memory so switching modes adapts cleanly to the newly framed scene
    savedModeCamerasRef.current = {};
    const prevDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = prevDamping;
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isPlayModeRef.current) return;
      const key = e.key.toLowerCase();
      if (key === 'f') {
        fitCameraToNodes(nodesRef.current);
      } else if (key === 'o') {
        const cur = renderSettingsRef.current.cameraProjection || 'perspective';
        const next: CameraProjectionMode = cur === 'perspective' ? 'orthographic' : 'perspective';
        onUpdateRenderSettingsRef.current?.({ cameraProjection: next });
        sounds.playTick();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [fitCameraToNodes]);

  const snapCameraToView = useCallback((face: ViewCubeFace) => {
    if (!cameraRef.current || !orbitControlsRef.current) return;
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;

    // If already smoothly gliding into this exact face (e.g. second click of a rapid 2x click),
    // let the current settle animation finish cleanly without stuttering.
    if (viewSnapAnimRef.current.active && viewSnapAnimRef.current.face === face) {
      return;
    }

    flyToAnimRef.current.active = false;
    const target = controls.target.clone();
    const dist = Math.max(2, camera.position.distanceTo(target));

    // If user clicks a flat ViewCube face (Front/Top/Down/Side) while in locked ISO mode,
    // save current ISO pose, unlock polar tilt and switch cleanly to free Orthographic mode.
    if (face !== 'iso' && activeProjectionRef.current === 'isometric') {
      savedModeCamerasRef.current.isometric = {
        position: camera.position.clone(),
        target: controls.target.clone(),
        orthoFrustumHeight:
          camera instanceof THREE.OrthographicCamera ? orthoFrustumHeightRef.current : undefined,
        orthoZoom: camera instanceof THREE.OrthographicCamera ? camera.zoom : undefined,
      };
      controls.minPolarAngle = 0.002;
      controls.maxPolarAngle = Math.PI - 0.002;
      activeProjectionRef.current = 'orthographic';
      onUpdateRenderSettingsRef.current?.({ cameraProjection: 'orthographic' });
    }

    // OrbitControls always requires camera.up = (0, 1, 0); tiny polar offset (0.17 deg)
    // safely inside [minPolarAngle, maxPolarAngle] yields exact Top/Down without gimbal lock.
    const poleEps = 0.003;
    const targetDir = new THREE.Vector3();
    switch (face) {
      case 'top':
        targetDir.set(0, Math.cos(poleEps), Math.sin(poleEps));
        break;
      case 'bottom':
        targetDir.set(0, -Math.cos(poleEps), Math.sin(poleEps));
        break;
      case 'front':
        targetDir.set(0, 0, 1);
        break;
      case 'back':
        targetDir.set(0, 0, -1);
        break;
      case 'left':
        targetDir.set(-1, 0, 0);
        break;
      case 'right':
        targetDir.set(1, 0, 0);
        break;
      case 'iso':
      default:
        targetDir.set(1, 1, 1).normalize();
        break;
    }

    const startDir = camera.position.clone().sub(target);
    if (startDir.lengthSq() < 1e-6) {
      startDir.copy(targetDir);
    } else {
      startDir.normalize();
    }

    if (startDir.dot(targetDir) > 0.999995) {
      // Already dead-on this face — lock coordinates strictly and flush damping
      viewSnapAnimRef.current.active = false;
      viewSnapAnimRef.current.face = null;
      camera.up.set(0, 1, 0);
      camera.position.copy(target).addScaledVector(targetDir, dist);
      camera.lookAt(target);
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamping;
    } else {
      const snap = viewSnapAnimRef.current;
      snap.startDir.copy(startDir);
      snap.targetDir.copy(targetDir);
      snap.target.copy(target);
      snap.dist = dist;
      snap.elapsed = 0;
      snap.duration = 0.28;
      snap.face = face;
      snap.active = true;
    }
    sounds.playTick();
  }, []);

  const rotateCameraAroundTarget = useCallback((angleDeg: number) => {
    if (!cameraRef.current || !orbitControlsRef.current) return;
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;
    flyToAnimRef.current.active = false;

    const target = controls.target.clone();
    const curDir = camera.position.clone().sub(target);
    const dist = Math.max(2, curDir.length());
    curDir.normalize();

    // If a rotation animation is already running, chain from its target direction
    const baseDir = viewSnapAnimRef.current.active
      ? viewSnapAnimRef.current.targetDir.clone()
      : curDir.clone();
    const rad = THREE.MathUtils.degToRad(angleDeg);
    const nextDir = baseDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), rad).normalize();

    const snap = viewSnapAnimRef.current;
    snap.startDir.copy(curDir);
    snap.targetDir.copy(nextDir);
    snap.target.copy(target);
    snap.dist = dist;
    snap.elapsed = 0;
    snap.duration = 0.22;
    snap.face = null;
    snap.active = true;
    sounds.playTick();
  }, []);

  const orbitCameraByDrag = useCallback((deltaX: number, deltaY: number) => {
    if (!cameraRef.current || !orbitControlsRef.current) return;
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;
    const target = controls.target;
    viewSnapAnimRef.current.active = false;
    viewSnapAnimRef.current.face = null;
    flyToAnimRef.current.active = false;

    // If user drags vertically out of locked ISO mode, unlock polar angle cleanly into free Ortho
    if (activeProjectionRef.current === 'isometric' && Math.abs(deltaY) > 1.2) {
      controls.minPolarAngle = 0.002;
      controls.maxPolarAngle = Math.PI - 0.002;
      activeProjectionRef.current = 'orthographic';
      onUpdateRenderSettingsRef.current?.({ cameraProjection: 'orthographic' });
    }

    const offset = camera.position.clone().sub(target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    const sensitivity = 0.0125;
    sph.theta -= deltaX * sensitivity;
    const minPhi = Math.max(0.003, controls.minPolarAngle || 0.003);
    const maxPhi = Math.min(Math.PI - 0.003, controls.maxPolarAngle || Math.PI - 0.003);
    sph.phi = Math.max(minPhi, Math.min(maxPhi, sph.phi - deltaY * sensitivity));
    offset.setFromSpherical(sph);

    camera.up.set(0, 1, 0);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    const prevDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = prevDamping;
  }, []);

  const handleViewCubeDragStateChange = useCallback((dragging: boolean) => {
    ptOrbitDraggingRef.current = dragging;
    if (dragging) {
      ptLastInteractTimeRef.current = performance.now();
    }
  }, []);

  // Attach/Detach TransformControls (supports Camera Waypoints, Particle Emitters, and SceneNodes)
  useEffect(() => {
    const tc = transformControlsRef.current;
    const tcHelper = tcHelperRef.current;
    const pivotProxy = pivotProxyRef.current;
    const camProxy = cameraGizmoProxyRef.current;
    const fxProxy = particleGizmoProxyRef.current;
    const scene = sceneRef.current;
    const overlayScene = cameraOverlaySceneRef.current;
    const fxOverlayScene = particleOverlaySceneRef.current;
    if (!tc) return;

    // Priority 1: Active 3D Camera Path Waypoint / Look-At Target handle editing (Animate & Render only)
    if (
      (persona === 'animate' || persona === 'render') &&
      !isShowcaseMode &&
      cameraPath?.enabled &&
      !isCameraPreview &&
      !isPlayMode &&
      selectedCameraWaypointId &&
      camProxy
    ) {
      const wp = cameraPath.waypoints.find((w) => w.id === selectedCameraWaypointId);
      if (wp) {
        const pt = selectedCameraHandle === 'target' ? wp.target : wp.position;
        if (!isGizmoDraggingRef.current) {
          camProxy.position.set(pt[0], pt[1], pt[2]);
        }
        camProxy.userData = {
          isCameraHandleProxy: true,
          waypointId: wp.id,
          handleType: selectedCameraHandle,
        };
        if (tcHelper && overlayScene && tcHelper.parent !== overlayScene) {
          overlayScene.add(tcHelper);
        }
        tc.attach(camProxy);
        tc.setMode('translate');
        tc.setSpace('world');
        tc.enabled = true;
        return;
      }
    }

    // Priority 2: Active Voxel Particle Emitter (Move / Rotate / Scale — standalone or child of SceneNode!)
    if (
      selectedEmitterId &&
      !isShowcaseMode &&
      !isPlayMode &&
      !isCameraPreview &&
      fxProxy &&
      scene
    ) {
      const em = particleEmitters.find((e) => e.id === selectedEmitterId);
      if (em) {
        const parentContainer =
          (em.parentId ? nodeGroupsRef.current.get(em.parentId) : null) || scene;
        if (fxProxy.parent !== parentContainer) {
          parentContainer.add(fxProxy);
        }
        if (!isGizmoDraggingRef.current) {
          const rot = getEmitterRotation(em);
          const scl = getEmitterScale(em);
          fxProxy.position.set(em.position[0] || 0, em.position[1] || 0, em.position[2] || 0);
          fxProxy.rotation.set(
            THREE.MathUtils.degToRad(rot[0]),
            THREE.MathUtils.degToRad(rot[1]),
            THREE.MathUtils.degToRad(rot[2]),
            'XYZ'
          );
          fxProxy.scale.set(scl[0], scl[1], scl[2]);
          fxProxy.updateMatrixWorld(true);
        }
        fxProxy.userData = { isParticleProxy: true, emitterId: em.id };
        if (tcHelper && fxOverlayScene && tcHelper.parent !== fxOverlayScene) {
          fxOverlayScene.add(tcHelper);
        }
        tc.attach(fxProxy);
        tc.setMode(particleGizmoMode);
        tc.setSpace(particleGizmoMode === 'scale' ? 'local' : gizmoSpace);
        tc.enabled = true;
        return;
      }
    }

    // Ensure tcHelper lives back in main scene for standard node gizmos
    if (tcHelper && scene && tcHelper.parent !== scene) {
      scene.add(tcHelper);
    }

    if (!showGizmo || isPlayMode || isCameraPreview || persona === 'render' || isolatedNodeId) {
      tc.detach();
      tc.enabled = false;
      return;
    }

    const group = nodeGroupsRef.current.get(activeNodeId);
    if (group) {
      if (gizmoMode === 'pivot' && pivotProxy) {
        if (pivotProxy.parent !== group) group.add(pivotProxy);
        pivotProxy.position.set(0, 0, 0);
        pivotProxy.rotation.set(0, 0, 0);
        pivotProxy.userData = { isPivotProxy: true, nodeId: activeNodeId };
        tc.attach(pivotProxy);
        tc.setMode('translate');
        tc.setSpace('local');
      } else {
        tc.attach(group);
        tc.setMode(gizmoMode === 'rotate' ? 'rotate' : 'translate');
        tc.setSpace(gizmoSpace);
      }
      tc.enabled = true;
    } else {
      tc.detach();
      tc.enabled = false;
    }
  }, [
    gizmoMode,
    gizmoSpace,
    showGizmo,
    activeNodeId,
    persona,
    nodes,
    isolatedNodeId,
    isPlayMode,
    isShowcaseMode,
    isCameraPreview,
    cameraPath,
    selectedCameraWaypointId,
    selectedCameraHandle,
    selectedEmitterId,
    particleEmitters,
    particleGizmoMode,
  ]);

  // CAM-1: Enter / Exit Live Camera View Preview (save & restore editor camera cleanly)
  useEffect(() => {
    const cam = perspCameraRef.current;
    const ctrl = orbitControlsRef.current;
    if (!cam || !ctrl) return;

    if (isCameraPreview) {
      if (!savedPrePreviewCamRef.current) {
        savedPrePreviewCamRef.current = {
          pos: cam.position.clone(),
          target: ctrl.target.clone(),
          fov: cam.fov,
        };
      }
      ctrl.enabled = false;
    } else if (savedPrePreviewCamRef.current) {
      const saved = savedPrePreviewCamRef.current;
      savedPrePreviewCamRef.current = null;
      cam.position.copy(saved.pos);
      cam.up.set(0, 1, 0);
      cam.fov = saved.fov;
      cam.updateProjectionMatrix();
      ctrl.target.copy(saved.target);
      cam.lookAt(saved.target);
      ctrl.enabled = !isPlayMode;
      ctrl.update();
    }
  }, [isCameraPreview, isPlayMode]);

  // CAM-1: Rebuild 3D Speed-Colored Spline, Look-At Path & Clickable Waypoint Handles
  useEffect(() => {
    const group = cameraPathGroupRef.current;
    if (!group) return;

    // Dispose previous geometries & materials cleanly
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    }
    cameraHandleMeshesRef.current = [];

    if (
      (persona !== 'animate' && persona !== 'render') ||
      isShowcaseMode ||
      !cameraPath?.enabled ||
      cameraPath.waypoints.length === 0 ||
      isCameraPreview ||
      isPlayMode
    ) {
      return;
    }

    const sorted = sortCameraWaypoints(cameraPath.waypoints);

    // 1. Speed-color-coded Catmull-Rom Camera Path + Subtle Look-At Target Path
    if (sorted.length >= 2) {
      const samples = sampleSpeedColoredSpline(cameraPath, 96);
      if (samples.length >= 2) {
        const posArr = new Float32Array(samples.length * 3);
        const colArr = new Float32Array(samples.length * 3);
        const tgtArr = new Float32Array(samples.length * 3);
        const tmpCol = new THREE.Color();

        for (let i = 0; i < samples.length; i++) {
          const s = samples[i];
          posArr[i * 3] = s.position[0];
          posArr[i * 3 + 1] = s.position[1];
          posArr[i * 3 + 2] = s.position[2];
          speedToColor(s.speedNorm, tmpCol);
          colArr[i * 3] = tmpCol.r;
          colArr[i * 3 + 1] = tmpCol.g;
          colArr[i * 3 + 2] = tmpCol.b;

          tgtArr[i * 3] = s.target[0];
          tgtArr[i * 3 + 1] = s.target[1];
          tgtArr[i * 3 + 2] = s.target[2];
        }

        const camCurveGeo = new THREE.BufferGeometry();
        camCurveGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        camCurveGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
        const camCurveMat = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
        });
        group.add(new THREE.Line(camCurveGeo, camCurveMat));

        const tgtCurveGeo = new THREE.BufferGeometry();
        tgtCurveGeo.setAttribute('position', new THREE.BufferAttribute(tgtArr, 3));
        const tgtCurveMat = new THREE.LineDashedMaterial({
          color: 0x34d399,
          dashSize: 1.2,
          gapSize: 0.9,
          transparent: true,
          opacity: 0.55,
        });
        const tgtLine = new THREE.Line(tgtCurveGeo, tgtCurveMat);
        tgtLine.computeLineDistances();
        group.add(tgtLine);
      }
    }

    // 2. Waypoint Spheres, Look-At Target Diamonds & Sightlines
    const sphereGeo = new THREE.SphereGeometry(0.95, 14, 12);
    const diamondGeo = new THREE.OctahedronGeometry(0.72, 0);
    const sightVerts: number[] = [];

    sorted.forEach((wp) => {
      const isSelectedWp = wp.id === selectedCameraWaypointId;
      const isPosSelected = isSelectedWp && selectedCameraHandle === 'position';
      const isTgtSelected = isSelectedWp && selectedCameraHandle === 'target';

      const camMat = new THREE.MeshBasicMaterial({
        color: isPosSelected ? 0xfbbf24 : isSelectedWp ? 0xffffff : 0x4da3ff,
      });
      const camSphere = new THREE.Mesh(sphereGeo.clone(), camMat);
      camSphere.position.set(wp.position[0], wp.position[1], wp.position[2]);
      camSphere.scale.setScalar(isSelectedWp ? 1.25 : 1.0);
      camSphere.userData = {
        isCameraHandle: true,
        waypointId: wp.id,
        handleType: 'position',
      };
      group.add(camSphere);
      cameraHandleMeshesRef.current.push(camSphere);

      const tgtMat = new THREE.MeshBasicMaterial({
        color: isTgtSelected ? 0xfbbf24 : isSelectedWp ? 0x6ee7b7 : 0x10b981,
        wireframe: !isTgtSelected,
      });
      const tgtMesh = new THREE.Mesh(diamondGeo.clone(), tgtMat);
      tgtMesh.position.set(wp.target[0], wp.target[1], wp.target[2]);
      tgtMesh.scale.setScalar(isSelectedWp ? 1.2 : 0.95);
      tgtMesh.userData = {
        isCameraHandle: true,
        waypointId: wp.id,
        handleType: 'target',
      };
      group.add(tgtMesh);
      cameraHandleMeshesRef.current.push(tgtMesh);

      sightVerts.push(
        wp.position[0],
        wp.position[1],
        wp.position[2],
        wp.target[0],
        wp.target[1],
        wp.target[2]
      );
    });

    sphereGeo.dispose();
    diamondGeo.dispose();

    if (sightVerts.length > 0) {
      const sightGeo = new THREE.BufferGeometry();
      sightGeo.setAttribute('position', new THREE.Float32BufferAttribute(sightVerts, 3));
      const sightMat = new THREE.LineBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.32,
      });
      group.add(new THREE.LineSegments(sightGeo, sightMat));
    }
  }, [
    persona,
    isShowcaseMode,
    cameraPath,
    selectedCameraWaypointId,
    selectedCameraHandle,
    isCameraPreview,
    isPlayMode,
  ]);

  // CAM-1: Update Live Camera Frustum Gizmo along the spline at `cameraTime`
  useEffect(() => {
    const fGroup = cameraFrustumGroupRef.current;
    if (!fGroup) return;

    while (fGroup.children.length > 0) {
      const child = fGroup.children[0];
      fGroup.remove(child);
      if (child instanceof THREE.LineSegments || child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    }

    if (
      (persona !== 'animate' && persona !== 'render') ||
      isShowcaseMode ||
      !cameraPath?.enabled ||
      cameraPath.waypoints.length === 0 ||
      isCameraPreview ||
      isPlayMode
    ) {
      return;
    }

    const pose = sampleCameraPath(cameraPath, cameraTime);
    if (!pose) return;

    // Build crisp 3D camera frustum pyramid scaled by FOV
    const depth = 4.5;
    const halfH = Math.tan(THREE.MathUtils.degToRad(pose.fov) * 0.5) * depth;
    const halfW = halfH * (16 / 9);
    const verts = new Float32Array([
      // Pyramid rays from lens apex (0,0,0) to near/far frame (-Z forward in Three.js camera space)
      0, 0, 0, -halfW, halfH, -depth,
      0, 0, 0, halfW, halfH, -depth,
      0, 0, 0, halfW, -halfH, -depth,
      0, 0, 0, -halfW, -halfH, -depth,
      // Frame rectangle
      -halfW, halfH, -depth, halfW, halfH, -depth,
      halfW, halfH, -depth, halfW, -halfH, -depth,
      halfW, -halfH, -depth, -halfW, -halfH, -depth,
      -halfW, -halfH, -depth, -halfW, halfH, -depth,
      // Top-up indicator chevron
      -halfW * 0.35, halfH + 0.25, -depth, 0, halfH + 0.9, -depth,
      0, halfH + 0.9, -depth, halfW * 0.35, halfH + 0.25, -depth,
    ]);
    const frustumGeo = new THREE.BufferGeometry();
    frustumGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const frustumMat = new THREE.LineBasicMaterial({ color: 0xfbbf24 });
    const frustumLines = new THREE.LineSegments(frustumGeo, frustumMat);

    // Orient frustum using a temporary PerspectiveCamera matrix so roll + lookAt match 100%
    const tmpCam = new THREE.PerspectiveCamera(pose.fov, 16 / 9, 0.1, 100);
    applyCameraPoseToThree(tmpCam, pose);
    frustumLines.position.copy(tmpCam.position);
    frustumLines.quaternion.copy(tmpCam.quaternion);
    fGroup.add(frustumLines);

    // Sightline from live frustum to interpolated Look-At target
    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          pose.position[0],
          pose.position[1],
          pose.position[2],
          pose.target[0],
          pose.target[1],
          pose.target[2],
        ],
        3
      )
    );
    const aimMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.45,
    });
    fGroup.add(new THREE.LineSegments(aimGeo, aimMat));
  }, [persona, isShowcaseMode, cameraPath, cameraTime, isCameraPreview, isPlayMode]);

  // Default to Rotate gizmo when entering Animate persona
  useEffect(() => {
    if (persona === 'animate') {
      setGizmoMode('rotate');
      setShowGizmo(true);
    }
  }, [persona]);

  useEffect(() => {
    const handleGizmoKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if (isPlayModeRef.current || disableKeyboardNavRef.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (selectedEmitterIdRef.current) {
        if (key === 'escape') {
          onSelectEmitterRef.current?.(null);
          return;
        }
        if (key === 'j') {
          onChangeParticleGizmoModeRef.current?.('translate');
          return;
        } else if (key === 'k') {
          onChangeParticleGizmoModeRef.current?.('rotate');
          return;
        } else if (key === 'n') {
          onChangeParticleGizmoModeRef.current?.('scale');
          return;
        }
      }

      if (key === 'j') {
        setGizmoMode('translate');
        setShowGizmo(true);
      } else if (key === 'k') {
        setGizmoMode('rotate');
        setShowGizmo(true);
      } else if (key === 'p') {
        setGizmoMode('pivot');
        setShowGizmo(true);
      } else if (key === 'n') {
        setShowGizmo(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleGizmoKey);
    return () => window.removeEventListener('keydown', handleGizmoKey);
  }, []);

  // 3. Update Dual Voxel Meshes (Opaque + Glass/Water) when nodes or palette changes
  useEffect(() => {
    if (!sceneRef.current) return;
    const scene = sceneRef.current;

    const currentIds = nodes.map(n => n.id).join(',');
    const prevIds = prevNodeIdsRef.current;
    prevNodeIdsRef.current = currentIds;

    const isCompletelyNewModel = prevIds !== '' && !nodes.some(n => prevIds.includes(n.id));
    if (isCompletelyNewModel && !isPlayMode) {
      fitCameraToNodes(nodes);
    }

    let totalVoxels = 0;
    let totalTriangles = 0;

    nodes.forEach(node => {
      let group = nodeGroupsRef.current.get(node.id);
      if (!group) {
        group = new THREE.Group();
        group.name = `node-group-${node.id}`;
        group.userData = { nodeId: node.id };
        nodeGroupsRef.current.set(node.id, group);
      }
      group.userData = { nodeId: node.id };
    });

    nodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (!group) return;
      const parentId = node.parentId;
      if (parentId && nodeGroupsRef.current.has(parentId)) {
        const parentGroup = nodeGroupsRef.current.get(parentId)!;
        if (group.parent !== parentGroup) parentGroup.add(group);
      } else {
        if (group.parent !== scene) scene.add(group);
      }
    });

    const isolatedAncestors = new Set<string>();
    if (isolatedNodeId) {
      let curr: string | null = isolatedNodeId;
      while (curr) {
        isolatedAncestors.add(curr);
        const parent = nodes.find(n => n.id === curr);
        curr = parent?.parentId || null;
      }
    }

    const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
    const meshingMode = renderSettings.meshingMode || 'greedy';
    let maxSceneSpan = 32;
    // WORLD-1: Share greedy chunk mesh calculation across Linked Prefab copies in the same pass
    const linkedChunkDataCache = new Map<string, ReturnType<typeof buildVoxelChunkMeshes>>();

    nodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (!group) return;

      group.visible = isolatedNodeId ? isolatedAncestors.has(node.id) : node.visible;
      maxSceneSpan = Math.max(maxSceneSpan, node.size[0], node.size[1], node.size[2]);

      let state = nodeRenderStatesRef.current.get(node.id);
      if (!state) {
        const opaqueMat = createVoxelMaterial({
          gridEnabled: isGridActive,
          gridDarkness: renderSettings.edgeDarkness,
          studsEnabled: renderSettings.studs,
          aoIntensity: renderSettings.aoIntensity ?? 0.65,
          emissiveMultiplier: renderSettings.emissiveMultiplier ?? 1.0,
          isSoftwareGl: isSoftwareGlRef.current,
        });
        const fluidMat = createVoxelFluidMaterial({
          gridEnabled: isGridActive,
          gridDarkness: renderSettings.edgeDarkness * 0.5,
          isSoftwareGl: isSoftwareGlRef.current,
        });
        state = {
          opaqueMat,
          fluidMat,
          chunks: new Map(),
          lastVoxelsRef: null,
          lastVoxelVersion: -1,
          lastSizeKey: '',
          lastPivotKey: '',
          lastSliceKey: '',
          lastMeshingMode: '',
          lastPaletteRef: null,
          totalVoxels: 0,
          totalTriangles: 0,
        };
        nodeRenderStatesRef.current.set(node.id, state);
      }

      // Sync shared per-node material uniforms
      if (state.opaqueMat.userData?.voxelUniforms) {
        state.opaqueMat.userData.voxelUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
        state.opaqueMat.userData.voxelUniforms.uGridDarkness.value = renderSettings.edgeDarkness;
        state.opaqueMat.userData.voxelUniforms.uStudsEnabled.value = renderSettings.studs ? 1.0 : 0.0;
        if (state.opaqueMat.userData.voxelUniforms.uAoIntensity) {
          state.opaqueMat.userData.voxelUniforms.uAoIntensity.value = renderSettings.aoIntensity ?? 0.65;
        }
        if (state.opaqueMat.userData.voxelUniforms.uEmissiveMultiplier) {
          state.opaqueMat.userData.voxelUniforms.uEmissiveMultiplier.value = Math.max(
            0,
            renderSettings.emissiveMultiplier ?? 1.0
          );
        }
      }
      if (state.fluidMat.userData?.fluidUniforms) {
        state.fluidMat.userData.fluidUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
        state.fluidMat.userData.fluidUniforms.uGridDarkness.value = renderSettings.edgeDarkness * 0.5;
      }

      const sizeKey = `${node.size[0]},${node.size[1]},${node.size[2]}`;
      const pivotKey = `${node.pivot[0]},${node.pivot[1]},${node.pivot[2]}`;
      const isNodeSliced =
        node.id === activeNodeId &&
        sliceSettings.axis !== 'off' &&
        persona !== 'render' &&
        !isPlayMode;
      const sliceKey = isNodeSliced ? `${sliceSettings.axis}:${sliceSettings.layer}` : 'off';
      const curVersion = node.voxelVersion ?? 0;

      const structuralChange =
        state.lastSizeKey !== sizeKey ||
        state.lastPivotKey !== pivotKey ||
        state.lastSliceKey !== sliceKey ||
        state.lastMeshingMode !== meshingMode ||
        state.lastPaletteRef !== palette;

      const voxelDataChanged =
        state.lastVoxelsRef !== node.voxels ||
        state.lastVoxelVersion !== curVersion;

      const voxelsForMeshing =
        (structuralChange || voxelDataChanged) && isNodeSliced
          ? buildSlicedVoxels(node.voxels, node.size, sliceSettings)
          : node.voxels;

      const rebuildChunk = (cx: number, cy: number, cz: number) => {
        const key = getChunkKey(cx, cy, cz);
        const linkedCacheKey =
          node.linkedGroupId && !isNodeSliced
            ? `${node.linkedGroupId}:${curVersion}:${sizeKey}:${pivotKey}:${meshingMode}:${key}`
            : null;
        let dualMesh = linkedCacheKey ? linkedChunkDataCache.get(linkedCacheKey) : undefined;
        if (!dualMesh) {
          dualMesh = buildVoxelChunkMeshes(
            voxelsForMeshing,
            node.size,
            palette,
            node.pivot,
            meshingMode,
            cx,
            cy,
            cz,
            CHUNK_SIZE
          );
          if (linkedCacheKey) {
            linkedChunkDataCache.set(linkedCacheKey, dualMesh);
          }
        }

        const prevEntry = state!.chunks.get(key);
        const hasOpaque = dualMesh.opaque.triangleCount > 0;
        const hasFluid = dualMesh.transmissive.triangleCount > 0;

        if (!hasOpaque && !hasFluid) {
          if (prevEntry) {
            if (prevEntry.opaque) {
              group.remove(prevEntry.opaque);
              prevEntry.opaque.geometry.dispose();
            }
            if (prevEntry.fluid) {
              group.remove(prevEntry.fluid);
              prevEntry.fluid.geometry.dispose();
            }
            state!.chunks.delete(key);
          }
          return;
        }

        let opaqueMesh = prevEntry?.opaque ?? null;
        if (hasOpaque) {
          const geom = createGeometryFromMeshData(dualMesh.opaque);
          geom.computeBoundingSphere();
          if (opaqueMesh) {
            opaqueMesh.geometry.dispose();
            opaqueMesh.geometry = geom;
            opaqueMesh.frustumCulled = true;
          } else {
            opaqueMesh = new THREE.Mesh(geom, state!.opaqueMat);
            opaqueMesh.castShadow = !isSoftwareGlRef.current;
            opaqueMesh.receiveShadow = !isSoftwareGlRef.current;
            opaqueMesh.frustumCulled = true;
            opaqueMesh.userData = { nodeId: node.id, chunkKey: key };
            group.add(opaqueMesh);
          }
        } else if (opaqueMesh) {
          group.remove(opaqueMesh);
          opaqueMesh.geometry.dispose();
          opaqueMesh = null;
        }

        let fluidMesh = prevEntry?.fluid ?? null;
        if (hasFluid) {
          const fGeom = createGeometryFromMeshData(dualMesh.transmissive);
          fGeom.computeBoundingSphere();
          if (fluidMesh) {
            fluidMesh.geometry.dispose();
            fluidMesh.geometry = fGeom;
            fluidMesh.frustumCulled = true;
          } else {
            fluidMesh = new THREE.Mesh(fGeom, state!.fluidMat);
            fluidMesh.castShadow = false;
            fluidMesh.receiveShadow = !isSoftwareGlRef.current;
            fluidMesh.frustumCulled = true;
            fluidMesh.renderOrder = 2;
            fluidMesh.userData = { nodeId: node.id, chunkKey: key, isFluid: true };
            group.add(fluidMesh);
          }
        } else if (fluidMesh) {
          group.remove(fluidMesh);
          fluidMesh.geometry.dispose();
          fluidMesh = null;
        }

        state!.chunks.set(key, {
          opaque: opaqueMesh,
          fluid: fluidMesh,
          voxelCount: dualMesh.voxelCount,
          triangleCount: dualMesh.triangleCount,
        });
      };

      if (structuralChange || (voxelDataChanged && (!node.dirtyChunks || node.dirtyChunks.length === 0))) {
        // Full chunk scan for this node (empty 32³ chunks skip in ~0.02ms)
        const maxCx = Math.ceil(node.size[0] / CHUNK_SIZE);
        const maxCy = Math.ceil(node.size[1] / CHUNK_SIZE);
        const maxCz = Math.ceil(node.size[2] / CHUNK_SIZE);
        const validKeys = new Set<string>();

        if (node.voxels.length > 0) {
          for (let cz = 0; cz < maxCz; cz++) {
            for (let cy = 0; cy < maxCy; cy++) {
              for (let cx = 0; cx < maxCx; cx++) {
                validKeys.add(getChunkKey(cx, cy, cz));
                rebuildChunk(cx, cy, cz);
              }
            }
          }
        }

        // Clean up any chunks outside the new grid dimensions
        state.chunks.forEach((entry, key) => {
          if (!validKeys.has(key)) {
            if (entry.opaque) {
              group.remove(entry.opaque);
              entry.opaque.geometry.dispose();
            }
            if (entry.fluid) {
              group.remove(entry.fluid);
              entry.fluid.geometry.dispose();
            }
            state!.chunks.delete(key);
          }
        });
      } else if (voxelDataChanged && node.dirtyChunks && node.dirtyChunks.length > 0) {
        // Ultra-fast incremental path: rebuild ONLY the modified chunks (< 2ms on 256³!)
        for (let i = 0; i < node.dirtyChunks.length; i++) {
          const [cx, cy, cz] = parseChunkKey(node.dirtyChunks[i]);
          rebuildChunk(cx, cy, cz);
        }
      }

      if (structuralChange || voxelDataChanged) {
        let nodeVox = 0;
        let nodeTris = 0;
        state.chunks.forEach(entry => {
          nodeVox += entry.voxelCount;
          nodeTris += entry.triangleCount;
        });
        state.totalVoxels = nodeVox;
        state.totalTriangles = nodeTris;
        state.lastVoxelsRef = node.voxels;
        state.lastVoxelVersion = curVersion;
        state.lastSizeKey = sizeKey;
        state.lastPivotKey = pivotKey;
        state.lastSliceKey = sliceKey;
        state.lastMeshingMode = meshingMode;
        state.lastPaletteRef = palette;
      }

      totalVoxels += state.totalVoxels;
      totalTriangles += state.totalTriangles;

      const isVisible = isolatedNodeId ? node.id === isolatedNodeId : node.visible;
      state.chunks.forEach(entry => {
        if (entry.opaque) entry.opaque.visible = isVisible;
        if (entry.fluid) entry.fluid.visible = isVisible;
      });
    });

    // Dynamically expand directional shadow frustum for large 128³–256³ scenes
    if (keyLightRef.current) {
      const shadowHalf = Math.min(180, Math.max(38, maxSceneSpan * 0.65));
      const cam = keyLightRef.current.shadow.camera;
      if (Math.abs(cam.right - shadowHalf) > 2) {
        cam.left = -shadowHalf;
        cam.right = shadowHalf;
        cam.top = shadowHalf;
        cam.bottom = -shadowHalf;
        cam.far = Math.max(180, shadowHalf * 4.5);
        cam.updateProjectionMatrix();
      }
    }

    // Track active node overlays
    const activeNode = nodes.find(n => n.id === activeNodeId);
    const activeGroup = nodeGroupsRef.current.get(activeNodeId);

    if (activeNode && activeGroup) {
      const [w, h, d] = activeNode.size;

      if (boundingBoxRef.current) {
        if (boundingBoxRef.current.parent !== activeGroup) activeGroup.add(boundingBoxRef.current);
        boundingBoxRef.current.scale.set(w, h, d);
        boundingBoxRef.current.position.set(
          w / 2 - activeNode.pivot[0],
          h / 2 - activeNode.pivot[1],
          d / 2 - activeNode.pivot[2]
        );
        boundingBoxRef.current.rotation.set(0, 0, 0);
        boundingBoxRef.current.visible = persona === 'edit' || persona === 'paint';
      }

      if (scaleRulerGroupRef.current) {
        const vpm = getUnitScaleConfig(renderSettings.unitScale).voxelsPerMeter;
        const bounds = computeSceneRulerBounds(nodes, isolatedNodeId);
        const nextKey = `${Math.floor(bounds.minX)}:${Math.ceil(bounds.maxX)}:${Math.round(bounds.maxY)}:${Math.floor(bounds.minZ)}:${Math.ceil(bounds.maxZ)}:${bounds.hasContent ? 1 : 0}:${vpm ?? 'none'}`;
        if (scaleRulerKeyRef.current !== nextKey) {
          populateScaleRulerGroup(scaleRulerGroupRef.current, bounds, vpm);
          scaleRulerKeyRef.current = nextKey;
        }
        scaleRulerGroupRef.current.position.set(0, 0, 0);
        scaleRulerGroupRef.current.visible =
          persona !== 'render' && !isPlayMode && !!renderSettings.showScaleRuler;
      }

      if (pivotMarkerRef.current) {
        if (persona === 'animate' || (showGizmo && gizmoMode === 'pivot' && persona !== 'render' && !isPlayMode)) {
          if (pivotMarkerRef.current.parent !== activeGroup) activeGroup.add(pivotMarkerRef.current);
          pivotMarkerRef.current.position.set(0, 0, 0);
          pivotMarkerRef.current.rotation.set(0, 0, 0);
          pivotMarkerRef.current.visible = true;
        } else {
          pivotMarkerRef.current.visible = false;
        }
      }

      if (slicePlaneMeshRef.current) {
        const showSlice = sliceSettings.axis !== 'off' && persona !== 'render' && !isPlayMode;
        if (showSlice) {
          if (slicePlaneMeshRef.current.parent !== activeGroup) activeGroup.add(slicePlaneMeshRef.current);
          if (sliceSettings.axis === 'x') {
            const cutX = Math.max(0, Math.min(w - 1, sliceSettings.layer)) + 1;
            slicePlaneMeshRef.current.scale.set(d + 0.4, h + 0.4, 1);
            slicePlaneMeshRef.current.rotation.set(0, Math.PI / 2, 0);
            slicePlaneMeshRef.current.position.set(
              cutX - activeNode.pivot[0],
              h / 2 - activeNode.pivot[1],
              d / 2 - activeNode.pivot[2]
            );
          } else if (sliceSettings.axis === 'y') {
            const cutY = Math.max(0, Math.min(h - 1, sliceSettings.layer)) + 1;
            slicePlaneMeshRef.current.scale.set(w + 0.4, d + 0.4, 1);
            slicePlaneMeshRef.current.rotation.set(Math.PI / 2, 0, 0);
            slicePlaneMeshRef.current.position.set(
              w / 2 - activeNode.pivot[0],
              cutY - activeNode.pivot[1],
              d / 2 - activeNode.pivot[2]
            );
          } else {
            const cutZ = Math.max(0, Math.min(d - 1, sliceSettings.layer)) + 1;
            slicePlaneMeshRef.current.scale.set(w + 0.4, h + 0.4, 1);
            slicePlaneMeshRef.current.rotation.set(0, 0, 0);
            slicePlaneMeshRef.current.position.set(
              w / 2 - activeNode.pivot[0],
              h / 2 - activeNode.pivot[1],
              cutZ - activeNode.pivot[2]
            );
          }
          slicePlaneMeshRef.current.visible = true;
        } else {
          slicePlaneMeshRef.current.visible = false;
        }
      }

      if (mirrorPlaneMeshRef.current) {
        const showMirror = (persona === 'edit' || persona === 'paint') && (mirrorX || mirrorY || mirrorZ);
        if (showMirror) {
          if (mirrorPlaneMeshRef.current.parent !== activeGroup) activeGroup.add(mirrorPlaneMeshRef.current);
          mirrorPlaneMeshRef.current.scale.set(
            Math.max(w, d) * 1.25 / 32,
            h * 1.25 / 32,
            1
          );
          mirrorPlaneMeshRef.current.position.set(
            w / 2 - activeNode.pivot[0],
            h / 2 - activeNode.pivot[1],
            d / 2 - activeNode.pivot[2]
          );
          if (mirrorX) mirrorPlaneMeshRef.current.rotation.set(0, Math.PI / 2, 0);
          else if (mirrorY) mirrorPlaneMeshRef.current.rotation.set(Math.PI / 2, 0, 0);
          else if (mirrorZ) mirrorPlaneMeshRef.current.rotation.set(0, 0, 0);
          mirrorPlaneMeshRef.current.visible = true;
        } else {
          mirrorPlaneMeshRef.current.visible = false;
        }
      }
    } else {
      if (boundingBoxRef.current) boundingBoxRef.current.visible = false;
      if (pivotMarkerRef.current) pivotMarkerRef.current.visible = false;
      if (slicePlaneMeshRef.current) slicePlaneMeshRef.current.visible = false;
      if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
    }

    scene.updateMatrixWorld(true);

    const activeIds = new Set(nodes.map(n => n.id));
    nodeGroupsRef.current.forEach((grp, id) => {
      if (!activeIds.has(id)) {
        if (grp.parent) grp.parent.remove(grp);
        else scene.remove(grp);

        const oldState = nodeRenderStatesRef.current.get(id);
        if (oldState) {
          oldState.chunks.forEach(entry => {
            entry.opaque?.geometry.dispose();
            entry.fluid?.geometry.dispose();
          });
          oldState.chunks.clear();
          oldState.opaqueMat.dispose();
          oldState.fluidMat.dispose();
          nodeRenderStatesRef.current.delete(id);
        }

        nodeGroupsRef.current.delete(id);
      }
    });

    onStatsChange({ voxels: totalVoxels, triangles: totalTriangles });
  }, [nodes, activeNodeId, isolatedNodeId, palette, persona, renderSettings, mirrorX, mirrorY, mirrorZ, sliceSettings, gizmoMode, showGizmo, isPlayMode]);

  // Dedicated lightweight real-time transform & keyframe interpolation (zero geometry rebuilds)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const qPrev = new THREE.Quaternion();
    const qNext = new THREE.Quaternion();
    const qResult = new THREE.Quaternion();
    const eScratch = new THREE.Euler();

    nodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (!group) return;

      let posX = node.position[0];
      let posY = node.position[1];
      let posZ = node.position[2];
      let rotX = THREE.MathUtils.degToRad(node.rotation[0]);
      let rotY = THREE.MathUtils.degToRad(node.rotation[1]);
      let rotZ = THREE.MathUtils.degToRad(node.rotation[2]);

      if ((persona === 'animate' || persona === 'render' || isPlaying) && node.keyframes && node.keyframes.length > 0) {
        const sorted = [...node.keyframes].sort((a, b) => a.time - b.time);
        let prev = sorted[0];
        let next = sorted[sorted.length - 1];

        for (let i = 0; i < sorted.length; i++) {
          if (sorted[i].time <= currentTime) prev = sorted[i];
          if (sorted[i].time >= currentTime) {
            next = sorted[i];
            break;
          }
        }

        const span = next.time - prev.time;
        if (prev === next || span <= 1e-6) {
          posX = prev.position[0];
          posY = prev.position[1];
          posZ = prev.position[2];
          rotX = THREE.MathUtils.degToRad(prev.rotation[0]);
          rotY = THREE.MathUtils.degToRad(prev.rotation[1]);
          rotZ = THREE.MathUtils.degToRad(prev.rotation[2]);
        } else {
          const rawT = Math.max(0, Math.min(1, (currentTime - prev.time) / span));
          const t = applyKeyframeEasing(rawT, prev.easing);
          posX = THREE.MathUtils.lerp(prev.position[0], next.position[0], t);
          posY = THREE.MathUtils.lerp(prev.position[1], next.position[1], t);
          posZ = THREE.MathUtils.lerp(prev.position[2], next.position[2], t);

          eScratch.set(
            THREE.MathUtils.degToRad(prev.rotation[0]),
            THREE.MathUtils.degToRad(prev.rotation[1]),
            THREE.MathUtils.degToRad(prev.rotation[2])
          );
          qPrev.setFromEuler(eScratch);

          eScratch.set(
            THREE.MathUtils.degToRad(next.rotation[0]),
            THREE.MathUtils.degToRad(next.rotation[1]),
            THREE.MathUtils.degToRad(next.rotation[2])
          );
          qNext.setFromEuler(eScratch);

          qResult.slerpQuaternions(qPrev, qNext, t);
          eScratch.setFromQuaternion(qResult);
          rotX = eScratch.x;
          rotY = eScratch.y;
          rotZ = eScratch.z;
        }
      }

      group.position.set(posX, posY, posZ);
      group.rotation.set(rotX, rotY, rotZ);
    });

    scene.updateMatrixWorld(true);

    // Automatic Invisible Anti-Z-Fighting Micro-Offset Solver:
    // Detects parts whose world bounds touch or sit coplanar on any X/Y/Z plane and applies
    // a purely mathematical, optically invisible sub-voxel render epsilon (~0.0018–0.0045 vx)
    // + subtle GPU polygonOffset strictly on rendered chunk meshes (never mutating node.position!).
    type RenderNodeState = NonNullable<ReturnType<typeof nodeRenderStatesRef.current.get>>;
    type WorldPartBounds = {
      id: string;
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      minZ: number;
      maxZ: number;
      group: THREE.Group;
      state: RenderNodeState;
    };
    const partBounds: WorldPartBounds[] = [];
    const cornerScratch = new THREE.Vector3();
    let globalMaxSpan = 32;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!n.visible || n.isController || n.voxels.length === 0) continue;
      const group = nodeGroupsRef.current.get(n.id);
      const state = nodeRenderStatesRef.current.get(n.id);
      if (!group || !state || state.chunks.size === 0) continue;

      const x0 = -n.pivot[0];
      const y0 = -n.pivot[1];
      const z0 = -n.pivot[2];
      const x1 = n.size[0] - n.pivot[0];
      const y1 = n.size[1] - n.pivot[1];
      const z1 = n.size[2] - n.pivot[2];

      let minX = Infinity, maxX = -Infinity;
      let minY = Infinity, maxY = -Infinity;
      let minZ = Infinity, maxZ = -Infinity;
      const xs = [x0, x1];
      const ys = [y0, y1];
      const zs = [z0, z1];
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            cornerScratch.set(xs[ix], ys[iy], zs[iz]).applyMatrix4(group.matrixWorld);
            if (cornerScratch.x < minX) minX = cornerScratch.x;
            if (cornerScratch.x > maxX) maxX = cornerScratch.x;
            if (cornerScratch.y < minY) minY = cornerScratch.y;
            if (cornerScratch.y > maxY) maxY = cornerScratch.y;
            if (cornerScratch.z < minZ) minZ = cornerScratch.z;
            if (cornerScratch.z > maxZ) maxZ = cornerScratch.z;
          }
        }
      }
      const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
      if (span > globalMaxSpan) globalMaxSpan = span;

      partBounds.push({ id: n.id, minX, maxX, minY, maxY, minZ, maxZ, group, state });
    }

    // Scale base epsilon gently with scene span so it clears 24-bit depth quantization even on 256-scale dioramas
    // while staying < 0.4% of a single voxel (100% optically invisible).
    const baseEps = Math.max(0.0014, Math.min(0.0042, globalMaxSpan * 0.000018));
    const touchTol = 0.08;
    const invQuat = new THREE.Quaternion();
    const offsetVec = new THREE.Vector3();

    for (let i = 0; i < partBounds.length; i++) {
      const a = partBounds[i];
      let overlapRank = 0;
      for (let j = 0; j < i; j++) {
        const b = partBounds[j];
        const overlapsOrTouches =
          a.minX <= b.maxX + touchTol &&
          a.maxX >= b.minX - touchTol &&
          a.minY <= b.maxY + touchTol &&
          a.maxY >= b.minY - touchTol &&
          a.minZ <= b.maxZ + touchTol &&
          a.maxZ >= b.minZ - touchTol;
        if (overlapsOrTouches) {
          overlapRank++;
        }
      }

      if (overlapRank === 0) {
        a.state.chunks.forEach(entry => {
          if (entry.opaque) entry.opaque.position.set(0, 0, 0);
          if (entry.fluid) entry.fluid.position.set(0, 0, 0);
        });
        if (a.state.opaqueMat.polygonOffset) {
          a.state.opaqueMat.polygonOffset = false;
          a.state.opaqueMat.polygonOffsetFactor = 0;
          a.state.opaqueMat.polygonOffsetUnits = 0;
        }
      } else {
        // Unique non-repeating 3D micro-epsilon per colliding part rank (positive Y keeps parts above Y=0 floor)
        const r = overlapRank;
        const wx = (r % 2 === 1 ? 1 : -1) * baseEps * (0.75 + ((r * 7) % 11) * 0.09);
        const wy = baseEps * (0.65 + ((r * 5) % 13) * 0.08);
        const wz = (Math.floor(r / 2) % 2 === 0 ? 1 : -1) * baseEps * (0.75 + ((r * 3) % 17) * 0.08);

        // Rotate world epsilon into node-local space so rotated limbs separate accurately too
        a.group.getWorldQuaternion(invQuat).invert();
        offsetVec.set(wx, wy, wz).applyQuaternion(invQuat);

        a.state.chunks.forEach(entry => {
          if (entry.opaque) entry.opaque.position.copy(offsetVec);
          if (entry.fluid) entry.fluid.position.copy(offsetVec);
        });

        // Subtle complementary hardware polygonOffset layer per overlapping part
        a.state.opaqueMat.polygonOffset = true;
        a.state.opaqueMat.polygonOffsetFactor = Math.min(1.5, 0.12 * r);
        a.state.opaqueMat.polygonOffsetUnits = Math.min(4.0, 0.4 * r);
      }
    }

    scene.updateMatrixWorld(true);
  }, [nodes, currentTime, persona, isPlaying]);

  useEffect(() => {
    if (isolatedNodeId) {
      const target = nodesRef.current.filter(n => n.id === isolatedNodeId);
      if (target.length > 0) {
        const timer = setTimeout(() => {
          const latest = nodesRef.current.filter(n => n.id === isolatedNodeId);
          if (latest.length > 0) fitCameraToNodes(latest);
        }, 30);
        return () => clearTimeout(timer);
      }
    }
  }, [isolatedNodeId, fitCameraToNodes]);

  // Rebuild world voxel solid cell hash for Play Mode AABB collision (iterates ONLY occupied chunks!)
  const rebuildPlayCollisionGrid = useCallback(() => {
    const solidCells = new Set<string>();
    const tempVec = new THREE.Vector3();
    if (sceneRef.current) {
      sceneRef.current.updateMatrixWorld(true);
    }
    nodesRef.current.forEach(node => {
      if (!node.visible || node.isController || node.voxels.length === 0) return;
      const group = nodeGroupsRef.current.get(node.id);
      const state = nodeRenderStatesRef.current.get(node.id);
      const [sx, sy, sz] = node.size;
      const [px, py, pz] = node.pivot;
      const vox = node.voxels;

      const scanRegion = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
        for (let z = z0; z < z1; z++) {
          for (let y = y0; y < y1; y++) {
            const rowBase = y * sx + z * sx * sy;
            for (let x = x0; x < x1; x++) {
              if (vox[rowBase + x] > 0) {
                tempVec.set(x - px + 0.5, y - py + 0.5, z - pz + 0.5);
                if (group) {
                  tempVec.applyMatrix4(group.matrixWorld);
                } else {
                  tempVec.x += node.position[0];
                  tempVec.y += node.position[1];
                  tempVec.z += node.position[2];
                }
                solidCells.add(`${Math.floor(tempVec.x)},${Math.floor(tempVec.y)},${Math.floor(tempVec.z)}`);
              }
            }
          }
        }
      };

      if (state && state.chunks.size > 0) {
        state.chunks.forEach((entry, key) => {
          if (entry.voxelCount <= 0) return;
          const [cx, cy, cz] = parseChunkKey(key);
          const x0 = cx * CHUNK_SIZE;
          const y0 = cy * CHUNK_SIZE;
          const z0 = cz * CHUNK_SIZE;
          scanRegion(
            x0,
            y0,
            z0,
            Math.min(sx, x0 + CHUNK_SIZE),
            Math.min(sy, y0 + CHUNK_SIZE),
            Math.min(sz, z0 + CHUNK_SIZE)
          );
        });
      } else {
        scanRegion(0, 0, 0, sx, sy, sz);
      }
    });
    playSolidCellsRef.current = solidCells;
  }, []);

  const isPointerOverGizmo = useCallback((_clientX: number, _clientY: number): boolean => {
    const tc = transformControlsRef.current;
    if (!tc || !tc.enabled || !showGizmo || isPlayModeRef.current || isolatedNodeIdRef.current) return false;
    return isGizmoDraggingRef.current || Boolean((tc as any).dragging) || Boolean((tc as any).axis);
  }, [showGizmo]);

  // 4. Raycasting Helper (includes Opaque AND Glass/Water meshes!)
  const performRaycast = useCallback((clientX: number, clientY: number) => {
    if (!rendererRef.current || !cameraRef.current || !sceneRef.current) return null;

    const rect = rendererRef.current.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const liveAspect = rect.width / rect.height;
    const cam = cameraRef.current;
    if (cam instanceof THREE.PerspectiveCamera) {
      if (Math.abs(cam.aspect - liveAspect) > 0.0005) {
        cam.aspect = liveAspect;
        cam.updateProjectionMatrix();
      }
    } else {
      const curAspect = (cam.right - cam.left) / Math.max(0.0001, cam.top - cam.bottom);
      if (Math.abs(curAspect - liveAspect) > 0.0005) {
        const halfH = orthoFrustumHeightRef.current * 0.5;
        const halfW = halfH * liveAspect;
        cam.left = -halfW;
        cam.right = halfW;
        cam.top = halfH;
        cam.bottom = -halfH;
        cam.updateProjectionMatrix();
      }
    }

    const mouseX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const mouseY = -((clientY - rect.top) / rect.height) * 2 + 1;

    sceneRef.current.updateMatrixWorld(true);
    cameraRef.current.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), cameraRef.current);

    const visibleMeshes: THREE.Mesh[] = [];
    nodeRenderStatesRef.current.forEach((state, id) => {
      const node = nodes.find(n => n.id === id);
      if (!node || !node.visible) return;
      state.chunks.forEach(entry => {
        if (entry.opaque && entry.opaque.visible) visibleMeshes.push(entry.opaque);
        if (entry.fluid && entry.fluid.visible) visibleMeshes.push(entry.fluid);
      });
    });

    const intersects = raycaster.intersectObjects(visibleMeshes, false);

    if (intersects.length > 0 && intersects[0].face) {
      const hit = intersects[0];
      const hitMesh = hit.object as THREE.Mesh;
      const hitNodeId = (hitMesh.userData.nodeId as string) || activeNodeId;
      const targetNode = nodes.find(n => n.id === hitNodeId) || nodes[0];
      const face = hit.face;
      if (!face) return null;

      const localPoint = hitMesh.worldToLocal(hit.point.clone());
      const localNormal = face.normal.clone();

      const hitVoxel: VoxelCoord = {
        x: Math.floor(localPoint.x + targetNode.pivot[0] - localNormal.x * 0.4),
        y: Math.floor(localPoint.y + targetNode.pivot[1] - localNormal.y * 0.4),
        z: Math.floor(localPoint.z + targetNode.pivot[2] - localNormal.z * 0.4),
      };

      const placeVoxel: VoxelCoord = {
        x: Math.floor(localPoint.x + targetNode.pivot[0] + localNormal.x * 0.4),
        y: Math.floor(localPoint.y + targetNode.pivot[1] + localNormal.y * 0.4),
        z: Math.floor(localPoint.z + targetNode.pivot[2] + localNormal.z * 0.4),
      };

      return {
        type: 'mesh' as const,
        hitMesh,
        targetNode,
        hitVoxel,
        placeVoxel,
        normal: [Math.round(localNormal.x), Math.round(localNormal.y), Math.round(localNormal.z)] as [number, number, number],
      };
    } else {
      const groundNode = nodes.find(n => n.id === activeNodeId && !n.isController) ||
                         nodes.find(n => n.id === 'node-pedestal') ||
                         nodes.find(n => !n.isController) ||
                         nodes[0];
      if (groundNode) {
        const group = nodeGroupsRef.current.get(groundNode.id);
        // Intersect the target node's own local base plane (y = -pivot[1]) in world space
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), groundNode.pivot[1]);
        if (group) {
          group.updateWorldMatrix(true, false);
          plane.applyMatrix4(group.matrixWorld);
        } else {
          plane.translate(new THREE.Vector3(...groundNode.position));
        }

        const hitPoint = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(plane, hitPoint)) {
          const localPoint = group
            ? group.worldToLocal(hitPoint.clone())
            : hitPoint.clone().sub(new THREE.Vector3(...groundNode.position));
          const placeVoxel: VoxelCoord = {
            x: Math.floor(localPoint.x + groundNode.pivot[0]),
            y: 0,
            z: Math.floor(localPoint.z + groundNode.pivot[2]),
          };
          const hitMesh: THREE.Mesh | undefined = undefined;

          if (
            placeVoxel.x >= 0 && placeVoxel.x < groundNode.size[0] &&
            placeVoxel.z >= 0 && placeVoxel.z < groundNode.size[2] &&
            placeVoxel.y >= 0 && placeVoxel.y < groundNode.size[1]
          ) {
            return {
              type: 'ground' as const,
              hitMesh,
              targetNode: groundNode,
              hitVoxel: placeVoxel,
              placeVoxel,
              normal: [0, 1, 0] as [number, number, number],
            };
          }
        }
      }
      return null;
    }
  }, [nodes, activeNodeId]);

  // 5. Commit Voxel Modification (supports atomic add+remove with automatic bounding expansion)
  const commitVoxelBatch = useCallback((
    nodeId: string,
    addCoords: VoxelCoord[],
    removeCoords: VoxelCoord[],
    colorIndex: number,
    description: string,
    batchOptions?: { strokeId?: string; muteSound?: boolean }
  ) => {
    const targetNode = nodes.find(n => n.id === nodeId) || nodes.find(n => n.id === activeNodeId);
    if (!targetNode) return;
    if (addCoords.length === 0 && removeCoords.length === 0) return;

    const [W, H, D] = targetNode.size;
    const [pX, pY, pZ] = targetNode.pivot;
    const voxels = targetNode.voxels;

    let minX = 0, minY = 0, minZ = 0;
    let maxX = W - 1, maxY = H - 1, maxZ = D - 1;

    // Expand bounds ONLY for additive coords (never expand grid just to delete air)
    addCoords.forEach(c => {
      minX = Math.min(minX, c.x);
      minY = Math.min(minY, c.y);
      minZ = Math.min(minZ, c.z);
      maxX = Math.max(maxX, c.x);
      maxY = Math.max(maxY, c.y);
      maxZ = Math.max(maxZ, c.z);
    });

    const padLeftX = minX < 0 ? -minX : 0;
    const padBottomY = minY < 0 ? -minY : 0;
    const padBackZ = minZ < 0 ? -minZ : 0;

    const padRightX = maxX >= W ? maxX - W + 1 : 0;
    const padTopY = maxY >= H ? maxY - H + 1 : 0;
    const padFrontZ = maxZ >= D ? maxZ - D + 1 : 0;

    let newW = W;
    let newH = H;
    let newD = D;
    let newPivot: [number, number, number] = [pX, pY, pZ];
    let newVoxels: Uint8Array;
    const needsExpand =
      padLeftX > 0 || padRightX > 0 || padBottomY > 0 || padTopY > 0 || padBackZ > 0 || padFrontZ > 0;

    if (needsExpand) {
      newW = W + padLeftX + padRightX;
      newH = H + padBottomY + padTopY;
      newD = D + padBackZ + padFrontZ;
      newPivot = [pX + padLeftX, pY + padBottomY, pZ + padBackZ];
      newVoxels = new Uint8Array(newW * newH * newD);

      const oldWH = W * H;
      const newWH = newW * newH;
      for (let z = 0; z < D; z++) {
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const oldVal = voxels[x + y * W + z * oldWH];
            if (oldVal > 0) {
              newVoxels[(x + padLeftX) + (y + padBottomY) * newW + (z + padBackZ) * newWH] = oldVal;
            }
          }
        }
      }
    } else {
      // Zero-copy in-place mutation when dimensions stay identical (sub-ms on 256³!)
      newVoxels = voxels;
    }

    const newWH = newW * newH;
    let changed = false;
    const deltaMap = !needsExpand ? new Map<number, { before: number; after: number }>() : null;
    const dirtyCoords: VoxelCoord[] = [];

    const applyAt = (ax: number, ay: number, az: number, col: number) => {
      if (ax < 0 || ax >= newW || ay < 0 || ay >= newH || az < 0 || az >= newD) return;
      const idx = ax + ay * newW + az * newWH;
      const prevVal = newVoxels[idx];
      if (prevVal === col) return;
      if (deltaMap) {
        const existing = deltaMap.get(idx);
        if (existing) {
          existing.after = col;
        } else {
          deltaMap.set(idx, { before: prevVal, after: col });
        }
        dirtyCoords.push({ x: ax, y: ay, z: az });
      }
      newVoxels[idx] = col;
      changed = true;
    };

    const writeCoord = (c: VoxelCoord, col: number) => {
      const cx = c.x + padLeftX;
      const cy = c.y + padBottomY;
      const cz = c.z + padBackZ;
      applyAt(cx, cy, cz, col);
      if (mirrorX) applyAt(newW - 1 - cx, cy, cz, col);
      if (mirrorY) applyAt(cx, newH - 1 - cy, cz, col);
      if (mirrorZ) applyAt(cx, cy, newD - 1 - cz, col);
    };

    removeCoords.forEach(c => writeCoord(c, 0));
    addCoords.forEach(c => writeCoord(c, colorIndex));

    if (changed) {
      if (!batchOptions?.muteSound) {
        if (addCoords.length === 0 && removeCoords.length > 0) sounds.playBlockBreak();
        else sounds.playBlockPlace();
      }

      if (!needsExpand && deltaMap && deltaMap.size > 0) {
        const len = deltaMap.size;
        const indices = new Uint32Array(len);
        const before = new Uint8Array(len);
        const after = new Uint8Array(len);
        let k = 0;
        deltaMap.forEach((entry, idx) => {
          if (entry.before === entry.after) return;
          indices[k] = idx;
          before[k] = entry.before;
          after[k] = entry.after;
          k++;
        });
        const delta: VoxelDelta = {
          indices: k === len ? indices : indices.subarray(0, k),
          before: k === len ? before : before.subarray(0, k),
          after: k === len ? after : after.subarray(0, k),
        };
        const dirtyChunks = collectDirtyChunksForCoords(dirtyCoords, [newW, newH, newD], CHUNK_SIZE);
        onModifyNodeVoxels(targetNode.id, newVoxels, description, undefined, undefined, {
          dirtyChunks,
          delta,
          strokeId: batchOptions?.strokeId,
        });
      } else {
        onModifyNodeVoxels(
          targetNode.id,
          newVoxels,
          description,
          [newW, newH, newD],
          newPivot,
          batchOptions?.strokeId ? { strokeId: batchOptions.strokeId } : undefined
        );
      }
    }
  }, [nodes, activeNodeId, mirrorX, mirrorY, mirrorZ, onModifyNodeVoxels]);

  const commitVoxelAction = useCallback((
    nodeId: string,
    coords: VoxelCoord[],
    colorIndex: number,
    description: string,
    batchOptions?: { strokeId?: string; muteSound?: boolean }
  ) => {
    if (colorIndex === 0) {
      commitVoxelBatch(nodeId, [], coords, 0, description, batchOptions);
    } else {
      commitVoxelBatch(nodeId, coords, [], colorIndex, description, batchOptions);
    }
  }, [commitVoxelBatch]);

  const collectPaintSurfaceVoxels = useCallback((
    targetNode: SceneNode,
    center: VoxelCoord,
    radius: number
  ): VoxelCoord[] => {
    const [W, H, D] = targetNode.size;
    const WH = W * H;
    const vox = targetNode.voxels;

    if (radius <= 1) {
      if (center.x < 0 || center.x >= W || center.y < 0 || center.y >= H || center.z < 0 || center.z >= D) {
        return [];
      }
      return vox[center.x + center.y * W + center.z * WH] > 0 ? [center] : [];
    }

    const rEff = radius - 0.35;
    const rSq = rEff * rEff;
    const span = Math.ceil(rEff);
    const minX = Math.max(0, center.x - span);
    const maxX = Math.min(W - 1, center.x + span);
    const minY = Math.max(0, center.y - span);
    const maxY = Math.min(H - 1, center.y + span);
    const minZ = Math.max(0, center.z - span);
    const maxZ = Math.min(D - 1, center.z + span);

    const out: VoxelCoord[] = [];
    for (let z = minZ; z <= maxZ; z++) {
      const dz = z - center.z;
      const dz2 = dz * dz;
      const zOff = z * WH;
      for (let y = minY; y <= maxY; y++) {
        const dy = y - center.y;
        const dyz2 = dz2 + dy * dy;
        if (dyz2 > rSq) continue;
        const yzOff = zOff + y * W;
        for (let x = minX; x <= maxX; x++) {
          const dx = x - center.x;
          if (dx * dx + dyz2 > rSq) continue;
          const idx = yzOff + x;
          if (vox[idx] === 0) continue;
          // Only paint exposed surface voxels (at least one empty/OOB 6-neighbor)
          const isSurface =
            x === 0 || x === W - 1 || y === 0 || y === H - 1 || z === 0 || z === D - 1 ||
            vox[idx - 1] === 0 || vox[idx + 1] === 0 ||
            vox[idx - W] === 0 || vox[idx + W] === 0 ||
            vox[idx - WH] === 0 || vox[idx + WH] === 0;
          if (isSurface) {
            out.push({ x, y, z });
          }
        }
      }
    }
    return out;
  }, []);

  const commitMultiColorPaint = useCallback((
    nodeId: string,
    writes: { coord: VoxelCoord; colorIndex: number }[],
    description: string,
    batchOptions?: { strokeId?: string; muteSound?: boolean }
  ) => {
    const targetNode = nodes.find(n => n.id === nodeId) || nodes.find(n => n.id === activeNodeId);
    if (!targetNode || writes.length === 0) return;

    const [W, H, D] = targetNode.size;
    const WH = W * H;
    const voxels = targetNode.voxels;
    const deltaMap = new Map<number, { before: number; after: number }>();
    const dirtyCoords: VoxelCoord[] = [];
    let changed = false;

    const applyPaintAt = (ax: number, ay: number, az: number, col: number) => {
      if (ax < 0 || ax >= W || ay < 0 || ay >= H || az < 0 || az >= D || col <= 0) return;
      const idx = ax + ay * W + az * WH;
      const prevVal = voxels[idx];
      // Paint mode only recolors existing solid/fluid voxels, never spawns floating blocks in air
      if (prevVal === 0 || prevVal === col) return;
      const existing = deltaMap.get(idx);
      if (existing) {
        existing.after = col;
      } else {
        deltaMap.set(idx, { before: prevVal, after: col });
      }
      dirtyCoords.push({ x: ax, y: ay, z: az });
      voxels[idx] = col;
      changed = true;
    };

    for (let i = 0; i < writes.length; i++) {
      const { coord, colorIndex: col } = writes[i];
      applyPaintAt(coord.x, coord.y, coord.z, col);
      if (mirrorX) applyPaintAt(W - 1 - coord.x, coord.y, coord.z, col);
      if (mirrorY) applyPaintAt(coord.x, H - 1 - coord.y, coord.z, col);
      if (mirrorZ) applyPaintAt(coord.x, coord.y, D - 1 - coord.z, col);
    }

    if (changed && deltaMap.size > 0) {
      if (!batchOptions?.muteSound) {
        sounds.playBlockPlace();
      }
      const len = deltaMap.size;
      const indices = new Uint32Array(len);
      const before = new Uint8Array(len);
      const after = new Uint8Array(len);
      let k = 0;
      deltaMap.forEach((entry, idx) => {
        if (entry.before === entry.after) return;
        indices[k] = idx;
        before[k] = entry.before;
        after[k] = entry.after;
        k++;
      });
      if (k === 0) return;
      const delta: VoxelDelta = {
        indices: k === len ? indices : indices.subarray(0, k),
        before: k === len ? before : before.subarray(0, k),
        after: k === len ? after : after.subarray(0, k),
      };
      const dirtyChunks = collectDirtyChunksForCoords(dirtyCoords, [W, H, D], CHUNK_SIZE);
      onModifyNodeVoxels(targetNode.id, voxels, description, undefined, undefined, {
        dirtyChunks,
        delta,
        strokeId: batchOptions?.strokeId,
      });
    }
  }, [nodes, activeNodeId, mirrorX, mirrorY, mirrorZ, onModifyNodeVoxels]);

  const commitStampVoxels = useCallback((
    nodeId: string,
    writes: { coord: VoxelCoord; colorIndex: number }[],
    description: string
  ) => {
    const targetNode = nodes.find(n => n.id === nodeId) || nodes.find(n => n.id === activeNodeId);
    if (!targetNode || writes.length === 0) return;

    const [W, H, D] = targetNode.size;
    const WH = W * H;
    const voxels = targetNode.voxels;
    const deltaMap = new Map<number, { before: number; after: number }>();
    const dirtyCoords: VoxelCoord[] = [];
    let changed = false;

    const applyAt = (ax: number, ay: number, az: number, col: number) => {
      if (ax < 0 || ax >= W || ay < 0 || ay >= H || az < 0 || az >= D || col <= 0) return;
      const idx = ax + ay * W + az * WH;
      const prevVal = voxels[idx];
      if (prevVal === col) return;
      const existing = deltaMap.get(idx);
      if (existing) {
        existing.after = col;
      } else {
        deltaMap.set(idx, { before: prevVal, after: col });
      }
      dirtyCoords.push({ x: ax, y: ay, z: az });
      voxels[idx] = col;
      changed = true;
    };

    for (let i = 0; i < writes.length; i++) {
      const { coord, colorIndex: col } = writes[i];
      applyAt(coord.x, coord.y, coord.z, col);
      if (mirrorX) applyAt(W - 1 - coord.x, coord.y, coord.z, col);
      if (mirrorY) applyAt(coord.x, H - 1 - coord.y, coord.z, col);
      if (mirrorZ) applyAt(coord.x, coord.y, D - 1 - coord.z, col);
    }

    if (changed && deltaMap.size > 0) {
      sounds.playBlockPlace();
      const len = deltaMap.size;
      const indices = new Uint32Array(len);
      const before = new Uint8Array(len);
      const after = new Uint8Array(len);
      let k = 0;
      deltaMap.forEach((entry, idx) => {
        if (entry.before === entry.after) return;
        indices[k] = idx;
        before[k] = entry.before;
        after[k] = entry.after;
        k++;
      });
      if (k === 0) return;
      const delta: VoxelDelta = {
        indices: k === len ? indices : indices.subarray(0, k),
        before: k === len ? before : before.subarray(0, k),
        after: k === len ? after : after.subarray(0, k),
      };
      const dirtyChunks = collectDirtyChunksForCoords(dirtyCoords, [W, H, D], CHUNK_SIZE);
      onModifyNodeVoxels(targetNode.id, voxels, description, undefined, undefined, {
        dirtyChunks,
        delta,
      });
    }
  }, [nodes, activeNodeId, mirrorX, mirrorY, mirrorZ, onModifyNodeVoxels]);

  const applyPaintDab = useCallback((
    targetNode: SceneNode,
    center: VoxelCoord,
    strokeId: string,
    isInitialClick: boolean
  ) => {
    const radius = Math.max(1, Math.min(5, Math.round(paintSettings.radius || 1)));
    const density = Math.max(20, Math.min(100, paintSettings.density ?? 100));
    const jitter = Math.max(0, Math.min(100, paintSettings.jitter ?? 0));
    const surfaceCoords = collectPaintSurfaceVoxels(targetNode, center, radius);
    if (surfaceCoords.length === 0) return;

    const validMix = paintSettings.noiseEnabled
      ? paintSettings.noisePalette.filter(idx => idx >= 1 && idx < palette.length)
      : [];
    const colorPool = paintSettings.noiseEnabled && validMix.length > 0
      ? validMix
      : [activeColorIndex];

    const writes: { coord: VoxelCoord; colorIndex: number }[] = [];
    const visited = paintedKeysInStrokeRef.current;

    for (let i = 0; i < surfaceCoords.length; i++) {
      const c = surfaceCoords[i];
      const key = `${c.x},${c.y},${c.z}`;
      if (visited.has(key)) continue;
      visited.add(key);

      if (density < 100 && !(isInitialClick && radius === 1)) {
        if (Math.random() * 100 >= density) continue;
      }

      const baseChosen =
        colorPool.length > 1
          ? colorPool[Math.floor(Math.random() * colorPool.length)]
          : colorPool[0];
      const chosen =
        jitter > 0
          ? findJitteredPaletteColor(baseChosen, jitter, palette)
          : baseChosen;
      writes.push({ coord: c, colorIndex: chosen });
    }

    if (writes.length === 0) return;

    const now = performance.now();
    const shouldSound = isInitialClick || now - lastPaintSoundTimeRef.current >= 75;
    if (shouldSound) {
      lastPaintSoundTimeRef.current = now;
    }

    commitMultiColorPaint(
      targetNode.id,
      writes,
      paintSettings.noiseEnabled || jitter > 0 ? 'Noise / Jitter Paint' : 'Paint Voxel',
      { strokeId, muteSound: !shouldSound }
    );
  }, [paintSettings, palette, activeColorIndex, collectPaintSurfaceVoxels, commitMultiColorPaint]);

  const updateMultiPreview = useCallback((
    targetNode: SceneNode,
    addCoords: VoxelCoord[],
    removeCoords: VoxelCoord[],
    addHex: string,
    addHexPerVoxel?: string[],
    options?: {
      solid?: boolean;
      roughness?: number;
      metalness?: number;
      emissiveHex?: string;
      emissiveIntensity?: number;
    }
  ) => {
    const inst = multiPreviewMeshRef.current;
    if (!inst) return;

    // For Carve/Erase previews, filter removeCoords to ONLY actually occupied voxels so the user sees
    // the exact red-highlighted voxels that will be deleted instead of floating red blocks in empty air!
    let effectiveRemoveCoords = removeCoords;
    let isEmptyCarveHint = false;
    if (removeCoords.length > 0 && addCoords.length === 0 && !targetNode.isController && targetNode.voxels.length > 0) {
      const [W, H, D] = targetNode.size;
      const WH = W * H;
      const occupied: VoxelCoord[] = [];
      for (let i = 0; i < removeCoords.length; i++) {
        const c = removeCoords[i];
        if (c.x >= 0 && c.x < W && c.y >= 0 && c.y < H && c.z >= 0 && c.z < D) {
          if (targetNode.voxels[c.x + c.y * W + c.z * WH] > 0) {
            occupied.push(c);
          }
        }
      }
      if (occupied.length > 0) {
        effectiveRemoveCoords = occupied;
      } else {
        isEmptyCarveHint = true;
      }
    }

    const maxCount = inst.instanceMatrix.count;
    const total = Math.min(maxCount, addCoords.length + effectiveRemoveCoords.length);
    if (total === 0) {
      inst.visible = false;
      inst.count = 0;
      return;
    }

    // Pure Carve/Erase previews always render as glowing translucent red wrapping the exact target voxels
    const isCarveOnly = effectiveRemoveCoords.length > 0 && addCoords.length === 0;
    const isSolid = Boolean(options?.solid) && !isCarveOnly;
    const solidMat = multiPreviewSolidMatRef.current;
    const ghostMat = multiPreviewGhostMatRef.current;
    const addScaleVec = new THREE.Vector3(1, 1, 1);
    const remScaleVec = new THREE.Vector3(1.028, 1.028, 1.028);

    if (isSolid && solidMat) {
      solidMat.roughness = options?.roughness ?? 0.65;
      solidMat.metalness = options?.metalness ?? 0.05;
      if (options?.emissiveIntensity && options.emissiveIntensity > 0.01 && options.emissiveHex) {
        solidMat.emissive.set(options.emissiveHex);
        solidMat.emissiveIntensity = options.emissiveIntensity * 1.2;
      } else {
        solidMat.emissive.setHex(0x000000);
        solidMat.emissiveIntensity = 0;
      }
      inst.material = solidMat;
      inst.renderOrder = 0;
      inst.castShadow = true;
      inst.receiveShadow = true;
      addScaleVec.set(1, 1, 1);
      remScaleVec.set(1.028, 1.028, 1.028);
    } else if (ghostMat) {
      ghostMat.opacity = isCarveOnly ? (isEmptyCarveHint ? 0.16 : 0.56) : 0.42;
      inst.material = ghostMat;
      inst.renderOrder = 997;
      inst.castShadow = false;
      inst.receiveShadow = false;
      addScaleVec.set(0.96, 0.96, 0.96);
      remScaleVec.set(1.028, 1.028, 1.028);
    }

    const group = nodeGroupsRef.current.get(targetNode.id);
    if (group) group.updateWorldMatrix(true, false);

    const baseQuat = group ? group.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const fallbackPos = new THREE.Vector3(...targetNode.position);
    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const addCol = new THREE.Color(addHex);
    const scratchCol = new THREE.Color();
    const remCol = new THREE.Color(0xef4444);

    let idx = 0;
    const pushItem = (c: VoxelCoord, col: THREE.Color, itemScale: THREE.Vector3) => {
      if (idx >= maxCount) return;
      pos.set(
        c.x - targetNode.pivot[0] + 0.5,
        c.y - targetNode.pivot[1] + 0.5,
        c.z - targetNode.pivot[2] + 0.5
      );
      if (group) {
        pos.applyMatrix4(group.matrixWorld);
      } else {
        pos.add(fallbackPos);
      }
      mat4.compose(pos, baseQuat, itemScale);
      inst.setMatrixAt(idx, mat4);
      inst.setColorAt(idx, col);
      idx++;
    };

    const addLimit = Math.min(addCoords.length, maxCount);
    if (addCoords.length <= maxCount) {
      for (let i = 0; i < addCoords.length && idx < maxCount; i++) {
        if (addHexPerVoxel && addHexPerVoxel[i]) {
          scratchCol.set(addHexPerVoxel[i]);
          pushItem(addCoords[i], scratchCol, addScaleVec);
        } else {
          pushItem(addCoords[i], addCol, addScaleVec);
        }
      }
    } else {
      const step = addCoords.length / addLimit;
      for (let s = 0; s < addLimit && idx < maxCount; s++) {
        const i = Math.min(addCoords.length - 1, Math.floor(s * step));
        if (addHexPerVoxel && addHexPerVoxel[i]) {
          scratchCol.set(addHexPerVoxel[i]);
          pushItem(addCoords[i], scratchCol, addScaleVec);
        } else {
          pushItem(addCoords[i], addCol, addScaleVec);
        }
      }
    }

    const remBudget = Math.max(0, maxCount - idx);
    if (effectiveRemoveCoords.length <= remBudget) {
      for (let i = 0; i < effectiveRemoveCoords.length && idx < maxCount; i++) {
        pushItem(effectiveRemoveCoords[i], remCol, remScaleVec);
      }
    } else if (remBudget > 0) {
      const step = effectiveRemoveCoords.length / remBudget;
      for (let s = 0; s < remBudget && idx < maxCount; s++) {
        const i = Math.min(effectiveRemoveCoords.length - 1, Math.floor(s * step));
        pushItem(effectiveRemoveCoords[i], remCol, remScaleVec);
      }
    }

    inst.count = idx;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.visible = idx > 0;
  }, []);

  const clearShapeDrag = useCallback(() => {
    shapeDragRef.current = null;
    lastShapeHudKeyRef.current = '';
    setShapeDragHud(null);
    if (multiPreviewMeshRef.current) {
      multiPreviewMeshRef.current.visible = false;
    }
  }, []);

  const raycastNodeShapePlane = useCallback((
    clientX: number,
    clientY: number,
    targetNode: SceneNode,
    anchor: VoxelCoord,
    normal: [number, number, number]
  ): VoxelCoord | null => {
    if (!rendererRef.current || !cameraRef.current || !sceneRef.current) return null;
    const rect = rendererRef.current.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const mouseX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const mouseY = -((clientY - rect.top) / rect.height) * 2 + 1;

    sceneRef.current.updateMatrixWorld(true);
    cameraRef.current.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), cameraRef.current);

    const localRay = raycaster.ray.clone();
    const group = nodeGroupsRef.current.get(targetNode.id);
    if (group) {
      group.updateWorldMatrix(true, false);
      const invMat = group.matrixWorld.clone().invert();
      localRay.applyMatrix4(invMat);
    } else {
      localRay.origin.sub(new THREE.Vector3(...targetNode.position));
    }

    const planeNormal = new THREE.Vector3(normal[0], normal[1], normal[2]);
    if (planeNormal.lengthSq() < 1e-6) planeNormal.set(0, 1, 0);
    planeNormal.normalize();

    const planePoint = new THREE.Vector3(
      anchor.x - targetNode.pivot[0] + 0.5,
      anchor.y - targetNode.pivot[1] + 0.5,
      anchor.z - targetNode.pivot[2] + 0.5
    );
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, planePoint);
    const hitLocal = new THREE.Vector3();
    if (!localRay.intersectPlane(plane, hitLocal)) return null;

    const [W, H, D] = targetNode.size;
    let vx = Math.max(0, Math.min(W - 1, Math.floor(hitLocal.x + targetNode.pivot[0])));
    let vy = Math.max(0, Math.min(H - 1, Math.floor(hitLocal.y + targetNode.pivot[1])));
    let vz = Math.max(0, Math.min(D - 1, Math.floor(hitLocal.z + targetNode.pivot[2])));

    if (normal[0] !== 0) vx = anchor.x;
    if (normal[1] !== 0) vy = anchor.y;
    if (normal[2] !== 0) vz = anchor.z;

    return { x: vx, y: vy, z: vz };
  }, []);

  const raycastNodeNormalDelta = useCallback((
    clientX: number,
    clientY: number,
    targetNode: SceneNode,
    baseCenter: { x: number; y: number; z: number },
    normal: [number, number, number]
  ): number | null => {
    if (!rendererRef.current || !cameraRef.current || !sceneRef.current) return null;
    const rect = rendererRef.current.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const mouseX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const mouseY = -((clientY - rect.top) / rect.height) * 2 + 1;

    sceneRef.current.updateMatrixWorld(true);
    cameraRef.current.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), cameraRef.current);

    const localRay = raycaster.ray.clone();
    const group = nodeGroupsRef.current.get(targetNode.id);
    if (group) {
      group.updateWorldMatrix(true, false);
      const invMat = group.matrixWorld.clone().invert();
      localRay.applyMatrix4(invMat);
    } else {
      localRay.origin.sub(new THREE.Vector3(...targetNode.position));
    }

    const axisDir = new THREE.Vector3(normal[0], normal[1], normal[2]);
    if (axisDir.lengthSq() < 1e-6) axisDir.set(0, 1, 0);
    axisDir.normalize();

    const lineOrigin = new THREE.Vector3(
      baseCenter.x - targetNode.pivot[0],
      baseCenter.y - targetNode.pivot[1],
      baseCenter.z - targetNode.pivot[2]
    );

    const rayDir = localRay.direction.clone().normalize();
    const w0 = lineOrigin.clone().sub(localRay.origin);
    const b = axisDir.dot(rayDir);
    const denom = 1 - b * b;
    if (denom < 1e-4) return null;

    const d = axisDir.dot(w0);
    const e = rayDir.dot(w0);
    const t = (b * e - d) / denom;
    const s = e + b * t;
    if (s < 0) return null;

    return Math.max(-256, Math.min(256, t));
  }, []);

  const renderShapeDragPreview = useCallback((
    drag: NonNullable<typeof shapeDragRef.current>,
    targetNode: SceneNode,
    addHex: string
  ) => {
    const w = Math.abs(drag.p1.x - drag.p0.x) + 1;
    const h = Math.abs(drag.p1.y - drag.p0.y) + 1;
    const d = Math.abs(drag.p1.z - drag.p0.z) + 1;
    const vol = w * h * d;
    const previewHollow = drag.hollow || (vol > 2048 && w >= 3 && h >= 3 && d >= 3);
    const coords =
      drag.tool === 'box'
        ? getBoxVoxels(drag.p0, drag.p1, previewHollow)
        : getEllipsoidVoxels(drag.p0, drag.p1, previewHollow);

    const activePal = palette[activeColorIndex] || palette[1];
    updateMultiPreview(
      targetNode,
      drag.carve ? [] : coords,
      drag.carve ? coords : [],
      addHex,
      undefined,
      {
        solid: true,
        roughness: drag.carve ? 0.55 : (activePal?.roughness ?? 0.65),
        metalness: drag.carve ? 0.05 : (activePal?.metalness ?? 0.05),
        emissiveHex: drag.carve ? undefined : activePal?.hex,
        emissiveIntensity: drag.carve ? 0 : (activePal?.emissive ?? 0),
      }
    );

    const shapeName =
      drag.shape === 'box'
        ? '3D BOX'
        : drag.shape === 'rectangle'
          ? 'RECTANGLE'
          : drag.shape === 'sphere'
            ? '3D SPHERE'
            : 'CIRCLE';
    const prefix = drag.carve ? 'CARVE ' : '';
    const hollowTag = drag.hollow ? ' · Not Filled (1 vx)' : '';
    const label = `${prefix}${shapeName}  ${w} × ${h} × ${d}${hollowTag}`;
    const hint =
      drag.phase === 'height'
        ? 'Move to pull height · Click to place · Right-Click / Esc cancel'
        : drag.shape === 'box'
          ? 'Drag base footprint · Release to pull height · Shift = Cube'
          : drag.shape === 'rectangle'
            ? 'Drag 1-voxel rectangle · Release to place'
            : drag.shape === 'circle'
              ? 'Drag circle radius · Shift = Ellipse · Release to place'
              : drag.freeHeight
                ? 'Drag base footprint · Release to pull height'
                : 'Drag from 1 voxel · Shift = 2-step height · Release to place';

    const hudKey = `${label}|${hint}|${drag.carve ? 1 : 0}`;
    if (hudKey !== lastShapeHudKeyRef.current) {
      lastShapeHudKeyRef.current = hudKey;
      setShapeDragHud({ label, hint, carve: drag.carve });
    }
  }, [updateMultiPreview, palette, activeColorIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && shapeDragRef.current?.active) {
        clearShapeDrag();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearShapeDrag]);

  useEffect(() => {
    if (multiPreviewMeshRef.current) {
      multiPreviewMeshRef.current.visible = false;
    }
    isDraggingRef.current = false;
    isDrawingRef.current = false;
    paintStrokeIdRef.current = null;
    paintedKeysInStrokeRef.current.clear();
    isTerrainSculptingRef.current = false;
    terrainStrokeIdRef.current = null;
    terrainStrokeNodeIdRef.current = null;
    terrainFlattenTargetYRef.current = null;
    lastTerrainDabXZRef.current = null;
    dragStartCoordRef.current = null;
    clearShapeDrag();
  }, [
    persona,
    editTool,
    paintTool,
    activeNodeId,
    boxSettings.shape,
    boxSettings.mode,
    sphereSettings.shape,
    sphereSettings.mode,
    clearShapeDrag,
  ]);

  const updateHudCoord = useCallback((coord: VoxelCoord | null) => {
    const key = coord ? `${coord.x},${coord.y},${coord.z}` : '';
    if (key === lastCoordKeyRef.current) return;
    lastCoordKeyRef.current = key;
    if (coordDisplayWrapRef.current) {
      coordDisplayWrapRef.current.style.display = coord ? 'inline-flex' : 'none';
    }
    if (coordDisplayTextRef.current && coord) {
      const vpm = getUnitScaleConfig(renderSettingsRef.current.unitScale).voxelsPerMeter;
      coordDisplayTextRef.current.textContent = vpm
        ? `(${coord.x}, ${coord.y}, ${coord.z}) · Y ${formatMetersFixed(coord.y, vpm)}`
        : `(${coord.x}, ${coord.y}, ${coord.z})`;
    }
  }, []);

  // 6. Pointer Move
  const handlePointerMove = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    if (isPlayMode) return;
    lastHoverPointerRef.current = { x: e.clientX, y: e.clientY };

    const isPipetteMode = isPickingColor || (persona === 'paint' && paintTool === 'eyedropper');

    // Universal 3D Model Color Pipette hover preview (works in Edit, Paint, Animate & Render modes)
    if (isPipetteMode) {
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
      const hit = performRaycast(e.clientX, e.clientY);
      if (hit && hit.type === 'mesh') {
        const [W, H, D] = hit.targetNode.size;
        const { x, y, z } = hit.hitVoxel;
        const inBounds = x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D;
        const hoveredColor = inBounds ? hit.targetNode.voxels[x + y * W + z * W * H] : 0;
        if (hoveredColor > 0) {
          updatePipettePreview(e.clientX, e.clientY, hoveredColor);
          updateHudCoord(hit.hitVoxel);
          const targetNode = hit.targetNode;
          if (cursorGroupRef.current && cursorPreviewMeshRef.current && cursorWireMeshRef.current) {
            const [nx, ny, nz] = hit.normal;
            const worldTarget = hit.hitMesh.localToWorld(
              new THREE.Vector3(
                x - targetNode.pivot[0] + 0.5 + nx * 0.516,
                y - targetNode.pivot[1] + 0.5 + ny * 0.516,
                z - targetNode.pivot[2] + 0.5 + nz * 0.516
              )
            );
            const faceQ = new THREE.Quaternion();
            if (nx === 1) faceQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
            else if (nx === -1) faceQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
            else if (ny === 1) faceQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
            else if (ny === -1) faceQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
            else if (nz === -1) faceQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

            cursorGroupRef.current.quaternion
              .copy(hit.hitMesh.getWorldQuaternion(new THREE.Quaternion()))
              .multiply(faceQ);
            cursorGroupRef.current.position.copy(worldTarget);
            cursorGroupRef.current.visible = true;
            const prevMat = cursorPreviewMeshRef.current.material as THREE.MeshBasicMaterial;
            const wireMat = cursorWireMeshRef.current.material as THREE.LineBasicMaterial;
            prevMat.color.setHex(0xffffff);
            prevMat.opacity = 0.22;
            wireMat.color.setHex(0xffffff);
          }
          return;
        }
      }
      updatePipettePreview(0, 0, null);
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      updateHudCoord(null);
      return;
    }

    if (persona === 'render') return;

    if (isGizmoDraggingRef.current || isPointerOverGizmo(e.clientX, e.clientY)) {
      isDrawingRef.current = false;
      paintStrokeIdRef.current = null;
      isTerrainSculptingRef.current = false;
      terrainStrokeIdRef.current = null;
      terrainStrokeNodeIdRef.current = null;
      terrainFlattenTargetYRef.current = null;
      lastTerrainDabXZRef.current = null;
      currentHoverCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      updateHudCoord(null);
      return;
    }

    // MagicaVoxel-style Interactive Drag for Box / Rectangle & Sphere / Circle (Base Footprint + Height Pull)
    if (persona === 'edit' && shapeDragRef.current?.active) {
      const drag = shapeDragRef.current;
      const targetNode = nodes.find(n => n.id === drag.nodeId);
      if (targetNode) {
        const [W, H, D] = targetNode.size;
        const clampX = (v: number) => Math.max(0, Math.min(W - 1, v));
        const clampY = (v: number) => Math.max(0, Math.min(H - 1, v));
        const clampZ = (v: number) => Math.max(0, Math.min(D - 1, v));
        const hasN = drag.normal[0] !== 0 || drag.normal[1] !== 0 || drag.normal[2] !== 0;
        const nx = hasN ? drag.normal[0] : 0;
        const ny = hasN ? drag.normal[1] : 1;
        const nz = hasN ? drag.normal[2] : 0;
        const activePal = palette[activeColorIndex] || palette[1];

        if (drag.phase === 'base') {
          const planePt = raycastNodeShapePlane(e.clientX, e.clientY, targetNode, drag.anchor, [nx, ny, nz]);
          if (planePt) {
            if (drag.tool === 'box') {
              let endX = planePt.x;
              let endY = planePt.y;
              let endZ = planePt.z;

              // Hold Shift during 3D Box base drag -> instant 1-drag symmetric Cube!
              if (drag.shape === 'box' && e.shiftKey) {
                const span = Math.max(
                  Math.abs(endX - drag.anchor.x),
                  Math.abs(endY - drag.anchor.y),
                  Math.abs(endZ - drag.anchor.z)
                );
                const dirSign = drag.carve ? -1 : 1;
                if (nx !== 0) endX = clampX(drag.anchor.x + nx * dirSign * span);
                if (ny !== 0) endY = clampY(drag.anchor.y + ny * dirSign * span);
                if (nz !== 0) endZ = clampZ(drag.anchor.z + nz * dirSign * span);
              }

              drag.p0 = { ...drag.anchor };
              drag.p1 = { x: endX, y: endY, z: endZ };
            } else {
              // Sphere or 2D Circle growing out of 1 Voxel from anchor
              const dx = planePt.x - drag.anchor.x;
              const dy = planePt.y - drag.anchor.y;
              const dz = planePt.z - drag.anchor.z;

              if (drag.shape === 'circle' && e.shiftKey) {
                // Free 2D Ellipse (corner-to-corner on surface plane, 1 voxel thick)
                drag.p0 = { ...drag.anchor };
                drag.p1 = { ...planePt };
              } else {
                const planeDist = Math.hypot(
                  nx !== 0 ? 0 : dx,
                  ny !== 0 ? 0 : dy,
                  nz !== 0 ? 0 : dz
                );
                let r = Math.round(planeDist);

                // In 1-drag 3D Sphere mode, pulling upward OR sideways both inflate the sphere smoothly!
                if (drag.shape === 'sphere' && !drag.freeHeight && !e.shiftKey) {
                  const pullDelta = raycastNodeNormalDelta(
                    e.clientX,
                    e.clientY,
                    targetNode,
                    { x: drag.anchor.x + 0.5, y: drag.anchor.y + 0.5, z: drag.anchor.z + 0.5 },
                    [nx, ny, nz]
                  );
                  if (pullDelta !== null) {
                    const pullR = Math.round(Math.abs(pullDelta) * 0.5);
                    if (pullR > r) r = pullR;
                  }
                }

                const diam = r * 2 + 1;
                const dirSign = drag.carve ? -1 : 1;
                const calcAxis = (a: number, nAxis: number, maxVal: number, isFlatAxis: boolean): [number, number] => {
                  if (nAxis === 0) {
                    return [Math.max(0, a - r), Math.min(maxVal - 1, a + r)];
                  }
                  if (isFlatAxis) {
                    return [a, a];
                  }
                  if (drag.carve) {
                    return [Math.max(0, a - r), Math.min(maxVal - 1, a + r)];
                  }
                  const step = nAxis * dirSign;
                  if (step > 0) {
                    return [a, Math.min(maxVal - 1, a + diam - 1)];
                  }
                  return [Math.max(0, a - (diam - 1)), a];
                };

                const isFlatNow = drag.shape === 'circle' || drag.freeHeight || e.shiftKey;
                const [minX, maxX] = calcAxis(drag.anchor.x, nx, W, isFlatNow);
                const [minY, maxY] = calcAxis(drag.anchor.y, ny, H, isFlatNow);
                const [minZ, maxZ] = calcAxis(drag.anchor.z, nz, D, isFlatNow);

                drag.p0 = { x: minX, y: minY, z: minZ };
                drag.p1 = { x: maxX, y: maxY, z: maxZ };
              }
            }

            renderShapeDragPreview(drag, targetNode, activePal.hex);
            updateHudCoord(drag.p1);
          }
        } else {
          // Phase 2 ('height'): Pull 3D Box or 3D Ellipsoid height smoothly up/down along surface normal!
          const baseCenter = {
            x: (drag.baseMin.x + drag.baseMax.x) * 0.5 + 0.5,
            y: (drag.baseMin.y + drag.baseMax.y) * 0.5 + 0.5,
            z: (drag.baseMin.z + drag.baseMax.z) * 0.5 + 0.5,
          };
          const delta = raycastNodeNormalDelta(e.clientX, e.clientY, targetNode, baseCenter, [nx, ny, nz]);
          if (delta !== null) {
            const steps = Math.round(delta);
            const nextP0 = { ...drag.baseMin };
            const nextP1 = { ...drag.baseMax };

            if (nx !== 0) {
              const endX = clampX(drag.anchor.x + steps * nx);
              nextP0.x = Math.min(drag.anchor.x, endX);
              nextP1.x = Math.max(drag.anchor.x, endX);
            } else if (ny !== 0) {
              const endY = clampY(drag.anchor.y + steps * ny);
              nextP0.y = Math.min(drag.anchor.y, endY);
              nextP1.y = Math.max(drag.anchor.y, endY);
            } else {
              const endZ = clampZ(drag.anchor.z + steps * nz);
              nextP0.z = Math.min(drag.anchor.z, endZ);
              nextP1.z = Math.max(drag.anchor.z, endZ);
            }

            drag.p0 = nextP0;
            drag.p1 = nextP1;
            renderShapeDragPreview(drag, targetNode, activePal.hex);
            updateHudCoord(drag.p1);
          }
        }
        if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
        if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
        return;
      }
    }

    const hit = performRaycast(e.clientX, e.clientY);
    if (!hit) {
      currentHoverCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      updateHudCoord(null);
      return;
    }

    currentHoverCoordRef.current = {
      nodeId: hit.targetNode.id,
      placeCoord: hit.placeVoxel,
      hitCoord: hit.hitVoxel,
      normal: hit.normal,
    };

    const isSelectTool = persona === 'edit' && editTool === 'select';
    const isBoxStamp = persona === 'edit' && editTool === 'box' && boxSettings.mode === 'stamp';
    const isSphereStamp = persona === 'edit' && editTool === 'sphere' && sphereSettings.mode === 'stamp';
    const isBrushErase = editTool === 'brush' && (brushAction === 'erase' ? !e.altKey : e.altKey);
    const isCarveAction =
      persona === 'edit' && !isSelectTool && (
        isBrushErase ||
        (editTool !== 'brush' && e.altKey) ||
        (editTool === 'box' && boxSettings.action === 'carve') ||
        (editTool === 'sphere' && sphereSettings.action === 'carve') ||
        (editTool === 'terrain' && terrainSettings.mode === 'carve')
      );
    const targetV = (isCarveAction || isSelectTool || persona === 'paint' || editTool === 'terrain') ? hit.hitVoxel : hit.placeVoxel;
    updateHudCoord(targetV);

    const activePal = palette[activeColorIndex] || palette[1];

    const isPaintMultiBrush =
      persona === 'paint' && paintTool === 'paint' && (paintSettings.radius || 1) > 1;

    // Live 3D Multi-Voxel Preview: Solid lit voxels for Terrain, Stamp, Box, Sphere & Line; translucent for Paint & Select
    if (persona === 'edit' && editTool === 'terrain') {
      if (isTerrainSculptingRef.current) {
        if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      } else {
        const modeOverride = e.altKey ? 'carve' : terrainSettings.mode;
        const { addCoords, removeCoords } = computeTerrainSculpt(
          hit.targetNode.voxels,
          hit.targetNode.size,
          hit.hitVoxel,
          terrainSettings,
          modeOverride
        );
        updateMultiPreview(hit.targetNode, addCoords, removeCoords, activePal.hex, undefined, {
          solid: true,
          roughness: activePal?.roughness ?? 0.68,
          metalness: activePal?.metalness ?? 0.04,
          emissiveHex: activePal?.hex,
          emissiveIntensity: activePal?.emissive ?? 0,
        });
      }
    } else if (persona === 'edit' && editTool === 'stamp' && activeStamp) {
      const rotated = getRotatedStampOffsets(activeStamp, stampRotation);
      const anchor = hit.placeVoxel;
      const stampCoords: VoxelCoord[] = rotated.map(v => ({
        x: anchor.x + v.dx,
        y: anchor.y + v.dy,
        z: anchor.z + v.dz,
      }));
      const stampHexes = rotated.map(v => (palette[v.color]?.hex || activePal.hex));
      updateMultiPreview(hit.targetNode, stampCoords, [], activePal.hex, stampHexes, {
        solid: true,
        roughness: 0.68,
        metalness: 0.05,
      });
    } else if (isBoxStamp) {
      const boxCarve = boxSettings.action === 'carve' || e.altKey;
      const anchor = boxCarve ? hit.hitVoxel : hit.placeVoxel;
      const coords = getBoxStampVoxels(anchor, hit.normal, boxSettings, boxCarve ? 'carve' : 'add');
      updateMultiPreview(
        hit.targetNode,
        boxCarve ? [] : coords,
        boxCarve ? coords : [],
        activePal.hex,
        undefined,
        {
          solid: true,
          roughness: boxCarve ? 0.55 : (activePal?.roughness ?? 0.65),
          metalness: boxCarve ? 0.05 : (activePal?.metalness ?? 0.05),
          emissiveHex: boxCarve ? undefined : activePal?.hex,
          emissiveIntensity: boxCarve ? 0 : (activePal?.emissive ?? 0),
        }
      );
    } else if (isSphereStamp) {
      const sphereCarve = sphereSettings.action === 'carve' || e.altKey;
      const anchor = sphereCarve ? hit.hitVoxel : hit.placeVoxel;
      const coords = getSphereVoxels(anchor, hit.normal, sphereSettings, sphereCarve ? 'carve' : 'add');
      updateMultiPreview(
        hit.targetNode,
        sphereCarve ? [] : coords,
        sphereCarve ? coords : [],
        activePal.hex,
        undefined,
        {
          solid: true,
          roughness: sphereCarve ? 0.55 : (activePal?.roughness ?? 0.65),
          metalness: sphereCarve ? 0.05 : (activePal?.metalness ?? 0.05),
          emissiveHex: sphereCarve ? undefined : activePal?.hex,
          emissiveIntensity: sphereCarve ? 0 : (activePal?.emissive ?? 0),
        }
      );
    } else if (isPaintMultiBrush) {
      const surfaceCoords = collectPaintSurfaceVoxels(
        hit.targetNode,
        hit.hitVoxel,
        paintSettings.radius || 1
      );
      updateMultiPreview(hit.targetNode, surfaceCoords, [], activePal.hex);
    } else if (
      isSelectTool &&
      selectionMode === 'box' &&
      isDraggingRef.current &&
      dragStartCoordRef.current
    ) {
      const marqueeCoords = getBoxVoxels(dragStartCoordRef.current, hit.hitVoxel, false);
      updateMultiPreview(hit.targetNode, marqueeCoords, [], e.altKey ? '#f87171' : '#38bdf8');
    } else if (
      persona === 'edit' &&
      isDraggingRef.current &&
      dragStartCoordRef.current &&
      editTool === 'line'
    ) {
      const dragCarve = e.altKey;
      const end = dragCarve ? hit.hitVoxel : hit.placeVoxel;
      const dragCoords = bresenham3D(dragStartCoordRef.current, end);
      updateMultiPreview(
        hit.targetNode,
        dragCarve ? [] : dragCoords,
        dragCarve ? dragCoords : [],
        activePal.hex,
        undefined,
        {
          solid: true,
          roughness: dragCarve ? 0.55 : (activePal?.roughness ?? 0.65),
          metalness: dragCarve ? 0.05 : (activePal?.metalness ?? 0.05),
          emissiveHex: dragCarve ? undefined : activePal?.hex,
          emissiveIntensity: dragCarve ? 0 : (activePal?.emissive ?? 0),
        }
      );
    } else if (multiPreviewMeshRef.current) {
      multiPreviewMeshRef.current.visible = false;
    }

    const getFaceLocalQuat = (normal: [number, number, number]): THREE.Quaternion => {
      const q = new THREE.Quaternion();
      const [nx, ny, nz] = normal;
      if (nx === 1) q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
      else if (nx === -1) q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
      else if (ny === 1) q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
      else if (ny === -1) q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      else if (nz === -1) q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
      return q;
    };

    const computeWorldFacePose = (
      v: VoxelCoord,
      normal: [number, number, number],
      onGroundPlane: boolean
    ): { pos: THREE.Vector3; quat: THREE.Quaternion } => {
      const [nx, ny, nz] = normal;
      const localPos = onGroundPlane
        ? new THREE.Vector3(
            v.x - hit.targetNode.pivot[0] + 0.5,
            v.y - hit.targetNode.pivot[1] + 0.018,
            v.z - hit.targetNode.pivot[2] + 0.5
          )
        : new THREE.Vector3(
            v.x - hit.targetNode.pivot[0] + 0.5 + nx * 0.518,
            v.y - hit.targetNode.pivot[1] + 0.5 + ny * 0.518,
            v.z - hit.targetNode.pivot[2] + 0.5 + nz * 0.518
          );
      const faceQ = getFaceLocalQuat(onGroundPlane ? [0, 1, 0] : normal);

      if (hit.hitMesh) {
        return {
          pos: hit.hitMesh.localToWorld(localPos),
          quat: hit.hitMesh.getWorldQuaternion(new THREE.Quaternion()).multiply(faceQ),
        };
      }
      const group = nodeGroupsRef.current.get(hit.targetNode.id);
      if (group) {
        group.localToWorld(localPos);
        return {
          pos: localPos,
          quat: group.getWorldQuaternion(new THREE.Quaternion()).multiply(faceQ),
        };
      }
      localPos.add(new THREE.Vector3(...hit.targetNode.position));
      return { pos: localPos, quat: faceQ };
    };

    const hideSolidBrushCursor =
      persona === 'edit' &&
      (isBoxStamp || isSphereStamp || editTool === 'terrain' || (editTool === 'stamp' && Boolean(activeStamp)));
    const isHoveringExistingVoxel = hit.type === 'mesh';
    const faceBaseVoxel = isHoveringExistingVoxel ? hit.hitVoxel : hit.placeVoxel;

    // Keep legacy 3D erase box hidden — the MagicaVoxel 2D face tile sits directly on the exact face!
    if (eraseTargetGroupRef.current) {
      eraseTargetGroupRef.current.visible = false;
    }

    if (cursorGroupRef.current && cursorPreviewMeshRef.current && cursorWireMeshRef.current) {
      const { pos: worldTarget, quat: worldQuat } = computeWorldFacePose(
        faceBaseVoxel,
        hit.normal,
        !isHoveringExistingVoxel
      );
      cursorGroupRef.current.position.copy(worldTarget);
      cursorGroupRef.current.quaternion.copy(worldQuat);

      cursorGroupRef.current.visible =
        (persona === 'edit' || persona === 'paint') &&
        !hideSolidBrushCursor &&
        !(persona === 'edit' && isCarveAction && !isHoveringExistingVoxel);

      const prevMat = cursorPreviewMeshRef.current.material as THREE.MeshBasicMaterial;
      const wireMat = cursorWireMeshRef.current.material as THREE.LineBasicMaterial;
      const isMultiHover = editTool === 'terrain' || isBoxStamp || isSphereStamp || isPaintMultiBrush;

      if (isSelectTool) {
        prevMat.color.setHex(e.altKey ? 0xef4444 : 0x38bdf8);
        prevMat.opacity = 0.45;
        wireMat.color.setHex(e.altKey ? 0xf87171 : 0x38bdf8);
      } else if (isCarveAction) {
        prevMat.color.setHex(0xff2a2a);
        prevMat.opacity = isMultiHover ? 0.3 : 0.58;
        wireMat.color.setHex(0xff5c5c);
      } else if (persona === 'paint') {
        prevMat.color.setHex(parseInt(activePal.hex.replace('#', ''), 16));
        prevMat.opacity = isPaintMultiBrush ? 0.25 : 0.65;
        wireMat.color.setHex(0x4ade80);
      } else {
        prevMat.color.setHex(parseInt(activePal.hex.replace('#', ''), 16));
        prevMat.opacity = isMultiHover ? 0.24 : 0.46;
        wireMat.color.setHex(0x60b0ff);
      }
    }

    if (mirrorCursorGroupRef.current) {
      const hasMirror =
        (mirrorX || mirrorY || mirrorZ) &&
        (persona === 'edit' || persona === 'paint') &&
        editTool !== 'terrain' &&
        !isSelectTool &&
        !isBoxStamp &&
        !isSphereStamp;
      if (hasMirror) {
        let mx = faceBaseVoxel.x;
        let my = faceBaseVoxel.y;
        let mz = faceBaseVoxel.z;
        if (mirrorX) mx = hit.targetNode.size[0] - 1 - faceBaseVoxel.x;
        if (mirrorY) my = hit.targetNode.size[1] - 1 - faceBaseVoxel.y;
        if (mirrorZ) mz = hit.targetNode.size[2] - 1 - faceBaseVoxel.z;

        const mNormal: [number, number, number] = [
          mirrorX ? -hit.normal[0] : hit.normal[0],
          mirrorY && isHoveringExistingVoxel ? -hit.normal[1] : hit.normal[1],
          mirrorZ ? -hit.normal[2] : hit.normal[2],
        ];

        if (mx !== faceBaseVoxel.x || my !== faceBaseVoxel.y || mz !== faceBaseVoxel.z) {
          const { pos: mirrorWorld, quat: mirrorQuat } = computeWorldFacePose(
            { x: mx, y: my, z: mz },
            mNormal,
            !isHoveringExistingVoxel
          );
          mirrorCursorGroupRef.current.position.copy(mirrorWorld);
          mirrorCursorGroupRef.current.quaternion.copy(mirrorQuat);
          mirrorCursorGroupRef.current.scale.setScalar(1.0);
          const mPreview = mirrorCursorGroupRef.current.children[0] as THREE.Mesh | undefined;
          const mWire = mirrorCursorGroupRef.current.children[1] as THREE.LineSegments | undefined;
          if (mPreview?.material && mWire?.material) {
            const mpMat = mPreview.material as THREE.MeshBasicMaterial;
            const mwMat = mWire.material as THREE.LineBasicMaterial;
            if (isCarveAction) {
              mpMat.color.setHex(0xff2a2a);
              mpMat.opacity = 0.52;
              mwMat.color.setHex(0xff5c5c);
            } else {
              mpMat.color.setHex(parseInt(activePal.hex.replace('#', ''), 16));
              mpMat.opacity = 0.42;
              mwMat.color.setHex(0x60b0ff);
            }
          }
          mirrorCursorGroupRef.current.visible = !(persona === 'edit' && isCarveAction && !isHoveringExistingVoxel);
        } else {
          mirrorCursorGroupRef.current.visible = false;
        }
      } else {
        mirrorCursorGroupRef.current.visible = false;
      }
    }

    // Continuous Terrain Drag Sculpting (hold Left Mouse Button and drag across terrain)
    if (isTerrainSculptingRef.current) {
      if (e.buttons !== undefined && (e.buttons & 1) === 0) {
        isTerrainSculptingRef.current = false;
        terrainStrokeIdRef.current = null;
        terrainStrokeNodeIdRef.current = null;
        terrainFlattenTargetYRef.current = null;
        lastTerrainDabXZRef.current = null;
      } else if (
        persona === 'edit' &&
        editTool === 'terrain' &&
        hit.targetNode.id === terrainStrokeNodeIdRef.current
      ) {
        const strokeMode = terrainStrokeModeRef.current;
        const targetCenter: VoxelCoord =
          strokeMode === 'flatten' && terrainFlattenTargetYRef.current !== null
            ? { x: hit.hitVoxel.x, y: terrainFlattenTargetYRef.current, z: hit.hitVoxel.z }
            : hit.hitVoxel;

        const lastXZ = lastTerrainDabXZRef.current;
        const spacing =
          strokeMode === 'flatten'
            ? Math.max(1, Math.round(terrainSettings.radius * 0.45))
            : Math.max(1, Math.round(terrainSettings.radius * 0.55));

        const dx = lastXZ ? targetCenter.x - lastXZ.x : spacing;
        const dz = lastXZ ? targetCenter.z - lastXZ.z : 0;
        const dist = Math.hypot(dx, dz);

        if (!lastXZ || dist >= spacing) {
          const label =
            strokeMode === 'carve' ? 'Terrain Carve' :
            strokeMode === 'flatten' ? 'Terrain Flatten' :
            strokeMode === 'smooth' ? 'Terrain Smooth' :
            strokeMode === 'erode' ? 'Terrain Erode' : 'Terrain Raise';
          const strokeId = terrainStrokeIdRef.current ?? undefined;

          // Interpolate up to 4 dabs along fast mouse drags so ridges/valleys never leave gaps
          const stepCount = lastXZ ? Math.min(4, Math.max(1, Math.floor(dist / spacing))) : 1;
          let lastAppliedX = targetCenter.x;
          let lastAppliedZ = targetCenter.z;

          for (let s = 1; s <= stepCount; s++) {
            const t = s / stepCount;
            const sx = lastXZ ? Math.round(lastXZ.x + dx * t) : targetCenter.x;
            const sz = lastXZ ? Math.round(lastXZ.z + dz * t) : targetCenter.z;
            const dabCenter: VoxelCoord = { x: sx, y: targetCenter.y, z: sz };
            const { addCoords, removeCoords } = computeTerrainSculpt(
              hit.targetNode.voxels,
              hit.targetNode.size,
              dabCenter,
              terrainSettings,
              strokeMode
            );
            const now = performance.now();
            const shouldPlaySound = now - lastTerrainSoundTimeRef.current >= 90;
            if (shouldPlaySound && (addCoords.length > 0 || removeCoords.length > 0)) {
              lastTerrainSoundTimeRef.current = now;
            }
            commitVoxelBatch(hit.targetNode.id, addCoords, removeCoords, activeColorIndex, label, {
              strokeId,
              muteSound: !shouldPlaySound,
            });
            lastAppliedX = sx;
            lastAppliedZ = sz;
          }

          lastTerrainDabXZRef.current = { x: lastAppliedX, z: lastAppliedZ };

          // Keep preview hidden while actively sculpting so only the real mutating terrain is visible
          if (multiPreviewMeshRef.current) {
            multiPreviewMeshRef.current.visible = false;
          }
        }
      }
    }

    // Surface recoloring drag allowed in Paint mode (supports Radius + Noise/Dither Mix)
    if (isDrawingRef.current && (e.buttons === 1 || e.buttons === undefined) && persona === 'paint' && paintTool === 'paint') {
      const strokeId = paintStrokeIdRef.current || `paint-${Date.now()}`;
      applyPaintDab(hit.targetNode, hit.hitVoxel, strokeId, false);
    }
  }, [persona, isPlayMode, isPickingColor, nodes, performRaycast, editTool, brushAction, selectionMode, activeStamp, stampRotation, paintTool, activeColorIndex, palette, updateHudCoord, updatePipettePreview, commitVoxelBatch, applyPaintDab, collectPaintSurfaceVoxels, paintSettings, terrainSettings, boxSettings, sphereSettings, updateMultiPreview, raycastNodeShapePlane, raycastNodeNormalDelta, renderShapeDragPreview, isPointerOverGizmo, mirrorX, mirrorY, mirrorZ]);

  // 7. Pointer Down
  const handlePointerDown = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    // Release focus from any sidebar input/slider/checkbox/button when interacting with the 3D canvas
    // so e.preventDefault() on canvas clicks never traps keyboard shortcuts (Ctrl+Z / Ctrl+Y / etc.)
    const activeEl = document.activeElement;
    if (
      activeEl instanceof HTMLElement &&
      (activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        activeEl instanceof HTMLButtonElement)
    ) {
      activeEl.blur();
    }

    // CAM-1: Direct 3D click selection on camera path waypoint spheres & look-at target handles (Animate & Render only)
    if (
      e.button === 0 &&
      (persona === 'animate' || persona === 'render') &&
      !isShowcaseModeRef.current &&
      cameraPathRef.current?.enabled &&
      !isCameraPreviewRef.current &&
      !isPlayMode &&
      cameraHandleMeshesRef.current.length > 0 &&
      rendererRef.current &&
      cameraRef.current &&
      !isGizmoDraggingRef.current &&
      !isPointerOverGizmo(e.clientX, e.clientY)
    ) {
      const rect = rendererRef.current.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        const camRay = new THREE.Raycaster();
        camRay.setFromCamera(ndc, cameraRef.current);
        const hits = camRay.intersectObjects(cameraHandleMeshesRef.current, false);
        if (hits.length > 0) {
          const ud = hits[0].object.userData;
          if (ud?.isCameraHandle && ud.waypointId) {
            e.preventDefault?.();
            e.stopPropagation?.();
            onSelectCameraWaypointRef.current?.(ud.waypointId, ud.handleType || 'position');
            sounds.playTick();
            return;
          }
        }
      }
    }

    // Universal One-Shot Model Color Pipette (samples exact voxel palette slot in any mode!)
    if (isPickingColor && !isPlayMode) {
      if (e.button === 0) {
        e.preventDefault?.();
        e.stopPropagation?.();
        const hit = performRaycast(e.clientX, e.clientY);
        if (hit && hit.type === 'mesh') {
          const [W, H, D] = hit.targetNode.size;
          const { x, y, z } = hit.hitVoxel;
          if (x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D) {
            const pickedColor = hit.targetNode.voxels[x + y * W + z * W * H];
            if (pickedColor > 0) {
              onSelectColor(pickedColor);
              updatePipettePreview(0, 0, null);
              if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
              if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
              onTogglePickColor?.(false);
              sounds.playClick();
              return;
            }
          }
        }
        return;
      }
      // Allow right-click drag / middle-click pan to orbit freely while picking
      return;
    }

    if (persona === 'render') return;
    if (isPlayMode) {
      if (!isPointerLockedRef.current && rendererRef.current?.domElement) {
        try {
          rendererRef.current.domElement.requestPointerLock();
        } catch {
          // ignore
        }
      }
      return;
    }

    if (e.button !== 0 && e.button !== 2) return;

    // Phase 2 ('height') of 2-Step MagicaVoxel Box / Ellipsoid Drag:
    // Left-click commits the 3D shape; Right-click cancels cleanly!
    if (persona === 'edit' && shapeDragRef.current?.active && shapeDragRef.current.phase === 'height') {
      e.preventDefault?.();
      e.stopPropagation?.();
      if ('stopImmediatePropagation' in e && typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
      const drag = shapeDragRef.current;
      if (e.button === 2) {
        clearShapeDrag();
        sounds.playClick();
        return;
      }
      const coords =
        drag.tool === 'box'
          ? getBoxVoxels(drag.p0, drag.p1, drag.hollow)
          : getEllipsoidVoxels(drag.p0, drag.p1, drag.hollow);
      const label =
        drag.tool === 'box'
          ? drag.carve ? 'Carve Box' : '3D Box'
          : drag.carve ? 'Carve Ellipsoid' : '3D Sphere';
      commitVoxelBatch(
        drag.nodeId,
        drag.carve ? [] : coords,
        drag.carve ? coords : [],
        activeColorIndex,
        label
      );
      clearShapeDrag();
      return;
    }

    if (isGizmoDraggingRef.current || isPointerOverGizmo(e.clientX, e.clientY)) {
      isDrawingRef.current = false;
      isDraggingRef.current = false;
      dragStartCoordRef.current = null;
      clearShapeDrag();
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      return;
    }

    const hit = performRaycast(e.clientX, e.clientY);

    // Right-click in Edit mode: erase voxel ONLY when hovering directly over an existing voxel;
    // otherwise fall through untouched so OrbitControls handles camera navigation as usual.
    if (e.button === 2) {
      if (persona !== 'edit' || !hit || hit.type !== 'mesh') return;

      e.preventDefault?.();
      e.stopPropagation?.();
      if ('stopImmediatePropagation' in e && typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = false;
      }

      if (hit.targetNode.id !== activeNodeId && onSelectNode) {
        onSelectNode(hit.targetNode.id);
      }

      commitVoxelAction(hit.targetNode.id, [hit.hitVoxel], 0, 'Erase Voxel');
      return;
    }

    if (!hit) {
      if (persona === 'edit' && editTool === 'select' && !e.shiftKey && !e.altKey && onChangeSelection) {
        onChangeSelection(null);
      }
      return;
    }

    e.preventDefault?.();
    e.stopPropagation?.();
    if (orbitControlsRef.current) {
      orbitControlsRef.current.enabled = false;
    }

    if (hit.targetNode.id !== activeNodeId && onSelectNode) {
      onSelectNode(hit.targetNode.id);
    }

    const isErase = e.altKey;

    if (persona === 'edit') {
      if (editTool === 'brush') {
        // Precision 1-Click = 1-Voxel (supports Add/Erase mode toggle + Alt temporary flip!)
        const isBrushErase = brushAction === 'erase' ? !e.altKey : e.altKey;
        if (isBrushErase && hit.type !== 'mesh') return;
        const target = isBrushErase ? hit.hitVoxel : hit.placeVoxel;
        const color = isBrushErase ? 0 : activeColorIndex;
        commitVoxelAction(hit.targetNode.id, [target], color, isBrushErase ? 'Erase Voxel' : 'Place Voxel');
      } else if (editTool === 'terrain') {
        // Click & Drag Terrain Sculpting (coalesced into 1 Undo step per drag stroke)
        const modeOverride = e.altKey ? 'carve' : terrainSettings.mode;
        const strokeId = `terrain-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        isTerrainSculptingRef.current = true;
        if (multiPreviewMeshRef.current) {
          multiPreviewMeshRef.current.visible = false;
        }
        terrainStrokeIdRef.current = strokeId;
        terrainStrokeNodeIdRef.current = hit.targetNode.id;
        terrainStrokeModeRef.current = modeOverride;
        terrainFlattenTargetYRef.current = hit.hitVoxel.y;
        lastTerrainDabXZRef.current = { x: hit.hitVoxel.x, z: hit.hitVoxel.z };
        lastTerrainSoundTimeRef.current = performance.now();

        const { addCoords, removeCoords } = computeTerrainSculpt(
          hit.targetNode.voxels,
          hit.targetNode.size,
          hit.hitVoxel,
          terrainSettings,
          modeOverride
        );
        const label =
          modeOverride === 'carve' ? 'Terrain Carve' :
          modeOverride === 'flatten' ? 'Terrain Flatten' :
          modeOverride === 'smooth' ? 'Terrain Smooth' :
          modeOverride === 'erode' ? 'Terrain Erode' : 'Terrain Raise';
        commitVoxelBatch(hit.targetNode.id, addCoords, removeCoords, activeColorIndex, label, { strokeId });
      } else if (editTool === 'box') {
        const boxCarve = boxSettings.action === 'carve' || e.altKey;
        const anchor = boxCarve ? hit.hitVoxel : hit.placeVoxel;
        if (boxSettings.mode === 'stamp') {
          const coords = getBoxStampVoxels(anchor, hit.normal, boxSettings, boxCarve ? 'carve' : 'add');
          commitVoxelBatch(
            hit.targetNode.id,
            boxCarve ? [] : coords,
            boxCarve ? coords : [],
            activeColorIndex,
            boxCarve
              ? boxSettings.shape === 'rectangle' ? 'Carve Rectangle' : 'Carve Box'
              : boxSettings.shape === 'rectangle' ? 'Stamp Rectangle' : 'Stamp Box'
          );
        } else {
          const hasN = hit.normal[0] !== 0 || hit.normal[1] !== 0 || hit.normal[2] !== 0;
          const norm: [number, number, number] = hasN ? hit.normal : [0, 1, 0];
          const dragState = {
            active: true,
            tool: 'box' as const,
            shape: boxSettings.shape,
            phase: 'base' as const,
            nodeId: hit.targetNode.id,
            carve: boxCarve,
            hollow: boxSettings.hollow,
            freeHeight: false,
            anchor: { ...anchor },
            normal: norm,
            p0: { ...anchor },
            p1: { ...anchor },
            baseMin: { ...anchor },
            baseMax: { ...anchor },
          };
          shapeDragRef.current = dragState;
          const activePal = palette[activeColorIndex] || palette[1];
          renderShapeDragPreview(dragState, hit.targetNode, activePal.hex);
        }
      } else if (editTool === 'sphere') {
        const sphereCarve = sphereSettings.action === 'carve' || e.altKey;
        const anchor = sphereCarve ? hit.hitVoxel : hit.placeVoxel;
        if (sphereSettings.mode === 'stamp') {
          const coords = getSphereVoxels(anchor, hit.normal, sphereSettings, sphereCarve ? 'carve' : 'add');
          commitVoxelBatch(
            hit.targetNode.id,
            sphereCarve ? [] : coords,
            sphereCarve ? coords : [],
            activeColorIndex,
            sphereCarve
              ? sphereSettings.shape === 'circle' ? 'Carve Circle' : 'Carve Sphere'
              : sphereSettings.shape === 'circle' ? 'Stamp Circle' : 'Stamp Sphere'
          );
        } else {
          const hasN = hit.normal[0] !== 0 || hit.normal[1] !== 0 || hit.normal[2] !== 0;
          const norm: [number, number, number] = hasN ? hit.normal : [0, 1, 0];
          const dragState = {
            active: true,
            tool: 'sphere' as const,
            shape: sphereSettings.shape,
            phase: 'base' as const,
            nodeId: hit.targetNode.id,
            carve: sphereCarve,
            hollow: sphereSettings.hollow,
            freeHeight: Boolean(sphereSettings.freeHeight),
            anchor: { ...anchor },
            normal: norm,
            p0: { ...anchor },
            p1: { ...anchor },
            baseMin: { ...anchor },
            baseMax: { ...anchor },
          };
          shapeDragRef.current = dragState;
          const activePal = palette[activeColorIndex] || palette[1];
          renderShapeDragPreview(dragState, hit.targetNode, activePal.hex);
        }
      } else if (editTool === 'line') {
        isDraggingRef.current = true;
        dragStartCoordRef.current = isErase ? hit.hitVoxel : hit.placeVoxel;
      } else if (editTool === 'extrude') {
        const newVoxels = new Uint8Array(hit.targetNode.voxels);
        const didExtrude = faceExtrude(
          newVoxels,
          hit.targetNode.size,
          hit.hitVoxel,
          hit.normal,
          activeColorIndex,
          isErase
        );
        if (didExtrude) {
          sounds.playBlockPlace();
          onModifyNodeVoxels(hit.targetNode.id, newVoxels, 'Face Extrude');
        }
      } else if (editTool === 'stamp' && activeStamp) {
        const rotated = getRotatedStampOffsets(activeStamp, stampRotation);
        const anchor = hit.placeVoxel;
        const writes = rotated.map(v => ({
          coord: { x: anchor.x + v.dx, y: anchor.y + v.dy, z: anchor.z + v.dz },
          colorIndex: v.color,
        }));
        commitStampVoxels(hit.targetNode.id, writes, `Stamp: ${activeStamp.name}`);
      } else if (editTool === 'select') {
        const mergeOp: 'replace' | 'add' | 'subtract' = e.shiftKey
          ? 'add'
          : e.altKey
            ? 'subtract'
            : 'replace';
        const existingIndices =
          selection && selection.nodeId === hit.targetNode.id ? selection.indices : [];

        if (selectionMode === 'box') {
          isDraggingRef.current = true;
          dragStartCoordRef.current = hit.hitVoxel;
        } else if (selectionMode === 'wand') {
          if (hit.type === 'mesh') {
            const found = selectMagicWand(hit.targetNode.voxels, hit.targetNode.size, hit.hitVoxel);
            const merged = mergeSelectionIndices(existingIndices, found, mergeOp);
            onChangeSelection?.(merged.length > 0 ? { nodeId: hit.targetNode.id, indices: merged } : null);
            sounds.playTick();
          } else if (mergeOp === 'replace') {
            onChangeSelection?.(null);
          }
        } else if (selectionMode === 'color') {
          if (hit.type === 'mesh') {
            const [W, H] = hit.targetNode.size;
            const hitIdx = hit.hitVoxel.x + hit.hitVoxel.y * W + hit.hitVoxel.z * W * H;
            const targetCol = hit.targetNode.voxels[hitIdx];
            const found = selectByColor(hit.targetNode.voxels, targetCol);
            const merged = mergeSelectionIndices(existingIndices, found, mergeOp);
            onChangeSelection?.(merged.length > 0 ? { nodeId: hit.targetNode.id, indices: merged } : null);
            sounds.playTick();
          } else if (mergeOp === 'replace') {
            onChangeSelection?.(null);
          }
        }
      }
    } else if (persona === 'paint') {
      const hitIdx = hit.hitVoxel.x + hit.hitVoxel.y * hit.targetNode.size[0] + hit.hitVoxel.z * hit.targetNode.size[0] * hit.targetNode.size[1];
      const currentColor = hit.targetNode.voxels[hitIdx];

      if (paintTool === 'eyedropper') {
        if (currentColor > 0) {
          onSelectColor(currentColor);
          sounds.playClick();
        }
      } else if (paintTool === 'paint') {
        const strokeId = `paint-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        paintStrokeIdRef.current = strokeId;
        paintedKeysInStrokeRef.current.clear();
        applyPaintDab(hit.targetNode, hit.hitVoxel, strokeId, true);
        isDrawingRef.current = true;
      } else if (paintTool === 'bucket') {
        const newVoxels = new Uint8Array(hit.targetNode.voxels);
        const didFill = floodFill3D(newVoxels, hit.targetNode.size, hit.hitVoxel, activeColorIndex);
        if (mirrorX) {
          floodFill3D(newVoxels, hit.targetNode.size, {
            x: hit.targetNode.size[0] - 1 - hit.hitVoxel.x,
            y: hit.hitVoxel.y,
            z: hit.hitVoxel.z,
          }, activeColorIndex);
        }
        if (mirrorY) {
          floodFill3D(newVoxels, hit.targetNode.size, {
            x: hit.hitVoxel.x,
            y: hit.targetNode.size[1] - 1 - hit.hitVoxel.y,
            z: hit.hitVoxel.z,
          }, activeColorIndex);
        }
        if (mirrorZ) {
          floodFill3D(newVoxels, hit.targetNode.size, {
            x: hit.hitVoxel.x,
            y: hit.hitVoxel.y,
            z: hit.targetNode.size[2] - 1 - hit.hitVoxel.z,
          }, activeColorIndex);
        }
        if (didFill) {
          sounds.playBlockPlace();
          onModifyNodeVoxels(hit.targetNode.id, newVoxels, '3D Bucket Floodfill');
        }
      }
    }
  }, [persona, isPlayMode, isPickingColor, onTogglePickColor, updatePipettePreview, performRaycast, activeNodeId, onSelectNode, editTool, brushAction, selectionMode, selection, onChangeSelection, activeStamp, stampRotation, activeColorIndex, palette, commitVoxelAction, commitVoxelBatch, commitStampVoxels, applyPaintDab, onModifyNodeVoxels, paintTool, onSelectColor, terrainSettings, boxSettings, sphereSettings, renderShapeDragPreview, clearShapeDrag, isPointerOverGizmo, mirrorX, mirrorY, mirrorZ]);

  const handlePointerUp = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    isDrawingRef.current = false;
    paintStrokeIdRef.current = null;
    paintedKeysInStrokeRef.current.clear();
    isTerrainSculptingRef.current = false;
    terrainStrokeIdRef.current = null;
    terrainStrokeNodeIdRef.current = null;
    terrainFlattenTargetYRef.current = null;
    lastTerrainDabXZRef.current = null;

    if (orbitControlsRef.current && !isPlayMode) {
      orbitControlsRef.current.enabled = true;
    }

    // MagicaVoxel Interactive Shape Drag release handling (Phase 1 -> Commit OR enter Phase 2 Height Pull!)
    if (e.button === 0 && persona === 'edit' && shapeDragRef.current?.active && shapeDragRef.current.phase === 'base') {
      const drag = shapeDragRef.current;
      const needsHeightPhase =
        (drag.tool === 'box' && drag.shape === 'box' && !e.shiftKey) ||
        (drag.tool === 'sphere' && drag.shape === 'sphere' && (drag.freeHeight || e.shiftKey));

      if (needsHeightPhase) {
        drag.baseMin = {
          x: Math.min(drag.p0.x, drag.p1.x),
          y: Math.min(drag.p0.y, drag.p1.y),
          z: Math.min(drag.p0.z, drag.p1.z),
        };
        drag.baseMax = {
          x: Math.max(drag.p0.x, drag.p1.x),
          y: Math.max(drag.p0.y, drag.p1.y),
          z: Math.max(drag.p0.z, drag.p1.z),
        };
        drag.phase = 'height';
        const targetNode = nodes.find(n => n.id === drag.nodeId);
        if (targetNode) {
          const activePal = palette[activeColorIndex] || palette[1];
          renderShapeDragPreview(drag, targetNode, activePal.hex);
        }
        sounds.playTick();
        return;
      }

      // Immediate 1-Drag commit (Rectangle 1 vx, Circle 1 vx, Perfect 3D Sphere, or Shift-Cube)
      const coords =
        drag.tool === 'box'
          ? getBoxVoxels(drag.p0, drag.p1, drag.hollow)
          : getEllipsoidVoxels(drag.p0, drag.p1, drag.hollow);
      const label =
        drag.shape === 'rectangle'
          ? drag.carve ? 'Carve Rectangle' : 'Rectangle'
          : drag.shape === 'circle'
            ? drag.carve ? 'Carve Circle' : 'Circle'
            : drag.shape === 'sphere'
              ? drag.carve ? 'Carve Sphere' : 'Sphere'
              : drag.carve ? 'Carve Box' : 'Box';
      commitVoxelBatch(
        drag.nodeId,
        drag.carve ? [] : coords,
        drag.carve ? coords : [],
        activeColorIndex,
        label
      );
      clearShapeDrag();
      return;
    }

    const isHoverMultiTool =
      Boolean(shapeDragRef.current?.active) ||
      (persona === 'edit' && (
        editTool === 'terrain' ||
        (editTool === 'sphere' && sphereSettings.mode === 'stamp') ||
        editTool === 'stamp' ||
        (editTool === 'box' && boxSettings.mode === 'stamp')
      )) ||
      (persona === 'paint' && paintTool === 'paint' && (paintSettings.radius || 1) > 1);
    if (multiPreviewMeshRef.current && !isHoverMultiTool) {
      multiPreviewMeshRef.current.visible = false;
    }
    if (e.button !== 0 || !isDraggingRef.current) return;
    isDraggingRef.current = false;

    const start = dragStartCoordRef.current;
    const hover = currentHoverCoordRef.current;
    if (!start || !hover) return;

    if (editTool === 'line') {
      const isErase = e.altKey;
      const end = isErase ? hover.hitCoord : hover.placeCoord;
      const color = isErase ? 0 : activeColorIndex;
      commitVoxelAction(hover.nodeId, bresenham3D(start, end), color, isErase ? 'Line Erase' : 'Line Fill');
    } else if (editTool === 'select' && selectionMode === 'box') {
      const targetNode = nodes.find(n => n.id === hover.nodeId);
      if (targetNode) {
        const mergeOp: 'replace' | 'add' | 'subtract' = e.shiftKey
          ? 'add'
          : e.altKey
            ? 'subtract'
            : 'replace';
        const existingIndices =
          selection && selection.nodeId === targetNode.id ? selection.indices : [];
        const found = selectBoxVoxels(targetNode.voxels, targetNode.size, start, hover.hitCoord);
        const merged = mergeSelectionIndices(existingIndices, found, mergeOp);
        onChangeSelection?.(merged.length > 0 ? { nodeId: targetNode.id, indices: merged } : null);
        sounds.playTick();
      }
    }

    dragStartCoordRef.current = null;
  }, [persona, editTool, selectionMode, selection, onChangeSelection, nodes, palette, paintTool, paintSettings.radius, boxSettings, sphereSettings, activeColorIndex, commitVoxelAction, commitVoxelBatch, renderShapeDragPreview, clearShapeDrag, isPlayMode]);

  const handlePointerLeave = useCallback(() => {
    isDrawingRef.current = false;
    paintStrokeIdRef.current = null;
    paintedKeysInStrokeRef.current.clear();
    isTerrainSculptingRef.current = false;
    terrainStrokeIdRef.current = null;
    terrainStrokeNodeIdRef.current = null;
    terrainFlattenTargetYRef.current = null;
    lastTerrainDabXZRef.current = null;
    currentHoverCoordRef.current = null;
    lastHoverPointerRef.current = null;
    if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
    if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
    if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
    updatePipettePreview(0, 0, null);
    updateHudCoord(null);
  }, [updateHudCoord, updatePipettePreview]);

  // Live Alt-key cursor preview swap: holding/releasing Alt immediately updates the red erase target without moving the mouse
  useEffect(() => {
    const refreshHoverForModifier = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      if (persona !== 'edit' || isPlayMode) return;
      const pt = lastHoverPointerRef.current;
      if (!pt) return;
      handlePointerMoveRef.current?.({
        clientX: pt.x,
        clientY: pt.y,
        altKey: e.type === 'keydown',
        shiftKey: e.shiftKey,
        buttons: 0,
      } as PointerEvent);
    };
    window.addEventListener('keydown', refreshHoverForModifier);
    window.addEventListener('keyup', refreshHoverForModifier);
    return () => {
      window.removeEventListener('keydown', refreshHoverForModifier);
      window.removeEventListener('keyup', refreshHoverForModifier);
    };
  }, [persona, isPlayMode]);

  useEffect(() => {
    handlePointerMoveRef.current = handlePointerMove;
    handlePointerDownRef.current = handlePointerDown;
    handlePointerUpRef.current = handlePointerUp;
    handlePointerLeaveRef.current = handlePointerLeave;
    nodesRef.current = nodes;
    activeNodeIdRef.current = activeNodeId;
    activeColorIndexRef.current = activeColorIndex;
  });

  // 8. Minecraft-style Play Mode Mouse Look, Keyboard & Camera Transitions
  useEffect(() => {
    const handleLockChange = () => {
      const locked = document.pointerLockElement === rendererRef.current?.domElement;
      isPointerLockedRef.current = locked;
      setIsPointerLocked(locked);
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = !locked && !isPlayModeRef.current;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isPlayModeRef.current) return;
      if (!isPointerLockedRef.current && (e.buttons & 1) === 0 && (e.buttons & 2) === 0) return;

      const sensitivity = 0.0024;
      playYawRef.current -= e.movementX * sensitivity;
      playPitchRef.current -= e.movementY * sensitivity;
      const maxPitch = Math.PI / 2 - 0.06;
      playPitchRef.current = Math.max(-maxPitch, Math.min(maxPitch, playPitchRef.current));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if (disableKeyboardNavRef.current) return;
      // Ignore Ctrl/Cmd/Alt shortcuts so Ctrl+S, Ctrl+A, Ctrl+D, Alt+W/E/Q never move the camera or stick
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      keysPressedRef.current[e.code] = true;
      keysPressedRef.current[e.key] = true;
      keysPressedRef.current[e.key.toLowerCase()] = true;

      if (isPlayModeRef.current && e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          const now = performance.now();
          if (now - lastSpacePressTimeRef.current <= 300) {
            const nextFlying = !isPlayFlyingRef.current;
            isPlayFlyingRef.current = nextFlying;
            setIsPlayFlying(nextFlying);
            lastSpacePressTimeRef.current = 0;
            if (nextFlying) {
              if (playOnGroundRef.current) {
                playPosRef.current.y += 0.18;
                playVelYRef.current = 4.5;
                playOnGroundRef.current = false;
              } else {
                playVelYRef.current = Math.max(0, playVelYRef.current);
              }
            }
            sounds.playClick();
          } else {
            lastSpacePressTimeRef.current = now;
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current[e.code] = false;
      keysPressedRef.current[e.key] = false;
      keysPressedRef.current[e.key.toLowerCase()] = false;
    };

    const handleWindowBlur = () => {
      keysPressedRef.current = {};
    };

    document.addEventListener('pointerlockchange', handleLockChange);
    document.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      document.removeEventListener('pointerlockchange', handleLockChange);
      document.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, []);

  // 9. Enter / Exit 6-Voxel Play Mode (save & restore editor camera cleanly)
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;
    if (!camera || !controls) return;

    if (isPlayMode) {
      savedEditorCameraRef.current = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
        up: camera.up.clone(),
        projection: renderSettingsRef.current.cameraProjection || 'perspective',
        orthoZoom: orthoCameraRef.current?.zoom ?? 1,
        orthoFrustumHeight: orthoFrustumHeightRef.current,
      };
      // Always use Perspective camera in 1st-Person Play Mode
      if (perspCameraRef.current && cameraRef.current !== perspCameraRef.current) {
        switchCameraProjection('perspective', false);
      }
      const playCam = perspCameraRef.current || camera;
      controls.enabled = false;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (eraseTargetGroupRef.current) eraseTargetGroupRef.current.visible = false;
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;

      rebuildPlayCollisionGrid();

      // Spawn 6-voxel player on ground facing the center of the voxel model
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      playSolidCellsRef.current.forEach(key => {
        const [sx, , sz] = key.split(',').map(Number);
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sz < minZ) minZ = sz;
        if (sz > maxZ) maxZ = sz;
      });
      const centerX = Number.isFinite(minX) ? (minX + maxX) / 2 : 0;
      const centerZ = Number.isFinite(minZ) ? (minZ + maxZ) / 2 : 0;
      let spawnZ = Number.isFinite(maxZ) ? maxZ + 11 : 18;
      while (playSolidCellsRef.current.has(`${Math.floor(centerX)},0,${Math.floor(spawnZ)}`)) {
        spawnZ += 2;
      }

      playPosRef.current.set(centerX, 0, spawnZ);
      playVelYRef.current = 0;
      playOnGroundRef.current = true;
      playWalkPhaseRef.current = 0;
      playStepVisualOffsetRef.current = 0;
      lastSpacePressTimeRef.current = 0;
      isPlayFlyingRef.current = false;
      setIsPlayFlying(false);
      playYawRef.current = Math.atan2(-(centerX - centerX), -(centerZ - spawnZ));
      playPitchRef.current = 0.08;
      playCam.up.set(0, 1, 0);
    } else {
      isPlayFlyingRef.current = false;
      setIsPlayFlying(false);
      playStepVisualOffsetRef.current = 0;
      lastSpacePressTimeRef.current = 0;
      if (isPointerLockedRef.current && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }
      if (savedEditorCameraRef.current) {
        const saved = savedEditorCameraRef.current;
        orthoFrustumHeightRef.current = saved.orthoFrustumHeight;
        switchCameraProjection(saved.projection, false, { skipMemory: true });
        const restoredCam = cameraRef.current || camera;
        restoredCam.position.copy(saved.pos);
        restoredCam.up.copy(saved.up);
        if (restoredCam instanceof THREE.OrthographicCamera) {
          restoredCam.zoom = saved.orthoZoom;
          restoredCam.updateProjectionMatrix();
        }
        controls.target.copy(saved.target);
        savedEditorCameraRef.current = null;
      }
      controls.enabled = true;
      controls.update();
    }
  }, [isPlayMode, rebuildPlayCollisionGrid, switchCameraProjection]);

  useEffect(() => {
    if (isPlayMode) {
      rebuildPlayCollisionGrid();
    }
  }, [isPlayMode, nodes, rebuildPlayCollisionGrid]);

  // 10. Render 3D Selection Overlay (cyan translucent voxels + crisp wireframe bounding box)
  useEffect(() => {
    const selMesh = selectionMeshRef.current;
    const selBounds = selectionBoundsRef.current;
    if (!selMesh || !selBounds) return;

    if (isPlayMode || persona === 'render' || !selection || selection.indices.length === 0) {
      selMesh.visible = false;
      selMesh.count = 0;
      selBounds.visible = false;
      return;
    }

    const targetNode = nodes.find(n => n.id === selection.nodeId);
    if (!targetNode || !targetNode.visible || targetNode.voxels.length === 0) {
      selMesh.visible = false;
      selMesh.count = 0;
      selBounds.visible = false;
      return;
    }

    const group = nodeGroupsRef.current.get(targetNode.id);
    if (group) group.updateWorldMatrix(true, false);

    const [W, H] = targetNode.size;
    const WH = W * H;
    const [pX, pY, pZ] = targetNode.pivot;
    const baseQuat = group ? group.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const fallbackPos = new THREE.Vector3(...targetNode.position);
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const maxCount = selMesh.instanceMatrix.count;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let count = 0;

    for (let i = 0; i < selection.indices.length; i++) {
      const idx = selection.indices[i];
      if (idx < 0 || idx >= targetNode.voxels.length || targetNode.voxels[idx] === 0) continue;
      const z = Math.floor(idx / WH);
      const rem = idx - z * WH;
      const y = Math.floor(rem / W);
      const x = rem - y * W;

      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;

      if (count < maxCount) {
        pos.set(x - pX + 0.5, y - pY + 0.5, z - pZ + 0.5);
        if (group) pos.applyMatrix4(group.matrixWorld);
        else pos.add(fallbackPos);
        mat4.compose(pos, baseQuat, scaleOne);
        selMesh.setMatrixAt(count, mat4);
        count++;
      }
    }

    if (count === 0) {
      selMesh.visible = false;
      selMesh.count = 0;
      selBounds.visible = false;
      return;
    }

    selMesh.count = count;
    selMesh.instanceMatrix.needsUpdate = true;
    selMesh.visible = true;

    const spanX = maxX - minX + 1;
    const spanY = maxY - minY + 1;
    const spanZ = maxZ - minZ + 1;
    const centerLocal = new THREE.Vector3(
      (minX + maxX + 1) * 0.5 - pX,
      (minY + maxY + 1) * 0.5 - pY,
      (minZ + maxZ + 1) * 0.5 - pZ
    );
    if (group) centerLocal.applyMatrix4(group.matrixWorld);
    else centerLocal.add(fallbackPos);

    selBounds.position.copy(centerLocal);
    selBounds.quaternion.copy(baseQuat);
    selBounds.scale.set(spanX + 0.08, spanY + 0.08, spanZ + 0.08);
    selBounds.visible = true;
  }, [selection, nodes, persona, isPlayMode]);

  const activeAspectRatio = renderSettings.aspectRatio || 'free';
  const exportDims = getRenderExportDimensions(
    activeAspectRatio,
    renderSettings.resolutionPreset || '1080p'
  );
  const hasAnyKeyframes = nodes.some(n => n.keyframes && n.keyframes.length > 0);
  const activeRenderEngine = renderSettings.renderEngine || 'pathtracer';

  return (
    <div
      ref={outerStageRef}
      className="relative w-full h-full flex items-center justify-center overflow-hidden select-none"
      onDragOver={(e) => {
        if (persona === 'render') {
          e.preventDefault();
          setIsDraggingImageDrop(true);
        }
      }}
      onDragLeave={() => setIsDraggingImageDrop(false)}
      onDrop={(e) => {
        if (persona !== 'render') return;
        e.preventDefault();
        setIsDraggingImageDrop(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/') && onUpdateRenderSettings) {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const url = ev.target?.result as string;
            if (url) {
              onUpdateRenderSettings({ backdropMode: 'image', backdropImage: url });
              sounds.playClick();
            }
          };
          reader.readAsDataURL(file);
        }
      }}
    >
      <div
        ref={containerRef}
        className={`relative w-full h-full overflow-hidden outline-none ${
          isPlayMode
            ? isPointerLocked
              ? 'cursor-none'
              : 'cursor-grab active:cursor-grabbing'
            : isPickingColor
              ? 'cursor-crosshair'
              : persona === 'render'
                ? 'cursor-grab active:cursor-grabbing'
                : 'cursor-crosshair'
        }`}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* Active Color Pipette Banner & Live Cursor Swatch Loupe */}
      {isPickingColor && !isPlayMode && !isShowcaseMode && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 flex items-center space-x-2 bg-[#12151b]/95 border border-[#4da3ff] px-3 py-1 text-[11px] text-zinc-100 shadow-lg select-none pointer-events-auto">
          <Pipette className="w-3.5 h-3.5 text-[#4da3ff] shrink-0" />
          <span>Click any voxel on the model to pick its color</span>
          <button
            type="button"
            onClick={() => {
              onTogglePickColor?.(false);
              sounds.playClick();
            }}
            className="ml-1 px-1.5 py-0.5 bg-[#1e232d] hover:bg-[#2a3140] border border-[#3a4252] text-[10px] text-zinc-300 hover:text-white transition cursor-pointer"
          >
            Esc
          </button>
        </div>
      )}
      <div
        ref={pipetteTipRef}
        className="pointer-events-none absolute top-0 left-0 z-30 items-center space-x-2 bg-[#12151b]/95 border border-[#4da3ff]/80 px-2 py-1 shadow-xl select-none will-change-transform"
        style={{ display: 'none' }}
      >
        <div
          ref={pipetteSwatchRef}
          className="w-5 h-5 border border-white/30 shrink-0"
        />
        <div className="flex flex-col leading-tight">
          <span ref={pipetteHexRef} className="font-mono text-[11px] font-semibold text-zinc-100" />
          <span ref={pipetteMetaRef} className="font-mono text-[9px] text-zinc-400" />
        </div>
      </div>

      {/* Interactive Renderer & Showcase Focus / Tilt-Shift ("X" Target & Live Sharp-Zone Guide) */}
      {(persona === 'render' || isShowcaseMode) &&
        !isPlayMode &&
        ((renderSettings.focusMode || 'off') !== 'off' || isPickingFocus) &&
        (() => {
          const activeFMode = renderSettings.focusMode || 'off';
          const fp = renderSettings.focusPoint || [0.5, 0.5];
          const w = viewportPxSize.w;
          const h = viewportPxSize.h;
          const cx = fp[0] * w;
          const cy = fp[1] * h;
          const fSize = Math.max(0.02, Math.min(0.85, renderSettings.focusSize ?? 0.18));
          const fFeather = Math.max(0.02, Math.min(0.85, renderSettings.focusFeather ?? 0.22));
          const fAspect = Math.max(0.3, Math.min(3.0, renderSettings.focusAspect ?? 1.35));
          const fAngle = renderSettings.focusAngle ?? 0;
          const showGuide = renderSettings.focusShowGuide !== false || isPickingFocus;
          const diag = Math.hypot(w, h) + 64;

          const updateFocusFromClient = (clientX: number, clientY: number) => {
            const rect = containerRef.current?.getBoundingClientRect();
            if (!rect || rect.width <= 0 || rect.height <= 0) return;
            const nx = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
            const ny = Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height));
            onUpdateRenderSettings?.({
              focusPoint: [nx, ny],
              ...(activeFMode === 'off' ? { focusMode: 'circle', focusShowGuide: true } : {}),
            });
          };

          return (
            <>
              {/* One-click Focus X placement capture layer */}
              {isPickingFocus && (
                <div
                  className="absolute inset-0 z-15 cursor-crosshair"
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    e.preventDefault();
                    updateFocusFromClient(e.clientX, e.clientY);
                    onTogglePickFocus?.(false);
                    sounds.playClick();
                  }}
                >
                  <div className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 flex items-center space-x-2 bg-[#12151b]/95 border border-[#4da3ff] px-3 py-1 text-[11px] text-zinc-100 shadow-lg select-none">
                    <Crosshair className="w-3.5 h-3.5 text-[#4da3ff]" />
                    <span>Click anywhere on the model to place Focus X · Esc to cancel</span>
                  </div>
                </div>
              )}

              {/* Dashed Sharp-Zone SVG Guide + Draggable "X" Handle */}
              {showGuide && activeFMode !== 'off' && (
                <svg
                  className="pointer-events-none absolute inset-0 w-full h-full z-15 select-none overflow-visible"
                  viewBox={`0 0 ${w} ${h}`}
                  preserveAspectRatio="none"
                >
                  {activeFMode === 'circle' && (
                    <g>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={fSize * h}
                        fill="none"
                        stroke="#090b10"
                        strokeOpacity="0.6"
                        strokeWidth="2.5"
                        strokeDasharray="6 5"
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={fSize * h}
                        fill="none"
                        stroke="#4da3ff"
                        strokeOpacity="0.9"
                        strokeWidth="1.25"
                        strokeDasharray="6 5"
                      />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={(fSize + fFeather) * h}
                        fill="none"
                        stroke="#ffffff"
                        strokeOpacity="0.26"
                        strokeWidth="1"
                        strokeDasharray="3 5"
                      />
                    </g>
                  )}

                  {activeFMode === 'box' && (() => {
                    const hw = fSize * fAspect * h;
                    const hh = fSize * h;
                    const fPx = fFeather * h;
                    return (
                      <g transform={`rotate(${fAngle} ${cx} ${cy})`}>
                        <rect
                          x={cx - hw}
                          y={cy - hh}
                          width={hw * 2}
                          height={hh * 2}
                          fill="none"
                          stroke="#090b10"
                          strokeOpacity="0.6"
                          strokeWidth="2.5"
                          strokeDasharray="6 5"
                        />
                        <rect
                          x={cx - hw}
                          y={cy - hh}
                          width={hw * 2}
                          height={hh * 2}
                          fill="none"
                          stroke="#4da3ff"
                          strokeOpacity="0.9"
                          strokeWidth="1.25"
                          strokeDasharray="6 5"
                        />
                        <rect
                          x={cx - hw - fPx}
                          y={cy - hh - fPx}
                          width={(hw + fPx) * 2}
                          height={(hh + fPx) * 2}
                          rx={fPx}
                          ry={fPx}
                          fill="none"
                          stroke="#ffffff"
                          strokeOpacity="0.26"
                          strokeWidth="1"
                          strokeDasharray="3 5"
                        />
                      </g>
                    );
                  })()}

                  {activeFMode === 'tiltshift' && (() => {
                    const bandHalf = fSize * 0.55 * h;
                    const bandOuter = (fSize * 0.55 + fFeather) * h;
                    return (
                      <g transform={`rotate(${fAngle} ${cx} ${cy})`}>
                        <line
                          x1={cx - diag}
                          y1={cy - bandHalf}
                          x2={cx + diag}
                          y2={cy - bandHalf}
                          stroke="#090b10"
                          strokeOpacity="0.6"
                          strokeWidth="2.5"
                          strokeDasharray="7 5"
                        />
                        <line
                          x1={cx - diag}
                          y1={cy - bandHalf}
                          x2={cx + diag}
                          y2={cy - bandHalf}
                          stroke="#4da3ff"
                          strokeOpacity="0.92"
                          strokeWidth="1.25"
                          strokeDasharray="7 5"
                        />
                        <line
                          x1={cx - diag}
                          y1={cy + bandHalf}
                          x2={cx + diag}
                          y2={cy + bandHalf}
                          stroke="#090b10"
                          strokeOpacity="0.6"
                          strokeWidth="2.5"
                          strokeDasharray="7 5"
                        />
                        <line
                          x1={cx - diag}
                          y1={cy + bandHalf}
                          x2={cx + diag}
                          y2={cy + bandHalf}
                          stroke="#4da3ff"
                          strokeOpacity="0.92"
                          strokeWidth="1.25"
                          strokeDasharray="7 5"
                        />
                        <line
                          x1={cx - diag}
                          y1={cy - bandOuter}
                          x2={cx + diag}
                          y2={cy - bandOuter}
                          stroke="#ffffff"
                          strokeOpacity="0.28"
                          strokeWidth="1"
                          strokeDasharray="3 5"
                        />
                        <line
                          x1={cx - diag}
                          y1={cy + bandOuter}
                          x2={cx + diag}
                          y2={cy + bandOuter}
                          stroke="#ffffff"
                          strokeOpacity="0.28"
                          strokeWidth="1"
                          strokeDasharray="3 5"
                        />
                      </g>
                    );
                  })()}

                  {/* Interactive Draggable "X" Target Handle */}
                  <g
                    className={`pointer-events-auto ${isDraggingFocusX ? 'cursor-grabbing' : 'cursor-grab'}`}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      e.preventDefault();
                      (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
                      setIsDraggingFocusX(true);
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingFocusX) return;
                      e.stopPropagation();
                      updateFocusFromClient(e.clientX, e.clientY);
                    }}
                    onPointerUp={(e) => {
                      if (!isDraggingFocusX) return;
                      e.stopPropagation();
                      if ((e.currentTarget as SVGGElement).hasPointerCapture(e.pointerId)) {
                        (e.currentTarget as SVGGElement).releasePointerCapture(e.pointerId);
                      }
                      setIsDraggingFocusX(false);
                    }}
                    onPointerCancel={() => setIsDraggingFocusX(false)}
                  >
                    <circle cx={cx} cy={cy} r={20} fill="transparent" />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={13}
                      fill="#090b10"
                      fillOpacity={isDraggingFocusX ? '0.78' : '0.52'}
                      stroke={isDraggingFocusX ? '#ffffff' : '#4da3ff'}
                      strokeWidth="1.4"
                    />
                    {/* Crisp "X" Crosshair Mark */}
                    <line x1={cx - 7} y1={cy - 7} x2={cx + 7} y2={cy + 7} stroke="#090b10" strokeWidth="3.4" strokeLinecap="square" />
                    <line x1={cx + 7} y1={cy - 7} x2={cx - 7} y2={cy + 7} stroke="#090b10" strokeWidth="3.4" strokeLinecap="square" />
                    <line x1={cx - 7} y1={cy - 7} x2={cx + 7} y2={cy + 7} stroke={isDraggingFocusX ? '#7ec0ff' : '#ffffff'} strokeWidth="1.8" strokeLinecap="square" />
                    <line x1={cx + 7} y1={cy - 7} x2={cx - 7} y2={cy + 7} stroke={isDraggingFocusX ? '#7ec0ff' : '#ffffff'} strokeWidth="1.8" strokeLinecap="square" />
                  </g>
                </svg>
              )}
            </>
          );
        })()}

      {/* Non-destructive Safe-Frame Guide & WYSIWYG Logo Overlay (keeps 1:1 viewport intact!) */}
      {persona === 'render' && (
        <div
          className="pointer-events-none absolute inset-y-0 z-10 flex items-center justify-center overflow-hidden"
          style={{ left: `${leftInsetPx}px`, right: `${rightInsetPx}px` }}
        >
          {activeAspectRatio === 'free' ? (
            <div className="relative w-full h-full">
              {turntableConfig?.logoDataUrl && (
                <img
                  src={turntableConfig.logoDataUrl}
                  alt="Video Watermark Preview"
                  draggable={false}
                  className={`pointer-events-none absolute z-20 object-contain max-h-[35%] select-none ${
                    turntableConfig.logoPosition === 'top-left'
                      ? 'top-12 left-4'
                      : turntableConfig.logoPosition === 'top-right'
                        ? 'top-12 right-4'
                        : turntableConfig.logoPosition === 'bottom-left'
                          ? 'bottom-4 left-4'
                          : 'bottom-9 right-4'
                  }`}
                  style={{
                    width: `${Math.round((turntableConfig.logoScale ?? 0.14) * 100)}%`,
                    opacity: turntableConfig.logoOpacity ?? 0.85,
                  }}
                />
              )}
              <div className="absolute bottom-2.5 right-3 z-10 font-mono text-[10px] text-zinc-300/80 bg-black/55 px-1.5 py-0.5 border border-white/10">
                FREE · {exportDims.width}×{exportDims.height}
              </div>
            </div>
          ) : (
            <div className="w-full h-full p-6 flex items-center justify-center">
              <div
                className="relative max-w-full max-h-full border border-white/30 shadow-[0_0_0_9999px_rgba(9,10,13,0.52)]"
                style={{
                  aspectRatio:
                    activeAspectRatio === '16:9'
                      ? '16 / 9'
                      : activeAspectRatio === '9:16'
                        ? '9 / 16'
                        : '1 / 1',
                  width:
                    activeAspectRatio === '16:9'
                      ? 'min(100%, calc((100vh - 96px) * 16 / 9))'
                      : activeAspectRatio === '9:16'
                        ? 'min(100%, calc((100vh - 96px) * 9 / 16))'
                        : 'min(100%, calc(100vh - 96px))',
                }}
              >
                {turntableConfig?.logoDataUrl && (
                  <img
                    src={turntableConfig.logoDataUrl}
                    alt="Video Watermark Preview"
                    draggable={false}
                    className={`pointer-events-none absolute z-20 object-contain max-h-[35%] select-none ${
                      turntableConfig.logoPosition === 'top-left'
                        ? 'top-3 left-3'
                        : turntableConfig.logoPosition === 'top-right'
                          ? 'top-3 right-3'
                          : turntableConfig.logoPosition === 'bottom-left'
                            ? 'bottom-3 left-3'
                            : 'bottom-3 right-3'
                    }`}
                    style={{
                      width: `${Math.round((turntableConfig.logoScale ?? 0.14) * 100)}%`,
                      opacity: turntableConfig.logoOpacity ?? 0.85,
                    }}
                  />
                )}
                <div className="absolute bottom-2 right-2.5 z-10 font-mono text-[10px] text-zinc-300/85 bg-black/60 px-1.5 py-0.5 border border-white/10">
                  {activeAspectRatio} · {exportDims.width}×{exportDims.height}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {isDraggingImageDrop && persona === 'render' && (
        <div className="absolute inset-4 z-30 border-2 border-dashed border-[#4da3ff] bg-black/60 flex items-center justify-center pointer-events-none">
          <span className="text-xs font-mono text-zinc-100 bg-[#181a1f] px-3 py-1.5 border border-[#4da3ff]">
            Drop image to set Render Backdrop
          </span>
        </div>
      )}

      {/* MagicaVoxel-style Interactive Box / Rectangle & Sphere / Circle Live Dimension HUD */}
      {shapeDragHud && persona === 'edit' && !isPlayMode && !isShowcaseMode && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-2.5 bg-[#12151b] border px-3 py-1.5 shadow-xl select-none"
          style={{ borderColor: shapeDragHud.carve ? '#ef4444' : '#4da3ff' }}
        >
          <span
            className="font-mono text-[11px] font-semibold tracking-wide"
            style={{ color: shapeDragHud.carve ? '#f87171' : '#e5e7eb' }}
          >
            {shapeDragHud.label}
          </span>
          <span className="w-px h-3 bg-[#2c3240]" />
          <span className="text-[10px] text-zinc-400">
            {shapeDragHud.hint}
          </span>
        </div>
      )}

      {/* DIR-1: Live Fade-to-Black Director Transition Overlay */}
      <div
        ref={directorFadeOverlayRef}
        className="absolute inset-0 bg-black pointer-events-none z-20"
        style={{ opacity: 0 }}
      />

      {/* CAM-1 + DIR-1: Live Camera View / Director Preview Indicator Banner */}
      {isCameraPreview && (cameraPath || director?.enabled) && !isPlayMode && (() => {
        const dirLive = director?.enabled ? evaluateDirectorFrame(director, cameraTime) : null;
        const totalDur = dirLive && director ? director.duration : (cameraPath?.duration ?? 6);
        return (
          <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-2.5 bg-[#12151b]/95 border border-[#4da3ff]/70 px-3 py-1 text-[11px] text-zinc-100 select-none shadow-lg">
            {dirLive?.activeCamera ? (
              <span
                className="w-2 h-2 shrink-0"
                style={{ backgroundColor: dirLive.activeCamera.color }}
              />
            ) : (
              <Camera className="w-3.5 h-3.5 text-[#4da3ff]" />
            )}
            <span className="font-semibold tracking-wide">
              {dirLive?.activeCamera ? dirLive.activeCamera.name : 'Camera View'}
            </span>
            {dirLive && Math.abs(dirLive.currentSpeed - 1) > 0.04 && (
              <span className="font-mono tabular-nums text-[10px] text-emerald-300">
                {dirLive.currentSpeed.toFixed(2)}×
              </span>
            )}
            <span className="text-zinc-500">·</span>
            <span className="font-mono tabular-nums text-[#4da3ff]">
              {cameraTime.toFixed(2)}s / {totalDur.toFixed(1)}s
            </span>
            {onExitCameraPreview && (
              <button
                type="button"
                onClick={() => {
                  onExitCameraPreview();
                  sounds.playClick();
                }}
                className="ml-1 px-2 py-0.5 bg-[#1f2633] hover:bg-[#253244] border border-[#3b5272] text-[10px] font-medium text-white transition cursor-pointer"
              >
                Exit
              </button>
            )}
          </div>
        );
      })()}

      {/* Top-Left Viewport Toolbar (flush to top edge) */}
      <div
        className="absolute top-2.5 left-3 z-20 pointer-events-none select-none flex flex-col gap-1.5 transition-transform duration-[480ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] will-change-transform"
        style={{ transform: `translate3d(${leftInsetPx}px, 0, 0)` }}
      >
        {isShowcaseMode ? null : persona === 'render' ? (
          <div className="pointer-events-auto flex items-center space-x-2">
            {onUpdateRenderSettings && (
              <div className="flex items-center bg-[#181a1f] border border-[#2a2e36]">
                <button
                  onClick={() => {
                    onUpdateRenderSettings({ renderEngine: 'pathtracer' });
                    sounds.playClick();
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono flex items-center space-x-1 transition border-r border-[#2a2e36] ${
                    activeRenderEngine === 'pathtracer'
                      ? 'bg-[#253244] text-white font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                  title="MagicaVoxel-style GPU GI Path Tracer (Soft Shadows, Bounce Light, Reflections)"
                >
                  <Sparkles className="w-2.5 h-2.5 text-[#4da3ff]" />
                  <span>GI</span>
                </button>
                <button
                  onClick={() => {
                    onUpdateRenderSettings({ renderEngine: 'pbr' });
                    sounds.playClick();
                  }}
                  className={`px-2 py-0.5 text-[10px] font-mono transition ${
                    activeRenderEngine === 'pbr'
                      ? 'bg-[#253244] text-white font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                  title="Realtime PBR Rasterizer"
                >
                  PBR
                </button>
              </div>
            )}
            {hasAnyKeyframes && onTogglePlay && (
              <button
                onClick={() => {
                  onTogglePlay();
                  sounds.playClick();
                }}
                className={`px-2 py-0.5 border text-[10px] font-medium flex items-center space-x-1 transition ${
                  isPlaying
                    ? 'bg-[#253244] border-[#4da3ff] text-white'
                    : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
                }`}
                title={isPlaying ? 'Pause Animation' : 'Play Animation in Render'}
              >
                {isPlaying ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
            )}
            <button
              onClick={() => fitCameraToNodes(nodesRef.current)}
              className="px-2 py-0.5 bg-[#181a1f] border border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e] text-[10px] font-medium transition"
              title="Frame Camera to Scene (F)"
            >
              Frame (F)
            </button>
            {onUpdateRenderSettings && (() => {
              const fMode = renderSettings.focusMode || 'off';
              if (fMode === 'off') {
                return (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateRenderSettings({ focusMode: 'circle', focusShowGuide: true });
                      onTogglePickFocus?.(true);
                      sounds.playClick();
                    }}
                    className="px-2 py-0.5 bg-[#181a1f] border border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#4da3ff] text-[10px] font-medium flex items-center space-x-1 transition"
                    title="Enable Focus / Tilt-Shift and click anywhere to place the X target"
                  >
                    <Crosshair className="w-2.5 h-2.5 text-[#4da3ff]" />
                    <span>Focus X</span>
                  </button>
                );
              }
              const nextMode = fMode === 'circle' ? 'box' : fMode === 'box' ? 'tiltshift' : 'circle';
              const modeLabel = fMode === 'circle' ? 'Circle' : fMode === 'box' ? 'Box' : 'Tilt';
              return (
                <div className="flex items-center bg-[#181a1f] border border-[#4da3ff]/70">
                  <button
                    type="button"
                    onClick={() => {
                      onTogglePickFocus?.(!isPickingFocus);
                      sounds.playClick();
                    }}
                    className={`px-1.5 py-0.5 text-[10px] font-medium flex items-center space-x-1 transition border-r border-[#2a2e36] ${
                      isPickingFocus
                        ? 'bg-[#4da3ff] text-[#090b10] font-semibold'
                        : 'bg-[#253244] text-white hover:bg-[#2c3d54]'
                    }`}
                    title="Click anywhere in viewport to place Focus X target"
                  >
                    <Crosshair className="w-2.5 h-2.5" />
                    <span>{isPickingFocus ? 'Click View' : 'Set X'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateRenderSettings({ focusMode: nextMode });
                      sounds.playTick();
                    }}
                    className="px-1.5 py-0.5 text-[10px] font-mono text-[#7ec0ff] hover:bg-[#22262e] border-r border-[#2a2e36] transition"
                    title="Cycle Focus shape: Circle → Box → Tilt-Shift"
                  >
                    {modeLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateRenderSettings({ focusShowGuide: renderSettings.focusShowGuide === false });
                      sounds.playTick();
                    }}
                    className={`px-1.5 py-0.5 border-r border-[#2a2e36] transition ${
                      renderSettings.focusShowGuide !== false
                        ? 'text-[#7ec0ff] hover:text-white'
                        : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                    title="Toggle Focus X guide overlay"
                  >
                    {renderSettings.focusShowGuide !== false ? (
                      <Eye className="w-2.5 h-2.5" />
                    ) : (
                      <EyeOff className="w-2.5 h-2.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateRenderSettings({ focusMode: 'off' });
                      onTogglePickFocus?.(false);
                      sounds.playClick();
                    }}
                    className="px-1 py-0.5 text-zinc-400 hover:text-white hover:bg-[#22262e] transition"
                    title="Disable Focus / Tilt-Shift"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })()}
            {onUpdateRenderSettings && (
              <div className="flex items-center bg-[#181a1f] border border-[#2a2e36]">
                {(
                  [
                    { id: 'perspective', label: 'PERSP', title: 'Perspective Camera (O to toggle)' },
                    { id: 'orthographic', label: 'ORTHO', title: 'Orthographic Blueprint Camera — click again to snap straight-on (O to toggle)' },
                    { id: 'isometric', label: 'ISO', title: 'True Locked Isometric (45° / 35.26°) — click again to rotate 90°' },
                  ] as const
                ).map((item, idx) => {
                  const activeProj = renderSettings.cameraProjection || 'perspective';
                  const isActive = activeProj === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (item.id === 'isometric' && activeProj === 'isometric') {
                          switchCameraProjection('isometric', true, { cycleIsoCorner: true });
                        } else if (item.id === 'orthographic' && activeProj === 'orthographic') {
                          switchCameraProjection('orthographic', false, { snapOrthoCardinal: true });
                        } else {
                          onUpdateRenderSettings({ cameraProjection: item.id });
                        }
                        sounds.playTick();
                      }}
                      className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold transition ${
                        idx > 0 ? 'border-l border-[#2a2e36]' : ''
                      } ${
                        isActive
                          ? 'bg-[#253244] text-[#4da3ff]'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#22262e]'
                      }`}
                      title={item.title}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
            {(() => {
              const selFx = selectedEmitterId
                ? particleEmitters.find((e) => e.id === selectedEmitterId)
                : null;
              if (!selFx) return null;
              return (
                <div className="flex items-center bg-[#181a1f] border border-amber-500/70">
                  <span className="flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium text-amber-300 border-r border-[#2a2e36] max-w-[110px] truncate">
                    <Flame className="w-3 h-3 shrink-0" />
                    <span className="truncate">{selFx.name}</span>
                  </span>
                  <button
                    onClick={() => {
                      onChangeParticleGizmoMode?.('translate');
                      sounds.playClick();
                    }}
                    className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                      particleGizmoMode === 'translate'
                        ? 'bg-amber-950/80 text-amber-200'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                    title="Move Particle Emitter (J)"
                  >
                    <Move className="w-3 h-3" />
                    <span>Move</span>
                  </button>
                  <button
                    onClick={() => {
                      onChangeParticleGizmoMode?.('rotate');
                      sounds.playClick();
                    }}
                    className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                      particleGizmoMode === 'rotate'
                        ? 'bg-amber-950/80 text-amber-200'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                    title="Rotate Particle Emitter (K)"
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>Rotate</span>
                  </button>
                  <button
                    onClick={() => {
                      onChangeParticleGizmoMode?.('scale');
                      sounds.playClick();
                    }}
                    className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                      particleGizmoMode === 'scale'
                        ? 'bg-amber-950/80 text-amber-200'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                    title="Scale Particle Emitter (N)"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>Scale</span>
                  </button>
                  <button
                    onClick={() => {
                      onSelectEmitter?.(null);
                      sounds.playClick();
                    }}
                    className="px-1.5 py-0.5 text-zinc-400 hover:text-white transition"
                    title="Deselect Particle Emitter (Esc)"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })()}
          </div>
        ) : (
          !isPlayMode && (
            <div className="pointer-events-auto flex items-center flex-wrap gap-1.5">
              {(() => {
                const selFx = selectedEmitterId
                  ? particleEmitters.find((e) => e.id === selectedEmitterId)
                  : null;
                if (selFx) {
                  return (
                    <div className="flex items-center bg-[#181a1f] border border-amber-500/70">
                      <span className="flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium text-amber-300 border-r border-[#2a2e36] max-w-[110px] truncate">
                        <Flame className="w-3 h-3 shrink-0" />
                        <span className="truncate">{selFx.name}</span>
                      </span>
                      <button
                        onClick={() => {
                          onChangeParticleGizmoMode?.('translate');
                          sounds.playClick();
                        }}
                        className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                          particleGizmoMode === 'translate'
                            ? 'bg-amber-950/80 text-amber-200'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                        title="Move Particle Emitter (J)"
                      >
                        <Move className="w-3 h-3" />
                        <span>Move</span>
                      </button>
                      <button
                        onClick={() => {
                          onChangeParticleGizmoMode?.('rotate');
                          sounds.playClick();
                        }}
                        className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                          particleGizmoMode === 'rotate'
                            ? 'bg-amber-950/80 text-amber-200'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                        title="Rotate Particle Emitter (K)"
                      >
                        <RotateCw className="w-3 h-3" />
                        <span>Rotate</span>
                      </button>
                      <button
                        onClick={() => {
                          onChangeParticleGizmoMode?.('scale');
                          sounds.playClick();
                        }}
                        className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                          particleGizmoMode === 'scale'
                            ? 'bg-amber-950/80 text-amber-200'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                        title="Scale Particle Emitter (N)"
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>Scale</span>
                      </button>
                      <button
                        onClick={() => {
                          onSelectEmitter?.(null);
                          sounds.playClick();
                        }}
                        className="px-1.5 py-0.5 text-zinc-400 hover:text-white transition"
                        title="Deselect Particle Emitter (Esc)"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                }
                if (isolatedNodeId) return null;
                return (
                <div className="flex items-center bg-[#181a1f] border border-[#2a2e36]">
                  <button
                    onClick={() => {
                      setGizmoMode('translate');
                      setShowGizmo(true);
                      sounds.playClick();
                    }}
                    className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                      showGizmo && gizmoMode === 'translate'
                        ? 'bg-[#253244] text-[#4da3ff]'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                    title="Move Rig Gizmo (J)"
                  >
                    <Move className="w-3 h-3" />
                    <span>Move</span>
                  </button>
                  <button
                    onClick={() => {
                      setGizmoMode('rotate');
                      setShowGizmo(true);
                      sounds.playClick();
                    }}
                    className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                      showGizmo && gizmoMode === 'rotate'
                        ? 'bg-[#253244] text-[#4da3ff]'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                    title="Rotate Rig Gizmo (K)"
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>Rotate</span>
                  </button>
                  <button
                    onClick={() => {
                      setGizmoMode('pivot');
                      setShowGizmo(true);
                      sounds.playClick();
                    }}
                    className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] transition ${
                      showGizmo && gizmoMode === 'pivot'
                        ? 'bg-[#253244] text-amber-300'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                    title="Edit 3D Pivot Point (P) — drags pivot while keeping mesh stationary"
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>Pivot</span>
                  </button>
                  {onAutoPivotToOrigin && currentActiveNode && (
                    <button
                      onClick={() => onAutoPivotToOrigin(currentActiveNode.id, 'center')}
                      className="flex items-center space-x-1 px-1.5 py-0.5 text-[10px] font-medium border-r border-[#2a2e36] text-amber-300/90 hover:text-amber-200 hover:bg-[#2a2417] transition"
                      title="Auto Pivot → Exact 3D Center of Part (keeps voxels, children & animations stationary)"
                    >
                      <span>Auto</span>
                    </button>
                  )}
                  {persona === 'animate' && (
                    <button
                      onClick={() => {
                        setGizmoSpace(s => (s === 'local' ? 'world' : 'local'));
                        sounds.playClick();
                      }}
                      className="px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 hover:text-zinc-100 border-r border-[#2a2e36] transition"
                      title={gizmoSpace === 'local' ? 'Local Rig Axes (Click for World)' : 'World Axes (Click for Local)'}
                    >
                      {gizmoSpace === 'local' ? 'Local' : 'World'}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setShowGizmo(prev => !prev);
                      sounds.playClick();
                    }}
                    className={`px-1.5 py-0.5 transition ${
                      showGizmo ? 'text-zinc-400 hover:text-zinc-100' : 'text-zinc-600 hover:text-zinc-300'
                    }`}
                    title={showGizmo ? 'Hide Gizmo (N)' : 'Show Gizmo (N)'}
                  >
                    {showGizmo ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                </div>
                );
              })()}

              {onFitPartBounds && currentActiveNode && !currentActiveNode.isController && activeTrimMeta && (
                <button
                  onClick={() => onFitPartBounds(currentActiveNode.id)}
                  className={`flex items-center space-x-1 px-2 py-0.5 border text-[10px] font-medium transition ${
                    activeTrimMeta.hasPadding
                      ? 'bg-[#1c2838] border-[#4da3ff]/80 text-[#4da3ff] hover:bg-[#25354a]'
                      : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
                  }`}
                  title={
                    activeTrimMeta.hasPadding
                      ? `Fit Part Bounds (${activeTrimMeta.gridLabel} → ${activeTrimMeta.occLabel}) — removes empty air & snaps out-of-bounds pivot while keeping voxels locked`
                      : `Part Bounds Already Tight (${activeTrimMeta.occLabel})`
                  }
                >
                  <Crop className="w-3 h-3" />
                  <span>Fit Bounds</span>
                </button>
              )}

              <button
                onClick={() => fitCameraToNodes(nodesRef.current)}
                className="px-2 py-0.5 bg-[#181a1f] border border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e] text-[10px] font-medium transition"
                title="Frame Camera to Scene (F)"
              >
                Frame (F)
              </button>

              {onUpdateRenderSettings && (() => {
                const scaleCfg = getUnitScaleConfig(renderSettings.unitScale);
                return (
                  <button
                    onClick={() => {
                      onUpdateRenderSettings({ showScaleRuler: !renderSettings.showScaleRuler });
                      sounds.playClick();
                    }}
                    className={`flex items-center justify-center px-1.5 py-1 transition border ${
                      renderSettings.showScaleRuler
                        ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                        : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
                    }`}
                    title={`Toggle 3D Scale Ruler — W × H × D (${scaleCfg.label})`}
                    aria-label="Toggle 3D Scale Ruler (Width, Height, Depth)"
                  >
                    <Ruler className="w-3 h-3" />
                  </button>
                );
              })()}

              {onToggleIsolateNode && isolatedNodeId && (
                <button
                  onClick={() => onToggleIsolateNode(isolatedNodeId)}
                  className="flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium transition border bg-amber-950/90 border-amber-500/80 text-amber-300 hover:bg-amber-900/90"
                  title="Exit Solo Mode (Esc or I)"
                >
                  <X className="w-3 h-3 text-amber-400" />
                  <span>Exit Solo (Esc)</span>
                </button>
              )}

              {(persona === 'edit' || persona === 'paint') && onToggleMirror && (
                <div className="flex items-center bg-[#181a1f] border border-[#2a2e36] px-1.5 py-0.5 space-x-1">
                  <FlipHorizontal2 className="w-3 h-3 text-zinc-500 mr-0.5" />
                  {(['x', 'y', 'z'] as const).map(axis => {
                    const active = axis === 'x' ? mirrorX : axis === 'y' ? mirrorY : mirrorZ;
                    return (
                      <button
                        key={axis}
                        onClick={() => onToggleMirror(axis)}
                        className={`px-1.5 py-0 text-[10px] font-mono font-semibold transition border ${
                          active
                            ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff]'
                            : 'border-transparent text-zinc-500 hover:text-zinc-200'
                        }`}
                        title={`Mirror ${axis.toUpperCase()} Axis`}
                      >
                        {axis.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Camera Projection Bar (PERSP / ORTHO / ISO) right beside Mirror */}
              {onUpdateRenderSettings && (
                <div className="flex items-center bg-[#181a1f] border border-[#2a2e36]">
                  {(
                    [
                      { id: 'perspective', label: 'PERSP', title: 'Perspective Camera (O to toggle)' },
                      { id: 'orthographic', label: 'ORTHO', title: 'Orthographic Blueprint Camera — click again to snap straight-on (O to toggle)' },
                      { id: 'isometric', label: 'ISO', title: 'True Locked Isometric (45° / 35.26°) — click again to rotate 90°' },
                    ] as const
                  ).map((item, idx) => {
                    const activeProj = renderSettings.cameraProjection || 'perspective';
                    const isActive = activeProj === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          if (item.id === 'isometric' && activeProj === 'isometric') {
                            switchCameraProjection('isometric', true, { cycleIsoCorner: true });
                          } else if (item.id === 'orthographic' && activeProj === 'orthographic') {
                            switchCameraProjection('orthographic', false, { snapOrthoCardinal: true });
                          } else {
                            onUpdateRenderSettings({ cameraProjection: item.id });
                          }
                          sounds.playTick();
                        }}
                        className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold transition ${
                          idx > 0 ? 'border-l border-[#2a2e36]' : ''
                        } ${
                          isActive
                            ? 'bg-[#253244] text-[#4da3ff]'
                            : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#22262e]'
                        }`}
                        title={item.title}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )
        )}
      </div>

      {/* Top-Right 3D Interactive ViewCube */}
      {!isPlayMode && !isShowcaseMode && (
        <div
          className="absolute top-0 right-0 z-10 pointer-events-none transition-transform duration-[480ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] will-change-transform"
          style={{ transform: `translate3d(-${rightInsetPx}px, 0, 0)` }}
        >
          <ViewCube
            ref={viewCubeRef}
            onSnapView={snapCameraToView}
            onRotateCamera={rotateCameraAroundTarget}
            onOrbitDrag={orbitCameraByDrag}
            onOrbitDragStateChange={handleViewCubeDragStateChange}
          />
        </div>
      )}

      {/* Bottom-Left Compact VOX / XYZ / Gizmo Readout */}
      {!isPlayMode && !isShowcaseMode && persona !== 'render' && (
        <div
          className="absolute bottom-3 left-0 z-10 pointer-events-none transition-transform duration-[480ms] ease-[cubic-bezier(0.34,1.35,0.64,1)] will-change-transform"
          style={{ transform: `translate3d(${leftInsetPx + 12}px, 0, 0)` }}
        >
          <div className="flex flex-col items-start space-y-0.5 text-[11px] font-mono tabular-nums text-zinc-400 whitespace-nowrap select-none">
            <span
              ref={gizmoReadoutWrapRef}
              className="items-center text-[10px]"
              style={{ display: 'none' }}
            >
              <span ref={gizmoReadoutTextRef} className="text-amber-300 font-semibold" />
            </span>
            <span
              ref={coordDisplayWrapRef}
              className="items-center space-x-1 text-[10px]"
              style={{ display: 'none' }}
            >
              <span className="text-zinc-500">XYZ</span>
              <span ref={coordDisplayTextRef} className="text-[#4da3ff] font-semibold" />
            </span>
            <div className="flex items-center space-x-2">
              {stats && (
                <span>
                  <span className="text-zinc-500">VOX</span>{' '}
                  <span className="text-zinc-100 font-semibold">{stats.voxels.toLocaleString()}</span>
                </span>
              )}
              {isolatedNodeId && (
                <span className="text-amber-400 font-semibold">[SOLO]</span>
              )}
              {sliceSettings.axis !== 'off' && (
                <span className="text-sky-400 font-semibold">
                  [SLICE {sliceSettings.axis.toUpperCase()}≤{sliceSettings.layer}]
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Blender-Style Live Contextual Controls Bar (Bottom-Center of Visible Canvas) */}
      {!isPlayMode && !isShowcaseMode && !isCameraPreview && !webglContextLost && (() => {
        const hints: Array<{ key: string; label: string }> =
          persona === 'edit'
            ? editTool === 'box'
              ? [
                  { key: 'LMB Drag', label: 'Base → Pull Height' },
                  { key: 'Shift', label: '1-Drag Cube' },
                  { key: 'WASD/QE', label: 'Fly' },
                  { key: 'J/K/P', label: 'Gizmo' },
                ]
              : editTool === 'sphere'
                ? [
                    { key: 'LMB Drag', label: 'Radius Sphere' },
                    { key: 'Alt+LMB', label: 'Carve' },
                    { key: 'WASD/QE', label: 'Fly' },
                    { key: 'F', label: 'Frame' },
                  ]
                : editTool === 'select'
                  ? [
                      { key: 'LMB', label: 'Select' },
                      { key: 'Shift/Alt', label: 'Add / Sub' },
                      { key: 'Arrows', label: 'Nudge' },
                      { key: 'Esc', label: 'Clear' },
                    ]
                  : editTool === 'stamp'
                    ? [
                        { key: 'LMB', label: 'Place Stamp' },
                        { key: 'R', label: 'Rotate 90°' },
                        { key: 'WASD/QE', label: 'Fly' },
                        { key: 'RMB', label: 'Orbit' },
                      ]
                    : brushAction === 'erase'
                      ? [
                          { key: 'LMB', label: 'Erase (Red)' },
                          { key: 'Alt+LMB', label: 'Temp Place' },
                          { key: 'RMB', label: 'Orbit' },
                          { key: 'WASD/QE', label: 'Fly' },
                          { key: 'J/K/P', label: 'Gizmo' },
                        ]
                      : [
                          { key: 'LMB', label: 'Place' },
                          { key: 'RMB / Alt', label: 'Erase (Red)' },
                          { key: 'WASD/QE', label: 'Fly' },
                          { key: 'J/K/P', label: 'Gizmo' },
                        ]
            : persona === 'paint'
              ? [
                  { key: 'LMB', label: paintTool === 'bucket' ? 'Flood Fill' : paintTool === 'eyedropper' ? 'Pick Color' : 'Paint' },
                  { key: 'Alt+LMB', label: 'Pick Color' },
                  { key: 'RMB', label: 'Orbit' },
                  { key: 'WASD/QE', label: 'Fly' },
                ]
              : persona === 'animate'
                ? [
                    { key: 'J/K/P', label: 'Move / Rot / Pivot' },
                    { key: 'Space', label: 'Play / Pause' },
                    { key: 'RMB', label: 'Orbit' },
                    { key: 'WASD/QE', label: 'Fly' },
                  ]
                : [
                    { key: 'RMB', label: 'Orbit' },
                    { key: 'MMB', label: 'Pan' },
                    { key: 'WASD/QE', label: 'Fly (Shift Fast)' },
                    { key: 'O', label: 'Persp/Ortho' },
                    { key: 'F', label: 'Frame' },
                  ];

        return (
          <div
            className="hidden md:flex absolute bottom-2.5 left-0 right-0 z-10 pointer-events-none justify-center transition-[padding] duration-[480ms] ease-[cubic-bezier(0.34,1.35,0.64,1)]"
            style={{
              paddingLeft: `${leftInsetPx + 140}px`,
              paddingRight: `${rightInsetPx + 24}px`,
            }}
          >
            {showHintBar ? (
              <div className="pointer-events-auto flex items-center space-x-2.5 bg-[#121418]/80 backdrop-blur-sm border border-[#2a2e36]/80 px-2.5 py-0.5 text-[10px] font-mono text-zinc-400 select-none">
                {hints.map((h, idx) => (
                  <React.Fragment key={h.key}>
                    {idx > 0 && <span className="text-zinc-700">·</span>}
                    <span className="whitespace-nowrap">
                      <span className="text-zinc-200 font-semibold">{h.key}</span>{' '}
                      <span className="text-zinc-500">{h.label}</span>
                    </span>
                  </React.Fragment>
                ))}
                <button
                  type="button"
                  onClick={() => setShowHintBar(false)}
                  className="ml-1 text-zinc-600 hover:text-zinc-200 transition px-0.5"
                  title="Hide controls hint bar"
                  aria-label="Hide controls hint bar"
                >
                  ×
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowHintBar(true)}
                className="pointer-events-auto bg-[#121418]/75 hover:bg-[#1b1f27] border border-[#2a2e36]/80 px-1.5 py-0.5 text-[9px] font-mono text-zinc-500 hover:text-zinc-200 transition"
                title="Show controls hint bar"
              >
                ? Keys
              </button>
            )}
          </div>
        );
      })()}

      {/* WebGL Context-Loss Recovery Overlay (protects weaker GPUs from silent black screen) */}
      {webglContextLost && (
        <div className="absolute inset-0 z-40 bg-[#0d0f13]/92 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-[#181b20] border border-amber-500/50 p-5 space-y-3 text-center">
            <div className="text-xs font-mono uppercase tracking-wider text-amber-300 font-semibold">
              WebGL GPU Context Paused
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              The browser temporarily paused the 3D GPU context due to high graphics load. Your scene data is safe — recovery will run automatically, or you can reload the viewport now.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3 py-1.5 bg-[#253244] hover:bg-[#2d4059] border border-[#4da3ff] text-xs font-medium text-white transition"
            >
              Reload Studio (Autosave Intact)
            </button>
          </div>
        </div>
      )}

      {/* Minecraft-Style 6-Voxel 1st-Person Play Mode HUD */}
      {isPlayMode && (
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-between z-20 p-3">
          <div />

          <div className="relative w-6 h-6 flex items-center justify-center">
            <div className="absolute w-3.5 h-[1.5px] bg-white/85" />
            <div className="absolute h-3.5 w-[1.5px] bg-white/85" />
          </div>

          <div className="pointer-events-auto flex items-center space-x-2 bg-[#181a1f]/95 border border-[#2a2e36] px-3 py-1.5 text-[11px] font-mono text-zinc-300">
            <span className="text-emerald-400 font-semibold">WALK (6-VOX)</span>
            {isPlayFlying && (
              <span className="px-1.5 py-0.5 bg-sky-950/90 border border-sky-500/60 text-sky-300 text-[10px] font-semibold">
                FLYING
              </span>
            )}
            <span className="text-zinc-700">|</span>
            <span>
              WASD Move · 2× Space {isPlayFlying ? 'Land' : 'Fly'} · {isPlayFlying ? 'Space Up / Shift Down' : 'Space Jump · Shift Sprint'} · {isPointerLocked ? 'Esc Unlock' : 'Click/Drag Look'}
            </span>
            {onExitPlayMode && (
              <button
                onClick={() => {
                  onExitPlayMode();
                  sounds.playClick();
                }}
                className="px-2 py-0.5 bg-red-950/70 border border-red-500/60 hover:bg-red-900/70 text-red-200 transition"
              >
                Exit Walk
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
