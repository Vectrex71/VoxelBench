/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  FolderKanban,
  FileCode,
  Box,
  Image,
  Upload,
  Mountain,
  Plane,
  Boxes,
  Ruler,
  User,
  PawPrint,
  Printer,
  Grid,
  Library,
  Trash2,
  Save,
  FileBox,
  Layers,
  FolderOpen,
  Heart,
  Coffee,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import {
  AnimationClip,
  BlueprintOverlaySettings,
  CameraBookmark,
  CameraPath,
  DEFAULT_WORKSPACE_MODULES,
  DirectorProject,
  PaletteColor,
  RenderSettings,
  SavedProjectMeta,
  SceneNode,
  TurntableExportConfig,
  UnitScalePreset,
  VoxelParticleEmitter,
  WorkspaceModules,
} from '../types/voxel';
import { StudioDialog, StudioDialogState } from './StudioDialog';
import { importVoxEditFiles } from '../utils/voxEditImporter';
import {
  LoadedGltfStageAsset,
  collectFilesFromDataTransfer,
  inspectGltfFileBundle,
  loadGltfAssetFromFiles,
  pickLocalFolder,
} from '../utils/gltfStageLoader';
import {
  computeSceneVoxelSpan,
  formatMetricDimensions,
  getUnitScaleConfig,
} from '../utils/units';
import {
  downloadFile,
  exportToGlb,
  exportToGltfJson,
  exportToObj,
  exportToQb,
  exportToStl,
  exportToVoxbench,
  exportToVoxFile,
  importFromVoxbench,
  importHeightmapToVoxelNode,
  importMeshToVoxelNode,
  importPngToVoxelNode,
  parseQbFile,
  parseVoxFile,
  VoxbenchStudioExtras,
} from '../utils/voxFormat';
import {
  deleteLibraryProject,
  listLibraryProjects,
  loadLibraryProject,
  saveLibraryProject,
} from '../utils/storage';
import {
  createAnimalTemplatePreset,
  createEmptyModel,
  createHumanTemplatePreset,
  createLighthouseHarborPreset,
  createMechHangarPreset,
  createModularHovercraftPreset,
} from '../utils/presets';

interface ModalsProps {
  activeModal: 'new' | 'presets' | 'export' | 'import' | 'library' | 'support' | null;
  onClose: () => void;
  nodes: SceneNode[];
  activeNodeId: string;
  palette: PaletteColor[];
  clips: AnimationClip[];
  activeClipId: string;
  cameraPath?: CameraPath;
  cameraBookmarks?: CameraBookmark[];
  director?: DirectorProject;
  renderSettings?: RenderSettings;
  turntableConfig?: TurntableExportConfig;
  blueprints?: BlueprintOverlaySettings;
  particleEmitters?: VoxelParticleEmitter[];
  unitScale?: UnitScalePreset;
  projectName?: string;
  onLoadProject: (
    newNodes: SceneNode[],
    newPalette: PaletteColor[],
    name: string,
    newClips?: AnimationClip[],
    newActiveClipId?: string,
    newCameraPath?: CameraPath,
    newDirector?: DirectorProject,
    newCameraBookmarks?: CameraBookmark[],
    newStudioExtras?: VoxbenchStudioExtras
  ) => void;
  defaultImportMode?: 'replace' | 'append';
  onAppendToScene?: (
    incomingNodes: SceneNode[],
    incomingPalette: PaletteColor[],
    assetName: string
  ) => void;
  onCaptureSnapshot: (transparent: boolean) => void;
  onCaptureThumbnail?: () => string | null;
  onExportSpriteSheet?: (directions: 4 | 8) => void;
  onLoadNativeGltfStage?: (asset: LoadedGltfStageAsset, enterShowcase?: boolean) => void;
  workspaceModules?: WorkspaceModules;
}

type DirectoryPickerHandle = {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<DirectoryPickerHandle | FilePickerHandle>;
};

type FilePickerHandle = {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
};

