/** The supervisor account the fleet app was built around. */
export const PRIMARY_ADMIN_PHONE = '01276341407';

export const APP_CONFIG = {
  appVersion: '2.0.0',
  updateCheckUrl: 'https://raw.githubusercontent.com/alim1ragab-coder/fleet-tagaddod2/refs/heads/main/app-update.json',
  appliedVersionKey: 'tagaddod_applied_version_v1',
  justUpdatedKey: 'tagaddod_just_updated_version_v1',
  sheetUrlVersionKey: 'tagaddod_sheet_url_v1',
  sheetUrl:
    'https://script.google.com/macros/s/AKfycbzJ7556QIAnGH_kGbXF_aTyaQQZjvxXKlfcjDEas_qXdvFOhj8OoVGVvXO4H9-_4enE2w/exec',
  xlsxUrl: 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js',
  sessionKey: 'delta_session_token_v5',
  cacheKey: 'delta_state_cache_v5',
  queueKey: 'delta_mutation_queue_v1',
  dailyClosingKey: 'tagaddod_daily_closings_v1',
  basculeTollsPrefix: 'tagaddod_bascule_tolls_v1_',
  themeKey: 'tagaddod_theme_mode_v1',
  pageSize: 10,
};

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const EASTERN_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function normalizePhone(value: unknown): string {
  const ascii = String(value || '').replace(/[٠-٩۰-۹]/g, (ch) => EASTERN_DIGIT_MAP[ch] || ch);
  let digits = ascii.replace(/\D/g, '');
  if (digits.length === 10 && /^(10|11|12|15)/.test(digits)) {
    digits = `0${digits}`;
  }
  return digits;
}

export function syncSheetUrlSessionScope(): void {
  try {
    const prevUrl = localStorage.getItem(APP_CONFIG.sheetUrlVersionKey);
    if (prevUrl !== APP_CONFIG.sheetUrl) {
      localStorage.setItem(APP_CONFIG.sheetUrlVersionKey, APP_CONFIG.sheetUrl);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function formatMoney(value: unknown): string {
  return `${Number(value || 0).toFixed(2)} جنيه`;
}

export function formatTimestamp(raw?: string | Date): string {
  const fallbackNow = new Date();
  const d = raw ? (raw instanceof Date ? raw : new Date(raw)) : fallbackNow;
  if (Number.isNaN(d.getTime())) return String(raw || '');
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hours24 = d.getHours();
  const period = hours24 >= 12 ? 'م' : 'ص';
  const hours12 = String(hours24 % 12 || 12).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  const secs = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} - ${hours12}:${mins}:${secs} ${period}`;
}

export function getTodayDateString(): string {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;
}

export function formatShareDate(isoDate?: string): string {
  const raw = String(isoDate || '').trim();
  const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return raw || '-';
  const [, yyyy, mm, dd] = match;
  return `${dd.padStart(2, '0')}/${mm.padStart(2, '0')}/${yyyy}`;
}

export function newRequestId(): string {
  return (
    crypto.randomUUID?.() ||
    `req_${Date.now()}_${Math.random().toString(36).slice(2)}`
  ).replace(/[^a-zA-Z0-9_-]/g, '');
}

export function reviewLabel(status?: string): string {
  const map: Record<string, string> = {
    pending: 'مؤكد في Google Sheets — تحت المراجعة',
    approved: 'مقبول',
    rejected: 'مرفوض',
    'sync-pending': 'ظهر عند المندوب — بانتظار تأكيد الشيت',
    'sync-failed': 'تعذر الإرسال—أعد المحاولة',
  };
  return map[status || ''] || 'تحت المراجعة';
}

function jsonpGet<T = any>(params: Record<string, string> = {}, timeoutMs = 10000): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!APP_CONFIG.sheetUrl) {
      reject(new Error('لم يتم ضبط رابط Google Apps Script.'));
      return;
    }
    const callback = `__delta_cb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const query = new URLSearchParams({...params, callback});
    let settled = false;

    const finish = (fn: (val: any) => void, value: any) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      delete (window as any)[callback];
      script.remove();
      fn(value);
    };

    (window as any)[callback] = (data: T) => finish(resolve, data);
    script.onerror = () => finish(reject, new Error('تعذر الاتصال بخدمة Google Sheets.'));
    const timer = setTimeout(
      () => finish(reject, new Error('انتهت مهلة الاتصال بخدمة Google Sheets.')),
      timeoutMs
    );
    script.src = `${APP_CONFIG.sheetUrl}?${query.toString()}`;
    document.head.appendChild(script);
  });
}

