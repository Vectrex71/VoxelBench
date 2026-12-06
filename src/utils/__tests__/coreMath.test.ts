import { describe, expect, it } from 'vitest';
import { SceneNode } from '../../types/voxel';
import { generateDefaultPalette } from '../palette';
import {
  booleanNodesOperation,
  computeAutoPivot,
  computePivotWithCompensation,
  hollowVolume,
  resizeNodeVolume,
  rotateVolume90,
  trimNodeToOccupiedBounds,
} from '../volumeOperations';
import {
  exportToVoxbench,
  exportToVoxFile,
  importFromVoxbench,
  parseVoxFile,
  rleDecodeUint8,
  rleEncodeUint8,
} from '../voxFormat';
import { buildVoxelChunkMeshes, buildVoxelMeshes, CHUNK_SIZE } from '../mesher';

const DEFAULT_PALETTE = generateDefaultPalette();

function makeNode(
  id: string,
  size: [number, number, number],
  fill?: (x: number, y: number, z: number) => number,
  overrides: Partial<SceneNode> = {}
): SceneNode {
  const [W, H, D] = size;
  const voxels = new Uint8Array(W * H * D);
  if (fill) {
    const WH = W * H;
    for (let z = 0; z < D; z++) {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          voxels[x + y * W + z * WH] = fill(x, y, z);
        }
      }
    }
  }
  return {
    id,
    name: id,
    parentId: null,
    children: [],
    size,
    voxels,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    pivot: [Math.round(W / 2), 0, Math.round(D / 2)],
    visible: true,
    locked: false,
    keyframes: [],
    ...overrides,
  };
}

function countNonZero(voxels: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < voxels.length; i++) if (voxels[i] > 0) c++;
  return c;
}