export const Modals: React.FC<ModalsProps> = ({
  activeModal,
  onClose,
  nodes,
  activeNodeId,
  palette,
  clips,
  activeClipId,
  cameraPath,
  cameraBookmarks,
  director,
  renderSettings,
  turntableConfig,
  blueprints,
  particleEmitters,
  unitScale = 'none',
  projectName = 'Untitled Project',
  onLoadProject,
  defaultImportMode = 'replace',
  onAppendToScene,
  onCaptureSnapshot,
  onCaptureThumbnail,
  onExportSpriteSheet,
  onLoadNativeGltfStage,
  workspaceModules = DEFAULT_WORKSPACE_MODULES,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const voxEditFolderInputRef = useRef<HTMLInputElement>(null);
  const voxEditFilesInputRef = useRef<HTMLInputElement>(null);
  const pngInputRef = useRef<HTMLInputElement>(null);
  const heightmapInputRef = useRef<HTMLInputElement>(null);
  const meshInputRef = useRef<HTMLInputElement>(null);
  const gltfFolderInputRef = useRef<HTMLInputElement>(null);
  const [dialog, setDialog] = useState<StudioDialogState | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [voxEditDragOver, setVoxEditDragOver] = useState<boolean>(false);
  const [gltfDragOver, setGltfDragOver] = useState<boolean>(false);
  const [gltfImportTarget, setGltfImportTarget] = useState<'stage' | 'voxelize'>('stage');
  const [pngMaxRes, setPngMaxRes] = useState<number>(32);
  const [pngDepth, setPngDepth] = useState<number>(2);
  const [heightmapRes, setHeightmapRes] = useState<number>(48);
  const [heightmapMaxH, setHeightmapMaxH] = useState<number>(24);
  const [meshVoxRes, setMeshVoxRes] = useState<number>(48);
  const [glbUsePaletteAtlas, setGlbUsePaletteAtlas] = useState<boolean>(true);
  const [glbBakeAo, setGlbBakeAo] = useState<boolean>(true);
  const [libraryItems, setLibraryItems] = useState<SavedProjectMeta[]>([]);
  const [librarySaveName, setLibrarySaveName] = useState<string>(projectName);
  const [sceneLoadMode, setSceneLoadMode] = useState<'replace' | 'append'>(defaultImportMode);
  const [showCustomNewSize, setShowCustomNewSize] = useState<boolean>(false);
  const [customNewX, setCustomNewX] = useState<number>(64);
  const [customNewY, setCustomNewY] = useState<number>(64);
  const [customNewZ, setCustomNewZ] = useState<number>(64);
  const editorScaleConfig = getUnitScaleConfig(unitScale);
  const [exportVoxelsPerMeter, setExportVoxelsPerMeter] = useState<number>(
    editorScaleConfig.voxelsPerMeter ?? 16
  );

  useEffect(() => {
    if (activeModal === 'new') {
      setShowCustomNewSize(false);
    }
    if (activeModal === 'export') {
      setExportVoxelsPerMeter(editorScaleConfig.voxelsPerMeter ?? 16);
    }
    if (activeModal === 'library') {
      setLibrarySaveName(projectName || nodes[0]?.name || 'Untitled Project');
      listLibraryProjects()
        .then(setLibraryItems)
        .catch(() => setLibraryItems([]));
    }
    if (activeModal === 'import' || activeModal === 'presets' || activeModal === 'library') {
      setSceneLoadMode(defaultImportMode);
    }
    setDialog(null);
    setBusyMessage(null);
  }, [activeModal, defaultImportMode, editorScaleConfig.voxelsPerMeter, projectName]);

  const sceneSpan = useMemo(
    () => (activeModal === 'export' ? computeSceneVoxelSpan(nodes) : ([32, 32, 32] as [number, number, number])),
    [activeModal, nodes]
  );

  if (!activeModal) return null;

  const activeNode = nodes.find(n => n.id === activeNodeId) || nodes[0];

  const deliverLoadedAsset = (
    newNodes: SceneNode[],
    newPalette: PaletteColor[],
    name: string,
    newClips?: AnimationClip[],
    newActiveClipId?: string,
    newCameraPath?: CameraPath,
    newDirector?: DirectorProject,
    newCameraBookmarks?: CameraBookmark[],
    newStudioExtras?: VoxbenchStudioExtras
  ) => {
    if (sceneLoadMode === 'append' && onAppendToScene) {
      onAppendToScene(newNodes, newPalette, name);
    } else {
      onLoadProject(
        newNodes,
        newPalette,
        name,
        newClips,
        newActiveClipId,
        newCameraPath,
        newDirector,
        newCameraBookmarks,
        newStudioExtras
      );
    }
  };

  const renderLoadModeSwitch = () => {
    if (!onAppendToScene) return null;
    return (
      <div className="bg-[#121418] border border-[#2a2e36] p-1.5 flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold px-1">
          Target
        </span>
        <div className="grid grid-cols-2 border border-[#2a2e36] text-[10px] flex-1 max-w-[280px]">
          <button
            type="button"
            onClick={() => setSceneLoadMode('replace')}
            className={`py-1 px-2 border-r border-[#2a2e36] transition ${
              sceneLoadMode === 'replace'
                ? 'bg-[#253244] text-white font-semibold'
                : 'bg-[#0e1014] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Replace Scene
          </button>
          <button
            type="button"
            onClick={() => setSceneLoadMode('append')}
            className={`py-1 px-2 transition ${
              sceneLoadMode === 'append'
                ? 'bg-[#1a332a] text-emerald-200 font-semibold'
                : 'bg-[#0e1014] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Add Into Scene (Kitbash)
          </button>
        </div>
      </div>
    );
  };

  const openErrorDialog = (title: string, message: string, detail?: string) => {
    setDialog({
      tone: 'error',
      title,
      message,
      detail,
      dismissLabel: 'Got It',
    });
  };

  const openMissingVxmDialog = (fileName?: string, detail?: string) => {
    setDialog({
      tone: 'warning',
      title: 'Linked Voxel Parts Required (.vxr)',
      message: fileName
        ? `"${fileName}" only describes the rig skeleton and animations. Its 3D voxel geometry lives in companion .vxm files inside the same folder.`
        : 'A .vxr rig only stores the bone hierarchy and animation references. Browsers cannot automatically read neighboring .vxm files unless you provide the whole folder or a .zip archive.',
      detail:
        detail ||
        'Choose the entire VoxEdit asset folder (or select all .vxr + .vxm + .vxa files together, or a .zip archive).',
      actions: [
        {
          label: 'Select Files / .zip',
          variant: 'secondary',
          icon: 'upload',
          onClick: () => {
            setDialog(null);
            voxEditFilesInputRef.current?.click();
          },
        },
        {
          label: 'Open Asset Folder',
          variant: 'primary',
          icon: 'folder',
          onClick: () => {
            setDialog(null);
            void handleOpenVoxEditFolder();
          },
        },
      ],
      dismissLabel: 'Close',
    });
  };

  const runVoxEditImport = async (files: File[]) => {
    if (!files || files.length === 0) return;
    setDialog(null);
    setBusyMessage('Importing Sandbox VoxEdit asset (.vxr / .vxm / .vxa)...');
    try {
      const result = await importVoxEditFiles(files);
      deliverLoadedAsset(
        result.nodes,
        result.palette,
        result.name,
        result.clips.length > 0 ? result.clips : undefined,
        result.activeClipId
      );
      onClose();
    } catch (err) {
      const rawMsg = (err as Error).message || 'Unknown error while reading VoxEdit files.';
      const lower = rawMsg.toLowerCase();
      if (lower.includes('.vxm') || lower.includes('no voxel') || lower.includes('only a .vxr')) {
        openMissingVxmDialog(undefined, rawMsg);
      } else {
        openErrorDialog('VoxEdit Import Failed', rawMsg);
      }
    } finally {
      setBusyMessage(null);
    }
  };

  const previewAndImportVoxEditFiles = (files: File[], folderLabel?: string) => {
    if (!files || files.length === 0) return;

    // Immediate helpful guidance when a single standalone .vxr is chosen
    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.vxr')) {
      openMissingVxmDialog(files[0].name);
      return;
    }

    // Single .zip or .vxm imports immediately without extra friction
    if (files.length === 1) {
      void runVoxEditImport(files);
      return;
    }

    let vxrCount = 0;
    let vxmCount = 0;
    let vxaCount = 0;
    let zipCount = 0;
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (lower.endsWith('.vxr')) vxrCount++;
      else if (lower.endsWith('.vxm')) vxmCount++;
      else if (lower.endsWith('.vxa')) vxaCount++;
      else if (lower.endsWith('.zip')) zipCount++;
    }

    if (vxrCount === 0 && vxmCount === 0 && zipCount === 0) {
      openErrorDialog(
        'No VoxEdit Asset Files Found',
        'The selected folder does not contain any .vxr, .vxm, or .zip voxel files.',
        `Scanned ${files.length} files.`
      );
      return;
    }

    if (vxrCount > 0 && vxmCount === 0 && zipCount === 0) {
      openMissingVxmDialog(
        files.find(f => f.name.toLowerCase().endsWith('.vxr'))?.name,
        `Found ${vxrCount} rig file(s) (.vxr), but 0 voxel part files (.vxm).`
      );
      return;
    }

    const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const resolvedFolder =
      folderLabel || (firstRel.includes('/') ? firstRel.split('/')[0] : '') || 'VoxEdit Asset';

    const stats: { label: string; value: string }[] = [];
    if (vxrCount > 0) stats.push({ label: 'Rig (.vxr)', value: String(vxrCount) });
    if (vxmCount > 0) stats.push({ label: 'Parts (.vxm)', value: String(vxmCount) });
    if (vxaCount > 0) stats.push({ label: 'Clips (.vxa)', value: String(vxaCount) });
    if (zipCount > 0) stats.push({ label: 'Archives (.zip)', value: String(zipCount) });
    stats.push({ label: 'Total Files', value: String(files.length) });

    setDialog({
      tone: 'confirm-folder',
      title: `Import "${resolvedFolder}"`,
      message: 'Files are read locally inside your browser — nothing is uploaded to any server.',
      stats,
      dismissLabel: 'Cancel',
      actions: [
        {
          label: 'Import Asset',
          variant: 'primary',
          icon: 'folder',
          onClick: () => {
            setDialog(null);
            void runVoxEditImport(files);
          },
        },
      ],
    });
  };

  const handleOpenVoxEditFolder = async () => {
    const pickerWin = window as Window & {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryPickerHandle>;
    };

    if (typeof pickerWin.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await pickerWin.showDirectoryPicker({ mode: 'read' });
        setBusyMessage(`Scanning folder "${dirHandle.name}"...`);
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
                  // non-configurable in some runtimes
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
        setBusyMessage(null);
        previewAndImportVoxEditFiles(collected, dirHandle.name);
        return;
      } catch (err) {
        setBusyMessage(null);
        const errName = (err as DOMException)?.name || '';
        if (errName === 'AbortError') {
          return; // user cancelled picker cleanly
        }
        // Cross-origin iframe SecurityError or unsupported environment: show native studio fallback dialog
        setDialog({
          tone: 'info',
          title: 'Direct Folder Access Restricted Here',
          message:
            'Your browser blocked native folder access inside this frame. Drag & drop the entire VoxEdit folder straight onto the drop zone to import without any browser upload banner.',
          detail:
            'You can also import a .zip archive, select multiple files at once, or fall back to the standard browser folder picker.',
          dismissLabel: 'Close',
          actions: [
            {
              label: 'Select Files / .zip',
              variant: 'secondary',
              icon: 'upload',
              onClick: () => {
                setDialog(null);
                voxEditFilesInputRef.current?.click();
              },
            },
            {
              label: 'Use Browser Folder Picker',
              variant: 'primary',
              icon: 'folder',
              onClick: () => {
                setDialog(null);
                voxEditFolderInputRef.current?.click();
              },
            },
          ],
        });
        return;
      }
    }

    // Browsers without showDirectoryPicker (Firefox / Safari): explain clean Drag & Drop + offer legacy folder picker
    setDialog({
      tone: 'info',
      title: 'Open VoxEdit Asset Folder',
      message:
        'For the cleanest experience without a browser confirmation bar, drag & drop your asset folder directly onto the VoxEdit drop zone.',
      detail: 'Or continue with your browser folder picker below.',
      dismissLabel: 'Cancel',
      actions: [
        {
          label: 'Use Browser Folder Picker',
          variant: 'primary',
          icon: 'folder',
          onClick: () => {
            setDialog(null);
            voxEditFolderInputRef.current?.click();
          },
        },
      ],
    });
  };

  const handleVoxEditInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;
    previewAndImportVoxEditFiles(fileList);
  };

  const handleVoxEditDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setVoxEditDragOver(false);

    const collected: File[] = [];
    let droppedRootName: string | undefined;
    const items = e.dataTransfer.items;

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

    const traverseEntry = async (entry: FsEntry): Promise<void> => {
      if (entry.isFile && entry.file) {
        await new Promise<void>((resolve) => {
          entry.file!(
            (f) => {
              // Preserve folder hierarchy for path matching
              const rel = entry.fullPath.replace(/^\/+/, '');
              if (rel && !(f as File & { webkitRelativePath?: string }).webkitRelativePath) {
                try {
                  Object.defineProperty(f, 'webkitRelativePath', { value: rel });
                } catch {
                  // ignore non-configurable property
                }
              }
              collected.push(f);
              resolve();
            },
            () => resolve()
          );
        });
      } else if (entry.isDirectory && entry.createReader) {
        if (!droppedRootName && entry.name) {
          droppedRootName = entry.name;
        }
        const reader = entry.createReader();
        while (true) {
          const batch = await new Promise<FsEntry[]>((resolve) => {
            reader.readEntries(
              (entries) => resolve(entries),
              () => resolve([])
            );
          });
          if (!batch || batch.length === 0) break;
          for (const child of batch) {
            await traverseEntry(child);
          }
        }
      }
    };

    if (items && items.length > 0) {
      const entries: FsEntry[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i] as DataTransferItem & { webkitGetAsEntry?: () => FsEntry | null };
        const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
        if (entry) {
          entries.push(entry);
        } else {
          const f = item.getAsFile();
          if (f) collected.push(f);
        }
      }
      for (const entry of entries) {
        await traverseEntry(entry);
      }
    } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      collected.push(...Array.from(e.dataTransfer.files));
    }

    if (collected.length > 0) {
      previewAndImportVoxEditFiles(collected, droppedRootName);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const allFiles = e.target.files ? Array.from(e.target.files) : [];
    const file = allFiles[0];
    if (!file) return;
    setDialog(null);

    const hasVoxEdit = allFiles.some((f) => {
      const n = f.name.toLowerCase();
      return n.endsWith('.vxr') || n.endsWith('.vxm') || n.endsWith('.vxa') || n.endsWith('.zip');
    });
    if (hasVoxEdit) {
      e.target.value = '';
      previewAndImportVoxEditFiles(allFiles);
      return;
    }

    const reader = new FileReader();
    const filename = file.name.toLowerCase();

    if (filename.endsWith('.vox')) {
      reader.onload = (evt) => {
        try {
          const buffer = evt.target?.result as ArrayBuffer;
          const { nodes: importedNodes, palette: importedPal } = parseVoxFile(
            buffer,
            file.name.replace(/\.[^/.]+$/, '')
          );
          if (!importedNodes || importedNodes.length === 0) {
            throw new Error('No voxel models found in this .vox file.');
          }
          deliverLoadedAsset(importedNodes, importedPal, file.name.replace(/\.[^/.]+$/, ''));
          onClose();
        } catch (err) {
          openErrorDialog('Could Not Open .vox File', (err as Error).message);
        }
      };
      reader.readAsArrayBuffer(file);
    } else if (filename.endsWith('.qb')) {
      reader.onload = (evt) => {
        try {
          const buffer = evt.target?.result as ArrayBuffer;
          const { nodes: importedNodes, palette: importedPal } = parseQbFile(
            buffer,
            file.name.replace(/\.[^/.]+$/, '')
          );
          if (!importedNodes || importedNodes.length === 0) {
            throw new Error('No voxel matrices found in this .qb file.');
          }
          deliverLoadedAsset(importedNodes, importedPal, file.name.replace(/\.[^/.]+$/, ''));
          onClose();
        } catch (err) {
          openErrorDialog('Could Not Open Qubicle .qb File', (err as Error).message);
        }
      };
      reader.readAsArrayBuffer(file);
    } else if (filename.endsWith('.vxbn') || filename.endsWith('.voxbench') || filename.endsWith('.json')) {
      reader.onload = (evt) => {
        try {
          const text = evt.target?.result as string;
          const {
            nodes: loadedNodes,
            palette: loadedPal,
            name,
            clips: loadedClips,
            activeClipId: loadedClipId,
            cameraPath: loadedCameraPath,
            director: loadedDirector,
            cameraBookmarks: loadedCameraBookmarks,
            renderSettings: loadedRenderSettings,
            turntableConfig: loadedTurntableConfig,
            blueprints: loadedBlueprints,
            particleEmitters: loadedParticleEmitters,
          } = importFromVoxbench(text);
          if (!loadedNodes || loadedNodes.length === 0) {
            throw new Error('No scene nodes found in this project file.');
          }
          deliverLoadedAsset(
            loadedNodes,
            loadedPal,
            name,
            loadedClips,
            loadedClipId,
            loadedCameraPath,
            loadedDirector,
            loadedCameraBookmarks,
            {
              renderSettings: loadedRenderSettings,
              turntableConfig: loadedTurntableConfig,
              blueprints: loadedBlueprints,
              particleEmitters: loadedParticleEmitters,
            }
          );
          onClose();
        } catch (err) {
          openErrorDialog('Could Not Open Project File', (err as Error).message);
        }
      };
      reader.readAsText(file);
    } else {
      openErrorDialog(
        'Unsupported File Format',
        `"${file.name}" is not a supported voxel scene format.`,
        'Supported formats: .vxbn, .vox, .qb, .vxr + .vxm, .zip, .voxbench, or .json.'
      );
    }
  };

  const handlePngSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDialog(null);
    setBusyMessage('Converting PNG sprite...');
    try {
      const { nodes: spriteNodes, palette: spritePal, name } = await importPngToVoxelNode(
        file,
        pngMaxRes,
        pngDepth
      );
      deliverLoadedAsset(spriteNodes, spritePal, name);
      onClose();
    } catch (err) {
      openErrorDialog('PNG Sprite Conversion Failed', (err as Error).message);
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const handleHeightmapSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDialog(null);
    setBusyMessage('Generating voxel terrain from heightmap...');
    try {
      const { nodes: terrainNodes, palette: terrainPal, name } = await importHeightmapToVoxelNode(
        file,
        heightmapRes,
        heightmapMaxH
      );
      deliverLoadedAsset(terrainNodes, terrainPal, name);
      onClose();
    } catch (err) {
      openErrorDialog('Heightmap Conversion Failed', (err as Error).message);
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const processMeshOrGltfFiles = async (
    files: File[],
    targetMode: 'stage' | 'voxelize'
  ) => {
    if (!files || files.length === 0) return;
    setDialog(null);

    if (targetMode === 'stage' && onLoadNativeGltfStage) {
      setBusyMessage('Loading native glTF / GLB model onto Showcase Stage...');
      try {
        const asset = await loadGltfAssetFromFiles(files);
        onLoadNativeGltfStage(asset, true);
        onClose();
      } catch (err) {
        openErrorDialog(
          'Native glTF Stage Load Failed',
          (err as Error).message || 'Could not load glTF/GLB asset.'
        );
      } finally {
        setBusyMessage(null);
      }
      return;
    }

    setBusyMessage(`Voxelizing 3D mesh at ${meshVoxRes}³...`);
    try {
      const payload: File | File[] = files.length === 1 ? files[0] : files;
      const { nodes: meshNodes, palette: meshPal, name } = await importMeshToVoxelNode(
        payload,
        meshVoxRes
      );
      deliverLoadedAsset(meshNodes, meshPal, name);
      onClose();
    } catch (err) {
      openErrorDialog('3D Mesh Voxelization Failed', (err as Error).message);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleOpenGltfFolder = async () => {
    setDialog(null);
    const res = await pickLocalFolder();
    if (res.status === 'ok') {
      const stats = inspectGltfFileBundle(res.files);
      if (stats.gltfCount === 0 && stats.glbCount === 0 && stats.zipCount === 0) {
        openErrorDialog(
          'No glTF / GLB Model Found',
          `Folder "${res.folderName}" contains ${stats.totalCount} file(s), but no .gltf, .glb, or .zip archive was found.`
        );
        return;
      }
      setDialog({
        tone: 'confirm-folder',
        title: `Load "${res.folderName}"`,
        message:
          gltfImportTarget === 'stage'
            ? 'Ready to load this glTF bundle natively (unvoxelized PBR + textures + animations) onto the Studio Showcase Stage.'
            : `Ready to voxelize this glTF bundle at ${meshVoxRes}³ resolution.`,
        stats: [
          ...(stats.gltfCount > 0 ? [{ label: '.gltf Scene', value: String(stats.gltfCount) }] : []),
          ...(stats.glbCount > 0 ? [{ label: '.glb Binary', value: String(stats.glbCount) }] : []),
          ...(stats.binCount > 0 ? [{ label: '.bin Geometry', value: String(stats.binCount) }] : []),
          ...(stats.textureCount > 0 ? [{ label: 'Textures', value: String(stats.textureCount) }] : []),
        ],
        actions: [
          {
            label: gltfImportTarget === 'stage' ? 'Open on Showcase Stage' : `Voxelize (${meshVoxRes}³)`,
            variant: 'primary',
            onClick: () => {
              setDialog(null);
              void processMeshOrGltfFiles(res.files, gltfImportTarget);
            },
          },
          {
            label: 'Cancel',
            variant: 'secondary',
            onClick: () => setDialog(null),
          },
        ],
      });
    } else if (res.status === 'restricted') {
      setDialog({
        tone: 'info',
        title: 'Drag & Drop glTF Folder',
        message:
          'Your browser blocked native folder access inside this frame. Drag & drop the entire .gltf folder straight onto the drop zone below, or select a .zip / multiple files.',
        actions: [
          {
            label: 'Select Files / .zip',
            variant: 'primary',
            onClick: () => {
              setDialog(null);
              meshInputRef.current?.click();
            },
          },
          {
            label: 'Use Browser Folder Picker',
            variant: 'secondary',
            onClick: () => {
              setDialog(null);
              gltfFolderInputRef.current?.click();
            },
          },
        ],
      });
    } else if (res.status === 'unsupported') {
      gltfFolderInputRef.current?.click();
    }
  };

  const handleMeshSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    const isObjOrStl = files.length === 1 && /\.(obj|stl)$/i.test(files[0].name);
    await processMeshOrGltfFiles(files, isObjOrStl ? 'voxelize' : gltfImportTarget);
  };

  const handleGltfFolderDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setGltfDragOver(false);
    const { files } = await collectFilesFromDataTransfer(e.dataTransfer);
    if (files.length === 0) return;
    const isObjOrStl = files.length === 1 && /\.(obj|stl)$/i.test(files[0].name);
    await processMeshOrGltfFiles(files, isObjOrStl ? 'voxelize' : gltfImportTarget);
  };

  const handleSaveToLibrary = async () => {
    setDialog(null);
    const cleanName = librarySaveName.trim() || 'Untitled Project';
    try {
      let voxelCount = 0;
      for (const n of nodes) {
        if (n.isController) continue;
        for (let i = 0; i < n.voxels.length; i++) {
          if (n.voxels[i] !== 0) voxelCount++;
        }
      }
      const payload = exportToVoxbench(
        nodes,
        palette,
        { name: cleanName },
        clips,
        activeClipId,
        cameraPath,
        director,
        cameraBookmarks,
        { renderSettings, turntableConfig, blueprints, particleEmitters }
      );
      const thumbnail = onCaptureThumbnail ? onCaptureThumbnail() : null;
      await saveLibraryProject({
        id: `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        voxelCount,
        thumbnail,
        json: payload,
      });
      const updated = await listLibraryProjects();
      setLibraryItems(updated);
    } catch (err) {
      openErrorDialog('Could Not Save Project', (err as Error).message);
    }
  };

  const handleLoadFromLibrary = async (id: string) => {
    setDialog(null);
    try {
      const record = await loadLibraryProject(id);
      if (!record) {
        openErrorDialog('Project Not Found', 'This saved project could not be located in local browser storage.');
        return;
      }
      const {
        nodes: loadedNodes,
        palette: loadedPal,
        name,
        clips: loadedClips,
        activeClipId: loadedClipId,
        cameraPath: loadedCameraPath,
        director: loadedDirector,
        cameraBookmarks: loadedCameraBookmarks,
        renderSettings: loadedRenderSettings,
        turntableConfig: loadedTurntableConfig,
        blueprints: loadedBlueprints,
        particleEmitters: loadedParticleEmitters,
      } = importFromVoxbench(record.json);
      deliverLoadedAsset(
        loadedNodes,
        loadedPal,
        name || record.name,
        loadedClips,
        loadedClipId,
        loadedCameraPath,
        loadedDirector,
        loadedCameraBookmarks,
        {
          renderSettings: loadedRenderSettings,
          turntableConfig: loadedTurntableConfig,
          blueprints: loadedBlueprints,
          particleEmitters: loadedParticleEmitters,
        }
      );
      onClose();
    } catch (err) {
      openErrorDialog('Could Not Load Project', (err as Error).message);
    }
  };

  const handleDeleteFromLibrary = async (id: string) => {
    try {
      await deleteLibraryProject(id);
      setLibraryItems(prev => prev.filter(item => item.id !== id));
    } catch (err) {
      openErrorDialog('Could Not Delete Project', (err as Error).message);
    }
  };

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 select-none p-4">
      <div className="w-full max-w-lg bg-[#181a1f] border border-[#2a2e36] overflow-hidden flex flex-col text-zinc-200">
        {busyMessage && (
          <div className="bg-[#162334] border-b border-[#3b5272] text-sky-200 px-4 py-2 text-xs font-mono">
            {busyMessage}
          </div>
        )}

        <div className="h-10 px-4 border-b border-[#2a2e36] flex items-center justify-between bg-[#14161a]">
          <span className="font-semibold text-xs text-zinc-100 uppercase tracking-wider">
            {activeModal === 'new' && 'New Scene'}
            {activeModal === 'presets' && 'Templates & Examples'}
            {activeModal === 'export' && 'Export Scene'}
            {activeModal === 'import' && 'Open & Import'}
            {activeModal === 'library' && 'Local Project Library'}
            {activeModal === 'support' && 'Support VoxelBench'}
          </span>
          <button
            onClick={onClose}
            className="p-1 text-zinc-500 hover:text-zinc-200 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          {activeModal === 'new' && (() => {
            const vpm = editorScaleConfig.voxelsPerMeter;
            const clampAxis = (v: number) => Math.max(4, Math.min(256, Math.round(Number.isFinite(v) ? v : 32)));
            const customSize: [number, number, number] = [
              clampAxis(customNewX),
              clampAxis(customNewY),
              clampAxis(customNewZ),
            ];
            const createCustomScene = () => {
              const { nodes: newNodes, palette: newPal, clips: newClips } = createEmptyModel(customSize);
              onLoadProject(newNodes, newPal, 'Untitled Project', newClips);
              onClose();
            };

            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Select initial voxel grid dimensions:</span>
                  {vpm && (
                    <span className="font-mono text-[10px] text-[#4da3ff] bg-[#121418] border border-[#2a2e36] px-1.5 py-0.5">
                      {editorScaleConfig.shortLabel}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { size: [16, 16, 16] as [number, number, number], label: '16³', desc: 'Prop' },
                    { size: [32, 32, 32] as [number, number, number], label: '32³', desc: 'Standard' },
                    { size: [64, 64, 64] as [number, number, number], label: '64³', desc: 'Large' },
                    { size: [128, 128, 128] as [number, number, number], label: '128³', desc: 'Giant' },
                    { size: [256, 256, 256] as [number, number, number], label: '256³', desc: 'Landmark' },
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        const { nodes: newNodes, palette: newPal, clips: newClips } = createEmptyModel(item.size);
                        onLoadProject(newNodes, newPal, 'Untitled Project', newClips);
                        onClose();
                      }}
                      className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-0.5"
                    >
                      <span className="font-mono font-semibold text-xs text-zinc-100">{item.label}</span>
                      {vpm && (
                        <span className="font-mono text-[10px] text-[#4da3ff]">
                          {formatMetricDimensions(item.size, vpm)}
                        </span>
                      )}
                      <span className="text-[10px] text-zinc-500">{item.desc}</span>
                    </button>
                  ))}

                  {/* 6th Tile: Custom X × Y × Z Dimensions */}
                  <button
                    type="button"
                    onClick={() => setShowCustomNewSize(prev => !prev)}
                    className={`p-3 border text-left transition flex flex-col space-y-0.5 ${
                      showCustomNewSize
                        ? 'bg-[#1c2838] border-[#4da3ff] text-white'
                        : 'bg-[#121418] border-[#2a2e36] hover:border-[#4da3ff]'
                    }`}
                  >
                    <span className="font-mono font-semibold text-xs text-zinc-100">X × Y × Z</span>
                    {vpm && (
                      <span className="font-mono text-[10px] text-[#4da3ff]">
                        {formatMetricDimensions(customSize, vpm)}
                      </span>
                    )}
                    <span className="text-[10px] text-zinc-400">Custom Size</span>
                  </button>
                </div>

                {showCustomNewSize && (
                  <div className="p-3 bg-[#121418] border border-[#3b5272] space-y-2.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="uppercase tracking-wider font-semibold text-zinc-300">
                        Custom Grid (4 – 256 per axis)
                      </span>
                      <span className="font-mono text-[#4da3ff]">
                        {customSize[0]}×{customSize[1]}×{customSize[2]} vx
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { axis: 'X (Width)', value: customNewX, setter: setCustomNewX, color: 'text-red-400' },
                        { axis: 'Y (Height)', value: customNewY, setter: setCustomNewY, color: 'text-emerald-400' },
                        { axis: 'Z (Depth)', value: customNewZ, setter: setCustomNewZ, color: 'text-sky-400' },
                      ] as const).map(field => (
                        <label key={field.axis} className="space-y-1 block">
                          <span className={`text-[10px] font-mono font-semibold ${field.color}`}>
                            {field.axis}
                          </span>
                          <input
                            type="number"
                            min={4}
                            max={256}
                            step={1}
                            value={field.value}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              field.setter(Number.isFinite(parsed) ? parsed : 4);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') createCustomScene();
                            }}
                            className="w-full bg-[#0e1014] border border-[#2a2e36] focus:border-[#4da3ff] px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                          />
                        </label>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={createCustomScene}
                      className="w-full py-1.5 px-3 bg-[#253244] hover:bg-[#2d3d52] border border-[#4da3ff]/70 text-xs font-medium text-white transition"
                    >
                      Create {customSize[0]}×{customSize[1]}×{customSize[2]} Scene
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {activeModal === 'presets' && (
            <div className="space-y-3">
              {renderLoadModeSwitch()}
              {/* Rig Templates (Starter Rigs) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Rig Templates
                  </span>
                  <span className="text-[10px] font-mono text-[#4da3ff]">
                    6 Animations Included
                  </span>
                </div>

                <button
                  onClick={() => {
                    const { nodes: newNodes, palette: newPal, clips: newClips } = createHumanTemplatePreset();
                    deliverLoadedAsset(newNodes, newPal, 'Human Template', newClips);
                    onClose();
                  }}
                  className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
                >
                  <div className="p-2 bg-[#1f2229] text-[#4da3ff] border border-[#2a2e36]">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-zinc-100">Human Template</span>
                      <span className="font-mono text-[9px] text-zinc-500">12 Parts · Articulated Rig</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Armored Scout humanoid base rig (hips, torso &amp; backpack, clean helmet, 2-part arms &amp; legs) ready to sculpt &amp; paint.
                    </p>
                    <div className="mt-1.5 font-mono text-[9px] text-[#4da3ff]">
                      Idle · Walk · Run · Attack · Hit · Death
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    const { nodes: newNodes, palette: newPal, clips: newClips } = createAnimalTemplatePreset();
                    deliverLoadedAsset(newNodes, newPal, 'Animal Template', newClips);
                    onClose();
                  }}
                  className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
                >
                  <div className="p-2 bg-[#1f2229] text-zinc-200 border border-[#2a2e36]">
                    <PawPrint className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-zinc-100">Cyber-Hound Rig (Quadruped)</span>
                      <span className="font-mono text-[9px] text-[#4da3ff]">15 Parts · Armored K9 Rig</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      High-detail cybernetic K9 quadruped with layered carbon armor, glowing amber visor, blue dorsal reactors, hydraulic waist pistons, rotary servo drums &amp; toothed gear joints.
                    </p>
                    <div className="mt-1.5 font-mono text-[9px] text-[#4da3ff]">
                      Idle · Walk · Run · Attack · Hit · Death
                    </div>
                  </div>
                </button>
              </div>

              {/* Showcase Examples */}
              <div className="space-y-2 pt-2 border-t border-[#2a2e36]">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Examples (Path-Tracer Ready)
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    Multi-Part · PBR
                  </span>
                </div>

              <button
                onClick={() => {
                  const { nodes: newNodes, palette: newPal, clips: newClips } = createLighthouseHarborPreset();
                  deliverLoadedAsset(newNodes, newPal, 'Lighthouse Harbor Diorama', newClips);
                  onClose();
                }}
                className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
              >
                <div className="p-2 bg-[#1f2229] text-emerald-400 border border-[#2a2e36]">
                  <Mountain className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-zinc-100">Lighthouse Harbor Diorama</span>
                    <span className="font-mono text-[9px] text-[#4da3ff]">7 Parts · 256-Scale HD (224²)</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    4× micro-voxel detail: ashlar stone masonry, vaulted arches, timber cottages with slate shingles, 168-vx Fresnel lighthouse, 6-tone pines, lacy cove &amp; lapstrake boat.
                  </p>
                </div>
              </button>

              <button
                onClick={() => {
                  const { nodes: newNodes, palette: newPal, clips: newClips } = createMechHangarPreset();
                  deliverLoadedAsset(newNodes, newPal, 'Mech Hangar Bay', newClips);
                  onClose();
                }}
                className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
              >
                <div className="p-2 bg-[#1f2229] text-amber-400 border border-[#2a2e36]">
                  <Boxes className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-zinc-100">Mech Hangar Bay</span>
                    <span className="font-mono text-[9px] text-[#4da3ff]">10 Parts · 256-Scale HD (192²)</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    4× micro-voxel detail: bolted X-truss gantry, perforated catwalks, bridge crane hoist, caged floodlamp, workshop props &amp; rigged Vanguard Mech with glowing arc-reactor core.
                  </p>
                </div>
              </button>

              <button
                onClick={() => {
                  const { nodes: newNodes, palette: newPal, clips: newClips } = createModularHovercraftPreset();
                  deliverLoadedAsset(newNodes, newPal, 'Modular Scout Hovercraft', newClips);
                  onClose();
                }}
                className="w-full p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-start space-x-3"
              >
                <div className="p-2 bg-[#1f2229] text-sky-400 border border-[#2a2e36]">
                  <Plane className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-zinc-100">Modular Scout Hovercraft</span>
                    <span className="font-mono text-[9px] text-[#4da3ff]">9 Parts · 256-Scale HD (Exploded)</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    4× micro-voxel sci-fi dropship: refractive tinted canopy, twin 12-blade turbines, detachable side cowlings, emerald reactor bay, VTOL plumes, dual gyro rings &amp; hydraulic skids.
                  </p>
                </div>
              </button>
              </div>
            </div>
          )}

          {activeModal === 'export' && (
            <div className="space-y-3">
              {/* Unity / Godot Mesh Export Scale (Baked to glTF/OBJ meters at Scale 1,1,1) */}
              <div className="bg-[#121418] border border-[#2a2e36] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1.5">
                    <Ruler className="w-3.5 h-3.5 text-[#4da3ff]" />
                    <span>Mesh Export Scale (GLB / OBJ)</span>
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">1 Unit = 1.00 m</span>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {[
                    { vpm: 32, label: '32 vx/m', sub: 'VoxEdit' },
                    { vpm: 16, label: '16 vx/m', sub: 'Block' },
                    { vpm: 10, label: '10 vx/m', sub: 'Metric' },
                    { vpm: 1, label: '1 vx/m', sub: 'World' },
                  ].map(opt => (
                    <button
                      key={opt.vpm}
                      onClick={() => setExportVoxelsPerMeter(opt.vpm)}
                      className={`px-1.5 py-1 border text-center transition ${
                        Math.abs(exportVoxelsPerMeter - opt.vpm) < 0.01
                          ? 'bg-[#253244] border-[#4da3ff] text-white'
                          : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <div className="font-mono text-[10px] font-semibold">{opt.label}</div>
                      <div className="text-[9px] text-zinc-500">{opt.sub}</div>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#232730] text-[10px]">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-zinc-400">Custom:</span>
                    <div className="flex items-center bg-[#0e1014] border border-[#2a2e36] focus-within:border-[#4da3ff] px-1.5 py-0.5">
                      <input
                        type="number"
                        min={0.1}
                        max={256}
                        step={1}
                        value={exportVoxelsPerMeter}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v) && v > 0) {
                            setExportVoxelsPerMeter(Math.min(256, Math.max(0.1, v)));
                          }
                        }}
                        className="w-12 bg-transparent font-mono text-[10px] text-zinc-100 text-right outline-none"
                      />
                      <span className="font-mono text-[9px] text-zinc-500 ml-1">vx = 1m</span>
                    </div>
                  </div>
                  <div className="font-mono text-right">
                    <span className="text-zinc-500 mr-1">Export Size:</span>
                    <span className="text-[#4da3ff] font-semibold">
                      {formatMetricDimensions(sceneSpan, exportVoxelsPerMeter)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    const bytes = exportToVoxFile(nodes, palette);
                    downloadFile(`${(activeNode.name || 'voxelbench').toLowerCase().replace(/\s+/g, '_')}.vox`, bytes, 'application/octet-stream');
                    onClose();
                  }}
                  className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
                >
                  <div className="flex items-center space-x-1.5 text-[#4da3ff]">
                    <Box className="w-4 h-4" />
                    <span className="font-semibold text-xs text-zinc-100">MagicaVoxel (.vox)</span>
                  </div>
                  <p className="text-[11px] text-zinc-400">Standard binary VOX scene.</p>
                </button>

                <button
                  onClick={() => {
                    const objStr = exportToObj(activeNode, palette, exportVoxelsPerMeter);
                    downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.obj`, objStr, 'text/plain');
                    onClose();
                  }}
                  className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
                >
                  <div className="flex items-center space-x-1.5 text-emerald-400">
                    <FileCode className="w-4 h-4" />
                    <span className="font-semibold text-xs text-zinc-100">Wavefront (.obj)</span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Scaled mesh ({exportVoxelsPerMeter} vx = 1m).
                  </p>
                </button>

                <button
                  onClick={() => {
                    const jsonStr = exportToVoxbench(
                      nodes,
                      palette,
                      { name: activeNode.name },
                      clips,
                      activeClipId,
                      cameraPath,
                      director,
                      cameraBookmarks,
                      { renderSettings, turntableConfig, blueprints, particleEmitters }
                    );
                    downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.vxbn`, jsonStr, 'application/json');
                    onClose();
                  }}
                  className="col-span-2 p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-center justify-between gap-2"
                >
                  <div className="flex items-start space-x-2">
                    <FolderKanban className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-semibold text-xs text-zinc-100">VoxelBench Studio Archive (.vxbn)</div>
                      <p className="text-[11px] text-zinc-400">
                        Full project: rig, materials, clips, camera paths, lighting, logo, blueprints &amp; FX.
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-amber-400 shrink-0">v1.6</span>
                </button>

                {/* VE-3 & PRES-2: Animated glTF (.glb + self-contained .gltf JSON) Export */}
                <div className="col-span-2 bg-[#121418] border border-[#2a2e36] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-1.5 text-sky-400 min-w-0">
                      <Boxes className="w-4 h-4 shrink-0" />
                      <span className="font-semibold text-xs text-zinc-100 truncate">Animated glTF (.glb / .gltf)</span>
                    </div>
                    <div className="flex items-center space-x-1.5 shrink-0">
                      {clips.length > 0 && (
                        <span className="font-mono text-[9px] text-[#4da3ff] mr-0.5">
                          {clips.length} {clips.length === 1 ? 'Clip' : 'Clips'}
                        </span>
                      )}
                      <button
                        onClick={async () => {
                          try {
                            const glbBytes = await exportToGlb(nodes, palette, exportVoxelsPerMeter, clips, {
                              usePaletteAtlas: glbUsePaletteAtlas,
                              bakeAo: glbBakeAo,
                            });
                            downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.glb`, glbBytes, 'model/gltf-binary');
                            onClose();
                          } catch (err) {
                            console.error('Error exporting GLB:', err);
                            openErrorDialog('GLB Export Failed', (err as Error).message);
                          }
                        }}
                        className="px-2.5 py-1 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] text-[10px] font-semibold text-white transition"
                        title="Binary glTF 2.0 container (.glb)"
                      >
                        Export .glb
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            const gltfStr = await exportToGltfJson(nodes, palette, exportVoxelsPerMeter, clips, {
                              usePaletteAtlas: glbUsePaletteAtlas,
                              bakeAo: glbBakeAo,
                            });
                            downloadFile(`${activeNode.name.toLowerCase().replace(/\s+/g, '_')}.gltf`, gltfStr, 'model/gltf+json');
                            onClose();
                          } catch (err) {
                            console.error('Error exporting glTF:', err);
                            openErrorDialog('glTF Export Failed', (err as Error).message);
                          }
                        }}
                        className="px-2.5 py-1 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] font-semibold text-zinc-200 hover:text-white transition"
                        title="Self-contained JSON glTF 2.0 (.gltf) with embedded geometry, atlas & animations"
                      >
                        Export .gltf
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-300 pt-1 border-t border-[#232730]">
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={glbUsePaletteAtlas}
                        onChange={(e) => setGlbUsePaletteAtlas(e.target.checked)}
                        className="accent-[#4da3ff] w-3 h-3 cursor-pointer"
                      />
                      <span>256×1 Palette Atlas (UV)</span>
                    </label>
                    <label className="flex items-center space-x-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={glbBakeAo}
                        onChange={(e) => setGlbBakeAo(e.target.checked)}
                        className="accent-[#4da3ff] w-3 h-3 cursor-pointer"
                      />
                      <span>Bake Vertex AO</span>
                    </label>
                    <span className="font-mono text-[9px] text-zinc-500">
                      {formatMetricDimensions(sceneSpan, exportVoxelsPerMeter)}
                    </span>
                  </div>
                </div>

                {workspaceModules.qubicleAndPrint && (
                  <>
                    <button
                      onClick={() => {
                        const qbBytes = exportToQb(nodes, palette);
                        downloadFile(`${(activeNode.name || 'voxelbench').toLowerCase().replace(/\s+/g, '_')}.qb`, qbBytes, 'application/octet-stream');
                        onClose();
                      }}
                      className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
                    >
                      <div className="flex items-center space-x-1.5 text-cyan-400">
                        <Layers className="w-4 h-4" />
                        <span className="font-semibold text-xs text-zinc-100">Qubicle (.qb)</span>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Binary Qubicle matrices (multi-part RGBA).
                      </p>
                    </button>

                    <button
                      onClick={() => {
                        const stlBytes = exportToStl(nodes, palette, exportVoxelsPerMeter);
                        downloadFile(`${(activeNode.name || 'voxelbench').toLowerCase().replace(/\s+/g, '_')}.stl`, stlBytes, 'model/stl');
                        onClose();
                      }}
                      className="p-3 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex flex-col space-y-1"
                    >
                      <div className="flex items-center space-x-1.5 text-purple-400">
                        <Printer className="w-4 h-4" />
                        <span className="font-semibold text-xs text-zinc-100">3D Print (.stl)</span>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        Binary Z-up STL for slicers (1 unit = 1 mm).
                      </p>
                    </button>
                  </>
                )}

                <button
                  onClick={() => {
                    onCaptureSnapshot(false);
                    onClose();
                  }}
                  className="col-span-2 p-2.5 bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] text-left transition flex items-center justify-between"
                >
                  <div className="flex items-center space-x-2">
                    <Image className="w-4 h-4 text-zinc-300" />
                    <div>
                      <div className="font-semibold text-xs text-zinc-100">Render Snapshot (PNG)</div>
                      <p className="text-[10px] text-zinc-400">Current viewport camera capture.</p>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-[#4da3ff]">Capture</span>
                </button>

                {workspaceModules.qubicleAndPrint && onExportSpriteSheet && (
                  <div className="col-span-2 p-2.5 bg-[#121418] border border-[#2a2e36] flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2 min-w-0">
                      <Grid className="w-4 h-4 text-cyan-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-xs text-zinc-100">
                          Isometric Sprite Sheet (PNG)
                        </div>
                        <p className="text-[10px] text-zinc-400 truncate">
                          Auto-renders transparent multi-angle tiles for 2D/iso games.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-1.5 shrink-0">
                      <button
                        onClick={() => {
                          onExportSpriteSheet(4);
                          onClose();
                        }}
                        className="px-2 py-1 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] font-mono font-semibold text-zinc-200 hover:text-[#4da3ff] transition"
                      >
                        4-Way
                      </button>
                      <button
                        onClick={() => {
                          onExportSpriteSheet(8);
                          onClose();
                        }}
                        className="px-2 py-1 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[10px] font-mono font-semibold text-zinc-200 hover:text-[#4da3ff] transition"
                      >
                        8-Way
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeModal === 'import' && (
            <div className="space-y-4">
              {renderLoadModeSwitch()}
              <div className="space-y-2">
                <p className="text-xs text-zinc-400">
                  Open a <span className="text-zinc-200 font-mono">.vxbn</span>, <span className="text-zinc-200 font-mono">.vox</span>, or <span className="text-zinc-200 font-mono">.qb</span> (Qubicle) scene file:
                </p>

                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border border-dashed border-[#3c424e] hover:border-[#4da3ff] bg-[#121418] p-5 flex flex-col items-center justify-center cursor-pointer transition text-center space-y-1.5"
                >
                  <Upload className="w-5 h-5 text-zinc-400" />
                  <span className="text-xs font-medium text-zinc-200">
                    Click to browse Voxel files
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    {[
                      '.vxbn',
                      '.vox',
                      workspaceModules.qubicleAndPrint ? '.qb' : null,
                      workspaceModules.voxEditImport ? '.vxr · .vxm' : null,
                      '.json',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Sandbox VoxEdit Rig & Model Importer (.vxr + .vxm + .vxa / Folder / .zip) */}
              {workspaceModules.voxEditImport && (
              <div className="pt-3 border-t border-[#2a2e36] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1.5">
                    <Boxes className="w-3.5 h-3.5 text-[#4da3ff]" />
                    <span>Sandbox VoxEdit Asset (.vxr · .vxm · .vxa)</span>
                  </span>
                  <span className="font-mono text-[9px] text-[#4da3ff]">Rigs + Animations</span>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setVoxEditDragOver(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setVoxEditDragOver(false);
                  }}
                  onDrop={handleVoxEditDrop}
                  className={`border border-dashed p-3 text-center transition space-y-2 ${
                    voxEditDragOver
                      ? 'border-[#4da3ff] bg-[#1a2636]'
                      : 'border-[#333944] bg-[#121418]'
                  }`}
                >
                  <p className="text-[11px] text-zinc-300">
                    Drop an entire VoxEdit asset folder, <span className="font-mono text-zinc-100">.zip</span> archive, or <span className="font-mono text-zinc-100">.vxr + .vxm + .vxa</span> files here
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleOpenVoxEditFolder()}
                      className="py-1.5 px-2 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] text-[11px] font-medium text-white flex items-center justify-center space-x-1.5 transition cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#4da3ff]" />
                      <span>Open Asset Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => voxEditFilesInputRef.current?.click()}
                      className="py-1.5 px-2 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[11px] font-medium text-zinc-200 flex items-center justify-center space-x-1.5 transition cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#4da3ff]" />
                      <span>Select Files / .zip</span>
                    </button>
                  </div>
                  <p className="text-[10px] text-zinc-500">
                    For a .vxr rig, select the whole folder (or drop it directly here, or pick a .zip) so VoxelBench can load all linked .vxm parts.
                  </p>
                </div>

                <input
                  ref={voxEditFolderInputRef}
                  type="file"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                  onChange={handleVoxEditInputChange}
                  className="hidden"
                />
                <input
                  ref={voxEditFilesInputRef}
                  type="file"
                  multiple
                  onChange={handleVoxEditInputChange}
                  className="hidden"
                />
              </div>
              )}

              {/* BB-1: 3D Mesh-to-Voxel, Heightmap & 2D PNG Importers */}
              {workspaceModules.meshAndImageImport && (
              <>
              <div className="pt-3 border-t border-[#2a2e36] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1.5">
                    <FileBox className="w-3.5 h-3.5 text-emerald-400" />
                    <span>glTF / GLB Showcase Stage &amp; 3D Mesh Import</span>
                  </span>
                  <span className="font-mono text-[9px] text-zinc-500">Multi-File · .zip · .obj · .stl</span>
                </div>

                {/* Target Mode: Native Unvoxelized Showcase Stage vs Voxelize into Scene */}
                {onLoadNativeGltfStage && (
                  <div className="grid grid-cols-2 bg-[#121418] border border-[#2a2e36] text-[10px]">
                    <button
                      type="button"
                      onClick={() => setGltfImportTarget('stage')}
                      className={`py-1.5 px-2 border-r border-[#2a2e36] flex items-center justify-center space-x-1.5 transition ${
                        gltfImportTarget === 'stage'
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-[#4da3ff]" />
                      <span>Showcase Stage (Native PBR)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGltfImportTarget('voxelize')}
                      className={`py-1.5 px-2 flex items-center justify-center space-x-1.5 transition ${
                        gltfImportTarget === 'voxelize'
                          ? 'bg-[#253244] text-white font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Boxes className="w-3 h-3 text-emerald-400" />
                      <span>Voxelize into Scene</span>
                    </button>
                  </div>
                )}

                {gltfImportTarget === 'voxelize' && (
                  <div className="flex items-center justify-between gap-2 bg-[#121418] border border-[#2a2e36] p-2">
                    <span className="text-[10px] text-zinc-400 shrink-0">Voxel Grid Size</span>
                    <div className="grid grid-cols-4 gap-1 flex-1 max-w-[200px]">
                      {[32, 48, 64, 96].map(res => (
                        <button
                          key={res}
                          type="button"
                          onClick={() => setMeshVoxRes(res)}
                          className={`py-0.5 text-[10px] font-mono border transition ${
                            meshVoxRes === res
                              ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff] font-semibold'
                              : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {res}³
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setGltfDragOver(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setGltfDragOver(false);
                  }}
                  onDrop={handleGltfFolderDrop}
                  className={`p-2.5 border border-dashed text-center space-y-2 transition ${
                    gltfDragOver
                      ? 'bg-[#1a2636] border-[#4da3ff]'
                      : 'bg-[#121418] border-[#2f3540]'
                  }`}
                >
                  <p className="text-[10px] text-zinc-400 leading-snug">
                    {gltfImportTarget === 'stage' ? (
                      <>
                        Drop a <span className="font-mono text-zinc-100">.glb</span>, a full{' '}
                        <span className="font-mono text-zinc-100">.gltf + .bin + textures</span> folder, or{' '}
                        <span className="font-mono text-zinc-100">.zip</span> to light &amp; render natively on the Studio Stage.
                      </>
                    ) : (
                      <>
                        Drop a <span className="font-mono text-zinc-100">.gltf</span> folder,{' '}
                        <span className="font-mono text-zinc-100">.zip</span>,{' '}
                        <span className="font-mono text-zinc-100">.glb</span>,{' '}
                        <span className="font-mono text-zinc-100">.obj</span> or{' '}
                        <span className="font-mono text-zinc-100">.stl</span> to rasterize into voxels.
                      </>
                    )}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleOpenGltfFolder()}
                      className="py-1.5 px-2 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[11px] font-medium text-zinc-100 flex items-center justify-center space-x-1.5 transition"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#4da3ff]" />
                      <span>Open glTF Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => meshInputRef.current?.click()}
                      className="py-1.5 px-2 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-[11px] font-medium text-zinc-100 flex items-center justify-center space-x-1.5 transition"
                    >
                      <FileBox className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{gltfImportTarget === 'stage' ? 'Select .glb / .gltf / .zip' : 'Select Mesh / .zip'}</span>
                    </button>
                  </div>
                </div>

                <input
                  ref={meshInputRef}
                  type="file"
                  multiple
                  accept={
                    gltfImportTarget === 'stage'
                      ? '.glb,.gltf,.bin,.zip,.png,.jpg,.jpeg,.webp'
                      : '.glb,.gltf,.bin,.zip,.obj,.stl,.png,.jpg,.jpeg,.webp'
                  }
                  onChange={handleMeshSelect}
                  className="hidden"
                />
                <input
                  ref={gltfFolderInputRef}
                  type="file"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                  onChange={handleMeshSelect}
                  className="hidden"
                />
              </div>

              {/* BB-1: Heightmap-to-Terrain PNG Importer */}
              <div className="pt-3 border-t border-[#2a2e36] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1.5">
                    <Mountain className="w-3.5 h-3.5 text-amber-400" />
                    <span>Heightmap to 3D Terrain (PNG)</span>
                  </span>
                  <span className="font-mono text-[9px] text-zinc-500">Biome Layers + Water</span>
                </div>
                <div className="grid grid-cols-2 gap-2 bg-[#121418] border border-[#2a2e36] p-2">
                  <div className="space-y-1">
                    <span className="text-[10px] text-zinc-400 block">Map Width</span>
                    <div className="grid grid-cols-3 gap-1">
                      {[32, 48, 64].map(res => (
                        <button
                          key={res}
                          type="button"
                          onClick={() => setHeightmapRes(res)}
                          className={`py-0.5 text-[10px] font-mono border transition ${
                            heightmapRes === res
                              ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff] font-semibold'
                              : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-zinc-400">Max Height</span>
                      <span className="font-mono text-[#4da3ff]">{heightmapMaxH} vx</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={48}
                      step={2}
                      value={heightmapMaxH}
                      onChange={(e) => setHeightmapMaxH(parseInt(e.target.value, 10))}
                      className="w-full accent-[#4da3ff] h-1 bg-[#2a2e36] cursor-pointer"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => heightmapInputRef.current?.click()}
                  className="w-full py-1.5 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] hover:border-[#4da3ff] text-xs font-medium text-zinc-100 flex items-center justify-center space-x-2 transition"
                >
                  <Mountain className="w-3.5 h-3.5 text-amber-400" />
                  <span>Import Grayscale Heightmap PNG as Terrain</span>
                </button>
                <input
                  ref={heightmapInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleHeightmapSelect}
                  className="hidden"
                />
              </div>

              {/* BB-1: 2D PNG-to-Voxel Sprite Importer */}
              <div className="pt-3 border-t border-[#2a2e36] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1.5">
                    <Image className="w-3.5 h-3.5 text-[#4da3ff]" />
                    <span>2D Sprite to 3D Voxel (PNG / WebP)</span>
                  </span>
                  <span className="font-mono text-[9px] text-zinc-500">Auto-Quantized Palette</span>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-[#121418] border border-[#2a2e36] p-2">
                  <div className="space-y-1">
                    <span className="text-[10px] text-zinc-400 block">Max Resolution</span>
                    <div className="grid grid-cols-4 gap-1">
                      {[16, 32, 48, 64].map(res => (
                        <button
                          key={res}
                          type="button"
                          onClick={() => setPngMaxRes(res)}
                          className={`py-0.5 text-[10px] font-mono border transition ${
                            pngMaxRes === res
                              ? 'bg-[#253244] border-[#4da3ff] text-[#4da3ff] font-semibold'
                              : 'bg-[#181a1f] border-[#2a2e36] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-zinc-400">Extrude Depth</span>
                      <span className="font-mono text-[#4da3ff]">{pngDepth} vx</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={8}
                      step={1}
                      value={pngDepth}
                      onChange={(e) => setPngDepth(parseInt(e.target.value, 10))}
                      className="w-full accent-[#4da3ff] h-1 bg-[#2a2e36] cursor-pointer"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => pngInputRef.current?.click()}
                  className="w-full py-1.5 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] text-xs font-medium text-zinc-100 flex items-center justify-center space-x-2 transition"
                >
                  <Image className="w-3.5 h-3.5 text-[#4da3ff]" />
                  <span>Import PNG / WebP as 3D Voxel Sprite</span>
                </button>
                <input
                  ref={pngInputRef}
                  type="file"
                  accept="image/png,image/webp,image/gif"
                  onChange={handlePngSelect}
                  className="hidden"
                />
              </div>
              </>
              )}
            </div>
          )}

          {activeModal === 'library' && (
            <div className="space-y-3">
              {renderLoadModeSwitch()}
              {/* Save current scene into IndexedDB library */}
              <div className="bg-[#121418] border border-[#2a2e36] p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center space-x-1.5">
                    <Library className="w-3.5 h-3.5 text-[#4da3ff]" />
                    <span>Save Current Scene Locally</span>
                  </span>
                  <span className="font-mono text-[9px] text-zinc-500">IndexedDB</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <input
                    type="text"
                    value={librarySaveName}
                    onChange={(e) => setLibrarySaveName(e.target.value)}
                    placeholder="Project name..."
                    className="flex-1 bg-[#0e1014] border border-[#2a2e36] focus:border-[#4da3ff] px-2 py-1 text-xs text-zinc-100 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveToLibrary}
                    className="px-3 py-1 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] text-xs font-medium text-white flex items-center space-x-1.5 transition shrink-0"
                  >
                    <Save className="w-3.5 h-3.5 text-[#4da3ff]" />
                    <span>Save</span>
                  </button>
                </div>
              </div>

              {/* Saved Projects Thumbnail Grid */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Saved Projects ({libraryItems.length})
                  </span>
                </div>

                {libraryItems.length === 0 ? (
                  <div className="p-6 bg-[#121418] border border-[#2a2e36] text-center space-y-1">
                    <Library className="w-5 h-5 text-zinc-600 mx-auto" />
                    <p className="text-xs text-zinc-400">No saved projects yet.</p>
                    <p className="text-[10px] text-zinc-500">
                      Save your current scene above to store snapshots with thumbnails in your browser.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {libraryItems.map(item => (
                      <div
                        key={item.id}
                        className="bg-[#121418] border border-[#2a2e36] hover:border-[#4da3ff] transition flex flex-col overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadFromLibrary(item.id)}
                          className="relative aspect-[16/10] bg-[#0e1014] w-full overflow-hidden flex items-center justify-center border-b border-[#232730] group"
                          title={`Open ${item.name}`}
                        >
                          {item.thumbnail ? (
                            <img
                              src={item.thumbnail}
                              alt={item.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <Box className="w-6 h-6 text-zinc-600" />
                          )}
                          <span className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/75 font-mono text-[9px] text-zinc-300">
                            {item.voxelCount.toLocaleString()} vx
                          </span>
                        </button>
                        <div className="p-2 flex items-center justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-100 truncate">{item.name}</div>
                            <div className="text-[9px] font-mono text-zinc-500">
                              {new Date(item.updatedAt).toLocaleDateString()} · {new Date(item.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </div>
                          <div className="flex items-center space-x-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleLoadFromLibrary(item.id)}
                              className="px-1.5 py-0.5 bg-[#1f2229] hover:bg-[#253244] border border-[#2a2e36] text-[10px] text-zinc-200 hover:text-white transition"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteFromLibrary(item.id)}
                              className="p-1 text-zinc-500 hover:text-red-400 transition"
                              title="Delete saved project"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          {activeModal === 'support' && (
            <div className="space-y-4">
              <div className="bg-[#121418] border border-[#2a2e36] p-3.5 space-y-2">
                <div className="flex items-center space-x-2 text-rose-300">
                  <Heart className="w-4 h-4" />
                  <span className="text-xs font-semibold text-zinc-100">
                    100% Free, Local-First &amp; Open-Hearted
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-300">
                  VoxelBench has no paywalls, no subscriptions, no accounts, and no watermarks. Every feature — from the WebGL2 GPU Path Tracer to Multi-Cam Directing and animated glTF export — is free to use for personal and commercial projects.
                </p>
                <p className="text-[11px] leading-relaxed text-zinc-400">
                  If VoxelBench saves you time or sparks joy in your workflow, a completely voluntary coffee or tip helps fuel ongoing development and future roadmap updates.
                </p>
              </div>

              <a
                href="https://buymeacoffee.com/hj_wuethrich"
                target="_blank"
                rel="noopener noreferrer"
                className="p-3.5 bg-[#1b2433] hover:bg-[#233044] border border-[#3b5272] hover:border-[#4da3ff] transition flex items-center justify-between"
              >
                <div className="flex items-center space-x-3">
                  <div className="p-2 bg-[#121418] border border-[#2a2e36] text-amber-400">
                    <Coffee className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">Buy Me a Coffee</div>
                    <div className="text-[10px] font-mono text-sky-300/90">
                      buymeacoffee.com/hj_wuethrich
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-[#4da3ff]" />
              </a>

              <div className="flex items-center justify-between pt-2 border-t border-[#2a2e36]">
                <span className="text-[10px] text-zinc-500">
                  Thank you for building worlds with VoxelBench.
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1 bg-[#253244] hover:bg-[#2d3e54] border border-[#3b5272] text-xs font-medium text-white transition"
                >
                  Back to Studio
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    <StudioDialog dialog={dialog} onClose={() => setDialog(null)} />
    </>
  );
};
