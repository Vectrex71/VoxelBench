/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { ParticlePresetType, SceneNode, VoxelParticleEmitter } from '../types/voxel';

export interface ParticlePresetMeta {
  type: ParticlePresetType;
  label: string;
  accentHex: string;
  defaultSpread: [number, number, number];
  defaultDensity: number;
  defaultSpeed: number;
  defaultVoxelSize: number;
  defaultHeight: number;
  defaultYOffset: number;
}

export const PARTICLE_PRESETS: ParticlePresetMeta[] = [
  {
    type: 'fire',
    label: 'Fire',
    accentHex: '#ff7a1c',
    defaultSpread: [5, 1, 5],
    defaultDensity: 85,
    defaultSpeed: 1.0,
    defaultVoxelSize: 0.95,
    defaultHeight: 16,
    defaultYOffset: 0,
  },
  {
    type: 'smoke',
    label: 'Smoke',
    accentHex: '#94a3b8',
    defaultSpread: [6, 2, 6],
    defaultDensity: 65,
    defaultSpeed: 0.85,
    defaultVoxelSize: 1.4,
    defaultHeight: 28,
    defaultYOffset: 2,
  },
  {
    type: 'sparks',
    label: 'Sparks',
    accentHex: '#ffd166',
    defaultSpread: [4, 1, 4],
    defaultDensity: 70,
    defaultSpeed: 1.25,
    defaultVoxelSize: 0.45,
    defaultHeight: 20,
    defaultYOffset: 1,
  },
  {
    type: 'rain',
    label: 'Rain',
    accentHex: '#5cc8ff',
    defaultSpread: [64, 4, 64],
    defaultDensity: 180,
    defaultSpeed: 1.4,
    defaultVoxelSize: 0.42,
    defaultHeight: 46,
    defaultYOffset: 38,
  },
  {
    type: 'snow',
    label: 'Snow',
    accentHex: '#e8f3ff',
    defaultSpread: [64, 6, 64],
    defaultDensity: 150,
    defaultSpeed: 0.75,
    defaultVoxelSize: 0.58,
    defaultHeight: 44,
    defaultYOffset: 36,
  },
];

export function getEmitterRotation(em: VoxelParticleEmitter): [number, number, number] {
  const r = em.rotation;
  if (Array.isArray(r) && r.length === 3) {
    return [Number(r[0]) || 0, Number(r[1]) || 0, Number(r[2]) || 0];
  }
  return [0, 0, 0];
}

export function getEmitterScale(em: VoxelParticleEmitter): [number, number, number] {
  const s = em.scale;
  if (Array.isArray(s) && s.length === 3) {
    return [
      Math.max(0.05, Math.min(20, Number(s[0]) || 1)),
      Math.max(0.05, Math.min(20, Number(s[1]) || 1)),
      Math.max(0.05, Math.min(20, Number(s[2]) || 1)),
    ];
  }
  return [1, 1, 1];
}

/**
 * Computes a SceneNode's composed world Matrix4 from its parent hierarchy (position + Euler XYZ rotation).
 */
export function computeSceneNodeWorldMatrix(
  nodes: SceneNode[],
  nodeId: string | null | undefined
): THREE.Matrix4 {
  const result = new THREE.Matrix4();
  if (!nodeId) return result;

  const chain: SceneNode[] = [];
  const visited = new Set<string>();
  let currId: string | null = nodeId;
  while (currId && !visited.has(currId)) {
    visited.add(currId);
    const node = nodes.find((n) => n.id === currId);
    if (!node) break;
    chain.push(node);
    currId = node.parentId;
  }

  const localMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const quat = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);

  for (let i = chain.length - 1; i >= 0; i--) {
    const n = chain[i];
    pos.set(n.position[0] || 0, n.position[1] || 0, n.position[2] || 0);
    euler.set(
      THREE.MathUtils.degToRad(n.rotation[0] || 0),
      THREE.MathUtils.degToRad(n.rotation[1] || 0),
      THREE.MathUtils.degToRad(n.rotation[2] || 0),
      'XYZ'
    );
    quat.setFromEuler(euler);
    localMat.compose(pos, quat, one);
    result.multiply(localMat);
  }
  return result;
}

/**
 * Computes a smart, visible spawn position for a new particle emitter.
 * Accounts for node pivot + hierarchy so emitters never spawn buried inside (0, 0, 0).
 */
