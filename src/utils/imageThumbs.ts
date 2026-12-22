import {useEffect, useRef, useState} from 'react';

/**
 * Small, persistent thumbnails for base64 photos.
 *
 * Photos are stored inside the records as full-size base64 JPEGs (up to
 * MAX_PROOF_DATA_URL_LENGTH characters, 1280px on the long edge), but the app
 * shows most of them in 40-48px slots. Rendering the full string there makes the
 * browser decode a 1280px image for every thumbnail, on every mount and on every
 * app open, and nothing about it is cached between opens.
 *
 * This module keeps one tiny JPEG per photo in memory and in IndexedDB, keyed by
 * a cheap fingerprint of the photo. A thumbnail then costs a few KB instead of
 * ~450KB, and a second open paints it straight from IndexedDB.
 */

const DB_NAME = 'tagaddod_image_thumbs_v1';
const STORE = 'thumbs';
const KEY_MARKER = 'tagaddod_image_thumbs_v1_keys';
const MAX_MARKERS = 600;
const MAX_PARALLEL = 2;

const memory = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const known = new Set<string>(readMarkers());

function readMarkers(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY_MARKER) || '[]');
    return Array.isArray(raw) ? raw.filter((k) => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

function writeMarkers(): void {
  try {
    const keys = Array.from(known);
    localStorage.setItem(
      KEY_MARKER,
      JSON.stringify(keys.slice(Math.max(0, keys.length - MAX_MARKERS)))
    );
  } catch {
    // Markers are an optimisation only; ignore quota errors.
  }
}

/** Cheap, stable fingerprint: length plus a slice from each end. */
export function thumbKey(dataUrl: string, maxPx: number): string {
  const n = dataUrl.length;
  return `${maxPx}|${n}|${dataUrl.slice(0, 48)}|${dataUrl.slice(n - 48)}`;
}

export function isKnownThumb(dataUrl: string, maxPx = 128, cacheKey?: string): boolean {
  return known.has(cacheKey || thumbKey(dataUrl, maxPx));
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

async function readBlob(key: string): Promise<Blob | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeBlob(key: string, blob: Blob): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  known.add(key);
  writeMarkers();
}

let running = 0;
const waiting: Array<() => void> = [];

async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  running += 1;
  try {
    return await task();
  } finally {
    running -= 1;
    const next = waiting.shift();
    if (next) next();
  }
}

async function renderThumb(dataUrl: string, maxPx: number): Promise<Blob> {
  const image = new Image();
  image.decoding = 'async';
  image.src = dataUrl;
  await image.decode();
  const scale = Math.min(1, maxPx / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('CANVAS_FAILED');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.72)
  );
  if (!blob) throw new Error('ENCODE_FAILED');
  return blob;
}

/** Synchronous memory hit, or '' when the thumbnail is not ready yet. */
export function getThumbUrl(dataUrl: string, maxPx = 128, cacheKey?: string): string {
  return memory.get(cacheKey || thumbKey(dataUrl, maxPx)) || '';
}

/** Resolve a thumbnail URL, reading IndexedDB first and generating once if needed. */
export function ensureThumbUrl(dataUrl: string, maxPx = 128, cacheKey?: string): Promise<string> {
  const key = cacheKey || thumbKey(dataUrl, maxPx);
  const cached = memory.get(key);
  if (cached) return Promise.resolve(cached);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  const task = (async () => {
    let blob = await readBlob(key);
    if (!blob) {
      blob = await withSlot(() => renderThumb(dataUrl, maxPx));
      await writeBlob(key, blob);
    }
    const url = URL.createObjectURL(blob);
    memory.set(key, url);
    return url;
  })().finally(() => {
    pending.delete(key);
  });

  pending.set(key, task);
  return task;
}

/**
 * Thumbnail source for a base64 photo.
 *
 * Returns the cached thumbnail when one is ready, '' while a known thumbnail is
 * still being read from IndexedDB, and the original source otherwise, so the
 * picture never disappears or changes what it shows.
 */
export function useThumbnailSrc(src: string, maxPx = 128, cacheKey?: string): string {
  const isDataUrl = src.startsWith('data:');
  const cacheable = Boolean(cacheKey) || isDataUrl;
  const [thumb, setThumb] = useState(() =>
    cacheable ? getThumbUrl(src, maxPx, cacheKey) : ''
  );
  const fallbackTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!cacheable) {
      setThumb('');
      return;
    }
    const hit = getThumbUrl(src, maxPx, cacheKey);
    if (hit) {
      setThumb(hit);
      return;
    }
    let alive = true;
    // If a thumbnail is known to be cached, hold the full-size source back so the
    // browser does not start decoding it; fall back after a short wait.
    if (isKnownThumb(src, maxPx, cacheKey)) {
      fallbackTimer.current = window.setTimeout(() => {
        if (alive && !getThumbUrl(src, maxPx)) setThumb(src);
      }, 400);
    }
    ensureThumbUrl(src, maxPx, cacheKey)
      .then((url) => {
        if (alive) setThumb(url);
      })
      .catch(() => {
        if (alive) setThumb(src);
      });
    return () => {
      alive = false;
      if (fallbackTimer.current) window.clearTimeout(fallbackTimer.current);
      fallbackTimer.current = null;
    };
  }, [src, isDataUrl, maxPx, cacheKey]);

  if (!cacheable) return src;
  if (thumb) return thumb;
  return isKnownThumb(src, maxPx, cacheKey) ? '' : src;
}