let proxyAvailable: boolean | null = null;

export async function apiGet<T = any>(params: Record<string, string> = {}, timeoutMs = 10000): Promise<T> {
  if (!APP_CONFIG.sheetUrl) {
    throw new Error('لم يتم ضبط رابط Google Apps Script.');
  }
  const query = new URLSearchParams(params);

  // 1. Prefer same-origin /api/sheets proxy (eliminates iframe CSP & JSONP redirect blocks)
  if (proxyAvailable !== false) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`/api/sheets?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.status !== 404 && res.status !== 405) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          proxyAvailable = true;
          return (await res.json()) as T;
        }
      }
      proxyAvailable = false;
    } catch {
      // Fall through to direct fetch / JSONP if proxy isn't active
    } finally {
      clearTimeout(timer);
    }
  }

  // 2. Direct CORS GET (Google Apps Script returns Access-Control-Allow-Origin: *)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${APP_CONFIG.sheetUrl}?${query.toString()}`, {
        method: 'GET',
        mode: 'cors',
        redirect: 'follow',
        signal: controller.signal,
      });
      if (res.ok) {
        return (await res.json()) as T;
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fall back to JSONP below
  }

  // 3. Classic JSONP fallback (e.g. legacy Android WebView)
  return jsonpGet<T>(params, timeoutMs);
}

/** How old a position may be and still count as "where they opened it from". */
const OPEN_LOCATION_MAX_AGE_MS = 15 * 60 * 1000;
const OPEN_LOCATION_KEY = 'tagaddod_last_open_location_v1';

type OpenLocation = {lat: number; lng: number; acc: number; at: number};

let lastOpenLocation: OpenLocation | null = null;
let openLocationRequest: Promise<unknown> | null = null;
let sentLocationAt = 0;
let locationAllowed: boolean | null = null;
let openLoggedThisSession = false;
let openLogId = '';

function readStoredLocation(): OpenLocation | null {
  try {
    const raw = localStorage.getItem(OPEN_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const lat = Number(parsed?.lat);
    const lng = Number(parsed?.lng);
    const at = Number(parsed?.at);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(at)) return null;
    return {lat, lng, acc: Math.round(Number(parsed?.acc) || 0), at};
  } catch {
    return null;
  }
}

function storeLocation(fix: OpenLocation): void {
  try {
    localStorage.setItem(OPEN_LOCATION_KEY, JSON.stringify(fix));
  } catch {
    // Storage may be full; the in-memory copy still works for this session.
  }
}

/** A recent fix we already hold, or null. Never asks the phone for anything. */
export function recentOpenLocation(): {lat: number; lng: number; acc: number} | null {
  const fix = lastOpenLocation || readStoredLocation();
  if (!fix) return null;
  if (Date.now() - fix.at >= OPEN_LOCATION_MAX_AGE_MS) return null;
  return {lat: fix.lat, lng: fix.lng, acc: fix.acc};
}

/**
 * Reads the phone's position quietly, in the background, and never blocks a pull.
 * A phone with location off simply never produces a fix.
 */
/** True only when the app already has location permission; never prompts for it. */
async function locationAlreadyAllowed(): Promise<boolean> {
  try {
    const permissions = (navigator as any).permissions;
    if (!permissions || typeof permissions.query !== 'function') return false;
    const status = await permissions.query({name: 'geolocation'});
    return status?.state === 'granted';
  } catch {
    return false;
  }
}