export function computeSmartEmitterSpawnPos(
  type: ParticlePresetType,
  nodes: SceneNode[],
  activeNodeId?: string | null,
  parentId?: string | null
): [number, number, number] {
  const meta = PARTICLE_PRESETS.find((p) => p.type === type) || PARTICLE_PRESETS[0];
  const isWeather = type === 'rain' || type === 'snow';

  const refNode =
    (parentId ? nodes.find((n) => n.id === parentId) : null) ||
    (activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null) ||
    nodes.find((n) => !n.isController && n.voxels.length > 0) ||
    null;

  if (refNode && !refNode.isController && refNode.voxels.length > 0) {
    const [W, H, D] = refNode.size;
    const [px, py, pz] = refNode.pivot;
    const localCx = W * 0.5 - px;
    const localCy = (isWeather ? H + 18 : Math.max(4, H * 0.65)) - py;
    const localCz = D * 0.5 - pz;

    if (parentId && parentId === refNode.id) {
      return [
        parseFloat(localCx.toFixed(1)),
        parseFloat(localCy.toFixed(1)),
        parseFloat(localCz.toFixed(1)),
      ];
    }

    const worldMat = computeSceneNodeWorldMatrix(nodes, refNode.id);
    const v = new THREE.Vector3(localCx, localCy, localCz).applyMatrix4(worldMat);
    if (parentId) {
      const targetParentInv = computeSceneNodeWorldMatrix(nodes, parentId).invert();
      v.applyMatrix4(targetParentInv);
    }
    return [
      parseFloat(v.x.toFixed(1)),
      parseFloat((isWeather ? Math.max(28, v.y) : v.y).toFixed(1)),
      parseFloat(v.z.toFixed(1)),
    ];
  }

  return [0, isWeather ? meta.defaultYOffset : Math.max(6, meta.defaultYOffset + 4), 0];
}

/**
 * Reparents a particle emitter between World Root (null) and any SceneNode while
 * preserving its exact 3D world position, rotation, and scale.
 */
export function reparentParticleEmitter(
  em: VoxelParticleEmitter,
  newParentId: string | null,
  nodes: SceneNode[]
): VoxelParticleEmitter {
  const oldParentId = em.parentId || null;
  const targetParentId = newParentId || null;
  if (oldParentId === targetParentId) return em;

  const rot = getEmitterRotation(em);
  const scl = getEmitterScale(em);

  const localMat = new THREE.Matrix4().compose(
    new THREE.Vector3(em.position[0] || 0, em.position[1] || 0, em.position[2] || 0),
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(rot[0]),
        THREE.MathUtils.degToRad(rot[1]),
        THREE.MathUtils.degToRad(rot[2]),
        'XYZ'
      )
    ),
    new THREE.Vector3(scl[0], scl[1], scl[2])
  );

  const oldParentMat = computeSceneNodeWorldMatrix(nodes, oldParentId);
  const worldMat = oldParentMat.multiply(localMat);

  const newParentInv = computeSceneNodeWorldMatrix(nodes, targetParentId).invert();
  const nextLocalMat = newParentInv.multiply(worldMat);

  const nextPos = new THREE.Vector3();
  const nextQuat = new THREE.Quaternion();
  const nextScale = new THREE.Vector3();
  nextLocalMat.decompose(nextPos, nextQuat, nextScale);

  const nextEuler = new THREE.Euler().setFromQuaternion(nextQuat, 'XYZ');

  return {
    ...em,
    parentId: targetParentId,
    position: [
      parseFloat(nextPos.x.toFixed(2)),
      parseFloat(nextPos.y.toFixed(2)),
      parseFloat(nextPos.z.toFixed(2)),
    ],
    rotation: [
      Math.round(THREE.MathUtils.radToDeg(nextEuler.x) * 10) / 10,
      Math.round(THREE.MathUtils.radToDeg(nextEuler.y) * 10) / 10,
      Math.round(THREE.MathUtils.radToDeg(nextEuler.z) * 10) / 10,
    ],
    scale: [
      parseFloat(Math.max(0.05, Math.min(20, nextScale.x)).toFixed(2)),
      parseFloat(Math.max(0.05, Math.min(20, nextScale.y)).toFixed(2)),
      parseFloat(Math.max(0.05, Math.min(20, nextScale.z)).toFixed(2)),
    ],
  };
}

