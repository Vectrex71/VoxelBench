/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { PaletteColor, SceneNode } from '../types/voxel';
import { generateDefaultPalette, rgbToHex } from './palette';
import { buildGreedyMesh, createGeometryFromMeshData } from './mesher';

/**
 * Encodes uint8 array to base64 string
 */
export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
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
 * Exports complete project into native .voxbench JSON string
 */
export function exportToVoxbench(
  nodes: SceneNode[],
  palette: PaletteColor[],
  meta: { name: string; author?: string }
): string {
  const serializedNodes = nodes.map(node => ({
    id: node.id,
    name: node.name,
    parentId: node.parentId,
    children: node.children,
    size: node.size,
    voxels: uint8ToBase64(node.voxels),
    position: node.position,
    rotation: node.rotation,
    pivot: node.pivot,
    visible: node.visible,
    locked: node.locked,
    keyframes: node.keyframes,
    isController: node.isController,
  }));

  const data = {
    version: '1.0.0',
    app: 'VOXELBENCH',
    meta,
    palette,
    nodes: serializedNodes,
  };

  return JSON.stringify(data, null, 2);
}

/**
 * Imports project from .voxbench JSON string
 */
export function importFromVoxbench(jsonString: string): {
  nodes: SceneNode[];
  palette: PaletteColor[];
  name: string;
} {
  const data = JSON.parse(jsonString);
  const palette: PaletteColor[] = data.palette || generateDefaultPalette();
  const nodes: SceneNode[] = (data.nodes || []).map((n: {
    id: string;
    name: string;
    parentId: string | null;
    children: string[];
    size: [number, number, number];
    voxels: string;
    position: [number, number, number];
    rotation: [number, number, number];
    pivot: [number, number, number];
    visible: boolean;
    locked: boolean;
    keyframes: SceneNode['keyframes'];
    isController?: boolean;
  }) => ({
    id: n.id,
    name: n.name,
    parentId: n.parentId,
    children: n.children || [],
    size: n.size || [32, 32, 32],
    voxels: base64ToUint8(n.voxels),
    position: n.position || [0, 0, 0],
    rotation: n.rotation || [0, 0, 0],
    pivot: n.pivot || [0, 0, 0],
    visible: n.visible !== false,
    locked: !!n.locked,
    keyframes: n.keyframes || [],
    isController: !!n.isController,
  }));

  return {
    nodes,
    palette,
    name: data.meta?.name || 'Imported Model',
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
  palette: PaletteColor[]
): string {
  const [W, H, D] = node.size;
  const WH = W * H;

  const lines: string[] = [
    `# VOXELBENCH OBJ Exporter`,
    `# Model: ${node.name}`,
    `# Size: ${W}x${H}x${D}`,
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

        // 8 vertices for this voxel cube
        const px = x - node.pivot[0];
        const py = y - node.pivot[1];
        const pz = z - node.pivot[2];

        lines.push(`v ${px} ${py} ${pz} ${r} ${g} ${b}`);
        lines.push(`v ${px + 1} ${py} ${pz} ${r} ${g} ${b}`);
        lines.push(`v ${px + 1} ${py + 1} ${pz} ${r} ${g} ${b}`);
        lines.push(`v ${px} ${py + 1} ${pz} ${r} ${g} ${b}`);
        lines.push(`v ${px} ${py} ${pz + 1} ${r} ${g} ${b}`);
        lines.push(`v ${px + 1} ${py} ${pz + 1} ${r} ${g} ${b}`);
        lines.push(`v ${px + 1} ${py + 1} ${pz + 1} ${r} ${g} ${b}`);
        lines.push(`v ${px} ${py + 1} ${pz + 1} ${r} ${g} ${b}`);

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

/**
 * Exports complete scene with hierarchy and materials to glTF 2.0 Binary (.glb)
 */
export async function exportToGlb(
  nodes: SceneNode[],
  palette: PaletteColor[]
): Promise<Uint8Array> {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'VoxelbenchScene';

  const groupMap = new Map<string, THREE.Group>();

  // Create node groups
  nodes.forEach(node => {
    const grp = new THREE.Group();
    grp.name = node.name;
    grp.position.set(...node.position);
    grp.rotation.set(
      THREE.MathUtils.degToRad(node.rotation[0]),
      THREE.MathUtils.degToRad(node.rotation[1]),
      THREE.MathUtils.degToRad(node.rotation[2])
    );
    groupMap.set(node.id, grp);

    const meshData = buildGreedyMesh(node.voxels, node.size, palette, node.pivot, 'greedy');
    if (meshData.triangleCount > 0) {
      const geo = createGeometryFromMeshData(meshData);
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.6,
        metalness: 0.1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `${node.name}_Mesh`;
      grp.add(mesh);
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

  const exporter = new GLTFExporter();
  return new Promise((resolve, reject) => {
    exporter.parse(
      rootGroup,
      (gltf) => {
        resolve(new Uint8Array(gltf as ArrayBuffer));
      },
      (error) => {
        reject(error);
      },
      { binary: true }
    );
  });
}

