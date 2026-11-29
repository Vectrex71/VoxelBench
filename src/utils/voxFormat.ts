/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import {
  AnimationClip,
  BlueprintOverlaySettings,
  CameraBookmark,
  CameraPath,
  DirectorProject,
  KeyframeEasing,
  PaletteColor,
  RenderSettings,
  SceneNode,
  TurntableExportConfig,
  VoxelParticleEmitter,
} from '../types/voxel';
import { generateDefaultPalette, rgbToHex } from './palette';
import { buildGreedyMesh, createGeometryFromMeshData } from './mesher';
import { applyKeyframeEasing } from './easing';

/**
 * Encodes uint8 array to base64 string (chunked to avoid slow string concatenation on 16MB arrays)
 */
export function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.byteLength));
    parts.push(String.fromCharCode.apply(null, slice as unknown as number[]));
  }
  return btoa(parts.join(''));
}

/**
 * Decodes base64 string to uint8 array
 */
export function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Fast 16-bit Run-Length Encoding for Uint8Array voxel buffers.
 * Compresses sparse 256x256x256 (16.7 MB) buffers down to ~1-80 KB.
 * Packet format: [countHi, countLo, value] with count in 1..65535.
 */
export function rleEncodeUint8(bytes: Uint8Array): Uint8Array {
  const len = bytes.length;
  if (len === 0) return new Uint8Array(0);

  // First pass: count runs for exact single allocation (zero array resizing)
  let runCount = 0;
  let i = 0;
  while (i < len) {
    const val = bytes[i];
    let run = 1;
    while (i + run < len && bytes[i + run] === val && run < 65535) {
      run++;
    }
    runCount++;
    i += run;
  }

  const out = new Uint8Array(runCount * 3);
  let outPos = 0;
  i = 0;
  while (i < len) {
    const val = bytes[i];
    let run = 1;
    while (i + run < len && bytes[i + run] === val && run < 65535) {
      run++;
    }
    out[outPos++] = (run >>> 8) & 0xff;
    out[outPos++] = run & 0xff;
    out[outPos++] = val;
    i += run;
  }

  return out;
}

/**
 * Decodes 16-bit RLE buffer produced by rleEncodeUint8 back into a flat Uint8Array.
 */
export function rleDecodeUint8(encoded: Uint8Array, expectedLength?: number): Uint8Array {
  if (encoded.length === 0) return new Uint8Array(expectedLength || 0);

  let total = expectedLength;
  if (total === undefined) {
    total = 0;
    for (let i = 0; i + 2 < encoded.length; i += 3) {
      total += (encoded[i] << 8) | encoded[i + 1];
    }
  }

  const out = new Uint8Array(total);
  let outPos = 0;
  for (let i = 0; i + 2 < encoded.length && outPos < total; i += 3) {
    const run = (encoded[i] << 8) | encoded[i + 1];
    const val = encoded[i + 2];
    const end = Math.min(total, outPos + run);
    if (val !== 0) {
      out.fill(val, outPos, end);
    }
    outPos = end;
  }

  return out;
}

export interface VoxbenchStudioExtras {
  renderSettings?: Partial<RenderSettings>;
  turntableConfig?: Partial<TurntableExportConfig>;
  blueprints?: BlueprintOverlaySettings;
  particleEmitters?: VoxelParticleEmitter[];
}

/**
 * Exports complete project into native .vxbn JSON string (v1.6.0)
 */
export function exportToVoxbench(
  nodes: SceneNode[],
  palette: PaletteColor[],
  meta: { name: string; author?: string },
  clips?: AnimationClip[],
  activeClipId?: string,
  cameraPath?: CameraPath,
  director?: DirectorProject,
  cameraBookmarks?: CameraBookmark[],
  studioExtras?: VoxbenchStudioExtras
): string {
  const serializedNodes = nodes.map(node => {
    const rle = rleEncodeUint8(node.voxels);
    const useRle = rle.byteLength < node.voxels.byteLength;
    return {
      id: node.id,
      name: node.name,
      parentId: node.parentId,
      children: node.children,
      size: node.size,
      voxelEncoding: useRle ? 'rle16' : 'raw',
      voxels: uint8ToBase64(useRle ? rle : node.voxels),
      position: node.position,
      rotation: node.rotation,
      pivot: node.pivot,
      visible: node.visible,
      locked: node.locked,
      keyframes: node.keyframes,
      isController: node.isController,
      ...(node.linkedGroupId ? { linkedGroupId: node.linkedGroupId } : {}),
    };
  });

  const hasDirectorData = Boolean(
    director &&
      (director.enabled ||
        director.cameras.length > 1 ||
        director.atmosphereKeyframes.length > 0 ||
        director.timeRemapKeyframes.length > 0 ||
        director.cuts.length > 1)
  );

  const hasBlueprints = Boolean(
    studioExtras?.blueprints &&
      (studioExtras.blueprints.front.imageDataUrl ||
        studioExtras.blueprints.side.imageDataUrl ||
        studioExtras.blueprints.top.imageDataUrl)
  );

  const data = {
    version: '1.6.0',
    app: 'VOXELBENCH',
    meta,
    palette,
    nodes: serializedNodes,
    ...(clips ? { clips } : {}),
    ...(activeClipId ? { activeClipId } : {}),
    ...(cameraPath && cameraPath.waypoints.length > 0 ? { cameraPath } : {}),
    ...(hasDirectorData ? { director } : {}),
    ...(cameraBookmarks && cameraBookmarks.length > 0 ? { cameraBookmarks } : {}),
    ...(studioExtras?.renderSettings ? { renderSettings: studioExtras.renderSettings } : {}),
    ...(studioExtras?.turntableConfig ? { turntableConfig: studioExtras.turntableConfig } : {}),
    ...(hasBlueprints && studioExtras?.blueprints ? { blueprints: studioExtras.blueprints } : {}),
    ...(studioExtras?.particleEmitters && studioExtras.particleEmitters.length > 0
      ? { particleEmitters: studioExtras.particleEmitters }
      : {}),
  };

  return JSON.stringify(data, null, 2);
}

const roundTime = (t: number) => Math.round(Math.max(0, t) * 100) / 100;

interface LegacyKeyframe {
  time?: number;
  frame?: number;
  position: [number, number, number];
  rotation: [number, number, number];
  scale?: [number, number, number];
  easing?: KeyframeEasing;
}

function normalizeKeyframes(raw: LegacyKeyframe[] | undefined, legacyFps: number = 30): SceneNode['keyframes'] {
  if (!Array.isArray(raw)) return [];
  const validEasings: KeyframeEasing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'step'];
  return raw
    .map((k) => {
      const time =
        typeof k.time === 'number' && Number.isFinite(k.time)
          ? roundTime(k.time)
          : typeof k.frame === 'number' && Number.isFinite(k.frame)
            ? roundTime(k.frame / legacyFps)
            : 0;
      const easing = k.easing && validEasings.includes(k.easing) ? k.easing : undefined;
      return {
        time,
        position: (Array.isArray(k.position) ? [Number(k.position[0]) || 0, Number(k.position[1]) || 0, Number(k.position[2]) || 0] : [0, 0, 0]) as [number, number, number],
        rotation: (Array.isArray(k.rotation) ? [Number(k.rotation[0]) || 0, Number(k.rotation[1]) || 0, Number(k.rotation[2]) || 0] : [0, 0, 0]) as [number, number, number],
        ...(Array.isArray(k.scale) ? { scale: [Number(k.scale[0]) || 1, Number(k.scale[1]) || 1, Number(k.scale[2]) || 1] as [number, number, number] } : {}),
        ...(easing ? { easing } : {}),
      };
    })
    .sort((a, b) => a.time - b.time);
}

/**
 * Imports project from .vxbn / legacy .voxbench JSON string
 */