export function createParticleEmitter(
  type: ParticlePresetType,
  anchorPos: [number, number, number] = [0, 6, 0],
  index = 1,
  parentId: string | null = null
): VoxelParticleEmitter {
  const meta = PARTICLE_PRESETS.find((p) => p.type === type) || PARTICLE_PRESETS[0];
  return {
    id: `fx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${meta.label} ${index}`,
    type,
    enabled: true,
    position: [
      parseFloat((anchorPos[0] || 0).toFixed(1)),
      parseFloat((anchorPos[1] || 0).toFixed(1)),
      parseFloat((anchorPos[2] || 0).toFixed(1)),
    ],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    parentId,
    spread: [...meta.defaultSpread],
    density: meta.defaultDensity,
    speed: meta.defaultSpeed,
    voxelSize: meta.defaultVoxelSize,
    height: meta.defaultHeight,
  };
}

// Fast deterministic hash in [0, 1)
function hash1(n: number): number {
  let x = (n | 0) ^ 0x6c8e9cf5;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  x = x ^ (x >>> 15);
  return (x >>> 0) / 4294967296;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

function fract(x: number): number {
  return x - Math.floor(x);
}

const MAX_POOL_INSTANCES = 1800;

export class VoxelParticleSystem {
  public readonly group: THREE.Group;
  public readonly helperGroup: THREE.Group;

  private readonly sharedGeo: THREE.BoxGeometry;
  private readonly litMesh: THREE.InstancedMesh;
  private readonly glowMesh: THREE.InstancedMesh;
  private readonly rainMesh: THREE.InstancedMesh;
  private readonly litMat: THREE.MeshStandardMaterial;
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly rainMat: THREE.MeshBasicMaterial;

  // Lightweight wireframe spawn-volume + emission-direction helper for the selected emitter
  private readonly helperBoxGeo: THREE.EdgesGeometry;
  private readonly helperBoxMat: THREE.LineBasicMaterial;
  private readonly helperBoxLines: THREE.LineSegments;
  private readonly helperArrowGeo: THREE.BufferGeometry;
  private readonly helperArrowMat: THREE.LineBasicMaterial;
  private readonly helperArrowLines: THREE.LineSegments;
  private readonly helperCrossGeo: THREE.BufferGeometry;
  private readonly helperCrossMat: THREE.LineBasicMaterial;
  private readonly helperCrossLines: THREE.LineSegments;

  // Reusable zero-GC scratch transforms & colors
  private readonly emitterLocalMat = new THREE.Matrix4();
  private readonly emitterWorldMat = new THREE.Matrix4();
  private readonly localParticleMat = new THREE.Matrix4();
  private readonly m4 = new THREE.Matrix4();
  private readonly emPos = new THREE.Vector3();
  private readonly emEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  private readonly emQuat = new THREE.Quaternion();
  private readonly emScl = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'XYZ');
  private readonly scl = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private readonly tint = new THREE.Color();

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'voxelbench_particles';

    this.sharedGeo = new THREE.BoxGeometry(1, 1, 1);

    this.litMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.04,
    });
    this.glowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });

    this.litMesh = new THREE.InstancedMesh(this.sharedGeo, this.litMat, MAX_POOL_INSTANCES);
    this.glowMesh = new THREE.InstancedMesh(this.sharedGeo, this.glowMat, MAX_POOL_INSTANCES);
    this.rainMesh = new THREE.InstancedMesh(this.sharedGeo, this.rainMat, MAX_POOL_INSTANCES);

    for (const mesh of [this.litMesh, this.glowMesh, this.rainMesh]) {
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.raycast = () => {};
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Pre-allocate instanceColor buffer
      mesh.setColorAt(0, this.col.setRGB(1, 1, 1));
      if (mesh.instanceColor) {
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      }
      this.group.add(mesh);
    }

    // Selected Emitter 3D Helper (Wireframe spawn volume + emission direction arrow + origin crosshair)
    this.helperGroup = new THREE.Group();
    this.helperGroup.name = 'voxelbench_particle_helper';
    this.helperGroup.visible = false;
    this.helperGroup.matrixAutoUpdate = false;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.helperBoxGeo = new THREE.EdgesGeometry(unitBox);
    unitBox.dispose();
    this.helperBoxMat = new THREE.LineBasicMaterial({
      color: 0xff9f38,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    this.helperBoxLines = new THREE.LineSegments(this.helperBoxGeo, this.helperBoxMat);
    this.helperBoxLines.renderOrder = 998;
    this.helperBoxLines.raycast = () => {};
    this.helperGroup.add(this.helperBoxLines);

    // Unit direction arrow along +Y (scaled negatively along Y for rain/snow)
    const arrowVerts = new Float32Array([
      0, 0, 0, 0, 1, 0,
      0, 1, 0, 0.14, 0.82, 0,
      0, 1, 0, -0.14, 0.82, 0,
      0, 1, 0, 0, 0.82, 0.14,
      0, 1, 0, 0, 0.82, -0.14,
    ]);
    this.helperArrowGeo = new THREE.BufferGeometry();
    this.helperArrowGeo.setAttribute('position', new THREE.BufferAttribute(arrowVerts, 3));
    this.helperArrowMat = new THREE.LineBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.helperArrowLines = new THREE.LineSegments(this.helperArrowGeo, this.helperArrowMat);
    this.helperArrowLines.renderOrder = 999;
    this.helperArrowLines.raycast = () => {};
    this.helperGroup.add(this.helperArrowLines);

    // Origin 3-axis crosshair
    const c = 1.25;
    const crossVerts = new Float32Array([
      -c, 0, 0, c, 0, 0,
      0, -c, 0, 0, c, 0,
      0, 0, -c, 0, 0, c,
    ]);
    this.helperCrossGeo = new THREE.BufferGeometry();
    this.helperCrossGeo.setAttribute('position', new THREE.BufferAttribute(crossVerts, 3));
    this.helperCrossMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.helperCrossLines = new THREE.LineSegments(this.helperCrossGeo, this.helperCrossMat);
    this.helperCrossLines.renderOrder = 1000;
    this.helperCrossLines.raycast = () => {};
    this.helperGroup.add(this.helperCrossLines);
  }

  private composeEmitterWorldMatrix(
    em: VoxelParticleEmitter,
    nodeGroups?: Map<string, THREE.Group>
  ): THREE.Matrix4 {
    const ox = em.position[0] || 0;
    const oy = em.position[1] || 0;
    const oz = em.position[2] || 0;
    const rot = em.rotation;
    const rx = rot ? THREE.MathUtils.degToRad(Number(rot[0]) || 0) : 0;
    const ry = rot ? THREE.MathUtils.degToRad(Number(rot[1]) || 0) : 0;
    const rz = rot ? THREE.MathUtils.degToRad(Number(rot[2]) || 0) : 0;
    const scl = em.scale;
    const scx = scl ? Math.max(0.05, Math.min(20, Number(scl[0]) || 1)) : 1;
    const scy = scl ? Math.max(0.05, Math.min(20, Number(scl[1]) || 1)) : 1;
    const scz = scl ? Math.max(0.05, Math.min(20, Number(scl[2]) || 1)) : 1;

    this.emPos.set(ox, oy, oz);
    this.emEuler.set(rx, ry, rz, 'XYZ');
    this.emQuat.setFromEuler(this.emEuler);
    this.emScl.set(scx, scy, scz);
    this.emitterLocalMat.compose(this.emPos, this.emQuat, this.emScl);

    if (em.parentId && nodeGroups) {
      const parentGroup = nodeGroups.get(em.parentId);
      if (parentGroup) {
        parentGroup.updateMatrixWorld(false);
        this.emitterWorldMat.multiplyMatrices(parentGroup.matrixWorld, this.emitterLocalMat);
        return this.emitterWorldMat;
      }
    }

    this.emitterWorldMat.copy(this.emitterLocalMat);
    return this.emitterWorldMat;
  }

  /**
   * Deterministically evaluates all enabled emitters at exact timestamp `timeSec`
   * so live playback, scrubbing, Turntable, and Multi-Cam Director exports match 1:1.
   * Supports full 3D position, rotation, scale, and optional SceneNode parenting (`parentId`).
   */
  public update(
    emitters: VoxelParticleEmitter[] | undefined,
    timeSec: number,
    nodeGroups?: Map<string, THREE.Group>,
    selectedEmitterId?: string | null,
    showHelper = false
  ): void {
    if (!emitters || emitters.length === 0) {
      this.litMesh.count = 0;
      this.litMesh.visible = false;
      this.glowMesh.count = 0;
      this.glowMesh.visible = false;
      this.rainMesh.count = 0;
      this.rainMesh.visible = false;
      this.group.visible = false;
      this.helperGroup.visible = false;
      return;
    }

    let litCount = 0;
    let glowCount = 0;
    let rainCount = 0;
    const t = Number.isFinite(timeSec) ? timeSec : 0;
    let helperUpdated = false;

    for (let eIdx = 0; eIdx < emitters.length; eIdx++) {
      const em = emitters[eIdx];
      if (!em) continue;

      const worldMat = this.composeEmitterWorldMatrix(em, nodeGroups);

      // Update selected emitter wireframe helper (even if muted, so user can still position it!)
      if (showHelper && selectedEmitterId && em.id === selectedEmitterId) {
        const sx = Math.max(0.5, em.spread[0] || 4);
        const sy = Math.max(0.5, em.spread[1] || 1);
        const sz = Math.max(0.5, em.spread[2] || 4);
        const isWeather = em.type === 'rain' || em.type === 'snow';
        const arrowLen = Math.max(4, Math.min(20, (em.height || 18) * 0.5));
        const meta = PARTICLE_PRESETS.find((p) => p.type === em.type);

        this.helperGroup.matrix.copy(worldMat);
        this.helperGroup.matrixWorldNeedsUpdate = true;
        this.helperBoxLines.scale.set(sx, sy, sz);
        this.helperArrowLines.scale.set(
          Math.max(1.5, Math.min(5, arrowLen * 0.25)),
          isWeather ? -arrowLen : arrowLen,
          Math.max(1.5, Math.min(5, arrowLen * 0.25))
        );
        this.helperBoxMat.color.set(em.colorHex || meta?.accentHex || '#ff9f38');
        this.helperBoxMat.opacity = em.enabled ? 0.85 : 0.4;
        this.helperArrowMat.color.set(em.colorHex || meta?.accentHex || '#ffd166');
        this.helperGroup.visible = true;
        helperUpdated = true;
      }

      if (!em.enabled) continue;

      const count = Math.max(1, Math.min(260, Math.round(em.density || 60)));
      const speed = Math.max(0.1, Math.min(4.0, em.speed || 1.0));
      const vSize = Math.max(0.15, Math.min(3.5, em.voxelSize || 1.0));
      const height = Math.max(4, Math.min(128, em.height || 18));
      const sx = Math.max(0.5, em.spread[0] || 4);
      const sy = Math.max(0.5, em.spread[1] || 1);
      const sz = Math.max(0.5, em.spread[2] || 4);
      const baseSeed = hashString(em.id) ^ (eIdx * 7919);
      const hasCustomTint = Boolean(em.colorHex && em.colorHex.length >= 4);
      if (hasCustomTint && em.colorHex) {
        this.tint.set(em.colorHex);
      }

      for (let i = 0; i < count; i++) {
        const s0 = baseSeed + i * 313;
        const r1 = hash1(s0);
        const r2 = hash1(s0 + 17);
        const r3 = hash1(s0 + 53);
        const r4 = hash1(s0 + 97);
        const r5 = hash1(s0 + 149);

        if (em.type === 'fire') {
          if (glowCount >= MAX_POOL_INSTANCES) continue;
          const lifeRate = (0.55 + r4 * 0.55) * speed;
          const u = fract(r1 + t * lifeRate);
          const taper = 1 - u * 0.65;
          const px =
            (r2 - 0.5) * sx * taper +
            Math.sin(t * 4.2 + r5 * Math.PI * 2 + u * 5.0) * (0.45 + u * 0.9);
          const py = (r3 - 0.5) * sy + u * height;
          const pz =
            (r4 - 0.5) * sz * taper +
            Math.cos(t * 3.8 + r2 * Math.PI * 2 + u * 4.5) * (0.45 + u * 0.9);

          const scale = vSize * (0.65 + r5 * 0.6) * Math.sin(Math.min(1, u * 1.15) * Math.PI);
          if (scale < 0.05) continue;

          this.pos.set(px, py, pz);
          this.euler.set(u * 1.4 + r1, u * 2.1 + r2, r3);
          this.quat.setFromEuler(this.euler);
          this.scl.set(scale, scale * (1.05 + u * 0.35), scale);
          this.localParticleMat.compose(this.pos, this.quat, this.scl);
          this.m4.multiplyMatrices(worldMat, this.localParticleMat);

          if (hasCustomTint) {
            const lum = 1.6 - u * 1.1;
            this.col.copy(this.tint).multiplyScalar(Math.max(0.35, lum));
          } else if (u < 0.22) {
            this.col.setRGB(1.8, 1.65, 0.78); // hot yellow-white core (blooms!)
          } else if (u < 0.58) {
            this.col.setRGB(1.55, 0.68, 0.14); // vivid flame orange
          } else if (u < 0.85) {
            this.col.setRGB(1.1, 0.22, 0.08); // deep ember red
          } else {
            this.col.setRGB(0.28, 0.16, 0.14); // rising soot ember
          }

          this.glowMesh.setMatrixAt(glowCount, this.m4);
          this.glowMesh.setColorAt(glowCount, this.col);
          glowCount++;
        } else if (em.type === 'smoke') {
          if (litCount >= MAX_POOL_INSTANCES) continue;
          const lifeRate = (0.18 + r4 * 0.16) * speed;
          const u = fract(r1 + t * lifeRate);
          const windX = u * u * 4.5;
          const windZ = Math.sin(u * Math.PI + r5 * 6.28) * 1.8;
          const spreadGrow = 1 + u * 1.4;
          const px = (r2 - 0.5) * sx * spreadGrow + windX;
          const py = (r3 - 0.5) * sy + u * height;
          const pz = (r4 - 0.5) * sz * spreadGrow + windZ;

          const env = u < 0.12 ? u / 0.12 : u > 0.78 ? (1 - u) / 0.22 : 1.0;
          const scale = vSize * (0.75 + u * 1.15) * (0.7 + r5 * 0.5) * Math.max(0.05, env);

          this.pos.set(px, py, pz);
          this.euler.set(u * 0.9 + r1, u * 1.1 + r3, r2);
          this.quat.setFromEuler(this.euler);
          this.scl.set(scale, scale, scale);
          this.localParticleMat.compose(this.pos, this.quat, this.scl);
          this.m4.multiplyMatrices(worldMat, this.localParticleMat);

          if (hasCustomTint) {
            this.col.copy(this.tint).multiplyScalar(0.55 + u * 0.45);
          } else {
            const shade = 0.26 + u * 0.34 + (r5 - 0.5) * 0.08;
            this.col.setRGB(shade, shade * 1.02, shade * 1.08);
          }

          this.litMesh.setMatrixAt(litCount, this.m4);
          this.litMesh.setColorAt(litCount, this.col);
          litCount++;
        } else if (em.type === 'sparks') {
          if (glowCount >= MAX_POOL_INSTANCES) continue;
          const lifeRate = (0.7 + r5 * 0.8) * speed;
          const u = fract(r1 + t * lifeRate);
          const angle = r2 * Math.PI * 2;
          const radial = (2.5 + r3 * 8.5) * u;
          const gravityArc = u * height - 0.42 * height * u * u;
          const px = (r4 - 0.5) * sx + Math.cos(angle) * radial;
          const py = Math.max(-2, gravityArc);
          const pz = (r5 - 0.5) * sz + Math.sin(angle) * radial;

          const scale = vSize * (0.65 + r3 * 0.65) * (1 - u * 0.72);
          if (scale < 0.04) continue;

          this.pos.set(px, py, pz);
          this.euler.set(t * 4 + r1, t * 5 + r2, r4);
          this.quat.setFromEuler(this.euler);
          this.scl.set(scale, scale * 1.6, scale);
          this.localParticleMat.compose(this.pos, this.quat, this.scl);
          this.m4.multiplyMatrices(worldMat, this.localParticleMat);

          if (hasCustomTint) {
            this.col.copy(this.tint).multiplyScalar(1.65 - u * 0.8);
          } else {
            const heat = 1 - u;
            this.col.setRGB(1.8, 0.85 + heat * 0.85, 0.2 + heat * 0.65);
          }

          this.glowMesh.setMatrixAt(glowCount, this.m4);
          this.glowMesh.setColorAt(glowCount, this.col);
          glowCount++;
        } else if (em.type === 'rain') {
          if (rainCount >= MAX_POOL_INSTANCES) continue;
          const lifeRate = (0.95 + r4 * 0.55) * speed;
          const u = fract(r1 + t * lifeRate);
          const px = (r2 - 0.5) * sx + u * 2.2;
          const py = (r3 - 0.5) * sy - u * height;
          const pz = (r5 - 0.5) * sz;

          this.pos.set(px, py, pz);
          this.euler.set(0, 0, -0.05);
          this.quat.setFromEuler(this.euler);
          this.scl.set(vSize * 0.34, vSize * (4.2 + r4 * 2.2), vSize * 0.34);
          this.localParticleMat.compose(this.pos, this.quat, this.scl);
          this.m4.multiplyMatrices(worldMat, this.localParticleMat);

          if (hasCustomTint) {
            this.col.copy(this.tint);
          } else {
            this.col.setRGB(0.58 + r4 * 0.22, 0.8 + r4 * 0.14, 1.0);
          }

          this.rainMesh.setMatrixAt(rainCount, this.m4);
          this.rainMesh.setColorAt(rainCount, this.col);
          rainCount++;
        } else if (em.type === 'snow') {
          if (litCount >= MAX_POOL_INSTANCES) continue;
          const lifeRate = (0.14 + r4 * 0.12) * speed;
          const u = fract(r1 + t * lifeRate);
          const swayX = Math.sin(t * 1.4 + r5 * 12.0 + u * 6.0) * 2.4;
          const swayZ = Math.cos(t * 1.1 + r2 * 10.0 + u * 5.0) * 2.0;
          const px = (r2 - 0.5) * sx + swayX;
          const py = (r3 - 0.5) * sy - u * height;
          const pz = (r4 - 0.5) * sz + swayZ;

          const env = u < 0.08 ? u / 0.08 : u > 0.88 ? (1 - u) / 0.12 : 1.0;
          const scale = vSize * (0.65 + r5 * 0.7) * Math.max(0.05, env);

          this.pos.set(px, py, pz);
          this.euler.set(t * 0.8 + r1, t * 1.1 + r2, r3);
          this.quat.setFromEuler(this.euler);
          this.scl.set(scale, scale, scale);
          this.localParticleMat.compose(this.pos, this.quat, this.scl);
          this.m4.multiplyMatrices(worldMat, this.localParticleMat);

          if (hasCustomTint) {
            this.col.copy(this.tint);
          } else {
            const b = 0.88 + r5 * 0.12;
            this.col.setRGB(b * 0.94, b * 0.97, b);
          }

          this.litMesh.setMatrixAt(litCount, this.m4);
          this.litMesh.setColorAt(litCount, this.col);
          litCount++;
        }
      }
    }

    if (!helperUpdated) {
      this.helperGroup.visible = false;
    }

    this.litMesh.count = litCount;
    this.litMesh.visible = litCount > 0;
    if (litCount > 0) {
      this.litMesh.instanceMatrix.needsUpdate = true;
      if (this.litMesh.instanceColor) this.litMesh.instanceColor.needsUpdate = true;
    }

    this.glowMesh.count = glowCount;
    this.glowMesh.visible = glowCount > 0;
    if (glowCount > 0) {
      this.glowMesh.instanceMatrix.needsUpdate = true;
      if (this.glowMesh.instanceColor) this.glowMesh.instanceColor.needsUpdate = true;
    }

    this.rainMesh.count = rainCount;
    this.rainMesh.visible = rainCount > 0;
    if (rainCount > 0) {
      this.rainMesh.instanceMatrix.needsUpdate = true;
      if (this.rainMesh.instanceColor) this.rainMesh.instanceColor.needsUpdate = true;
    }

    this.group.visible = litCount > 0 || glowCount > 0 || rainCount > 0;
  }

  public dispose(): void {
    this.sharedGeo.dispose();
    this.litMat.dispose();
    this.glowMat.dispose();
    this.rainMat.dispose();
    this.helperBoxGeo.dispose();
    this.helperBoxMat.dispose();
    this.helperArrowGeo.dispose();
    this.helperArrowMat.dispose();
    this.helperCrossGeo.dispose();
    this.helperCrossMat.dispose();
  }
}
