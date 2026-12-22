import {useEffect, useState} from 'react';
import {APP_CONFIG} from './sheetsApi';

/**
 * Photos can arrive in two shapes.
 *
 * Inline (today): the record carries the whole base64 JPEG in `dataUrl`, so it
 * is downloaded with every state pull.
 * By id (new): the record carries only `imageId`, and the bytes are fetched once
 * from the server and kept in IndexedDB, so a photo costs one download per
 * device instead of one per open.
 *
 * IMAGE_ID_MODE is the single switch for the whole feature: set it to false and
 * the app behaves exactly as it did before this work, ignoring `imageId`.
 */
export const IMAGE_ID_MODE = true;

export interface PhotoSource {
  dataUrl?: string;
  imageId?: string;
  url?: string;
}

const DB_NAME = 'tagaddod_image_store_v1';
const STORE = 'images';
const MAX_WARM_PER_SESSION = 80;

const memory = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const warmed = new Set<string>();
let warmCount = 0;

function imageEndpoint(id: string): string {
  const base = APP_CONFIG.sheetUrl;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}action=get_image&id=${encodeURIComponent(id)}`;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function readBlob(id: string): Promise<Blob | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const meta = dataUrl.slice(0, comma);
  const mimeMatch = /:(.*?);/.exec(meta);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  try {
    const binary = atob(dataUrl.slice(comma + 1));
    const length = binary.length;
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], {type: mime});
  } catch {
    return null;
  }
}

/** Keep a copy of an inline photo under its id, so switching to ids costs nothing. */
export function warmImageFromInline(imageId: string, dataUrl: string): void {
  if (!IMAGE_ID_MODE || !imageId || !dataUrl) return;
  if (warmed.has(imageId) || memory.has(imageId)) return;
  if (warmCount >= MAX_WARM_PER_SESSION) return;
  warmed.add(imageId);
  warmCount += 1;
  void (async () => {
    try {
      const existing = await readBlob(imageId);
      if (existing) return;
      const blob = dataUrlToBlob(dataUrl);
      if (blob) await writeBlob(imageId, blob);
    } catch {
      // Warming is an optimisation; failures are harmless.
    }
  })();
}

/** Fetch (or read from IndexedDB) the image behind an id, returning an object URL. */
export function ensurePhotoImage(imageId: string): Promise<string> {
  const cached = memory.get(imageId);
  if (cached) return Promise.resolve(cached);
  const inFlight = pending.get(imageId);
  if (inFlight) return inFlight;

  const task = (async () => {
    let blob = await readBlob(imageId);
    if (!blob) {
      const response = await fetch(imageEndpoint(imageId));
      if (!response.ok) throw new Error('IMAGE_FETCH_FAILED');
      blob = await response.blob();
      if (!blob || !blob.size) throw new Error('IMAGE_EMPTY');
      await writeBlob(imageId, blob);
    }
    const url = URL.createObjectURL(blob);
    memory.set(imageId, url);
    return url;
  })().finally(() => {
    pending.delete(imageId);
  });

  pending.set(imageId, task);
  return task;
}

/** The image source to show right now, without waiting. */
export function getPhotoImageUrl(photo?: PhotoSource | null): string {
  if (!photo) return '';
  const inline = photo.dataUrl || '';
  if (inline) return inline;
  const imageId = IMAGE_ID_MODE ? photo.imageId || '' : '';
  if (imageId) return memory.get(imageId) || '';
  return photo.url || '';
}

/**
 * Resolve a photo for display.
 *
 * Inline photos are returned as they are, so nothing changes for records that
 * still carry their bytes. A photo with only an id resolves from IndexedDB or
 * from the server, then stays in memory for the rest of the session.
 */
export function usePhotoImageSrc(photo?: PhotoSource | null): string {
  const inline = photo?.dataUrl || '';
  const imageId = IMAGE_ID_MODE ? photo?.imageId || '' : '';
  const [remote, setRemote] = useState(() => (imageId ? memory.get(imageId) || '' : ''));

  useEffect(() => {
    if (!imageId) {
      setRemote('');
      return;
    }
    const hit = memory.get(imageId);
    if (hit) {
      setRemote(hit);
      return;
    }
    let alive = true;
    ensurePhotoImage(imageId)
      .then((url) => {
        if (alive) setRemote(url);
      })
      .catch(() => {
        // Leave the fallback (or nothing) in place; the caller shows its own placeholder.
      });
    return () => {
      alive = false;
    };
  }, [imageId]);

  useEffect(() => {
    if (imageId && inline) warmImageFromInline(imageId, inline);
  }, [imageId, inline]);

  if (inline) return inline;
  if (remote) return remote;
  return photo?.url || '';
}