export function importFromVoxbench(jsonString: string): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  name: string;
  clips?: AnimationClip[];
  activeClipId?: string;
  cameraPath?: CameraPath;
  director?: DirectorProject;
  cameraBookmarks?: CameraBookmark[];
  renderSettings?: Partial<RenderSettings>;
  turntableConfig?: Partial<TurntableExportConfig>;
  blueprints?: BlueprintOverlaySettings;
  particleEmitters?: VoxelParticleEmitter[];
} {
  const data = JSON.parse(jsonString);
  const palette: PaletteColor[] = data.palette || generateDefaultPalette();
  const nodes: SceneNode[] = (data.nodes || []).map((n: {
    id: string;
    name: string;
    parentId: string | null;
    children: string[];
    size: [number, number, number];
    voxelEncoding?: 'raw' | 'rle16';
    voxels: string;
    position: [number, number, number];
    rotation: [number, number, number];
    pivot: [number, number, number];
    visible: boolean;
    locked: boolean;
    keyframes: LegacyKeyframe[];
    isController?: boolean;
    linkedGroupId?: string;
  }) => {
    const size: [number, number, number] = n.size || [32, 32, 32];
    const decodedBytes = base64ToUint8(n.voxels || '');
    const expectedLen = n.isController ? 0 : size[0] * size[1] * size[2];
    const voxels =
      n.voxelEncoding === 'rle16'
        ? rleDecodeUint8(decodedBytes, expectedLen)
        : decodedBytes;

    return {
      id: n.id,
      name: n.name,
      parentId: n.parentId,
      children: n.children || [],
      size,
      voxels,
      position: n.position || [0, 0, 0],
      rotation: n.rotation || [0, 0, 0],
      pivot: n.pivot || [0, 0, 0],
      visible: n.visible !== false,
      locked: !!n.locked,
      keyframes: normalizeKeyframes(n.keyframes, 30),
      isController: !!n.isController,
      ...(n.linkedGroupId ? { linkedGroupId: n.linkedGroupId } : {}),
    };
  });

  let clips: AnimationClip[] | undefined;
  if (Array.isArray(data.clips) && data.clips.length > 0) {
    clips = data.clips.map(
      (
        c: {
          id?: string;
          name?: string;
          duration?: number;
          totalFrames?: number;
          fps?: number;
          tracks?: Record<string, LegacyKeyframe[]>;
        },
        idx: number
      ) => {
        const legacyFps = [24, 30, 60].includes(Number(c.fps)) ? Number(c.fps) : 30;
        const rawDuration =
          typeof c.duration === 'number' && Number.isFinite(c.duration)
            ? c.duration
            : typeof c.totalFrames === 'number' && Number.isFinite(c.totalFrames)
              ? c.totalFrames / legacyFps
              : 2;
        const duration = Math.max(0.25, Math.min(30, roundTime(rawDuration)));

        const normalizedTracks: AnimationClip['tracks'] = {};
        if (c.tracks && typeof c.tracks === 'object') {
          Object.entries(c.tracks).forEach(([nodeId, kfs]) => {
            const cleaned = normalizeKeyframes(kfs, legacyFps);
            if (cleaned.length > 0) {
              normalizedTracks[nodeId] = cleaned;
            }
          });
        }

        return {
          id: c.id || `clip-${idx + 1}`,
          name: c.name || `Animation ${idx + 1}`,
          duration,
          tracks: normalizedTracks,
        };
      }
    );
  }

  let cameraPath: CameraPath | undefined;
  if (data.cameraPath && typeof data.cameraPath === 'object' && Array.isArray(data.cameraPath.waypoints)) {
    cameraPath = {
      enabled: Boolean(data.cameraPath.enabled),
      closed: Boolean(data.cameraPath.closed),
      duration:
        typeof data.cameraPath.duration === 'number' && Number.isFinite(data.cameraPath.duration)
          ? Math.max(1, Math.min(60, data.cameraPath.duration))
          : 6,
      waypoints: data.cameraPath.waypoints,
    };
  }

  let director: DirectorProject | undefined;
  if (
    data.director &&
    typeof data.director === 'object' &&
    Array.isArray(data.director.cameras) &&
    data.director.cameras.length > 0
  ) {
    director = {
      enabled: Boolean(data.director.enabled),
      duration:
        typeof data.director.duration === 'number' && Number.isFinite(data.director.duration)
          ? Math.max(2, Math.min(120, data.director.duration))
          : 12,
      activeCameraId:
        typeof data.director.activeCameraId === 'string'
          ? data.director.activeCameraId
          : data.director.cameras[0].id,
      cameras: data.director.cameras,
      cuts: Array.isArray(data.director.cuts) ? data.director.cuts : [],
      atmosphereKeyframes: Array.isArray(data.director.atmosphereKeyframes)
        ? data.director.atmosphereKeyframes
        : [],
      timeRemapKeyframes: Array.isArray(data.director.timeRemapKeyframes)
        ? data.director.timeRemapKeyframes
        : [],
    };
  }

  let cameraBookmarks: CameraBookmark[] | undefined;
  if (Array.isArray(data.cameraBookmarks) && data.cameraBookmarks.length > 0) {
    cameraBookmarks = data.cameraBookmarks
      .filter((b: unknown): b is CameraBookmark => Boolean(b && typeof b === 'object'))
      .map((b: CameraBookmark, i: number) => ({
        id: typeof b.id === 'string' && b.id ? b.id : `bm-${i + 1}`,
        name: typeof b.name === 'string' && b.name ? b.name : `View ${i + 1}`,
        position: Array.isArray(b.position) && b.position.length === 3
          ? [Number(b.position[0]) || 0, Number(b.position[1]) || 0, Number(b.position[2]) || 0]
          : [40, 28, 40],
        target: Array.isArray(b.target) && b.target.length === 3
          ? [Number(b.target[0]) || 0, Number(b.target[1]) || 0, Number(b.target[2]) || 0]
          : [0, 12, 0],
        ...(typeof b.fov === 'number' && Number.isFinite(b.fov) ? { fov: b.fov } : {}),
      }));
  }

  const renderSettings: Partial<RenderSettings> | undefined =
    data.renderSettings && typeof data.renderSettings === 'object'
      ? (data.renderSettings as Partial<RenderSettings>)
      : undefined;

  const turntableConfig: Partial<TurntableExportConfig> | undefined =
    data.turntableConfig && typeof data.turntableConfig === 'object'
      ? (data.turntableConfig as Partial<TurntableExportConfig>)
      : undefined;

  const blueprints: BlueprintOverlaySettings | undefined =
    data.blueprints &&
    typeof data.blueprints === 'object' &&
    data.blueprints.front &&
    data.blueprints.side &&
    data.blueprints.top
      ? (data.blueprints as BlueprintOverlaySettings)
      : undefined;

  const validParticleTypes = new Set(['fire', 'smoke', 'sparks', 'rain', 'snow']);
  const particleEmitters: VoxelParticleEmitter[] | undefined = Array.isArray(data.particleEmitters)
    ? data.particleEmitters
        .filter((e: unknown): e is VoxelParticleEmitter => Boolean(e && typeof e === 'object'))
        .map((e: VoxelParticleEmitter, i: number) => ({
          id: typeof e.id === 'string' && e.id ? e.id : `fx-${i + 1}`,
          name: typeof e.name === 'string' && e.name ? e.name : `Emitter ${i + 1}`,
          type: validParticleTypes.has(e.type) ? e.type : 'fire',
          enabled: e.enabled !== false,
          position: (Array.isArray(e.position) && e.position.length === 3
            ? [Number(e.position[0]) || 0, Number(e.position[1]) || 0, Number(e.position[2]) || 0]
            : [0, 0, 0]) as [number, number, number],
          rotation: (Array.isArray(e.rotation) && e.rotation.length === 3
            ? [Number(e.rotation[0]) || 0, Number(e.rotation[1]) || 0, Number(e.rotation[2]) || 0]
            : [0, 0, 0]) as [number, number, number],
          scale: (Array.isArray(e.scale) && e.scale.length === 3
            ? [
                Math.max(0.05, Math.min(20, Number(e.scale[0]) || 1)),
                Math.max(0.05, Math.min(20, Number(e.scale[1]) || 1)),
                Math.max(0.05, Math.min(20, Number(e.scale[2]) || 1)),
              ]
            : [1, 1, 1]) as [number, number, number],
          parentId: typeof e.parentId === 'string' && e.parentId ? e.parentId : null,
          spread: (Array.isArray(e.spread) && e.spread.length === 3
            ? [Number(e.spread[0]) || 4, Number(e.spread[1]) || 1, Number(e.spread[2]) || 4]
            : [4, 1, 4]) as [number, number, number],
          density:
            typeof e.density === 'number' && Number.isFinite(e.density)
              ? Math.max(5, Math.min(260, e.density))
              : 70,
          speed:
            typeof e.speed === 'number' && Number.isFinite(e.speed)
              ? Math.max(0.1, Math.min(4, e.speed))
              : 1.0,
          voxelSize:
            typeof e.voxelSize === 'number' && Number.isFinite(e.voxelSize)
              ? Math.max(0.15, Math.min(3.5, e.voxelSize))
              : 0.9,
          height:
            typeof e.height === 'number' && Number.isFinite(e.height)
              ? Math.max(4, Math.min(128, e.height))
              : 18,
          ...(typeof e.colorHex === 'string' && e.colorHex ? { colorHex: e.colorHex } : {}),
        }))
    : undefined;

  return {
    nodes,
    palette,
    name: data.meta?.name || 'Imported Model',
    clips,
    activeClipId: typeof data.activeClipId === 'string' ? data.activeClipId : undefined,
    cameraPath,
    director,
    cameraBookmarks,
    renderSettings,
    turntableConfig,
    blueprints,
    particleEmitters,
  };
}

/**
 * Exports active node or whole scene to MagicaVoxel .vox binary
 */
