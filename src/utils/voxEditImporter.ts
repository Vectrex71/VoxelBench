/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { unzipSync } from 'fflate';
import { AnimationClip, KeyframeEasing, NodeKeyframe, PaletteColor, SceneNode } from '../types/voxel';
import { generateDefaultPalette, rgbToHex } from './palette';

const VOXEDIT_FPS = 24;
const EMPTY_PALETTE = 0xff;
const MAX_VXM_DIM = 512;

interface VirtualFile {
  path: string; // normalized forward-slash lowercase path
  baseName: string; // lowercase filename without directory
  originalName: string;
  data: Uint8Array;
}

class BinaryReader {
  private view: DataView;
  private bytes: Uint8Array;
  public offset = 0;

  constructor(buffer: Uint8Array) {
    this.bytes = buffer;
    this.view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  }

  remaining(): number {
    return this.bytes.byteLength - this.offset;
  }

  eof(): boolean {
    return this.offset >= this.bytes.byteLength;
  }

  private ensure(n: number, label: string): void {
    if (this.offset + n > this.bytes.byteLength) {
      throw new Error(`Unexpected end of stream while reading ${label} (offset ${this.offset}/${this.bytes.byteLength}).`);
    }
  }

  skip(n: number): void {
    if (n < 0 || this.offset + n > this.bytes.byteLength) {
      throw new Error(`Cannot skip ${n} bytes at offset ${this.offset}/${this.bytes.byteLength}.`);
    }
    this.offset += n;
  }

  peekUint8(): number {
    if (this.offset >= this.bytes.byteLength) return 0;
    return this.bytes[this.offset];
  }

  readUint8(): number {
    this.ensure(1, 'uint8');
    return this.bytes[this.offset++];
  }

  readBool(): boolean {
    return this.readUint8() !== 0;
  }

