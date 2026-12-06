/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import type { SceneNode } from '../../types/voxel';

/**
 * Selective Focus / Tilt-Shift 24-tap Golden-Angle HDR Vogel-Disc Bokeh Shader
 * (PBR parity with GI Path Tracer).
 */
export const FOCUS_TILTSHIFT_SHADER = {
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

export interface SceneRulerBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  hasContent: boolean;
}

export function createRulerLabelSprite(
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

export function disposeRulerGroup(group: THREE.Group) {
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

export function computeSceneRulerBounds(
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

export function populateScaleRulerGroup(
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
    guideVerts.push(
      minX, 0.04, minZ, maxX, 0.04, minZ,
      maxX, 0.04, minZ, maxX, 0.04, maxZ,
      maxX, 0.04, maxZ, minX, 0.04, maxZ,
      minX, 0.04, maxZ, minX, 0.04, minZ
    );
    guideVerts.push(
      minX, yFloor, maxZ + 0.3, minX, yFloor, zWidthBar + 1.6,
      maxX, yFloor, maxZ + 0.3, maxX, yFloor, zWidthBar + 1.6
    );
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
      minX, yFloor, zWidthBar, maxX, yFloor, zWidthBar,
      minX, yFloor, zWidthBar - 1.3, minX, yFloor, zWidthBar + 1.5,
      maxX, yFloor, zWidthBar - 1.3, maxX, yFloor, zWidthBar + 1.5,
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
      xDepthBar, yFloor, minZ, xDepthBar, yFloor, maxZ,
      xDepthBar - 1.3, yFloor, minZ, xDepthBar + 1.5, yFloor, minZ,
      xDepthBar - 1.3, yFloor, maxZ, xDepthBar + 1.5, yFloor, maxZ,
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