export function exportToVoxFile(
  nodesInput: SceneNode[] | SceneNode,
  palette: PaletteColor[]
): Uint8Array {
  const nodes = Array.isArray(nodesInput) ? nodesInput : [nodesInput];
  const allVoxels: { wx: number; wy: number; wz: number; c: number }[] = [];

  for (const node of nodes) {
    if (!node.visible) continue;
    const [W, H, D] = node.size;
    const WH = W * H;
    const [posX, posY, posZ] = node.position;
    const [pivX, pivY, pivZ] = node.pivot;

    for (let z = 0; z < D; z++) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const c = node.voxels[x + y * W + z * WH];
          if (c > 0) {
            const wx = Math.round(posX + (x - pivX));
            const wy = Math.round(posY + (y - pivY));
            const wz = Math.round(posZ + (z - pivZ));
            allVoxels.push({ wx, wy, wz, c });
          }
        }
      }
    }
  }

  let minX = 0, minY = 0, minZ = 0;
  let dimX = 16, dimY = 16, dimZ = 16;
  const activeVoxels: { x: number; y: number; z: number; c: number }[] = [];

  if (allVoxels.length > 0) {
    let rawMinX = Infinity, rawMinY = Infinity, rawMinZ = Infinity;
    let rawMaxX = -Infinity, rawMaxY = -Infinity, rawMaxZ = -Infinity;
    for (const v of allVoxels) {
      rawMinX = Math.min(rawMinX, v.wx);
      rawMinY = Math.min(rawMinY, v.wy);
      rawMinZ = Math.min(rawMinZ, v.wz);
      rawMaxX = Math.max(rawMaxX, v.wx);
      rawMaxY = Math.max(rawMaxY, v.wy);
      rawMaxZ = Math.max(rawMaxZ, v.wz);
    }

    minX = rawMinX;
    minY = rawMinY;
    minZ = rawMinZ;
    dimX = Math.min(256, Math.max(1, rawMaxX - minX + 1));
    dimY = Math.min(256, Math.max(1, rawMaxY - minY + 1));
    dimZ = Math.min(256, Math.max(1, rawMaxZ - minZ + 1));

    const occupied = new Set<string>();
    for (const v of allVoxels) {
      const lx = v.wx - minX;
      const ly = v.wy - minY; // height in our system
      const lz = v.wz - minZ; // depth in our system
      if (lx >= 0 && lx < dimX && ly >= 0 && ly < dimY && lz >= 0 && lz < dimZ) {
        const key = `${lx},${ly},${lz}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          // In MagicaVoxel: X=width(lx), Y=depth(lz), Z=height(ly)
          activeVoxels.push({ x: lx, y: lz, z: ly, c: v.c });
        }
      }
    }
  }

  // Chunks calculation:
  // SIZE chunk: 12 bytes content (dimX, dimZ, dimY)
  const sizeChunkContentLen = 12;
  const sizeChunkTotal = 12 + sizeChunkContentLen;

  // XYZI chunk: 4 + activeVoxels.length * 4
  const xyziChunkContentLen = 4 + activeVoxels.length * 4;
  const xyziChunkTotal = 12 + xyziChunkContentLen;

  // RGBA chunk: 256 * 4 = 1024 bytes content
  const rgbaChunkContentLen = 1024;
  const rgbaChunkTotal = 12 + rgbaChunkContentLen;

  const mainChildrenLen = sizeChunkTotal + xyziChunkTotal + rgbaChunkTotal;
  const totalFileSize = 8 + 12 + mainChildrenLen; // Header (8) + MAIN chunk header (12) + children

  const buffer = new ArrayBuffer(totalFileSize);
  const view = new DataView(buffer);
  let offset = 0;

  // Header: 'VOX ' + version 150
  view.setUint8(offset++, 86); // 'V'
  view.setUint8(offset++, 79); // 'O'
  view.setUint8(offset++, 88); // 'X'
  view.setUint8(offset++, 32); // ' '
  view.setUint32(offset, 150, true);
  offset += 4;

  // MAIN chunk
  view.setUint8(offset++, 77); // 'M'
  view.setUint8(offset++, 65); // 'A'
  view.setUint8(offset++, 73); // 'I'
  view.setUint8(offset++, 78); // 'N'
  view.setUint32(offset, 0, true); // content size
  offset += 4;
  view.setUint32(offset, mainChildrenLen, true); // children size
  offset += 4;

  // SIZE chunk (X: width, Y: depth, Z: height)
  view.setUint8(offset++, 83); // 'S'
  view.setUint8(offset++, 73); // 'I'
  view.setUint8(offset++, 90); // 'Z'
  view.setUint8(offset++, 69); // 'E'
  view.setUint32(offset, sizeChunkContentLen, true);
  offset += 4;
  view.setUint32(offset, 0, true);
  offset += 4;
  view.setInt32(offset, dimX, true);
  offset += 4;
  view.setInt32(offset, dimZ, true); // MagicaVoxel depth
  offset += 4;
  view.setInt32(offset, dimY, true); // MagicaVoxel height
  offset += 4;

  // XYZI chunk
  view.setUint8(offset++, 88); // 'X'
  view.setUint8(offset++, 89); // 'Y'
  view.setUint8(offset++, 90); // 'Z'
  view.setUint8(offset++, 73); // 'I'
  view.setUint32(offset, xyziChunkContentLen, true);
  offset += 4;
  view.setUint32(offset, 0, true);
  offset += 4;
  view.setUint32(offset, activeVoxels.length, true);
  offset += 4;

  for (const v of activeVoxels) {
    view.setUint8(offset++, v.x);
    view.setUint8(offset++, v.y);
    view.setUint8(offset++, v.z);
    view.setUint8(offset++, v.c);
  }

  // RGBA chunk: in MagicaVoxel spec, colors 0..254 map to palette 1..255, entry 255 maps to palette 0
  view.setUint8(offset++, 82); // 'R'
  view.setUint8(offset++, 71); // 'G'
  view.setUint8(offset++, 66); // 'B'
  view.setUint8(offset++, 65); // 'A'
  view.setUint32(offset, rgbaChunkContentLen, true);
  offset += 4;
  view.setUint32(offset, 0, true);
  offset += 4;

  for (let i = 1; i <= 255; i++) {
    const pal = palette[i] || { r: 255, g: 255, b: 255, a: 255 };
    view.setUint8(offset++, pal.r);
    view.setUint8(offset++, pal.g);
    view.setUint8(offset++, pal.b);
    view.setUint8(offset++, pal.a ?? 255);
  }
  const pal0 = palette[0] || { r: 0, g: 0, b: 0, a: 0 };
  view.setUint8(offset++, pal0.r);
  view.setUint8(offset++, pal0.g);
  view.setUint8(offset++, pal0.b);
  view.setUint8(offset++, pal0.a ?? 0);

  return new Uint8Array(buffer);
}

/**
 * Parses a MagicaVoxel .vox file buffer supporting single & multi-model scenes
 */
export function parseVoxFile(
  buffer: ArrayBuffer,
  defaultName: string = 'Imported Model'
): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  size: [number, number, number];
  voxels: Uint8Array;
} {
  const view = new DataView(buffer);
  if (buffer.byteLength < 8) {
    throw new Error('Datei zu kurz für ein gültiges MagicaVoxel .vox Format');
  }

  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  if (magic !== 'VOX ') {
    throw new Error('Ungültige VOX-Signatur (erwartet "VOX ")');
  }

  let offset = 8;
  const rawModels: { size: [number, number, number]; voxels: { x: number; y: number; z: number; c: number }[] }[] = [];
  let currentSize: [number, number, number] = [32, 32, 32];
  let parsedPalette: PaletteColor[] | null = null;
  const transforms: { nodeId: number; childNodeId: number; name?: string; translation?: [number, number, number] }[] = [];
  const shapes: { nodeId: number; modelId: number }[] = [];

  const readDictFromView = (offRef: { val: number }): Record<string, string> => {
    const dict: Record<string, string> = {};
    if (offRef.val + 4 > buffer.byteLength) return dict;
    const numPairs = view.getInt32(offRef.val, true);
    offRef.val += 4;
    for (let i = 0; i < numPairs; i++) {
      if (offRef.val + 4 > buffer.byteLength) break;
      const kLen = view.getInt32(offRef.val, true);
      offRef.val += 4;
      let k = '';
      for (let j = 0; j < kLen; j++) {
        if (offRef.val >= buffer.byteLength) break;
        k += String.fromCharCode(view.getUint8(offRef.val++));
      }
      if (offRef.val + 4 > buffer.byteLength) break;
      const vLen = view.getInt32(offRef.val, true);
      offRef.val += 4;
      let v = '';
      for (let j = 0; j < vLen; j++) {
        if (offRef.val >= buffer.byteLength) break;
        v += String.fromCharCode(view.getUint8(offRef.val++));
      }
      dict[k] = v;
    }
    return dict;
  };

  while (offset + 12 <= buffer.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const contentLen = view.getUint32(offset + 4, true);
    const childrenLen = view.getUint32(offset + 8, true);
    offset += 12;

    const contentStart = offset;
    const nextChunk = contentStart + contentLen + childrenLen;

    if (chunkId === 'MAIN') {
      // MAIN chunk contains child chunks; children follow immediately
      continue;
    } else if (chunkId === 'SIZE') {
      const sx = Math.max(1, view.getInt32(contentStart, true));
      const sy = Math.max(1, view.getInt32(contentStart + 4, true)); // MagicaVoxel depth
      const sz = Math.max(1, view.getInt32(contentStart + 8, true)); // MagicaVoxel height
      currentSize = [sx, sz, sy]; // [Width, Height, Depth] in our coordinate space
    } else if (chunkId === 'XYZI') {
      const numVoxels = view.getUint32(contentStart, true);
      const voxelsList: { x: number; y: number; z: number; c: number }[] = [];
      let vo = contentStart + 4;
      for (let i = 0; i < numVoxels; i++) {
        if (vo + 4 > buffer.byteLength) break;
        const vx = view.getUint8(vo++);
        const vy = view.getUint8(vo++); // Magica depth
        const vz = view.getUint8(vo++); // Magica height
        const vc = view.getUint8(vo++);
        // Map Magica coords (vx, vy, vz) -> (vx, vz, vy)
        voxelsList.push({ x: vx, y: vz, z: vy, c: vc });
      }
      rawModels.push({ size: [...currentSize], voxels: voxelsList });
    } else if (chunkId === 'RGBA') {
      parsedPalette = [];
      parsedPalette.push({ r: 0, g: 0, b: 0, a: 0, hex: '#000000', roughness: 0.5, metalness: 0, emissive: 0 });
      for (let i = 0; i < 255; i++) {
        const r = view.getUint8(contentStart + i * 4);
        const g = view.getUint8(contentStart + i * 4 + 1);
        const b = view.getUint8(contentStart + i * 4 + 2);
        const a = view.getUint8(contentStart + i * 4 + 3);
        parsedPalette.push({
          r,
          g,
          b,
          a,
          hex: rgbToHex(r, g, b),
          roughness: 0.6,
          metalness: 0.0,
          emissive: 0.0,
        });
      }
    } else if (chunkId === 'nTRN') {
      try {
        const offRef = { val: contentStart };
        const nodeId = view.getInt32(offRef.val, true); offRef.val += 4;
        const nodeDict = readDictFromView(offRef);
        const childNodeId = view.getInt32(offRef.val, true); offRef.val += 4;
        offRef.val += 8; // skip reserved and layerId
        const numFrames = view.getInt32(offRef.val, true); offRef.val += 4;
        let trans: [number, number, number] | undefined = undefined;
        for (let f = 0; f < numFrames; f++) {
          const frameDict = readDictFromView(offRef);
          if (frameDict['_t']) {
            const parts = frameDict['_t'].trim().split(/\s+/).map(Number);
            if (parts.length >= 3) {
              trans = [parts[0], parts[2], parts[1]]; // [X, Height, Depth]
            }
          }
        }
        transforms.push({
          nodeId,
          childNodeId,
          name: nodeDict['_name'],
          translation: trans,
        });
      } catch {
        // ignore malformed optional scene nodes
      }
    } else if (chunkId === 'nSHP') {
      try {
        const offRef = { val: contentStart };
        const nodeId = view.getInt32(offRef.val, true); offRef.val += 4;
        readDictFromView(offRef);
        const numModels = view.getInt32(offRef.val, true); offRef.val += 4;
        if (numModels > 0) {
          const modelId = view.getInt32(offRef.val, true);
          shapes.push({ nodeId, modelId });
        }
      } catch {
        // ignore malformed optional scene nodes
      }
    }

    offset = nextChunk;
  }

  const palette = parsedPalette || generateDefaultPalette();

  if (rawModels.length === 0) {
    const emptySize: [number, number, number] = [32, 32, 32];
    const emptyVoxels = new Uint8Array(32 * 32 * 32);
    const node: SceneNode = {
      id: `node-${Date.now()}`,
      name: defaultName,
      parentId: null,
      children: [],
      size: emptySize,
      voxels: emptyVoxels,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [16, 0, 16],
      visible: true,
      locked: false,
      keyframes: [],
    };
    return { nodes: [node], palette, size: emptySize, voxels: emptyVoxels };
  }

  const resultNodes: SceneNode[] = [];
  rawModels.forEach((m, idx) => {
    const [W, H, D] = m.size;
    const WH = W * H;
    const voxels = new Uint8Array(W * H * D);
    for (const v of m.voxels) {
      if (v.x >= 0 && v.x < W && v.y >= 0 && v.y < H && v.z >= 0 && v.z < D) {
        voxels[v.x + v.y * W + v.z * WH] = v.c;
      }
    }

    const shape = shapes.find(s => s.modelId === idx);
    const transform = shape ? transforms.find(t => t.childNodeId === shape.nodeId) : undefined;
    const pos = transform?.translation || [0, 0, 0];
    const name = transform?.name || (rawModels.length > 1 ? `${defaultName} Part ${idx + 1}` : defaultName);

    resultNodes.push({
      id: `node-${Date.now()}-${idx}`,
      name,
      parentId: null,
      children: [],
      size: [W, H, D],
      voxels,
      position: pos,
      rotation: [0, 0, 0],
      pivot: [Math.floor(W / 2), 0, Math.floor(D / 2)],
      visible: true,
      locked: false,
      keyframes: [],
    });
  });

  return {
    nodes: resultNodes,
    palette,
    size: resultNodes[0].size,
    voxels: resultNodes[0].voxels,
  };
}

/**
 * Exports mesh to Wavefront .obj string format with vertex colors
 */
export function exportToObj(
  node: SceneNode,
  palette: PaletteColor[],
  voxelsPerMeter = 1
): string {
  const [W, H, D] = node.size;
  const WH = W * H;
  const safeVpm = voxelsPerMeter > 0 ? voxelsPerMeter : 1;
  const s = 1 / safeVpm;
  const fmt = (v: number) => Number((v * s).toFixed(5));

  const lines: string[] = [
    `# VOXELBENCH OBJ Exporter`,
    `# Model: ${node.name}`,
    `# Size: ${W}x${H}x${D} voxels`,
    `# Scale: ${safeVpm} voxels = 1.00 m (1 voxel = ${Number(s.toFixed(5))} m)`,
    `o ${node.name}`,
  ];

  let vertIndex = 1;

  for (let z = 0; z < D; z++) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = node.voxels[x + y * W + z * WH];
        if (c === 0) continue;
        const pal = palette[c] || palette[1];
        const r = (pal.r / 255).toFixed(3);
        const g = (pal.g / 255).toFixed(3);
        const b = (pal.b / 255).toFixed(3);

        // 8 vertices for this voxel cube scaled to meters
        const px = x - node.pivot[0];
        const py = y - node.pivot[1];
        const pz = z - node.pivot[2];
        const x0 = fmt(px);
        const x1 = fmt(px + 1);
        const y0 = fmt(py);
        const y1 = fmt(py + 1);
        const z0 = fmt(pz);
        const z1 = fmt(pz + 1);

        lines.push(`v ${x0} ${y0} ${z0} ${r} ${g} ${b}`);
        lines.push(`v ${x1} ${y0} ${z0} ${r} ${g} ${b}`);
        lines.push(`v ${x1} ${y1} ${z0} ${r} ${g} ${b}`);
        lines.push(`v ${x0} ${y1} ${z0} ${r} ${g} ${b}`);
        lines.push(`v ${x0} ${y0} ${z1} ${r} ${g} ${b}`);
        lines.push(`v ${x1} ${y0} ${z1} ${r} ${g} ${b}`);
        lines.push(`v ${x1} ${y1} ${z1} ${r} ${g} ${b}`);
        lines.push(`v ${x0} ${y1} ${z1} ${r} ${g} ${b}`);

        const vi = vertIndex;
        // 6 faces (quads in OBJ)
        lines.push(`f ${vi} ${vi + 3} ${vi + 2} ${vi + 1}`); // front
        lines.push(`f ${vi + 4} ${vi + 5} ${vi + 6} ${vi + 7}`); // back
        lines.push(`f ${vi + 3} ${vi + 7} ${vi + 6} ${vi + 2}`); // top
        lines.push(`f ${vi} ${vi + 1} ${vi + 5} ${vi + 4}`); // bottom
        lines.push(`f ${vi} ${vi + 4} ${vi + 7} ${vi + 3}`); // left
        lines.push(`f ${vi + 1} ${vi + 2} ${vi + 6} ${vi + 5}`); // right

        vertIndex += 8;
      }
    }
  }

  return lines.join('\n');
}

