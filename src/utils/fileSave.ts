/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Minimal typed subset of the Web File System Access API (`FileSystemFileHandle`)
 * so TypeScript compiles cleanly without extra `@types` packages.
 */
export interface FileSaveHandle {
  readonly kind?: 'file';
  readonly name: string;
  createWritable: () => Promise<{
    write: (data: Blob | Uint8Array | string) => Promise<void>;
    close: () => Promise<void>;
  }>;
  getFile?: () => Promise<File>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

interface PickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface WindowWithFilePickers extends Window {
  showSaveFilePicker?: (options?: {
    id?: string;
    suggestedName?: string;
    excludeAcceptAllOption?: boolean;
    types?: PickerAcceptType[];
  }) => Promise<FileSaveHandle>;
  showOpenFilePicker?: (options?: {
    id?: string;
    multiple?: boolean;
    excludeAcceptAllOption?: boolean;
    types?: PickerAcceptType[];
  }) => Promise<FileSaveHandle[]>;
}

export interface SaveFileOptions {
  /** Base or full suggested file name (extension ensured automatically). */
  suggestedName: string;
  /** Payload to write. */
  data: string | Uint8Array | Blob;
  /** MIME type for Blob and OS Save Picker filter. */
  mimeType: string;
  /** Human-readable format label for OS Save Picker filter (e.g. "VoxelBench Project"). */
  description: string;
  /** Allowed file extensions starting with dot (e.g. [".vxbn"]). */
  extensions: string[];
  /** Existing handle for direct in-place overwrite ("Save"). */
  existingHandle?: FileSaveHandle | null;
  /** When true, always opens the OS Save File Requester ("Save As…") instead of overwriting `existingHandle`. */
  forcePicker?: boolean;
  /** Optional picker ID so Chromium remembers the last chosen folder per category. */
  pickerId?: string;
}

export type SaveFileResult =
  | {
      status: 'saved';
      fileName: string;
      handle: FileSaveHandle;
      overwritten: boolean;
    }
  | {
      status: 'downloaded';
      fileName: string;
      usedFallback: true;
    }
  | {
      status: 'cancelled';
    };

export function sanitizeFileStem(raw: string, fallback = 'voxelbench'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  return cleaned || fallback;
}

export function stripKnownExtension(name: string): string {
  return (name || '').replace(/\.(vxbn|voxbench|vox|obj|glb|gltf|qb|stl|png|webm|mp4|gif|json)$/i, '');
}

export function ensureFileExtension(name: string, ext: string): string {
  const normalizedExt = ext.startsWith('.') ? ext : `.${ext}`;
  const trimmed = (name || '').trim();
  if (!trimmed) return `voxelbench${normalizedExt}`;
  if (trimmed.toLowerCase().endsWith(normalizedExt.toLowerCase())) {
    return trimmed;
  }
  const stem = sanitizeFileStem(stripKnownExtension(trimmed), 'voxelbench');
  return `${stem}${normalizedExt}`;
}

export function supportsNativeFileSavePicker(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as WindowWithFilePickers;
  return typeof win.showSaveFilePicker === 'function';
}

export function isRunningInCrossOriginFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top && !window.top?.location?.origin;
  } catch {
    // Accessing window.top.location throws SecurityError in cross-origin iframes
    return true;
  }
}

function toBlob(data: string | Uint8Array | Blob, mimeType: string): Blob {
  if (data instanceof Blob) {
    return data.type ? data : new Blob([data], { type: mimeType });
  }
  if (typeof data === 'string') {
    return new Blob([data], { type: mimeType });
  }
  return new Blob([data as unknown as BlobPart], { type: mimeType });
}

function triggerFallbackDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function writeToHandle(handle: FileSaveHandle, blob: Blob): Promise<void> {
  if (typeof handle.queryPermission === 'function') {
    const current = await handle.queryPermission({ mode: 'readwrite' });
    if (current !== 'granted' && typeof handle.requestPermission === 'function') {
      const requested = await handle.requestPermission({ mode: 'readwrite' });
      if (requested !== 'granted') {
        const err = new Error('Write permission denied');
        err.name = 'NotAllowedError';
        throw err;
      }
    }
  }
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

/**
 * Saves a file using the native OS / Chromebook Save File Requester (File System Access API)
 * whenever available, supporting folder selection and overwriting existing files.
 *
 * - If `existingHandle` is provided and `forcePicker` is false, overwrites the linked file in place.
 * - If the user cancels the OS dialog (`AbortError`), returns `{ status: 'cancelled' }` with zero download.
 * - If the API is unavailable or blocked by a cross-origin iframe (`SecurityError`), falls back cleanly
 *   to a standard browser download using the user's chosen filename.
 */
export async function saveFileWithRequester(options: SaveFileOptions): Promise<SaveFileResult> {
  const primaryExt = options.extensions[0] || '';
  const finalName = primaryExt
    ? ensureFileExtension(options.suggestedName, primaryExt)
    : options.suggestedName;
  const blob = toBlob(options.data, options.mimeType);

  // 1. Direct overwrite of an already-linked disk file ("Save")
  if (options.existingHandle && !options.forcePicker) {
    try {
      await writeToHandle(options.existingHandle, blob);
      return {
        status: 'saved',
        fileName: options.existingHandle.name || finalName,
        handle: options.existingHandle,
        overwritten: true,
      };
    } catch (err) {
      const name = (err as Error)?.name || '';
      if (name === 'AbortError' || name === 'NotAllowedError') {
        return { status: 'cancelled' };
      }
      // If handle became stale/deleted, fall through to Save As picker
    }
  }

  // 2. Native OS / Chromebook Save File Picker ("Save As…")
  const win = typeof window !== 'undefined' ? (window as unknown as WindowWithFilePickers) : null;
  if (win && typeof win.showSaveFilePicker === 'function') {
    try {
      const acceptMime = options.mimeType || 'application/octet-stream';
      const handle = await win.showSaveFilePicker({
        id: options.pickerId,
        suggestedName: finalName,
        types:
          options.extensions.length > 0
            ? [
                {
                  description: options.description,
                  accept: { [acceptMime]: options.extensions },
                },
              ]
            : undefined,
      });
      await writeToHandle(handle, blob);
      return {
        status: 'saved',
        fileName: handle.name || finalName,
        handle,
        overwritten: false,
      };
    } catch (err) {
      const name = (err as Error)?.name || '';
      // User explicitly hit Cancel / Esc in the OS requester → abort cleanly, never force a download
      if (name === 'AbortError') {
        return { status: 'cancelled' };
      }
      // SecurityError (cross-origin iframe) or NotAllowedError → fall back to browser download
    }
  }

  // 3. Fallback for Firefox/Safari or cross-origin preview frames
  triggerFallbackDownload(finalName, blob);
  return {
    status: 'downloaded',
    fileName: finalName,
    usedFallback: true,
  };
}

/**
 * Convenience wrapper for saving a data URL (e.g. PNG viewport snapshot or sprite sheet)
 * through the same native OS Save File Requester.
 */
export async function saveDataUrlWithRequester(
  dataUrl: string,
  options: Omit<SaveFileOptions, 'data'>
): Promise<SaveFileResult> {
  const resp = await fetch(dataUrl);
  const blob = await resp.blob();
  return saveFileWithRequester({
    ...options,
    data: blob,
  });
}

export type OpenFileResult =
  | { status: 'opened'; files: Array<{ file: File; handle: FileSaveHandle }> }
  | { status: 'cancelled' }
  | { status: 'unsupported' };

/**
 * Opens voxel project/model files via the native File System Access API when available,
 * returning both the `File` and its `FileSaveHandle` so `.vxbn` projects can be directly
 * overwritten later with `Ctrl+S` / Save.
 */
export async function openVoxelFilesWithRequester(options: {
  extensions: string[];
  multiple?: boolean;
  pickerId?: string;
}): Promise<OpenFileResult> {
  const win = typeof window !== 'undefined' ? (window as unknown as WindowWithFilePickers) : null;
  if (!win || typeof win.showOpenFilePicker !== 'function') {
    return { status: 'unsupported' };
  }

  try {
    const handles = await win.showOpenFilePicker({
      id: options.pickerId || 'voxelbench-open',
      multiple: options.multiple ?? true,
      types: [
        {
          description: 'VoxelBench & Voxel Files',
          accept: {
            'application/octet-stream': options.extensions,
          },
        },
      ],
    });
    const files: Array<{ file: File; handle: FileSaveHandle }> = [];
    for (const handle of handles) {
      if (typeof handle.getFile === 'function') {
        const file = await handle.getFile();
        files.push({ file, handle });
      }
    }
    if (files.length === 0) return { status: 'cancelled' };
    return { status: 'opened', files };
  } catch (err) {
    const name = (err as Error)?.name || '';
    if (name === 'AbortError') {
      return { status: 'cancelled' };
    }
    // SecurityError (cross-origin iframe) or unsupported → let caller use <input type="file">
    return { status: 'unsupported' };
  }
}
