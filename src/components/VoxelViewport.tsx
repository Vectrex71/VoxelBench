/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { ViewCube, ViewCubeFace } from './ViewCube';
import { Move, RotateCw, Globe, Box, Eye, EyeOff, Focus, X } from 'lucide-react';
import {
  EditTool,
  PaintTool,
  PaletteColor,
  RenderSettings,
  SceneNode,
  VoxelCoord,
  WorkspacePersona,
} from '../types/voxel';
import { buildGreedyMesh, createGeometryFromMeshData } from '../utils/mesher';
import { createVoxelMaterial } from '../utils/voxelMaterial';
import { bresenham3D, faceExtrude, floodFill3D, getBoxVoxels } from '../utils/voxelAlgorithms';
import { sounds } from '../utils/audio';

interface VoxelViewportProps {
  nodes: SceneNode[];
  activeNodeId: string;
  isolatedNodeId?: string | null;
  onToggleIsolateNode?: (id?: string) => void;
  onToggleMirror?: (axis: 'x' | 'y' | 'z') => void;
  palette: PaletteColor[];
  persona: WorkspacePersona;
  editTool: EditTool;
  paintTool: PaintTool;
  activeColorIndex: number;
  brushSize: number;
  mirrorX: boolean;
  mirrorY: boolean;
  mirrorZ: boolean;
  renderSettings: RenderSettings;
  currentFrame: number;
  isPlaying: boolean;
  stats?: { voxels: number; triangles: number };
  cursorCoord?: VoxelCoord | null;
  activeNode?: SceneNode;
  onModifyNodeVoxels: (
    nodeId: string,
    newVoxels: Uint8Array,
    description: string,
    newSize?: [number, number, number],
    newPivot?: [number, number, number]
  ) => void;
  onSelectColor: (colorIndex: number) => void;
  onCursorCoordChange: (coord: VoxelCoord | null) => void;
  onStatsChange: (stats: { voxels: number; triangles: number }) => void;
  onSelectNode?: (nodeId: string) => void;
  onUpdateNodeTransform?: (
    nodeId: string,
    position: [number, number, number],
    rotation: [number, number, number]
  ) => void;
}