/**
 * Triggers browser download of text or binary data
 */
export function downloadFile(
  filename: string,
  data: string | Uint8Array,
  mimeType: string
) {
  const blob = typeof data === 'string'
    ? new Blob([data], { type: mimeType })
    : new Blob([data as unknown as BlobPart], { type: mimeType });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export interface GlbExportOptions {
  bakeAo?: boolean;
  usePaletteAtlas?: boolean;
}

function createPaletteAtlasTexture(palette: PaletteColor[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let i = 0; i < 256; i++) {
      const c = palette[i];
      if (c && i > 0) {
        ctx.fillStyle = `rgb(${c.r}, ${c.g}, ${c.b})`;
      } else {
        ctx.fillStyle = '#ffffff';
      }
      ctx.fillRect(i, 0, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Internal helper that builds the Three.js scene + animations and parses via GLTFExporter
 */
async function exportToGltfInternal(
  nodes: SceneNode[],
  palette: PaletteColor[],
  voxelsPerMeter: number,
  clips: AnimationClip[] | undefined,
  options: GlbExportOptions,
  binary: boolean
): Promise<Uint8Array | string> {
  const safeVpm = voxelsPerMeter > 0 ? voxelsPerMeter : 1;
  const unitScale = 1 / safeVpm;
  const bakeAo = options.bakeAo ?? true;
  const usePaletteAtlas = options.usePaletteAtlas ?? false;
  const sharedAtlasTex = usePaletteAtlas ? createPaletteAtlasTexture(palette) : null;

  const rootGroup = new THREE.Group();
  rootGroup.name = 'VoxelbenchScene';

  const groupMap = new Map<string, THREE.Group>();
  const uniqueNameMap = new Map<string, string>();
  const usedNames = new Set<string>();

  // Create node groups with unique sanitized names & real-world meter coordinates (Scale 1,1,1 in Unity/Godot)
  nodes.forEach((node, idx) => {
    const baseName = (node.name || `Node_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    let uniqueName = baseName;
    let suffix = 1;
    while (usedNames.has(uniqueName)) {
      uniqueName = `${baseName}_${suffix++}`;
    }
    usedNames.add(uniqueName);
    uniqueNameMap.set(node.id, uniqueName);

    const grp = new THREE.Group();
    grp.name = uniqueName;
    grp.position.set(
      node.position[0] * unitScale,
      node.position[1] * unitScale,
      node.position[2] * unitScale
    );
    grp.rotation.set(
      THREE.MathUtils.degToRad(node.rotation[0]),
      THREE.MathUtils.degToRad(node.rotation[1]),
      THREE.MathUtils.degToRad(node.rotation[2])
    );
    groupMap.set(node.id, grp);

    if (!node.isController && node.voxels.length > 0) {
      const meshData = buildGreedyMesh(
        node.voxels,
        node.size,
        palette,
        node.pivot,
        'greedy',
        bakeAo,
        usePaletteAtlas
      );
      if (meshData.triangleCount > 0) {
        const geo = createGeometryFromMeshData(meshData);
        if (Math.abs(unitScale - 1) > 1e-6) {
          geo.scale(unitScale, unitScale, unitScale);
        }
        const mat = new THREE.MeshStandardMaterial({
          map: sharedAtlasTex || undefined,
          vertexColors: !usePaletteAtlas || bakeAo,
          roughness: 0.6,
          metalness: 0.1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `${uniqueName}_Mesh`;
        grp.add(mesh);
      }
    }
  });

  // Reconstruct node hierarchy
  nodes.forEach(node => {
    const grp = groupMap.get(node.id)!;
    if (node.parentId && groupMap.has(node.parentId)) {
      groupMap.get(node.parentId)!.add(grp);
    } else {
      rootGroup.add(grp);
    }
  });

  // Build real glTF AnimationClips (Godot / Unity / Unreal / Blender compatible)
  const animations: THREE.AnimationClip[] = [];
  if (clips && clips.length > 0) {
    const euler = new THREE.Euler();
    const qPrev = new THREE.Quaternion();
    const qNext = new THREE.Quaternion();
    const qRes = new THREE.Quaternion();

    for (const clip of clips) {
      const tracks: THREE.KeyframeTrack[] = [];
      const duration = Math.max(0.1, clip.duration || 1);

      for (const [nodeId, rawKfs] of Object.entries(clip.tracks || {})) {
        const targetName = uniqueNameMap.get(nodeId);
        if (!targetName || !rawKfs || rawKfs.length === 0) continue;

        const sorted = [...rawKfs].sort((a, b) => a.time - b.time);
        const times: number[] = [];
        const posVals: number[] = [];
        const quatVals: number[] = [];

        const pushSample = (
          time: number,
          px: number,
          py: number,
          pz: number,
          q: THREE.Quaternion
        ) => {
          if (times.length > 0 && Math.abs(times[times.length - 1] - time) < 1e-4) return;
          times.push(time);
          posVals.push(px * unitScale, py * unitScale, pz * unitScale);
          quatVals.push(q.x, q.y, q.z, q.w);
        };

        if (sorted.length === 1) {
          const k = sorted[0];
          euler.set(
            THREE.MathUtils.degToRad(k.rotation[0]),
            THREE.MathUtils.degToRad(k.rotation[1]),
            THREE.MathUtils.degToRad(k.rotation[2])
          );
          qPrev.setFromEuler(euler);
          pushSample(k.time, k.position[0], k.position[1], k.position[2], qPrev);
        } else {
          for (let i = 0; i < sorted.length - 1; i++) {
            const a = sorted[i];
            const b = sorted[i + 1];
            const span = b.time - a.time;
            euler.set(
              THREE.MathUtils.degToRad(a.rotation[0]),
              THREE.MathUtils.degToRad(a.rotation[1]),
              THREE.MathUtils.degToRad(a.rotation[2])
            );
            qPrev.setFromEuler(euler);
            euler.set(
              THREE.MathUtils.degToRad(b.rotation[0]),
              THREE.MathUtils.degToRad(b.rotation[1]),
              THREE.MathUtils.degToRad(b.rotation[2])
            );
            qNext.setFromEuler(euler);

            const isNonLinear = a.easing && a.easing !== 'linear';
            const subSteps = isNonLinear && span > 0.02 ? Math.max(4, Math.min(16, Math.ceil(span * 24))) : 1;

            for (let s = 0; s < subSteps; s++) {
              const rawT = s / subSteps;
              const easedT = applyKeyframeEasing(rawT, a.easing);
              const tSec = a.time + span * rawT;
              const px = a.position[0] + (b.position[0] - a.position[0]) * easedT;
              const py = a.position[1] + (b.position[1] - a.position[1]) * easedT;
              const pz = a.position[2] + (b.position[2] - a.position[2]) * easedT;
              qRes.slerpQuaternions(qPrev, qNext, easedT);
              pushSample(tSec, px, py, pz, qRes);
            }
          }
          const last = sorted[sorted.length - 1];
          euler.set(
            THREE.MathUtils.degToRad(last.rotation[0]),
            THREE.MathUtils.degToRad(last.rotation[1]),
            THREE.MathUtils.degToRad(last.rotation[2])
          );
          qNext.setFromEuler(euler);
          pushSample(last.time, last.position[0], last.position[1], last.position[2], qNext);
        }

        if (times.length > 0) {
          tracks.push(new THREE.VectorKeyframeTrack(`${targetName}.position`, times, posVals));
          tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}.quaternion`, times, quatVals));
        }
      }

      if (tracks.length > 0) {
        animations.push(new THREE.AnimationClip(clip.name || 'Animation', duration, tracks));
      }
    }
  }

  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      rootGroup,
      (gltf) => {
        if (binary) {
          resolve(new Uint8Array(gltf as ArrayBuffer));
        } else {
          resolve(JSON.stringify(gltf, null, 2));
        }
      },
      (error) => {
        reject(error);
      },
      { binary, animations }
    );
  });
}

