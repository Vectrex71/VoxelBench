/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SavedProjectMeta } from '../types/voxel';

const DB_NAME = 'voxelbench_storage_v1';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const LIBRARY_STORE = 'library';
const AUTOSAVE_KEY = 'autosave_current';
const LEGACY_LS_KEY = 'voxelbench_autosave_v1';
const LEGACY_LIBRARY_KEY = 'voxelbench_library_v1';

interface StoredLibraryEntry extends SavedProjectMeta {
  json: string;
}

function openStorageDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(LIBRARY_STORE)) {
          db.createObjectStore(LIBRARY_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveAutosaveProject(json: string): Promise<void> {
  const db = await openStorageDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({ json, savedAt: Date.now() }, AUTOSAVE_KEY);
        tx.oncomplete = () => {
          db.close();
          try {
            localStorage.removeItem(LEGACY_LS_KEY);
          } catch {
            // ignore
          }
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
    return;
  }

  try {
    localStorage.setItem(LEGACY_LS_KEY, json);
  } catch {
    // Ignore quota limits
  }
}

export async function loadAutosaveProject(): Promise<string | null> {
  const db = await openStorageDb();
  if (db) {
    const result = await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(AUTOSAVE_KEY);
        req.onsuccess = () => {
          db.close();
          const val = req.result;
          resolve(typeof val?.json === 'string' ? val.json : null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
    if (result) return result;
  }

  try {
    return localStorage.getItem(LEGACY_LS_KEY);
  } catch {
    return null;
  }
}

export async function clearAutosaveProject(): Promise<void> {
  const db = await openStorageDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(AUTOSAVE_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }
  try {
    localStorage.removeItem(LEGACY_LS_KEY);
  } catch {
    // ignore
  }
}

export async function listLibraryProjects(): Promise<SavedProjectMeta[]> {
  const db = await openStorageDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(LIBRARY_STORE, 'readonly');
        const req = tx.objectStore(LIBRARY_STORE).getAll();
        req.onsuccess = () => {
          db.close();
          const items = (req.result || []) as StoredLibraryEntry[];
          const metas: SavedProjectMeta[] = items
            .map(({ id, name, updatedAt, voxelCount, thumbnail }) => ({
              id,
              name,
              updatedAt,
              voxelCount,
              thumbnail: thumbnail || null,
            }))
            .sort((a, b) => b.updatedAt - a.updatedAt);
          resolve(metas);
        };
        req.onerror = () => {
          db.close();
          resolve([]);
        };
      } catch {
        db.close();
        resolve([]);
      }
    });
  }

  try {
    const raw = localStorage.getItem(LEGACY_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredLibraryEntry[];
    return parsed
      .map(({ id, name, updatedAt, voxelCount, thumbnail }) => ({
        id,
        name,
        updatedAt,
        voxelCount,
        thumbnail: thumbnail || null,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function saveLibraryProject(
  entry: Omit<StoredLibraryEntry, 'updatedAt'>
): Promise<SavedProjectMeta> {
  const full: StoredLibraryEntry = {
    ...entry,
    updatedAt: Date.now(),
  };

  const db = await openStorageDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(LIBRARY_STORE, 'readwrite');
        tx.objectStore(LIBRARY_STORE).put(full);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  } else {
    try {
      const raw = localStorage.getItem(LEGACY_LIBRARY_KEY);
      const list = raw ? (JSON.parse(raw) as StoredLibraryEntry[]) : [];
      const filtered = list.filter(item => item.id !== full.id);
      filtered.unshift(full);
      localStorage.setItem(LEGACY_LIBRARY_KEY, JSON.stringify(filtered.slice(0, 12)));
    } catch {
      // ignore quota
    }
  }

  return {
    id: full.id,
    name: full.name,
    updatedAt: full.updatedAt,
    voxelCount: full.voxelCount,
    thumbnail: full.thumbnail,
  };
}

export async function loadLibraryProject(id: string): Promise<StoredLibraryEntry | null> {
  const db = await openStorageDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(LIBRARY_STORE, 'readonly');
        const req = tx.objectStore(LIBRARY_STORE).get(id);
        req.onsuccess = () => {
          db.close();
          resolve((req.result as StoredLibraryEntry) || null);
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
  }

  try {
    const raw = localStorage.getItem(LEGACY_LIBRARY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredLibraryEntry[];
    return parsed.find(p => p.id === id) || null;
  } catch {
    return null;
  }
}

export async function deleteLibraryProject(id: string): Promise<void> {
  const db = await openStorageDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(LIBRARY_STORE, 'readwrite');
        tx.objectStore(LIBRARY_STORE).delete(id);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
    return;
  }

  try {
    const raw = localStorage.getItem(LEGACY_LIBRARY_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as StoredLibraryEntry[];
    localStorage.setItem(
      LEGACY_LIBRARY_KEY,
      JSON.stringify(parsed.filter(p => p.id !== id))
    );
  } catch {
    // ignore
  }
}
