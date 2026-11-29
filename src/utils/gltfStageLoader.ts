/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { unzipSync } from 'fflate';

export interface GltfAnimationMeta {
  index: number;
  name: string;
  duration: number;
}

export interface GltfStageBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  radius: number;
}

export interface LoadedGltfStageAsset {
  id: string;
  name: string;
  /** Normalized root group: bottom-center sits flush at (0, 0, 0), scaled to studio stage span */
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  animationMetas: GltfAnimationMeta[];
  meshCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  fileCount: number;
  sourceFormat: 'glb' | 'gltf' | 'zip';
  baseBounds: GltfStageBounds;
  dispose: () => void;
}

export interface GltfStageSettings {
  scale: number; // 0.25..2.5
  rotationY: number; // -180..180 deg
  activeClipIndex: number; // -1 = bind pose, 0..N-1 = animation clip
  animPlaying: boolean;
  animSpeed: number; // 0.25..2.0
  envReflectionBoost: number; // 0.2..2.5
  showWithVoxels: boolean;
}

export const DEFAULT_GLTF_STAGE_SETTINGS: GltfStageSettings = {
  scale: 1.0,
  rotationY: 0,
  activeClipIndex: 0,
  animPlaying: true,
  animSpeed: 1.0,
  envReflectionBoost: 1.15,
  showWithVoxels: false,
};

export interface VirtualGltfEntry {
  relPath: string; // normalized forward-slash path
  lowerPath: string;
  baseName: string; // lowercase filename
  originalName: string;
  data: Uint8Array;
  mimeType: string;
}

interface DirectoryPickerFileHandle {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
}

interface DirectoryPickerHandle {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<DirectoryPickerFileHandle | DirectoryPickerHandle>;
}

function guessMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.gltf')) return 'model/gltf+json';
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.bin')) return 'application/octet-stream';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.ktx2')) return 'image/ktx2';
  return 'application/octet-stream';
}

function normalizePath(raw: string): string {
  const cleaned = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = cleaned.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (resolved.length > 0) resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function safeDecodeUri(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function stripQueryAndHash(url: string): string {
  return url.split('#')[0].split('?')[0];
}

function isIgnoredSystemPath(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    lower.includes('__macosx/') ||
    lower.endsWith('.ds_store') ||
    lower.endsWith('thumbs.db')
  );
}

/**
 * Expands raw File objects (including .zip archives) into a flat virtual file table.
 */
async function buildVirtualEntries(files: File[]): Promise<{
  entries: VirtualGltfEntry[];
  sourceFormat: 'glb' | 'gltf' | 'zip';
}> {
  const entries: VirtualGltfEntry[] = [];
  let sawZip = false;

  for (const file of files) {
    const rawRel =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const normRel = normalizePath(rawRel || file.name);
    if (!normRel || isIgnoredSystemPath(normRel)) continue;

    if (file.name.toLowerCase().endsWith('.zip')) {
      sawZip = true;
      const zipBytes = new Uint8Array(await file.arrayBuffer());
      const unzipped = unzipSync(zipBytes);
      for (const [entryPath, data] of Object.entries(unzipped)) {
        if (entryPath.endsWith('/') || data.byteLength === 0) continue;
        const cleanEntry = normalizePath(entryPath);
        if (!cleanEntry || isIgnoredSystemPath(cleanEntry)) continue;
        const baseName = (cleanEntry.split('/').pop() || cleanEntry).toLowerCase();
        entries.push({
          relPath: cleanEntry,
          lowerPath: cleanEntry.toLowerCase(),
          baseName,
          originalName: cleanEntry.split('/').pop() || cleanEntry,
          data,
          mimeType: guessMimeType(cleanEntry),
        });
      }
    } else {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const baseName = (normRel.split('/').pop() || file.name).toLowerCase();
      entries.push({
        relPath: normRel,
        lowerPath: normRel.toLowerCase(),
        baseName,
        originalName: file.name,
        data: bytes,
        mimeType: file.type || guessMimeType(file.name),
      });
    }
  }

  const hasGlb = entries.some((e) => e.baseName.endsWith('.glb'));
  const hasGltf = entries.some((e) => e.baseName.endsWith('.gltf'));
  const sourceFormat: 'glb' | 'gltf' | 'zip' = sawZip
    ? 'zip'
    : hasGltf
      ? 'gltf'
      : hasGlb
        ? 'glb'
        : 'gltf';

  return { entries, sourceFormat };
}

/**
 * Scans a list of files for glTF/GLB asset stats before loading (for clean Studio confirmation dialogs).
 */
export function inspectGltfFileBundle(files: File[]): {
  gltfCount: number;
  glbCount: number;
  binCount: number;
  textureCount: number;
  zipCount: number;
  totalCount: number;
  primaryName: string | null;
} {
  let gltfCount = 0;
  let glbCount = 0;
  let binCount = 0;
  let textureCount = 0;
  let zipCount = 0;
  let primaryName: string | null = null;

  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith('.gltf')) {
      gltfCount++;
      if (!primaryName) primaryName = f.name;
    } else if (lower.endsWith('.glb')) {
      glbCount++;
      if (!primaryName) primaryName = f.name;
    } else if (lower.endsWith('.bin')) {
      binCount++;
    } else if (/\.(png|jpe?g|webp|bmp|gif|ktx2|dds|hdr|exr)$/i.test(lower)) {
      textureCount++;
    } else if (lower.endsWith('.zip')) {
      zipCount++;
      if (!primaryName) primaryName = f.name;
    }
  }

  return {
    gltfCount,
    glbCount,
    binCount,
    textureCount,
    zipCount,
    totalCount: files.length,
    primaryName,
  };
}