  readUint32(): number {
    this.ensure(4, 'uint32');
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readInt32(): number {
    this.ensure(4, 'int32');
    const v = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readFloat32(): number {
    this.ensure(4, 'float32');
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readVec3(): [number, number, number] {
    return [this.readFloat32(), this.readFloat32(), this.readFloat32()];
  }

  readQuat(): [number, number, number, number] {
    return [this.readFloat32(), this.readFloat32(), this.readFloat32(), this.readFloat32()];
  }

  readNullTerminatedString(maxLen = 1024): string {
    const start = this.offset;
    let len = 0;
    while (len < maxLen && this.offset < this.bytes.byteLength) {
      const b = this.bytes[this.offset++];
      if (b === 0) break;
      len++;
    }
    const slice = this.bytes.subarray(start, start + len);
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(slice);
    } catch {
      let s = '';
      for (let i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i]);
      return s;
    }
  }
}

interface VxmMaterial {
  r: number;
  g: number;
  b: number;
  a: number;
  emissive: boolean;
}

interface VxmLayer {
  name: string;
  visible: boolean;
  /** Local indices stored as (matIdx + 1) in 1..255; 0 = empty */
  voxels: Uint8Array;
}

export interface ParsedVxm {
  version: number;
  size: [number, number, number];
  normalizedPivot: [number, number, number];
  materials: VxmMaterial[];
  layers: VxmLayer[];
}

interface VxrRawKeyframe {
  frame: number;
  interpolation: number;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
}

interface VxrParsedNode {
  id: string; // generated SceneNode ID
  name: string;
  vxmFilename: string;
  visible: boolean;
  fallbackPosition: [number, number, number];
  fallbackRotationDeg: [number, number, number];
  embeddedAnimName?: string;
  embeddedKeyframes?: VxrRawKeyframe[];
  children: VxrParsedNode[];
  /** Populated once companion VXM is loaded */
  vxm?: ParsedVxm;
}

interface ParsedVxr {
  version: number;
  defaultAnim: string;
  roots: VxrParsedNode[];
}

export interface VoxEditImportResult {
  nodes: SceneNode[];
  palette: PaletteColor[];
  name: string;
  clips: AnimationClip[];
  activeClipId?: string;
  summary: string;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;
const round3 = (v: number): number => Math.round(v * 1000) / 1000;
const radToDeg = (rad: number): number => round2((rad * 180) / Math.PI);

function mapVoxEditInterpolation(interp: number): KeyframeEasing {
  // vengi / VoxEdit table:
  // 0: Instant, 1: Linear, 2: QuadEaseIn, 3: QuadEaseOut, 4: QuadEaseInOut,
  // 5: CubicEaseIn, 6: CubicEaseOut, 7: CubicEaseInOut
  switch (interp) {
    case 0:
      return 'step';
    case 2:
    case 5:
      return 'easeIn';
    case 3:
    case 6:
      return 'easeOut';
    case 4:
    case 7:
      return 'easeInOut';
    case 1:
    default:
      return 'linear';
  }
}

function quatToEulerDeg(qx: number, qy: number, qz: number, qw: number): [number, number, number] {
  const q = new THREE.Quaternion(qx, qy, qz, qw);
  if (q.lengthSq() < 1e-8) return [0, 0, 0];
  q.normalize();
  const euler = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return [radToDeg(euler.x), radToDeg(euler.y), radToDeg(euler.z)];
}

/**
 * Parses a Sandbox VoxEdit .vxm binary file (versions 3 through 13 / VXM3..VXMD).
 */
export function parseVxmBuffer(bytes: Uint8Array, fallbackName = 'Model'): ParsedVxm {
  const r = new BinaryReader(bytes);
  const m0 = r.readUint8();
  const m1 = r.readUint8();
  const m2 = r.readUint8();
  const m3 = r.readUint8();

  if (m0 !== 0x56 || m1 !== 0x58 || m2 !== 0x4d) {
    const tag = String.fromCharCode(m0, m1, m2, m3);
    throw new Error(`Invalid .vxm header "${tag}". Expected VXM3..VXMD.`);
  }

  let version = -1;
  if (m3 >= 0x30 && m3 <= 0x39) {
    version = m3 - 0x30;
  } else if (m3 >= 0x41 && m3 <= 0x44) {
    version = 10 + (m3 - 0x41); // A=10, B=11, C=12, D=13
  }
  if (version < 3 || version > 13) {
    throw new Error(`Unsupported .vxm version (${String.fromCharCode(m3)}).`);
  }

  let sx = 0;
  let sy = 0;
  let sz = 0;
  const normalizedPivot: [number, number, number] = [0.5, 0.0, 0.5];

  if (version >= 6) {
    sx = r.readUint32();
    sy = r.readUint32();
    sz = r.readUint32();
  }

  if (version >= 5) {
    normalizedPivot[0] = r.readFloat32();
    normalizedPivot[1] = r.readFloat32();
    normalizedPivot[2] = r.readFloat32();
    if (version <= 10) {
      normalizedPivot[0] = 1.0 - normalizedPivot[0];
    }
  }

  if (version >= 9) {
    const hasSurface = r.readUint8();
    if (hasSurface) {
      const startx = r.readUint32();
      const starty = r.readUint32();
      const startz = r.readUint32();
      const endx = r.readUint32();
      const endy = r.readUint32();
      const endz = r.readUint32();
      const normal = r.readUint32();
      let skipWidth = 0;
      let skipHeight = 0;
      if (version >= 10) {
        skipWidth = r.readUint32();
        skipHeight = r.readUint32();
      } else {
        if (normal === 0 || normal === 1) {
          skipWidth = Math.max(0, endz - startz);
          skipHeight = Math.max(0, endy - starty);
        } else if (normal === 2 || normal === 3) {
          skipWidth = Math.max(0, endx - startx);
          skipHeight = Math.max(0, endz - startz);
        } else {
          skipWidth = Math.max(0, endx - startx);
          skipHeight = Math.max(0, endy - starty);
        }
      }
      r.skip(skipWidth * skipHeight);
    }
  }

  if (version >= 8 && version <= 12) {
    // LOD scale + LOD pivot (4 floats)
    r.skip(16);
  }

  const lodLevels = version >= 7 && version <= 12 ? r.readUint32() : 1;
  for (let lod = 0; lod < lodLevels; lod++) {
    const texW = r.readUint32();
    const texH = r.readUint32();
    if (texW > 4096 || texH > 4096) {
      throw new Error(`Invalid .vxm texture dimensions (${texW}×${texH}).`);
    }

    if (version >= 11) {
      const pixelSize = r.readUint32();
      r.skip(pixelSize);
    } else if (version === 3) {
      while (true) {
        const b = r.readUint8();
        if (b === 0) break;
        r.skip(3);
      }
    } else {
      const texAmount = r.readUint32();
      if (texAmount > 0xffff) {
        throw new Error(`Invalid .vxm texture count (${texAmount}).`);
      }
      for (let t = 0; t < texAmount; t++) {
        r.readNullTerminatedString(1024);
        if (version >= 6) {
          const texZipped = r.readUint32();
          r.skip(texZipped);
        } else {
          while (true) {
            const stride = r.readUint8();
            if (stride === 0) break;
            r.skip(3);
          }
        }
      }
    }

    // 6 baked face quad streams (each quad = 4 vertices × 20 bytes)
    for (let face = 0; face < 6; face++) {
      const quadAmount = r.readUint32();
      if (quadAmount > 0x40000) {
        throw new Error(`Invalid .vxm quad count (${quadAmount}).`);
      }
      r.skip(quadAmount * 4 * 20);
    }
  }

  if (version <= 5) {
    sx = r.readUint32();
    sy = r.readUint32();
    sz = r.readUint32();
  }

  if (sx < 1 || sy < 1 || sz < 1 || sx > MAX_VXM_DIM || sy > MAX_VXM_DIM || sz > MAX_VXM_DIM) {
    throw new Error(`Invalid .vxm volume size (${sx}×${sy}×${sz}).`);
  }

  if (version >= 11) {
    // 256×4 albedo RGBA + 256×4 emissive RGBA
    r.skip(256 * 4 * 2);
    const chunkAmount = r.readUint8();
    for (let i = 0; i < chunkAmount; i++) {
      r.readNullTerminatedString(1024);
      r.skip(2); // offset + length
    }
  }

  const materialAmount = r.readUint8();
  const materials: VxmMaterial[] = [];
  for (let i = 0; i < materialAmount; i++) {
    const b = r.readUint8();
    const g = r.readUint8();
    const red = r.readUint8();
    const a = r.readUint8();
    let emissive = false;
    if (version > 3) {
      emissive = r.readUint8() !== 0;
    }
    materials.push({ r: red, g, b, a, emissive });
  }

  const maxModels = version >= 12 ? r.readUint8() : 1;
  const layers: VxmLayer[] = [];
  const totalVoxels = sx * sy * sz;

  for (let m = 0; m < maxModels; m++) {
    let modelName = maxModels === 1 ? fallbackName : `${fallbackName} ${m + 1}`;
    let visible = true;
    if (version >= 12) {
      const parsedName = r.readNullTerminatedString(1024).trim();
      if (parsedName) modelName = parsedName;
      visible = r.readBool();
    }

    const voxels = new Uint8Array(totalVoxels);
    let idx = 0;
    const yz = sy * sz;

    while (!r.eof()) {
      const length = r.readUint8();
      if (length === 0) break;
      const matIdx = r.readUint8();
      if (matIdx === EMPTY_PALETTE || matIdx >= materialAmount) {
        idx += length;
        continue;
      }
      const palSlot = matIdx + 1; // 1..255
      const end = Math.min(idx + length, totalVoxels);
      for (let k = idx; k < end; k++) {
        const x = Math.floor(k / yz);
        const y = Math.floor(k / sz) % sy;
        const z = k % sz;
        const vx = sx - x - 1;
        if (vx >= 0 && vx < sx && y >= 0 && y < sy && z >= 0 && z < sz) {
          voxels[vx + y * sx + z * sx * sy] = palSlot;
        }
      }
      idx += length;
    }

    layers.push({ name: modelName, visible, voxels });
  }

  return {
    version,
    size: [sx, sy, sz],
    normalizedPivot,
    materials,
    layers,
  };
}

/**
 * Parses a Sandbox VoxEdit .vxr binary hierarchy file (versions 1 through 10 / VXR1..VXRA).
 */
function parseVxrBuffer(bytes: Uint8Array): ParsedVxr {
  const r = new BinaryReader(bytes);
  const m0 = r.readUint8();
  const m1 = r.readUint8();
  const m2 = r.readUint8();
  const m3 = r.readUint8();

  if (m0 !== 0x56 || m1 !== 0x58 || m2 !== 0x52) {
    const tag = String.fromCharCode(m0, m1, m2, m3);
    throw new Error(`Invalid .vxr header "${tag}". Expected VXR1..VXRA.`);
  }

  let version = -1;
  if (m3 >= 0x30 && m3 <= 0x39) {
    version = m3 - 0x30;
  } else if (m3 === 0x41) {
    version = 10; // 'A'
  }
  if (version < 1 || version > 10) {
    throw new Error(`Unsupported .vxr version (${String.fromCharCode(m3)}).`);
  }

  let nodeCounter = 0;
  const nextNodeId = () => `vxr-node-${++nodeCounter}-${Math.random().toString(36).slice(2, 6)}`;

  if (version <= 3) {
    const readChildV3 = (): VxrParsedNode => {
      const name = r.readNullTerminatedString(1024) || `Node ${nodeCounter + 1}`;
      /* animCnt = */ r.readUint32();
      const animationId = r.readNullTerminatedString(1024) || 'Default';
      const keyFrameCount = r.readInt32();
      const embeddedKeyframes: VxrRawKeyframe[] = [];

      for (let i = 0; i < keyFrameCount; i++) {
        const frame = r.readInt32();
        const interpolation = r.readInt32();
        if (version > 1) {
          r.readBool(); // longRotation
        }
        const localTrans = r.readVec3();
        localTrans[0] *= -1;
        if (version >= 3) {
          r.readVec3(); // ignoredTranslation
        }

        let rotDeg: [number, number, number] = [0, 0, 0];
        if (version === 1) {
          const rx = r.readFloat32();
          const ry = r.readFloat32();
          const rz = r.readFloat32();
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX'));
          rotDeg = quatToEulerDeg(q.x, q.y, q.z, q.w);
          r.skip(12); // ignored euler
        } else {
          const q = r.readQuat();
          r.skip(16); // ignored quat
          rotDeg = quatToEulerDeg(q[0], q[1], q[2], q[3]);
        }

        const localScale = r.readFloat32();
        if (version >= 3) {
          r.readFloat32(); // ignoredScale
        }

        embeddedKeyframes.push({
          frame,
          interpolation,
          position: [round3(localTrans[0]), round3(localTrans[1]), round3(localTrans[2])],
          rotationDeg: rotDeg,
          scale: [round3(localScale), round3(localScale), round3(localScale)],
        });
      }

      const childCount = r.readInt32();
      const children: VxrParsedNode[] = [];
      for (let c = 0; c < childCount; c++) {
        children.push(readChildV3());
      }

      const firstKf = embeddedKeyframes[0];
      return {
        id: nextNodeId(),
        name,
        vxmFilename: '',
        visible: true,
        fallbackPosition: firstKf ? firstKf.position : [0, 0, 0],
        fallbackRotationDeg: firstKf ? firstKf.rotationDeg : [0, 0, 0],
        embeddedAnimName: animationId,
        embeddedKeyframes,
        children,
      };
    };

    /* childAndModelCount = */ r.readUint32();
    const rootCount = r.readUint32();
    const roots: VxrParsedNode[] = [];
    for (let i = 0; i < rootCount; i++) {
      roots.push(readChildV3());
    }

    // Attach VXM filenames to named nodes
    const nodeByName = new Map<string, VxrParsedNode>();
    const indexNodes = (list: VxrParsedNode[]) => {
      for (const n of list) {
        nodeByName.set(n.name, n);
        indexNodes(n.children);
      }
    };
    indexNodes(roots);

    const modelCount = r.readInt32();
    for (let i = 0; i < modelCount; i++) {
      const nodeName = r.readNullTerminatedString(1024);
      const vxmFilename = r.readNullTerminatedString(1024);
      const target = nodeByName.get(nodeName);
      if (target && vxmFilename) {
        target.vxmFilename = vxmFilename;
      }
    }

    return { version, defaultAnim: '', roots };
  }

  // Version 4..10
  let defaultAnim = '';
  if (version >= 7) {
    defaultAnim = r.readNullTerminatedString(1024).trim();
  }

  const rootChildrenCount = r.readInt32();

  if (version >= 8 && version <= 9) {
    /* baseTemplate = */ r.readNullTerminatedString(1024);
    const isStatic = r.readBool();
    if (isStatic) {
      const lodLevels = r.readInt32();
      for (let i = 0; i < lodLevels; i++) {
        r.skip(8); // two uint32 dummies
        const diffuseTexZipped = r.readUint32();
        r.skip(diffuseTexZipped);
        const hasEmissive = r.readBool();
        if (hasEmissive) {
          const emissiveTexZipped = r.readUint32();
          r.skip(emissiveTexZipped);
        }
        const quadAmount = r.readInt32();
        r.skip(quadAmount * 4 * 5 * 4); // quadAmount × 4 verts × 5 floats
      }
    }
  } else if (version >= 10) {
    /* baseTemplate = */ r.readNullTerminatedString(1024);
  }

  const readChildV4Plus = (): VxrParsedNode => {
    const name = r.readNullTerminatedString(1024) || `Part ${nodeCounter + 1}`;
    if (version >= 10) {
      /* bakingNode = */ r.readNullTerminatedString(1024);
    }
    const vxmFilename = r.readNullTerminatedString(1024);

    let fallbackPosition: [number, number, number] = [0, 0, 0];
    let fallbackRotationDeg: [number, number, number] = [0, 0, 0];

    if (version >= 10) {
      // Two 4×4 float matrices (128 bytes): world without pivot + parent world at frame 0
      const m0 = new Float32Array(16);
      const m1 = new Float32Array(16);
      for (let i = 0; i < 16; i++) m0[i] = r.readFloat32();
      for (let i = 0; i < 16; i++) m1[i] = r.readFloat32();
      const worldMat = new THREE.Matrix4().fromArray(m0);
      const parentMat = new THREE.Matrix4().fromArray(m1);
      const localMat = worldMat.clone();
      if (Math.abs(parentMat.determinant()) > 1e-6) {
        localMat.premultiply(parentMat.clone().invert());
      }
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      localMat.decompose(pos, quat, scl);
      if (Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
        fallbackPosition = [round3(pos.x), round3(pos.y), round3(pos.z)];
        fallbackRotationDeg = quatToEulerDeg(quat.x, quat.y, quat.z, quat.w);
      }
    }

    const visible = true;
    if (version > 4) {
      if (version >= 9) {
        r.readBool(); // collidable
        r.readBool(); // decorative
      }
      if (version >= 6) {
        r.readUint32(); // color
        r.readBool(); // favorite
        r.readBool(); // UI tree flag (collapsed/visible in VoxEdit outliner; vengi keeps all nodes visible)
      }
      // 6 mirror booleans
      r.skip(6);
      // IK constraint
      r.readBool(); // anchor
      if (version >= 9) {
        r.readNullTerminatedString(1024); // effectorId
        r.readBool(); // ik visible
        r.readFloat32(); // rollMin
        r.readFloat32(); // rollMax
        const swingCount = r.readInt32();
        if (swingCount > 0) {
          r.skip(swingCount * 12); // center.x, center.y, radius
        }
      } else {
        r.readBool(); // pitchConstraintEnabled
        r.readFloat32(); // pitchMin
        r.readFloat32(); // pitchMax
        r.skip(4); // y/z ccw/cw allowed
      }
    }

    const childCount = r.readInt32();
    const children: VxrParsedNode[] = [];
    for (let i = 0; i < childCount; i++) {
      children.push(readChildV4Plus());
    }

    return {
      id: nextNodeId(),
      name,
      vxmFilename,
      visible,
      fallbackPosition,
      fallbackRotationDeg,
      children,
    };
  };

  const roots: VxrParsedNode[] = [];
  for (let i = 0; i < rootChildrenCount; i++) {
    roots.push(readChildV4Plus());
  }

  return { version, defaultAnim, roots };
}

interface ChannelKeyFrame {
  frame: number;
  interpolation: number;
  val: number;
}

function interpolateChannel(channel: ChannelKeyFrame[], frame: number, defaultVal: number): number {
  const n = channel.length;
  if (n === 0) return defaultVal;
  for (let i = 0; i < n; i++) {
    if (channel[i].frame === frame) return channel[i].val;
  }
  if (frame <= channel[0].frame) return channel[0].val;
  if (frame >= channel[n - 1].frame) return channel[n - 1].val;
  for (let i = 0; i < n - 1; i++) {
    if (channel[i].frame <= frame && frame <= channel[i + 1].frame) {
      const range = channel[i + 1].frame - channel[i].frame;
      if (range === 0) return channel[i].val;
      const t = (frame - channel[i].frame) / range;
      return channel[i].val + t * (channel[i + 1].val - channel[i].val);
    }
  }
  return channel[n - 1].val;
}

/**
 * Parses a Sandbox VoxEdit .vxa animation file (versions 0 through 4 / VXA0..VXA4)
 * and maps its tracks onto the already-parsed VXR node hierarchy.
 */
function parseVxaBuffer(
  bytes: Uint8Array,
  roots: VxrParsedNode[],
  fallbackName: string
): AnimationClip | null {
  const r = new BinaryReader(bytes);
  const m0 = r.readUint8();
  const m1 = r.readUint8();
  const m2 = r.readUint8();
  const m3 = r.readUint8();

  if (m0 !== 0x56 || m1 !== 0x58 || m2 !== 0x41) {
    return null;
  }

  const version = m3 >= 0x30 && m3 <= 0x39 ? m3 - 0x30 : -1;
  if (version < 0 || version > 4) {
    return null;
  }

  // Skip 16-byte hierarchy MD5 hash
  r.skip(16);

  const parsedAnimId = r.readNullTerminatedString(1024).trim();
  const animName = parsedAnimId || fallbackName;
  const rootChildren = r.readInt32();
  if (rootChildren <= 0) {
    return null;
  }

  // Match VXA root list to VXR roots (handling optional Controller wrapper mismatch gracefully)
  let targetRoots = roots;
  if (rootChildren !== roots.length) {
    if (roots.length === 1 && roots[0].children.length === rootChildren) {
      targetRoots = roots[0].children;
    } else if (rootChildren === 1 && roots.length > 1) {
      // VXA has a single synthetic Controller root wrapping all VXR roots
      // We read the synthetic controller's keyframes and descend into its children
    }
  }

  const tracks: Record<string, NodeKeyframe[]> = {};
  let maxFrame = 0;

  const readNodeBefore3 = (node: VxrParsedNode | null): void => {
    const kfCount = r.readInt32();
    const kfs: NodeKeyframe[] = [];

    for (let i = 0; i < kfCount; i++) {
      const frameIdx = r.readInt32();
      const interpolation = r.readInt32();
      /* longRotation = */ r.readBool();
      const localTrans = r.readVec3();
      r.skip(12); // ignoredTranslation
      const localQuat = r.readQuat();
      r.skip(16); // ignoredOrientation
      const localScale = r.readFloat32();
      r.readFloat32(); // ignoredScale

      if (frameIdx > maxFrame) maxFrame = frameIdx;
      const rotDeg = quatToEulerDeg(localQuat[0], localQuat[1], localQuat[2], localQuat[3]);
      kfs.push({
        time: round2(Math.max(0, frameIdx) / VOXEDIT_FPS),
        position: [round3(localTrans[0]), round3(localTrans[1]), round3(localTrans[2])],
        rotation: rotDeg,
        ...(Math.abs(localScale - 1) > 0.001
          ? { scale: [round3(localScale), round3(localScale), round3(localScale)] }
          : {}),
        easing: mapVoxEditInterpolation(interpolation),
      });
    }

    if (node && kfs.length > 0) {
      kfs.sort((a, b) => a.time - b.time);
      tracks[node.id] = kfs;
    }

    const childCount = r.readInt32();
    for (let c = 0; c < childCount; c++) {
      const childNode = node && c < node.children.length ? node.children[c] : null;
      readNodeBefore3(childNode);
    }
  };

  const readNodeSince3 = (node: VxrParsedNode | null): void => {
    const channelData: ChannelKeyFrame[][] = [[], [], [], [], [], [], []];

    for (let ch = 0; ch < 7; ch++) {
      const kfCount = r.readInt32();
      for (let k = 0; k < kfCount; k++) {
        const frameIdx = r.readInt32();
        if (ch === 6 && frameIdx > 0) {
          r.readInt32(); // dummy interpolation
          r.readFloat32(); // dummy scale
          continue;
        }
        const interpolation = r.readInt32();
        if (ch === 3) {
          r.readBool(); // slerp flag
        }
        const val = r.readFloat32();
        channelData[ch].push({ frame: frameIdx, interpolation, val });
      }
    }

    const frameSet = new Set<number>();
    for (let ch = 0; ch < 7; ch++) {
      for (const ckf of channelData[ch]) {
        frameSet.add(ckf.frame);
        if (ckf.frame > maxFrame) maxFrame = ckf.frame;
      }
    }

    const sortedFrames = Array.from(frameSet).sort((a, b) => a - b);
    const kfs: NodeKeyframe[] = [];

    for (const frameIdx of sortedFrames) {
      let easing: KeyframeEasing = 'linear';
      outer: for (let ch = 0; ch < 7; ch++) {
        for (const ckf of channelData[ch]) {
          if (ckf.frame === frameIdx) {
            easing = ckf.interpolation === -1 ? 'linear' : mapVoxEditInterpolation(ckf.interpolation);
            break outer;
          }
        }
      }

      const px = interpolateChannel(channelData[0], frameIdx, 0);
      const py = interpolateChannel(channelData[1], frameIdx, 0);
      const pz = interpolateChannel(channelData[2], frameIdx, 0);
      const rx = interpolateChannel(channelData[3], frameIdx, 0);
      const ry = interpolateChannel(channelData[4], frameIdx, 0);
      const rz = interpolateChannel(channelData[5], frameIdx, 0);
      const scl = interpolateChannel(channelData[6], frameIdx, 1);

      // GLM/vengi builds quaternions from Euler radians in ZYX order; convert to VoxelBench XYZ degrees
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX'));
      const rotDeg = quatToEulerDeg(q.x, q.y, q.z, q.w);

      kfs.push({
        time: round2(Math.max(0, frameIdx) / VOXEDIT_FPS),
        position: [round3(px), round3(py), round3(pz)],
        rotation: rotDeg,
        ...(Math.abs(scl - 1) > 0.001 ? { scale: [round3(scl), round3(scl), round3(scl)] } : {}),
        easing,
      });
    }

    if (node && kfs.length > 0) {
      tracks[node.id] = kfs;
    }

    const childCount = r.readInt32();
    for (let c = 0; c < childCount; c++) {
      const childNode = node && c < node.children.length ? node.children[c] : null;
      readNodeSince3(childNode);
    }
  };

  if (rootChildren === 1 && targetRoots.length > 1) {
    // Skip synthetic controller keyframes, then attach children directly to targetRoots
    const syntheticNode: VxrParsedNode = {
      id: '__synthetic__',
      name: 'Controller',
      vxmFilename: '',
      visible: true,
      fallbackPosition: [0, 0, 0],
      fallbackRotationDeg: [0, 0, 0],
      children: targetRoots,
    };
    if (version <= 2) readNodeBefore3(syntheticNode);
    else readNodeSince3(syntheticNode);
    delete tracks['__synthetic__'];
  } else {
    for (let i = 0; i < rootChildren; i++) {
      const node = i < targetRoots.length ? targetRoots[i] : null;
      if (version <= 2) readNodeBefore3(node);
      else readNodeSince3(node);
    }
  }

  // VXA v1 stores child translations relative to parent model center instead of pivot
  if (version === 1) {
    const applyPivotFixV1 = (node: VxrParsedNode) => {
      if (node.vxm) {
        const [sx, sy, sz] = node.vxm.size;
        const [px, py, pz] = node.vxm.normalizedPivot;
        const dx = (px * 2 - 1) * 0.5 * sx;
        const dy = (py * 2 - 1) * 0.5 * sy;
        const dz = (pz * 2 - 1) * 0.5 * sz;
        for (const child of node.children) {
          const kfs = tracks[child.id];
          if (kfs) {
            for (const kf of kfs) {
              kf.position = [
                round3(kf.position[0] - dx),
                round3(kf.position[1] - dy),
                round3(kf.position[2] - dz),
              ];
            }
          }
        }
      }
      for (const child of node.children) {
        applyPivotFixV1(child);
      }
    };
    for (const root of targetRoots) applyPivotFixV1(root);
  }

  const duration = Math.max(0.5, round2(maxFrame / VOXEDIT_FPS));
  return {
    id: `clip-vxa-${animName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.random().toString(36).slice(2, 6)}`,
    name: animName,
    duration,
    tracks,
  };
}

/**
 * Deduplicates and merges materials from multiple .vxm files into a single 256-slot VoxelBench palette.
 */
class UnifiedPaletteBuilder {
  private entries: VxmMaterial[] = [];
  private keyToSlot = new Map<string, number>();

