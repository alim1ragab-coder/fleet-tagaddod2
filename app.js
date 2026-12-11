/**
 * ============================================================================
 * رابط ربط Google Apps Script (Web App URL)
 * لتعديل رابط الشيت لاحقاً: غيّر قيمة هذا المتغير فقط ثم احفظ الملف.
 * ============================================================================
 */
const GOOGLE_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwSDs-1oNvKzfPCQqH0pHBi0gO6y1DAH0cqxsOTnsln0ocbiF3pUPinkX3VTGRbJF-J6Q/exec';

(function (window, document) {
  'use strict';

  const BRAND_LOGO_URL = './assets/aistudio/logo_a5e4a73f.PNG';
  const HERO_TRUCK_IMAGE_URL = './assets/aistudio/Tools3000_20261210_210405_212_f791b4e2.png';

  const APP_CONFIG = {
    appVersion: '2.0.0',
    updateCheckUrl:
      'https://raw.githubusercontent.com/alim1ragab-coder/fleet-tagaddod2/refs/heads/main/app-update.json',
    appliedVersionKey: 'tagaddod_applied_version_v1',
    justUpdatedKey: 'tagaddod_just_updated_version_v1',
    sheetUrlVersionKey: 'tagaddod_sheet_url_v1',
    sheetUrl: GOOGLE_SCRIPT_URL,
    xlsxUrl: 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js',
    sessionKey: 'delta_session_token_v5',
    cacheKey: 'delta_state_cache_v5',
    queueKey: 'delta_mutation_queue_v1',
    dailyClosingKey: 'tagaddod_daily_closings_v1',
    basculeTollsPrefix: 'tagaddod_bascule_tolls_v1_',
    themeKey: 'tagaddod_theme_mode_v1',
    suggestionsKey: 'tagaddod_field_suggestions_v1',
    pageSize: 10,
  };

  // =========================================================================
  // الأدوات المساعدة والأمان (Helpers & HTML Escaping)
  // =========================================================================
  const sleep = function (ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  };

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escAttr(val) {
    return esc(val);
  }

  function safeHttpUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw) || raw.startsWith('data:image/')) {
      return raw;
    }
    return '';
  }

  const EASTERN_DIGIT_MAP = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  };

  function normalizePhone(value) {
    const ascii = String(value || '').replace(/[٠-٩۰-۹]/g, function (ch) {
      return EASTERN_DIGIT_MAP[ch] || ch;
    });
    let digits = ascii.replace(/\D/g, '');
    if (digits.length === 10 && /^(10|11|12|15)/.test(digits)) {
      digits = '0' + digits;
    }
    return digits;
  }

  function syncSheetUrlSessionScope() {
    try {
      const prevUrl = localStorage.getItem(APP_CONFIG.sheetUrlVersionKey);
      if (prevUrl !== APP_CONFIG.sheetUrl) {
        localStorage.setItem(APP_CONFIG.sheetUrlVersionKey, APP_CONFIG.sheetUrl);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function formatMoney(value) {
    return Number(value || 0).toFixed(2) + ' جنيه';
  }

  function formatTimestamp(raw) {
    const d = raw ? (raw instanceof Date ? raw : new Date(raw)) : new Date();
    if (isNaN(d.getTime())) return String(raw || '');
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hours24 = d.getHours();
    const period = hours24 >= 12 ? 'م' : 'ص';
    const hours12 = String(hours24 % 12 || 12).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    const secs = String(d.getSeconds()).padStart(2, '0');
    return yyyy + '/' + mm + '/' + dd + ' - ' + hours12 + ':' + mins + ':' + secs + ' ' + period;
  }

  function getTodayDateString() {
    const today = new Date();
    return (
      today.getFullYear() + '-' +
      String(today.getMonth() + 1).padStart(2, '0') + '-' +
      String(today.getDate()).padStart(2, '0')
    );
  }

  function formatShareDate(isoDate) {
    const raw = String(isoDate || '').trim();
    const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!match) return raw || '-';
    return Number(match[3]) + '-' + Number(match[2]) + '-' + match[1];
  }

  function newRequestId() {
    const base = (window.crypto && window.crypto.randomUUID)
      ? window.crypto.randomUUID()
      : ('req_' + Date.now() + '_' + Math.random().toString(36).slice(2));
    return base.replace(/[^a-zA-Z0-9_-]/g, '');
  }

  function reviewLabel(status) {
    const map = {
      pending: 'مؤكد في Google Sheets — تحت المراجعة',
      approved: 'مقبول',
      rejected: 'مرفوض',
      'sync-pending': 'ظهر عند المندوب — بانتظار تأكيد الشيت',
      'sync-failed': 'تعذر الإرسال—أعد المحاولة',
    };
    return map[status || ''] || 'تحت المراجعة';
  }

  function compareAppVersions(firstVersion, secondVersion) {
    function parse(v) {
      const value = String(v || '').trim().replace(/^v/i, '');
      if (!/^\d+(?:\.\d+)*$/.test(value)) return null;
      const parts = value.split('.').map(Number);
      return parts.every(Number.isSafeInteger) ? parts : null;
    }
    const first = parse(firstVersion);
    const second = parse(secondVersion);
    if (!first || !second) return null;
    const len = Math.max(first.length, second.length);
    for (let i = 0; i < len; i += 1) {
      const diff = (first[i] || 0) - (second[i] || 0);
      if (diff) return diff > 0 ? 1 : -1;
    }
    return 0;
  }

  function getCurrentAppVersion() {
    let baseVersion = APP_CONFIG.appVersion;
    const bridge = window.WebToApk;
    if (bridge && typeof bridge.getAppVersion === 'function') {
      try {
        const installedVersion = String(bridge.getAppVersion() || '').trim();
        if (installedVersion) baseVersion = installedVersion;
      } catch {
        // Fallback
      }
    }
    try {
      const applied = String(localStorage.getItem(APP_CONFIG.appliedVersionKey) || '').trim();
      if (applied) {
        const cmp = compareAppVersions(applied, baseVersion);
        if (cmp !== null && cmp > 0) return applied;
      }
    } catch {
      // Ignore
    }
    return baseVersion;
  }

  // =========================================================================
  // الاتصال بـ Google Sheets (Auto /api/sheets Proxy -> Direct CORS -> JSONP)
  // =========================================================================
  let proxyAvailable = null;

  function jsonpGet(params, timeoutMs) {
    timeoutMs = timeoutMs || 10000;
    return new Promise(function (resolve, reject) {
      if (!APP_CONFIG.sheetUrl) {
        reject(new Error('لم يتم ضبط رابط Google Apps Script.'));
        return;
      }
      const callback = '__delta_cb_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      const script = document.createElement('script');
      const query = new URLSearchParams(Object.assign({}, params, { callback: callback }));
      let settled = false;

      function finish(fn, value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { delete window[callback]; } catch { window[callback] = undefined; }
        script.remove();
        fn(value);
      }

      window[callback] = function (data) { finish(resolve, data); };
      script.onerror = function () { finish(reject, new Error('تعذر الاتصال بخدمة Google Sheets.')); };
      const timer = setTimeout(function () {
        finish(reject, new Error('انتهت مهلة الاتصال بخدمة Google Sheets.'));
      }, timeoutMs);
      script.src = APP_CONFIG.sheetUrl + '?' + query.toString();
      document.head.appendChild(script);
    });
  }

  async function apiGet(params, timeoutMs) {
    params = params || {};
    timeoutMs = timeoutMs || 10000;
    if (!APP_CONFIG.sheetUrl) throw new Error('لم يتم ضبط رابط Google Apps Script.');
    const query = new URLSearchParams(params);

    if (proxyAvailable !== false) {
      const controller = new AbortController();
      const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
      try {
        const res = await fetch('/api/sheets?' + query.toString(), {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (res.status !== 404 && res.status !== 405) {
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            proxyAvailable = true;
            return await res.json();
          }
        }
        proxyAvailable = false;
      } catch {
        // Fall through
      } finally {
        clearTimeout(timer);
      }
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
      try {
        const res = await fetch(APP_CONFIG.sheetUrl + '?' + query.toString(), {
          method: 'GET',
          mode: 'cors',
          redirect: 'follow',
          signal: controller.signal,
        });
        if (res.ok) return await res.json();
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fallback to JSONP
    }

    return jsonpGet(params, timeoutMs);
  }

  async function apiPost(action, payload, sessionTokenValue, stableRequestId, options) {
    payload = payload || {};
    stableRequestId = stableRequestId || '';
    options = options || {};
    if (!navigator.onLine) {
      throw new Error('الإنترنت فاصل. افتح الإنترنت الأول وبعد كده سجل.');
    }
    if (!APP_CONFIG.sheetUrl) {
      throw new Error('رابط Google Sheets غير مضبوط.');
    }

    const requestId = (stableRequestId || newRequestId()).replace(/[^a-zA-Z0-9_-]/g, '');
    const body = { requestId: requestId, action: action, payload: payload, sessionToken: sessionTokenValue };
    const controller = new AbortController();
    const sendTimeoutMs = options.sendTimeoutMs || 22000;
    const maxPollAttempts = options.maxPollAttempts || 26;
    const sendTimer = setTimeout(function () { controller.abort(); }, sendTimeoutMs);

    let sentViaProxy = false;
    try {
      if (proxyAvailable !== false) {
        try {
          const proxyRes = await fetch('/api/sheets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
          if (proxyRes.status !== 404 && proxyRes.status !== 405) {
            const ct = proxyRes.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
              const json = await proxyRes.json();
              if (!proxyRes.ok || json.ok === false) {
                throw new Error(json.error || 'تعذر الإرسال إلى Google Sheets.');
              }
              proxyAvailable = true;
              sentViaProxy = true;
            }
          }
        } catch (proxyErr) {
          if (proxyAvailable === true) throw proxyErr;
          proxyAvailable = false;
        }
      }

      if (!sentViaProxy) {
        await fetch(APP_CONFIG.sheetUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      }
    } catch (err) {
      if (!navigator.onLine) {
        throw new Error('الإنترنت فاصل. افتح الإنترنت الأول وبعد كده سجل.');
      }
      throw new Error(
        (err && err.message) ||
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
        const result = await apiGet({ action: 'result', requestId: requestId }, 7000);
        if (result && result.pending !== true) {
          if (!result.ok) {
            const err = new Error(result.error || 'تعذر تنفيذ العملية.');
            err.code = result.code || '';
            err.isBusinessError = true;
            throw err;
          }
          return result;
        }
      } catch (pollErr) {
        if (pollErr && (pollErr.isBusinessError || pollErr.code || attempt >= 20)) {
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

  // =========================================================================
  // الصور و GPS و Excel (Media, Location & Export)
  // =========================================================================
  let xlsxLoadPromise = null;

  function loadXlsxLibrary() {
    if (typeof window.XLSX !== 'undefined') return Promise.resolve();
    if (!navigator.onLine) return Promise.reject(new Error('اتصل بالإنترنت لتحميل مكتبة Excel.'));
    if (xlsxLoadPromise) return xlsxLoadPromise;

    xlsxLoadPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.async = true;
      script.src = APP_CONFIG.xlsxUrl;
      script.onload = function () {
        if (typeof window.XLSX !== 'undefined') { resolve(); return; }
        xlsxLoadPromise = null;
        script.remove();
        reject(new Error('تعذر تهيئة مكتبة Excel.'));
      };
      script.onerror = function () {
        xlsxLoadPromise = null;
        script.remove();
        reject(new Error('تعذر تحميل مكتبة Excel. تأكد من الاتصال بالإنترنت ثم حاول.'));
      };
      document.head.appendChild(script);
    });
    return xlsxLoadPromise;
  }

  async function readCompressedAvatar(file) {
    if (!file) return '';
    if (!file.type.startsWith('image/')) throw new Error('الملف المختار ليس صورة.');
    const dataUrl = await new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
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

  function readProofImage(file) {
    if (!file) return Promise.resolve({ dataUrl: '', name: '', type: '' });
    if (!file.type.startsWith('image/')) {
      return Promise.reject(new Error('صورة الإثبات يجب أن تكون ملف صورة.'));
    }
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = async function () {
        try {
          const image = new Image();
          image.src = String(reader.result);
          await image.decode();
          const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('تعذر تجهيز الصورة.');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          let quality = 0.72;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          while (dataUrl.length > 600000 && quality > 0.42) {
            quality -= 0.08;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          if (dataUrl.length > 600000) {
            throw new Error('حجم الصورة كبير. اختر صورة أصغر ثم حاول.');
          }
          resolve({
            dataUrl: dataUrl,
            name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
            type: 'image/jpeg',
          });
        } catch (err) {
          reject(new Error((err && err.message) || 'تعذر تجهيز الصورة.'));
        }
      };
      reader.onerror = function () { reject(new Error('تعذر قراءة الصورة.')); };
      reader.readAsDataURL(file);
    });
  }

  function getCurrentGpsCoordinates() {
    if (!navigator.geolocation) {
      return Promise.reject(
        new Error('المتصفح لا يدعم تحديد الموقع. فعّل GPS من شريط الإشعارات.')
      );
    }
    if (!window.isSecureContext) {
      return Promise.reject(
        new Error('تحديد الموقع يعمل فقط عبر HTTPS أو localhost.')
      );
    }
    return new Promise(function (resolve, reject) {
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          });
        },
        function (err) {
          let message = 'افتح إعدادات الموقع (GPS) أو امنح التطبيق إذن الموقع.';
          if (err.code === 1) message = 'لم يتم السماح بإذن الموقع. فعّل إذن الموقع وأعد المحاولة.';
          else if (err.code === 2) message = 'الموقع الجغرافي مغلق حالياً. افتح GPS وأعد المحاولة.';
          else if (err.code === 3) message = 'تعذر التقاط الموقع في الوقت المحدد. حاول مجدداً.';
          reject(new Error(message));
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
      );
    });
  }

  async function triggerUniversalShare(title, text) {
    if (navigator.share) {
      try {
        await navigator.share({ title: title, text: text });
        return 'shared';
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
      return 'whatsapp';
    }
  }

  async function exportTripsExcelReport(fromDate, toDate, token) {
    await loadXlsxLibrary();
    const XLSX = window.XLSX;
    const allRows = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
      const res = await apiGet({
        action: 'trips',
        sessionToken: token,
        page: String(page),
        pageSize: '200',
        fromDate: fromDate || '',
        toDate: toDate || '',
      }, 15000);
      if (!res || !res.ok) throw new Error((res && res.error) || 'تعذر تحميل رحلات بدل السفر.');
      const items = Array.isArray(res.trips) ? res.trips : [];
      allRows.push.apply(allRows, items);
      totalPages = Math.max(1, Math.ceil(Number(res.tripCount || items.length) / 200));
      page += 1;
    }
    const sheetRows = allRows.map(function (t) {
      return {
        'الطابع الزمني': formatTimestamp(t.timestamp),
        'التاريخ': t.date || '',
        'المندوب': t.repName || '',
        'الهاتف': normalizePhone(t.ownerPhone || t.repPhone),
        'العميل': t.client || '',
        'المكان': t.place || '',
        'بدل السفر': Number(t.allowance || 0),
      };
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'بدل السفر');
    XLSX.writeFile(wb, 'trips_' + (fromDate || 'all') + '_' + (toDate || getTodayDateString()) + '.xlsx');
    return allRows.length;
  }

  async function exportExtraDaysExcelReport(fromDate, toDate, token) {
    await loadXlsxLibrary();
    const XLSX = window.XLSX;
    const allRows = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
      const res = await apiGet({
        action: 'extra_days',
        sessionToken: token,
        page: String(page),
        pageSize: '200',
        fromDate: fromDate || '',
        toDate: toDate || '',
      }, 15000);
      if (!res || !res.ok) throw new Error((res && res.error) || 'تعذر تحميل الأيام الإضافية.');
      const items = Array.isArray(res.extraDays) ? res.extraDays : [];
      allRows.push.apply(allRows, items);
      totalPages = Math.max(1, Math.ceil(Number(res.extraCount || items.length) / 200));
      page += 1;
    }
    const sheetRows = allRows.map(function (ex) {
      return {
        'الطابع الزمني': formatTimestamp(ex.timestamp),
        'التاريخ': ex.date || '',
        'المندوب': ex.repName || '',
        'الهاتف': normalizePhone(ex.ownerPhone),
        'السبب': ex.reason || '',
        'الحالة': reviewLabel(ex.status),
      };
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, 'الأيام الإضافية');
    XLSX.writeFile(wb, 'extra_days_' + (fromDate || 'all') + '_' + (toDate || getTodayDateString()) + '.xlsx');
    return allRows.length;
  }

  // =========================================================================
  // مخزن الاقتراحات الذكية (Isolated Suggestion Store)
  // =========================================================================
  function cleanSuggestionValue(v) {
    return String(v || '').trim().replace(/\s+/g, ' ');
  }

  function loadSuggestionStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(APP_CONFIG.suggestionsKey) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function saveSuggestionStore(store) {
    try {
      localStorage.setItem(APP_CONFIG.suggestionsKey, JSON.stringify(store));
    } catch {
      // Ignore quota
    }
  }

  function recordFieldUsage(fieldKey, values) {
    if (!fieldKey) return;
    const store = loadSuggestionStore();
    if (!store[fieldKey]) store[fieldKey] = { entries: {}, dismissed: [] };
    const entries = store[fieldKey].entries || {};
    const dismissed = Array.isArray(store[fieldKey].dismissed) ? store[fieldKey].dismissed : [];
    const now = Date.now();
    (values || []).forEach(function (raw) {
      const val = cleanSuggestionValue(raw);
      if (!val || val.length < 2) return;
      const lower = val.toLowerCase();
      const idxDis = dismissed.findIndex(function (d) { return d.toLowerCase() === lower; });
      if (idxDis >= 0) dismissed.splice(idxDis, 1);
      const prev = entries[val] || { count: 0, lastUsed: 0 };
      entries[val] = { count: prev.count + 1, lastUsed: now };
    });
    store[fieldKey] = { entries: entries, dismissed: dismissed };
    saveSuggestionStore(store);
  }

  function dismissFieldSuggestion(fieldKey, value) {
    const val = cleanSuggestionValue(value);
    if (!val || !fieldKey) return;
    const store = loadSuggestionStore();
    if (!store[fieldKey]) store[fieldKey] = { entries: {}, dismissed: [] };
    if (store[fieldKey].entries) delete store[fieldKey].entries[val];
    const dismissed = store[fieldKey].dismissed || [];
    if (!dismissed.some(function (d) { return d.toLowerCase() === val.toLowerCase(); })) {
      dismissed.push(val);
    }
    store[fieldKey].dismissed = dismissed.slice(-100);
    saveSuggestionStore(store);
  }

  function getRankedFieldSuggestions(fieldKey, baseList) {
    const store = loadSuggestionStore();
    const bucket = store[fieldKey] || { entries: {}, dismissed: [] };
    const dismissedSet = new Set((bucket.dismissed || []).map(function (d) { return d.toLowerCase(); }));
    const merged = new Map();

    Object.keys(bucket.entries || {}).forEach(function (raw) {
      const clean = cleanSuggestionValue(raw);
      if (!clean || dismissedSet.has(clean.toLowerCase())) return;
      const meta = bucket.entries[raw];
      merged.set(clean.toLowerCase(), {
        value: clean,
        score: Number(meta.count || 1) * 1000 + Number(meta.lastUsed || 0) / 1e10,
      });
    });

    (baseList || []).forEach(function (raw, idx) {
      const clean = cleanSuggestionValue(raw);
      if (!clean || dismissedSet.has(clean.toLowerCase())) return;
      if (!merged.has(clean.toLowerCase())) {
        merged.set(clean.toLowerCase(), { value: clean, score: Math.max(1, 500 - idx) });
      }
    });

    return Array.from(merged.values())
      .sort(function (a, b) { return b.score - a.score; })
      .map(function (item) { return item.value; });
  }

  function filterSuggestions(list, query, limit) {
    limit = limit || 8;
    const q = cleanSuggestionValue(query).toLowerCase();
    const unique = [];
    const seen = new Set();
    for (let i = 0; i < (list || []).length; i += 1) {
      const clean = cleanSuggestionValue(list[i]);
      if (!clean) continue;
      const low = clean.toLowerCase();
      if (seen.has(low)) continue;
      if (q && !low.includes(q)) continue;
      seen.add(low);
      unique.push(clean);
      if (unique.length >= limit) break;
    }
    return unique;
  }

  // =========================================================================
  // نظام الأيقونات (FleetIcons SVG)
  // =========================================================================
  function svgIcon(inner, extraClass) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="' + (extraClass || 'w-4 h-4') + '">' + inner + '</svg>';
  }

  const icons = {
    tankerTruck: function (c) {
      return svgIcon('<rect x="2" y="7" width="12" height="8" rx="4"/><path d="M14 9h4l3 3v3h-7V9z"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/><path d="M5 7V5.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1V7"/>', c);
    },
    oilBeaker: function (c) {
      return svgIcon('<path d="M8 3h8"/><path d="M10 3v5.2L5.2 17a2 2 0 0 0 1.7 3h10.2a2 2 0 0 0 1.7-3L14 8.2V3"/><path d="M7.4 14.2c2.2-1 4.4 1 6.8 0l2-.7"/>', c);
    },
    dailyClosing: function (c) {
      return svgIcon('<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8"/><path d="M8 12h4"/><path d="m11 16 2 2 4-4"/>', c);
    },
    basculeToll: function (c) {
      return svgIcon('<path d="M4 20h16"/><path d="M6 20V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v12"/><circle cx="12" cy="11" r="2.2"/><path d="M9 17h6"/>', c);
    },
    routeAllowance: function (c) {
      return svgIcon('<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H13a3 3 0 0 0 3-3V9a3 3 0 0 0-3-3h-1.5"/>', c);
    },
    extraShift: function (c) {
      return svgIcon('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M10 2h4"/>', c);
    },
    clientGps: function (c) {
      return svgIcon('<path d="M12 21s-6-5.7-6-10.5a6 6 0 1 1 12 0C18 15.3 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/>', c);
    },
    settlementWallet: function (c) {
      return svgIcon('<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M16 12h5"/><circle cx="16.5" cy="12.5" r="1"/><path d="M6 6V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V6"/>', c);
    },
    recordsLedger: function (c) {
      return svgIcon('<path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/>', c);
    },
    dispatchSend: function (c) {
      return svgIcon('<path d="M3 12l17-8-4.5 16-3.8-5.5L3 12z"/><path d="M11.7 14.5 20 4"/>', c);
    },
    fleetAdmin: function (c) {
      return svgIcon('<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"/><circle cx="12" cy="12" r="2.2"/>', c);
    },
    headerProfileBadge: function (c) {
      return svgIcon('<circle cx="12" cy="8.5" r="3.5"/><path d="M5.5 19.5c1.5-3.2 4-4.5 6.5-4.5s5 1.3 6.5 4.5"/>', c);
    },
    headerMoonBadge: function (c) {
      return svgIcon('<path d="M17.5 14.8A6.5 6.5 0 0 1 9.2 6.5a6.5 6.5 0 1 0 8.3 8.3z"/>', c);
    },
    headerSunBadge: function (c) {
      return svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', c);
    },
    headerUpdateBadge: function (c) {
      return svgIcon('<path d="M20 11a8 8 0 0 0-14.5-4.5"/><path d="M4 4v3.5h3.5"/><path d="M4 13a8 8 0 0 0 14.5 4.5"/><path d="M20 20v-3.5h-3.5"/>', c);
    },
    headerLogoutBadge: function (c) {
      return svgIcon('<path d="M10 4H5v16h5"/><path d="M15 8l4 4-4 4"/><path d="M19 12H9"/>', c);
    },
    barChart: function (c) { return svgIcon('<path d="M18 20V10M12 20V4M6 20v-6"/>', c); },
    mapPin: function (c) { return svgIcon('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>', c); },
    externalLink: function (c) { return svgIcon('<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', c); },
    share: function (c) { return svgIcon('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>', c); },
    copy: function (c) { return svgIcon('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', c); },
    save: function (c) { return svgIcon('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>', c); },
    rotateCcw: function (c) { return svgIcon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>', c); },
    calculator: function (c) { return svgIcon('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h2M14 10h2M8 14h2M14 14h2M8 18h8"/>', c); },
    alertTriangle: function (c) { return svgIcon('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>', c); },
    image: function (c) { return svgIcon('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>', c); },
    x: function (c) { return svgIcon('<path d="M18 6 6 18M6 6l12 12"/>', c); },
    plus: function (c) { return svgIcon('<path d="M12 5v14M5 12h14"/>', c); },
    trash: function (c) { return svgIcon('<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', c); },
    refreshCw: function (c) { return svgIcon('<path d="M3 12a9 9 0 0 1 15.5-6.4L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.4L3 16M3 21v-5h5"/>', c); },
    download: function (c) { return svgIcon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>', c); },
    arrowRight: function (c) { return svgIcon('<path d="M5 12h14M12 5l7 7-7 7"/>', c); },
    chevronLeft: function (c) { return svgIcon('<path d="m15 18-6-6 6-6"/>', c); },
    layoutGrid: function (c) { return svgIcon('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>', c); },
    logIn: function (c) { return svgIcon('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>', c); },
    wifi: function (c) { return svgIcon('<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01"/>', c); },
    wifiOff: function (c) { return svgIcon('<path d="M2 2l20 20M8.5 16a5 5 0 0 1 7 0M12 20h.01M10.7 7.1a10 10 0 0 1 8.3 5.4M5 12.5a10 10 0 0 1 2.7-2.2"/>', c); },
    loader2: function (c) { return svgIcon('<path d="M21 12a9 9 0 1 1-6.2-8.6"/>', c); },
  };

  // =========================================================================
  // حالة التطبيق الرئيسية (State, Offline Queue, Sync & Tasks)
  // =========================================================================
  const EMPTY_STATE = {
    user: null,
    accounts: [],
    trips: [],
    extraDays: [],
    settlements: [],
    custodySettlements: [],
    closeDays: [],
    custodyBalances: {},
    monthlySummary: [],
    summaryMonth: getTodayDateString().slice(0, 7),
    adminKpis: null,
    savedPlaces: [],
    savedClients: [],
    clientLocations: [],
    tripCount: 0,
    tripAllowanceTotal: 0,
    extraCount: 0,
    pendingExtraCount: 0,
    pendingExtraIds: [],
    dispatches: [],
    dispatchesSupported: false,
    queueVersion: 0,
    allowance: 50,
  };

  function loadCachedState() {
    syncSheetUrlSessionScope();
    try {
      const saved = JSON.parse(localStorage.getItem(APP_CONFIG.cacheKey) || 'null');
      if (saved && typeof saved === 'object') {
        delete saved.analyses;
        return Object.assign({}, EMPTY_STATE, saved);
      }
    } catch {
      // Ignore
    }
    return Object.assign({}, EMPTY_STATE);
  }

  function saveCachedStateSafe(nextState) {
    try {
      localStorage.setItem(APP_CONFIG.cacheKey, JSON.stringify(nextState));
    } catch {
      try {
        const compact = Object.assign({}, EMPTY_STATE, {
          user: nextState.user ? Object.assign({}, nextState.user, { avatar: '' }) : null,
          allowance: nextState.allowance,
          summaryMonth: nextState.summaryMonth,
          queueVersion: nextState.queueVersion,
          savedClients: (nextState.savedClients || []).slice(0, 100),
          savedPlaces: (nextState.savedPlaces || []).slice(0, 100),
        });
        localStorage.setItem(APP_CONFIG.cacheKey, JSON.stringify(compact));
      } catch {
        // Ignore
      }
    }
  }

  function loadMutationQueue() {
    try {
      const saved = JSON.parse(localStorage.getItem(APP_CONFIG.queueKey) || '[]');
      if (!Array.isArray(saved)) return [];
      return saved.filter(function (item) {
        return !(
          (item.action === 'review_records' && item.payload && item.payload.type === 'trip') ||
          (item.action === 'add_trip' && item.status === 'failed')
        );
      });
    } catch {
      return [];
    }
  }

  function loadDailyClosings() {
    try {
      const raw = JSON.parse(localStorage.getItem(APP_CONFIG.dailyClosingKey) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function getBasculeLedgerKey(phone) {
    return APP_CONFIG.basculeTollsPrefix + (normalizePhone(phone) || 'default');
  }

  function loadBasculeLedger(phone) {
    try {
      const raw = JSON.parse(localStorage.getItem(getBasculeLedgerKey(phone)) || 'null');
      if (raw && typeof raw === 'object') {
        return {
          fixedCustody: Number(raw.fixedCustody || 0),
          currentBalance: Number(raw.currentBalance || 0),
          entries: Array.isArray(raw.entries) ? raw.entries : [],
        };
      }
    } catch {
      // Ignore
    }
    return { fixedCustody: 0, currentBalance: 0, entries: [] };
  }

  const initialState = loadCachedState();

  const app = {
    state: initialState,
    mutationQueue: loadMutationQueue(),
    dailyClosings: loadDailyClosings(),
    basculeLedger: loadBasculeLedger(initialState.user && initialState.user.phone),
    themeMode: localStorage.getItem(APP_CONFIG.themeKey) === 'dark' ? 'dark' : 'light',
    view: 'app', // 'app' | 'auth' | 'profile'
    activeTab: 'homeTab',
    moreSheetOpen: false,
    recordsSubView: 'home',
    online: navigator.onLine,
    keyboardOpen: false,
    focusedSmartField: null, // { field, storeKey, value, suggestions }
    currentPage: 1,
    extraCurrentPage: 1,
    summaryMonth: getTodayDateString().slice(0, 7),
    loginBusy: false,
    firstLoginMode: false,
    loginForm: { phone: '', password: '', newPassword: '', confirmPassword: '' },
    profileForm: { name: '', avatar: '', currentPassword: '', newPassword: '', confirmPassword: '', busy: false },
    recordsSyncReady: false,
    recordsSyncBusy: false,
    recordsSyncError: '',
    recordsLastUpdate: (function () {
      try { return localStorage.getItem('tagaddod_last_sync_time') || ''; } catch { return ''; }
    })(),
    syncStatusMessage: 'حالة المزامنة جاهزة.',
    toast: null, // { message, kind }
    sheetTasks: [], // [{ id, kind, label }]
    toastTimer: null,
    queueSyncBusy: false,
    mutationChain: Promise.resolve(),
    inFlightPull: null,
    updateState: null, // { version, currentVersion, notes, apkUrl, stage, progress }
    pendingApk: null,
    dismissedOfflineSig: '',
    dismissedTripReminderKey: '', // RAM-only so reopening always reminds if missing
    lightboxUrl: '',
  };

  function sessionToken() {
    try { return localStorage.getItem(APP_CONFIG.sessionKey) || ''; } catch { return ''; }
  }

  function applyTheme() {
    const root = document.documentElement;
    if (app.themeMode === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try { localStorage.setItem(APP_CONFIG.themeKey, app.themeMode); } catch {}
  }

  function persistState() {
    saveCachedStateSafe(app.state);
  }

  function persistQueue() {
    try { localStorage.setItem(APP_CONFIG.queueKey, JSON.stringify(app.mutationQueue)); } catch {}
  }

  function persistDailyClosings() {
    try { localStorage.setItem(APP_CONFIG.dailyClosingKey, JSON.stringify(app.dailyClosings)); } catch {}
  }

  function updateBasculeLedger(updater) {
    const key = getBasculeLedgerKey(app.state.user && app.state.user.phone);
    app.basculeLedger = updater(app.basculeLedger);
    try { localStorage.setItem(key, JSON.stringify(app.basculeLedger)); } catch {}
  }

  function showToast(message, kind, durationMs) {
    kind = kind || 'info';
    durationMs = durationMs || 4200;
    if (app.toastTimer) clearTimeout(app.toastTimer);
    app.toast = { message: message, kind: kind };
    renderToastSlot();
    app.toastTimer = setTimeout(function () {
      app.toast = null;
      renderToastSlot();
    }, durationMs);
  }

  function startSheetTask(kind, label) {
    const id = newRequestId();
    app.sheetTasks.push({ id: id, kind: kind, label: label });
    renderFloatingStatusPill();
    renderToastSlot();
    return id;
  }

  function updateSheetTaskLabel(id, label) {
    app.sheetTasks = app.sheetTasks.map(function (t) {
      return t.id === id ? Object.assign({}, t, { label: label }) : t;
    });
    renderFloatingStatusPill();
  }

  function finishSheetTask(id) {
    app.sheetTasks = app.sheetTasks.filter(function (t) { return t.id !== id; });
    renderFloatingStatusPill();
    renderToastSlot();
  }

  function queueServerMutation(task) {
    const next = app.mutationChain.catch(function () {}).then(task);
    app.mutationChain = next.catch(function () {});
    return next;
  }

  function getQueuedActionShortLabel(action, payload) {
    if (action === 'add_trip') return 'تسجيل بدل سفر' + (payload && payload.date ? ' (' + payload.date + ')' : '');
    if (action === 'add_extra_day') return 'تسجيل يوم إضافي' + (payload && payload.date ? ' (' + payload.date + ')' : '');
    if (action === 'review_records') return payload && payload.status === 'approved' ? 'اعتماد يوم إضافي' : 'رفض يوم إضافي';
    if (action === 'add_close_day') return 'تسجيل تقفيل اليوم';
    if (action === 'add_settlement') return 'تسجيل تسوية عهدة';
    if (action === 'add_location') return 'حفظ موقع عميل';
    if (action === 'add_dispatch') return 'تسجيل تحرك سيارة';
    return 'مزامنة إجراء';
  }

  function getQueuedActionActiveLabel(action, payload) {
    return 'جاري ' + getQueuedActionShortLabel(action, payload) + ' في Google Sheets...';
  }

  function getCurrentUserQueue() {
    if (!app.state.user) return [];
    const curPhone = normalizePhone(app.state.user.phone);
    return app.mutationQueue.filter(function (q) {
      return q.ownerPhone === curPhone;
    });
  }

  function describeQueuedMutation(action, payload) {
    if (action === 'add_trip') {
      return {
        label: 'تسجيل بدل سفر: ' + (payload.client || '') + ' (' + (payload.date || '') + ')',
        tab: 'recordsTab',
        subView: 'trips',
      };
    }
    if (action === 'add_extra_day') {
      return {
        label: 'تسجيل يوم إضافي (' + (payload.date || '') + ')',
        tab: 'recordsTab',
        subView: 'extra',
      };
    }
    if (action === 'review_records') {
      return {
        label: 'مراجعة أيام إضافية (' + ((payload.ids && payload.ids.length) || 0) + ')',
        tab: 'recordsTab',
        subView: 'extra',
      };
    }
    if (action === 'add_close_day') {
      return { label: 'تقفيل اليوم (' + (payload.clientName || '') + ')', tab: 'dailyClosingTab' };
    }
    if (action === 'add_location') {
      return { label: 'موقع عميل (' + (payload.clientName || '') + ')', tab: 'locationsTab' };
    }
    if (action === 'add_settlement') {
      return { label: 'تسوية عهدة (' + (payload.date || '') + ')', tab: 'settlementTab' };
    }
    if (action === 'add_dispatch') {
      return { label: 'تحرك سيارة (' + (payload.vehicleNumber || '') + ')', tab: 'dispatchTab' };
    }
    return { label: action, tab: 'homeTab' };
  }

  // =========================================================================
  // السحب والمزامنة (pullState & syncMutationQueue)
  // =========================================================================
  async function pullState(userInitiated, overrides) {
    userInitiated = Boolean(userInitiated);
    overrides = overrides || {};
    const token = sessionToken();
    if (!token) {
      app.state = Object.assign({}, EMPTY_STATE);
      persistState();
      app.recordsSyncReady = false;
      app.recordsSyncError = '';
      renderApp();
      return false;
    }

    if (app.inFlightPull) return app.inFlightPull;

    const promise = (async function () {
      app.recordsSyncBusy = true;
      app.recordsSyncError = '';
      app.syncStatusMessage = 'جاري تجميع السجلات من Google Sheets...';
      const taskId = startSheetTask(
        'pull',
        userInitiated ? 'جاري تحديث البيانات من Google Sheets...' : 'جاري تجميع البيانات من Google Sheets...'
      );
      renderFloatingStatusPill();

      try {
        const res = await apiGet({
          action: 'state',
          sessionToken: token,
          tripPage: String(overrides.tripPage || app.currentPage),
          tripPageSize: String(APP_CONFIG.pageSize),
          extraPage: String(overrides.extraPage || app.extraCurrentPage),
          extraPageSize: String(APP_CONFIG.pageSize),
          summaryMonth: overrides.summaryMonth || app.summaryMonth,
        }, 12000);

        if (!res || !res.ok) {
          throw new Error((res && res.error) || 'تعذر مزامنة السجلات.');
        }

        const prevUser = app.state.user;
        const incomingUser = res.user || null;
        if (incomingUser && prevUser && !incomingUser.avatar && prevUser.avatar && normalizePhone(incomingUser.phone) === normalizePhone(prevUser.phone)) {
          incomingUser.avatar = prevUser.avatar;
        }

        const nextState = {
          user: incomingUser,
          accounts: Array.isArray(res.accounts) ? res.accounts : [],
          trips: Array.isArray(res.trips) ? res.trips : [],
          extraDays: Array.isArray(res.extraDays) ? res.extraDays : [],
          settlements: Array.isArray(res.settlements) ? res.settlements : [],
          custodySettlements: Array.isArray(res.custodySettlements) ? res.custodySettlements : [],
          closeDays: Array.isArray(res.closeDays) ? res.closeDays : [],
          custodyBalances: res.custodyBalances && typeof res.custodyBalances === 'object' ? res.custodyBalances : {},
          monthlySummary: Array.isArray(res.monthlySummary) ? res.monthlySummary : [],
          summaryMonth: res.summaryMonth || app.summaryMonth,
          adminKpis: res.adminKpis || null,
          savedPlaces: Array.isArray(res.savedPlaces) ? res.savedPlaces : [],
          savedClients: Array.isArray(res.savedClients) ? res.savedClients : [],
          clientLocations: Array.isArray(res.clientLocations) ? res.clientLocations : [],
          tripCount: Number(res.tripCount || 0),
          tripAllowanceTotal: Number(res.tripAllowanceTotal || 0),
          extraCount: Number(res.extraCount || 0),
          pendingExtraCount: Number(res.pendingExtraCount || 0),
          pendingExtraIds: Array.isArray(res.pendingExtraIds) ? res.pendingExtraIds : [],
          dispatches: Array.isArray(res.dispatches) ? res.dispatches : [],
          dispatchesSupported: Boolean(res.dispatchesSupported),
          queueVersion: Number(res.queueVersion || 0),
          allowance: Number(res.allowance || 50),
        };

        app.state = nextState;
        app.basculeLedger = loadBasculeLedger(nextState.user && nextState.user.phone);
        persistState();

        // مطابقة العهدة مع الشيت إن وجدت
        if (nextState.user && nextState.custodyBalances) {
          const ph = normalizePhone(nextState.user.phone);
          const remoteBal = nextState.custodyBalances[ph];
          if (remoteBal && typeof remoteBal.currentBalance === 'number') {
            updateBasculeLedger(function (prev) {
              return Object.assign({}, prev, {
                fixedCustody: Number(remoteBal.fixedCustody || prev.fixedCustody || 0),
                currentBalance: Number(remoteBal.currentBalance),
              });
            });
          }
        }

        // تنظيف الطابور في الخادم بناءً على queueVersion >= 3
        if (nextState.queueVersion >= 3 && nextState.user) {
          const curPhone = normalizePhone(nextState.user.phone);
          const serverExtraMap = new Map(nextState.extraDays.map(function (e) { return [e.id, e]; }));
          app.mutationQueue = app.mutationQueue.filter(function (q) {
            if (q.ownerPhone !== curPhone) return true;
            if (q.action === 'review_records' && q.payload && q.payload.type === 'extra') {
              const allDone = (q.payload.ids || []).every(function (id) {
                const srv = serverExtraMap.get(id);
                return srv && srv.status === q.payload.status;
              });
              return !allDone;
            }
            return true;
          });
          persistQueue();
        }

        app.recordsSyncReady = true;
        app.recordsSyncError = '';
        app.recordsLastUpdate = formatTimestamp(new Date());
        try { localStorage.setItem('tagaddod_last_sync_time', app.recordsLastUpdate); } catch {}
        app.syncStatusMessage = 'تم التحديث بنجاح (' + app.recordsLastUpdate + ')';
        return true;
      } catch (err) {
        const msg = (err && err.message) || 'تعذر الاتصال بخادم Google Sheets.';
        if (/انتهت الجلسة|Session|unauthorized/i.test(msg)) {
          try { localStorage.removeItem(APP_CONFIG.sessionKey); } catch {}
          app.state = Object.assign({}, EMPTY_STATE);
          persistState();
          app.view = 'auth';
        }
        app.recordsSyncError = msg;
        app.syncStatusMessage = msg;
        if (userInitiated) showToast(msg, 'error', 5500);
        return false;
      } finally {
        app.recordsSyncBusy = false;
        finishSheetTask(taskId);
        renderApp();
      }
    })();

    app.inFlightPull = promise;
    try { return await promise; } finally { app.inFlightPull = null; }
  }

  async function syncMutationQueue() {
    if (app.queueSyncBusy || !navigator.onLine) return;
    const token = sessionToken();
    const user = app.state.user;
    if (!token || !user) return;
    const curPhone = normalizePhone(user.phone);

    const pending = app.mutationQueue.filter(function (q) {
      return q.ownerPhone === curPhone && q.status === 'queued' && !q.hasAttempted;
    });
    if (pending.length === 0) return;

    app.queueSyncBusy = true;
    try {
      await queueServerMutation(async function () {
        let anySucceeded = false;
        for (let i = 0; i < pending.length; i += 1) {
          const item = pending[i];
          if (!navigator.onLine) break;
          const liveItem = app.mutationQueue.find(function (q) { return q.requestId === item.requestId; });
          if (!liveItem || liveItem.status !== 'queued') continue;

          const taskId = startSheetTask('write', getQueuedActionActiveLabel(item.action, item.payload));
          try {
            const payloadToSend = item.action === 'add_trip'
              ? Object.assign({}, item.payload, { timestamp: item.createdAt })
              : item.payload;

            await apiPost(item.action, payloadToSend, token, item.requestId);
            anySucceeded = true;
            app.mutationQueue = app.mutationQueue.filter(function (q) { return q.requestId !== item.requestId; });
            persistQueue();
          } catch (err) {
            const errMsg = (err && err.message) || 'تعذر المزامنة مع Google Sheets.';
            app.mutationQueue = app.mutationQueue.map(function (q) {
              return q.requestId === item.requestId
                ? Object.assign({}, q, { status: 'failed', hasAttempted: true, error: errMsg })
                : q;
            });
            persistQueue();
            showToast(errMsg, 'error', 5500);
          } finally {
            finishSheetTask(taskId);
          }
        }
        if (anySucceeded) {
          showToast('تم تأكيد الحفظ في Google Sheets.', 'success', 3200);
          await pullState(false);
        } else {
          renderApp();
        }
      });
    } finally {
      app.queueSyncBusy = false;
    }
  }

  function enqueueMutation(action, payload) {
    const user = app.state.user;
    if (!user) {
      showToast('سجّل الدخول أولاً.', 'warning');
      return null;
    }
    const curPhone = normalizePhone(user.phone);

    if (action === 'add_extra_day') {
      const targetPhone = normalizePhone(payload.repPhone || user.phone);
      const targetDate = String(payload.date || '').trim();
      const dupInQueue = app.mutationQueue.some(function (q) {
        return (
          q.action === 'add_extra_day' &&
          (q.status === 'queued' || q.status === 'failed') &&
          normalizePhone(q.payload.repPhone || q.ownerPhone) === targetPhone &&
          String(q.payload.date || '').trim() === targetDate
        );
      });
      const dupInState = app.state.extraDays.some(function (ex) {
        return normalizePhone(ex.ownerPhone) === targetPhone && String(ex.date || '').trim() === targetDate;
      });
      if (dupInQueue || dupInState) {
        showToast('لا يمكن تسجيل أكثر من يوم إضافي لنفس التاريخ (' + targetDate + ').', 'error', 5500);
        return null;
      }
    }

    const reqId = newRequestId();
    const recordId = 'local_' + reqId;
    const item = {
      requestId: reqId,
      localRecordId: recordId,
      ownerPhone: curPhone,
      ownerName: user.name,
      action: action,
      payload: payload,
      createdAt: new Date().toISOString(),
      status: 'queued',
      hasAttempted: false,
      error: '',
    };

    app.mutationQueue = [item].concat(app.mutationQueue);
    persistQueue();

    if (action === 'add_trip') recordFieldUsage('trip:place', [payload.place]);
    if (action === 'add_trip' || action === 'add_location' || action === 'add_settlement') {
      if (payload.client) recordFieldUsage('trip:client', [payload.client]);
      if (payload.clientName) recordFieldUsage('loc:client', [payload.clientName]);
    }
    if (action === 'add_location' && payload.place) recordFieldUsage('loc:place', [payload.place]);
    if (action === 'add_settlement' && Array.isArray(payload.expenses)) {
      recordFieldUsage('settlement:label', payload.expenses.map(function (e) { return e.label; }));
    }

    if (navigator.onLine) {
      showToast('تم تسجيل البيانات، جاري المزامنة مع Google Sheets...', 'info', 2500);
      syncMutationQueue();
    } else {
      showToast('تم الحفظ محلياً، وسيتم الإرسال تلقائياً فور عودة الإنترنت.', 'warning', 4500);
    }
    renderApp();
    return item;
  }

  async function runMutation(action, payload, successMessage) {
    const token = sessionToken();
    if (!token) {
      showToast('انتهت الجلسة، سجل الدخول مجدداً.', 'error');
      return false;
    }
    if (!navigator.onLine) {
      showToast('لا يوجد اتصال بالإنترنت.', 'error');
      return false;
    }
    const taskId = startSheetTask('write', getQueuedActionActiveLabel(action, payload));
    try {
      await queueServerMutation(function () {
        return apiPost(action, payload, token);
      });
      if (successMessage) showToast(successMessage, 'success');
      await pullState(false);
      return true;
    } catch (err) {
      showToast((err && err.message) || 'تعذر تنفيذ العملية.', 'error', 6000);
      return false;
    } finally {
      finishSheetTask(taskId);
    }
  }

  async function fetchAllTrips(fromDate, toDate) {
    const token = sessionToken();
    if (!token) throw new Error('انتهت الجلسة.');
    const taskId = startSheetTask('fetch', 'جاري تجميع كافة الرحلات من Google Sheets...');
    try {
      const all = [];
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages) {
        const res = await apiGet({
          action: 'trips',
          sessionToken: token,
          page: String(page),
          pageSize: '200',
          fromDate: fromDate || '',
          toDate: toDate || '',
        }, 12000);
        if (!res || !res.ok) throw new Error((res && res.error) || 'تعذر تحميل الرحلات.');
        const rows = Array.isArray(res.trips) ? res.trips : [];
        all.push.apply(all, rows);
        totalPages = Math.max(1, Math.ceil(Number(res.tripCount || rows.length) / 200));
        page += 1;
      }
      return all;
    } finally {
      finishSheetTask(taskId);
    }
  }

  async function fetchAllExtraDays(fromDate, toDate) {
    const token = sessionToken();
    if (!token) throw new Error('انتهت الجلسة.');
    const taskId = startSheetTask('fetch', 'جاري تجميع الأيام الإضافية من Google Sheets...');
    try {
      const all = [];
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages) {
        const res = await apiGet({
          action: 'extra_days',
          sessionToken: token,
          page: String(page),
          pageSize: '200',
          fromDate: fromDate || '',
          toDate: toDate || '',
        }, 12000);
        if (!res || !res.ok) throw new Error((res && res.error) || 'تعذر تحميل الأيام الإضافية.');
        const rows = Array.isArray(res.extraDays) ? res.extraDays : [];
        all.push.apply(all, rows);
        totalPages = Math.max(1, Math.ceil(Number(res.extraCount || rows.length) / 200));
        page += 1;
      }
      return all;
    } finally {
      finishSheetTask(taskId);
    }
  }

  // =========================================================================
  // النسخ الاحتياطي والدمج الآمن (Backup & Safe Merge)
  // =========================================================================
  async function handleExportBackup() {
    const token = sessionToken();
    if (!token) { showToast('سجل الدخول أولاً.', 'warning'); return; }
    if (!navigator.onLine) { showToast('التصدير الكامل يتطلب الاتصال بالإنترنت.', 'warning'); return; }
    const taskId = startSheetTask('fetch', 'جاري إنشاء نسخة احتياطية كاملة...');
    try {
      const res = await apiGet({ action: 'export_backup', sessionToken: token }, 25000);
      const payload = res && res.backup ? res.backup : {
        format: 'tagaddod-local-backup',
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        data: {
          accounts: app.state.accounts,
          locations: app.state.clientLocations,
          trips: await fetchAllTrips('', ''),
          extraDays: await fetchAllExtraDays('', ''),
          settlements: app.state.settlements,
          closeDays: app.state.closeDays,
        },
        localData: {
          dailyClosings: app.dailyClosings,
          basculeLedger: app.basculeLedger,
        },
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tagaddod-backup-' + getTodayDateString() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      showToast('تم تنزيل النسخة الاحتياطية بنجاح.', 'success');
    } catch (err) {
      showToast((err && err.message) || 'تعذر التصدير.', 'error');
    } finally {
      finishSheetTask(taskId);
    }
  }

  async function handlePrepareRestoreBackup(rawJsonText) {
    const parsed = JSON.parse(rawJsonText);
    if (!parsed || !parsed.data) throw new Error('صيغة ملف النسخة الاحتياطية غير صحيحة.');
    const d = parsed.data;
    const curAcc = new Set((app.state.accounts || []).map(function (a) { return normalizePhone(a.phone); }));
    const curLoc = new Set((app.state.clientLocations || []).map(function (l) { return String(l.clientName || '').trim().toLowerCase(); }));
    const curTrips = new Set((app.state.trips || []).map(function (t) { return normalizePhone(t.ownerPhone || t.repPhone) + '|' + t.date; }));
    const curExtra = new Set((app.state.extraDays || []).map(function (e) { return normalizePhone(e.ownerPhone) + '|' + e.date; }));
    const curSett = new Set((app.state.settlements || []).map(function (s) { return s.id || (normalizePhone(s.ownerPhone) + '|' + s.date); }));

    const newAccounts = (d.accounts || []).filter(function (a) { return !curAcc.has(normalizePhone(a.phone)); });
    const newLocations = (d.locations || []).filter(function (l) { return !curLoc.has(String(l.clientName || '').trim().toLowerCase()); });
    const newTrips = (d.trips || []).filter(function (t) { return !curTrips.has(normalizePhone(t.ownerPhone || t.repPhone) + '|' + t.date); });
    const newExtraDays = (d.extraDays || []).filter(function (e) { return !curExtra.has(normalizePhone(e.ownerPhone) + '|' + e.date); });
    const newSettlements = (d.settlements || []).filter(function (s) { return !curSett.has(s.id || (normalizePhone(s.ownerPhone) + '|' + s.date)); });

    return {
      backup: parsed,
      diff: {
        newAccounts: newAccounts,
        newLocations: newLocations,
        newTrips: newTrips,
        newExtraDays: newExtraDays,
        newSettlements: newSettlements,
        newDailyClosings: (parsed.localData && parsed.localData.dailyClosings) || [],
        newBasculeEntries: (parsed.localData && parsed.localData.basculeLedger && parsed.localData.basculeLedger.entries) || [],
      },
    };
  }

  async function handleExecuteRestoreBackup(backup, diff, onProgress) {
    const token = sessionToken();
    if (!token) throw new Error('انتهت الجلسة.');
    let added = 0;

    if (backup.format === 'tagaddod-sheets-backup') {
      onProgress(0, 1, 'جاري الدمج الآمن على Google Sheets...');
      const res = await queueServerMutation(function () {
        return apiPost('import_backup', {
          format: backup.format,
          schemaVersion: backup.schemaVersion,
          exportedAt: backup.exportedAt,
          data: backup.data,
        }, token, '', { sendTimeoutMs: 45000, maxPollAttempts: 45 });
      });
      if (res && res.counts) {
        Object.values(res.counts).forEach(function (c) {
          added += Number((c && c.imported) || 0) + Number((c && c.updated) || 0);
        });
      }
      onProgress(1, 1, 'اكتمل الدمج الآمن');
    } else {
      const total = diff.newAccounts.length + diff.newLocations.length + diff.newTrips.length + diff.newExtraDays.length + diff.newSettlements.length;
      let done = 0;
      await queueServerMutation(async function () {
        for (let i = 0; i < diff.newAccounts.length; i += 1) {
          const a = diff.newAccounts[i];
          try { await apiPost('add_account', { name: a.name, phone: a.phone, role: a.role }, token); added += 1; } catch {}
          done += 1; onProgress(done, total, 'إضافة حساب: ' + a.name);
        }
        for (let i = 0; i < diff.newLocations.length; i += 1) {
          const l = diff.newLocations[i];
          try { await apiPost('add_location', { clientName: l.clientName, place: l.place || '', mapsUrl: l.mapsUrl, notes: l.notes || '' }, token); added += 1; } catch {}
          done += 1; onProgress(done, total, 'إضافة موقع: ' + l.clientName);
        }
        for (let i = 0; i < diff.newTrips.length; i += 1) {
          const t = diff.newTrips[i];
          try { await apiPost('add_trip', { date: t.date, place: t.place, client: t.client, allowance: Number(t.allowance || app.state.allowance), repPhone: normalizePhone(t.ownerPhone || t.repPhone), timestamp: t.timestamp || new Date().toISOString() }, token); added += 1; } catch {}
          done += 1; onProgress(done, total, 'إضافة رحلة: ' + t.date);
        }
        for (let i = 0; i < diff.newExtraDays.length; i += 1) {
          const ex = diff.newExtraDays[i];
          try { await apiPost('add_extra_day', { date: ex.date, reason: ex.reason, repPhone: normalizePhone(ex.ownerPhone), proofData: '', proofName: '', proofType: '' }, token); added += 1; } catch {}
          done += 1; onProgress(done, total, 'إضافة يوم إضافي: ' + ex.date);
        }
        for (let i = 0; i < diff.newSettlements.length; i += 1) {
          const s = diff.newSettlements[i];
          try { await apiPost('add_settlement', { date: s.date, repPhone: normalizePhone(s.ownerPhone), repName: s.repName, receivedToday: Number(s.receivedToday || 0), priorBalance: Number(s.priorBalance || 0), expenses: s.expenses || [] }, token); added += 1; } catch {}
          done += 1; onProgress(done, total, 'إضافة تسوية: ' + s.date);
        }
      });
    }
    await pullState(false);
    showToast('اكتمل الدمج الآمن: تم إضافة ' + added + ' سجل جديد.', 'success', 5500);
  }

  // =========================================================================
  // مكونات الإدخال الذكي والكيبورد (FormAssist & SmartSuggestionInput)
  // =========================================================================
  function getWeightedSuggestions(fieldKey, extraList) {
    return getRankedFieldSuggestions(fieldKey, extraList);
  }

  function renderSmartSuggestionInput(opts) {
    const field = opts.field;
    const storeKey = opts.storeKey || field;
    const value = opts.value || '';
    const suggestions = opts.suggestions || [];
    const ranked = getRankedFieldSuggestions(storeKey, suggestions);
    const filtered = filterSuggestions(ranked, value, 8);

    const chipsHtml = filtered.length > 0
      ? '<div class="flex flex-wrap gap-1.5 mt-1.5" data-chips-for="' + escAttr(field) + '">' +
          filtered.map(function (s) {
            return (
              '<span class="inline-flex items-center rounded-lg border border-[#DDD4CA] dark:border-[#3A3035] bg-[#FAF8F5] dark:bg-[#1E191B] text-[11px] font-bold overflow-hidden">' +
                '<button type="button" data-smart-pick="' + escAttr(field) + '" data-store-key="' + escAttr(storeKey) + '" data-val="' + escAttr(s) + '" ' +
                  'class="px-2 py-1 hover:bg-[#FDF2F6] dark:hover:bg-[#2C141E] text-[#1E1A18] dark:text-[#F5F2F0] truncate max-w-[160px]">' +
                  esc(s) +
                '</button>' +
                '<button type="button" data-smart-dismiss="' + escAttr(field) + '" data-store-key="' + escAttr(storeKey) + '" data-val="' + escAttr(s) + '" ' +
                  'class="px-1.5 py-1 text-[#857A72] hover:text-red-600 border-s border-[#E5DDD5] dark:border-[#2C2428]" title="إخفاء الاقتراح">×</button>' +
              '</span>'
            );
          }).join('') +
        '</div>'
      : '<div data-chips-for="' + escAttr(field) + '"></div>';

    return (
      '<div class="relative">' +
        '<div class="relative">' +
          '<input type="' + escAttr(opts.inputType || 'text') + '" data-smart-input="' + escAttr(field) + '" data-store-key="' + escAttr(storeKey) + '" ' +
            'value="' + escAttr(value) + '" placeholder="' + escAttr(opts.placeholder || '') + '" ' +
            'class="' + escAttr(opts.inputClass || '') + ' pe-9" autocomplete="off" />' +
          '<button type="button" data-smart-clear="' + escAttr(field) + '" ' +
            'class="' + (value ? '' : 'hidden ') + 'absolute top-1/2 -translate-y-1/2 end-2 w-6 h-6 rounded-full bg-[#E5DDD5] dark:bg-[#2C2428] text-xs font-bold flex items-center justify-center">×</button>' +
        '</div>' +
        chipsHtml +
      '</div>'
    );
  }

  function refreshSmartFieldChrome(rootEl, field, value, suggestions, storeKey) {
    const clearBtn = rootEl.querySelector('[data-smart-clear="' + field + '"]');
    if (clearBtn) {
      if (value) clearBtn.classList.remove('hidden');
      else clearBtn.classList.add('hidden');
    }
    const chipsBox = rootEl.querySelector('[data-chips-for="' + field + '"]');
    if (chipsBox && suggestions) {
      const sk = storeKey || field;
      const ranked = getRankedFieldSuggestions(sk, suggestions);
      const filtered = filterSuggestions(ranked, value, 8);
      chipsBox.innerHTML = filtered.map(function (s) {
        return (
          '<span class="inline-flex items-center rounded-lg border border-[#DDD4CA] dark:border-[#3A3035] bg-[#FAF8F5] dark:bg-[#1E191B] text-[11px] font-bold overflow-hidden">' +
            '<button type="button" data-smart-pick="' + escAttr(field) + '" data-store-key="' + escAttr(sk) + '" data-val="' + escAttr(s) + '" ' +
              'class="px-2 py-1 hover:bg-[#FDF2F6] dark:hover:bg-[#2C141E] text-[#1E1A18] dark:text-[#F5F2F0] truncate max-w-[160px]">' +
              esc(s) +
            '</button>' +
            '<button type="button" data-smart-dismiss="' + escAttr(field) + '" data-store-key="' + escAttr(sk) + '" data-val="' + escAttr(s) + '" ' +
              'class="px-1.5 py-1 text-[#857A72] hover:text-red-600 border-s border-[#E5DDD5] dark:border-[#2C2428]" title="إخفاء الاقتراح">×</button>' +
          '</span>'
        );
      }).join('');
    }
    renderKeyboardDock();
  }

  const smartFieldRegistry = {};

  function bindSmartSuggestionField(rootEl, field, getVal, setVal, customStoreKey) {
    const storeKey = customStoreKey || field;
    const suggestions = getDynamicSuggestionsForStoreKey(storeKey);
    smartFieldRegistry[field] = {
      rootEl: rootEl,
      getVal: getVal,
      setVal: setVal,
      storeKey: storeKey,
      suggestions: suggestions,
    };

    const inp = rootEl.querySelector('[data-smart-input="' + field + '"]');
    if (!inp) return;

    inp.addEventListener('input', function () {
      setVal(inp.value);
      app.focusedSmartField = {
        field: field,
        storeKey: storeKey,
        value: inp.value,
        suggestions: suggestions,
      };
      refreshSmartFieldChrome(rootEl, field, inp.value, suggestions, storeKey);
    });

    inp.addEventListener('focus', function () {
      app.focusedSmartField = {
        field: field,
        storeKey: storeKey,
        value: inp.value,
        suggestions: suggestions,
      };
      renderKeyboardDock();
    });
  }

  function getDynamicSuggestionsForStoreKey(sk) {
    if (sk.includes('client') || sk === 'analysis:client' || sk === 'closing:client' || sk === 'bascule:client' || sk === 'trip:client' || sk === 'loc:client' || sk === 'disp:client') {
      return app.state.savedClients || [];
    }
    if (sk.includes('place') || sk === 'trip:place' || sk === 'loc:place' || sk === 'disp:place') {
      return app.state.savedPlaces || [];
    }
    if (sk === 'analysis:vehicle') {
      return window.TagaddodAnalysis ? window.TagaddodAnalysis.DEFAULT_VEHICLE_TYPES : ['جامبو', 'فنطاس', 'ربع نقل', 'اخرى'];
    }
    return [];
  }

  function renderKeyboardDock() {
    const dock = document.getElementById('keyboardSuggestionDockSlot');
    if (!dock) return;
    if (!app.keyboardOpen || !app.focusedSmartField) {
      dock.innerHTML = '';
      return;
    }
    const f = app.focusedSmartField;
    const ranked = getRankedFieldSuggestions(f.storeKey, f.suggestions);
    const items = filterSuggestions(ranked, f.value, 6);
    if (items.length === 0) {
      dock.innerHTML = '';
      return;
    }
    dock.innerHTML =
      '<div class="fixed bottom-0 left-0 right-0 z-[48] bg-white/95 dark:bg-[#161214]/95 backdrop-blur-md border-t border-[#E5DDD5] dark:border-[#2C2428] px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar shadow-lg">' +
        items.map(function (s) {
          return (
            '<button type="button" data-smart-pick="' + escAttr(f.field) + '" data-store-key="' + escAttr(f.storeKey) + '" data-val="' + escAttr(s) + '" ' +
              'class="shrink-0 px-3 py-1.5 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/30 text-xs font-bold text-[#6b102e] dark:text-amber-300">' +
              esc(s) +
            '</button>'
          );
        }).join('') +
      '</div>';
  }

  // مكون اختيار الصور المدمج (CompactPhotoPicker)
  function renderCompactPhotoPicker(opts) {
    const pid = opts.pickerId;
    const photos = opts.photos || [];
    const multi = Boolean(opts.multiple);
    const label = opts.label || 'إرفاق صورة';

    return (
      '<div class="space-y-2" data-photo-picker="' + escAttr(pid) + '">' +
        '<div class="flex flex-wrap items-center gap-2">' +
          '<label class="px-3 py-2 text-xs font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl cursor-pointer inline-flex items-center gap-1.5">' +
            icons.image('w-3.5 h-3.5') +
            '<span>' + esc(label) + '</span>' +
            '<input type="file" accept="image/*" ' + (multi ? 'multiple ' : '') + 'data-photo-input="' + escAttr(pid) + '" class="hidden" />' +
          '</label>' +
          '<label class="px-3 py-2 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] bg-[#FAF8F5] dark:bg-[#1E191B] rounded-xl cursor-pointer inline-flex items-center gap-1.5">' +
            '<span>كاميرا</span>' +
            '<input type="file" accept="image/*" capture="environment" data-photo-input="' + escAttr(pid) + '" class="hidden" />' +
          '</label>' +
          '<span class="text-[11px] font-mono-tabular text-[#6B625C]">(' + photos.length + ' مرفق)</span>' +
        '</div>' +
        (photos.length > 0
          ? '<div class="flex flex-wrap gap-2">' +
              photos.map(function (p, idx) {
                const safeSrc = safeHttpUrl(p.dataUrl || '');
                return (
                  '<div class="relative w-16 h-16 rounded-xl overflow-hidden border border-[#DDD4CA] dark:border-[#3A3035] bg-white">' +
                    (safeSrc
                      ? '<img src="' + escAttr(safeSrc) + '" data-action="open-lightbox" data-url="' + escAttr(safeSrc) + '" alt="" class="w-full h-full object-cover cursor-pointer" />'
                      : '') +
                    '<button type="button" data-photo-remove="' + escAttr(pid) + '" data-idx="' + idx + '" class="absolute top-0.5 end-0.5 w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center shadow">×</button>' +
                  '</div>'
                );
              }).join('') +
            '</div>'
          : '') +
      '</div>'
    );
  }

  function bindCompactPhotoPicker(rootEl, pid, getPhotos, setPhotos) {
    const inputs = rootEl.querySelectorAll('[data-photo-input="' + pid + '"]');
    inputs.forEach(function (inp) {
      inp.addEventListener('change', async function () {
        const files = Array.from(inp.files || []);
        if (files.length === 0) return;
        try {
          const processed = await Promise.all(files.map(readProofImage));
          const current = inp.hasAttribute('multiple') ? getPhotos().slice() : [];
          setPhotos(current.concat(processed));
          rerender();
        } catch (err) {
          showToast((err && err.message) || 'تعذر تجهيز الصورة.', 'error');
        } finally {
          inp.value = '';
        }
      });
    });

    const box = rootEl.querySelector('[data-photo-picker="' + pid + '"]');
    if (box) {
      box.addEventListener('click', function (e) {
        const rm = e.target.closest ? e.target.closest('[data-photo-remove="' + pid + '"]') : null;
        if (!rm) return;
        const idx = Number(rm.dataset.idx);
        const next = getPhotos().slice();
        next.splice(idx, 1);
        setPhotos(next);
        rerender();
      });
    }
  }

  // =========================================================================
  // الشاشات الرئيسية: الرئيسية، الدخول، حسابي، الإشعارات العائمة، التحديث
  // =========================================================================
  function renderFloatingAnnouncements() {
    const user = app.state.user;
    if (!user) return '';
    const today = getTodayDateString();
    const curPhone = normalizePhone(user.phone);
    const curQueue = getCurrentUserQueue();

    const offlineItems = curQueue.filter(function (q) {
      return q.status === 'queued' || q.status === 'failed';
    });
    const offlineSig = offlineItems.map(function (i) { return i.requestId + ':' + i.status; }).join('|');
    const showOfflineBanner = offlineItems.length > 0 && app.dismissedOfflineSig !== offlineSig;

    const hasTodayTripInQueue = curQueue.some(function (q) {
      return q.action === 'add_trip' && String(q.payload && q.payload.date || '') === today;
    });
    const hasTodayTripInSheet = app.state.trips.some(function (t) {
      return normalizePhone(t.ownerPhone || t.repPhone) === curPhone && String(t.date || '') === today;
    });
    const reminderKey = curPhone + '|' + today;
    const showTripReminder =
      !app.recordsSyncBusy &&
      app.recordsSyncReady &&
      !hasTodayTripInQueue &&
      !hasTodayTripInSheet &&
      app.activeTab !== 'newTripTab' &&
      app.dismissedTripReminderKey !== reminderKey;

    if (!showOfflineBanner && !showTripReminder) return '';

    return (
      '<div class="space-y-2.5">' +
        (showTripReminder
          ? '<div class="rounded-2xl p-3.5 sm:p-4 bg-gradient-to-l from-amber-50 to-white dark:from-[#2B1F0A] dark:to-[#161214] border-2 border-amber-500/70 shadow-sm flex flex-wrap items-center justify-between gap-3">' +
              '<div class="flex items-center gap-2.5">' +
                '<span class="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">' + icons.routeAllowance('w-4 h-4') + '</span>' +
                '<div>' +
                  '<p class="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-200">تنبيه: لم تسجل بدل السفر لليوم (' + esc(today) + ') حتى الآن</p>' +
                  '<p class="text-[11px] text-amber-800/80 dark:text-amber-300/80">اضغط لتسجيل بدل سفرك قبل إغلاق اليوم.</p>' +
                '</div>' +
              '</div>' +
              '<div class="flex items-center gap-2">' +
                '<button type="button" data-action="nav-tab" data-tab="newTripTab" class="px-3.5 py-1.5 text-xs font-extrabold text-white bg-amber-600 hover:bg-amber-700 rounded-xl">تسجيل الآن</button>' +
                '<button type="button" data-action="dismiss-trip-reminder" data-key="' + escAttr(reminderKey) + '" class="p-1.5 text-amber-700 hover:bg-amber-100 rounded-lg" title="إخفاء مؤقتاً">' + icons.x('w-4 h-4') + '</button>' +
              '</div>' +
            '</div>'
          : '') +

        (showOfflineBanner
          ? '<div class="rounded-2xl p-3.5 bg-white dark:bg-[#161214] border-2 border-[#6b102e]/60 dark:border-amber-400/60 shadow-sm space-y-2">' +
              '<div class="flex flex-wrap items-center justify-between gap-2">' +
                '<p class="text-xs font-extrabold text-[#6b102e] dark:text-amber-300">عمليات معلّقة بانتظار المزامنة (' + offlineItems.length + ')</p>' +
                '<div class="flex items-center gap-2">' +
                  '<button type="button" data-action="sync-queue-now" class="px-3 py-1 text-xs font-bold text-white bg-[#6b102e] rounded-lg">مزامنة الآن</button>' +
                  '<button type="button" data-action="dismiss-offline-banner" data-sig="' + escAttr(offlineSig) + '" class="p-1 text-[#7A6F67]">' + icons.x('w-4 h-4') + '</button>' +
                '</div>' +
              '</div>' +
              '<div class="space-y-1">' +
                offlineItems.slice(0, 4).map(function (q) {
                  const desc = describeQueuedMutation(q.action, q.payload);
                  return (
                    '<div class="flex items-center justify-between gap-2 text-[11px] bg-[#FAF8F5] dark:bg-[#1E191B] px-2.5 py-1.5 rounded-lg">' +
                      '<span class="truncate font-bold">' + esc(desc.label) + (q.error ? ' — ' + esc(q.error) : '') + '</span>' +
                      '<div class="inline-flex items-center gap-1.5 shrink-0">' +
                        '<button type="button" data-action="queue-retry" data-qid="' + escAttr(q.requestId) + '" class="px-2 py-0.5 bg-neutral-200 dark:bg-neutral-800 rounded font-bold">إعادة</button>' +
                        '<button type="button" data-action="queue-remove" data-qid="' + escAttr(q.requestId) + '" class="text-red-600 font-bold">حذف</button>' +
                      '</div>' +
                    '</div>'
                  );
                }).join('') +
              '</div>' +
            '</div>'
          : '') +
      '</div>'
    );
  }

  function renderHomeView() {
    const user = app.state.user;
    const isAdmin = Boolean(user && user.role === 'admin');
    const cards = [
      { id: 'analysisTab', title: 'تحليل العينات', desc: 'حساب نسب المياه والشوائب والخصم ومشاركة الصورة', img: './assets/images/lab_beaker_tagaddod_1796758674034.jpg', icon: icons.oilBeaker('w-5 h-5'), accent: 'border-emerald-500/70' },
      { id: 'dailyClosingTab', title: 'تقفيل اليوم', desc: 'الكميات المطلوبة والمستلمة والفواتير والإكرامية', img: './assets/images/closing_invoice_shift_1796759440163.jpg', icon: icons.dailyClosing('w-5 h-5'), accent: 'border-[#6b102e]/70' },
      { id: 'basculeTollsTab', title: 'البسكول والكارتات', desc: 'خصم الميزان والكارتات ومتابعة رصيد العهدة', img: './assets/images/bascule_scale_booth_1796759441520.jpg', icon: icons.basculeToll('w-5 h-5'), accent: 'border-amber-500/70' },
      { id: 'newTripTab', title: 'تسجيل بدل السفر', desc: 'إثبات خط السير اليومي وقيمة بدل السفر', img: './assets/images/trip_delta_highway_1796759442206.jpg', icon: icons.routeAllowance('w-5 h-5'), accent: 'border-blue-500/70' },
      { id: 'extraDayTab', title: 'يوم عمل إضافي', desc: 'تسجيل طلب يوم عمل إضافي مع صورة الإثبات', img: './assets/images/extra_shift_overtime_1796759442898.jpg', icon: icons.extraShift('w-5 h-5'), accent: 'border-orange-500/70' },
      { id: 'locationsTab', title: 'مواقع العملاء', desc: 'حفظ ومشاركة روابط الخرائط GPS للعملاء', img: './assets/images/client_gps_pin_1796759442003.jpg', icon: icons.clientGps('w-5 h-5'), accent: 'border-teal-500/70' },
      { id: 'settlementTab', title: 'تسوية العهدة', desc: 'جرد المصروفات اليومية ومشاركة صورة التسوية', img: './assets/images/cash_custody_settlement_1796759443640.jpg', icon: icons.settlementWallet('w-5 h-5'), accent: 'border-rose-500/70' },
      { id: 'recordsTab', title: 'السجلات وملخص الشهر', desc: 'ملخص الشهر، الكميات المستلمة، وسجلات الرحلات', img: './assets/images/settlement_fleet_tagaddod_1796758675651.jpg', icon: icons.recordsLedger('w-5 h-5'), accent: 'border-indigo-500/70', badge: isAdmin ? app.state.pendingExtraCount : 0 },
    ];
    if (isAdmin) {
      cards.push({ id: 'dispatchTab', title: 'أمر تحرك سيارة', desc: 'توزيع السيارات وإرسال أوامر الحركة واتساب', img: './assets/images/telecom_dispatch_card_1796847735836.jpg', icon: icons.dispatchSend('w-5 h-5'), accent: 'border-[#6b102e]/80' });
      cards.push({ id: 'adminTab', title: 'إدارة النظام', desc: 'إدارة الحسابات، البدل، الإحصائيات والنسخ الاحتياطي', img: './assets/images/hero_fleet_superapp_1796847734728.jpg', icon: icons.fleetAdmin('w-5 h-5'), accent: 'border-amber-500/80' });
    }

    return (
      '<div class="space-y-6">' +
        '<section class="relative overflow-hidden rounded-3xl border-2 border-[#6b102e]/30 dark:border-amber-400/30 bg-[#1B070E] text-white shadow-lg">' +
          '<img src="' + HERO_TRUCK_IMAGE_URL + '" alt="أسطول TAGADDOD" class="w-full h-52 sm:h-64 object-cover object-center opacity-85" />' +
          '<div class="absolute inset-0 bg-gradient-to-t from-[#230710]/95 via-[#230710]/45 to-transparent"></div>' +
          '<div class="absolute bottom-0 inset-x-0 p-4 sm:p-6 flex flex-wrap items-end justify-between gap-3">' +
            '<div class="flex items-center gap-3">' +
              '<img src="' + BRAND_LOGO_URL + '" alt="TAGADDOD" class="w-12 h-12 rounded-2xl bg-white p-1 object-contain shadow" />' +
              '<div>' +
                '<span class="inline-block px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide rounded-full bg-amber-400 text-[#230710]">TAGADDOD · Delta Fleet</span>' +
                '<h1 class="text-lg sm:text-2xl font-extrabold mt-1">أهلاً ' + esc(user ? user.name : 'بك في مشغلي الحركة') + '</h1>' +
                '<p class="text-xs text-white/85">إدارة تحاليل العينات، التقفيل اليومي، بدل السفر والعهدة في مكان واحد.</p>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">' +
          cards.map(function (c) {
            return (
              '<button type="button" data-action="nav-tab" data-tab="' + escAttr(c.id) + '" ' +
                'class="group relative overflow-hidden text-start bg-white dark:bg-[#161214] border-2 ' + c.accent + ' rounded-2xl p-4 shadow-2xs hover:shadow-md transition-all">' +
                '<img src="' + escAttr(c.img) + '" alt="" class="absolute inset-0 w-full h-full object-cover opacity-[0.07] dark:opacity-[0.12] group-hover:scale-105 transition-transform duration-300 pointer-events-none" />' +
                '<div class="relative z-10 flex items-start justify-between gap-3">' +
                  '<div class="flex items-start gap-3">' +
                    '<span class="w-11 h-11 rounded-2xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/20 text-[#6b102e] dark:text-amber-300 flex items-center justify-center shrink-0">' +
                      c.icon +
                    '</span>' +
                    '<div>' +
                      '<h2 class="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">' + esc(c.title) + '</h2>' +
                      '<p class="text-xs text-[#6B625C] dark:text-[#A89E96] mt-0.5 leading-relaxed">' + esc(c.desc) + '</p>' +
                    '</div>' +
                  '</div>' +
                  (c.badge && c.badge > 0
                    ? '<span class="px-2 py-0.5 text-xs font-extrabold font-mono-tabular bg-red-600 text-white rounded-full shrink-0">' + c.badge + '</span>'
                    : '') +
                '</div>' +
              '</button>'
            );
          }).join('') +
        '</div>' +
      '</div>'
    );
  }

  function renderLoginView() {
    return (
      '<div class="min-h-screen flex items-center justify-center p-4 bg-[#F7F5F2] dark:bg-[#0D0A0B]">' +
        '<div class="w-full max-w-md bg-white dark:bg-[#161214] border-2 border-[#6b102e]/30 rounded-3xl p-6 shadow-xl space-y-5">' +
          '<div class="text-center space-y-2">' +
            '<img src="' + BRAND_LOGO_URL + '" alt="TAGADDOD" class="w-16 h-16 mx-auto rounded-2xl object-contain bg-[#FAF8F5] p-1.5 border border-[#E5DDD5]" />' +
            '<h1 class="text-xl font-extrabold text-[#6b102e] dark:text-amber-300">تسجيل الدخول — مشغلي الحركة</h1>' +
            '<p class="text-xs text-[#6B625C] dark:text-[#A89E96]">أدخل رقم الهاتف المسجل والرقم السري للمتابعة.</p>' +
          '</div>' +

          '<form id="loginForm" class="space-y-3.5">' +
            '<label class="block text-xs font-extrabold space-y-1.5">' +
              '<span>رقم الهاتف</span>' +
              '<input type="tel" dir="ltr" data-field="login-phone" value="' + escAttr(app.loginForm.phone) + '" placeholder="01xxxxxxxxx" required class="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
            '</label>' +

            (!app.firstLoginMode
              ? '<label class="block text-xs font-extrabold space-y-1.5">' +
                  '<span>الرقم السري</span>' +
                  '<input type="password" data-field="login-password" value="' + escAttr(app.loginForm.password) + '" placeholder="••••••" required class="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                '</label>'
              : '<div class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 space-y-2.5">' +
                  '<p class="text-xs font-extrabold text-amber-800 dark:text-amber-300">أول تسجيل دخول: أنشئ رقماً سرياً (4 أرقام على الأقل)</p>' +
                  '<input type="password" data-field="login-new-pass" value="' + escAttr(app.loginForm.newPassword) + '" placeholder="الرقم السري الجديد" required class="w-full px-3 py-2 text-sm bg-white dark:bg-[#161214] border rounded-xl" />' +
                  '<input type="password" data-field="login-confirm-pass" value="' + escAttr(app.loginForm.confirmPassword) + '" placeholder="تأكيد الرقم السري" required class="w-full px-3 py-2 text-sm bg-white dark:bg-[#161214] border rounded-xl" />' +
                '</div>') +

            '<button type="submit" ' + (app.loginBusy ? 'disabled ' : '') + 'class="w-full py-3 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl">' +
              (app.loginBusy ? 'جاري التحقق من الحساب...' : (app.firstLoginMode ? 'تفعيل الحساب والدخول' : 'دخول')) +
            '</button>' +
          '</form>' +

          '<button type="button" data-action="back-to-app" class="w-full py-2 text-xs font-bold text-[#6B625C] hover:text-[#6b102e]">العودة بدون تسجيل (تحليل العينات فقط)</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderProfileView() {
    const user = app.state.user;
    if (!user) return '';
    const avatarSrc = safeHttpUrl(app.profileForm.avatar || user.avatar || '');

    return (
      '<div class="max-w-2xl mx-auto p-4 sm:p-6 space-y-5">' +
        '<div class="flex items-center justify-between">' +
          '<h1 class="text-lg font-extrabold">حسابي وبيانات المندوب</h1>' +
          '<button type="button" data-action="back-to-app" class="px-3.5 py-2 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl inline-flex items-center gap-1">' +
            icons.arrowRight('w-4 h-4') + '<span>رجوع للتطبيق</span>' +
          '</button>' +
        '</div>' +

        '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-5 space-y-4">' +
          '<div class="flex items-center gap-4">' +
            '<div class="w-16 h-16 rounded-2xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/25 overflow-hidden flex items-center justify-center shrink-0">' +
              (avatarSrc ? '<img src="' + escAttr(avatarSrc) + '" alt="" class="w-full h-full object-cover" />' : icons.headerProfileBadge('w-8 h-8 text-[#6b102e]')) +
            '</div>' +
            '<div>' +
              '<p class="text-base font-extrabold">' + esc(user.name) + '</p>' +
              '<p class="text-xs font-mono-tabular text-[#6B625C]">' + esc(normalizePhone(user.phone)) + ' · ' + (user.role === 'admin' ? 'مشرف' : 'مندوب') + '</p>' +
              '<label class="inline-block mt-1.5 text-xs font-bold text-[#6b102e] dark:text-amber-300 cursor-pointer underline">تغيير الصورة الشخصية<input type="file" accept="image/*" data-field="prof-avatar" class="hidden" /></label>' +
            '</div>' +
          '</div>' +

          '<form id="profileForm" class="space-y-3">' +
            '<label class="block text-xs font-extrabold space-y-1"><span>الاسم</span><input type="text" data-field="prof-name" value="' + escAttr(app.profileForm.name || user.name) + '" class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border rounded-xl" /></label>' +
            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#E5DDD5] dark:border-[#2C2428]">' +
              '<input type="password" data-field="prof-cur-pass" value="' + escAttr(app.profileForm.currentPassword) + '" placeholder="كلمة السر الحالية" class="px-3 py-2 text-xs bg-[#FAF8F5] dark:bg-[#1E191B] border rounded-xl" />' +
              '<input type="password" data-field="prof-new-pass" value="' + escAttr(app.profileForm.newPassword) + '" placeholder="كلمة السر الجديدة" class="px-3 py-2 text-xs bg-[#FAF8F5] dark:bg-[#1E191B] border rounded-xl" />' +
              '<input type="password" data-field="prof-conf-pass" value="' + escAttr(app.profileForm.confirmPassword) + '" placeholder="تأكيد الجديدة" class="px-3 py-2 text-xs bg-[#FAF8F5] dark:bg-[#1E191B] border rounded-xl" />' +
            '</div>' +
            '<div class="flex flex-wrap items-center justify-between gap-2 pt-2">' +
              '<button type="submit" ' + (app.profileForm.busy ? 'disabled ' : '') + 'class="px-5 py-2.5 text-xs font-extrabold text-white bg-[#6b102e] rounded-xl">حفظ التعديلات</button>' +
              '<button type="button" data-action="logout" class="px-4 py-2.5 text-xs font-extrabold text-red-700 bg-red-50 border border-red-200 rounded-xl">تسجيل الخروج</button>' +
            '</div>' +
          '</form>' +
        '</section>' +
      '</div>'
    );
  }

  function renderUpdateModal() {
    const u = app.updateState;
    if (!u) return '';
    return (
      '<div class="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">' +
        '<div role="dialog" aria-modal="true" class="w-full max-w-md bg-white dark:bg-[#161214] border-2 border-[#6b102e]/50 rounded-2xl p-5 shadow-2xl space-y-4">' +
          '<h3 class="text-base font-extrabold text-[#6b102e] dark:text-amber-300">' +
            (u.stage === 'completed' ? 'تم التحديث إلى الإصدار v' + esc(u.version) : 'يتوفر إصدار جديد للتطبيق (v' + esc(u.version) + ')') +
          '</h3>' +
          (u.notes ? '<p class="text-xs text-[#5E554F] dark:text-[#B5ABA3] whitespace-pre-wrap">' + esc(u.notes) + '</p>' : '') +
          (u.stage === 'installing'
            ? '<div class="space-y-1.5"><div class="h-2 rounded-full bg-[#EFEAE3] overflow-hidden"><div class="h-full bg-[#6b102e] transition-all" style="width:' + u.progress + '%"></div></div><p class="text-xs font-mono-tabular">جاري التثبيت... ' + u.progress + '%</p></div>'
            : '<div class="flex flex-wrap gap-2">' +
                (u.stage === 'prompt' ? '<button type="button" data-action="install-update" class="flex-1 py-2.5 text-xs font-extrabold text-white bg-[#6b102e] rounded-xl">تحديث فوري الآن</button>' : '') +
                (u.apkUrl ? '<button type="button" data-action="download-apk" class="py-2.5 px-4 text-xs font-bold border border-[#DDD4CA] rounded-xl">تنزيل APK</button>' : '') +
                '<button type="button" data-action="close-update-modal" class="py-2.5 px-4 text-xs font-bold border border-[#DDD4CA] rounded-xl">إغلاق</button>' +
              '</div>') +
        '</div>' +
      '</div>'
    );
  }

  function renderLightboxModal() {
    if (!app.lightboxUrl) return '';
    return (
      '<div data-action="close-lightbox" class="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4">' +
        '<button type="button" data-action="close-lightbox" class="absolute top-4 end-4 p-2 rounded-full bg-white/15 text-white">' + icons.x('w-5 h-5') + '</button>' +
        '<img src="' + escAttr(app.lightboxUrl) + '" alt="معاينة الصورة" class="max-w-full max-h-[88vh] rounded-2xl shadow-2xl object-contain" />' +
      '</div>'
    );
  }

  function renderFloatingStatusPill() {
    const slot = document.getElementById('floatingStatusPillSlot');
    if (!slot) return;
    const curQueue = getCurrentUserQueue();
    const activeTask = app.sheetTasks[app.sheetTasks.length - 1] || null;
    const pullOrFetchTask = app.sheetTasks.slice().reverse().find(function (t) { return t.kind === 'pull' || t.kind === 'fetch'; });
    const writeTask = app.sheetTasks.slice().reverse().find(function (t) { return t.kind === 'write'; });
    const pendingQueued = app.online ? curQueue.filter(function (q) { return q.status === 'queued' && !q.hasAttempted; }) : [];
    const activeQueuedTotal = app.online ? curQueue.filter(function (q) { return q.status === 'queued'; }).length : 0;

    if (!activeTask && pendingQueued.length === 0) {
      slot.innerHTML = '';
      return;
    }

    let primary = (activeTask && activeTask.label) || 'جاري المزامنة مع Google Sheets...';
    let secondary = '';

    if (pullOrFetchTask && writeTask) {
      primary = pullOrFetchTask.label;
      secondary = 'التالي للتنفيذ: ' + writeTask.label.replace(/^جاري\s+/, '').replace(/\s+في Google Sheets\.\.\.$/, '').replace(/\.\.\.$/, '');
    } else if (pullOrFetchTask && pendingQueued.length > 0) {
      const nextShort = getQueuedActionShortLabel(pendingQueued[0].action, pendingQueued[0].payload);
      primary = pullOrFetchTask.label;
      secondary = pendingQueued.length > 1 ? ('التالي للتنفيذ: ' + nextShort + ' (+' + (pendingQueued.length - 1) + ')') : ('التالي للتنفيذ: ' + nextShort);
    } else if (writeTask && activeQueuedTotal > 1) {
      secondary = 'متبقي ' + (activeQueuedTotal - 1) + ' إجراء في الانتظار';
    } else if (!activeTask && pendingQueued.length > 0) {
      primary = getQueuedActionActiveLabel(pendingQueued[0].action, pendingQueued[0].payload);
      if (pendingQueued.length > 1) secondary = 'متبقي ' + (pendingQueued.length - 1) + ' إجراء في الانتظار';
    }

    slot.innerHTML =
      '<div role="status" aria-live="polite" class="fixed ' + (app.keyboardOpen ? 'bottom-14' : 'bottom-[74px]') + ' lg:bottom-5 left-1/2 -translate-x-1/2 z-[46] max-w-[92vw] pointer-events-none">' +
        '<div class="bg-[#230B13]/95 dark:bg-[#1E161A]/95 backdrop-blur-md text-white border border-amber-400/55 rounded-2xl px-3.5 py-2 shadow-[0_8px_24px_rgba(20,5,10,0.38)] flex items-center gap-2.5">' +
          '<span class="text-amber-300 animate-spin shrink-0">' + icons.loader2('w-4 h-4') + '</span>' +
          '<div class="min-w-0 text-start">' +
            '<p class="text-[11.5px] sm:text-xs font-extrabold leading-tight truncate">' + esc(primary) + '</p>' +
            (secondary ? '<p class="text-[10px] font-bold text-amber-200/95 leading-tight mt-0.5 truncate">' + esc(secondary) + '</p>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function renderToastSlot() {
    const slot = document.getElementById('toastSlot');
    if (!slot) return;
    if (!app.toast) {
      slot.innerHTML = '';
      return;
    }
    const curQueue = getCurrentUserQueue();
    const hasPill = app.sheetTasks.length > 0 || (app.online && curQueue.some(function (q) { return q.status === 'queued' && !q.hasAttempted; }));
    const posClass = hasPill
      ? (app.keyboardOpen ? 'bottom-[116px] lg:bottom-[74px]' : 'bottom-[132px] lg:bottom-[74px]')
      : 'bottom-20 lg:bottom-6';
    const bgClass =
      app.toast.kind === 'success' ? 'bg-emerald-700'
      : app.toast.kind === 'warning' ? 'bg-amber-700'
      : app.toast.kind === 'error' ? 'bg-red-700'
      : 'bg-[#1E1A18]';

    slot.innerHTML =
      '<div role="status" aria-live="polite" class="fixed ' + posClass + ' left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white shadow-lg max-w-[92vw] text-center transition-all ' + bgClass + '">' +
        esc(app.toast.message) +
      '</div>';
  }

  // =========================================================================
  // حفظ Focus واستعادته عند إعادة الرسم الكامل
  // =========================================================================
  function captureFocusState() {
    const el = document.activeElement;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' && el.tagName !== 'SELECT')) return null;
    const key = el.dataset && (el.dataset.smartInput ? 'smart:' + el.dataset.smartInput : el.dataset.field ? 'field:' + el.dataset.field : '');
    if (!key) return null;
    return {
      key: key,
      start: typeof el.selectionStart === 'number' ? el.selectionStart : null,
      end: typeof el.selectionEnd === 'number' ? el.selectionEnd : null,
    };
  }

  function restoreFocusState(snap) {
    if (!snap) return;
    let el = null;
    if (snap.key.startsWith('smart:')) {
      el = document.querySelector('[data-smart-input="' + snap.key.slice(6) + '"]');
    } else if (snap.key.startsWith('field:')) {
      el = document.querySelector('[data-field="' + snap.key.slice(6) + '"]');
    }
    if (el) {
      el.focus({ preventScroll: true });
      if (snap.start !== null && typeof el.setSelectionRange === 'function') {
        try { el.setSelectionRange(snap.start, snap.end); } catch {}
      }
    }
  }

  function rerenderKeepingFocus() {
    const snap = captureFocusState();
    renderApp();
    restoreFocusState(snap);
  }

  function rerender() {
    renderApp();
  }

  // =========================================================================
  // الرندر الرئيسي وربط الأحداث
  // =========================================================================
  function buildAppContext() {
    const user = app.state.user;
    const isAdmin = Boolean(user && user.role === 'admin');
    const curPhone = normalizePhone(user && user.phone);
    const curQueue = getCurrentUserQueue();

    const queuedTrips = curQueue.filter(function (q) { return q.action === 'add_trip' && (q.status === 'queued' || q.status === 'failed'); })
      .map(function (q) {
        return {
          id: q.localRecordId,
          repName: q.ownerName,
          ownerPhone: q.ownerPhone,
          date: q.payload.date,
          place: q.payload.place,
          client: q.payload.client,
          allowance: app.state.allowance,
          timestamp: q.createdAt,
          isLocalQueue: true,
        };
      });

    const queuedExtraDays = curQueue.filter(function (q) { return q.action === 'add_extra_day' && (q.status === 'queued' || q.status === 'failed'); })
      .map(function (q) {
        return {
          id: q.localRecordId,
          repName: q.ownerName,
          ownerPhone: q.ownerPhone,
          date: q.payload.date,
          reason: q.payload.reason,
          proofData: q.payload.proofData,
          timestamp: q.createdAt,
          status: q.status === 'failed' ? 'sync-failed' : 'sync-pending',
          isLocalQueue: true,
        };
      });

    const queuedLocations = curQueue.filter(function (q) { return q.action === 'add_location' && (q.status === 'queued' || q.status === 'failed'); })
      .map(function (q) {
        return {
          id: q.localRecordId,
          ownerPhone: q.ownerPhone,
          clientName: q.payload.clientName,
          place: q.payload.place || '',
          mapsUrl: q.payload.mapsUrl,
          notes: q.payload.notes || '',
          isLocalQueue: true,
        };
      });

    const queuedSettlements = curQueue.filter(function (q) { return q.action === 'add_settlement' && (q.status === 'queued' || q.status === 'failed'); })
      .map(function (q) {
        const expSum = (q.payload.expenses || []).reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
        const totalExp = expSum + Number(q.payload.gratuity || 0);
        const totalAvail = Number(q.payload.priorBalance || 0) + Number(q.payload.receivedToday || 0);
        return {
          id: q.localRecordId,
          repName: q.payload.repName || q.ownerName,
          ownerPhone: q.ownerPhone,
          date: q.payload.date,
          receivedToday: q.payload.receivedToday,
          priorBalance: q.payload.priorBalance,
          totalExpenses: totalExp,
          remaining: totalAvail - totalExp,
          isLocalQueue: true,
        };
      });

    const queuedCloseDays = curQueue.filter(function (q) { return q.action === 'add_close_day' && (q.status === 'queued' || q.status === 'failed'); })
      .map(function (q) {
        return Object.assign({}, q.payload, {
          id: q.localRecordId,
          ownerPhone: q.ownerPhone,
          repName: q.ownerName,
          isLocalQueue: true,
        });
      });

    return {
      user: user,
      isAdmin: isAdmin,
      curPhone: curPhone,
      curQueue: curQueue,
      queuedTrips: queuedTrips,
      queuedExtraDays: queuedExtraDays,
      queuedLocations: queuedLocations,
      queuedSettlements: queuedSettlements,
      queuedCloseDays: queuedCloseDays,
      weightedClients: getWeightedSuggestions('trip:client', app.state.savedClients),
      weightedPlaces: getWeightedSuggestions('trip:place', app.state.savedPlaces),
    };
  }

  function renderMainContent(ctx) {
    if (app.activeTab === 'homeTab') return renderHomeView();

    if (app.activeTab === 'analysisTab' && window.TagaddodAnalysis) {
      return window.TagaddodAnalysis.render({
        user: ctx.user,
        logoUrl: BRAND_LOGO_URL,
        savedClients: getWeightedSuggestions('analysis:client', app.state.savedClients),
        savedVehicles: getWeightedSuggestions('analysis:vehicle', window.TagaddodAnalysis.DEFAULT_VEHICLE_TYPES),
        clientLocations: [].concat(ctx.queuedLocations, app.state.clientLocations),
      });
    }

    const V = window.TagaddodViews;
    if (!V) return '';

    if (app.activeTab === 'dailyClosingTab') {
      return V.renderDailyClosing({
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        savedClients: getWeightedSuggestions('closing:client', app.state.savedClients),
        savedTrucks: getWeightedSuggestions('closing:truck', []),
        closings: app.dailyClosings,
        sheetCloseDays: app.state.closeDays,
        queuedCloseDays: ctx.queuedCloseDays,
      });
    }

    if (app.activeTab === 'basculeTollsTab') {
      return V.renderBasculeTolls({
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        savedClients: getWeightedSuggestions('bascule:client', app.state.savedClients),
        savedTollLabels: getWeightedSuggestions('bascule:tollLabel', []),
        ledger: app.basculeLedger,
        sheetCustodySettlements: app.state.custodySettlements,
      });
    }

    if (app.activeTab === 'newTripTab' && ctx.user) {
      return V.renderTripForm({
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        accounts: app.state.accounts,
        allowance: app.state.allowance,
        savedPlaces: ctx.weightedPlaces,
        savedClients: ctx.weightedClients,
        clientLocations: [].concat(ctx.queuedLocations, app.state.clientLocations),
        trips: app.state.trips,
        currentUserQueue: ctx.curQueue,
      });
    }

    if (app.activeTab === 'extraDayTab' && ctx.user) {
      return V.renderExtraDayForm({
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        accounts: app.state.accounts,
        extraDays: app.state.extraDays,
        currentUserQueue: ctx.curQueue,
      });
    }

    if (app.activeTab === 'locationsTab' && ctx.user) {
      return V.renderLocations({
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        savedPlaces: ctx.weightedPlaces,
        savedClients: ctx.weightedClients,
        clientLocations: app.state.clientLocations,
        queuedLocations: ctx.queuedLocations,
      });
    }

    if (app.activeTab === 'settlementTab' && ctx.user) {
      return V.renderSettlement({
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        accounts: app.state.accounts,
        savedLabels: getWeightedSuggestions('settlement:label', []),
        settlements: app.state.settlements,
        queuedSettlements: ctx.queuedSettlements,
        logoUrl: BRAND_LOGO_URL,
      });
    }

    if (app.activeTab === 'recordsTab' && ctx.user) {
      return V.renderRecords({
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        subView: app.recordsSubView,
        trips: app.state.trips,
        tripCount: app.state.tripCount,
        tripAllowanceTotal: app.state.tripAllowanceTotal,
        queuedTrips: ctx.queuedTrips,
        currentPage: app.currentPage,
        extraDays: app.state.extraDays,
        extraCount: app.state.extraCount,
        pendingExtraCount: app.state.pendingExtraCount,
        pendingExtraIds: app.state.pendingExtraIds,
        queuedExtraDays: ctx.queuedExtraDays,
        extraCurrentPage: app.extraCurrentPage,
        summaryMonth: app.summaryMonth,
        closeDays: app.state.closeDays,
        queuedCloseDays: ctx.queuedCloseDays,
        recordsSyncReady: app.recordsSyncReady,
        recordsSyncBusy: app.recordsSyncBusy,
        recordsSyncError: app.recordsSyncError,
        recordsLastUpdate: app.recordsLastUpdate,
        hasFailedExtraReviews: ctx.curQueue.some(function (q) {
          return q.action === 'review_records' && q.payload && q.payload.type === 'extra' && q.status === 'failed';
        }),
        findQueuedReview: function (type, recId) {
          return ctx.curQueue.find(function (q) {
            return q.action === 'review_records' && q.payload && q.payload.type === type && (q.payload.ids || []).includes(recId) && (q.status === 'queued' || q.status === 'failed');
          }) || null;
        },
        findQueuedRecord: function (action, localId) {
          return ctx.curQueue.find(function (q) {
            return q.action === action && q.localRecordId === localId && (q.status === 'queued' || q.status === 'failed');
          }) || null;
        },
      });
    }

    if (app.activeTab === 'dispatchTab' && ctx.user && ctx.isAdmin) {
      return V.renderDispatch({
        accounts: app.state.accounts,
        savedClients: ctx.weightedClients,
        savedPlaces: ctx.weightedPlaces,
        serverDispatches: app.state.dispatches || [],
      });
    }

    if (app.activeTab === 'adminTab' && ctx.user && ctx.isAdmin) {
      return V.renderAdmin({
        user: ctx.user,
        accounts: app.state.accounts,
        allowance: app.state.allowance,
        adminKpis: app.state.adminKpis,
        monthlySummary: app.state.monthlySummary,
        summaryMonth: app.summaryMonth,
        clientLocationsCount: app.state.clientLocations.length,
        pendingExtraCount: app.state.pendingExtraCount,
        syncStatusMessage: app.syncStatusMessage,
      });
    }

    return renderHomeView();
  }

  function renderApp() {
    const root = document.getElementById('root');
    if (!root) return;

    if (app.view === 'auth') {
      root.innerHTML = renderLoginView() + '<div id="toastSlot"></div><div id="floatingStatusPillSlot"></div>' + renderUpdateModal();
      bindGlobalAndViewEvents(root, null);
      renderFloatingStatusPill();
      renderToastSlot();
      return;
    }

    if (app.view === 'profile' && app.state.user) {
      root.innerHTML = renderProfileView() + '<div id="toastSlot"></div><div id="floatingStatusPillSlot"></div>' + renderUpdateModal();
      bindGlobalAndViewEvents(root, null);
      renderFloatingStatusPill();
      renderToastSlot();
      return;
    }

    const ctx = buildAppContext();
    const isAdmin = ctx.isAdmin;
    const navItems = [
      { id: 'homeTab', label: 'القائمة الرئيسية', icon: icons.tankerTruck('w-4 h-4') },
      { id: 'analysisTab', label: 'تحليل العينات', icon: icons.oilBeaker('w-4 h-4') },
      { id: 'dailyClosingTab', label: 'تقفيل اليوم', icon: icons.dailyClosing('w-4 h-4') },
      { id: 'basculeTollsTab', label: 'البسكول والكارتات', icon: icons.basculeToll('w-4 h-4') },
      { id: 'newTripTab', label: 'تسجيل بدل السفر', icon: icons.routeAllowance('w-4 h-4') },
      { id: 'extraDayTab', label: 'يوم عمل إضافي', icon: icons.extraShift('w-4 h-4') },
      { id: 'locationsTab', label: 'مواقع العملاء', icon: icons.clientGps('w-4 h-4') },
      { id: 'settlementTab', label: 'تسوية العهدة', icon: icons.settlementWallet('w-4 h-4') },
      { id: 'recordsTab', label: 'السجلات', icon: icons.recordsLedger('w-4 h-4'), badge: isAdmin ? app.state.pendingExtraCount : 0 },
      { id: 'dispatchTab', label: 'تحرك سيارة', icon: icons.dispatchSend('w-4 h-4'), adminOnly: true },
      { id: 'adminTab', label: 'إدارة النظام', icon: icons.fleetAdmin('w-4 h-4'), adminOnly: true },
    ];
    const visibleNav = navItems.filter(function (i) { return !i.adminOnly || isAdmin; });
    const mobileBottom = [
      { id: 'homeTab', label: 'الرئيسية', icon: icons.tankerTruck('w-5 h-5') },
      { id: 'analysisTab', label: 'التحليل', icon: icons.oilBeaker('w-5 h-5') },
      { id: 'dailyClosingTab', label: 'تقفيل اليوم', icon: icons.dailyClosing('w-5 h-5') },
      { id: 'basculeTollsTab', label: 'البسكول', icon: icons.basculeToll('w-5 h-5') },
      { id: 'more', label: 'المزيد', icon: icons.layoutGrid('w-5 h-5'), badge: isAdmin ? app.state.pendingExtraCount : 0 },
    ];
    const primaryIds = new Set(['homeTab', 'analysisTab', 'dailyClosingTab', 'basculeTollsTab']);
    const moreDrawerItems = visibleNav.filter(function (i) { return !primaryIds.has(i.id); });
    const activeTabObj = visibleNav.find(function (n) { return n.id === app.activeTab; });
    const currentTabTitle = (activeTabObj && activeTabObj.label) || 'مشغلي الحركة';
    const isMoreActive = app.moreSheetOpen || !primaryIds.has(app.activeTab);
    const curVer = getCurrentAppVersion();

    root.innerHTML =
      '<div class="min-h-screen flex bg-[#F7F5F2] text-[#1E1A18] dark:bg-[#0D0A0B] dark:text-[#F5F2F0]">' +
        // Sidebar
        '<aside class="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:start-0 bg-[#230B13] border-e border-amber-400/20 text-white z-30">' +
          '<div class="p-4 border-b border-white/10 flex items-center gap-3">' +
            '<img src="' + BRAND_LOGO_URL + '" alt="TAGADDOD" class="w-10 h-10 rounded-xl bg-white p-0.5 object-contain shrink-0" />' +
            '<div class="min-w-0">' +
              '<p class="font-extrabold text-sm truncate">مشغلي الحركة</p>' +
              '<p class="text-[11px] font-mono-tabular text-amber-300/90">TAGADDOD · v' + esc(curVer) + '</p>' +
            '</div>' +
          '</div>' +
          '<nav class="flex-1 overflow-y-auto p-3 space-y-1">' +
            visibleNav.map(function (item) {
              const active = app.activeTab === item.id;
              return (
                '<button type="button" data-action="nav-tab" data-tab="' + escAttr(item.id) + '" ' +
                  'class="w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs transition-all ' +
                  (active ? 'bg-[#6b102e] text-amber-300 font-extrabold ring-1 ring-amber-400/40' : 'text-white/80 hover:bg-white/10 font-semibold') + '">' +
                  '<span class="inline-flex items-center gap-2.5 truncate">' + item.icon + '<span class="truncate">' + esc(item.label) + '</span></span>' +
                  (item.badge && item.badge > 0 ? '<span class="px-1.5 py-0.5 text-[10px] font-bold font-mono-tabular bg-red-600 text-white rounded-full">' + item.badge + '</span>' : '') +
                '</button>'
              );
            }).join('') +
          '</nav>' +
          '<div class="p-3 border-t border-white/10 text-[11px] text-white/60 text-center">Structured by ALI RAGAB</div>' +
        '</aside>' +

        // Main Column
        '<div class="flex-1 lg:ms-64 flex flex-col min-h-screen">' +
          '<header class="sticky top-0 z-30 bg-white/95 dark:bg-[#161214]/95 backdrop-blur-md border-b border-[#E5DDD5] dark:border-[#2C2428] px-3 sm:px-6 py-2.5">' +
            '<div class="max-w-5xl mx-auto space-y-1.5">' +
              '<div class="flex items-center justify-between gap-2">' +
                '<div class="flex items-center gap-2 min-w-0">' +
                  '<img src="' + BRAND_LOGO_URL + '" alt="" class="lg:hidden w-8 h-8 rounded-lg object-contain bg-[#FAF8F5] p-0.5 border border-[#E5DDD5]" />' +
                  '<span class="text-sm sm:text-base font-extrabold truncate">' + esc(currentTabTitle) + '</span>' +
                '</div>' +
                '<div class="flex items-center gap-1.5 shrink-0">' +
                  '<button type="button" data-action="check-update" class="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1">' +
                    icons.headerUpdateBadge('w-3.5 h-3.5') + '<span class="hidden sm:inline">التحديثات</span>' +
                  '</button>' +
                  '<button type="button" data-action="toggle-theme" class="px-2.5 py-1.5 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/25 text-[11px] font-bold text-[#6b102e] dark:text-amber-300 inline-flex items-center gap-1">' +
                    (app.themeMode === 'dark' ? icons.headerSunBadge('w-3.5 h-3.5') : icons.headerMoonBadge('w-3.5 h-3.5')) +
                    '<span>' + (app.themeMode === 'dark' ? 'نهاري' : 'ليلي') + '</span>' +
                  '</button>' +
                  (ctx.user
                    ? '<button type="button" data-action="open-profile" class="px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-300 dark:border-blue-700 text-[11px] font-bold text-blue-800 dark:text-blue-300 inline-flex items-center gap-1">' +
                        icons.headerProfileBadge('w-3.5 h-3.5') + '<span>حسابي</span>' +
                      '</button>'
                    : '<button type="button" data-action="open-auth" class="px-3 py-1.5 rounded-xl bg-[#6b102e] text-white text-[11px] font-bold inline-flex items-center gap-1">' +
                        icons.logIn('w-3.5 h-3.5') + '<span>دخول</span>' +
                      '</button>') +
                '</div>' +
              '</div>' +

              '<div class="flex items-center justify-between text-[11px] text-[#6B625C] dark:text-[#A89E96] font-mono-tabular">' +
                '<span class="inline-flex items-center gap-1 font-bold ' + (app.online ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600') + '">' +
                  (app.online ? icons.wifi('w-3.5 h-3.5') : icons.wifiOff('w-3.5 h-3.5')) +
                  '<span>' + (app.online ? 'متصل' : 'أوفلاين') + '</span>' +
                '</span>' +
                '<span>' + (app.recordsLastUpdate ? 'آخر تحديث: ' + esc(app.recordsLastUpdate) : 'v' + esc(curVer)) + '</span>' +
              '</div>' +
            '</div>' +
          '</header>' +

          '<main class="flex-1 w-full max-w-5xl mx-auto p-3 sm:p-6 pb-24 lg:pb-8 space-y-5">' +
            renderFloatingAnnouncements() +
            '<div id="mainViewContainer">' + renderMainContent(ctx) + '</div>' +
          '</main>' +

          '<footer class="hidden lg:block text-center text-[11px] text-[#7A6F67] dark:text-[#8E837B] py-4">TAGADDOD Fleet Operations · Structured by ALI RAGAB</footer>' +
        '</div>' +

        // Mobile "المزيد" Drawer
        (app.moreSheetOpen
          ? '<div data-action="close-more" class="lg:hidden fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end">' +
              '<div role="dialog" aria-modal="true" data-stop-prop="true" class="w-full bg-white dark:bg-[#161214] border-t-2 border-amber-400/60 rounded-t-3xl px-5 pt-3 pb-7 space-y-4 shadow-2xl max-h-[82vh] overflow-y-auto">' +
                '<div class="w-12 h-1.5 rounded-full bg-[#D9D0C7] dark:bg-[#3A3035] mx-auto"></div>' +
                '<div class="flex items-center justify-between">' +
                  '<div><h2 class="text-base font-extrabold">المزيد من الأقسام</h2><p class="text-xs text-[#6B625C]">اختر الصفحة المطلوبة</p></div>' +
                  '<button type="button" data-action="close-more" class="p-2 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border">' + icons.x('w-4 h-4') + '</button>' +
                '</div>' +
                '<div class="grid grid-cols-1 gap-2">' +
                  moreDrawerItems.map(function (item) {
                    const sel = app.activeTab === item.id;
                    return (
                      '<button type="button" data-action="nav-tab" data-tab="' + escAttr(item.id) + '" ' +
                        'class="w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between gap-3 ' +
                        (sel ? 'bg-[#FDF2F6] dark:bg-[#2C141E] border-[#6b102e]/40 text-[#6b102e] dark:text-amber-300 font-extrabold' : 'bg-[#FAF8F5] dark:bg-[#1E191B] border-[#E5DDD5] dark:border-[#2C2428] font-bold') + '">' +
                        '<span class="inline-flex items-center gap-3">' + item.icon + '<span class="text-sm">' + esc(item.label) + '</span></span>' +
                        '<span class="inline-flex items-center gap-2">' +
                          (item.badge && item.badge > 0 ? '<span class="px-2 py-0.5 text-xs font-extrabold bg-red-600 text-white rounded-full">' + item.badge + '</span>' : '') +
                          icons.chevronLeft('w-4 h-4 opacity-60') +
                        '</span>' +
                      '</button>'
                    );
                  }).join('') +
                '</div>' +
              '</div>' +
            '</div>'
          : '') +

        // Mobile Bottom Bar
        '<nav class="' + (app.keyboardOpen ? 'hidden' : 'lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-t from-[#3B0818] to-[#580C25] text-white/80 border-t-2 border-amber-400/50 shadow-[0_-6px_24px_rgba(35,11,19,0.28)] grid grid-cols-5 h-16 pb-safe px-1') + '">' +
          mobileBottom.map(function (item) {
            const active = item.id === 'more' ? isMoreActive : (app.activeTab === item.id && !app.moreSheetOpen);
            return (
              '<button type="button" data-action="' + (item.id === 'more' ? 'toggle-more' : 'nav-tab') + '" data-tab="' + escAttr(item.id) + '" ' +
                'class="relative flex flex-col items-center justify-center gap-0.5 my-1 rounded-xl transition-all ' +
                (active ? 'bg-white/15 text-amber-300 font-extrabold ring-1 ring-amber-400/40' : 'text-white/80 font-semibold') + '">' +
                item.icon +
                '<span class="text-[10px] tracking-tight truncate max-w-full px-1">' + esc(item.label) + '</span>' +
                (item.badge && item.badge > 0 ? '<span class="absolute top-0.5 start-1/2 translate-x-2 px-1 min-w-[16px] h-4 text-[9px] font-bold bg-red-600 text-white rounded-full flex items-center justify-center">' + item.badge + '</span>' : '') +
              '</button>'
            );
          }).join('') +
        '</nav>' +

        '<div id="keyboardSuggestionDockSlot"></div>' +
        '<div id="floatingStatusPillSlot"></div>' +
        '<div id="toastSlot"></div>' +
        renderUpdateModal() +
        renderLightboxModal() +
      '</div>';

    bindGlobalAndViewEvents(root, ctx);
    renderFloatingStatusPill();
    renderToastSlot();
    renderKeyboardDock();
  }

  function handleOpenTab(tab) {
    app.moreSheetOpen = false;
    const requiresAuth = [
      'newTripTab', 'extraDayTab', 'locationsTab', 'recordsTab', 'settlementTab', 'dispatchTab', 'adminTab',
    ].includes(tab);

    if (requiresAuth && !app.state.user) {
      if (sessionToken() && navigator.onLine) {
        pullState(false).then(function (ok) {
          if (ok && app.state.user) handleOpenTab(tab);
          else { app.view = 'auth'; renderApp(); }
        });
        return;
      }
      app.view = 'auth';
      renderApp();
      return;
    }

    const isAdmin = Boolean(app.state.user && app.state.user.role === 'admin');
    if ((tab === 'adminTab' || tab === 'dispatchTab') && !isAdmin) {
      showToast('هذه الصفحة متاحة للمشرف فقط.', 'error');
      return;
    }

    app.view = 'app';
    app.activeTab = tab;
    if (tab === 'recordsTab') {
      app.recordsSubView = 'home';
      app.currentPage = 1;
      app.extraCurrentPage = 1;
      pullState(false, { tripPage: 1, extraPage: 1 });
    } else if (['extraDayTab', 'locationsTab', 'settlementTab', 'adminTab', 'dailyClosingTab', 'basculeTollsTab', 'dispatchTab'].includes(tab) && app.state.user) {
      pullState(false);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
    renderApp();
  }

  function setupRootDelegation(root) {
    if (!root || root.__tagaddodBound) return;
    root.__tagaddodBound = true;

    // Enter كـ "التالي" في النماذج
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      const t = e.target;
      if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'SELECT')) return;
      const form = t.closest('form[data-enter-next="true"]');
      if (!form) return;
      const controls = Array.from(form.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([readonly]):not([disabled]), select:not([disabled]), textarea:not([disabled])'));
      const idx = controls.indexOf(t);
      if (idx >= 0 && idx < controls.length - 1) {
        e.preventDefault();
        controls[idx + 1].focus();
      }
    });

    // ميزة الاقتراحات الذكية (منع blur على الهاتف عند الضغط على شريحة اقتراح أو زر المسح)
    root.addEventListener('pointerdown', function (e) {
      const pick = e.target.closest ? e.target.closest('[data-smart-pick]') : null;
      const dismiss = e.target.closest ? e.target.closest('[data-smart-dismiss]') : null;
      const clearBtn = e.target.closest ? e.target.closest('[data-smart-clear]') : null;

      if (pick) {
        e.preventDefault();
        const f = pick.dataset.smartPick;
        const sk = pick.dataset.storeKey || f;
        const val = pick.dataset.val || '';
        const reg = smartFieldRegistry[f];
        if (reg) {
          reg.setVal(val);
          const inp = reg.rootEl.querySelector('[data-smart-input="' + f + '"]');
          if (inp) inp.value = val;
          refreshSmartFieldChrome(reg.rootEl, f, val, reg.suggestions, sk);
        }
        return;
      }

      if (dismiss) {
        e.preventDefault();
        const f2 = dismiss.dataset.smartDismiss;
        const sk2 = dismiss.dataset.storeKey || f2;
        dismissFieldSuggestion(sk2, dismiss.dataset.val || '');
        const reg2 = smartFieldRegistry[f2];
        if (reg2) refreshSmartFieldChrome(reg2.rootEl, f2, reg2.getVal(), reg2.suggestions, sk2);
        return;
      }

      if (clearBtn) {
        e.preventDefault();
        const f3 = clearBtn.dataset.smartClear;
        const reg3 = smartFieldRegistry[f3];
        if (reg3) {
          reg3.setVal('');
          const inp = reg3.rootEl.querySelector('[data-smart-input="' + f3 + '"]');
          if (inp) { inp.value = ''; inp.focus(); }
          refreshSmartFieldChrome(reg3.rootEl, f3, '', reg3.suggestions, reg3.storeKey);
        }
      }
    });

    // نقرات عامة (التنقل، الثيم، التحديثات، Lightbox، تسجيل الدخول، حسابي)
    root.addEventListener('click', async function (e) {
      if (e.target.closest && e.target.closest('[data-stop-prop="true"]') && !e.target.closest('[data-action]')) {
        return;
      }
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'nav-tab') { handleOpenTab(btn.dataset.tab); return; }
      if (action === 'toggle-more') { app.moreSheetOpen = !app.moreSheetOpen; renderApp(); return; }
      if (action === 'close-more') { app.moreSheetOpen = false; renderApp(); return; }
      if (action === 'toggle-theme') { app.themeMode = app.themeMode === 'dark' ? 'light' : 'dark'; applyTheme(); renderApp(); return; }
      if (action === 'open-auth') { app.view = 'auth'; renderApp(); return; }
      if (action === 'open-profile') { app.view = 'profile'; renderApp(); return; }
      if (action === 'back-to-app') { app.view = 'app'; renderApp(); return; }
      if (action === 'check-update') { checkForUpdate(true); return; }
      if (action === 'install-update') { installInAppUpdate(); return; }
      if (action === 'download-apk') { triggerApkDownload(); return; }
      if (action === 'close-update-modal') { app.updateState = null; renderApp(); return; }
      if (action === 'open-lightbox') {
        const u = safeHttpUrl(btn.dataset.url || '');
        if (u) { app.lightboxUrl = u; renderApp(); }
        return;
      }
      if (action === 'close-lightbox') { app.lightboxUrl = ''; renderApp(); return; }
      if (action === 'dismiss-trip-reminder') {
        app.dismissedTripReminderKey = btn.dataset.key || '';
        renderApp();
        return;
      }
      if (action === 'dismiss-offline-banner') {
        app.dismissedOfflineSig = btn.dataset.sig || '';
        renderApp();
        return;
      }
      if (action === 'sync-queue-now') { await syncMutationQueue(); return; }
      if (action === 'queue-retry') {
        const qid = btn.dataset.qid;
        app.mutationQueue = app.mutationQueue.map(function (q) {
          return q.requestId === qid ? Object.assign({}, q, { status: 'queued', hasAttempted: false, error: '' }) : q;
        });
        persistQueue();
        await syncMutationQueue();
        return;
      }
      if (action === 'queue-remove') {
        const qid2 = btn.dataset.qid;
        app.mutationQueue = app.mutationQueue.filter(function (q) { return q.requestId !== qid2; });
        persistQueue();
        showToast('تم إلغاء الطلب المعلّق.', 'warning');
        renderApp();
        return;
      }
      if (action === 'logout') {
        try { await apiPost('logout', {}, sessionToken()); } catch {}
        try { localStorage.removeItem(APP_CONFIG.sessionKey); localStorage.removeItem(APP_CONFIG.cacheKey); } catch {}
        app.state = Object.assign({}, EMPTY_STATE);
        app.view = 'app';
        app.activeTab = 'homeTab';
        showToast('تم تسجيل الخروج.', 'info');
        renderApp();
      }
    });

    // حقول الدخول وحسابي
    root.addEventListener('input', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      const f = t.dataset.field;
      if (f === 'login-phone') app.loginForm.phone = t.value;
      else if (f === 'login-password') app.loginForm.password = t.value;
      else if (f === 'login-new-pass') app.loginForm.newPassword = t.value;
      else if (f === 'login-confirm-pass') app.loginForm.confirmPassword = t.value;
      else if (f === 'prof-name') app.profileForm.name = t.value;
      else if (f === 'prof-cur-pass') app.profileForm.currentPassword = t.value;
      else if (f === 'prof-new-pass') app.profileForm.newPassword = t.value;
      else if (f === 'prof-conf-pass') app.profileForm.confirmPassword = t.value;
    });

    root.addEventListener('change', async function (e) {
      const t = e.target;
      if (t && t.dataset && t.dataset.field === 'prof-avatar' && t.files && t.files[0]) {
        try {
          app.profileForm.avatar = await readCompressedAvatar(t.files[0]);
          renderApp();
        } catch (err) {
          showToast((err && err.message) || 'تعذر قراءة الصورة.', 'error');
        }
      }
    });
  }

  function bindGlobalAndViewEvents(root, ctx) {
    setupRootDelegation(root);
    const loginFormEl = document.getElementById('loginForm');
    if (loginFormEl) {
      loginFormEl.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (app.loginBusy) return;
        if (!navigator.onLine) { showToast('النت فاصل. افتح النت الأول.', 'error'); return; }
        const normPhone = normalizePhone(app.loginForm.phone);
        if (normPhone.length < 10) { showToast('أدخل رقم تليفون صحيح.', 'warning'); return; }
        app.loginBusy = true;
        const tid = startSheetTask('pull', 'جاري التحقق من الحساب في Google Sheets...');
        renderApp();
        try {
          const res = await apiPost('login', {
            phone: normPhone,
            password: app.firstLoginMode ? '' : app.loginForm.password,
            newPassword: app.firstLoginMode ? app.loginForm.newPassword : '',
          }, '');
          if (!res || !res.sessionToken) throw new Error('لم يتم استلام رمز الجلسة.');
          try { localStorage.setItem(APP_CONFIG.sessionKey, res.sessionToken); } catch {
            localStorage.removeItem(APP_CONFIG.cacheKey);
            localStorage.setItem(APP_CONFIG.sessionKey, res.sessionToken);
          }
          app.firstLoginMode = false;
          updateSheetTaskLabel(tid, 'جاري تجميع بيانات الحساب...');
          const loaded = await pullState(false);
          if (!loaded) throw new Error('تم الدخول لكن تعذر تحميل البيانات.');
          app.view = 'app';
          app.activeTab = 'homeTab';
          showToast('تم تسجيل الدخول ومزامنة البيانات.', 'success');
          await syncMutationQueue();
        } catch (err) {
          if (err && err.code === 'FIRST_LOGIN') {
            app.firstLoginMode = true;
            showToast('أول دخول للحساب. أنشئ رقماً سرياً من 4 أرقام على الأقل.', 'warning', 6000);
          } else {
            showToast((err && err.message) || 'تعذر تسجيل الدخول.', 'error', 6000);
          }
        } finally {
          finishSheetTask(tid);
          app.loginBusy = false;
          renderApp();
        }
      });
    }

    const profFormEl = document.getElementById('profileForm');
    if (profFormEl) {
      profFormEl.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (app.profileForm.busy || !app.state.user) return;
        app.profileForm.busy = true;
        renderApp();
        try {
          await runMutation('update_profile', {
            name: (app.profileForm.name || app.state.user.name).trim(),
            avatar: app.profileForm.avatar || app.state.user.avatar || '',
            currentPassword: app.profileForm.currentPassword,
            newPassword: app.profileForm.newPassword,
          }, 'تم تحديث بيانات الحساب بنجاح.');
          app.profileForm.currentPassword = '';
          app.profileForm.newPassword = '';
          app.profileForm.confirmPassword = '';
        } finally {
          app.profileForm.busy = false;
          renderApp();
        }
      });
    }

    // ربط الشاشة النشطة داخل mainViewContainer
    const viewRoot = document.getElementById('mainViewContainer');
    if (!viewRoot || !ctx) return;

    if (app.activeTab === 'analysisTab' && window.TagaddodAnalysis) {
      window.TagaddodAnalysis.bind(viewRoot, {
        user: ctx.user,
        logoUrl: BRAND_LOGO_URL,
        clientLocations: [].concat(ctx.queuedLocations, app.state.clientLocations),
        onRecordSavedInputs: function (client, vehicle) {
          recordFieldUsage('analysis:client', [client]);
          recordFieldUsage('analysis:vehicle', [vehicle]);
        },
        onRequestGps: getCurrentGpsCoordinates,
        onSaveClientLocation: function (loc) { enqueueMutation('add_location', loc); },
        onToast: showToast,
      });
      return;
    }

    const V = window.TagaddodViews;
    if (!V) return;

    if (app.activeTab === 'dailyClosingTab') {
      V.bindDailyClosing(viewRoot, {
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        onToast: showToast,
        onShareText: async function (title, text) {
          const r = await triggerUniversalShare(title, text);
          if (r === 'copied') showToast('تم نسخ تفاصيل تقفيل اليوم.', 'success');
        },
        onSaveClosing: async function (rec) {
          const cleanId = newRequestId();
          const newRec = Object.assign({
            id: cleanId,
            ownerPhone: ctx.curPhone,
            createdAt: new Date().toISOString(),
          }, rec);
          app.dailyClosings = [newRec].concat(app.dailyClosings);
          persistDailyClosings();
          recordFieldUsage('closing:client', [rec.clientName]);
          recordFieldUsage('closing:truck', [rec.truckNumber]);

          const photoDataUrls = (rec.invoicePhotos || []).map(function (p) { return p.dataUrl; }).filter(Boolean);
          if (ctx.user) {
            enqueueMutation('add_close_day', {
              date: rec.date,
              clientName: rec.clientName,
              truckNumber: rec.truckNumber,
              orderedQuantity: rec.orderedQuantity,
              receivedQuantity: rec.receivedQuantity,
              gratuity: rec.gratuity,
              notes: rec.notes,
              invoicePhotos: photoDataUrls,
            });
          } else {
            showToast('تم حفظ تقفيل اليوم محلياً.', 'success');
          }
        },
        onDeleteLocalClosing: function (id) {
          app.dailyClosings = app.dailyClosings.filter(function (c) { return c.id !== id; });
          persistDailyClosings();
          showToast('تم حذف التقفيل المحلي.', 'warning');
          renderApp();
        },
        onDeleteSheetClosing: function (id) {
          return runMutation('delete_close_day', { id: id }, 'تم حذف التقفيل من Google Sheets.');
        },
      });
    } else if (app.activeTab === 'basculeTollsTab') {
      V.bindBasculeTolls(viewRoot, {
        user: ctx.user,
        ledger: app.basculeLedger,
        onToast: showToast,
        onShareText: async function (title, text) {
          const r = await triggerUniversalShare(title, text);
          if (r === 'copied') showToast('تم نسخ بيان البسكول والكارتات.', 'success');
        },
        onUpdateFixedCustody: function (val) {
          updateBasculeLedger(function (prev) {
            return Object.assign({}, prev, { fixedCustody: val, currentBalance: val });
          });
          showToast('تم تحديث العهدة الثابتة إلى ' + formatMoney(val), 'success');
        },
        onSaveEntry: async function (entry) {
          const balanceAfter = Math.max(0, Number(app.basculeLedger.currentBalance || 0) - entry.totalDeducted);
          const item = Object.assign({ id: newRequestId(), balanceAfter: balanceAfter, createdAt: new Date().toISOString() }, entry);
          updateBasculeLedger(function (prev) {
            return Object.assign({}, prev, {
              currentBalance: balanceAfter,
              entries: [item].concat(prev.entries),
            });
          });
          recordFieldUsage('bascule:client', entry.rows.map(function (r) { return r.clientName; }));
          recordFieldUsage('bascule:tollLabel', entry.tolls.map(function (t) { return t.label; }));

          if (ctx.user) {
            const expenses = [].concat(
              entry.rows.map(function (r) { return { label: 'بسكول ' + (r.clientName || ''), amount: Number(r.amount || 0), notes: r.notes || '' }; }),
              entry.tolls.map(function (t) { return { label: 'كارتة ' + (t.label || ''), amount: Number(t.amount || 0) }; })
            );
            enqueueMutation('add_settlement', {
              date: entry.date,
              repPhone: ctx.curPhone,
              repName: ctx.user.name,
              receivedToday: 0,
              priorBalance: Number(app.basculeLedger.currentBalance || 0) + entry.totalDeducted,
              expenses: expenses,
              isCustody: true,
            });
          }
        },
        onDeleteEntry: function (id) {
          updateBasculeLedger(function (prev) {
            const target = prev.entries.find(function (e) { return e.id === id; });
            if (!target) return prev;
            return Object.assign({}, prev, {
              currentBalance: prev.currentBalance + Number(target.totalDeducted || 0),
              entries: prev.entries.filter(function (e) { return e.id !== id; }),
            });
          });
          showToast('تم حذف العملية وإرجاع قيمتها للعهدة.', 'warning');
          renderApp();
        },
      });
    } else if (app.activeTab === 'newTripTab' && ctx.user) {
      V.bindTripForm(viewRoot, {
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        clientLocations: [].concat(ctx.queuedLocations, app.state.clientLocations),
        trips: app.state.trips,
        currentUserQueue: ctx.curQueue,
        onEnqueueTrip: function (p) { enqueueMutation('add_trip', p); },
        onToast: showToast,
      });
    } else if (app.activeTab === 'extraDayTab' && ctx.user) {
      V.bindExtraDayForm(viewRoot, {
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        extraDays: app.state.extraDays,
        currentUserQueue: ctx.curQueue,
        onFetchAllExtraDays: fetchAllExtraDays,
        onEnqueueExtraDay: function (p) { enqueueMutation('add_extra_day', p); },
        onToast: showToast,
      });
    } else if (app.activeTab === 'locationsTab' && ctx.user) {
      V.bindLocations(viewRoot, {
        queuedLocations: ctx.queuedLocations,
        clientLocations: app.state.clientLocations,
        onEnqueueLocation: function (p) { enqueueMutation('add_location', p); },
        onDeleteLocation: function (id) { return runMutation('delete_location', { id: id }, 'تم حذف الموقع.'); },
        onShareText: async function (title, text) {
          const r = await triggerUniversalShare(title, text);
          if (r === 'copied') showToast('تم نسخ رابط الموقع.', 'success');
        },
        onToast: showToast,
      });
    } else if (app.activeTab === 'settlementTab' && ctx.user) {
      V.bindSettlement(viewRoot, {
        user: ctx.user,
        isAdmin: ctx.isAdmin,
        accounts: app.state.accounts,
        logoUrl: BRAND_LOGO_URL,
        onEnqueueSettlement: function (p) { enqueueMutation('add_settlement', p); },
        onToast: showToast,
      });
    } else if (app.activeTab === 'dispatchTab' && ctx.user && ctx.isAdmin) {
      V.bindDispatch(viewRoot, {
        accounts: app.state.accounts,
        onSaveDispatchToSheet: function (item) { enqueueMutation('add_dispatch', item); },
        onDeleteDispatchFromSheet: function (id) { return runMutation('delete_dispatch', { id: id }, 'تم حذف حركة السيارة.'); },
        onToast: showToast,
      });
    } else if (app.activeTab === 'recordsTab' && ctx.user) {
      V.bindRecords(viewRoot, {
        subView: app.recordsSubView,
        currentPage: app.currentPage,
        extraCurrentPage: app.extraCurrentPage,
        onChangeSubView: function (sv) { app.recordsSubView = sv; renderApp(); },
        onChangeSummaryMonth: async function (m) { app.summaryMonth = m; await pullState(false, { summaryMonth: m }); },
        onChangeTripPage: async function (p) { app.currentPage = p; await pullState(true, { tripPage: p }); },
        onChangeExtraPage: async function (p) { app.extraCurrentPage = p; await pullState(true, { extraPage: p }); },
        onSyncNow: async function () {
          const ok = await pullState(true);
          if (ok) await syncMutationQueue();
          return ok;
        },
        onFetchAllTrips: fetchAllTrips,
        onFetchAllExtraDays: fetchAllExtraDays,
        onExportTripsExcel: async function (from, to) {
          const tid = startSheetTask('fetch', 'جاري تصدير رحلات Excel...');
          try {
            const count = await exportTripsExcelReport(from, to, sessionToken());
            showToast('تم تصدير ' + count + ' رحلة بنجاح.', 'success');
          } catch (err) {
            showToast((err && err.message) || 'تعذر التصدير.', 'error');
          } finally { finishSheetTask(tid); }
        },
        onExportExtraExcel: async function (from, to) {
          const tid = startSheetTask('fetch', 'جاري تصدير الأيام الإضافية Excel...');
          try {
            await exportExtraDaysExcelReport(from, to, sessionToken());
            showToast('تم تصدير سجل الأيام الإضافية بنجاح.', 'success');
          } catch (err) {
            showToast((err && err.message) || 'تعذر التصدير.', 'error');
          } finally { finishSheetTask(tid); }
        },
        onBulkReviewExtra: function (status) {
          const pendingIds = (app.state.pendingExtraIds && app.state.pendingExtraIds.length)
            ? app.state.pendingExtraIds
            : app.state.extraDays.filter(function (e) { return e.status === 'pending'; }).map(function (e) { return e.id; });
          if (!pendingIds.length) {
            showToast(app.recordsSyncBusy ? 'جاري تجميع الأيام المعلّقة، انتظر لحظة...' : 'لا توجد سجلات معلّقة.', 'warning');
            return;
          }
          const verb = status === 'approved' ? 'قبول' : 'رفض';
          if (!confirm('سيتم ' + verb + ' ' + pendingIds.length + ' يوم إضافي معلّق. متابعة؟')) return;
          enqueueMutation('review_records', { type: 'extra', ids: pendingIds, status: status });
        },
        onSingleReviewExtra: function (id, status) {
          enqueueMutation('review_records', { type: 'extra', ids: [id], status: status });
        },
        onRetryFailedExtraReviews: async function () {
          app.mutationQueue = app.mutationQueue.map(function (q) {
            return (q.action === 'review_records' && q.payload && q.payload.type === 'extra' && q.status === 'failed')
              ? Object.assign({}, q, { status: 'queued', hasAttempted: false, error: '' })
              : q;
          });
          persistQueue();
          await syncMutationQueue();
        },
        onDeleteTrip: function (id) { return runMutation('delete_trip', { id: id }, 'تم حذف الرحلة.'); },
        onDeleteExtraDay: function (id) { return runMutation('delete_extra_day', { id: id }, 'تم حذف اليوم الإضافي.'); },
        onRetryQueue: async function (qid) {
          app.mutationQueue = app.mutationQueue.map(function (q) {
            return q.requestId === qid ? Object.assign({}, q, { status: 'queued', hasAttempted: false, error: '' }) : q;
          });
          persistQueue();
          await syncMutationQueue();
        },
        onRemoveQueue: function (qid) {
          app.mutationQueue = app.mutationQueue.filter(function (q) { return q.requestId !== qid; });
          persistQueue();
          showToast('تم إلغاء الطلب المعلّق.', 'warning');
          renderApp();
        },
      });
    } else if (app.activeTab === 'adminTab' && ctx.user && ctx.isAdmin) {
      V.bindAdmin(viewRoot, {
        onSyncNow: function () { return pullState(true); },
        onOpenPendingExtraReview: function () {
          app.activeTab = 'recordsTab';
          app.recordsSubView = 'extra';
          renderApp();
          pullState(false);
        },
        onChangeSummaryMonth: function (m) { app.summaryMonth = m; return pullState(false, { summaryMonth: m }); },
        onSaveAllowance: function (val) { return runMutation('set_allowance', { allowance: val }, 'تم حفظ قيمة بدل السفر.'); },
        onAddAccount: function (p) { return runMutation('add_account', p, 'تم إضافة الحساب بنجاح.'); },
        onResetPassword: function (phone) { return runMutation('reset_password', { phone: phone }, 'تمت إعادة ضبط كلمة السر.'); },
        onDeleteAccount: function (phone) { return runMutation('delete_account', { phone: phone }, 'تم حذف الحساب.'); },
        onExportBackup: handleExportBackup,
        onPrepareRestoreBackup: handlePrepareRestoreBackup,
        onExecuteRestoreBackup: handleExecuteRestoreBackup,
        onToast: showToast,
      });
    }
  }

  // =========================================================================
  // التحديثات التلقائية و Service Worker
  // =========================================================================
  function triggerApkDownload() {
    if (!app.pendingApk || !app.pendingApk.url) return;
    const a = document.createElement('a');
    a.href = app.pendingApk.url;
    a.download = 'TAGADDOD-' + app.pendingApk.version + '.apk';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function checkForUpdate(manual) {
    if (!navigator.onLine) {
      if (manual) showToast('اتصل بالإنترنت لفحص آخر إصدار.', 'warning');
      return;
    }
    try {
      let data = null;
      try {
        const res = await fetch(APP_CONFIG.updateCheckUrl + '?t=' + Date.now(), { cache: 'no-store' });
        if (res.ok) data = await res.json();
      } catch {}

      if (data && data.maintenance === true) {
        if (manual) showToast(String(data.maintenanceMessage || 'جاري تحديث النظام.'), 'warning', 7000);
        return;
      }

      let latest = String((data && data.version) || '').trim();
      let apkUrl = String((data && data.apkUrl) || '').trim();
      let notes = String((data && data.notes) || '').trim();

      if (!latest) {
        const fallbackRes = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
        if (fallbackRes.ok) {
          const fb = await fallbackRes.json();
          latest = String((fb && fb.version) || '').trim();
          if (!apkUrl) apkUrl = String((fb && fb.apkUrl) || '').trim();
          if (!notes) notes = String((fb && fb.notes) || '').trim();
        }
      }

      const current = getCurrentAppVersion();
      if (!latest) {
        if (manual) showToast('أنت على أحدث إصدار بالفعل (v' + current + ').', 'success', 4500);
        return;
      }
      const cmp = compareAppVersions(latest, current);
      if (cmp !== null && cmp > 0) {
        app.pendingApk = apkUrl ? { url: apkUrl, version: latest } : null;
        app.updateState = {
          version: latest,
          currentVersion: current,
          notes: notes,
          apkUrl: apkUrl,
          stage: 'prompt',
          progress: 0,
        };
        renderApp();
      } else if (manual) {
        showToast('أنت على أحدث إصدار بالفعل (v' + current + ').', 'success', 4500);
      }
    } catch (err) {
      if (manual) showToast((err && err.message) || 'تعذر فحص التحديث.', 'error');
    }
  }

  async function installInAppUpdate() {
    if (!app.updateState) return;
    const targetVersion = app.updateState.version;
    app.updateState = Object.assign({}, app.updateState, { stage: 'installing', progress: 25 });
    renderApp();
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map(function (k) { return window.caches.delete(k); }));
      }
      app.updateState = Object.assign({}, app.updateState, { progress: 65 });
      renderApp();
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            await reg.update();
            if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        } catch {}
      }
      await Promise.allSettled([fetch('./index.html', { cache: 'reload' }), fetch('./app.js', { cache: 'reload' })]);
      try {
        localStorage.setItem(APP_CONFIG.appliedVersionKey, targetVersion);
        localStorage.setItem(APP_CONFIG.justUpdatedKey, targetVersion);
      } catch {}
      app.updateState = Object.assign({}, app.updateState, { progress: 100 });
      renderApp();
      await sleep(400);
      window.location.reload();
    } catch {
      app.updateState = Object.assign({}, app.updateState, { stage: 'completed', progress: 100 });
      renderApp();
    }
  }

  // تصدير الواجهة المشتركة لوحدات analysis.js و views.js
  window.TagaddodApp = {
    GOOGLE_SCRIPT_URL: GOOGLE_SCRIPT_URL,
    esc: esc,
    escAttr: escAttr,
    safeHttpUrl: safeHttpUrl,
    normalizePhone: normalizePhone,
    formatMoney: formatMoney,
    formatTimestamp: formatTimestamp,
    getTodayDateString: getTodayDateString,
    formatShareDate: formatShareDate,
    reviewLabel: reviewLabel,
    getCurrentGpsCoordinates: getCurrentGpsCoordinates,
    icons: icons,
    renderSmartSuggestionInput: renderSmartSuggestionInput,
    bindSmartSuggestionField: bindSmartSuggestionField,
    refreshSmartFieldChrome: refreshSmartFieldChrome,
    renderCompactPhotoPicker: renderCompactPhotoPicker,
    bindCompactPhotoPicker: bindCompactPhotoPicker,
    rerender: rerender,
    rerenderKeepingFocus: rerenderKeepingFocus,
    getCurrentTab: function () { return app.activeTab; },
  };

  // بدء تشغيل التطبيق
  function boot() {
    applyTheme();
    try {
      const justUpdated = localStorage.getItem(APP_CONFIG.justUpdatedKey);
      if (justUpdated) {
        localStorage.removeItem(APP_CONFIG.justUpdatedKey);
        app.updateState = { version: justUpdated, stage: 'completed', progress: 100 };
      }
    } catch {}

    window.addEventListener('online', function () {
      app.online = true;
      renderApp();
      if (sessionToken()) {
        pullState(false).then(function (ok) { if (ok) syncMutationQueue(); });
      }
    });
    window.addEventListener('offline', function () {
      app.online = false;
      renderApp();
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () {
        const isSmallScreen = window.innerWidth < 1024;
        const shrunk = isSmallScreen && window.visualViewport.height < window.innerHeight * 0.78;
        if (app.keyboardOpen !== shrunk) {
          app.keyboardOpen = shrunk;
          if (!shrunk) app.focusedSmartField = null;
          renderKeyboardDock();
          renderFloatingStatusPill();
          renderToastSlot();
        }
      });
    }

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(function () {});
    }

    renderApp();

    if (sessionToken() && navigator.onLine) {
      pullState(false).then(function (ok) {
        if (ok) syncMutationQueue();
      });
    }
    setTimeout(function () {
      if (navigator.onLine) checkForUpdate(false);
    }, 1500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window, document);