/** One log row per app open; a null fix still logs the open, just with no place. */
function logOpenOnce(token: string, location: {lat: number; lng: number; acc: number} | null): void {
  if (!token) return;
  if (!openLogId) {
    openLogId = `open_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
  // The id makes a retry safe without merging two real opens into one row.
  const payload = location ? {openId: openLogId, location} : {openId: openLogId};
  void apiPost('log_open', payload, token).catch(() => {});
}

function captureOpenLocation(token: string): void {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    logOpenOnce(token, null);
    return;
  }
  if (openLocationRequest) return;
  if (locationAllowed === null) {
    void locationAlreadyAllowed().then((allowed) => {
      locationAllowed = allowed;
      captureOpenLocation(token);
    });
    return;
  }
  if (!locationAllowed) {
    logOpenOnce(token, null);
    return;
  }
  openLocationRequest = new Promise<OpenLocation | null>((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const fix: OpenLocation = {
            lat: Number(position.coords.latitude.toFixed(6)),
            lng: Number(position.coords.longitude.toFixed(6)),
            acc: Math.round(Number(position.coords.accuracy) || 0),
            at: Date.now(),
          };
          lastOpenLocation = fix;
          storeLocation(fix);
          resolve(fix);
        },
        () => resolve(null),
        {enableHighAccuracy: false, timeout: 20000, maximumAge: OPEN_LOCATION_MAX_AGE_MS}
      );
    } catch {
      resolve(null);
    }
  })
    .then((fix) => {
      if (fix) sentLocationAt = fix.at;
      logOpenOnce(token, fix ? {lat: fix.lat, lng: fix.lng, acc: fix.acc} : null);
    })
    .finally(() => {
      openLocationRequest = null;
    });
}

/** The session token this device already holds, for callers that need to read. */
export function currentSessionToken(): string {
  try {
    return localStorage.getItem(APP_CONFIG.sessionKey) || '';
  } catch {
    return '';
  }
}

export async function apiPost<T = any>(
  action: string,
  payload: Record<string, any> = {},
  sessionTokenValue: string,
  stableRequestId = '',
  options?: {sendTimeoutMs?: number; maxPollAttempts?: number}
): Promise<T> {
  if (!navigator.onLine) {
    throw new Error('الإنترنت فاصل. افتح الإنترنت الأول وبعد كده سجل.');
  }
  // Opening the app pulls the state; carry the phone's position with it so the
  // supervisor can see where it was opened from. No fix, no location sent.
  if (action === 'get_state') {
    // Only a fix we already hold rides along; the phone is asked in the background
    // so a slow or refused position never delays the pull.
    const held = recentOpenLocation();
    if (held) payload = {...payload, location: held};
    // One log row per page load, so a refresh does not look like a new open.
    if (!openLoggedThisSession) {
      openLoggedThisSession = true;
      captureOpenLocation(sessionTokenValue);
    }
  }
  if (!APP_CONFIG.sheetUrl) {
    throw new Error('رابط Google Sheets غير مضبوط.');
  }
  const requestId = (
    stableRequestId ||
    crypto.randomUUID?.() ||
    `req_${Date.now()}_${Math.random().toString(36).slice(2)}`
  ).replace(/[^a-zA-Z0-9_-]/g, '');

  const body = {requestId, action, payload, sessionToken: sessionTokenValue};
  const controller = new AbortController();
  const sendTimeoutMs = options?.sendTimeoutMs ?? 22000;
  const maxPollAttempts = options?.maxPollAttempts ?? 26;
  const sendTimer = setTimeout(() => controller.abort(), sendTimeoutMs);

  let sentViaProxy = false;
  try {
    if (proxyAvailable !== false) {
      try {
        const proxyRes = await fetch('/api/sheets', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (proxyRes.status !== 404 && proxyRes.status !== 405) {
          const ct = proxyRes.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            const json = await proxyRes.json();
            if (!proxyRes.ok || json.ok === false) {
              const err: Error & {isBusinessError?: boolean} = new Error(
                json.error || 'تعذر الإرسال إلى Google Sheets.'
              );
              if (proxyRes.status < 500 && json.ok === false) {
                err.isBusinessError = true;
              }
              throw err;
            }
            proxyAvailable = true;
            sentViaProxy = true;
          }
        }
      } catch (proxyErr: any) {
        if (proxyAvailable === true) {
          throw proxyErr;
        }
        proxyAvailable = false;
      }
    }

    if (!sentViaProxy) {
      await fetch(APP_CONFIG.sheetUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    }
  } catch (err: any) {
    if (err?.isBusinessError) {
      throw err;
    }
    if (!navigator.onLine) {
      throw new Error('الإنترنت فاصل. افتح الإنترنت الأول وبعد كده سجل.');
    }
    throw new Error(
      'تعذر تأكيد الاتصال بخدمة التسجيل. راجع سجل الرحلات قبل إعادة المحاولة حتى لا يتكرر التسجيل.'
    );
  } finally {
    clearTimeout(sendTimer);
  }

  for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
    if (!navigator.onLine) {
      throw new Error('انقطع الإنترنت قبل تأكيد التسجيل. راجع سجل الرحلات قبل إعادة المحاولة.');
    }
    try {
      const result = await apiGet<any>({action: 'result', requestId}, 7000);
      if (result && result.pending !== true) {
        if (!result.ok) {
          const error: Error & {code?: string; isBusinessError?: boolean} = new Error(
            result.error || 'تعذر تنفيذ العملية.'
          );
          error.code = result.code || '';
          error.isBusinessError = true;
          throw error;
        }
        return result as T;
      }
    } catch (pollErr: any) {
      // Re-throw business errors from backend immediately; only retry transient network glitches
      if (pollErr?.isBusinessError || pollErr?.code || attempt >= 20) {
        throw pollErr;
      }
    }
    const delay = attempt < 8 ? 450 : attempt < 18 ? 850 : 1200;
    await sleep(delay);
  }

  throw new Error(
    'التسجيل أُرسل لكن لم يصل تأكيد Google Sheets. راجع السجل قبل إعادة المحاولة حتى لا يتكرر التسجيل.'
  );
}

let xlsxLoadPromise: Promise<void> | null = null;

export function loadXlsxLibrary(): Promise<void> {
  const win = window as any;
  if (typeof win.XLSX !== 'undefined') return Promise.resolve();
  if (!navigator.onLine) {
    return Promise.reject(new Error('اتصل بالإنترنت لتحميل مكتبة Excel.'));
  }
  if (xlsxLoadPromise) return xlsxLoadPromise;

  xlsxLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = APP_CONFIG.xlsxUrl;
    script.onload = () => {
      if (typeof (window as any).XLSX !== 'undefined') {
        resolve();
        return;
      }
      xlsxLoadPromise = null;
      script.remove();
      reject(new Error('تعذر تهيئة مكتبة Excel.'));
    };
    script.onerror = () => {
      xlsxLoadPromise = null;
      script.remove();
      reject(new Error('تعذر تحميل مكتبة Excel. تأكد من الاتصال بالإنترنت ثم حاول.'));
    };
    document.head.appendChild(script);
  });

  return xlsxLoadPromise;
}

export async function readCompressedAvatar(file?: File): Promise<string> {
  if (!file) return '';
  if (!file.type.startsWith('image/')) {
    throw new Error('الملف المختار ليس صورة.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const scale = Math.min(1, 180 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر معالجة الصورة.');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.55);
}

const MAX_PROOF_DATA_URL_LENGTH = 600000;
const IMAGE_EXTENSION_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

const HEIC_FTYP_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
]);

export interface ReadProofImageOptions {
  onConvertingChange?: (converting: boolean) => void;
  allowRawFallback?: boolean;
}

export interface ReadProofImageResult {
  dataUrl: string;
  name: string;
  type: string;
  warning?: string;
  usedRawFallback?: boolean;
}

function getProofFileExtension(fileName: string): string {
  const match = String(fileName || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

function resolveProofImageMime(file: File): string {
  const rawType = String(file.type || '').trim().toLowerCase();
  if (rawType.startsWith('image/')) return rawType;
  const ext = getProofFileExtension(file.name);
  return IMAGE_EXTENSION_MIME_MAP[ext] || '';
}

function isHeicLikeFile(file: File, mime: string): boolean {
  const ext = getProofFileExtension(file.name);
  return (
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    ext === 'heic' ||
    ext === 'heif'
  );
}

async function hasHeicMagicBytes(file: File): Promise<boolean> {
  try {
    if (file.size < 12) return false;
    const headerBuf = await file.slice(0, 64).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    const readAscii = (start: number, end: number) =>
      String.fromCharCode(...bytes.slice(start, end)).toLowerCase();
    if (readAscii(4, 8) !== 'ftyp') return false;
    const majorBrand = readAscii(8, 12);
    if (HEIC_FTYP_BRANDS.has(majorBrand)) return true;
    const limit = Math.min(bytes.length, 32);
    for (let offset = 16; offset + 4 <= limit; offset += 4) {
      if (HEIC_FTYP_BRANDS.has(readAscii(offset, offset + 4))) {
        return true;
      }
    }
  } catch {
    // Ignore header inspection errors
  }
  return false;
}

async function convertHeicFileToJpeg(
  file: File,
  onConvertingChange?: (converting: boolean) => void
): Promise<File | null> {
  onConvertingChange?.(true);
  try {
    const mod = await import('heic2any');
    const heic2anyFn = (mod as any)?.default || mod;
    if (typeof heic2anyFn !== 'function') return null;
    const converted = await heic2anyFn({
      blob: file,
      toType: 'image/jpeg',
      quality: 0.85,
    });
    const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
    if (!(jpegBlob instanceof Blob) || jpegBlob.size === 0) return null;
    const baseName = String(file.name || 'proof').replace(/\.[^.]+$/, '') || 'proof';
    return new File([jpegBlob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return null;
  } finally {
    onConvertingChange?.(false);
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة صورة الإثبات.'));
    reader.readAsDataURL(file);
  });
}

function normalizeImageDataUrl(rawDataUrl: string, mime: string): string {
  if (!rawDataUrl) return '';
  if (/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(rawDataUrl)) return rawDataUrl;
  const base64Match = rawDataUrl.match(/^data:[^;]*;base64,(.*)$/);
  if (base64Match && mime.startsWith('image/')) {
    return `data:${mime};base64,${base64Match[1]}`;
  }
  return rawDataUrl;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;
    const finishResolve = () => {
      if (settled) return;
      if (!image.naturalWidth || !image.naturalHeight) {
        settled = true;
        reject(new Error('DECODE_FAILED'));
        return;
      }
      settled = true;
      resolve(image);
    };
    const finishReject = () => {
      if (settled) return;
      settled = true;
      reject(new Error('DECODE_FAILED'));
    };
    image.onload = finishResolve;
    image.onerror = finishReject;
    image.src = src;
    if (image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
      finishResolve();
    }
  });
}

function compressImageSourceToJpeg(
  source: CanvasImageSource,
  width: number,
  height: number,
  fileName: string
): ReadProofImageResult {
  if (!width || !height) {
    throw new Error('DECODE_FAILED');
  }
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('CANVAS_FAILED');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  let quality = 0.72;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > MAX_PROOF_DATA_URL_LENGTH && quality > 0.42) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  if (dataUrl.length > MAX_PROOF_DATA_URL_LENGTH) {
    throw new Error('SIZE_TOO_LARGE');
  }
  const baseName = String(fileName || 'proof').replace(/\.[^.]+$/, '') || 'proof';
  return {
    dataUrl,
    name: `${baseName}.jpg`,
    type: 'image/jpeg',
  };
}

async function decodeAndCompressFile(
  targetFile: File,
  resolvedMime: string
): Promise<{
  result: ReadProofImageResult | null;
  rawDataUrl: string;
  sizeTooLarge: boolean;
}> {
  let sizeTooLarge = false;

  // 1. Primary path: createImageBitmap (fast, respects EXIF orientation on modern mobile browsers)
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(targetFile);
      return {
        result: compressImageSourceToJpeg(
          bitmap,
          bitmap.width,
          bitmap.height,
          targetFile.name
        ),
        rawDataUrl: '',
        sizeTooLarge: false,
      };
    } catch (err: any) {
      if (err?.message === 'SIZE_TOO_LARGE') {
        sizeTooLarge = true;
      }
      // Fall through to FileReader + Image fallback
    } finally {
      try {
        bitmap?.close?.();
      } catch {
        // Ignore close errors
      }
    }
  }

  // 2. Fallback path: FileReader + HTMLImageElement (using onload/onerror instead of image.decode())
  let rawDataUrl = '';
  try {
    rawDataUrl = normalizeImageDataUrl(
      await readFileAsDataUrl(targetFile),
      resolvedMime
    );
  } catch {
    rawDataUrl = '';
  }

  if (rawDataUrl) {
    try {
      const image = await loadImageElement(rawDataUrl);
      return {
        result: compressImageSourceToJpeg(
          image,
          image.naturalWidth,
          image.naturalHeight,
          targetFile.name
        ),
        rawDataUrl,
        sizeTooLarge: false,
      };
    } catch (err: any) {
      if (err?.message === 'SIZE_TOO_LARGE') {
        sizeTooLarge = true;
      }
      // Fall through to ObjectURL fallback
    }
  }

  // 3. Fallback path: ObjectURL + HTMLImageElement (handles large Data URL issues on Android WebViews)
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(targetFile);
    try {
      const image = await loadImageElement(objectUrl);
      return {
        result: compressImageSourceToJpeg(
          image,
          image.naturalWidth,
          image.naturalHeight,
          targetFile.name
        ),
        rawDataUrl,
        sizeTooLarge: false,
      };
    } catch (err: any) {
      if (err?.message === 'SIZE_TOO_LARGE') {
        sizeTooLarge = true;
      }
    } finally {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore revoke errors
      }
    }
  }

  return {result: null, rawDataUrl, sizeTooLarge};
}

export async function readProofImage(
  file?: File,
  options?: ReadProofImageOptions
): Promise<ReadProofImageResult> {
  if (!file) return {dataUrl: '', name: '', type: ''};

  const allowRawFallback = Boolean(options?.allowRawFallback);
  const onConvertingChange = options?.onConvertingChange;

  let resolvedMime = resolveProofImageMime(file);
  const detectedHeicByMeta = isHeicLikeFile(file, resolvedMime);
  const detectedHeicByBytes =
    !detectedHeicByMeta && (await hasHeicMagicBytes(file));
  const isHeic = detectedHeicByMeta || detectedHeicByBytes;

  if (isHeic && !resolvedMime.startsWith('image/')) {
    resolvedMime = 'image/heic';
  }

  if (!resolvedMime.startsWith('image/') && !allowRawFallback) {
    throw new Error('صورة الإثبات يجب أن تكون ملف صورة بصيغة JPG أو PNG.');
  }

  let workingFile: File = file;
  let workingMime = resolvedMime || 'image/jpeg';
  let heicAttempted = false;
  let heicFailed = false;

  // 1. If HEIC/HEIF is detected upfront (extension, MIME type, or magic bytes), convert to JPEG first
  if (isHeic) {
    heicAttempted = true;
    const convertedJpeg = await convertHeicFileToJpeg(file, onConvertingChange);
    if (convertedJpeg) {
      workingFile = convertedJpeg;
      workingMime = 'image/jpeg';
    } else {
      heicFailed = true;
    }
  }

  // 2. Decode and compress through the normal JPEG pipeline
  let attempt = await decodeAndCompressFile(workingFile, workingMime);
  if (attempt.result) {
    return attempt.result;
  }

  // 3. If normal decoding failed and HEIC conversion wasn't tried yet, try heic2any as a fallback converter
  if (!heicAttempted && !attempt.sizeTooLarge) {
    heicAttempted = true;
    const convertedJpeg = await convertHeicFileToJpeg(file, onConvertingChange);
    if (convertedJpeg) {
      heicFailed = false;
      const retryAttempt = await decodeAndCompressFile(convertedJpeg, 'image/jpeg');
      if (retryAttempt.result) {
        return retryAttempt.result;
      }
      attempt = retryAttempt;
    } else {
      heicFailed = true;
    }
  }

  // 4. Raw original fallback
  let originalRawDataUrl = attempt.rawDataUrl;
  if (!originalRawDataUrl || workingFile !== file) {
    try {
      const readRaw = await readFileAsDataUrl(file);
      const safeMime = isHeic ? resolvedMime || 'image/heic' : resolvedMime || 'image/jpeg';
      originalRawDataUrl = normalizeImageDataUrl(readRaw, safeMime);
    } catch {
      originalRawDataUrl = '';
    }
  }

  const isValidRawDataUrl = /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(
    originalRawDataUrl
  );

  if (isValidRawDataUrl && originalRawDataUrl.length <= MAX_PROOF_DATA_URL_LENGTH) {
    return {
      dataUrl: originalRawDataUrl,
      name: file.name || 'proof.jpg',
      type: resolvedMime || (isHeic ? 'image/heic' : 'image/jpeg'),
      ...(heicFailed
        ? {
            usedRawFallback: true,
            warning:
              'تعذر تحويل صورة HEIC/HEIF تلقائياً؛ تم إرفاق الملف الأصلي كحل احتياطي.',
          }
        : {}),
    };
  }

  if (allowRawFallback && isValidRawDataUrl) {
    return {
      dataUrl: originalRawDataUrl,
      name: file.name || 'proof.jpg',
      type: resolvedMime || (isHeic ? 'image/heic' : 'image/jpeg'),
      usedRawFallback: true,
      warning: heicFailed
        ? 'تعذر تحويل صورة HEIC/HEIF تلقائياً؛ تم إرفاق الملف الأصلي كحل احتياطي بدون تعطيل الإدخال.'
        : 'تعذر ضغط الصورة تلقائياً؛ تم إرفاق الملف الأصلي كحل احتياطي بدون تعطيل الإدخال.',
    };
  }

  if (attempt.sizeTooLarge) {
    throw new Error('حجم صورة الإثبات كبير. اختر صورة أصغر ثم حاول مرة أخرى.');
  }

  if (isHeic) {
    throw new Error(
      'تعذر معالجة صورة بصيغة HEIC/HEIF. يرجى اختيار صورة بصيغة JPG أو PNG.'
    );
  }

  throw new Error(
    'تعذر قراءة أو ضغط هذه الصورة. يرجى اختيار صورة أخرى بصيغة JPG أو PNG.'
  );
}

export type GpsPermissionStatus = 'granted' | 'prompt' | 'denied' | 'unsupported';

export async function checkGeolocationPermission(): Promise<GpsPermissionStatus> {
  if (typeof navigator === 'undefined' || !navigator.geolocation || !window.isSecureContext) {
    return 'unsupported';
  }
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      if (
        status.state === 'granted' ||
        status.state === 'prompt' ||
        status.state === 'denied'
      ) {
        return status.state;
      }
    }
  } catch {
    // Ignore when Permissions API is not available in WebView/Safari
  }
  return 'prompt';
}

/** One Arabic reason per geolocation failure code, so a failed save can say what went wrong. */
export function gpsErrorMessage(err: {code?: number} | null | undefined): string {
  if (err?.code === 1) {
    return 'لم يتم السماح بإذن الموقع. افتح إعدادات الموقع الجغرافي من شريط الإشعارات أو امنح التطبيق إذن الموقع ثم أعد المحاولة.';
  }
  if (err?.code === 2) {
    return 'الموقع الجغرافي مغلق حالياً. افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات ثم أعد المحاولة.';
  }
  if (err?.code === 3) {
    return 'تعذر التقاط الموقع. تأكد من فتح الموقع الجغرافي (GPS) من شريط الإشعارات وحاول مرة أخرى.';
  }
  return 'افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات أو فعّل أذونات الموقع للتطبيق.';
}

export function isGpsPermissionDeniedError(err: unknown): boolean {
  if ((err as {code?: number} | null | undefined)?.code === 1) return true;
  return String((err as {message?: string} | null | undefined)?.message || '').includes(
    'لم يتم السماح'
  );
}

export function getCurrentGpsCoordinates(): Promise<{lat: number; lng: number}> {
  if (!navigator.geolocation) {
    return Promise.reject(
      new Error(
        'المتصفح أو الجهاز لا يدعم تحديد الموقع. افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات.'
      )
    );
  }
  if (!window.isSecureContext) {
    return Promise.reject(
      new Error('تحديد الموقع يعمل فقط عبر HTTPS أو localhost. افتح التطبيق برابط آمن HTTPS.')
    );
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        }),
      (err) => {
        reject(new Error(gpsErrorMessage(err)));
      },
      {enableHighAccuracy: true, timeout: 20000, maximumAge: 0}
    );
  });
}

/**
 * One precise attempt, then a single relaxed retry with the same fallback settings
 * getBackgroundGpsCoordinates uses. A slow fix must not turn into a failed save.
 * Rejects with the Arabic reason that explains the failure to the rep.
 */
export async function getGpsCoordinatesWithFallback(): Promise<{lat: number; lng: number}> {
  let firstError: unknown = null;
  try {
    return await getCurrentGpsCoordinates();
  } catch (err) {
    // A denied permission is the user's answer; asking again only annoys him.
    if (isGpsPermissionDeniedError(err)) throw err;
    firstError = err;
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation || !window.isSecureContext) {
    throw new Error(
      'تحديد الموقع مش متاح على الجهاز أو المتصفح ده. افتح التطبيق برابط آمن HTTPS وفعّل إذن الموقع للتطبيق.'
    );
  }
  return new Promise((resolve, reject) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (position) =>
          resolve({
            lat: Number(position.coords.latitude.toFixed(6)),
            lng: Number(position.coords.longitude.toFixed(6)),
          }),
        (retryErr) => {
          // A denied permission or a switched-off GPS is a real answer. A timeout on the
          // relaxed retry is not, so the original reason is the honest one to show.
          if (retryErr && (retryErr.code === 1 || retryErr.code === 2)) {
            reject(new Error(gpsErrorMessage(retryErr)));
            return;
          }
          reject(
            firstError instanceof Error
              ? firstError
              : new Error(gpsErrorMessage(retryErr))
          );
        },
        {enableHighAccuracy: false, timeout: 15000, maximumAge: 60000}
      );
    } catch {
      reject(
        firstError instanceof Error ? firstError : new Error(gpsErrorMessage(null))
      );
    }
  });
}

export async function getBackgroundGpsCoordinates(): Promise<{lat: number; lng: number} | null> {
  try {
    return await getCurrentGpsCoordinates();
  } catch (err: any) {
    // If permission was explicitly denied, do not retry
    if (err?.message && String(err.message).includes('لم يتم السماح')) {
      return null;
    }
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation || !window.isSecureContext) {
    return null;
  }
  return new Promise((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (position) =>
          resolve({
            lat: Number(position.coords.latitude.toFixed(6)),
            lng: Number(position.coords.longitude.toFixed(6)),
          }),
        () => resolve(null),
        {enableHighAccuracy: false, timeout: 15000, maximumAge: 300000}
      );
    } catch {
      resolve(null);
    }
  });
}

export function extractLatLngFromMapsUrl(
  rawUrl?: string
): {lat: number; lng: number} | null {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  const patterns = [
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
    /@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i,
  ];
  for (const re of patterns) {
    const match = url.match(re);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return {lat, lng};
    }
  }
  return null;
}

function buildConciseRegionLabel(parts: unknown[]): string {
  const cleaned: string[] = [];
  for (const raw of parts) {
    const val = String(raw || '').trim();
    if (!val || /^\d+$/.test(val)) continue;
    const norm = val.replace(/\s+/g, ' ').toLowerCase();
    if (
      cleaned.some((existing) => {
        const exNorm = existing.replace(/\s+/g, ' ').toLowerCase();
        return exNorm === norm || exNorm.includes(norm) || norm.includes(exNorm);
      })
    ) {
      continue;
    }
    cleaned.push(val);
    if (cleaned.length >= 2) break;
  }
  return cleaned.join(' - ').slice(0, 140);
}

export async function reverseGeocodePlace(lat: number, lng: number): Promise<string> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return '';
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return '';
  }

  // 1. OpenStreetMap Nominatim (CORS-enabled, full Arabic hierarchy)
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5500);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          String(lat)
        )}&lon=${encodeURIComponent(String(lng))}&accept-language=ar`,
        {
          method: 'GET',
          headers: {Accept: 'application/json'},
          signal: controller.signal,
        }
      );
      if (res.ok) {
        const data = await res.json();
        const addr = data?.address || {};
        const area =
          addr.village ||
          addr.town ||
          addr.county ||
          addr.city ||
          addr.city_district ||
          addr.municipality ||
          addr.suburb ||
          addr.neighbourhood ||
          addr.hamlet ||
          addr.locality ||
          '';
        const cityOrGov =
          (addr.city && addr.city !== area ? addr.city : '') ||
          (addr.county && addr.county !== area ? addr.county : '') ||
          addr.state ||
          addr.region ||
          '';
        const label = buildConciseRegionLabel([area, cityOrGov]);
        if (label) return label;

        if (typeof data?.display_name === 'string' && data.display_name.trim()) {
          const fallbackParts = data.display_name
            .split(',')
            .map((p: string) => p.trim())
            .filter(
              (p: string) =>
                Boolean(p) &&
                !/^\d+$/.test(p) &&
                p !== 'مصر' &&
                p.toLowerCase() !== 'egypt'
            );
          const displayLabel = buildConciseRegionLabel(fallbackParts.slice(-2));
          if (displayLabel) return displayLabel;
        }
      }
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    // Fall back to secondary geocoder
  }

  // 2. BigDataCloud free browser reverse geocoder fallback
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
          String(lat)
        )}&longitude=${encodeURIComponent(String(lng))}&localityLanguage=ar`,
        {
          method: 'GET',
          headers: {Accept: 'application/json'},
          signal: controller.signal,
        }
      );
      if (res.ok) {
        const data = await res.json();
        const label = buildConciseRegionLabel([
          data?.locality,
          data?.city,
          data?.principalSubdivision,
        ]);
        if (label) return label;
      }
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    // Ignore network/timeout errors and fall back to empty place with coordinates
  }

  return '';
}

export function compareAppVersions(firstVersion: string, secondVersion: string): number | null {
  const parse = (version: string) => {
    const value = String(version || '').trim().replace(/^v/i, '');
    if (!/^\d+(?:\.\d+)*$/.test(value)) return null;
    const parts = value.split('.').map(Number);
    return parts.every(Number.isSafeInteger) ? parts : null;
  };
  const first = parse(firstVersion);
  const second = parse(secondVersion);
  if (!first || !second) return null;
  const length = Math.max(first.length, second.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (first[index] || 0) - (second[index] || 0);
    if (difference) return difference > 0 ? 1 : -1;
  }
  return 0;
}

export function getCurrentAppVersion(): string {
  let baseVersion = APP_CONFIG.appVersion;
  const bridge = (window as any).WebToApk;
  if (bridge && typeof bridge.getAppVersion === 'function') {
    try {
      const installedVersion = String(bridge.getAppVersion() || '').trim();
      if (installedVersion) baseVersion = installedVersion;
    } catch {
      // Fallback to config version
    }
  }
  try {
    const applied = String(localStorage.getItem(APP_CONFIG.appliedVersionKey) || '').trim();
    if (applied) {
      const cmp = compareAppVersions(applied, baseVersion);
      if (cmp !== null && cmp > 0) return applied;
    }
  } catch {
    // Ignore storage access errors
  }
  return baseVersion;
}