/**
 * Exports complete scene with hierarchy, materials (Vertex Colors or 256x1 Palette Texture Atlas + optional Vertex-AO baking),
 * and optional AnimationClips to glTF 2.0 Binary (.glb)
 */
export async function exportToGlb(
  nodes: SceneNode[],
  palette: PaletteColor[],
  voxelsPerMeter = 1,
  clips?: AnimationClip[],
  options: GlbExportOptions = {}
): Promise<Uint8Array> {
  return (await exportToGltfInternal(nodes, palette, voxelsPerMeter, clips, options, true)) as Uint8Array;
}

/**
 * Exports complete scene with hierarchy, materials, and AnimationClips to self-contained glTF 2.0 JSON (.gltf)
 */
export async function exportToGltfJson(
  nodes: SceneNode[],
  palette: PaletteColor[],
  voxelsPerMeter = 1,
  clips?: AnimationClip[],
  options: GlbExportOptions = {}
): Promise<string> {
  return (await exportToGltfInternal(nodes, palette, voxelsPerMeter, clips, options, false)) as string;
}

/**
 * Exports all visible voxel nodes into a binary STL file for 3D printing.
 * Default scale converts 1 voxel = 2 mm (or derived from voxelsPerMeter * 1000 mm).
 */
export function exportToStl(
  nodes: SceneNode[],
  palette: PaletteColor[],
  voxelsPerMeter = 16
): Uint8Array {
  const safeVpm = voxelsPerMeter > 0 ? voxelsPerMeter : 16;
  // STL slicers (Cura, PrusaSlicer, Bambu Studio) interpret 1 STL unit as 1 millimeter
  const mmPerVoxel = Math.max(0.25, 1000 / safeVpm);

  const rootGroup = new THREE.Group();
  const groupMap = new Map<string, THREE.Group>();
  const meshEntries: { mesh: THREE.Mesh; geo: THREE.BufferGeometry }[] = [];

  nodes.forEach(node => {
    const grp = new THREE.Group();
    grp.position.set(node.position[0], node.position[1], node.position[2]);
    grp.rotation.set(
      THREE.MathUtils.degToRad(node.rotation[0]),
      THREE.MathUtils.degToRad(node.rotation[1]),
      THREE.MathUtils.degToRad(node.rotation[2])
    );
    grp.visible = node.visible;
    groupMap.set(node.id, grp);

    if (node.visible && !node.isController && node.voxels.length > 0) {
      const meshData = buildGreedyMesh(node.voxels, node.size, palette, node.pivot, 'greedy');
      if (meshData.triangleCount > 0) {
        const geo = createGeometryFromMeshData(meshData);
        const mesh = new THREE.Mesh(geo);
        grp.add(mesh);
        meshEntries.push({ mesh, geo });
      }
    }
  });

  nodes.forEach(node => {
    const grp = groupMap.get(node.id)!;
    if (node.parentId && groupMap.has(node.parentId)) {
      groupMap.get(node.parentId)!.add(grp);
    } else {
      rootGroup.add(grp);
    }
  });

  rootGroup.updateMatrixWorld(true);

  let totalTris = 0;
  for (const { geo } of meshEntries) {
    const idx = geo.getIndex();
    const pos = geo.getAttribute('position');
    totalTris += idx ? Math.floor(idx.count / 3) : Math.floor((pos?.count || 0) / 3);
  }

  const buffer = new ArrayBuffer(84 + totalTris * 50);
  const view = new DataView(buffer);
  const header = 'VoxelBench Binary STL (1 unit = 1 mm)';
  for (let i = 0; i < header.length && i < 80; i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, totalTris, true);

  let offset = 84;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const norm = new THREE.Vector3();

  for (const { mesh, geo } of meshEntries) {
    const mat = mesh.matrixWorld;
    const pos = geo.getAttribute('position');
    const idx = geo.getIndex();
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(mat).multiplyScalar(mmPerVoxel);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mat).multiplyScalar(mmPerVoxel);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mat).multiplyScalar(mmPerVoxel);

      // Convert Y-up (Three.js) to Z-up (standard 3D printing STL convention)
      const ax = vA.x, ay = -vA.z, az = vA.y;
      const bx = vB.x, by = -vB.z, bz = vB.y;
      const cx = vC.x, cy = -vC.z, cz = vC.y;

      ab.set(bx - ax, by - ay, bz - az);
      ac.set(cx - ax, cy - ay, cz - az);
      norm.crossVectors(ab, ac).normalize();

      view.setFloat32(offset, norm.x, true); offset += 4;
      view.setFloat32(offset, norm.y, true); offset += 4;
      view.setFloat32(offset, norm.z, true); offset += 4;

      view.setFloat32(offset, ax, true); offset += 4;
      view.setFloat32(offset, ay, true); offset += 4;
      view.setFloat32(offset, az, true); offset += 4;

      view.setFloat32(offset, bx, true); offset += 4;
      view.setFloat32(offset, by, true); offset += 4;
      view.setFloat32(offset, bz, true); offset += 4;

      view.setFloat32(offset, cx, true); offset += 4;
      view.setFloat32(offset, cy, true); offset += 4;
      view.setFloat32(offset, cz, true); offset += 4;

      view.setUint16(offset, 0, true); offset += 2;
    }
    geo.dispose();
  }

  return new Uint8Array(buffer);
}