  addMaterial(mat: VxmMaterial): number {
    const key = `${mat.r},${mat.g},${mat.b},${mat.emissive ? 1 : 0}`;
    const existing = this.keyToSlot.get(key);
    if (existing !== undefined) return existing;

    if (this.entries.length < 255) {
      const slot = this.entries.length + 1; // 1..255
      this.entries.push(mat);
      this.keyToSlot.set(key, slot);
      return slot;
    }

    // Overflow fallback: nearest RGB color preferring matching emissive flag
    let bestSlot = 1;
    let bestDist = Infinity;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const dr = e.r - mat.r;
      const dg = e.g - mat.g;
      const db = e.b - mat.b;
      const emPenalty = e.emissive === mat.emissive ? 0 : 12000;
      const dist = dr * dr + dg * dg + db * db + emPenalty;
      if (dist < bestDist) {
        bestDist = dist;
        bestSlot = i + 1;
      }
    }
    this.keyToSlot.set(key, bestSlot);
    return bestSlot;
  }

  remapVxmLayer(voxels: Uint8Array, materials: VxmMaterial[]): Uint8Array {
    const lut = new Uint8Array(materials.length + 1);
    for (let i = 0; i < materials.length; i++) {
      lut[i + 1] = this.addMaterial(materials[i]);
    }
    const out = new Uint8Array(voxels.length);
    for (let i = 0; i < voxels.length; i++) {
      const src = voxels[i];
      if (src !== 0 && src < lut.length) {
        out[i] = lut[src];
      }
    }
    return out;
  }

