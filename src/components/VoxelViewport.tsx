/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ViewCube, ViewCubeFace } from './ViewCube';
import { Focus, X, FlipHorizontal2 } from 'lucide-react';
import {
  EditTool,
  PaintTool,
  PaletteColor,
  RenderSettings,
  SceneNode,
  TerrainToolSettings,
  VoxelCoord,
  WorkspacePersona,
} from '../types/voxel';
import { buildVoxelMeshes, createGeometryFromMeshData } from '../utils/mesher';
import { createVoxelMaterial, createVoxelFluidMaterial } from '../utils/voxelMaterial';
import { bresenham3D, computeTerrainSculpt, faceExtrude, floodFill3D, getBoxVoxels } from '../utils/voxelAlgorithms';
import { getAspectRatioNumber, getRenderExportDimensions } from '../utils/renderConfig';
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
  terrainSettings: TerrainToolSettings;
  mirrorX: boolean;
  mirrorY: boolean;
  mirrorZ: boolean;
  renderSettings: RenderSettings;
  onUpdateRenderSettings?: (updates: Partial<RenderSettings>) => void;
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
  onRegisterSnapshotHandler?: (fn: (transparent: boolean) => string | null) => void;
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
  terrainSettings,
  mirrorX,
  mirrorY,
  mirrorZ,
  renderSettings,
  onUpdateRenderSettings,
  currentFrame,
  stats,
  cursorCoord,
  onModifyNodeVoxels,
  onSelectColor,
  onCursorCoordChange,
  onStatsChange,
  onSelectNode,
  onUpdateNodeTransform,
  onRegisterSnapshotHandler,
}) => {
  const outerStageRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate'>('translate');
  const [gizmoSpace] = useState<'local' | 'world'>('local');
  const [showGizmo, setShowGizmo] = useState(true);
  const [isDraggingImageDrop, setIsDraggingImageDrop] = useState(false);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const orbitControlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const tcHelperRef = useRef<THREE.Object3D | null>(null);
  const isGizmoDraggingRef = useRef(false);
  const viewCubeRef = useRef<HTMLDivElement | null>(null);

  const onUpdateNodeTransformRef = useRef(onUpdateNodeTransform);
  onUpdateNodeTransformRef.current = onUpdateNodeTransform;

  // Lighting & Ground refs
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);
  const groundShadowMeshRef = useRef<THREE.Mesh | null>(null);
  const studioFloorMeshRef = useRef<THREE.Mesh | null>(null);
  const studioFloorAlphaTexRef = useRef<THREE.CanvasTexture | null>(null);

  // Backdrop Canvas/Image Texture caches
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasTexRef = useRef<THREE.CanvasTexture | null>(null);
  const bgImageTexRef = useRef<THREE.Texture | null>(null);
  const bgImageUrlRef = useRef<string | null>(null);
  const bgImageElRef = useRef<HTMLImageElement | null>(null);

  // Separate Opaque & Transmissive (Water/Glass) meshes per nodeId
  const nodeMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const nodeFluidMeshesRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const nodeGroupsRef = useRef<Map<string, THREE.Group>>(new Map());

  // 3D Voxel Cursor & Mirror Indicators
  const cursorGroupRef = useRef<THREE.Group | null>(null);
  const cursorPreviewMeshRef = useRef<THREE.Mesh | null>(null);
  const cursorWireMeshRef = useRef<THREE.LineSegments | null>(null);
  const multiPreviewMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const mirrorCursorGroupRef = useRef<THREE.Group | null>(null);
  const mirrorPlaneMeshRef = useRef<THREE.Mesh | null>(null);

  const boundingBoxRef = useRef<THREE.LineSegments | null>(null);
  const pivotMarkerRef = useRef<THREE.Group | null>(null);

  // Interaction state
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
  const cameraEulerRef = useRef<THREE.Euler>(new THREE.Euler(0, 0, 0, 'YXZ'));
  const lastBuilderTargetPosRef = useRef<THREE.Vector3 | null>(null);
  const prevPersonaRef = useRef<WorkspacePersona>(persona);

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

  const renderSettingsRef = useRef(renderSettings);
  renderSettingsRef.current = renderSettings;

  const prevNodeIdsRef = useRef<string>('');
  const isPointerLockedRef = useRef(false);
  const isSoftwareGlRef = useRef(false);
  const fluidTimeRef = useRef(0);

  const applyBackdropToScene = useCallback((targetW: number, targetH: number) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const rs = renderSettingsRef.current;
    const mode = rs.backdropMode || 'solid';
    const w = Math.max(1, targetW);
    const h = Math.max(1, targetH);

    if (mode === 'solid') {
      scene.background = new THREE.Color(rs.backdropColor || '#111317');
      return;
    }

    const ensureBgCanvas = (cw: number, ch: number) => {
      if (!bgCanvasRef.current) {
        bgCanvasRef.current = document.createElement('canvas');
      }
      if (bgCanvasRef.current.width !== cw || bgCanvasRef.current.height !== ch) {
        bgCanvasRef.current.width = cw;
        bgCanvasRef.current.height = ch;
      }
      if (!bgCanvasTexRef.current) {
        const tex = new THREE.CanvasTexture(bgCanvasRef.current);
        tex.colorSpace = THREE.SRGBColorSpace;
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
        const cTop = rs.backdropColor || '#111317';
        const cBot = rs.backdropColor2 || '#232834';
        let grad: CanvasGradient;
        if ((rs.backdropGradientStyle || 'vertical') === 'radial') {
          const cx = cw * 0.5;
          const cy = ch * 0.45;
          const radius = Math.hypot(cw, ch) * 0.56;
          grad = ctx.createRadialGradient(cx, cy, Math.min(cw, ch) * 0.04, cx, cy, radius);
          grad.addColorStop(0, cBot);
          grad.addColorStop(1, cTop);
        } else {
          grad = ctx.createLinearGradient(0, 0, 0, ch);
          grad.addColorStop(0, cTop);
          grad.addColorStop(1, cBot);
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

        if (fit === 'cover') {
          if (!bgImageTexRef.current || bgImageTexRef.current.image !== img) {
            bgImageTexRef.current?.dispose();
            const tex = new THREE.Texture(img);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.needsUpdate = true;
            bgImageTexRef.current = tex;
          }
          const tex = bgImageTexRef.current;
          if (viewAspect > imgAspect) {
            const ry = imgAspect / viewAspect;
            tex.repeat.set(1, ry);
            tex.offset.set(0, (1 - ry) / 2);
          } else {
            const rx = viewAspect / imgAspect;
            tex.repeat.set(rx, 1);
            tex.offset.set((1 - rx) / 2, 0);
          }
          tex.matrixAutoUpdate = true;
          tex.updateMatrix();
          scene.background = tex;
        } else {
          // 'contain': fit centered inside canvas matching viewport aspect over backdropColor
          const cw = viewAspect >= 1 ? 1024 : Math.max(360, Math.round(1024 * viewAspect));
          const ch = viewAspect >= 1 ? Math.max(360, Math.round(1024 / viewAspect)) : 1024;
          const { canvas, tex } = ensureBgCanvas(cw, ch);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = rs.backdropColor || '#111317';
            ctx.fillRect(0, 0, cw, ch);
            let drawW = cw;
            let drawH = ch;
            if (viewAspect > imgAspect) {
              drawH = ch;
              drawW = ch * imgAspect;
            } else {
              drawW = cw;
              drawH = cw / imgAspect;
            }
            ctx.drawImage(img, (cw - drawW) / 2, (ch - drawH) / 2, drawW, drawH);
            tex.repeat.set(1, 1);
            tex.offset.set(0, 0);
            tex.needsUpdate = true;
          }
          scene.background = tex;
        }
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

    const camera = new THREE.PerspectiveCamera(renderSettings.fov || 45, width / height, 0.1, 1000);
    camera.position.set(38, 28, 48);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGlRef.current,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(isSoftwareGlRef.current ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGlRef.current;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;
    containerRef.current.appendChild(renderer.domElement);
    canvasRef.current = renderer.domElement;

    // Studio RoomEnvironment IBL for Metal, Glass & Water reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    (scene as any).environmentIntensity = renderSettings.envIntensity ?? 0.65;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Post-processing Selective HDR Bloom (hardware WebGL only)
    let composer: EffectComposer | null = null;
    if (!isSoftwareGlRef.current) {
      composer = new EffectComposer(renderer);
      composer.setSize(width, height);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        (renderSettings.bloomIntensity ?? 0.45) * 0.24,
        0.24,
        1.06 // Tight, crisp selective bloom only on true HDR emitters
      );
      composer.addPass(bloomPass);
      bloomPassRef.current = bloomPass;

      const outputPass = new OutputPass();
      composer.addPass(outputPass);
      composerRef.current = composer;
    }

    // Native pointer event listeners on canvas
    const onCanvasPointerMove = (e: PointerEvent) => handlePointerMoveRef.current?.(e);
    const onCanvasPointerDown = (e: PointerEvent) => handlePointerDownRef.current?.(e);
    const onCanvasPointerUp = (e: PointerEvent) => handlePointerUpRef.current?.(e);
    const onCanvasPointerLeave = () => handlePointerLeaveRef.current?.();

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
      if (e.button === 0) {
        isDrawingRef.current = false;
        if (orbitControlsRef.current && personaRef.current !== 'builder') {
          orbitControlsRef.current.enabled = true;
        }
      }
    };
    window.addEventListener('pointerup', onWindowPointerUp);

    // OrbitControls: Right-click rotates camera, Middle-click pans horizontally & vertically, Scroll zooms
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGlRef.current;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.target.set(0, 8, 0);
    controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    orbitControlsRef.current = controls;

    // 3D TransformControls Gizmo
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

    // Neutral Graphite Floor Grid
    const grid = new THREE.GridHelper(64, 64, 0x3b4252, 0x22252c);
    grid.position.y = -0.015;
    grid.visible = personaRef.current !== 'render' && renderSettings.groundGrid;
    scene.add(grid);
    gridHelperRef.current = grid;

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
    });
    const studioFloorMesh = new THREE.Mesh(studioFloorGeo, studioFloorMat);
    studioFloorMesh.rotation.x = -Math.PI / 2;
    studioFloorMesh.position.y = -0.008;
    studioFloorMesh.receiveShadow = !isSoftwareGlRef.current;
    studioFloorMesh.visible = personaRef.current === 'render';
    scene.add(studioFloorMesh);
    studioFloorMeshRef.current = studioFloorMesh;

    // Real Shadow-Catcher Ground Plane (receives actual DirectionalLight PCFSoftShadowMap shadows!)
    const shadowGeo = new THREE.PlaneGeometry(96, 96);
    const shadowMat = new THREE.ShadowMaterial({
      color: 0x000000,
      opacity: 0.44,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = -0.004;
    shadowMesh.receiveShadow = !isSoftwareGlRef.current;
    scene.add(shadowMesh);
    groundShadowMeshRef.current = shadowMesh;

    // High-Visibility 3D Voxel Cursor & Indicator
    const cursorGroup = new THREE.Group();
    cursorGroup.visible = false;

    const previewGeo = new THREE.BoxGeometry(1.002, 1.002, 1.002);
    const previewMat = new THREE.MeshBasicMaterial({
      color: 0x4da3ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const previewMesh = new THREE.Mesh(previewGeo, previewMat);
    previewMesh.renderOrder = 998;
    cursorGroup.add(previewMesh);
    cursorPreviewMeshRef.current = previewMesh;

    const wireGeo = new THREE.EdgesGeometry(previewGeo);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x4da3ff,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    const wireMesh = new THREE.LineSegments(wireGeo, wireMat);
    wireMesh.renderOrder = 999;
    cursorGroup.add(wireMesh);
    cursorWireMeshRef.current = wireMesh;

    scene.add(cursorGroup);
    cursorGroupRef.current = cursorGroup;

    // Multi-voxel ghost preview InstancedMesh (Terrain footprint / Box drag / Line drag)
    const maxPreviewInstances = 4096;
    const multiPreviewGeo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    const multiPreviewMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const multiPreviewMesh = new THREE.InstancedMesh(multiPreviewGeo, multiPreviewMat, maxPreviewInstances);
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

    // Register Studio Snapshot Capture Handler (handles High-Res Resolution + Aspect Ratio + Alpha!)
    if (onRegisterSnapshotHandler) {
      onRegisterSnapshotHandler((transparent: boolean) => {
        if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return null;
        const r = rendererRef.current;
        const s = sceneRef.current;
        const c = cameraRef.current;
        const rs = renderSettingsRef.current;

        const prevSize = r.getSize(new THREE.Vector2());
        const prevPixelRatio = r.getPixelRatio();
        const prevAspect = c.aspect;

        const { width: rawTargetW, height: rawTargetH } = getRenderExportDimensions(
          rs.aspectRatio || '16:9',
          rs.resolutionPreset || '1080p',
          prevSize.x,
          prevSize.y
        );
        const maxTex = Math.min(4096, r.capabilities.maxTextureSize || 4096);
        const targetW = Math.min(maxTex, Math.max(64, rawTargetW));
        const targetH = Math.min(maxTex, Math.max(64, rawTargetH));

        const prevBg = s.background;
        const prevGrid = gridHelperRef.current?.visible ?? false;
        const prevStudioFloor = studioFloorMeshRef.current?.visible ?? false;
        const prevBound = boundingBoxRef.current?.visible ?? false;
        const prevGizmo = tcHelperRef.current?.visible ?? false;
        const prevCursor = cursorGroupRef.current?.visible ?? false;
        const prevMultiPreview = multiPreviewMeshRef.current?.visible ?? false;
        const prevMirrorCursor = mirrorCursorGroupRef.current?.visible ?? false;
        const prevMirrorPlane = mirrorPlaneMeshRef.current?.visible ?? false;
        const prevPivot = pivotMarkerRef.current?.visible ?? false;

        if (gridHelperRef.current) gridHelperRef.current.visible = false;
        if (boundingBoxRef.current) boundingBoxRef.current.visible = false;
        if (tcHelperRef.current) tcHelperRef.current.visible = false;
        if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
        if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
        if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
        if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
        if (pivotMarkerRef.current) pivotMarkerRef.current.visible = false;

        c.aspect = targetW / targetH;
        c.updateProjectionMatrix();
        r.setPixelRatio(1);
        r.setSize(targetW, targetH, false);
        if (composerRef.current) {
          composerRef.current.setPixelRatio(1);
          composerRef.current.setSize(targetW, targetH);
        }
        if (bloomPassRef.current) {
          bloomPassRef.current.resolution.set(targetW, targetH);
        }

        const useBloom = Boolean(
          composerRef.current &&
          rs.bloomGlow &&
          (rs.bloomIntensity ?? 0) > 0.005 &&
          !isSoftwareGlRef.current
        );

        if (transparent) {
          s.background = null;
          r.setClearColor(0x000000, 0);
          if (studioFloorMeshRef.current) studioFloorMeshRef.current.visible = false;
          r.render(s, c);
        } else {
          applyBackdropToScene(targetW, targetH);
          if (useBloom && composerRef.current) {
            composerRef.current.render();
          } else {
            r.render(s, c);
          }
        }

        const dataUrl = r.domElement.toDataURL('image/png');

        // Restore live viewport dimensions & state cleanly
        c.aspect = prevAspect;
        c.updateProjectionMatrix();
        r.setPixelRatio(prevPixelRatio);
        r.setSize(prevSize.x, prevSize.y, false);
        if (composerRef.current) {
          composerRef.current.setPixelRatio(prevPixelRatio);
          composerRef.current.setSize(prevSize.x, prevSize.y);
        }
        if (bloomPassRef.current) {
          bloomPassRef.current.resolution.set(prevSize.x, prevSize.y);
        }

        s.background = prevBg;
        applyBackdropToScene(prevSize.x, prevSize.y);
        if (gridHelperRef.current) gridHelperRef.current.visible = prevGrid;
        if (studioFloorMeshRef.current) studioFloorMeshRef.current.visible = prevStudioFloor;
        if (boundingBoxRef.current) boundingBoxRef.current.visible = prevBound;
        if (tcHelperRef.current) tcHelperRef.current.visible = prevGizmo;
        if (cursorGroupRef.current) cursorGroupRef.current.visible = prevCursor;
        if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = prevMultiPreview;
        if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = prevMirrorCursor;
        if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = prevMirrorPlane;
        if (pivotMarkerRef.current) pivotMarkerRef.current.visible = prevPivot;

        return dataUrl;
      });
    }

    let lastSyncedW = width;
    let lastSyncedH = height;
    let lastSyncedDpr = renderer.getPixelRatio();

    const syncRendererAndCamera = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      if (w <= 0 || h <= 0) return;

      const targetDpr = isSoftwareGlRef.current ? 1 : Math.min(window.devicePixelRatio, 2);
      const nextAspect = w / h;

      if (
        w !== lastSyncedW ||
        h !== lastSyncedH ||
        targetDpr !== lastSyncedDpr ||
        Math.abs(cameraRef.current.aspect - nextAspect) > 0.0005
      ) {
        lastSyncedW = w;
        lastSyncedH = h;
        lastSyncedDpr = targetDpr;
        cameraRef.current.aspect = nextAspect;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setPixelRatio(targetDpr);
        rendererRef.current.setSize(w, h, false);
        if (composerRef.current) {
          composerRef.current.setPixelRatio(targetDpr);
          composerRef.current.setSize(w, h);
        }
        if (bloomPassRef.current) {
          bloomPassRef.current.resolution.set(w, h);
        }
        applyBackdropToScene(w, h);
      }
    };

    // Animation Loop
    let animationFrameId: number;
    const clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      syncRendererAndCamera();
      const delta = Math.min(clock.getDelta(), 0.1);
      fluidTimeRef.current += delta;

      // Update animated water uTime uniform across all fluid/glass meshes
      nodeFluidMeshesRef.current.forEach(fMesh => {
        const mat = fMesh.material as THREE.MeshPhysicalMaterial;
        if (mat?.userData?.fluidUniforms) {
          mat.userData.fluidUniforms.uTime.value = fluidTimeRef.current;
        }
      });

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
        if (keys['KeyW'] || keys['w'] || keys['W'] || keys['ArrowUp']) dir.add(forward);
        if (keys['KeyS'] || keys['s'] || keys['S'] || keys['ArrowDown']) dir.sub(forward);
        if (keys['KeyD'] || keys['d'] || keys['D'] || keys['ArrowRight']) dir.add(right);
        if (keys['KeyA'] || keys['a'] || keys['A'] || keys['ArrowLeft']) dir.sub(right);
        if (keys['Space']) cam.position.y += speed;
        if (keys['ShiftLeft'] || keys['ShiftRight'] || keys['KeyC'] || keys['c'] || keys['C']) {
          cam.position.y = Math.max(0.6, cam.position.y - speed);
        }

        if (dir.lengthSq() > 0) {
          dir.normalize();
          cam.position.addScaledVector(dir, speed);
        }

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
          prevMat.color.setHex(0x4da3ff);
          prevMat.opacity = 0.25;
          wireMat.color.setHex(0x4da3ff);
        } else if (cursorGroupRef.current) {
          cursorGroupRef.current.visible = false;
        }
      } else if (orbitControlsRef.current) {
        orbitControlsRef.current.update();
      }

      // Sync ViewCube 3D CSS matrix
      if (viewCubeRef.current && cameraRef.current) {
        const mat = new THREE.Matrix4();
        mat.extractRotation(cameraRef.current.matrixWorldInverse);
        const e = mat.elements;
        viewCubeRef.current.style.transform = `matrix3d(${e[0].toFixed(5)}, ${(-e[1]).toFixed(5)}, ${e[2].toFixed(5)}, 0, ${e[4].toFixed(5)}, ${(-e[5]).toFixed(5)}, ${e[6].toFixed(5)}, 0, ${e[8].toFixed(5)}, ${(-e[9]).toFixed(5)}, ${e[10].toFixed(5)}, 0, 0, 0, 0, 1)`;
      }

      const useBloom = Boolean(
        composerRef.current &&
        renderSettingsRef.current.bloomGlow &&
        (renderSettingsRef.current.bloomIntensity ?? 0) > 0.005 &&
        !isSoftwareGlRef.current
      );
      if (useBloom && composerRef.current) {
        composerRef.current.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    animate();

    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
      if (outerStageRef.current) {
        const rs = renderSettingsRef.current;
        const targetRatio = personaRef.current === 'render'
          ? getAspectRatioNumber(rs.aspectRatio || '16:9')
          : null;

        if (targetRatio !== null) {
          const availW = Math.max(120, outerStageRef.current.clientWidth - 40);
          const availH = Math.max(120, outerStageRef.current.clientHeight - 40);
          let frameW = availW;
          let frameH = availH;
          if (availW / availH > targetRatio) {
            frameH = Math.floor(availH);
            frameW = Math.floor(frameH * targetRatio);
          } else {
            frameW = Math.floor(availW);
            frameH = Math.floor(frameW / targetRatio);
          }
          containerRef.current.style.width = `${frameW}px`;
          containerRef.current.style.height = `${frameH}px`;
        } else {
          containerRef.current.style.width = '100%';
          containerRef.current.style.height = '100%';
        }
      }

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

      nodeMeshesRef.current.forEach(m => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      nodeFluidMeshesRef.current.forEach(fm => {
        fm.geometry.dispose();
        (fm.material as THREE.Material).dispose();
      });

      studioFloorGeo.dispose();
      studioFloorMat.dispose();
      floorAlphaTex.dispose();
      multiPreviewGeo.dispose();
      multiPreviewMat.dispose();
      bgCanvasTexRef.current?.dispose();
      bgImageTexRef.current?.dispose();
      envRT.dispose();
      composerRef.current?.dispose();
      transformControls.dispose();
      renderer.dispose();
      rendererRef.current = null;
      composerRef.current = null;
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 2. Update Render Settings, Studio Floor, Backdrop, Aspect Frame, Sun, Shadows, Bloom & Materials
  useEffect(() => {
    if (!sceneRef.current) return;
    const isRenderMode = persona === 'render';
    const cw = containerRef.current?.clientWidth || 1280;
    const ch = containerRef.current?.clientHeight || 720;

    // Sync Render Frame dimensions when persona or aspectRatio changes
    if (outerStageRef.current && containerRef.current && rendererRef.current && cameraRef.current) {
      const targetRatio = isRenderMode
        ? getAspectRatioNumber(renderSettings.aspectRatio || '16:9')
        : null;
      if (targetRatio !== null) {
        const availW = Math.max(120, outerStageRef.current.clientWidth - 40);
        const availH = Math.max(120, outerStageRef.current.clientHeight - 40);
        let frameW = availW;
        let frameH = availH;
        if (availW / availH > targetRatio) {
          frameH = Math.floor(availH);
          frameW = Math.floor(frameH * targetRatio);
        } else {
          frameW = Math.floor(availW);
          frameH = Math.floor(frameW / targetRatio);
        }
        containerRef.current.style.width = `${frameW}px`;
        containerRef.current.style.height = `${frameH}px`;
      } else {
        containerRef.current.style.width = '100%';
        containerRef.current.style.height = '100%';
      }

      const nextW = Math.max(1, containerRef.current.clientWidth);
      const nextH = Math.max(1, containerRef.current.clientHeight);
      const targetDpr = isSoftwareGlRef.current ? 1 : Math.min(window.devicePixelRatio, 2);
      cameraRef.current.aspect = nextW / nextH;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setPixelRatio(targetDpr);
      rendererRef.current.setSize(nextW, nextH, false);
      composerRef.current?.setPixelRatio(targetDpr);
      composerRef.current?.setSize(nextW, nextH);
      bloomPassRef.current?.resolution.set(nextW, nextH);
      applyBackdropToScene(nextW, nextH);
    } else {
      applyBackdropToScene(cw, ch);
    }

    (sceneRef.current as any).environmentIntensity = renderSettings.envIntensity ?? 0.65;

    if (keyLightRef.current) {
      keyLightRef.current.intensity = renderSettings.keyLightIntensity;
      keyLightRef.current.color = new THREE.Color(renderSettings.keyLightColor || '#ffffff');
      keyLightRef.current.castShadow = !isSoftwareGlRef.current && renderSettings.groundShadow;

      const az = THREE.MathUtils.degToRad(renderSettings.sunAzimuth ?? 42);
      const el = THREE.MathUtils.degToRad(renderSettings.sunElevation ?? 54);
      const sunDist = 64;
      keyLightRef.current.position.set(
        Math.cos(el) * Math.sin(az) * sunDist,
        Math.sin(el) * sunDist,
        Math.cos(el) * Math.cos(az) * sunDist
      );
    }
    if (fillLightRef.current) {
      fillLightRef.current.intensity = renderSettings.fillLightIntensity;
    }
    if (rimLightRef.current) {
      rimLightRef.current.intensity = renderSettings.rimLightIntensity;
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = renderSettings.ambientIntensity * 0.3;
    }

    const floorMode = renderSettings.studioFloorMode || 'matte';
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = !isRenderMode && renderSettings.groundGrid;
    }
    if (studioFloorMeshRef.current) {
      const showFloor = isRenderMode && (floorMode === 'matte' || floorMode === 'reflective');
      studioFloorMeshRef.current.visible = showFloor;
      if (showFloor) {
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
      const showShadow = renderSettings.groundShadow && (!isRenderMode || floorMode !== 'off');
      groundShadowMeshRef.current.visible = showShadow;
      groundShadowMeshRef.current.receiveShadow = !isSoftwareGlRef.current && showShadow;
    }

    if (orbitControlsRef.current && persona !== 'builder') {
      orbitControlsRef.current.mouseButtons.LEFT = isRenderMode
        ? THREE.MOUSE.ROTATE
        : (null as unknown as THREE.MOUSE);
    }

    if (isRenderMode) {
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
    }

    if (bloomPassRef.current) {
      bloomPassRef.current.strength = renderSettings.bloomGlow
        ? (renderSettings.bloomIntensity ?? 0.45) * 0.24
        : 0.0;
    }
    if (cameraRef.current) {
      cameraRef.current.fov = renderSettings.fov;
      cameraRef.current.updateProjectionMatrix();
    }

    const isGridActive = renderSettings.voxelGrid && renderSettings.edgeDarkness > 0.005;
    nodeMeshesRef.current.forEach(mesh => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat?.userData?.voxelUniforms) {
        mat.userData.voxelUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
        mat.userData.voxelUniforms.uGridDarkness.value = renderSettings.edgeDarkness;
        mat.userData.voxelUniforms.uStudsEnabled.value = renderSettings.studs ? 1.0 : 0.0;
      }
    });
    nodeFluidMeshesRef.current.forEach(fMesh => {
      const mat = fMesh.material as THREE.MeshPhysicalMaterial;
      if (mat?.userData?.fluidUniforms) {
        mat.userData.fluidUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
        mat.userData.fluidUniforms.uGridDarkness.value = renderSettings.edgeDarkness * 0.5;
      }
    });
  }, [renderSettings, persona, applyBackdropToScene]);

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

    targetNodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (group) group.updateWorldMatrix(true, false);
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
      default: {
        const iso = dist * 0.707;
        camera.position.set(target.x + iso, target.y + iso * 0.85, target.z + iso);
        camera.up.set(0, 1, 0);
        break;
      }
    }
    camera.lookAt(target);
    controls.update();
    sounds.playTick();
  }, []);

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

  // Attach/Detach TransformControls
  useEffect(() => {
    const tc = transformControlsRef.current;
    if (!tc) return;

    if (!showGizmo || persona === 'builder' || persona === 'render' || isolatedNodeId) {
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

  // 3. Update Dual Voxel Meshes (Opaque + Glass/Water) when nodes or palette changes
  useEffect(() => {
    if (!sceneRef.current) return;
    const scene = sceneRef.current;

    const currentIds = nodes.map(n => n.id).join(',');
    const prevIds = prevNodeIdsRef.current;
    prevNodeIdsRef.current = currentIds;

    const isCompletelyNewModel = prevIds !== '' && !nodes.some(n => prevIds.includes(n.id));
    if (isCompletelyNewModel && persona !== 'builder') {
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

    nodes.forEach(node => {
      const group = nodeGroupsRef.current.get(node.id);
      if (!group) return;

      group.visible = isolatedNodeId ? isolatedAncestors.has(node.id) : node.visible;

      let posX = node.position[0];
      let posY = node.position[1];
      let posZ = node.position[2];
      let rotX = THREE.MathUtils.degToRad(node.rotation[0]);
      let rotY = THREE.MathUtils.degToRad(node.rotation[1]);
      let rotZ = THREE.MathUtils.degToRad(node.rotation[2]);

      if (node.keyframes && node.keyframes.length > 0) {
        const sorted = [...node.keyframes].sort((a, b) => a.frame - b.frame);
        let prev = sorted[0];
        let next = sorted[sorted.length - 1];

        for (let i = 0; i < sorted.length; i++) {
          if (sorted[i].frame <= currentFrame) prev = sorted[i];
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
          const qResult = new THREE.Quaternion().slerpQuaternions(qPrev, qNext, t);
          const euler = new THREE.Euler().setFromQuaternion(qResult);
          rotX = euler.x;
          rotY = euler.y;
          rotZ = euler.z;
        }
      }

      group.position.set(posX, posY, posZ);
      group.rotation.set(rotX, rotY, rotZ);

      const dualMesh = buildVoxelMeshes(
        node.voxels,
        node.size,
        palette,
        node.pivot,
        renderSettings.meshingMode || 'cubes'
      );
      totalVoxels += dualMesh.voxelCount;
      totalTriangles += dualMesh.triangleCount;

      // 3a. Opaque PBR Mesh
      let mesh = nodeMeshesRef.current.get(node.id);
      if (!mesh) {
        const material = createVoxelMaterial({
          gridEnabled: isGridActive,
          gridDarkness: renderSettings.edgeDarkness,
          studsEnabled: renderSettings.studs,
          isSoftwareGl: isSoftwareGlRef.current,
        });
        mesh = new THREE.Mesh(createGeometryFromMeshData(dualMesh.opaque), material);
        mesh.castShadow = !isSoftwareGlRef.current;
        mesh.receiveShadow = !isSoftwareGlRef.current;
        mesh.userData = { nodeId: node.id };
        group.add(mesh);
        nodeMeshesRef.current.set(node.id, mesh);
      } else {
        mesh.geometry.dispose();
        mesh.geometry = createGeometryFromMeshData(dualMesh.opaque);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.userData?.voxelUniforms) {
          mat.userData.voxelUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
          mat.userData.voxelUniforms.uGridDarkness.value = renderSettings.edgeDarkness;
          mat.userData.voxelUniforms.uStudsEnabled.value = renderSettings.studs ? 1.0 : 0.0;
        }
      }

      // 3b. Transmissive Fluid / Glass Mesh
      let fluidMesh = nodeFluidMeshesRef.current.get(node.id);
      const hasFluid = dualMesh.transmissive.triangleCount > 0;
      if (!fluidMesh && hasFluid) {
        const fMat = createVoxelFluidMaterial({
          gridEnabled: isGridActive,
          gridDarkness: renderSettings.edgeDarkness * 0.5,
          isSoftwareGl: isSoftwareGlRef.current,
        });
        fluidMesh = new THREE.Mesh(createGeometryFromMeshData(dualMesh.transmissive), fMat);
        fluidMesh.castShadow = false;
        fluidMesh.receiveShadow = !isSoftwareGlRef.current;
        fluidMesh.renderOrder = 2;
        fluidMesh.userData = { nodeId: node.id, isFluid: true };
        group.add(fluidMesh);
        nodeFluidMeshesRef.current.set(node.id, fluidMesh);
      } else if (fluidMesh) {
        fluidMesh.geometry.dispose();
        fluidMesh.geometry = createGeometryFromMeshData(dualMesh.transmissive);
        const fMat = fluidMesh.material as THREE.MeshPhysicalMaterial;
        if (fMat.userData?.fluidUniforms) {
          fMat.userData.fluidUniforms.uGridEnabled.value = isGridActive ? 1.0 : 0.0;
          fMat.userData.fluidUniforms.uGridDarkness.value = renderSettings.edgeDarkness * 0.5;
        }
      }

      const isVisible = isolatedNodeId ? node.id === isolatedNodeId : node.visible;
      mesh.visible = isVisible;
      if (fluidMesh) {
        fluidMesh.visible = isVisible && hasFluid;
      }
    });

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

      if (pivotMarkerRef.current) {
        if (persona === 'animate') {
          if (pivotMarkerRef.current.parent !== activeGroup) activeGroup.add(pivotMarkerRef.current);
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
      if (mirrorPlaneMeshRef.current) mirrorPlaneMeshRef.current.visible = false;
    }

    scene.updateMatrixWorld(true);

    const activeIds = new Set(nodes.map(n => n.id));
    nodeGroupsRef.current.forEach((grp, id) => {
      if (!activeIds.has(id)) {
        if (grp.parent) grp.parent.remove(grp);
        else scene.remove(grp);

        const oldMesh = nodeMeshesRef.current.get(id);
        if (oldMesh) {
          oldMesh.geometry.dispose();
          (oldMesh.material as THREE.Material).dispose();
        }
        const oldFluid = nodeFluidMeshesRef.current.get(id);
        if (oldFluid) {
          oldFluid.geometry.dispose();
          (oldFluid.material as THREE.Material).dispose();
        }

        nodeGroupsRef.current.delete(id);
        nodeMeshesRef.current.delete(id);
        nodeFluidMeshesRef.current.delete(id);
      }
    });

    onStatsChange({ voxels: totalVoxels, triangles: totalTriangles });
  }, [nodes, activeNodeId, isolatedNodeId, palette, persona, currentFrame, renderSettings, mirrorX, mirrorY, mirrorZ]);

  useEffect(() => {
    if (isolatedNodeId) {
      const target = nodes.filter(n => n.id === isolatedNodeId);
      if (target.length > 0) {
        const timer = setTimeout(() => fitCameraToNodes(target), 30);
        return () => clearTimeout(timer);
      }
    }
  }, [isolatedNodeId, fitCameraToNodes, nodes]);

  // 3b. Center-Crosshair Raycast for First-Person Builder Mode
  const performBuilderRaycast = useCallback(() => {
    if (!cameraRef.current || !sceneRef.current) return null;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), cameraRef.current);
    raycaster.far = 30;

    sceneRef.current.updateMatrixWorld(true);

    const visibleMeshes: THREE.Mesh[] = [];
    nodeMeshesRef.current.forEach((mesh, id) => {
      const node = nodesRef.current.find(n => n.id === id);
      if (node && node.visible && mesh.visible) visibleMeshes.push(mesh);
    });
    nodeFluidMeshesRef.current.forEach((fMesh, id) => {
      const node = nodesRef.current.find(n => n.id === id);
      if (node && node.visible && fMesh.visible) visibleMeshes.push(fMesh);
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

  const isPointerOverGizmo = useCallback((_clientX: number, _clientY: number): boolean => {
    const tc = transformControlsRef.current;
    if (!tc || !tc.enabled || !showGizmo || personaRef.current === 'builder' || isolatedNodeIdRef.current) return false;
    return isGizmoDraggingRef.current || (tc as any).dragging;
  }, [showGizmo]);

  // 4. Raycasting Helper (includes Opaque AND Glass/Water meshes!)
  const performRaycast = useCallback((clientX: number, clientY: number) => {
    if (!rendererRef.current || !cameraRef.current || !sceneRef.current) return null;

    const rect = rendererRef.current.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const liveAspect = rect.width / rect.height;
    if (Math.abs(cameraRef.current.aspect - liveAspect) > 0.0005) {
      cameraRef.current.aspect = liveAspect;
      cameraRef.current.updateProjectionMatrix();
    }

    const mouseX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const mouseY = -((clientY - rect.top) / rect.height) * 2 + 1;

    sceneRef.current.updateMatrixWorld(true);
    cameraRef.current.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), cameraRef.current);

    const visibleMeshes: THREE.Mesh[] = [];
    nodeMeshesRef.current.forEach((mesh, id) => {
      const node = nodes.find(n => n.id === id);
      if (node && node.visible && mesh.visible) visibleMeshes.push(mesh);
    });
    nodeFluidMeshesRef.current.forEach((fMesh, id) => {
      const node = nodes.find(n => n.id === id);
      if (node && node.visible && fMesh.visible) visibleMeshes.push(fMesh);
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

  // 5. Commit Voxel Modification (supports atomic add+remove with automatic bounding expansion)
  const commitVoxelBatch = useCallback((
    nodeId: string,
    addCoords: VoxelCoord[],
    removeCoords: VoxelCoord[],
    colorIndex: number,
    description: string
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
              newVoxels[(x + padLeftX) + (y + padBottomY) * newW + (z + padBackZ) * newWH] = oldVal;
            }
          }
        }
      }
    } else {
      newVoxels = new Uint8Array(voxels);
    }

    const newWH = newW * newH;
    let changed = false;

    const writeCoord = (c: VoxelCoord, col: number) => {
      const cx = c.x + padLeftX;
      const cy = c.y + padBottomY;
      const cz = c.z + padBackZ;
      if (cx >= 0 && cx < newW && cy >= 0 && cy < newH && cz >= 0 && cz < newD) {
        const idx = cx + cy * newW + cz * newWH;
        if (newVoxels[idx] !== col) {
          newVoxels[idx] = col;
          changed = true;
        }
        if (mirrorX) {
          const mx = newW - 1 - cx;
          if (mx >= 0 && mx < newW) {
            const mIdx = mx + cy * newW + cz * newWH;
            if (newVoxels[mIdx] !== col) {
              newVoxels[mIdx] = col;
              changed = true;
            }
          }
        }
        if (mirrorY) {
          const my = newH - 1 - cy;
          if (my >= 0 && my < newH) {
            const mIdx = cx + my * newW + cz * newWH;
            if (newVoxels[mIdx] !== col) {
              newVoxels[mIdx] = col;
              changed = true;
            }
          }
        }
        if (mirrorZ) {
          const mz = newD - 1 - cz;
          if (mz >= 0 && mz < newD) {
            const mIdx = cx + cy * newW + mz * newWH;
            if (newVoxels[mIdx] !== col) {
              newVoxels[mIdx] = col;
              changed = true;
            }
          }
        }
      }
    };

    removeCoords.forEach(c => writeCoord(c, 0));
    addCoords.forEach(c => writeCoord(c, colorIndex));

    if (changed) {
      if (addCoords.length === 0 && removeCoords.length > 0) sounds.playBlockBreak();
      else sounds.playBlockPlace();
      onModifyNodeVoxels(
        targetNode.id,
        newVoxels,
        description,
        (newW !== W || newH !== H || newD !== D) ? [newW, newH, newD] : undefined,
        (newW !== W || newH !== H || newD !== D) ? newPivot : undefined
      );
    }
  }, [nodes, activeNodeId, mirrorX, mirrorY, mirrorZ, onModifyNodeVoxels]);

  const commitVoxelAction = useCallback((
    nodeId: string,
    coords: VoxelCoord[],
    colorIndex: number,
    description: string
  ) => {
    if (colorIndex === 0) {
      commitVoxelBatch(nodeId, [], coords, 0, description);
    } else {
      commitVoxelBatch(nodeId, coords, [], colorIndex, description);
    }
  }, [commitVoxelBatch]);

  const updateMultiPreview = useCallback((
    targetNode: SceneNode,
    addCoords: VoxelCoord[],
    removeCoords: VoxelCoord[],
    addHex: string
  ) => {
    const inst = multiPreviewMeshRef.current;
    if (!inst) return;

    const maxCount = inst.instanceMatrix.count;
    const total = Math.min(maxCount, addCoords.length + removeCoords.length);
    if (total === 0) {
      inst.visible = false;
      inst.count = 0;
      return;
    }

    const group = nodeGroupsRef.current.get(targetNode.id);
    if (group) group.updateWorldMatrix(true, false);

    const baseQuat = group ? group.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
    const fallbackPos = new THREE.Vector3(...targetNode.position);
    const scaleOne = new THREE.Vector3(1, 1, 1);
    const mat4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const addCol = new THREE.Color(addHex);
    const remCol = new THREE.Color(0xef4444);

    let idx = 0;
    const pushItem = (c: VoxelCoord, col: THREE.Color) => {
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
      mat4.compose(pos, baseQuat, scaleOne);
      inst.setMatrixAt(idx, mat4);
      inst.setColorAt(idx, col);
      idx++;
    };

    for (let i = 0; i < addCoords.length && idx < maxCount; i++) {
      pushItem(addCoords[i], addCol);
    }
    for (let i = 0; i < removeCoords.length && idx < maxCount; i++) {
      pushItem(removeCoords[i], remCol);
    }

    inst.count = idx;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.visible = idx > 0;
  }, []);

  useEffect(() => {
    if (multiPreviewMeshRef.current) {
      multiPreviewMeshRef.current.visible = false;
    }
    isDraggingRef.current = false;
    dragStartCoordRef.current = null;
  }, [persona, editTool]);

  // 6. Pointer Move
  const handlePointerMove = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    if (persona === 'render') return;
    if (persona === 'builder' && isPointerLocked) return;

    if (isGizmoDraggingRef.current || isPointerOverGizmo(e.clientX, e.clientY)) {
      isDrawingRef.current = false;
      currentHoverCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      if (mirrorCursorGroupRef.current) mirrorCursorGroupRef.current.visible = false;
      onCursorCoordChange(null);
      return;
    }

    const hit = performRaycast(e.clientX, e.clientY);
    if (!hit) {
      currentHoverCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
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

    const isErase = (persona === 'edit' && (editTool === 'eraser' || e.altKey));
    const targetV = (isErase || persona === 'paint' || editTool === 'terrain') ? hit.hitVoxel : hit.placeVoxel;
    onCursorCoordChange(targetV);

    const activePal = palette[activeColorIndex] || palette[1];

    // Live 3D Multi-Voxel Ghost Preview for Terrain & Box/Line Drag
    if (persona === 'edit' && editTool === 'terrain') {
      const modeOverride = e.altKey ? 'carve' : terrainSettings.mode;
      const { addCoords, removeCoords } = computeTerrainSculpt(
        hit.targetNode.voxels,
        hit.targetNode.size,
        hit.hitVoxel,
        terrainSettings,
        modeOverride
      );
      updateMultiPreview(hit.targetNode, addCoords, removeCoords, activePal.hex);
    } else if (
      persona === 'edit' &&
      isDraggingRef.current &&
      dragStartCoordRef.current &&
      (editTool === 'box' || editTool === 'line')
    ) {
      const end = isErase ? hit.hitVoxel : hit.placeVoxel;
      const dragCoords = editTool === 'box'
        ? getBoxVoxels(dragStartCoordRef.current, end)
        : bresenham3D(dragStartCoordRef.current, end);
      if (isErase) {
        updateMultiPreview(hit.targetNode, [], dragCoords, activePal.hex);
      } else {
        updateMultiPreview(hit.targetNode, dragCoords, [], activePal.hex);
      }
    } else if (multiPreviewMeshRef.current) {
      multiPreviewMeshRef.current.visible = false;
    }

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

      if (isErase || (editTool === 'terrain' && terrainSettings.mode === 'carve')) {
        prevMat.color.setHex(0xef4444);
        prevMat.opacity = editTool === 'terrain' ? 0.35 : 0.65;
        wireMat.color.setHex(0xf87171);
      } else if (persona === 'paint') {
        prevMat.color.setHex(parseInt(activePal.hex.replace('#', ''), 16));
        prevMat.opacity = 0.7;
        wireMat.color.setHex(0x4ade80);
      } else {
        prevMat.color.setHex(parseInt(activePal.hex.replace('#', ''), 16));
        prevMat.opacity = editTool === 'terrain' ? 0.28 : 0.55;
        wireMat.color.setHex(0x4da3ff);
      }
    }

    if (mirrorCursorGroupRef.current) {
      const hasMirror = (mirrorX || mirrorY || mirrorZ) && (persona === 'edit' || persona === 'paint') && editTool !== 'terrain';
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

    // Surface recoloring drag allowed ONLY in Paint mode (Edit sculpting is strict 1-click = 1-step)
    if (isDrawingRef.current && (e.buttons === 1 || e.buttons === undefined) && persona === 'paint' && paintTool === 'paint') {
      commitVoxelAction(hit.targetNode.id, [hit.hitVoxel], activeColorIndex, 'Paint Voxel');
    }
  }, [persona, isPointerLocked, performRaycast, editTool, paintTool, activeColorIndex, palette, onCursorCoordChange, commitVoxelAction, terrainSettings, updateMultiPreview, isPointerOverGizmo, mirrorX, mirrorY, mirrorZ]);

  // 7. Pointer Down
  const handlePointerDown = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    if (persona === 'render') return;
    if (persona === 'builder') {
      if (!isPointerLockedRef.current && rendererRef.current?.domElement) {
        try {
          rendererRef.current.domElement.requestPointerLock();
        } catch {
          // ignore
        }
      }
      const hit = performBuilderRaycast();
      if (!hit) return;
      e.preventDefault?.();
      e.stopPropagation?.();

      if (e.button === 0) {
        commitVoxelAction(hit.targetNode.id, [hit.hitVoxel], 0, 'Builder Break Block');
      } else if (e.button === 2) {
        commitVoxelAction(hit.targetNode.id, [hit.placeVoxel], activeColorIndexRef.current, 'Builder Place Block');
      }
      return;
    }

    if (e.button !== 0) return;

    if (isGizmoDraggingRef.current || isPointerOverGizmo(e.clientX, e.clientY)) {
      isDrawingRef.current = false;
      isDraggingRef.current = false;
      dragStartCoordRef.current = null;
      if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
      if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
      return;
    }

    const hit = performRaycast(e.clientX, e.clientY);
    if (!hit) return;

    e.preventDefault?.();
    e.stopPropagation?.();
    if (orbitControlsRef.current) {
      orbitControlsRef.current.enabled = false;
    }

    if (hit.targetNode.id !== activeNodeId && onSelectNode) {
      onSelectNode(hit.targetNode.id);
    }

    const isErase = editTool === 'eraser' || e.altKey;

    if (persona === 'edit') {
      if (editTool === 'brush' || editTool === 'eraser') {
        // Precision 1-Click = 1-Voxel (no chaotic mouse-hold dragging!)
        const target = isErase ? hit.hitVoxel : hit.placeVoxel;
        const color = isErase ? 0 : activeColorIndex;
        commitVoxelAction(hit.targetNode.id, [target], color, isErase ? 'Erase Voxel' : 'Place Voxel');
      } else if (editTool === 'terrain') {
        // Controlled 1-Click = 1 Sculpt Step
        const modeOverride = e.altKey ? 'carve' : terrainSettings.mode;
        const { addCoords, removeCoords } = computeTerrainSculpt(
          hit.targetNode.voxels,
          hit.targetNode.size,
          hit.hitVoxel,
          terrainSettings,
          modeOverride
        );
        const label =
          modeOverride === 'carve' ? 'Terrain Carve' :
          modeOverride === 'flatten' ? 'Terrain Flatten' : 'Terrain Raise';
        commitVoxelBatch(hit.targetNode.id, addCoords, removeCoords, activeColorIndex, label);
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
  }, [persona, performBuilderRaycast, performRaycast, activeNodeId, onSelectNode, editTool, activeColorIndex, commitVoxelAction, commitVoxelBatch, onModifyNodeVoxels, paintTool, onSelectColor, terrainSettings, isPointerOverGizmo, mirrorX, mirrorY, mirrorZ]);

  const handlePointerUp = useCallback((e: PointerEvent | React.PointerEvent<HTMLDivElement>) => {
    isDrawingRef.current = false;
    if (multiPreviewMeshRef.current && editTool !== 'terrain') {
      multiPreviewMeshRef.current.visible = false;
    }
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
      commitVoxelAction(hover.nodeId, getBoxVoxels(start, end), color, isErase ? 'Box Erase' : 'Box Fill');
    } else if (editTool === 'line') {
      commitVoxelAction(hover.nodeId, bresenham3D(start, end), color, isErase ? 'Line Erase' : 'Line Fill');
    }

    dragStartCoordRef.current = null;
  }, [editTool, activeColorIndex, commitVoxelAction, persona]);

  const handlePointerLeave = useCallback(() => {
    isDrawingRef.current = false;
    currentHoverCoordRef.current = null;
    if (cursorGroupRef.current) cursorGroupRef.current.visible = false;
    if (multiPreviewMeshRef.current) multiPreviewMeshRef.current.visible = false;
    onCursorCoordChange(null);
  }, [onCursorCoordChange]);

  useEffect(() => {
    handlePointerMoveRef.current = handlePointerMove;
    handlePointerDownRef.current = handlePointerDown;
    handlePointerUpRef.current = handlePointerUp;
    handlePointerLeaveRef.current = handlePointerLeave;
    performBuilderRaycastRef.current = performBuilderRaycast;
    nodesRef.current = nodes;
    activeNodeIdRef.current = activeNodeId;
    activeColorIndexRef.current = activeColorIndex;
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
      if (!isPointerLockedRef.current && (e.buttons & 1) === 0 && (e.buttons & 2) === 0) return;

      const sensitivity = 0.0024;
      cameraEulerRef.current.y -= e.movementX * sensitivity;
      cameraEulerRef.current.x -= e.movementY * sensitivity;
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

  // 9. Seamless Persona Camera Transitions
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = orbitControlsRef.current;
    if (!camera || !controls) return;

    const prev = prevPersonaRef.current;
    prevPersonaRef.current = persona;

    if (persona === 'builder') {
      controls.enabled = false;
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

      if (prev === 'builder') {
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        let focalDistance = 12.0;

        if (lastBuilderTargetPosRef.current) {
          const dist = camera.position.distanceTo(lastBuilderTargetPosRef.current);
          if (dist > 1.2 && dist < 45.0) focalDistance = dist;
        }

        controls.target.copy(camera.position).addScaledVector(forward, focalDistance);
        controls.update();
      }
    }
  }, [persona]);

  const exportDims = getRenderExportDimensions(
    renderSettings.aspectRatio || '16:9',
    renderSettings.resolutionPreset || '1080p'
  );

  return (
    <div
      ref={outerStageRef}
      className={`relative w-full h-full flex items-center justify-center overflow-hidden select-none ${
        persona === 'render' ? 'bg-[#090a0d] p-5' : ''
      }`}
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
        className={`relative overflow-hidden outline-none ${
          persona === 'render'
            ? 'w-full h-full border border-[#2a2e36] cursor-grab active:cursor-grabbing'
            : 'w-full h-full cursor-crosshair'
        }`}
        onContextMenu={(e) => e.preventDefault()}
      >
        {persona === 'render' && (
          <div className="absolute bottom-2 right-2.5 z-10 pointer-events-none font-mono text-[10px] text-zinc-300/80 bg-black/55 px-1.5 py-0.5 border border-white/10">
            {(renderSettings.aspectRatio || '16:9') === 'free' ? 'FREE' : (renderSettings.aspectRatio || '16:9')} · {exportDims.width}×{exportDims.height}
          </div>
        )}
      </div>

      {isDraggingImageDrop && persona === 'render' && (
        <div className="absolute inset-4 z-30 border-2 border-dashed border-[#4da3ff] bg-black/60 flex items-center justify-center pointer-events-none">
          <span className="text-xs font-mono text-zinc-100 bg-[#181a1f] px-3 py-1.5 border border-[#4da3ff]">
            Drop image to set Render Backdrop
          </span>
        </div>
      )}

      {/* Top-Left Viewport HUD: Clean Unboxed Readout + Restraint Toolbar */}
      <div className="absolute top-2.5 left-3 z-20 pointer-events-none select-none flex flex-col gap-1.5">
        {persona === 'render' ? (
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              STUDIO PREVIEW
            </span>
            <button
              onClick={() => fitCameraToNodes(nodesRef.current)}
              className="pointer-events-auto px-2 py-0.5 bg-[#181a1f] border border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e] text-[10px] font-medium transition"
              title="Frame Camera to Scene (F)"
            >
              Frame (F)
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center space-x-2.5 text-[11px] font-mono tabular-nums text-zinc-400">
              <span className="flex items-center space-x-1">
                <span className="text-zinc-500">NODE</span>
                <span className="text-zinc-100 font-semibold">{nodes.find(n => n.id === activeNodeId)?.name || 'Node'}</span>
                {isolatedNodeId && <span className="ml-1 text-amber-400 font-semibold">[SOLO]</span>}
              </span>
              {stats && (
                <>
                  <span className="text-zinc-700">|</span>
                  <span><span className="text-zinc-500">VOX</span> <span className="text-zinc-100 font-semibold">{stats.voxels.toLocaleString()}</span></span>
                  <span className="text-zinc-700">|</span>
                  <span><span className="text-zinc-500">TRIS</span> <span className="text-zinc-100 font-semibold">{stats.triangles.toLocaleString()}</span></span>
                </>
              )}
              {cursorCoord && (
                <>
                  <span className="text-zinc-700">|</span>
                  <span><span className="text-zinc-500">XYZ</span> <span className="text-[#4da3ff] font-semibold">({cursorCoord.x}, {cursorCoord.y}, {cursorCoord.z})</span></span>
                </>
              )}
            </div>

            {/* Minimal DCC Viewport Bar (Focus, Solo, Symmetry Mirror) */}
            {persona !== 'builder' && (
              <div className="pointer-events-auto flex items-center space-x-1.5">
                <button
                  onClick={() => fitCameraToNodes(nodesRef.current)}
                  className="px-2 py-0.5 bg-[#181a1f] border border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e] text-[10px] font-medium transition"
                  title="Frame Camera to Scene (F)"
                >
                  Focus (F)
                </button>

                {onToggleIsolateNode && (
                  <button
                    onClick={() => onToggleIsolateNode(activeNodeId)}
                    className={`flex items-center space-x-1 px-2 py-0.5 text-[10px] font-medium transition border ${
                      isolatedNodeId === activeNodeId
                        ? 'bg-amber-950/90 border-amber-500/80 text-amber-300'
                        : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-100 hover:border-[#3c424e]'
                    }`}
                    title={isolatedNodeId ? 'Exit Solo Mode (Esc or I)' : 'Isolate Active Part (I)'}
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
              </div>
            )}
          </>
        )}
      </div>

      {/* Top-Right 3D Interactive ViewCube */}
      {persona !== 'builder' && (
        <ViewCube
          ref={viewCubeRef}
          onSnapView={snapCameraToView}
          onRotateCamera={rotateCameraAroundTarget}
        />
      )}

      {/* Builder Persona Centered Crosshair HUD */}
      {persona === 'builder' && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
          <div className="relative w-7 h-7 flex items-center justify-center">
            <div className="absolute w-4 h-[1.5px] bg-white/90" />
            <div className="absolute h-4 w-[1.5px] bg-white/90" />
            <div className="w-1 h-1 bg-[#4da3ff]" />
          </div>
          {!isPointerLocked && (
            <div className="absolute top-1/2 mt-10 bg-[#181a1f] border border-[#2a2e36] text-zinc-200 text-xs px-4 py-2 pointer-events-none text-center flex flex-col gap-0.5">
              <span className="font-semibold text-[#4da3ff]">Click viewport to capture mouse</span>
              <span className="text-zinc-400 text-[11px] font-mono">WASD Move · Space Up · Shift Down · 1-9 Slot · Esc Exit</span>
            </div>
          )}
          {isPointerLocked && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#181a1f] border border-[#2a2e36] text-zinc-300 text-[11px] px-3 py-1 pointer-events-none font-mono">
              LMB Break · RMB Place · 1-9 Slot · Esc Release
            </div>
          )}
        </div>
      )}
    </div>
  );
};