/**
 * Recursively collects all Files from a DragEvent's DataTransfer (supports full folder drops).
 */
export async function collectFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<{ files: File[]; rootLabel?: string }> {
  const collected: File[] = [];
  let rootLabel: string | undefined;
  const items = dataTransfer.items;

  type FsEntry = {
    isFile: boolean;
    isDirectory: boolean;
    name?: string;
    fullPath: string;
    file?: (cb: (f: File) => void, errCb?: (err: unknown) => void) => void;
    createReader?: () => {
      readEntries: (cb: (entries: FsEntry[]) => void, errCb?: (err: unknown) => void) => void;
    };
  };

  const readEntry = async (entry: FsEntry): Promise<void> => {
    if (entry.isFile && entry.file) {
      await new Promise<void>((resolve) => {
        entry.file!(
          (file) => {
            const rel = (entry.fullPath || file.name).replace(/^\/+/, '');
            try {
              Object.defineProperty(file, 'webkitRelativePath', { value: rel });
            } catch {
              // ignore non-configurable runtime
            }
            collected.push(file);
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory && entry.createReader) {
      if (!rootLabel && entry.name) rootLabel = entry.name;
      const reader = entry.createReader();
      const readBatch = (): Promise<FsEntry[]> =>
        new Promise((resolve) => {
          reader.readEntries(
            (batch) => resolve(batch),
            () => resolve([])
          );
        });
      let batch = await readBatch();
      while (batch.length > 0) {
        for (const child of batch) {
          await readEntry(child);
        }
        batch = await readBatch();
      }
    }
  };

  if (items && items.length > 0) {
    const entries: FsEntry[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as DataTransferItem & { webkitGetAsEntry?: () => FsEntry | null };
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      if (entry) entries.push(entry);
    }
    if (entries.length > 0) {
      for (const entry of entries) {
        await readEntry(entry);
      }
    }
  }

  if (collected.length === 0 && dataTransfer.files && dataTransfer.files.length > 0) {
    collected.push(...Array.from(dataTransfer.files));
  }

  return { files: collected, rootLabel };
}

/**
 * Opens the browser's File System Access directory picker (no upload confirmation banner!)
 * and walks up to 2,000 files cleanly.
 */
export async function pickLocalFolder(): Promise<
  | { status: 'ok'; files: File[]; folderName: string }
  | { status: 'cancelled' }
  | { status: 'restricted' }
  | { status: 'unsupported' }
> {
  const pickerWin = window as Window & {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryPickerHandle>;
  };

  if (typeof pickerWin.showDirectoryPicker !== 'function') {
    return { status: 'unsupported' };
  }

  try {
    const dirHandle = await pickerWin.showDirectoryPicker({ mode: 'read' });
    const collected: File[] = [];
    const MAX_FILES = 2000;
    const MAX_DEPTH = 8;

    const walkDir = async (
      handle: DirectoryPickerHandle,
      prefix: string,
      depth: number
    ): Promise<void> => {
      if (depth > MAX_DEPTH || collected.length >= MAX_FILES) return;
      for await (const entry of handle.values()) {
        if (collected.length >= MAX_FILES) break;
        if (entry.kind === 'file') {
          try {
            const file = await entry.getFile();
            const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
            try {
              Object.defineProperty(file, 'webkitRelativePath', { value: relPath });
            } catch {
              // ignore non-configurable
            }
            collected.push(file);
          } catch {
            // skip unreadable system file
          }
        } else if (entry.kind === 'directory') {
          await walkDir(entry, prefix ? `${prefix}/${entry.name}` : entry.name, depth + 1);
        }
      }
    };

    await walkDir(dirHandle, dirHandle.name, 0);
    return { status: 'ok', files: collected, folderName: dirHandle.name };
  } catch (err) {
    const errName = (err as DOMException)?.name || '';
    if (errName === 'AbortError') {
      return { status: 'cancelled' };
    }
    return { status: 'restricted' };
  }
}

function disposeObjectTree(root: THREE.Object3D): void {
  const disposedGeoms = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeoms.has(mesh.geometry)) {
      disposedGeoms.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (!mat || disposedMats.has(mat)) continue;
      disposedMats.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (const val of Object.values(record)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (!disposedTex.has(tex)) {
            disposedTex.add(tex);
            tex.dispose();
          }
        }
      }
      mat.dispose();
    }
  });
}