  buildPalette(): PaletteColor[] {
    const base = generateDefaultPalette();
    for (let i = 0; i < this.entries.length; i++) {
      const m = this.entries[i];
      const slot = i + 1;
      base[slot] = {
        r: m.r,
        g: m.g,
        b: m.b,
        a: m.a || 255,
        hex: rgbToHex(m.r, m.g, m.b),
        materialType: m.emissive ? 'emissive' : 'diffuse',
        roughness: m.emissive ? 0.3 : 0.72,
        metalness: 0.04,
        emissive: m.emissive ? 1.0 : 0,
      };
    }
    return base;
  }
}

/**
 * Composites visible layers of a multi-layer VXM into a single unified-palette Uint8Array.
 */
function compositeVxmLayers(vxm: ParsedVxm, palBuilder: UnifiedPaletteBuilder): Uint8Array {
  const [sx, sy, sz] = vxm.size;
  const merged = new Uint8Array(sx * sy * sz);
  const visibleLayers = vxm.layers.filter((l) => l.visible);
  const layersToUse = visibleLayers.length > 0 ? visibleLayers : vxm.layers;

  for (const layer of layersToUse) {
    const remapped = palBuilder.remapVxmLayer(layer.voxels, vxm.materials);
    for (let i = 0; i < remapped.length; i++) {
      if (remapped[i] !== 0) {
        merged[i] = remapped[i];
      }
    }
  }
  return merged;
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

function extractBaseName(p: string): string {
  const norm = normalizePath(p);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function extractDir(p: string): string {
  const norm = normalizePath(p);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(0, idx) : '';
}

function stripExt(name: string): string {
  return name.replace(/\.[^/.]+$/, '');
}

async function unpackInputFiles(files: File[]): Promise<VirtualFile[]> {
  const result: VirtualFile[] = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();
    const buf = new Uint8Array(await file.arrayBuffer());

    if (lower.endsWith('.zip')) {
      let unzipped: Record<string, Uint8Array>;
      try {
        unzipped = unzipSync(buf);
      } catch (err) {
        throw new Error(`Could not extract ZIP archive "${file.name}": ${(err as Error).message}`);
      }
      for (const [entryPath, entryBytes] of Object.entries(unzipped)) {
        if (!entryBytes || entryBytes.byteLength === 0) continue;
        const norm = normalizePath(entryPath);
        if (norm.startsWith('__macosx/') || norm.includes('/__macosx/') || norm.endsWith('/')) continue;
        const base = extractBaseName(norm);
        if (base.startsWith('._')) continue;
        if (base.endsWith('.vxr') || base.endsWith('.vxm') || base.endsWith('.vxa')) {
          result.push({
            path: norm,
            baseName: base,
            originalName: entryPath.split('/').pop() || base,
            data: entryBytes,
          });
        }
      }
    } else if (lower.endsWith('.vxr') || lower.endsWith('.vxm') || lower.endsWith('.vxa')) {
      const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      result.push({
        path: normalizePath(relPath),
        baseName: extractBaseName(relPath),
        originalName: file.name,
        data: buf,
      });
    }
  }

  return result;
}

/**
 * Main Sandbox VoxEdit importer: supports single .vxm, multi-file (.vxr + .vxm + .vxa),
 * full folders (webkitdirectory), and .zip archives.
 */
export async function importVoxEditFiles(files: File[]): Promise<VoxEditImportResult> {
  const virtualFiles = await unpackInputFiles(files);
  if (virtualFiles.length === 0) {
    throw new Error('No Sandbox VoxEdit files (.vxr, .vxm, .vxa) found in the selection.');
  }

  const vxrFiles = virtualFiles.filter((f) => f.baseName.endsWith('.vxr'));
  const vxmFiles = virtualFiles.filter((f) => f.baseName.endsWith('.vxm'));
  const vxaFiles = virtualFiles.filter((f) => f.baseName.endsWith('.vxa'));

  const palBuilder = new UnifiedPaletteBuilder();

  // Case 1: Full Rig Import via .vxr (+ linked .vxm parts + .vxa animations)
  if (vxrFiles.length > 0) {
    const primaryVxrFile = vxrFiles[0];
    const parsedVxr = parseVxrBuffer(primaryVxrFile.data);
    const vxrDir = extractDir(primaryVxrFile.path);
    const vxrStem = stripExt(primaryVxrFile.originalName);
    const vxrStemLower = stripExt(primaryVxrFile.baseName);

    // Index VXM files by normalized path and by basename for resilient lookup
    const vxmByPath = new Map<string, VirtualFile>();
    const vxmByBase = new Map<string, VirtualFile>();
    for (const vf of vxmFiles) {
      vxmByPath.set(vf.path, vf);
      if (!vxmByBase.has(vf.baseName)) {
        vxmByBase.set(vf.baseName, vf);
      }
    }

    const resolveVxm = (refName: string): VirtualFile | undefined => {
      if (!refName) return undefined;
      const cleanRef = normalizePath(refName);
      const joined = vxrDir ? `${vxrDir}/${cleanRef}` : cleanRef;
      if (vxmByPath.has(joined)) return vxmByPath.get(joined);
      if (vxmByPath.has(cleanRef)) return vxmByPath.get(cleanRef);
      const base = extractBaseName(cleanRef);
      if (vxmByBase.has(base)) return vxmByBase.get(base);
      if (!base.endsWith('.vxm') && vxmByBase.has(`${base}.vxm`)) {
        return vxmByBase.get(`${base}.vxm`);
      }
      return undefined;
    };

    const parsedVxmCache = new Map<string, ParsedVxm>();
    let matchedVxmCount = 0;
    let missingVxmCount = 0;

    const attachVxmRecursive = (node: VxrParsedNode) => {
      if (node.vxmFilename) {
        const vf = resolveVxm(node.vxmFilename);
        if (vf) {
          try {
            let parsed = parsedVxmCache.get(vf.path);
            if (!parsed) {
              parsed = parseVxmBuffer(vf.data, stripExt(vf.originalName));
              parsedVxmCache.set(vf.path, parsed);
            }
            node.vxm = parsed;
            matchedVxmCount++;
          } catch (err) {
            console.warn(`Failed to parse referenced VXM "${node.vxmFilename}":`, err);
            missingVxmCount++;
          }
        } else {
          missingVxmCount++;
        }
      }
      for (const child of node.children) {
        attachVxmRecursive(child);
      }
    };
    for (const root of parsedVxr.roots) {
      attachVxmRecursive(root);
    }

    if (matchedVxmCount === 0 && missingVxmCount > 0) {
      throw new Error(
        `This .vxr rig references ${missingVxmCount} linked .vxm part ${missingVxmCount === 1 ? 'file' : 'files'} that were not included. Because browsers cannot read neighboring files automatically, use "Open Asset Folder" (select the folder itself), select all .vxr + .vxm + .vxa files together (Ctrl/Cmd+A), drag & drop the folder, or upload a .zip.`
      );
    }

    // Parse companion .vxa animation clips
    const clips: AnimationClip[] = [];

    // Embedded VXR v1..v3 animations
    if (parsedVxr.version <= 3) {
      const tracks: Record<string, NodeKeyframe[]> = {};
      let maxFrame = 0;
      let animName = 'Default';
      const collectEmbedded = (node: VxrParsedNode) => {
        if (node.embeddedAnimName) animName = node.embeddedAnimName;
        if (node.embeddedKeyframes && node.embeddedKeyframes.length > 0) {
          tracks[node.id] = node.embeddedKeyframes.map((kf) => {
            if (kf.frame > maxFrame) maxFrame = kf.frame;
            return {
              time: round2(Math.max(0, kf.frame) / VOXEDIT_FPS),
              position: kf.position,
              rotation: kf.rotationDeg,
              scale: kf.scale,
              easing: mapVoxEditInterpolation(kf.interpolation),
            };
          });
        }
        for (const child of node.children) collectEmbedded(child);
      };
      for (const root of parsedVxr.roots) collectEmbedded(root);
      if (Object.keys(tracks).length > 0) {
        clips.push({
          id: `clip-vxr-default`,
          name: animName,
          duration: Math.max(0.5, round2(maxFrame / VOXEDIT_FPS)),
          tracks,
        });
      }
    }

    // External .vxa files (prefer those matching vxrStem, fallback to all .vxa if only one .vxr exists)
    const matchingVxa = vxaFiles.filter((f) => f.baseName.startsWith(`${vxrStemLower}.`));
    const vxaToLoad = matchingVxa.length > 0 ? matchingVxa : vxrFiles.length === 1 ? vxaFiles : [];

    for (const vxaFile of vxaToLoad) {
      try {
        const stemWithoutVxr = stripExt(vxaFile.originalName).replace(
          new RegExp(`^${vxrStem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.`, 'i'),
          ''
        );
        const clip = parseVxaBuffer(vxaFile.data, parsedVxr.roots, stemWithoutVxr || stripExt(vxaFile.originalName));
        if (clip) {
          clips.push(clip);
        }
      } catch (err) {
        console.warn(`Skipping VXA "${vxaFile.originalName}":`, err);
      }
    }

    // Determine default clip for initial resting pose
    let defaultClip: AnimationClip | undefined;
    if (parsedVxr.defaultAnim) {
      const targetLower = parsedVxr.defaultAnim.toLowerCase();
      defaultClip = clips.find((c) => c.name.toLowerCase() === targetLower);
    }
    if (!defaultClip && clips.length > 0) {
      defaultClip = clips[0];
    }

    // Convert VXR hierarchy into VoxelBench SceneNodes
    const sceneNodes: SceneNode[] = [];
    const buildSceneNode = (node: VxrParsedNode, parentId: string | null) => {
      const clipKfs = defaultClip?.tracks[node.id] || [];
      const restPos: [number, number, number] =
        clipKfs.length > 0 ? [...clipKfs[0].position] : [...node.fallbackPosition];
      const restRot: [number, number, number] =
        clipKfs.length > 0 ? [...clipKfs[0].rotation] : [...node.fallbackRotationDeg];

      if (node.vxm) {
        const [sx, sy, sz] = node.vxm.size;
        const [nx, ny, nz] = node.vxm.normalizedPivot;
        const voxels = compositeVxmLayers(node.vxm, palBuilder);
        sceneNodes.push({
          id: node.id,
          name: node.name,
          parentId,
          children: node.children.map((c) => c.id),
          size: [sx, sy, sz],
          voxels,
          position: restPos,
          rotation: restRot,
          pivot: [round3(nx * sx), round3(ny * sy), round3(nz * sz)],
          visible: node.visible,
          locked: false,
          keyframes: clipKfs,
          isController: false,
        });
      } else {
        sceneNodes.push({
          id: node.id,
          name: node.name,
          parentId,
          children: node.children.map((c) => c.id),
          size: [1, 1, 1],
          voxels: new Uint8Array(0),
          position: restPos,
          rotation: restRot,
          pivot: [0, 0, 0],
          visible: node.visible,
          locked: false,
          keyframes: clipKfs,
          isController: true,
        });
      }

      for (const child of node.children) {
        buildSceneNode(child, node.id);
      }
    };

    for (const root of parsedVxr.roots) {
      buildSceneNode(root, null);
    }

    if (sceneNodes.length === 0) {
      throw new Error('The .vxr rig file contained no scene nodes.');
    }

    const summaryParts = [
      `${sceneNodes.length} nodes`,
      `${matchedVxmCount} VXM ${matchedVxmCount === 1 ? 'part' : 'parts'}`,
    ];
    if (clips.length > 0) {
      summaryParts.push(`${clips.length} ${clips.length === 1 ? 'animation' : 'animations'}`);
    }
    if (missingVxmCount > 0) {
      summaryParts.push(`${missingVxmCount} missing .vxm`);
    }

    return {
      nodes: sceneNodes,
      palette: palBuilder.buildPalette(),
      name: vxrStem,
      clips,
      activeClipId: defaultClip?.id,
      summary: summaryParts.join(' · '),
    };
  }

  // Case 2: Standalone .vxm file(s) without .vxr
  if (vxmFiles.length === 0) {
    throw new Error('Select a .vxr rig folder/bundle or at least one .vxm model file.');
  }

  const sceneNodes: SceneNode[] = [];
  let offsetX = 0;

  for (let fIdx = 0; fIdx < vxmFiles.length; fIdx++) {
    const vf = vxmFiles[fIdx];
    const stem = stripExt(vf.originalName);
    const parsed = parseVxmBuffer(vf.data, stem);
    const [sx, sy, sz] = parsed.size;
    const [nx, ny, nz] = parsed.normalizedPivot;
    const pivot: [number, number, number] = [round3(nx * sx), round3(ny * sy), round3(nz * sz)];

    if (parsed.layers.length === 1) {
      const voxels = palBuilder.remapVxmLayer(parsed.layers[0].voxels, parsed.materials);
      sceneNodes.push({
        id: `vxm-node-${fIdx}-${Math.random().toString(36).slice(2, 6)}`,
        name: parsed.layers[0].name || stem,
        parentId: null,
        children: [],
        size: [sx, sy, sz],
        voxels,
        position: [offsetX, 0, 0],
        rotation: [0, 0, 0],
        pivot,
        visible: parsed.layers[0].visible,
        locked: false,
        keyframes: [],
        isController: false,
      });
    } else {
      const groupId = `vxm-grp-${fIdx}-${Math.random().toString(36).slice(2, 6)}`;
      const childIds: string[] = [];
      const childNodes: SceneNode[] = parsed.layers.map((layer, lIdx) => {
        const cid = `vxm-layer-${fIdx}-${lIdx}-${Math.random().toString(36).slice(2, 6)}`;
        childIds.push(cid);
        return {
          id: cid,
          name: layer.name || `Layer ${lIdx + 1}`,
          parentId: groupId,
          children: [],
          size: [sx, sy, sz],
          voxels: palBuilder.remapVxmLayer(layer.voxels, parsed.materials),
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          pivot,
          visible: layer.visible,
          locked: false,
          keyframes: [],
          isController: false,
        };
      });

      sceneNodes.push({
        id: groupId,
        name: stem,
        parentId: null,
        children: childIds,
        size: [1, 1, 1],
        voxels: new Uint8Array(0),
        position: [offsetX, 0, 0],
        rotation: [0, 0, 0],
        pivot: [0, 0, 0],
        visible: true,
        locked: false,
        keyframes: [],
        isController: true,
      });
      sceneNodes.push(...childNodes);
    }

    offsetX += sx + 4;
  }

  const projectName = vxmFiles.length === 1 ? stripExt(vxmFiles[0].originalName) : `${stripExt(vxmFiles[0].originalName)} Bundle`;
  return {
    nodes: sceneNodes,
    palette: palBuilder.buildPalette(),
    name: projectName,
    clips: [],
    summary: `${vxmFiles.length} VXM ${vxmFiles.length === 1 ? 'model' : 'models'} · ${sceneNodes.length} ${sceneNodes.length === 1 ? 'part' : 'parts'}`,
  };
}