/**
 * Converts a 2D PNG/WebP pixel-art image into a quantized 3D extruded Voxel SceneNode + Palette.
 */
export async function importPngToVoxelNode(
  file: File,
  maxDimension: number = 32,
  extrusionDepth: number = 2
): Promise<{ nodes: SceneNode[]; palette: PaletteColor[]; name: string }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
    const W = Math.max(1, Math.min(128, Math.round(img.width * scale)));
    const H = Math.max(1, Math.min(128, Math.round(img.height * scale)));
    const D = Math.max(1, Math.min(16, Math.round(extrusionDepth)));

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H);

    const imgData = ctx.getImageData(0, 0, W, H).data;
    const palette = generateDefaultPalette();
    const colorMap = new Map<string, number>();
    let nextSlot = 1;

    const findOrAddColor = (r: number, g: number, b: number): number => {
      // Quantize gently to 5-bit per channel so photos/antialiased sprites fit comfortably in 255 colors
      const qr = Math.min(255, Math.round(r / 8) * 8);
      const qg = Math.min(255, Math.round(g / 8) * 8);
      const qb = Math.min(255, Math.round(b / 8) * 8);
      const key = `${qr},${qg},${qb}`;
      const existing = colorMap.get(key);
      if (existing !== undefined) return existing;

      if (nextSlot <= 255) {
        const idx = nextSlot++;
        palette[idx] = {
          r: qr,
          g: qg,
          b: qb,
          a: 255,
          hex: rgbToHex(qr, qg, qb),
          materialType: 'diffuse',
          roughness: 0.72,
          metalness: 0,
          emissive: 0,
        };
        colorMap.set(key, idx);
        return idx;
      }

      // Fallback: nearest color already in palette
      let bestIdx = 1;
      let bestDist = Infinity;
      for (let i = 1; i <= 255; i++) {
        const c = palette[i];
        const dr = c.r - r;
        const dg = c.g - g;
        const db = c.b - b;
        const d = dr * dr + dg * dg + db * db;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const voxels = new Uint8Array(W * H * D);
    const WH = W * H;

    for (let py = 0; py < H; py++) {
      const vy = H - 1 - py; // Flip image Y to 3D Y-up
      for (let px = 0; px < W; px++) {
        const off = (py * W + px) * 4;
        const alpha = imgData[off + 3];
        if (alpha < 80) continue;
        const colorIdx = findOrAddColor(imgData[off], imgData[off + 1], imgData[off + 2]);
        for (let z = 0; z < D; z++) {
          voxels[px + vy * W + z * WH] = colorIdx;
        }
      }
    }

    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'Sprite';
    const node: SceneNode = {
      id: `node-sprite-${Date.now().toString(36)}`,
      name: baseName,
      parentId: null,
      children: [],
      size: [W, H, D],
      voxels,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [Math.floor(W / 2), 0, Math.floor(D / 2)],
      visible: true,
      locked: false,
      keyframes: [],
    };

    return { nodes: [node], palette, name: baseName };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Exports all visible voxel SceneNodes to Qubicle Binary (.qb) format (version 1.1.0.0, RGBA, right-handed Z-axis).
 */
export function exportToQb(nodes: SceneNode[], palette: PaletteColor[]): Uint8Array {
  const validNodes = nodes.filter(n => !n.isController && n.visible && n.voxels.length > 0);
  const encoder = new TextEncoder();

  // Compute exact byte size first
  let totalBytes = 24; // 6 x uint32 header
  const prepared = validNodes.map((n, idx) => {
    const rawName = (n.name || `Matrix_${idx}`).slice(0, 250);
    const nameBytes = encoder.encode(rawName);
    const [W, H, D] = n.size;
    totalBytes += 1 + nameBytes.length + 24 + W * H * D * 4;
    return { node: n, nameBytes };
  });

  const buffer = new ArrayBuffer(totalBytes);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let off = 0;

  // QB Header
  view.setUint32(off, 0x00000101, true); off += 4; // version 1.1.0.0
  view.setUint32(off, 0, true); off += 4;          // colorFormat: 0 = RGBA
  view.setUint32(off, 1, true); off += 4;          // zAxisOrientation: 1 = right-handed
  view.setUint32(off, 0, true); off += 4;          // compressed: 0 = uncompressed
  view.setUint32(off, 0, true); off += 4;          // visibilityMaskEncoded: 0 = alpha 0/255
  view.setUint32(off, prepared.length, true); off += 4;

  for (const { node, nameBytes } of prepared) {
    const [W, H, D] = node.size;
    const WH = W * H;

    view.setUint8(off++, nameBytes.length);
    bytes.set(nameBytes, off);
    off += nameBytes.length;

    view.setUint32(off, W, true); off += 4;
    view.setUint32(off, H, true); off += 4;
    view.setUint32(off, D, true); off += 4;

    const posX = Math.round(node.position[0] - node.pivot[0]);
    const posY = Math.round(node.position[1] - node.pivot[1]);
    const posZ = Math.round(node.position[2] - node.pivot[2]);
    view.setInt32(off, posX, true); off += 4;
    view.setInt32(off, posY, true); off += 4;
    view.setInt32(off, posZ, true); off += 4;

    for (let z = 0; z < D; z++) {
      const zOff = z * WH;
      for (let y = 0; y < H; y++) {
        const yzOff = zOff + y * W;
        for (let x = 0; x < W; x++) {
          const cIdx = node.voxels[yzOff + x];
          if (cIdx === 0) {
            view.setUint32(off, 0, true);
          } else {
            const pal = palette[cIdx] || palette[1];
            bytes[off] = pal.r & 0xff;
            bytes[off + 1] = pal.g & 0xff;
            bytes[off + 2] = pal.b & 0xff;
            bytes[off + 3] = 255;
          }
          off += 4;
        }
      }
    }
  }

  return bytes;
}

/**
 * Parses a Qubicle Binary (.qb) file (supports both uncompressed and RLE compressed matrices, RGBA & BGRA).
 */
export function parseQbFile(
  buffer: ArrayBuffer,
  defaultName = 'Qubicle Model'
): { nodes: SceneNode[]; palette: PaletteColor[] } {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder();
  if (buffer.byteLength < 24) {
    throw new Error('Invalid .qb file (too small).');
  }

  let off = 0;
  off += 4; // version
  const colorFormat = view.getUint32(off, true); off += 4; // 0 = RGBA, 1 = BGRA
  const zAxisOrientation = view.getUint32(off, true); off += 4; // 0 = left, 1 = right
  const compressed = view.getUint32(off, true); off += 4;
  off += 4; // visibilityMaskEncoded
  const numMatrices = view.getUint32(off, true); off += 4;

  const palette: PaletteColor[] = [
    { r: 0, g: 0, b: 0, a: 0, hex: '#000000', roughness: 0.6, metalness: 0, emissive: 0 },
  ];
  const colorMap = new Map<number, number>();

  const findOrAddColor = (r: number, g: number, b: number): number => {
    const qR = Math.round(r / 4) * 4;
    const qG = Math.round(g / 4) * 4;
    const qB = Math.round(b / 4) * 4;
    const key = (qR << 16) | (qG << 8) | qB;
    const existing = colorMap.get(key);
    if (existing !== undefined) return existing;
    if (palette.length < 256) {
      const idx = palette.length;
      palette.push({
        r,
        g,
        b,
        a: 255,
        hex: rgbToHex(r, g, b),
        materialType: 'diffuse',
        roughness: 0.6,
        metalness: 0,
        emissive: 0,
      });
      colorMap.set(key, idx);
      return idx;
    }
    let bestIdx = 1;
    let bestDist = Infinity;
    for (let i = 1; i < palette.length; i++) {
      const c = palette[i];
      const d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const decodePixelColor = (packed: number): number => {
    const c0 = packed & 0xff;
    const c1 = (packed >>> 8) & 0xff;
    const c2 = (packed >>> 16) & 0xff;
    const alpha = (packed >>> 24) & 0xff;
    if (alpha === 0) return 0;
    const r = colorFormat === 1 ? c2 : c0;
    const g = c1;
    const b = colorFormat === 1 ? c0 : c2;
    return findOrAddColor(r, g, b);
  };

  const CODEFLAG = 2;
  const NEXTSLICEFLAG = 6;
  const nodes: SceneNode[] = [];

  for (let m = 0; m < numMatrices && off < buffer.byteLength; m++) {
    const nameLen = view.getUint8(off++);
    const name = nameLen > 0
      ? decoder.decode(bytes.subarray(off, off + nameLen))
      : `${defaultName} ${m + 1}`;
    off += nameLen;

    const W = Math.max(1, Math.min(256, view.getUint32(off, true))); off += 4;
    const H = Math.max(1, Math.min(256, view.getUint32(off, true))); off += 4;
    const D = Math.max(1, Math.min(256, view.getUint32(off, true))); off += 4;
    const posX = view.getInt32(off, true); off += 4;
    const posY = view.getInt32(off, true); off += 4;
    const posZ = view.getInt32(off, true); off += 4;

    const voxels = new Uint8Array(W * H * D);
    const WH = W * H;

    if (compressed === 0) {
      for (let z = 0; z < D; z++) {
        const dz = zAxisOrientation === 0 ? D - 1 - z : z;
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            if (off + 4 > buffer.byteLength) break;
            const packed = view.getUint32(off, true);
            off += 4;
            const colIdx = decodePixelColor(packed);
            if (colIdx > 0) {
              voxels[x + y * W + dz * WH] = colIdx;
            }
          }
        }
      }
    } else {
      for (let z = 0; z < D; z++) {
        const dz = zAxisOrientation === 0 ? D - 1 - z : z;
        let index = 0;
        while (off + 4 <= buffer.byteLength) {
          const data = view.getUint32(off, true);
          off += 4;
          if (data === NEXTSLICEFLAG) break;
          if (data === CODEFLAG) {
            if (off + 8 > buffer.byteLength) break;
            const count = view.getUint32(off, true); off += 4;
            const packed = view.getUint32(off, true); off += 4;
            const colIdx = decodePixelColor(packed);
            for (let j = 0; j < count; j++) {
              const x = index % W;
              const y = Math.floor(index / W);
              if (colIdx > 0 && x < W && y < H) {
                voxels[x + y * W + dz * WH] = colIdx;
              }
              index++;
            }
          } else {
            const x = index % W;
            const y = Math.floor(index / W);
            const colIdx = decodePixelColor(data);
            if (colIdx > 0 && x < W && y < H) {
              voxels[x + y * W + dz * WH] = colIdx;
            }
            index++;
          }
        }
      }
    }

    const pivotX = Math.floor(W / 2);
    const pivotZ = Math.floor(D / 2);
    nodes.push({
      id: `node-qb-${Date.now().toString(36)}-${m}`,
      name: name || `${defaultName} ${m + 1}`,
      parentId: null,
      children: [],
      size: [W, H, D],
      voxels,
      position: [posX + pivotX, Math.max(0, posY), posZ + pivotZ],
      rotation: [0, 0, 0],
      pivot: [pivotX, 0, pivotZ],
      visible: true,
      locked: false,
      keyframes: [],
    });
  }

  if (nodes.length === 0) {
    throw new Error('No voxel matrices found in .qb file.');
  }
  while (palette.length < 16) {
    palette.push({ r: 128, g: 128, b: 128, a: 255, hex: '#808080', roughness: 0.6, metalness: 0, emissive: 0 });
  }
  return { nodes, palette };
}

/**
 * Converts a grayscale heightmap PNG/WebP into a layered 3D Voxel Terrain SceneNode
 * (water basins, sand/shore, grass, rocky slopes, snow peaks).
 */
export async function importHeightmapToVoxelNode(
  file: File,
  resolution: number = 64,
  maxHeight: number = 28
): Promise<{ nodes: SceneNode[]; palette: PaletteColor[]; name: string }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode heightmap image.'));
      el.src = bitmapUrl;
    });

    const W = Math.max(8, Math.min(128, Math.round(resolution)));
    const D = Math.max(8, Math.min(128, Math.round(resolution * (img.naturalHeight / Math.max(1, img.naturalWidth)))));
    const H = Math.max(4, Math.min(96, Math.round(maxHeight)));

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = D;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, W, D);
    const data = ctx.getImageData(0, 0, W, D).data;

    // Curated natural terrain palette
    const palette: PaletteColor[] = [
      { r: 0, g: 0, b: 0, a: 0, hex: '#000000', roughness: 0.6, metalness: 0, emissive: 0 },
      { r: 64, g: 70, b: 78, a: 255, hex: '#40464e', materialType: 'diffuse', roughness: 0.85, metalness: 0, emissive: 0 }, // 1 bedrock/stone
      { r: 108, g: 82, b: 58, a: 255, hex: '#6c523a', materialType: 'diffuse', roughness: 0.82, metalness: 0, emissive: 0 }, // 2 dirt
      { r: 214, g: 194, b: 140, a: 255, hex: '#d6c28c', materialType: 'diffuse', roughness: 0.8, metalness: 0, emissive: 0 }, // 3 sand
      { r: 78, g: 148, b: 64, a: 255, hex: '#4e9440', materialType: 'diffuse', roughness: 0.78, metalness: 0, emissive: 0 }, // 4 grass
      { r: 60, g: 122, b: 52, a: 255, hex: '#3c7a34', materialType: 'diffuse', roughness: 0.8, metalness: 0, emissive: 0 }, // 5 highland grass
      { r: 122, g: 128, b: 136, a: 255, hex: '#7a8088', materialType: 'diffuse', roughness: 0.86, metalness: 0, emissive: 0 }, // 6 alpine rock
      { r: 238, g: 244, b: 250, a: 255, hex: '#eef4fa', materialType: 'diffuse', roughness: 0.55, metalness: 0, emissive: 0 }, // 7 snow
      { r: 44, g: 132, b: 204, a: 180, hex: '#2c84cc', materialType: 'water', roughness: 0.06, metalness: 0, emissive: 0, opacity: 0.68, ior: 1.33 }, // 8 water
    ];

    const voxels = new Uint8Array(W * H * D);
    const WH = W * H;
    const waterLevel = Math.max(1, Math.floor(H * 0.14));

    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const off = (z * W + x) * 4;
        const lum = (0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2]) / 255;
        const colH = Math.max(1, Math.min(H, Math.round(lum * (H - 1)) + 1));

        for (let y = 0; y < colH; y++) {
          let colorIdx = 1; // deep stone
          if (y === colH - 1) {
            if (colH <= waterLevel + 1) colorIdx = 3; // shore sand
            else if (lum >= 0.82) colorIdx = 7; // snow cap
            else if (lum >= 0.64) colorIdx = 6; // alpine rock
            else if (lum >= 0.45) colorIdx = 5; // dark highland grass
            else colorIdx = 4; // lush grass
          } else if (y >= colH - 3 && lum < 0.68) {
            colorIdx = colH <= waterLevel + 1 ? 3 : 2; // dirt/sand sub-layer
          }
          voxels[x + y * W + z * WH] = colorIdx;
        }

        // Fill shallow basins with translucent water
        if (colH <= waterLevel) {
          for (let y = colH; y <= waterLevel; y++) {
            voxels[x + y * W + z * WH] = 8;
          }
        }
      }
    }

    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'Terrain';
    const node: SceneNode = {
      id: `node-heightmap-${Date.now().toString(36)}`,
      name: baseName,
      parentId: null,
      children: [],
      size: [W, H, D],
      voxels,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      pivot: [Math.floor(W / 2), 0, Math.floor(D / 2)],
      visible: true,
      locked: false,
      keyframes: [],
    };
    return { nodes: [node], palette, name: baseName };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Voxelizes a 3D mesh file (.glb, .gltf, .obj, or .stl) into a colored VoxelBench SceneNode
 * at the requested target resolution (e.g. 32 / 48 / 64 / 96 vx) with surface rasterization + color sampling.
 */
