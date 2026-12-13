export const APP_CONFIG = {
  sheetUrl:
    'https://script.google.com/macros/s/AKfycbwSDs-1oNvKzfPCQqH0pHBi0gO6y1DAH0cqxsOTnsln0ocbiF3pUPinkX3VTGRbJF-J6Q/exec',
  cacheKey: 'tagaddod_app_cache_v3',
  queueKey: 'tagaddod_mutation_queue_v3',
  dailyClosingKey: 'tagaddod_daily_closing_v2',
  basculeTollsPrefix: 'tagaddod_bascule_tolls_v2_',
  themeKey: 'tagaddod_theme_mode',
  sessionKey: 'tagaddod_session_token',
  appliedVersionKey: 'tagaddod_applied_version',
  justUpdatedKey: 'tagaddod_just_updated_version',
  updateCheckUrl: '/version.json',
  defaultAppVersion: '3.4.0',
};

const SHEET_SCOPE_KEY = 'tagaddod_sheet_url_scope';

export class ApiRequestError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
  }
}

export function syncSheetUrlSessionScope(): void {
  try {
    const stored = localStorage.getItem(SHEET_SCOPE_KEY);
    if (stored && stored !== APP_CONFIG.sheetUrl) {
      localStorage.removeItem(APP_CONFIG.sessionKey);
      localStorage.removeItem(APP_CONFIG.cacheKey);
    }
    localStorage.setItem(SHEET_SCOPE_KEY, APP_CONFIG.sheetUrl);
  } catch {
    // Ignore storage errors
  }
}

export function normalizePhone(val?: string | number | null): string {
  const raw = String(val ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00201') && digits.length >= 13) {
    return `0${digits.slice(4)}`;
  }
  if (digits.startsWith('201') && digits.length >= 12) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return `0${digits}`;
  }
  return digits;
}

export function newRequestId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function getCurrentAppVersion(): string {
  try {
    const applied = localStorage.getItem(APP_CONFIG.appliedVersionKey);
    if (applied && /^\d+(\.\d+)*$/.test(applied.trim())) {
      return applied.trim();
    }
  } catch {
    // Ignore
  }
  return APP_CONFIG.defaultAppVersion;
}

export function compareAppVersions(a: string, b: string): number | null {
  const cleanA = String(a || '').trim().replace(/^v/i, '');
  const cleanB = String(b || '').trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+)*$/.test(cleanA) || !/^\d+(\.\d+)*$/.test(cleanB)) {
    return null;
  }
  const partsA = cleanA.split('.').map(Number);
  const partsB = cleanB.split('.').map(Number);
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const va = partsA[i] ?? 0;
    const vb = partsB[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function getCurrentGpsCoordinates(): Promise<{lat: number; lng: number}> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('المتصفح أو الجهاز لا يدعم تحديد الموقع الجغرافي (GPS).'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'تم رفض صلاحية الموقع الجغرافي. اسمح للتطبيق بالوصول للموقع من إعدادات المتصفح.'
            )
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('تعذر تحديد موقعك حاليًا. تأكد من تفعيل GPS في الجهاز.'));
        } else {
          reject(new Error('انتهت مهلة تحديد الموقع الجغرافي. حاول مرة أخرى في مكان مكشوف.'));
        }
      },
      {enableHighAccuracy: true, timeout: 15000, maximumAge: 15000}
    );
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {...init, signal: controller.signal});
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بخادم Google Sheets.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiGet<T = any>(
  params: Record<string, string>,
  timeoutMs = 25000
): Promise<T> {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) search.set(k, String(v));
  });

  const urls = [`/api/sheets?${search.toString()}`, `${APP_CONFIG.sheetUrl}?${search.toString()}`];
  let lastError: Error | null = null;

  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(
        url,
        {method: 'GET', cache: 'no-store', redirect: 'follow'},
        timeoutMs
      );
      const text = await res.text();
      let parsed: any = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('استجابة غير صالحة من Google Sheets.');
      }
      if (parsed && parsed.ok === false) {
        throw new ApiRequestError(
          parsed.error || 'تعذر تنفيذ الطلب في Google Sheets.',
          parsed.code
        );
      }
      if (!res.ok) {
        throw new Error(parsed?.error || `خطأ اتصال (${res.status})`);
      }
      return parsed as T;
    } catch (err: any) {
      if (err instanceof ApiRequestError) throw err;
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError || new Error('تعذر الاتصال بخدمة Google Sheets.');
}