describe('volumeOperations — Smart Trim, Resize, Pivot & Booleans', () => {
  it('trimNodeToOccupiedBounds tightly trims empty padding while preserving world voxel positions', () => {
    const node = makeNode(
      'part-1',
      [16, 16, 16],
      (x, y, z) => (x >= 4 && x <= 7 && y >= 2 && y <= 5 && z >= 6 && z <= 9 ? 5 : 0),
      { position: [10, 0, -4], pivot: [8, 0, 8] }
    );
    const res = trimNodeToOccupiedBounds(node);
    expect(res.changed).toBe(true);
    expect(res.size).toEqual([4, 4, 4]);
    expect(countNonZero(res.voxels)).toBe(64);
    // Original voxel (4,2,6) had world pos = position + (voxel - pivot) = (10 + 4 - 8, 0 + 2 - 0, -4 + 6 - 8) = (6, 2, -6)
    // After trim, voxel is at (0,0,0), so world pos = res.position + (0 - res.pivot)
    const wx = res.position[0] - res.pivot[0];
    const wy = res.position[1] - res.pivot[1];
    const wz = res.position[2] - res.pivot[2];
    expect(wx).toBeCloseTo(6, 2);
    expect(wy).toBeCloseTo(2, 2);
    expect(wz).toBeCloseTo(-6, 2);
  });

  it('resizeNodeVolume preserves voxels without clipping when shrinking to a size that still fits', () => {
    const node = makeNode(
      'bed',
      [32, 32, 32],
      (x, y, z) => (x >= 2 && x <= 9 && y >= 0 && y <= 3 && z >= 2 && z <= 7 ? 3 : 0),
      { position: [0, 2, 0], pivot: [16, 0, 16] }
    );
    const res = resizeNodeVolume(node, [12, 8, 10]);
    expect(res.changed).toBe(true);
    expect(res.size).toEqual([12, 8, 10]);
    expect(countNonZero(res.voxels)).toBe(8 * 4 * 6);
  });

  it('resizeNodeVolume recenters bottom pivot cleanly on empty parts', () => {
    const empty = makeNode('empty', [32, 32, 32]);
    const res = resizeNodeVolume(empty, [20, 12, 16]);
    expect(res.changed).toBe(true);
    expect(res.size).toEqual([20, 12, 16]);
    expect(res.pivot).toEqual([10, 0, 8]);
    expect(countNonZero(res.voxels)).toBe(0);
  });

  it('computePivotWithCompensation preserves rotated world anchor when moving pivot', () => {
    const res = computePivotWithCompensation([10, 0, 5], [0, 90, 0], [4, 0, 4], [8, 2, 4]);
    expect(res.pivot).toEqual([8, 2, 4]);
    // Rotating local delta (+4, +2, 0) by +90 deg around Y maps +X -> -Z, +Y -> +Y
    expect(res.position[0]).toBeCloseTo(10, 2);
    expect(res.position[1]).toBeCloseTo(2, 2);
    expect(res.position[2]).toBeCloseTo(1, 2);
  });

  it('computeAutoPivot center & bottom place pivot at occupied voxel bounds', () => {
    const node = makeNode(
      'box',
      [10, 10, 10],
      (x, y, z) => (x >= 2 && x <= 5 && y >= 2 && y <= 5 && z >= 2 && z <= 5 ? 7 : 0),
      { position: [0, 0, 0], pivot: [0, 0, 0] }
    );
    const center = computeAutoPivot(node, [node], 'center');
    expect(center.pivot).toEqual([4, 4, 4]);
    const bottom = computeAutoPivot(node, [node], 'bottom');
    expect(bottom.pivot).toEqual([4, 2, 4]);
  });

  it('rotateVolume90 four times returns identical voxel grid', () => {
    const node = makeNode('asym', [8, 6, 10], (x, y, z) =>
      x === 1 && y === 2 && z === 7 ? 9 : x === 5 && y === 0 && z === 2 ? 4 : 0
    );
    let voxels = node.voxels;
    let size = node.size;
    let pivot = node.pivot;
    for (let i = 0; i < 4; i++) {
      const r = rotateVolume90(voxels, size, pivot, 'y');
      voxels = r.voxels;
      size = r.size;
      pivot = r.pivot;
    }
    expect(size).toEqual(node.size);
    expect(Array.from(voxels)).toEqual(Array.from(node.voxels));
  });

  it('hollowVolume removes interior voxels of a solid 5x5x5 cube leaving 98 shell voxels', () => {
    const node = makeNode('cube', [5, 5, 5], () => 2);
    const res = hollowVolume(node.voxels, node.size, node.pivot);
    expect(res.changed).toBe(true);
    expect(countNonZero(res.voxels)).toBe(125 - 27);
  });

  it('booleanNodesOperation subtract carves overlapping voxels accurately', () => {
    const a = makeNode('a', [8, 8, 8], () => 1, { position: [0, 0, 0], pivot: [0, 0, 0] });
    const b = makeNode('b', [4, 4, 4], () => 2, { position: [2, 2, 2], pivot: [0, 0, 0] });
    const res = booleanNodesOperation(a, b, [a, b], 'subtract');
    expect(res.changed).toBe(true);
    expect(countNonZero(res.voxels)).toBe(8 * 8 * 8 - 4 * 4 * 4);
  });
});