export async function importMeshToVoxelNode(
  fileOrFiles: File | File[],
  resolution: number = 48
): Promise<{ nodes: SceneNode[]; palette: PaletteColor[]; name: string }> {
  const fileList = Array.isArray(fileOrFiles) ? fileOrFiles : [fileOrFiles];
  if (fileList.length === 0) {
    throw new Error('No 3D mesh file selected.');
  }
  const primaryFile = fileList[0];
  const ext = primaryFile.name.split('.').pop()?.toLowerCase() || '';

  let rootObject: THREE.Object3D;
  const resolvedName = primaryFile.name.replace(/\.[^/.]+$/, '') || 'Voxelized Mesh';
  const buffer = await primaryFile.arrayBuffer();

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    rootObject = gltf.scene;
  } else if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    rootObject = new OBJLoader().parse(text);
  } else if (ext === 'stl') {
    const geom = new STLLoader().parse(buffer);
    const mat = new THREE.MeshStandardMaterial({ color: 0xb8c4d4 });
    rootObject = new THREE.Mesh(geom, mat);
  } else {
    throw new Error('Unsupported 3D mesh format. Use .glb, .gltf, .obj, or .stl.');
  }

  rootObject.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(rootObject);
  if (bbox.isEmpty()) {
    throw new Error('The 3D mesh contains no geometry.');
  }

  const sizeVec = new THREE.Vector3();
  bbox.getSize(sizeVec);
  const maxDim = Math.max(sizeVec.x, sizeVec.y, sizeVec.z, 1e-5);
  const targetMax = Math.max(8, Math.min(128, Math.round(resolution)));
  const scale = (targetMax - 1) / maxDim;

  const W = Math.max(1, Math.min(128, Math.ceil(sizeVec.x * scale) + 1));
  const H = Math.max(1, Math.min(128, Math.ceil(sizeVec.y * scale) + 1));
  const D = Math.max(1, Math.min(128, Math.ceil(sizeVec.z * scale) + 1));
  const WH = W * H;
  const voxels = new Uint8Array(W * H * D);

  const palette: PaletteColor[] = [
    { r: 0, g: 0, b: 0, a: 0, hex: '#000000', roughness: 0.6, metalness: 0, emissive: 0 },
  ];
  const colorMap = new Map<number, number>();
  const findOrAddColor = (r: number, g: number, b: number): number => {
    const qR = Math.round(r / 8) * 8;
    const qG = Math.round(g / 8) * 8;
    const qB = Math.round(b / 8) * 8;
    const key = (qR << 16) | (qG << 8) | qB;
    const existing = colorMap.get(key);
    if (existing !== undefined) return existing;
    if (palette.length < 256) {
      const idx = palette.length;
      palette.push({
        r,
        g,
        b,
        a: 255,
        hex: rgbToHex(r, g, b),
        materialType: 'diffuse',
        roughness: 0.6,
        metalness: 0,
        emissive: 0,
      });
      colorMap.set(key, idx);
      return idx;
    }
    let bestIdx = 1;
    let bestDist = Infinity;
    for (let i = 1; i < palette.length; i++) {
      const c = palette[i];
      const d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  // Optional diffuse texture pixel reader cache
  const texCanvasCache = new Map<THREE.Texture, { data: Uint8ClampedArray; w: number; h: number } | null>();
  const getTexPixels = (tex: THREE.Texture | null | undefined) => {
    if (!tex) return null;
    if (texCanvasCache.has(tex)) return texCanvasCache.get(tex) || null;
    const img: any = tex.image;
    if (!img || !img.width || !img.height) {
      texCanvasCache.set(tex, null);
      return null;
    }
    try {
      const c = document.createElement('canvas');
      c.width = Math.min(512, img.width);
      c.height = Math.min(512, img.height);
      const ctx = c.getContext('2d');
      if (!ctx) {
        texCanvasCache.set(tex, null);
        return null;
      }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const result = { data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      texCanvasCache.set(tex, result);
      return result;
    } catch {
      texCanvasCache.set(tex, null);
      return null;
    }
  };

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  rootObject.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const geom = obj.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr) return;
    const colAttr = geom.getAttribute('color');
    const uvAttr = geom.getAttribute('uv');
    const idxAttr = geom.getIndex();

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matColor = (mat as any)?.color instanceof THREE.Color
      ? (mat as any).color as THREE.Color
      : new THREE.Color(0xb8c4d4);
    const texPixels = getTexPixels((mat as any)?.map);

    const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
    const matWorld = obj.matrixWorld;

    for (let t = 0; t < triCount; t++) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(posAttr, i0).applyMatrix4(matWorld);
      vB.fromBufferAttribute(posAttr, i1).applyMatrix4(matWorld);
      vC.fromBufferAttribute(posAttr, i2).applyMatrix4(matWorld);

      // Transform to voxel-space [0..W-1]
      const ax = (vA.x - bbox.min.x) * scale;
      const ay = (vA.y - bbox.min.y) * scale;
      const az = (vA.z - bbox.min.z) * scale;
      const bx = (vB.x - bbox.min.x) * scale;
      const by = (vB.y - bbox.min.y) * scale;
      const bz = (vB.z - bbox.min.z) * scale;
      const cx = (vC.x - bbox.min.x) * scale;
      const cy = (vC.y - bbox.min.y) * scale;
      const cz = (vC.z - bbox.min.z) * scale;

      const edge1 = Math.hypot(bx - ax, by - ay, bz - az);
      const edge2 = Math.hypot(cx - ax, cy - ay, cz - az);
      const edge3 = Math.hypot(cx - bx, cy - by, cz - bz);
      const steps = Math.max(1, Math.min(64, Math.ceil(Math.max(edge1, edge2, edge3) * 1.6)));

      // Pre-read triangle color fallback
      let baseR = matColor.r;
      let baseG = matColor.g;
      let baseB = matColor.b;
      if (colAttr) {
        tmpCol.setRGB(
          (colAttr.getX(i0) + colAttr.getX(i1) + colAttr.getX(i2)) / 3,
          (colAttr.getY(i0) + colAttr.getY(i1) + colAttr.getY(i2)) / 3,
          (colAttr.getZ(i0) + colAttr.getZ(i1) + colAttr.getZ(i2)) / 3
        );
        baseR *= tmpCol.r;
        baseG *= tmpCol.g;
        baseB *= tmpCol.b;
      }

      const u0 = uvAttr ? uvAttr.getX(i0) : 0;
      const v0 = uvAttr ? uvAttr.getY(i0) : 0;
      const u1 = uvAttr ? uvAttr.getX(i1) : 0;
      const v1 = uvAttr ? uvAttr.getY(i1) : 0;
      const u2 = uvAttr ? uvAttr.getX(i2) : 0;
      const v2 = uvAttr ? uvAttr.getY(i2) : 0;

      for (let su = 0; su <= steps; su++) {
        const fu = su / steps;
        const maxSv = steps - su;
        for (let sv = 0; sv <= maxSv; sv++) {
          const fv = sv / steps;
          const fw = 1 - fu - fv;
          const vx = Math.round(fw * ax + fu * bx + fv * cx);
          const vy = Math.round(fw * ay + fu * by + fv * cy);
          const vz = Math.round(fw * az + fu * bz + fv * cz);
          if (vx < 0 || vx >= W || vy < 0 || vy >= H || vz < 0 || vz >= D) continue;

          let r = baseR;
          let g = baseG;
          let b = baseB;
          if (texPixels && uvAttr) {
            const uu = ((fw * u0 + fu * u1 + fv * u2) % 1 + 1) % 1;
            const vv = ((fw * v0 + fu * v1 + fv * v2) % 1 + 1) % 1;
            const tx = Math.min(texPixels.w - 1, Math.floor(uu * texPixels.w));
            const ty = Math.min(texPixels.h - 1, Math.floor((1 - vv) * texPixels.h));
            const pOff = (ty * texPixels.w + tx) * 4;
            r *= texPixels.data[pOff] / 255;
            g *= texPixels.data[pOff + 1] / 255;
            b *= texPixels.data[pOff + 2] / 255;
          }

          tmpCol.setRGB(r, g, b);
          const srgb = tmpCol.clone().convertLinearToSRGB();
          const cIdx = findOrAddColor(
            Math.round(Math.max(0, Math.min(1, srgb.r)) * 255),
            Math.round(Math.max(0, Math.min(1, srgb.g)) * 255),
            Math.round(Math.max(0, Math.min(1, srgb.b)) * 255)
          );
          voxels[vx + vy * W + vz * WH] = cIdx;
        }
      }
    }
  });

  if (palette.length < 2) {
    palette.push({ r: 184, g: 196, b: 212, a: 255, hex: '#b8c4d4', roughness: 0.6, metalness: 0, emissive: 0 });
  }

  const baseName = resolvedName;
  const node: SceneNode = {
    id: `node-mesh-${Date.now().toString(36)}`,
    name: baseName,
    parentId: null,
    children: [],
    size: [W, H, D],
    voxels,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [Math.floor(W / 2), 0, Math.floor(D / 2)],
    visible: true,
    locked: false,
    keyframes: [],
  };

  return { nodes: [node], palette, name: baseName };
}