/**
 * Loads a native .glb, self-contained .gltf, multi-file .gltf + .bin + textures folder,
 * or .zip archive using Three.js GLTFLoader + LoadingManager URL modifier.
 *
 * Normalizes the loaded scene so its bottom-center rests flush at Y = 0 and scales
 * cleanly to the VoxelBench Studio Stage (default span = 32 units).
 */
export async function loadGltfAssetFromFiles(
  files: File[],
  options?: {
    normalizeForStage?: boolean;
    targetSpan?: number;
    maxAnisotropy?: number;
  }
): Promise<LoadedGltfStageAsset> {
  if (!files || files.length === 0) {
    throw new Error('No files were provided.');
  }

  const normalizeForStage = options?.normalizeForStage !== false;
  const targetSpan = options?.targetSpan ?? 32;
  const maxAnisotropy = Math.max(1, options?.maxAnisotropy ?? 8);

  const { entries, sourceFormat } = await buildVirtualEntries(files);
  if (entries.length === 0) {
    throw new Error('No readable files found in the selected bundle.');
  }

  // Locate primary .gltf or .glb file (prefer shallowest path)
  const modelCandidates = entries
    .filter((e) => e.baseName.endsWith('.gltf') || e.baseName.endsWith('.glb'))
    .sort((a, b) => {
      const depthA = a.relPath.split('/').length;
      const depthB = b.relPath.split('/').length;
      if (depthA !== depthB) return depthA - depthB;
      return a.relPath.localeCompare(b.relPath);
    });

  if (modelCandidates.length === 0) {
    throw new Error(
      'No .gltf or .glb model found. Select a .glb file, a .gltf + .bin + textures folder, or a .zip archive containing a glTF model.'
    );
  }

  const primary = modelCandidates[0];
  const primaryDir = primary.relPath.includes('/')
    ? primary.relPath.slice(0, primary.relPath.lastIndexOf('/'))
    : '';

  // Quick validation for standalone .gltf missing companion .bin
  if (primary.baseName.endsWith('.gltf') && entries.length === 1) {
    try {
      const text = new TextDecoder('utf-8').decode(primary.data);
      const parsed = JSON.parse(text) as { buffers?: Array<{ uri?: string }> };
      const externalBins = (parsed.buffers || [])
        .map((b) => b.uri || '')
        .filter((uri) => uri && !uri.startsWith('data:'));
      if (externalBins.length > 0) {
        throw new Error(
          `This .gltf file references external binary data (${externalBins[0]}). Please open the entire model folder, drop all files together, or select a .zip archive.`
        );
      }
    } catch (err) {
      if ((err as Error).message.includes('external binary data')) {
        throw err;
      }
    }
  }

  // Create local Blob URLs for every file in the virtual bundle
  const blobUrls: string[] = [];
  const lookupByPath = new Map<string, string>();
  const lookupByRelativeToPrimary = new Map<string, string>();
  const lookupByBaseName = new Map<string, string>();

  for (const entry of entries) {
    const ab = entry.data.buffer.slice(
      entry.data.byteOffset,
      entry.data.byteOffset + entry.data.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([ab], { type: entry.mimeType });
    const url = URL.createObjectURL(blob);
    blobUrls.push(url);

    lookupByPath.set(entry.lowerPath, url);
    lookupByPath.set(safeDecodeUri(entry.lowerPath), url);

    if (primaryDir && entry.lowerPath.startsWith(primaryDir.toLowerCase() + '/')) {
      const rel = entry.lowerPath.slice(primaryDir.length + 1);
      lookupByRelativeToPrimary.set(rel, url);
      lookupByRelativeToPrimary.set(safeDecodeUri(rel), url);
    }

    if (!lookupByBaseName.has(entry.baseName)) {
      lookupByBaseName.set(entry.baseName, url);
      lookupByBaseName.set(safeDecodeUri(entry.baseName), url);
    }
  }

  const primaryUrl = lookupByPath.get(primary.lowerPath)!;

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((requestedUrl: string) => {
    if (!requestedUrl || requestedUrl.startsWith('data:') || requestedUrl.startsWith('blob:')) {
      return requestedUrl;
    }

    const cleanRaw = stripQueryAndHash(requestedUrl);
    const decoded = safeDecodeUri(cleanRaw);
    const normReq = normalizePath(decoded).toLowerCase();

    // 1. Direct match relative to the .gltf folder
    if (lookupByRelativeToPrimary.has(normReq)) {
      return lookupByRelativeToPrimary.get(normReq)!;
    }
    // 2. Match joined with primaryDir
    if (primaryDir) {
      const joined = normalizePath(`${primaryDir}/${decoded}`).toLowerCase();
      if (lookupByPath.has(joined)) {
        return lookupByPath.get(joined)!;
      }
    }
    // 3. Direct full-bundle path match
    if (lookupByPath.has(normReq)) {
      return lookupByPath.get(normReq)!;
    }
    // 4. Suffix match (handles nested subfolder differences)
    for (const [candidatePath, blobUrl] of lookupByPath.entries()) {
      if (candidatePath.endsWith('/' + normReq) || candidatePath === normReq) {
        return blobUrl;
      }
    }
    // 5. Filename basename fallback
    const base = (normReq.split('/').pop() || normReq).toLowerCase();
    if (lookupByBaseName.has(base)) {
      return lookupByBaseName.get(base)!;
    }

    return requestedUrl;
  });

  const loader = new GLTFLoader(manager);

  let gltf: Awaited<ReturnType<GLTFLoader['loadAsync']>>;
  try {
    gltf = await loader.loadAsync(primaryUrl);
  } catch (err) {
    for (const url of blobUrls) URL.revokeObjectURL(url);
    const msg = (err as Error)?.message || 'Failed to parse glTF/GLB asset.';
    throw new Error(`Could not load "${primary.originalName}": ${msg}`);
  }

  const rawScene = gltf.scene || gltf.scenes?.[0] || new THREE.Group();
  rawScene.updateMatrixWorld(true);

  let meshCount = 0;
  let triangleCount = 0;
  const materialSet = new Set<THREE.Material>();
  const textureSet = new Set<THREE.Texture>();

  rawScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const geom = mesh.geometry;
    if (geom) {
      if (geom.index) {
        triangleCount += Math.floor(geom.index.count / 3);
      } else if (geom.attributes?.position) {
        triangleCount += Math.floor(geom.attributes.position.count / 3);
      }
    }

    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (!mat) continue;
      materialSet.add(mat);

      const stdMat = mat as THREE.MeshStandardMaterial;
      if (typeof stdMat.envMapIntensity === 'number') {
        if (mat.userData.__origEnvIntensity === undefined) {
          mat.userData.__origEnvIntensity = stdMat.envMapIntensity;
        }
      }

      const record = mat as unknown as Record<string, unknown>;
      for (const val of Object.values(record)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          textureSet.add(tex);
          tex.anisotropy = Math.min(maxAnisotropy, 16);
        }
      }
    }
  });

  // Ensure all HTMLImageElement textures are completely decoded before returning (prevents white atlas race in GI Path Tracer)
  const imageWaitPromises: Promise<void>[] = [];
  for (const tex of textureSet) {
    const img = (tex.image ?? (tex as unknown as { source?: { data?: unknown } }).source?.data) as unknown;
    if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
      if (!img.complete || img.naturalWidth === 0) {
        imageWaitPromises.push(
          new Promise<void>((resolve) => {
            const done = () => {
              tex.needsUpdate = true;
              resolve();
            };
            const timer = window.setTimeout(done, 2500);
            img.addEventListener(
              'load',
              () => {
                window.clearTimeout(timer);
                if (typeof img.decode === 'function') {
                  img.decode().catch(() => undefined).finally(done);
                } else {
                  done();
                }
              },
              { once: true }
            );
            img.addEventListener(
              'error',
              () => {
                window.clearTimeout(timer);
                resolve();
              },
              { once: true }
            );
          })
        );
      } else if (typeof img.decode === 'function') {
        imageWaitPromises.push(
          img.decode().catch(() => undefined).then(() => {
            tex.needsUpdate = true;
          })
        );
      }
    }
  }
  if (imageWaitPromises.length > 0) {
    await Promise.all(imageWaitPromises);
  }

  // Revoke temporary blob URLs safely after all texture images have finished decoding
  window.setTimeout(() => {
    for (const url of blobUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
  }, 3000);

  // Compute bounding box & normalize onto the VoxelBench Studio Stage (bottom-center at 0,0,0)
  const stageRoot = new THREE.Group();
  stageRoot.name = `native-gltf-stage-${primary.originalName}`;

  const innerPivot = new THREE.Group();
  innerPivot.name = 'native-gltf-normalized-pivot';
  innerPivot.add(rawScene);
  stageRoot.add(innerPivot);

  rawScene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(rawScene);

  if (normalizeForStage && !rawBox.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    rawBox.getSize(size);
    rawBox.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const fitScale = targetSpan / maxDim;

    innerPivot.scale.setScalar(fitScale);
    innerPivot.position.set(
      -center.x * fitScale,
      -rawBox.min.y * fitScale,
      -center.z * fitScale
    );
  }

  stageRoot.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(stageRoot);
  const finalSize = new THREE.Vector3();
  if (!finalBox.isEmpty()) {
    finalBox.getSize(finalSize);
  } else {
    finalSize.set(24, 24, 24);
  }

  const baseBounds: GltfStageBounds = !finalBox.isEmpty()
    ? {
        minX: finalBox.min.x,
        maxX: finalBox.max.x,
        minY: finalBox.min.y,
        maxY: finalBox.max.y,
        minZ: finalBox.min.z,
        maxZ: finalBox.max.z,
        radius: Math.max(12, Math.hypot(finalSize.x, finalSize.z) * 0.54),
      }
    : {
        minX: -12,
        maxX: 12,
        minY: 0,
        maxY: 24,
        minZ: -12,
        maxZ: 12,
        radius: 18,
      };

  const animations = gltf.animations || [];
  const animationMetas: GltfAnimationMeta[] = animations.map((clip, index) => ({
    index,
    name: clip.name?.trim() || `Animation ${index + 1}`,
    duration: Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration : 1,
  }));

  const cleanName = primary.originalName.replace(/\.(gltf|glb)$/i, '') || 'glTF Model';

  return {
    id: `gltf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    scene: stageRoot,
    animations,
    animationMetas,
    meshCount,
    triangleCount,
    materialCount: materialSet.size,
    textureCount: textureSet.size,
    fileCount: entries.length,
    sourceFormat,
    baseBounds,
    dispose: () => {
      disposeObjectTree(stageRoot);
    },
  };
}