export const VoxelViewport: React.FC<VoxelViewportProps> = ({
  nodes,
  activeNodeId,
  isolatedNodeId,
  onToggleIsolateNode,
  onToggleMirror,
  palette,
  persona,
  editTool,
  paintTool,
  activeColorIndex,
  brushSize,
  mirrorX,
  mirrorY,
  mirrorZ,
  renderSettings,
  currentFrame,
  isPlaying,
  stats,
  cursorCoord,
  activeNode,
  onModifyNodeVoxels,
  onSelectColor,
  onCursorCoordChange,
  onStatsChange,
  onSelectNode,
  onUpdateNodeTransform,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Gizmo & ViewCube Controls State
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate'>('translate');
  const [gizmoSpace, setGizmoSpace] = useState<'local' | 'world'>('local');
  const [showGizmo, setShowGizmo] = useState(true);

  // Three.js instances
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const orbitControlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const tcHelperRef = useRef<THREE.Object3D | null>(null);
  const isGizmoDraggingRef = useRef(false);
  const viewCubeRef = useRef<HTMLDivElement | null>(null);

  const onUpdateNodeTransformRef = useRef(onUpdateNodeTransform);
  onUpdateNodeTransformRef.current = onUpdateNodeTransform;

  // Lighting refs
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);
  const groundShadowMeshRef = useRef<THREE.Mesh | null>(null);

  // Meshes mapped by nodeId
  const nodeMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const nodeGroupsRef = useRef<Map<string, THREE.Group>>(new Map());

  // High-visibility 3D Voxel Cursor & Indicator
  const cursorGroupRef = useRef<THREE.Group | null>(null);
  const cursorPreviewMeshRef = useRef<THREE.Mesh | null>(null);
  const cursorWireMeshRef = useRef<THREE.LineSegments | null>(null);
  const cursorFaceHighlightRef = useRef<THREE.Mesh | null>(null);
  const mirrorCursorGroupRef = useRef<THREE.Group | null>(null);
  const mirrorPlaneMeshRef = useRef<THREE.Mesh | null>(null);

  const boundingBoxRef = useRef<THREE.LineSegments | null>(null);
  const pivotMarkerRef = useRef<THREE.Group | null>(null);

  // Interaction State
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const isDraggingRef = useRef(false);
  const isDrawingRef = useRef(false);
  const dragStartCoordRef = useRef<VoxelCoord | null>(null);
  const currentHoverCoordRef = useRef<{
    nodeId: string;
    placeCoord: VoxelCoord;
    hitCoord: VoxelCoord;
    normal: [number, number, number];
  } | null>(null);

  // Builder mode movement
  const keysPressedRef = useRef<{ [key: string]: boolean }>({});
  const playerVelocityRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const cameraEulerRef = useRef<THREE.Euler>(new THREE.Euler(0, 0, 0, 'YXZ'));
  const lastBuilderTargetPosRef = useRef<THREE.Vector3 | null>(null);
  const prevPersonaRef = useRef<WorkspacePersona>(persona);

  // Pointer event refs to ensure native canvas listeners always call latest handlers
  const handlePointerMoveRef = useRef<((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => void) | null>(null);
  const handlePointerDownRef = useRef<((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => void) | null>(null);
  const handlePointerUpRef = useRef<((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => void) | null>(null);
  const handlePointerLeaveRef = useRef<(() => void) | null>(null);
  const performBuilderRaycastRef = useRef<(() => any) | null>(null);

  const personaRef = useRef(persona);
  personaRef.current = persona;

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const activeNodeIdRef = useRef(activeNodeId);
  activeNodeIdRef.current = activeNodeId;

  const activeColorIndexRef = useRef(activeColorIndex);
  activeColorIndexRef.current = activeColorIndex;

  const isolatedNodeIdRef = useRef(isolatedNodeId);
  isolatedNodeIdRef.current = isolatedNodeId;

  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  const prevNodeIdsRef = useRef<string>('');

  const isPointerLockedRef = useRef(false);

  // Detect Software WebGL
  const isSoftwareGlRef = useRef(false);

  // 1. Initial Scene Setup
  useEffect(() => {
    if (!containerRef.current) return;

    // Detect software renderer
    const glProbe = document.createElement('canvas').getContext('webgl2');
    if (glProbe) {
      const ext = glProbe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : glProbe.RENDERER;
      const gpu = String(glProbe.getParameter(param));
      glProbe.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGlRef.current = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(renderSettings.backdropColor);
    sceneRef.current = scene;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    const camera = new THREE.PerspectiveCamera(renderSettings.fov || 45, width / height, 0.1, 1000);
    camera.position.set(38, 28, 48);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGlRef.current,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // Needed for snapshot exports!
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGlRef.current ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGlRef.current;
    rendererRef.current = renderer;
    containerRef.current.appendChild(renderer.domElement);
    canvasRef.current = renderer.domElement;

    // Native pointer event listeners on canvas for immediate, unhindered interaction
    const onCanvasPointerMove = (e: PointerEvent) => {
      handlePointerMoveRef.current?.(e);
    };
    const onCanvasPointerDown = (e: PointerEvent) => {
      handlePointerDownRef.current?.(e);
    };
    const onCanvasPointerUp = (e: PointerEvent) => {
      handlePointerUpRef.current?.(e);
    };
    const onCanvasPointerLeave = () => {
      handlePointerLeaveRef.current?.();
    };

    const canvas = renderer.domElement;
    canvas.addEventListener('pointermove', onCanvasPointerMove);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    canvas.addEventListener('pointerup', onCanvasPointerUp);
    canvas.addEventListener('pointerleave', onCanvasPointerLeave);

    const onWindowPointerUp = (e: PointerEvent) => {
      if (e.button === 0) {
        isDrawingRef.current = false;
        if (orbitControlsRef.current && personaRef.current !== 'builder') {
          orbitControlsRef.current.enabled = true;
        }
      }
    };
    window.addEventListener('pointerup', onWindowPointerUp);

    // OrbitControls: Right-click rotates camera, Middle-click/Scroll zooms
    // Left-click is reserved for Voxel placement/editing!
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGlRef.current;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 8, 0);
    controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE, // Do not steal Left Click in edit/paint modes!
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    orbitControlsRef.current = controls;

    // 3D TransformControls Gizmo for moving/rotating parts and master controllers
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.size = 0.85;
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
      }
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = !isDragging && personaRef.current !== 'builder';
      }
    });

    transformControls.addEventListener('mouseUp', () => {
      const obj = transformControls.object;
      if (!obj || !obj.userData?.nodeId) return;
      const nodeId = obj.userData.nodeId;
      const node = nodesRef.current.find(n => n.id === nodeId);
      if (!node) return;

      const pos: [number, number, number] = [
        parseFloat(obj.position.x.toFixed(2)),
        parseFloat(obj.position.y.toFixed(2)),
        parseFloat(obj.position.z.toFixed(2)),
      ];
      const rot: [number, number, number] = [
        Math.round(THREE.MathUtils.radToDeg(obj.rotation.x)),
        Math.round(THREE.MathUtils.radToDeg(obj.rotation.y)),
        Math.round(THREE.MathUtils.radToDeg(obj.rotation.z)),
      ];

      onUpdateNodeTransformRef.current?.(nodeId, pos, rot);
    });

    // Balanced 3-Point Studio Lighting
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(30, 45, 25);
    keyLight.castShadow = !isSoftwareGlRef.current;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 150;
    const d = 35;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.85); // Cool blue fill
    fillLight.position.set(-30, 20, -20);
    scene.add(fillLight);
    fillLightRef.current = fillLight;

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.2); // Cyan rim light
    rimLight.position.set(0, 30, -35);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const ambientLight = new THREE.AmbientLight(0x1e293b, 0.9);
    scene.add(ambientLight);
    ambientLightRef.current = ambientLight;

    // Floor Grid
    const grid = new THREE.GridHelper(64, 64, 0x38bdf8, 0x1a273e);
    grid.position.y = -0.01;
    scene.add(grid);
    gridHelperRef.current = grid;

    // Soft Radial Contact Shadow plane
    const shadowGeo = new THREE.PlaneGeometry(64, 64);
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const ctx = shadowCanvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.25)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.005;
    scene.add(shadowMesh);
    groundShadowMeshRef.current = shadowMesh;

    // High-Visibility 3D Voxel Cursor & Indicator (Group)
    const cursorGroup = new THREE.Group();
    cursorGroup.visible = false;

    // 1. Semi-transparent 3D ghost voxel cube
    const previewGeo = new THREE.BoxGeometry(1.002, 1.002, 1.002);
    const previewMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const previewMesh = new THREE.Mesh(previewGeo, previewMat);
    previewMesh.renderOrder = 998;
    cursorGroup.add(previewMesh);
    cursorPreviewMeshRef.current = previewMesh;

    // 2. High-contrast wireframe edge outlines (depthTest false = always visible!)
    const wireGeo = new THREE.EdgesGeometry(previewGeo);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 1.0,
      linewidth: 2,
      depthTest: false,
    });
    const wireMesh = new THREE.LineSegments(wireGeo, wireMat);
    wireMesh.renderOrder = 999;
    cursorGroup.add(wireMesh);
    cursorWireMeshRef.current = wireMesh;

    // 3. Highlight quad on target block face
    const faceGeo = new THREE.PlaneGeometry(0.98, 0.98);
    const faceMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.renderOrder = 997;
    faceMesh.visible = false;
    cursorGroup.add(faceMesh);
    cursorFaceHighlightRef.current = faceMesh;

    scene.add(cursorGroup);
    cursorGroupRef.current = cursorGroup;

    // 4. Symmetrical Mirror Ghost Cursor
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

    // 5. Visual Symmetry Guide Plane
    const mirrorPlaneGeo = new THREE.PlaneGeometry(32, 32);
    const mirrorPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mirrorPlaneMesh = new THREE.Mesh(mirrorPlaneGeo, mirrorPlaneMat);
    mirrorPlaneMesh.visible = false;
    scene.add(mirrorPlaneMesh);
    mirrorPlaneMeshRef.current = mirrorPlaneMesh;

    // Bounding Box outline
    const boundGeo = new THREE.BoxGeometry(1, 1, 1);
    const boundWire = new THREE.WireframeGeometry(boundGeo);
    const boundingBox = new THREE.LineSegments(
      boundWire,
      new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.35 })
    );
    scene.add(boundingBox);
    boundingBoxRef.current = boundingBox;

    // Pivot marker
    const pivotGroup = new THREE.Group();
    const pivotSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true })
    );
    const axesHelper = new THREE.AxesHelper(1.8);
    pivotGroup.add(pivotSphere);
    pivotGroup.add(axesHelper);
    pivotGroup.visible = false;
    scene.add(pivotGroup);
    pivotMarkerRef.current = pivotGroup;

    // Animation Loop
    let animationFrameId: number;
    const clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const delta = clock.getDelta();

      // Builder mode movement & live crosshair targeting
      if (personaRef.current === 'builder' && cameraRef.current) {
        const speed = 14.0 * delta;
        const dir = new THREE.Vector3();
        const cam = cameraRef.current;

        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        forward.y = 0;
        forward.normalize();
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
        right.y = 0;
        right.normalize();

        const keys = keysPressedRef.current;
        if (keys['KeyW'] || keys['Keyw'] || keys['w'] || keys['W'] || keys['ArrowUp']) dir.add(forward);
        if (keys['KeyS'] || keys['Keys'] || keys['s'] || keys['S'] || keys['ArrowDown']) dir.sub(forward);
        if (keys['KeyD'] || keys['Keyd'] || keys['d'] || keys['D'] || keys['ArrowRight']) dir.add(right);
        if (keys['KeyA'] || keys['Keya'] || keys['a'] || keys['A'] || keys['ArrowLeft']) dir.sub(right);
        if (keys['Space']) cam.position.y += speed;
        if (keys['ShiftLeft'] || keys['ShiftRight'] || keys['KeyC'] || keys['c'] || keys['C']) {
          cam.position.y = Math.max(0.6, cam.position.y - speed);
        }

        if (dir.lengthSq() > 0) {
          dir.normalize();
          cam.position.addScaledVector(dir, speed);
        }

        // Live crosshair target raycast in Builder mode
        const hit = performBuilderRaycastRef.current?.();
        if (hit && cursorGroupRef.current && cursorPreviewMeshRef.current && cursorWireMeshRef.current) {
          const targetV = hit.hitVoxel;
          let worldTarget: THREE.Vector3;
          if (hit.hitMesh) {
            worldTarget = hit.hitMesh.localToWorld(
              new THREE.Vector3(
                targetV.x - hit.targetNode.pivot[0] + 0.5,
                targetV.y - hit.targetNode.pivot[1] + 0.5,
                targetV.z - hit.targetNode.pivot[2] + 0.5
              )
            );
            cursorGroupRef.current.quaternion.copy(hit.hitMesh.getWorldQuaternion(new THREE.Quaternion()));
          } else {
            const group = nodeGroupsRef.current.get(hit.targetNode.id);
            worldTarget = new THREE.Vector3(
              targetV.x - hit.targetNode.pivot[0] + 0.5,
              targetV.y - hit.targetNode.pivot[1] + 0.5,
              targetV.z - hit.targetNode.pivot[2] + 0.5
            );
            if (group) {
              group.localToWorld(worldTarget);
              cursorGroupRef.current.quaternion.copy(group.getWorldQuaternion(new THREE.Quaternion()));
            } else {
              worldTarget.add(new THREE.Vector3(...hit.targetNode.position));
              cursorGroupRef.current.quaternion.identity();
            }
          }
          cursorGroupRef.current.position.copy(worldTarget);
          cursorGroupRef.current.visible = true;
          lastBuilderTargetPosRef.current = worldTarget.clone();

          const prevMat = cursorPreviewMeshRef.current.material as THREE.MeshBasicMaterial;
          const wireMat = cursorWireMeshRef.current.material as THREE.LineBasicMaterial;
          prevMat.color.setHex(0x38bdf8);
          prevMat.opacity = 0.25;
          wireMat.color.setHex(0x38bdf8);
        } else if (cursorGroupRef.current) {
          cursorGroupRef.current.visible = false;
        }
      } else if (orbitControlsRef.current) {
        orbitControlsRef.current.update();
      }

      // Sync ViewCube 3D CSS matrix with Camera orientation
      if (viewCubeRef.current && cameraRef.current) {
        const mat = new THREE.Matrix4();
        mat.extractRotation(cameraRef.current.matrixWorldInverse);
        const e = mat.elements;
        // Invert Y for CSS screen coordinates: e[1], e[5], e[9]
        viewCubeRef.current.style.transform = `matrix3d(${e[0].toFixed(5)}, ${(-e[1]).toFixed(5)}, ${e[2].toFixed(5)}, 0, ${e[4].toFixed(5)}, ${(-e[5]).toFixed(5)}, ${e[6].toFixed(5)}, 0, ${e[8].toFixed(5)}, ${(-e[9]).toFixed(5)}, ${e[10].toFixed(5)}, 0, 0, 0, 0, 1)`;
      }

      renderer.render(scene, camera);
    };

    animate();

    // Resize Handler with ResizeObserver for responsive floating card layout
    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      if (w <= 0 || h <= 0) return;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      window.removeEventListener('pointerup', onWindowPointerUp);
      canvas.removeEventListener('pointermove', onCanvasPointerMove);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas.removeEventListener('pointerup', onCanvasPointerUp);
      canvas.removeEventListener('pointerleave', onCanvasPointerLeave);
      transformControls.dispose();
      renderer.dispose();
      rendererRef.current = null;
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 2. Update Render Settings and Lights
  useEffect(() => {
    if (!sceneRef.current) return;
    sceneRef.current.background = new THREE.Color(renderSettings.backdropColor);

    if (keyLightRef.current) {
      keyLightRef.current.intensity = renderSettings.keyLightIntensity;
      keyLightRef.current.color = new THREE.Color(renderSettings.keyLightColor || '#ffffff');
    }
    if (fillLightRef.current) {
      fillLightRef.current.intensity = renderSettings.fillLightIntensity;
    }
    if (rimLightRef.current) {
      rimLightRef.current.intensity = renderSettings.rimLightIntensity;
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = renderSettings.ambientIntensity;
    }
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = renderSettings.groundGrid;
    }
    if (groundShadowMeshRef.current) {
      groundShadowMeshRef.current.visible = renderSettings.groundShadow;
    }
    if (cameraRef.current) {
      cameraRef.current.fov = renderSettings.fov;
      cameraRef.current.updateProjectionMatrix();
    }

    // Update voxel appearance shader uniforms across all active meshes
    const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
    nodeMeshesRef.current.forEach(mesh => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat?.userData?.voxelUniforms) {
        mat.userData.voxelUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
        mat.userData.voxelUniforms.uGridDarkness.value = renderSettings.edgeDarkness;
        mat.userData.voxelUniforms.uStudsEnabled.value = renderSettings.studs ? 1.0 : 0.0;
      }
    });
  }, [renderSettings]);

  // Auto-fit camera around all target nodes (supporting hierarchy & world matrices)
  const fitCameraToNodes = useCallback((targetNodes: SceneNode[]) => {
    if (!cameraRef.current || !orbitControlsRef.current) return;
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;

    // Ensure scene hierarchy matrices are fully evaluated
    if (sceneRef.current) {
      sceneRef.current.updateMatrixWorld(true);
    }

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let hasVoxels = false;

    targetNodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (group) {
        group.updateWorldMatrix(true, false);
      }
      const [w, h, d] = node.size;
      const wh = w * h;
      for (let z = 0; z < d; z++) {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (node.voxels[x + y * w + z * wh] > 0) {
              const localV = new THREE.Vector3(
                x - node.pivot[0] + 0.5,
                y - node.pivot[1] + 0.5,
                z - node.pivot[2] + 0.5
              );
              const worldV = group ? localV.applyMatrix4(group.matrixWorld) : localV.add(new THREE.Vector3(...node.position));
              minX = Math.min(minX, worldV.x);
              minY = Math.min(minY, worldV.y);
              minZ = Math.min(minZ, worldV.z);
              maxX = Math.max(maxX, worldV.x);
              maxY = Math.max(maxY, worldV.y);
              maxZ = Math.max(maxZ, worldV.z);
              hasVoxels = true;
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
    camera.position.set(centerX + dist * 0.7, centerY + dist * 0.6, centerZ + dist * 0.9);
    camera.lookAt(centerX, centerY, centerZ);
    controls.update();
  }, []);

  // Listen for 'F' key to frame model in view
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.toLowerCase() === 'f' && personaRef.current !== 'builder') {
        fitCameraToNodes(nodesRef.current);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [fitCameraToNodes]);

  // Snap camera view via ViewCube faces
  const snapCameraToView = useCallback((face: ViewCubeFace) => {
    if (!cameraRef.current || !orbitControlsRef.current) return;
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;
    const target = controls.target.clone();
    const dist = Math.max(18, camera.position.distanceTo(target));

    switch (face) {
      case 'top':
        camera.position.set(target.x, target.y + dist, target.z + 0.001);
        camera.up.set(0, 0, -1);
        break;
      case 'bottom':
        camera.position.set(target.x, target.y - dist, target.z + 0.001);
        camera.up.set(0, 0, 1);
        break;
      case 'front':
        camera.position.set(target.x, target.y, target.z + dist);
        camera.up.set(0, 1, 0);
        break;
      case 'back':
        camera.position.set(target.x, target.y, target.z - dist);
        camera.up.set(0, 1, 0);
        break;
      case 'left':
        camera.position.set(target.x - dist, target.y, target.z);
        camera.up.set(0, 1, 0);
        break;
      case 'right':
        camera.position.set(target.x + dist, target.y, target.z);
        camera.up.set(0, 1, 0);
        break;
      case 'iso':
      default:
        const iso = dist * 0.707;
        camera.position.set(target.x + iso, target.y + iso * 0.85, target.z + iso);
        camera.up.set(0, 1, 0);
        break;
    }
    camera.lookAt(target);
    controls.update();
    sounds.playTick();
  }, []);

  // Rotate camera in 90 deg steps around target
  const rotateCameraAroundTarget = useCallback((angleDeg: number) => {
    if (!cameraRef.current || !orbitControlsRef.current) return;
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;
    const target = controls.target.clone();
    const offset = camera.position.clone().sub(target);
    const rad = THREE.MathUtils.degToRad(angleDeg);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), rad);
    camera.position.copy(target).add(offset);
    camera.lookAt(target);
    controls.update();
    sounds.playTick();
  }, []);

  // Attach/Detach TransformControls when active node, gizmoMode, showGizmo, or isolatedNodeId changes
  useEffect(() => {
    const tc = transformControlsRef.current;
    if (!tc) return;

    // In Solo / Isolation mode, completely detach the Gizmo so the isolated part is 100% clean and unobstructed for voxel editing!
    if (!showGizmo || persona === 'builder' || isolatedNodeId) {
      tc.detach();
      tc.enabled = false;
      return;
    }

    const group = nodeGroupsRef.current.get(activeNodeId);
    if (group) {
      tc.attach(group);
      tc.setMode(gizmoMode);
      tc.setSpace(gizmoSpace);
      tc.enabled = true;
    } else {
      tc.detach();
      tc.enabled = false;
    }
  }, [gizmoMode, gizmoSpace, showGizmo, activeNodeId, persona, nodes, isolatedNodeId]);

  // Keyboard shortcuts for Gizmo (W = Move, E = Rotate, Q = Toggle Gizmo)
  useEffect(() => {
    const handleGizmoKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (personaRef.current === 'builder') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key.toLowerCase() === 'w') {
        setGizmoMode('translate');
        setShowGizmo(true);
      } else if (e.key.toLowerCase() === 'e') {
        setGizmoMode('rotate');
        setShowGizmo(true);
      } else if (e.key.toLowerCase() === 'q') {
        setShowGizmo(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleGizmoKey);
    return () => window.removeEventListener('keydown', handleGizmoKey);
  }, []);

  // 3. Update Voxel Meshes when nodes or palette changes
  useEffect(() => {
    if (!sceneRef.current) return;
    const scene = sceneRef.current;

    // Auto-fit camera when a new model/project is loaded
    const currentIds = nodes.map(n => n.id).join(',');
    const prevIds = prevNodeIdsRef.current;
    prevNodeIdsRef.current = currentIds;

    const isCompletelyNewModel = prevIds !== '' && !nodes.some(n => prevIds.includes(n.id));
    if (isCompletelyNewModel && persona !== 'builder') {
      fitCameraToNodes(nodes);
    }

    let totalVoxels = 0;
    let totalTriangles = 0;

    // 1. Ensure all node groups exist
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

    // 2. Attach node groups according to parentId hierarchy (VoxEdit Controller & rigged bone parenting)
    nodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (!group) return;

      const parentId = node.parentId;
      if (parentId && nodeGroupsRef.current.has(parentId)) {
        const parentGroup = nodeGroupsRef.current.get(parentId)!;
        if (group.parent !== parentGroup) {
          parentGroup.add(group);
        }
      } else {
        if (group.parent !== scene) {
          scene.add(group);
        }
      }
    });

    // 3. Compute ancestors of isolatedNodeId if Solo mode is active
    // CRITICAL: Three.js hides an entire subtree if any parent has visible = false.
    // To show an isolated child (e.g. Right Arm), all of its ancestors (Torso, Master Controller)
    // MUST have group.visible = true, while their voxel meshes have mesh.visible = false!
    const isolatedAncestors = new Set<string>();
    if (isolatedNodeId) {
      let curr: string | null = isolatedNodeId;
      while (curr) {
        isolatedAncestors.add(curr);
        const parent = nodes.find(n => n.id === curr);
        curr = parent?.parentId || null;
      }
    }

    // 4. Process each node transform and voxel mesh
    nodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (!group) return;

      // Group visibility:
      // If Solo mode is active, keep ancestor groups visible to allow tree traversal to isolated node.
      if (isolatedNodeId) {
        group.visible = isolatedAncestors.has(node.id);
      } else {
        group.visible = node.visible;
      }

      // Base Transform
      let posX = node.position[0];
      let posY = node.position[1];
      let posZ = node.position[2];
      let rotX = THREE.MathUtils.degToRad(node.rotation[0]);
      let rotY = THREE.MathUtils.degToRad(node.rotation[1]);
      let rotZ = THREE.MathUtils.degToRad(node.rotation[2]);

      // If animation is active, interpolate keyframes
      if (node.keyframes && node.keyframes.length > 0) {
        const sorted = [...node.keyframes].sort((a, b) => a.frame - b.frame);
        let prev = sorted[0];
        let next = sorted[sorted.length - 1];

        for (let i = 0; i < sorted.length; i++) {
          if (sorted[i].frame <= currentFrame) {
            prev = sorted[i];
          }
          if (sorted[i].frame >= currentFrame) {
            next = sorted[i];
            break;
          }
        }

        if (prev === next) {
          posX = prev.position[0];
          posY = prev.position[1];
          posZ = prev.position[2];
          rotX = THREE.MathUtils.degToRad(prev.rotation[0]);
          rotY = THREE.MathUtils.degToRad(prev.rotation[1]);
          rotZ = THREE.MathUtils.degToRad(prev.rotation[2]);
        } else {
          const t = (currentFrame - prev.frame) / (next.frame - prev.frame);
          posX = THREE.MathUtils.lerp(prev.position[0], next.position[0], t);
          posY = THREE.MathUtils.lerp(prev.position[1], next.position[1], t);
          posZ = THREE.MathUtils.lerp(prev.position[2], next.position[2], t);

          const qPrev = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              THREE.MathUtils.degToRad(prev.rotation[0]),
              THREE.MathUtils.degToRad(prev.rotation[1]),
              THREE.MathUtils.degToRad(prev.rotation[2])
            )
          );
          const qNext = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              THREE.MathUtils.degToRad(next.rotation[0]),
              THREE.MathUtils.degToRad(next.rotation[1]),
              THREE.MathUtils.degToRad(next.rotation[2])
            )
          );
          const qResult = new THREE.Quaternion();
          qResult.slerpQuaternions(qPrev, qNext, t);
          const euler = new THREE.Euler().setFromQuaternion(qResult);
          rotX = euler.x;
          rotY = euler.y;
          rotZ = euler.z;
        }
      }

      group.position.set(posX, posY, posZ);
      group.rotation.set(rotX, rotY, rotZ);

      // Generate Voxel Mesh (cubes mode for authentic 3D voxel blocks)
      const meshData = buildGreedyMesh(
        node.voxels,
        node.size,
        palette,
        node.pivot,
        renderSettings.meshingMode || 'cubes'
      );
      totalVoxels += meshData.voxelCount;
      totalTriangles += meshData.triangleCount;

      let mesh = nodeMeshesRef.current.get(node.id);
      const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
      if (!mesh) {
        const material = createVoxelMaterial({
          gridEnabled: isGridActive,
          gridDarkness: renderSettings.edgeDarkness,
          studsEnabled: renderSettings.studs,
          roughness: 0.65,
          metalness: 0.1,
        });
        mesh = new THREE.Mesh(createGeometryFromMeshData(meshData), material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { nodeId: node.id };
        group.add(mesh);
        nodeMeshesRef.current.set(node.id, mesh);
      } else {
        mesh.geometry.dispose();
        mesh.geometry = createGeometryFromMeshData(meshData);
        // Update shader uniforms
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.userData?.voxelUniforms) {
          mat.userData.voxelUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
          mat.userData.voxelUniforms.uGridDarkness.value = renderSettings.edgeDarkness;
          mat.userData.voxelUniforms.uStudsEnabled.value = renderSettings.studs ? 1.0 : 0.0;
        }
      }

      // CRITICAL: Mesh Visibility
      // In Solo mode, only the isolated node's voxel mesh is rendered. Ancestor and sibling meshes are hidden!
      if (isolatedNodeId) {
        mesh.visible = (node.id === isolatedNodeId);
      } else {
        mesh.visible = node.visible;
      }
    });

    // 5. Track active node for Bounding Box, Pivot Marker, and Symmetry Plane
    // Attached directly to activeGroup so they inherit the exact hierarchical transform, rotation, and Gizmo movement!
    const activeNode = nodes.find(n => n.id === activeNodeId);
    const activeGroup = nodeGroupsRef.current.get(activeNodeId);

    if (activeNode && activeGroup) {
      const [w, h, d] = activeNode.size;

      if (boundingBoxRef.current) {
        if (boundingBoxRef.current.parent !== activeGroup) {
          activeGroup.add(boundingBoxRef.current);
        }
        boundingBoxRef.current.scale.set(w, h, d);
        boundingBoxRef.current.position.set(
          w / 2 - activeNode.pivot[0],
          h / 2 - activeNode.pivot[1],
          d / 2 - activeNode.pivot[2]
        );
        boundingBoxRef.current.rotation.set(0, 0, 0);
        boundingBoxRef.current.visible = persona === 'edit' || persona === 'paint';
      }

      if (pivotMarkerRef.current) {
        if (persona === 'animate') {
          if (pivotMarkerRef.current.parent !== activeGroup) {
            activeGroup.add(pivotMarkerRef.current);
          }
          pivotMarkerRef.current.position.set(0, 0, 0);
          pivotMarkerRef.current.rotation.set(0, 0, 0);
          pivotMarkerRef.current.visible = true;
        } else {
          pivotMarkerRef.current.visible = false;
        }
      }

      if (mirrorPlaneMeshRef.current) {
        const showMirror = (persona === 'edit' || persona === 'paint') && (mirrorX || mirrorY || mirrorZ);
        if (showMirror) {
          if (mirrorPlaneMeshRef.current.parent !== activeGroup) {
            activeGroup.add(mirrorPlaneMeshRef.current);
          }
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
          if (mirrorX) {
            mirrorPlaneMeshRef.current.rotation.set(0, Math.PI / 2, 0);
          } else if (mirrorY) {
            mirrorPlaneMeshRef.current.rotation.set(Math.PI / 2, 0, 0);
          } else if (mirrorZ) {
            mirrorPlaneMeshRef.current.rotation.set(0, 0, 0);
          }
          mirrorPlaneMeshRef.current.visible = true;
        } else {
          mirrorPlaneMeshRef.current.visible = false;
        }
      }
    } else {
      if (boundingBoxRef.current) boundingBoxRef.current.visible = false;
      if (pivotMarkerRef.current) pivotMarkerRef.current.visible = false;
      if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
    }

    // Update scene graph world matrices immediately
    scene.updateMatrixWorld(true);

    // Remove old nodes from scene or parent
    const activeIds = new Set(nodes.map(n => n.id));
    nodeGroupsRef.current.forEach((grp, id) => {
      if (!activeIds.has(id)) {
        if (grp.parent) {
          grp.parent.remove(grp);
        } else {
          scene.remove(grp);
        }
        nodeGroupsRef.current.delete(id);
        nodeMeshesRef.current.delete(id);
      }
    });

    onStatsChange({ voxels: totalVoxels, triangles: totalTriangles });
  }, [nodes, activeNodeId, isolatedNodeId, palette, persona, currentFrame, renderSettings, mirrorX, mirrorY, mirrorZ]);

  // Auto-focus camera on isolated node when isolation is toggled
  useEffect(() => {
    if (isolatedNodeId) {
      const target = nodes.filter(n => n.id === isolatedNodeId);
      if (target.length > 0) {
        const timer = setTimeout(() => {
          fitCameraToNodes(target);
        }, 30);
        return () => clearTimeout(timer);
      }
    }
  }, [isolatedNodeId, fitCameraToNodes, nodes]);

  // 3b. Center-Crosshair Raycast for First-Person Builder Mode
  const performBuilderRaycast = useCallback(() => {
    if (!cameraRef.current || !sceneRef.current) return null;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), cameraRef.current);
    raycaster.far = 30; // 30 voxel reach

    sceneRef.current.updateMatrixWorld(true);

    const visibleMeshes: THREE.Mesh[] = [];
    nodeMeshesRef.current.forEach((mesh, id) => {
      const node = nodesRef.current.find(n => n.id === id);
      if (node && node.visible && mesh.visible) visibleMeshes.push(mesh);
    });

    const intersects = raycaster.intersectObjects(visibleMeshes, false);

    if (intersects.length > 0 && intersects[0].face) {
      const hit = intersects[0];
      const hitMesh = hit.object as THREE.Mesh;
      const hitNodeId = (hitMesh.userData.nodeId as string) || activeNodeIdRef.current;
      const targetNode = nodesRef.current.find(n => n.id === hitNodeId) || nodesRef.current[0];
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
      // Raycast against floor plane (y = 0)
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hitPoint = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, hitPoint)) {
        if (hitPoint.distanceTo(cameraRef.current.position) <= 30) {
          const groundNode = nodesRef.current.find(n => n.id === 'node-pedestal') ||
                             nodesRef.current.find(n => n.id === activeNodeIdRef.current) ||
                             nodesRef.current[0];
          if (groundNode) {
            const group = nodeGroupsRef.current.get(groundNode.id);
            const localPoint = group ? group.worldToLocal(hitPoint.clone()) : hitPoint.clone().sub(new THREE.Vector3(...groundNode.position));
            const placeVoxel: VoxelCoord = {
              x: Math.floor(localPoint.x + groundNode.pivot[0]),
              y: Math.max(0, Math.floor(localPoint.y + groundNode.pivot[1])),
              z: Math.floor(localPoint.z + groundNode.pivot[2]),
            };
            const hitMesh = nodeMeshesRef.current.get(groundNode.id);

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
      }
      return null;
    }
  }, []);

  // Helper to determine if mouse is actively dragging the TransformControls Gizmo
  const isPointerOverGizmo = useCallback((_clientX: number, _clientY: number): boolean => {
    const tc = transformControlsRef.current;
    if (!tc || !tc.enabled || !showGizmo || personaRef.current === 'builder' || isolatedNodeIdRef.current) return false;
    return isGizmoDraggingRef.current || (tc as any).dragging;
  }, [showGizmo]);

  // 4. Raycasting Helper (detects target voxel face on visible meshes)
  const performRaycast = useCallback((clientX: number, clientY: number) => {
    if (!rendererRef.current || !cameraRef.current || !sceneRef.current) return null;

    const rect = rendererRef.current.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const mouseX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const mouseY = -((clientY - rect.top) / rect.height) * 2 + 1;

    // Ensure all scene matrices are updated before raycasting
    sceneRef.current.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), cameraRef.current);

    // Collect all visible meshes in the scene (in Solo mode, only isolated node mesh is visible)
    const visibleMeshes: THREE.Mesh[] = [];
    nodeMeshesRef.current.forEach((mesh, id) => {
      const node = nodes.find(n => n.id === id);
      if (node && node.visible && mesh.visible) {
        visibleMeshes.push(mesh);
      }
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
      // Raycast against ground plane (y = 0)
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hitPoint = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, hitPoint)) {
        const groundNode = nodes.find(n => n.id === 'node-pedestal') ||
                           nodes.find(n => n.id === activeNodeId) ||
                           nodes[0];
        if (groundNode) {
          const group = nodeGroupsRef.current.get(groundNode.id);
          const localPoint = group ? group.worldToLocal(hitPoint.clone()) : hitPoint.clone().sub(new THREE.Vector3(...groundNode.position));
          const placeVoxel: VoxelCoord = {
            x: Math.floor(localPoint.x + groundNode.pivot[0]),
            y: Math.max(0, Math.floor(localPoint.y + groundNode.pivot[1])),
            z: Math.floor(localPoint.z + groundNode.pivot[2]),
          };
          const hitMesh = nodeMeshesRef.current.get(groundNode.id);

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

  // 5. Commit Voxel Modification with automatic bounding volume expansion
  const commitVoxelAction = useCallback((
    nodeId: string,
    coords: VoxelCoord[],
    colorIndex: number,
    description: string
  ) => {
    const targetNode = nodes.find(n => n.id === nodeId) || nodes.find(n => n.id === activeNodeId);
    if (!targetNode) return;

    const [W, H, D] = targetNode.size;
    const [pX, pY, pZ] = targetNode.pivot;
    const voxels = targetNode.voxels;

    // Check if any coordinate (direct or mirrored) exceeds current bounds
    let minX = 0, minY = 0, minZ = 0;
    let maxX = W - 1, maxY = H - 1, maxZ = D - 1;

    const allCoords: VoxelCoord[] = [];
    coords.forEach(c => {
      allCoords.push(c);
      if (mirrorX) allCoords.push({ x: W - 1 - c.x, y: c.y, z: c.z });
      if (mirrorY) allCoords.push({ x: c.x, y: H - 1 - c.y, z: c.z });
      if (mirrorZ) allCoords.push({ x: c.x, y: c.y, z: D - 1 - c.z });
    });

    allCoords.forEach(c => {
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

    if (padLeftX > 0 || padRightX > 0 || padBottomY > 0 || padTopY > 0 || padBackZ > 0 || padFrontZ > 0) {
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
              const nx = x + padLeftX;
              const ny = y + padBottomY;
              const nz = z + padBackZ;
              newVoxels[nx + ny * newW + nz * newWH] = oldVal;
            }
          }
        }
      }
    } else {
      newVoxels = new Uint8Array(voxels);
    }

    const newWH = newW * newH;
    let changed = false;

    const applyCoord = (c: VoxelCoord) => {
      const cx = c.x + padLeftX;
      const cy = c.y + padBottomY;
      const cz = c.z + padBackZ;
      if (cx >= 0 && cx < newW && cy >= 0 && cy < newH && cz >= 0 && cz < newD) {
        const idx = cx + cy * newW + cz * newWH;
        if (newVoxels[idx] !== colorIndex) {
          newVoxels[idx] = colorIndex;
          changed = true;
        }

        // Apply Symmetrical Mirroring
        if (mirrorX) {
          const mx = newW - 1 - cx;
          if (mx >= 0 && mx < newW) {
            const mIdx = mx + cy * newW + cz * newWH;
            if (newVoxels[mIdx] !== colorIndex) {
              newVoxels[mIdx] = colorIndex;
              changed = true;
            }
          }
        }
        if (mirrorY) {
          const my = newH - 1 - cy;
          if (my >= 0 && my < newH) {
            const mIdx = cx + my * newW + cz * newWH;
            if (newVoxels[mIdx] !== colorIndex) {
              newVoxels[mIdx] = colorIndex;
              changed = true;
            }
          }
        }
        if (mirrorZ) {
          const mz = newD - 1 - cz;
          if (mz >= 0 && mz < newD) {
            const mIdx = cx + cy * newW + mz * newWH;
            if (newVoxels[mIdx] !== colorIndex) {
              newVoxels[mIdx] = colorIndex;
              changed = true;
            }
          }
        }
      }
    };

    coords.forEach(applyCoord);

    if (changed) {
      if (colorIndex === 0) {
        sounds.playBlockBreak();
      } else {
        sounds.playBlockPlace();
      }
      onModifyNodeVoxels(
        targetNode.id,
        newVoxels,
        description,
        (newW !== W || newH !== H || newD !== D) ? [newW, newH, newD] : undefined,
        (newW !== W || newH !== H || newD !== D) ? newPivot : undefined
      );
    }
  }, [nodes, activeNodeId, mirrorX, mirrorY, mirrorZ, onModifyNodeVoxels]);

  // 6. Raycasting on Pointer Move & Indicator Positioning
  const handlePointerMove = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    if (persona === 'builder' && isPointerLocked) return;

    // If dragging Gizmo or hovering Gizmo, do not process voxel cursor or brush strokes!
    if (isGizmoDraggingRef.current || isPointerOverGizmo(e.clientX, e.clientY)) {
      isDrawingRef.current = false;
      currentHoverCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      onCursorCoordChange(null);
      return;
    }

    const hit = performRaycast(e.clientX, e.clientY);
    if (!hit) {
      currentHoverCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      onCursorCoordChange(null);
      return;
    }

    currentHoverCoordRef.current = {
      nodeId: hit.targetNode.id,
      placeCoord: hit.placeVoxel,
      hitCoord: hit.hitVoxel,
      normal: hit.normal,
    };

    const isErase = editTool === 'eraser' || (e.altKey && persona === 'edit');
    const targetV = isErase || persona === 'paint' ? hit.hitVoxel : hit.placeVoxel;
    onCursorCoordChange(targetV);

    // Position high-visibility 3D Voxel Placement Indicator
    if (cursorGroupRef.current && cursorPreviewMeshRef.current && cursorWireMeshRef.current) {
      let worldTarget: THREE.Vector3;
      if (hit.hitMesh) {
        worldTarget = hit.hitMesh.localToWorld(
          new THREE.Vector3(
            targetV.x - hit.targetNode.pivot[0] + 0.5,
            targetV.y - hit.targetNode.pivot[1] + 0.5,
            targetV.z - hit.targetNode.pivot[2] + 0.5
          )
        );
        cursorGroupRef.current.quaternion.copy(hit.hitMesh.getWorldQuaternion(new THREE.Quaternion()));
      } else {
        const group = nodeGroupsRef.current.get(hit.targetNode.id);
        worldTarget = new THREE.Vector3(
          targetV.x - hit.targetNode.pivot[0] + 0.5,
          targetV.y - hit.targetNode.pivot[1] + 0.5,
          targetV.z - hit.targetNode.pivot[2] + 0.5
        );
        if (group) {
          group.localToWorld(worldTarget);
          cursorGroupRef.current.quaternion.copy(group.getWorldQuaternion(new THREE.Quaternion()));
        } else {
          worldTarget.add(new THREE.Vector3(...hit.targetNode.position));
          cursorGroupRef.current.quaternion.identity();
        }
      }

      cursorGroupRef.current.position.copy(worldTarget);
      cursorGroupRef.current.visible = persona === 'edit' || persona === 'paint';

      const prevMat = cursorPreviewMeshRef.current.material as THREE.MeshBasicMaterial;
      const wireMat = cursorWireMeshRef.current.material as THREE.LineBasicMaterial;
      const activePal = palette[activeColorIndex] || palette[1];

      if (isErase) {
        prevMat.color.setHex(0xef4444); // Vibrant Red for Delete
        prevMat.opacity = 0.7;
        wireMat.color.setHex(0xff3333);
      } else if (persona === 'paint') {
        prevMat.color.setHex(parseInt(activePal.hex.replace('#', ''), 16));
        prevMat.opacity = 0.75;
        wireMat.color.setHex(0x22c55e); // Emerald Green
      } else {
        // ADD mode: shows the exact color of the voxel to be placed!
        prevMat.color.setHex(parseInt(activePal.hex.replace('#', ''), 16));
        prevMat.opacity = 0.6;
        wireMat.color.setHex(0x38bdf8); // Cyan
      }
    }

    // Position symmetrical mirror ghost cursor if symmetry is active
    if (mirrorCursorGroupRef.current) {
      const hasMirror = (mirrorX || mirrorY || mirrorZ) && (persona === 'edit' || persona === 'paint');
      if (hasMirror) {
        let mx = targetV.x;
        let my = targetV.y;
        let mz = targetV.z;
        if (mirrorX) mx = hit.targetNode.size[0] - 1 - targetV.x;
        if (mirrorY) my = hit.targetNode.size[1] - 1 - targetV.y;
        if (mirrorZ) mz = hit.targetNode.size[2] - 1 - targetV.z;

        if (mx !== targetV.x || my !== targetV.y || mz !== targetV.z) {
          let mirrorWorld: THREE.Vector3;
          if (hit.hitMesh) {
            mirrorWorld = hit.hitMesh.localToWorld(
              new THREE.Vector3(
                mx - hit.targetNode.pivot[0] + 0.5,
                my - hit.targetNode.pivot[1] + 0.5,
                mz - hit.targetNode.pivot[2] + 0.5
              )
            );
            mirrorCursorGroupRef.current.quaternion.copy(hit.hitMesh.getWorldQuaternion(new THREE.Quaternion()));
          } else {
            const group = nodeGroupsRef.current.get(hit.targetNode.id);
            mirrorWorld = new THREE.Vector3(
              mx - hit.targetNode.pivot[0] + 0.5,
              my - hit.targetNode.pivot[1] + 0.5,
              mz - hit.targetNode.pivot[2] + 0.5
            );
            if (group) {
              group.localToWorld(mirrorWorld);
              mirrorCursorGroupRef.current.quaternion.copy(group.getWorldQuaternion(new THREE.Quaternion()));
            } else {
              mirrorWorld.add(new THREE.Vector3(...hit.targetNode.position));
              mirrorCursorGroupRef.current.quaternion.identity();
            }
          }
          mirrorCursorGroupRef.current.position.copy(mirrorWorld);
          mirrorCursorGroupRef.current.visible = true;
        } else {
          mirrorCursorGroupRef.current.visible = false;
        }
      } else {
        mirrorCursorGroupRef.current.visible = false;
      }
    }

    // Continuous brush stroke when mouse button is held down
    if (isDrawingRef.current && (e.buttons === 1 || e.buttons === undefined)) {
      if (editTool === 'brush' || isErase || persona === 'paint') {
        const color = isErase ? 0 : activeColorIndex;
        const targets: VoxelCoord[] = [];
        const r = Math.max(0, brushSize - 1);
        for (let bx = -r; bx <= r; bx++) {
          for (let by = -r; by <= r; by++) {
            for (let bz = -r; bz <= r; bz++) {
              if (bx * bx + by * by + bz * bz <= r * r + 0.5) {
                targets.push({
                  x: targetV.x + bx,
                  y: targetV.y + by,
                  z: targetV.z + bz,
                });
              }
            }
          }
        }
        commitVoxelAction(hit.targetNode.id, targets, color, isErase ? 'Erase Voxel' : (persona === 'paint' ? 'Paint Voxel' : 'Draw Voxel'));
      }
    }
  }, [persona, isPointerLocked, performRaycast, editTool, activeColorIndex, palette, onCursorCoordChange, commitVoxelAction, brushSize, isPointerOverGizmo]);

  // 7. Pointer Down / Click Handling (Direct, Immediate, Reliable)
  const handlePointerDown = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    if (persona === 'builder') {
      if (!isPointerLockedRef.current && rendererRef.current?.domElement) {
        try {
          rendererRef.current.domElement.requestPointerLock();
        } catch {
          // ignore if browser disallows
        }
      }

      const hit = performBuilderRaycast();
      if (!hit) return;

      e.preventDefault?.();
      e.stopPropagation?.();

      if (e.button === 0) {
        // Left Click: Break Block (Mine)
        commitVoxelAction(hit.targetNode.id, [hit.hitVoxel], 0, 'Builder Break Block');
      } else if (e.button === 2) {
        // Right Click: Place Block from Hotbar
        commitVoxelAction(hit.targetNode.id, [hit.placeVoxel], activeColorIndexRef.current, 'Builder Place Block');
      }
      return;
    }

    // Only left click for editing tools (right click is orbit camera rotate)
    if (e.button !== 0) return;

    // If the click is on the Gizmo handles or if Gizmo is being dragged, completely block voxel editing
    if (isGizmoDraggingRef.current || isPointerOverGizmo(e.clientX, e.clientY)) {
      isDrawingRef.current = false;
      isDraggingRef.current = false;
      dragStartCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      return;
    }

    // Direct raycast on click coordinates
    const hit = performRaycast(e.clientX, e.clientY);
    if (!hit) return;

    // Prevent OrbitControls or camera from hijacking left-click edits
    e.preventDefault?.();
    e.stopPropagation?.();
    if (orbitControlsRef.current) {
      orbitControlsRef.current.enabled = false;
    }

    // Auto-select hit node if different
    if (hit.targetNode.id !== activeNodeId && onSelectNode) {
      onSelectNode(hit.targetNode.id);
    }

    const isErase = editTool === 'eraser' || e.altKey;

    if (persona === 'edit') {
      if (editTool === 'brush' || isErase) {
        const target = isErase ? hit.hitVoxel : hit.placeVoxel;
        const color = isErase ? 0 : activeColorIndex;
        const targets: VoxelCoord[] = [];
        const r = Math.max(0, brushSize - 1);
        for (let bx = -r; bx <= r; bx++) {
          for (let by = -r; by <= r; by++) {
            for (let bz = -r; bz <= r; bz++) {
              if (bx * bx + by * by + bz * bz <= r * r + 0.5) {
                targets.push({
                  x: target.x + bx,
                  y: target.y + by,
                  z: target.z + bz,
                });
              }
            }
          }
        }
        commitVoxelAction(hit.targetNode.id, targets, color, isErase ? 'Erase Voxel' : 'Add Voxel');
        isDrawingRef.current = true;
      } else if (editTool === 'box' || editTool === 'line') {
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
        commitVoxelAction(hit.targetNode.id, [hit.hitVoxel], activeColorIndex, 'Recolor Voxel');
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
  }, [persona, isPointerLocked, performRaycast, activeNodeId, onSelectNode, editTool, activeColorIndex, commitVoxelAction, onModifyNodeVoxels, paintTool, onSelectColor, brushSize, isPointerOverGizmo]);

  // 8. Pointer Up (for drag box/line tools and brush release)
  const handlePointerUp = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    isDrawingRef.current = false;
    if (orbitControlsRef.current && persona !== 'builder') {
      orbitControlsRef.current.enabled = true;
    }
    if (e.button !== 0 || !isDraggingRef.current) return;
    isDraggingRef.current = false;

    const start = dragStartCoordRef.current;
    const hover = currentHoverCoordRef.current;
    if (!start || !hover) return;

    const isErase = editTool === 'eraser' || e.altKey;
    const end = isErase ? hover.hitCoord : hover.placeCoord;
    const color = isErase ? 0 : activeColorIndex;

    if (editTool === 'box') {
      const boxVoxels = getBoxVoxels(start, end);
      commitVoxelAction(hover.nodeId, boxVoxels, color, isErase ? 'Box Erase' : 'Box Fill');
    } else if (editTool === 'line') {
      const lineVoxels = bresenham3D(start, end);
      commitVoxelAction(hover.nodeId, lineVoxels, color, isErase ? 'Line Erase' : 'Line Fill');
    }

    dragStartCoordRef.current = null;
  }, [editTool, activeColorIndex, commitVoxelAction, persona]);

  // 9. Pointer Leave (hide indicator)
  const handlePointerLeave = useCallback(() => {
    isDrawingRef.current = false;
    currentHoverCoordRef.current = null;
    if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
    onCursorCoordChange(null);
  }, [onCursorCoordChange]);

  // Keep callback refs updated on each render
  useEffect(() => {
    handlePointerMoveRef.current = handlePointerMove;
    handlePointerDownRef.current = handlePointerDown;
    handlePointerUpRef.current = handlePointerUp;
    handlePointerLeaveRef.current = handlePointerLeave;
    performBuilderRaycastRef.current = performBuilderRaycast;
    nodesRef.current = nodes;
    activeNodeIdRef.current = activeNodeId;
    activeColorIndexRef.current = activeColorIndex;
    paletteRef.current = palette;
  });

  // 8. Builder Mode PointerLock & Mouse Move
  useEffect(() => {
    const handleLockChange = () => {
      const locked = document.pointerLockElement === rendererRef.current?.domElement;
      isPointerLockedRef.current = locked;
      setIsPointerLocked(locked);
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = !locked && personaRef.current !== 'builder';
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (personaRef.current !== 'builder' || !cameraRef.current) return;
      // Allow mouse look when locked OR when mouse is clicked/dragged
      if (!isPointerLockedRef.current && (e.buttons & 1) === 0 && (e.buttons & 2) === 0) return;

      const sensitivity = 0.0024;
      cameraEulerRef.current.y -= e.movementX * sensitivity;
      cameraEulerRef.current.x -= e.movementY * sensitivity;

      // Clamp vertical pitch to [-88 deg, +88 deg]
      const maxPitch = Math.PI / 2 - 0.04;
      cameraEulerRef.current.x = Math.max(-maxPitch, Math.min(maxPitch, cameraEulerRef.current.x));

      cameraRef.current.quaternion.setFromEuler(cameraEulerRef.current);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keysPressedRef.current[e.code] = true;
      keysPressedRef.current[e.key] = true;
      keysPressedRef.current[e.key.toLowerCase()] = true;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current[e.code] = false;
      keysPressedRef.current[e.key] = false;
      keysPressedRef.current[e.key.toLowerCase()] = false;
    };

    document.addEventListener('pointerlockchange', handleLockChange);
    document.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      document.removeEventListener('pointerlockchange', handleLockChange);
      document.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // 9. Seamless Persona Camera Transitions (keep exact viewpoint between Builder and Edit/Paint)
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;
    if (!camera || !controls) return;

    const prev = prevPersonaRef.current;
    prevPersonaRef.current = persona;

    if (persona === 'builder') {
      controls.enabled = false;
      // Seamlessly keep current camera position and initialize first-person rotation
      cameraEulerRef.current.setFromQuaternion(camera.quaternion, 'YXZ');
    } else {
      controls.enabled = true;
      if (isPointerLockedRef.current && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {
          // ignore
        }
      }

      // If we just transitioned from Builder mode, anchor OrbitControls around what the user was looking at
      if (prev === 'builder') {
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        let focalDistance = 12.0;

        if (lastBuilderTargetPosRef.current) {
          const dist = camera.position.distanceTo(lastBuilderTargetPosRef.current);
          if (dist > 1.2 && dist < 45.0) {
            focalDistance = dist;
          }
        }

        controls.target.copy(camera.position).addScaledVector(forward, focalDistance);
        controls.update();
      }
    }
  }, [persona]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none outline-none cursor-crosshair"
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top-Left Viewport Metadata (Clean, Unboxed, Anti-AI Slop) */}
      <div className="absolute top-2.5 left-3 z-20 pointer-events-none select-none flex flex-col gap-1.5 font-mono">
        <div className="flex items-center space-x-2.5 text-[11px] text-slate-400">
          <span className="flex items-center space-x-1">
            <span className="text-slate-500 font-semibold">NODE:</span>
            <span className="text-slate-200 font-bold">{nodes.find(n => n.id === activeNodeId)?.name || 'Node'}</span>
            {isolatedNodeId && <span className="ml-1 text-amber-400 font-bold">[SOLO]</span>}
          </span>
          {stats && (
            <>
              <span className="text-slate-700">|</span>
              <span><span className="text-slate-500 font-semibold">VOXELS:</span> <span className="text-slate-200 font-bold">{stats.voxels.toLocaleString()}</span></span>
              <span className="text-slate-700">|</span>
              <span><span className="text-slate-500 font-semibold">POLYS:</span> <span className="text-slate-200 font-bold">{stats.triangles.toLocaleString()}</span></span>
            </>
          )}
          {cursorCoord && (
            <>
              <span className="text-slate-700">|</span>
              <span><span className="text-slate-500 font-semibold">COORD:</span> <span className="text-[#38bdf8] font-bold">({cursorCoord.x}, {cursorCoord.y}, {cursorCoord.z})</span></span>
            </>
          )}
        </div>

        {/* Minimal DCC Viewport Controls (Focus, Solo, Mirror) */}
        {persona !== 'builder' && (
          <div className="pointer-events-auto flex items-center space-x-1.5 mt-0.5">
            <button
              onClick={() => fitCameraToNodes(nodesRef.current)}
              className="px-2 py-0.5 rounded bg-[#0b1220]/80 border border-[#1a2842] text-slate-400 hover:text-[#38bdf8] hover:border-[#243555] text-[10px] shadow-sm backdrop-blur-sm transition"
              title="Frame Camera to Scene (Key: F)"
            >
              Focus (F)
            </button>

            {onToggleIsolateNode && (
              <button
                onClick={() => onToggleIsolateNode(activeNodeId)}
                className={`flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] shadow-sm backdrop-blur-sm transition border ${
                  isolatedNodeId === activeNodeId
                    ? 'bg-amber-950/80 border-amber-500/80 text-amber-300 font-bold'
                    : 'bg-[#0b1220]/80 border-[#1a2842] text-slate-400 hover:text-[#38bdf8] hover:border-[#243555]'
                }`}
                title={isolatedNodeId ? "Exit Solo Isolation (Key: Esc or I)" : "Isolate Selected Part (Key: I)"}
              >
                {isolatedNodeId === activeNodeId ? (
                  <>
                    <X className="w-3 h-3 text-amber-400" />
                    <span>Exit Solo (Esc)</span>
                  </>
                ) : (
                  <>
                    <Focus className="w-3 h-3" />
                    <span>Solo (I)</span>
                  </>
                )}
              </button>
            )}

            {(persona === 'edit' || persona === 'paint') && onToggleMirror && (
              <div className="flex items-center bg-[#0b1220]/80 border border-[#1a2842] rounded px-1 py-0.5 space-x-1 shadow-sm backdrop-blur-sm">
                <span className="text-[9px] text-slate-500 mr-0.5">🪞</span>
                {(['x', 'y', 'z'] as const).map(axis => {
                  const active = axis === 'x' ? mirrorX : axis === 'y' ? mirrorY : mirrorZ;
                  return (
                    <button
                      key={axis}
                      onClick={() => onToggleMirror(axis)}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition border ${
                        active
                          ? 'bg-[#121f35] border-[#38bdf8] text-[#38bdf8]'
                          : 'border-transparent text-slate-500 hover:text-slate-300'
                      }`}
                      title={`Toggle Mirror ${axis.toUpperCase()} (Key: M for X)`}
                    >
                      {axis.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top-Right 3D Interactive ViewCube Gizmo */}
      {persona !== 'builder' && (
        <ViewCube
          ref={viewCubeRef}
          onSnapView={snapCameraToView}
          onRotateCamera={rotateCameraAroundTarget}
          onResetView={() => fitCameraToNodes(nodesRef.current)}
        />
      )}

      {/* Builder Persona Centered Crosshair HUD */}
      {persona === 'builder' && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
          <div className="relative w-8 h-8 flex items-center justify-center">
            <div className="absolute w-5 h-[2px] bg-white/90 shadow-md" />
            <div className="absolute h-5 w-[2px] bg-white/90 shadow-md" />
            <div className="w-1.5 h-1.5 rounded-full bg-[#38bdf8] shadow" />
          </div>
          {!isPointerLocked && (
            <div className="absolute top-1/2 mt-12 bg-[#0d1420]/95 border border-[#38bdf8]/50 text-slate-200 text-xs px-5 py-2.5 rounded-lg shadow-2xl backdrop-blur-md pointer-events-none text-center flex flex-col gap-1">
              <span className="font-semibold text-[#38bdf8]">Click anywhere to lock mouse & explore</span>
              <span className="text-slate-400 text-[11px]">WASD to Walk • Space to Fly Up • Shift to Fly Down • 1-9 Hotbar • ESC to Exit</span>
            </div>
          )}
          {isPointerLocked && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-[#0d1420]/85 border border-[#1a273e] text-slate-300 text-xs px-4 py-1.5 rounded-full shadow-lg backdrop-blur-sm pointer-events-none text-center font-mono">
              <span className="text-[#38bdf8] font-bold">L-Click</span>: Break • <span className="text-emerald-400 font-bold">R-Click</span>: Place • <span className="text-amber-400 font-bold">1-9</span>: Hotbar • <span className="text-slate-400 font-bold">ESC</span>: Exit
            </div>
          )}
        </div>
      )}
    </div>
  );
};