describe('voxFormat — RLE, .vox Binary & .voxbench JSON Roundtrips', () => {
  it('RLE encode/decode roundtrips sparse and dense grids losslessly', () => {
    const input = new Uint8Array(4096);
    input[0] = 12;
    input[1] = 12;
    input[2] = 12;
    input[1000] = 77;
    input[4095] = 255;
    const encoded = rleEncodeUint8(input);
    expect(encoded.length).toBeLessThan(input.length);
    const decoded = rleDecodeUint8(encoded, input.length);
    expect(Array.from(decoded)).toEqual(Array.from(input));
  });

  it('MagicaVoxel .vox export -> parse roundtrip preserves voxel count and palette colors', () => {
    const node = makeNode(
      'hero',
      [10, 8, 6],
      (x, y, z) => (x < 4 && y < 3 && z < 2 ? 12 : 0),
      { position: [0, 0, 0], pivot: [0, 0, 0] }
    );
    const bytes = exportToVoxFile([node], DEFAULT_PALETTE);
    const parsed = parseVoxFile(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    );
    expect(parsed.nodes.length).toBeGreaterThanOrEqual(1);
    expect(countNonZero(parsed.voxels)).toBe(4 * 3 * 2);
    expect(parsed.palette[12].r).toBe(DEFAULT_PALETTE[12].r);
    expect(parsed.palette[12].g).toBe(DEFAULT_PALETTE[12].g);
    expect(parsed.palette[12].b).toBe(DEFAULT_PALETTE[12].b);
  });

  it('.voxbench JSON export -> import roundtrip preserves hierarchy, pivots, and voxels', () => {
    const root = makeNode('root', [8, 8, 8], (x, y, z) => (y === 0 ? 4 : 0), {
      position: [2, 0, -3],
      pivot: [4, 0, 4],
    });
    const child = makeNode('child', [4, 4, 4], () => 15, {
      parentId: 'root',
      position: [0, 4, 0],
      pivot: [2, 0, 2],
    });
    const json = exportToVoxbench([root, child], DEFAULT_PALETTE, { name: 'Test Scene' });
    const imported = importFromVoxbench(json);
    expect(imported.nodes).toHaveLength(2);
    expect(imported.nodes[0].pivot).toEqual([4, 0, 4]);
    expect(imported.nodes[1].parentId).toBe('root');
    expect(countNonZero(imported.nodes[0].voxels)).toBe(64);
    expect(countNonZero(imported.nodes[1].voxels)).toBe(64);
  });
});

describe('mesher — Greedy & Cube Mesh Integrity', () => {
  it('merges a 4x4x4 solid cube into exactly 6 quads (12 triangles) in greedy mode', () => {
    const node = makeNode('solid', [4, 4, 4], () => 1);
    const dual = buildVoxelMeshes(node.voxels, node.size, DEFAULT_PALETTE, node.pivot, 'greedy');
    expect(dual.voxelCount).toBe(64);
    expect(dual.opaque.triangleCount).toBe(12);
    expect(dual.opaque.positions.length).toBe(dual.opaque.normals.length);
    expect(dual.opaque.indices.length).toBe(36);
    expect(dual.transmissive.triangleCount).toBe(0);
  });

  it('produces valid non-degenerate buffers in cubes mode', () => {
    const node = makeNode('single', [4, 4, 4], (x, y, z) => (x === 1 && y === 1 && z === 1 ? 3 : 0));
    const dual = buildVoxelMeshes(node.voxels, node.size, DEFAULT_PALETTE, node.pivot, 'cubes');
    expect(dual.voxelCount).toBe(1);
    expect(dual.opaque.triangleCount).toBe(12);
    expect(dual.opaque.pbr.length).toBe((dual.opaque.positions.length / 3) * 4);
  });

  it('culls interior faces seamlessly across chunk boundaries and fast-exits empty chunks', () => {
    // Two adjacent voxels straddling the chunk boundary x = 31 and x = 32
    const node = makeNode(
      'cross-chunk',
      [64, 32, 32],
      (x, y, z) => (y === 0 && z === 0 && (x === 31 || x === 32) ? 1 : 0)
    );
    const leftChunk = buildVoxelChunkMeshes(node.voxels, node.size, DEFAULT_PALETTE, node.pivot, 'greedy', 0, 0, 0, CHUNK_SIZE);
    const rightChunk = buildVoxelChunkMeshes(node.voxels, node.size, DEFAULT_PALETTE, node.pivot, 'greedy', 1, 0, 0, CHUNK_SIZE);
    // Each voxel has 5 visible faces (10 triangles) instead of 6 (12 triangles) because the shared face across x=31|32 is culled
    expect(leftChunk.voxelCount).toBe(1);
    expect(rightChunk.voxelCount).toBe(1);
    expect(leftChunk.opaque.triangleCount).toBe(10);
    expect(rightChunk.opaque.triangleCount).toBe(10);

    // Completely empty volume chunk should fast-exit with 0 triangles
    const empty = makeNode('empty', [64, 32, 32]);
    const emptyChunk = buildVoxelChunkMeshes(empty.voxels, empty.size, DEFAULT_PALETTE, empty.pivot, 'greedy', 1, 0, 0, CHUNK_SIZE);
    expect(emptyChunk.voxelCount).toBe(0);
    expect(emptyChunk.opaque.triangleCount).toBe(0);
  });
});