export async function apiPost<T = any>(
  action: string,
  payload: Record<string, any>,
  token: string,
  requestId = '',
  opts?: {sendTimeoutMs?: number; maxPollAttempts?: number}
): Promise<T> {
  const reqId = requestId || newRequestId();
  const sendTimeoutMs = opts?.sendTimeoutMs ?? 30000;
  const maxPollAttempts = opts?.maxPollAttempts ?? 35;
  const bodyObj = {
    action,
    payload: payload || {},
    sessionToken: token,
    token,
    requestId: reqId,
  };
  const bodyStr = JSON.stringify(bodyObj);

  let sent = false;

  // 1. Prefer server-side /api/sheets relay (avoids CORS/redirect issues inside iFrame/preview)
  try {
    const proxyRes = await fetchWithTimeout(
      '/api/sheets',
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: bodyStr,
      },
      sendTimeoutMs
    );
    const proxyJson = await proxyRes.json().catch(() => null);
    if (proxyRes.ok) {
      if (proxyJson && proxyJson.ok === false) {
        throw new ApiRequestError(
          proxyJson.error || 'تعذر تنفيذ العملية في Google Sheets.',
          proxyJson.code
        );
      }
      if (proxyJson && proxyJson.data !== undefined && !proxyJson.sent) {
        return proxyJson as T;
      }
      sent = true;
    }
  } catch (err: any) {
    if (err instanceof ApiRequestError) {
      throw err;
    }
    // Fall back to direct Google Apps Script POST below (e.g., static hosting / offline fallback)
  }

  // 2. Fallback to direct Apps Script POST if /api/sheets relay did not handle it
  if (!sent) {
    try {
      const directRes = await fetchWithTimeout(
        APP_CONFIG.sheetUrl,
        {
          method: 'POST',
          headers: {'Content-Type': 'text/plain;charset=utf-8'},
          body: bodyStr,
          redirect: 'follow',
        },
        sendTimeoutMs
      );
      const text = await directRes.text();
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          if (parsed.ok === false) {
            throw new ApiRequestError(
              parsed.error || 'تعذر تنفيذ العملية في Google Sheets.',
              parsed.code
            );
          }
          if (!parsed.pending) {
            return parsed as T;
          }
        }
      } catch (jsonErr: any) {
        if (jsonErr instanceof ApiRequestError) throw jsonErr;
        // GAS returns plain text "OK" after 302 redirect; continue to action=result polling
      }
      sent = true;
    } catch (directErr: any) {
      if (directErr instanceof ApiRequestError) {
        throw directErr;
      }
      // Last-resort no-cors POST so request reaches GAS even if response is opaque
      await fetchWithTimeout(
        APP_CONFIG.sheetUrl,
        {
          method: 'POST',
          mode: 'no-cors',
          headers: {'Content-Type': 'text/plain;charset=utf-8'},
          body: bodyStr,
        },
        sendTimeoutMs
      );
      sent = true;
    }
  }

  if (!sent) {
    throw new Error('تعذر إرسال الطلب إلى Google Sheets.');
  }

  // 3. Poll Google Apps Script doGet?action=result&requestId=... until response is ready
  for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
    await sleep(attempt < 4 ? 450 : 900);
    const check = await apiGet<any>({action: 'result', requestId: reqId}, 15000);
    if (check && check.pending === true) {
      continue;
    }
    if (check && typeof check === 'object') {
      if (check.ok === false) {
        throw new ApiRequestError(
          check.error || 'تعذر تنفيذ العملية في Google Sheets.',
          check.code
        );
      }
      return check as T;
    }
  }

  throw new Error('لم يصل تأكيد من Google Sheets بعد. يرجى مراجعة السجل والمزامنة.');
}

export async function readCompressedAvatar(file?: File): Promise<string> {
  if (!file) throw new Error('لم يتم اختيار صورة.');
  if (!file.type.startsWith('image/')) {
    throw new Error('من فضلك اختر ملف صورة صالح.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function readCompressedProofImage(file: File, maxDim = 1024): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة.'));
    reader.readAsDataURL(file);
  });
  if (!file.type.startsWith('image/')) return dataUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.76));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
