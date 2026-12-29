import {BasculeClientItem, BasculeTollEntry, BasculeTollLedger, TollExpenseItem} from '../types';
import {APP_CONFIG, normalizePhone, sleep} from './sheetsApi';

export const DEVICE_STATE_URL =
  'https://script.google.com/macros/s/AKfycbyq6HFD_cY9xtlEQuS6Ge1dvQZsKCfyVFUw56-bCYwazr6nEgWyF4B4T8O7EBX1o-6Czg/exec';

export const DEVICE_STATE_QUEUE_KEY = 'tagaddod_device_state_queue_v1';
export const DEVICE_STATE_META_KEY = 'tagaddod_device_state_meta_v1';
const DEVICE_STATE_TS_KEY = 'tagaddod_device_state_ts_v1';

export const DEVICE_STATE_UPDATED_EVENT = 'tagaddod:device-state-updated';

const MAX_QUEUE_RECORDS = 500;
const PULL_PAGE_LIMIT = 120;
const PUSH_BATCH_SIZE = 50;
const MAX_PULL_PAGES = 100;
const MAX_STORED_MOVEMENTS = 300;
const MAX_VEHICLES_PER_MOVEMENT = 4;

// Existing localStorage keys owned by app screens
const VOICE_MOVEMENTS_KEY = 'tagaddod_dispatch_voice_movements_v1';
const LOCAL_REP_OVERRIDES_KEY = 'tagaddod_rep_exit_local_reps_v1';
const DRIVERS_STORAGE_KEY = 'tagaddod_dispatch_drivers_v1';
const REPS_STORAGE_KEY = 'tagaddod_dispatch_reps_v1';
const ROUTES_STORAGE_KEY = 'tagaddod_dispatch_routes_v1';
const VEHICLE_TYPES_STORAGE_KEY = 'tagaddod_dispatch_vehicle_types_v1';

export interface DeviceStateRecord {
  key: string;
  value: unknown;
  updatedAt: number;
  deleted: boolean;
  ownerPhone: string;
}

interface DeviceStateMeta {
  lastPulledAt: number;
}

interface RawServerRow {
  key?: unknown;
  value?: unknown;
  updatedAt?: unknown;
  deleted?: unknown;
  ownerPhone?: unknown;
}

let activePullPromise: Promise<boolean> | null = null;
let activePushPromise: Promise<void> | null = null;
let scheduledPushTimer: number | null = null;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeLocalGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function getSessionToken(): string {
  return safeLocalGet(APP_CONFIG.sessionKey) || '';
}

function getCurrentOwnerPhone(): string {
  const cached = safeJsonParse<Record<string, unknown> | null>(
    safeLocalGet(APP_CONFIG.cacheKey),
    null
  );
  const user = isPlainObject(cached?.user) ? cached.user : null;
  return normalizePhone(user?.phone || '');
}

function getBasculeLedgerStorageKey(phone?: string): string {
  const normalized = normalizePhone(phone) || 'default';
  return `${APP_CONFIG.basculeTollsPrefix}${normalized}`;
}

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return NaN;
    if (/^\d+$/.test(trimmed)) {
      const asNum = Number(trimmed);
      return Number.isFinite(asNum) && asNum > 0 ? Math.round(asNum) : NaN;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : NaN;
  }
  return NaN;
}

function readMeta(): DeviceStateMeta {
  const parsed = safeJsonParse<unknown>(safeLocalGet(DEVICE_STATE_META_KEY), null);
  if (isPlainObject(parsed)) {
    const last = parseTimestampMs(parsed.lastPulledAt);
    if (Number.isFinite(last) && last > 0) {
      return {lastPulledAt: last};
    }
  }
  return {lastPulledAt: 0};
}

function writeMeta(lastPulledAt: number): void {
  if (!Number.isFinite(lastPulledAt) || lastPulledAt < 0) return;
  safeLocalSet(DEVICE_STATE_META_KEY, JSON.stringify({lastPulledAt: Math.round(lastPulledAt)}));
}

function readKeyTimestamps(): Record<string, number> {
  const parsed = safeJsonParse<unknown>(safeLocalGet(DEVICE_STATE_TS_KEY), null);
  if (!isPlainObject(parsed)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(parsed)) {
    const ts = parseTimestampMs(v);
    if (k && Number.isFinite(ts)) {
      out[k] = ts;
    }
  }
  return out;
}

function writeKeyTimestamps(map: Record<string, number>): void {
  try {
    const entries = Object.entries(map);
    if (entries.length > 2000) {
      entries.sort((a, b) => b[1] - a[1]);
      safeLocalSet(DEVICE_STATE_TS_KEY, JSON.stringify(Object.fromEntries(entries.slice(0, 2000))));
      return;
    }
    safeLocalSet(DEVICE_STATE_TS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function readQueue(): DeviceStateRecord[] {
  const parsed = safeJsonParse<unknown>(safeLocalGet(DEVICE_STATE_QUEUE_KEY), null);
  if (!Array.isArray(parsed)) return [];
  const out: DeviceStateRecord[] = [];
  for (const item of parsed) {
    if (!isPlainObject(item)) continue;
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    const updatedAt = parseTimestampMs(item.updatedAt);
    if (!key || key.startsWith('board:') || !Number.isFinite(updatedAt)) continue;
    out.push({
      key,
      value: item.value ?? null,
      updatedAt,
      deleted: item.deleted === true,
      ownerPhone: typeof item.ownerPhone === 'string' ? item.ownerPhone : '',
    });
  }
  return out.slice(-MAX_QUEUE_RECORDS);
}

function writeQueue(items: DeviceStateRecord[]): void {
  const trimmed = items.length > MAX_QUEUE_RECORDS ? items.slice(-MAX_QUEUE_RECORDS) : items;
  safeLocalSet(DEVICE_STATE_QUEUE_KEY, JSON.stringify(trimmed));
}

function makeRequestId(): string {
  try {
    return (
      crypto.randomUUID?.() || `ds_${Date.now()}_${Math.random().toString(36).slice(2)}`
    ).replace(/[^a-zA-Z0-9_-]/g, '');
  } catch {
    return `ds_${Date.now()}_${Math.random().toString(36).slice(2)}`.replace(
      /[^a-zA-Z0-9_-]/g,
      ''
    );
  }
}

function jsonpGetDeviceState<T = any>(
  params: Record<string, string>,
  timeoutMs = 10000
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!DEVICE_STATE_URL || typeof document === 'undefined') {
      reject(new Error('Device state endpoint unavailable'));
      return;
    }
    const callback = `__delta_cb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const query = new URLSearchParams({...params, callback});
    let settled = false;

    const finish = (fn: (val: any) => void, value: any) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        delete (window as any)[callback];
      } catch {
        (window as any)[callback] = undefined;
      }
      try {
        script.remove();
      } catch {
        // Ignore removal errors
      }
      fn(value);
    };

    (window as any)[callback] = (data: T) => finish(resolve, data);
    script.onerror = () => finish(reject, new Error('JSONP request failed'));
    const timer = window.setTimeout(() => finish(reject, new Error('JSONP timeout')), timeoutMs);
    script.async = true;
    script.src = `${DEVICE_STATE_URL}?${query.toString()}`;
    try {
      document.head.appendChild(script);
    } catch (err) {
      finish(reject, err);
    }
  });
}

async function postAndPollDeviceState<T = any>(
  action: 'list_state' | 'save_state',
  payload: Record<string, any>,
  options?: {sendTimeoutMs?: number; maxPollAttempts?: number}
): Promise<T | null> {
  try {
    if (!DEVICE_STATE_URL) return null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
    const sessionToken = getSessionToken();
    if (!sessionToken) return null;

    const requestId = makeRequestId();
    const body = {requestId, action, payload, sessionToken};
    const sendTimeoutMs = options?.sendTimeoutMs ?? 15000;
    const maxPollAttempts = options?.maxPollAttempts ?? 18;

    const controller = new AbortController();
    const sendTimer = window.setTimeout(() => controller.abort(), sendTimeoutMs);
    try {
      await fetch(DEVICE_STATE_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      return null;
    } finally {
      window.clearTimeout(sendTimer);
    }

    for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return null;
      }
      try {
        const result = await jsonpGetDeviceState<any>({action: 'result', requestId}, 7000);
        if (result && typeof result === 'object' && result.pending !== true) {
          return result as T;
        }
      } catch {
        // Retry transient JSONP glitches within polling budget
      }
      const delay = attempt < 6 ? 450 : attempt < 12 ? 850 : 1200;
      await sleep(delay);
    }

    return null;
  } catch {
    return null;
  }
}

export function stripLedgerEntryProofs(entry: BasculeTollEntry): Record<string, unknown> {
  let hasProofs = Boolean((entry as any).hasProofs);

  const hasDataUrl = (val: unknown): boolean =>
    typeof val === 'string' && val.trim().length > 0;

  if (hasDataUrl(entry.basculeProofDataUrl) || hasDataUrl(entry.tollProofDataUrl)) {
    hasProofs = true;
  }

  const cleanBasculeItems: Array<Record<string, unknown>> | undefined = Array.isArray(
    entry.basculeItems
  )
    ? entry.basculeItems.map((item: BasculeClientItem) => {
        const itemHasProof =
          hasDataUrl(item?.proofDataUrl) ||
          (Array.isArray(item?.proofs) && item.proofs.some((p) => hasDataUrl(p?.dataUrl))) ||
          Boolean((item as any)?.hasProofs);
        if (itemHasProof) hasProofs = true;
        const {proofs: _proofs, ...rest} = item;
        return {
          ...rest,
          proofDataUrl: '',
          proofs: [],
          ...(itemHasProof ? {hasProofs: true} : {}),
        };
      })
    : undefined;

  const cleanTollItems: Array<Record<string, unknown>> | undefined = Array.isArray(entry.tollItems)
    ? entry.tollItems.map((item: TollExpenseItem) => {
        const itemHasProof =
          hasDataUrl(item?.proofDataUrl) ||
          (Array.isArray(item?.proofs) && item.proofs.some((p) => hasDataUrl(p?.dataUrl))) ||
          Boolean((item as any)?.hasProofs);
        if (itemHasProof) hasProofs = true;
        const {proofs: _proofs, ...rest} = item;
        return {
          ...rest,
          proofDataUrl: '',
          proofs: [],
          ...(itemHasProof ? {hasProofs: true} : {}),
        };
      })
    : undefined;

  return {
    ...entry,
    basculeProofDataUrl: '',
    tollProofDataUrl: '',
    ...(cleanBasculeItems ? {basculeItems: cleanBasculeItems} : {}),
    ...(cleanTollItems ? {tollItems: cleanTollItems} : {}),
    ...(hasProofs ? {hasProofs: true} : {}),
  };
}

function mergeLedgerEntryPreservingProofs(
  incoming: Record<string, unknown>,
  existing?: BasculeTollEntry
): BasculeTollEntry {
  const merged: any = {...incoming};
  if (existing) {
    if (!merged.basculeProofDataUrl && existing.basculeProofDataUrl) {
      merged.basculeProofDataUrl = existing.basculeProofDataUrl;
    }
    if (!merged.tollProofDataUrl && existing.tollProofDataUrl) {
      merged.tollProofDataUrl = existing.tollProofDataUrl;
    }
    if (Array.isArray(merged.basculeItems) && Array.isArray(existing.basculeItems)) {
      const existingById = new Map(existing.basculeItems.map((item) => [item.id, item]));
      merged.basculeItems = merged.basculeItems.map((item: any) => {
        const local = existingById.get(item?.id);
        if (!local) return item;
        const localHasProofs = Array.isArray(local.proofs) && local.proofs.length > 0;
        const incomingHasProofs = Array.isArray(item?.proofs) && item.proofs.some((p: any) => p?.dataUrl);
        return {
          ...item,
          proofDataUrl: item?.proofDataUrl || local.proofDataUrl || '',
          proofs: incomingHasProofs ? item.proofs : localHasProofs ? local.proofs : [],
        };
      });
    }
    if (Array.isArray(merged.tollItems) && Array.isArray(existing.tollItems)) {
      const existingById = new Map(existing.tollItems.map((item) => [item.id, item]));
      merged.tollItems = merged.tollItems.map((item: any) => {
        const local = existingById.get(item?.id);
        if (!local) return item;
        const localHasProofs = Array.isArray(local.proofs) && local.proofs.length > 0;
        const incomingHasProofs = Array.isArray(item?.proofs) && item.proofs.some((p: any) => p?.dataUrl);
        return {
          ...item,
          proofDataUrl: item?.proofDataUrl || local.proofDataUrl || '',
          proofs: incomingHasProofs ? item.proofs : localHasProofs ? local.proofs : [],
        };
      });
    }
  }
  return merged as BasculeTollEntry;
}

function scheduleDeviceStatePush(delayMs = 2000): void {
  try {
    if (!DEVICE_STATE_URL) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (typeof window === 'undefined') return;
    if (scheduledPushTimer !== null) {
      window.clearTimeout(scheduledPushTimer);
    }
    scheduledPushTimer = window.setTimeout(() => {
      scheduledPushTimer = null;
      void pushDeviceStateQueue();
    }, delayMs);
  } catch {
    // Ignore timer errors
  }
}

export function enqueueDeviceStateRecord(
  key: string,
  value: unknown,
  options?: {deleted?: boolean; updatedAt?: number | string; ownerPhone?: string}
): void {
  try {
    const cleanKey = String(key || '').trim();
    if (!cleanKey || cleanKey.startsWith('board:')) return;
    const parsedTs =
      options?.updatedAt !== undefined ? parseTimestampMs(options.updatedAt) : Date.now();
    const updatedAt = Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : Date.now();
    const ownerPhone = normalizePhone(options?.ownerPhone || getCurrentOwnerPhone());
    const deleted = options?.deleted === true;

    const queue = readQueue();
    const existingIdx = queue.findIndex((item) => item.key === cleanKey);
    if (existingIdx !== -1 && queue[existingIdx].updatedAt > updatedAt) {
      return;
    }

    const record: DeviceStateRecord = {
      key: cleanKey,
      value: deleted ? null : value ?? null,
      updatedAt,
      deleted,
      ownerPhone,
    };

    if (existingIdx !== -1) {
      queue.splice(existingIdx, 1);
    }
    queue.push(record);
    writeQueue(queue);

    const tsMap = readKeyTimestamps();
    if (!tsMap[cleanKey] || updatedAt >= tsMap[cleanKey]) {
      tsMap[cleanKey] = updatedAt;
      writeKeyTimestamps(tsMap);
    }

    scheduleDeviceStatePush();
  } catch {
    // Never throw to UI
  }
}

export function enqueueVoiceMovement(movement: {id: string; updatedAt?: string; [k: string]: any}): void {
  try {
    if (!movement || typeof movement.id !== 'string' || !movement.id.trim()) return;
    enqueueDeviceStateRecord(`mv:${movement.id.trim()}`, movement, {
      deleted: false,
      updatedAt: movement.updatedAt || Date.now(),
    });
  } catch {
    // Never throw
  }
}

export function enqueueVoiceMovementDeleted(id: string): void {
  try {
    const cleanId = String(id || '').trim();
    if (!cleanId) return;
    enqueueDeviceStateRecord(`mv:${cleanId}`, null, {
      deleted: true,
      updatedAt: Date.now(),
    });
  } catch {
    // Never throw
  }
}

export function enqueueLocalRepOverrides(map: Record<string, string>): void {
  try {
    if (!isPlainObject(map)) return;
    enqueueDeviceStateRecord('reps', map, {deleted: false, updatedAt: Date.now()});
  } catch {
    // Never throw
  }
}

export function enqueueLedgerEntry(phone: string | undefined, entry: BasculeTollEntry): void {
  try {
    const cleanId = String(entry?.id || '').trim();
    if (!cleanId) return;
    const ownerPhone = normalizePhone(phone || getCurrentOwnerPhone());
    const stripped = stripLedgerEntryProofs(entry);
    enqueueDeviceStateRecord(`ledger:${cleanId}`, stripped, {
      deleted: false,
      updatedAt: entry.createdAt || Date.now(),
      ownerPhone,
    });
  } catch {
    // Never throw
  }
}

export function enqueueLedgerEntryDeleted(phone: string | undefined, id: string): void {
  try {
    const cleanId = String(id || '').trim();
    if (!cleanId) return;
    const ownerPhone = normalizePhone(phone || getCurrentOwnerPhone());
    enqueueDeviceStateRecord(`ledger:${cleanId}`, null, {
      deleted: true,
      updatedAt: Date.now(),
      ownerPhone,
    });
  } catch {
    // Never throw
  }
}

export function enqueueLedgerFixed(phone: string | undefined, fixedCustody: number): void {
  try {
    const ownerPhone = normalizePhone(phone || getCurrentOwnerPhone());
    if (!ownerPhone || !Number.isFinite(fixedCustody)) return;
    enqueueDeviceStateRecord(
      `ledgerFixed:${ownerPhone}`,
      {fixedCustody},
      {
        deleted: false,
        updatedAt: Date.now(),
        ownerPhone,
      }
    );
  } catch {
    // Never throw
  }
}

export function enqueueDispatchDrivers(map: Record<string, unknown>): void {
  try {
    if (!isPlainObject(map)) return;
    enqueueDeviceStateRecord('veh:drivers', map, {deleted: false, updatedAt: Date.now()});
  } catch {
    // Never throw
  }
}

export function enqueueDispatchReps(map: Record<string, unknown>): void {
  try {
    if (!isPlainObject(map)) return;
    enqueueDeviceStateRecord('veh:reps', map, {deleted: false, updatedAt: Date.now()});
  } catch {
    // Never throw
  }
}

export function enqueueDispatchRoutes(routes: {fromList: string[]; toList: string[]}): void {
  try {
    if (!isPlainObject(routes)) return;
    enqueueDeviceStateRecord('veh:routes', routes, {deleted: false, updatedAt: Date.now()});
  } catch {
    // Never throw
  }
}

export function enqueueDispatchVehicleTypes(types: string[]): void {
  try {
    if (!Array.isArray(types)) return;
    enqueueDeviceStateRecord('veh:types', types, {deleted: false, updatedAt: Date.now()});
  } catch {
    // Never throw
  }
}

export async function pushDeviceStateQueue(): Promise<void> {
  if (!DEVICE_STATE_URL) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (!getSessionToken()) return;
  if (activePushPromise) return activePushPromise;

  let run!: Promise<void>;
  run = (async () => {
    try {
      while (true) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        if (!getSessionToken()) break;

        const currentQueue = readQueue();
        if (currentQueue.length === 0) break;

        const batch = currentQueue.slice(0, PUSH_BATCH_SIZE);
        const res = await postAndPollDeviceState<any>('save_state', {records: batch});

        if (res && res.ok === true) {
          const sentTsByKey = new Map<string, number>();
          for (const rec of batch) {
            sentTsByKey.set(rec.key, rec.updatedAt);
          }
          const latestQueue = readQueue();
          const remaining = latestQueue.filter((item) => {
            const sentTs = sentTsByKey.get(item.key);
            if (sentTs === undefined) return true;
            return item.updatedAt > sentTs;
          });
          writeQueue(remaining);
          if (remaining.length === 0) break;
          continue;
        }

        // retryable:true or network/non-ok error: keep records in queue and stop this cycle
        break;
      }
    } catch {
      // Never throw to UI
    } finally {
      if (activePushPromise === run) {
        activePushPromise = null;
      }
    }
  })();

  activePushPromise = run;
  return run;
}

function validateVoiceMovement(id: string, value: unknown): Record<string, unknown> | null {
  if (!isPlainObject(value)) return null;
  const day = typeof value.day === 'string' ? value.day.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;

  const vehicles = Array.isArray(value.vehicles)
    ? value.vehicles
        .filter((v) => isPlainObject(v))
        .slice(0, MAX_VEHICLES_PER_MOVEMENT)
        .map((v) => {
          const item = v as Record<string, unknown>;
          return {
            text: typeof item.text === 'string' ? item.text.trim() : '',
            ...(typeof item.quantity === 'number' && Number.isFinite(item.quantity)
              ? {quantity: item.quantity}
              : {}),
            ...(typeof item.unit === 'string' && item.unit.trim()
              ? {unit: item.unit.trim()}
              : {}),
            ...(typeof item.quantityText === 'string' && item.quantityText.trim()
              ? {quantityText: item.quantityText.trim()}
              : {}),
          };
        })
    : [];

  const createdAt =
    typeof value.createdAt === 'string' && value.createdAt.trim()
      ? value.createdAt.trim()
      : new Date().toISOString();
  const updatedAt =
    typeof value.updatedAt === 'string' && value.updatedAt.trim()
      ? value.updatedAt.trim()
      : createdAt;

  return {
    id: typeof value.id === 'string' && value.id.trim() ? value.id.trim() : id,
    day,
    repName: typeof value.repName === 'string' ? value.repName.trim() : '',
    ...(typeof value.repPhone === 'string' && value.repPhone.trim()
      ? {repPhone: value.repPhone.trim()}
      : {}),
    vehicles,
    ...(typeof value.destination === 'string' && value.destination.trim()
      ? {destination: value.destination.trim()}
      : {}),
    ...(typeof value.client === 'string' && value.client.trim()
      ? {client: value.client.trim()}
      : {}),
    ...(typeof value.departedAt === 'string' && value.departedAt.trim()
      ? {departedAt: value.departedAt.trim()}
      : {}),
    ...(typeof value.returnedAt === 'string' && value.returnedAt.trim()
      ? {returnedAt: value.returnedAt.trim()}
      : {}),
    status: value.status === 'closed' ? 'closed' : 'open',
    collapsed: Boolean(value.collapsed),
    createdAt,
    updatedAt,
    ...(typeof value.sourceSentence === 'string' && value.sourceSentence
      ? {sourceSentence: value.sourceSentence}
      : {}),
  };
}

function validateRepOverrides(value: unknown): Record<string, string> | null {
  if (!isPlainObject(value)) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof k === 'string' && k.trim() && typeof v === 'string' && v.trim()) {
      out[k.trim()] = v.trim();
    }
  }
  return out;
}

function validateLedgerEntry(id: string, value: unknown): Record<string, unknown> | null {
  if (!isPlainObject(value)) return null;
  const totalDeducted = Number(value.totalDeducted);
  if (!Number.isFinite(totalDeducted)) return null;
  return {
    ...value,
    id: typeof value.id === 'string' && value.id.trim() ? value.id.trim() : id,
    date: typeof value.date === 'string' ? value.date : '',
    clientName: typeof value.clientName === 'string' ? value.clientName : '',
    basculeAmount: Number.isFinite(Number(value.basculeAmount)) ? Number(value.basculeAmount) : 0,
    tollAmount: Number.isFinite(Number(value.tollAmount)) ? Number(value.tollAmount) : 0,
    totalDeducted,
    balanceBefore: Number.isFinite(Number(value.balanceBefore)) ? Number(value.balanceBefore) : 0,
    balanceAfter: Number.isFinite(Number(value.balanceAfter)) ? Number(value.balanceAfter) : 0,
    notes: typeof value.notes === 'string' ? value.notes : '',
    basculeProofDataUrl:
      typeof value.basculeProofDataUrl === 'string' ? value.basculeProofDataUrl : '',
    basculeProofName: typeof value.basculeProofName === 'string' ? value.basculeProofName : '',
    tollProofDataUrl: typeof value.tollProofDataUrl === 'string' ? value.tollProofDataUrl : '',
    tollProofName: typeof value.tollProofName === 'string' ? value.tollProofName : '',
    createdAt:
      typeof value.createdAt === 'string' && value.createdAt
        ? value.createdAt
        : new Date().toISOString(),
  };
}

function validateDispatchDrivers(value: unknown): Record<string, unknown> | null {
  if (!isPlainObject(value)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, raw] of Object.entries(value)) {
    if (!isPlainObject(raw)) continue;
    const driverName = typeof raw.driverName === 'string' ? raw.driverName.trim() : '';
    if (!driverName) continue;
    out[k] = {
      driverName,
      driverPhone: typeof raw.driverPhone === 'string' ? raw.driverPhone.trim() : '',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    };
  }
  return out;
}

function validateDispatchReps(value: unknown): Record<string, unknown> | null {
  if (!isPlainObject(value)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, raw] of Object.entries(value)) {
    if (!isPlainObject(raw)) continue;
    const repName = typeof raw.repName === 'string' ? raw.repName.trim() : '';
    if (!repName) continue;
    out[k] = {
      repName,
      repPhone: typeof raw.repPhone === 'string' ? raw.repPhone.trim() : '',
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    };
  }
  return out;
}

function validateDispatchRoutes(value: unknown): {fromList: string[]; toList: string[]} | null {
  if (!isPlainObject(value)) return null;
  if (!Array.isArray(value.fromList) && !Array.isArray(value.toList)) return null;
  const fromList = Array.isArray(value.fromList)
    ? value.fromList.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];
  const toList = Array.isArray(value.toList)
    ? value.toList.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];
  return {fromList, toList};
}

function validateDispatchVehicleTypes(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/\s+/g, ' ');
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export async function pullDeviceState(): Promise<boolean> {
  if (!DEVICE_STATE_URL) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (!getSessionToken()) return false;
  if (activePullPromise) return activePullPromise;

  let run!: Promise<boolean>;
  run = (async () => {
    try {
      const meta = readMeta();
      const since = meta.lastPulledAt > 0 ? Math.max(0, meta.lastPulledAt - 1000) : 0;

      const allRows: RawServerRow[] = [];
      let offset = 0;
      let completed = false;
      let maxRowTs = meta.lastPulledAt;

      for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
        const res = await postAndPollDeviceState<any>('list_state', {
          since,
          offset,
          limit: PULL_PAGE_LIMIT,
        });
        if (!res || res.ok !== true) {
          return false;
        }
        const payload = Array.isArray(res.rows)
          ? res
          : isPlainObject(res.data) && Array.isArray(res.data.rows)
          ? res.data
          : null;
        if (!payload || !Array.isArray(payload.rows)) {
          return false;
        }

        const pageRows = payload.rows as RawServerRow[];
        for (const row of pageRows) {
          allRows.push(row);
        }

        const nextOffset = payload.nextOffset;
        if (
          typeof nextOffset === 'number' &&
          Number.isFinite(nextOffset) &&
          nextOffset > offset &&
          pageRows.length > 0
        ) {
          offset = nextOffset;
          continue;
        }
        completed = true;
        break;
      }

      if (!completed) {
        return false;
      }

      if (allRows.length === 0) {
        writeMeta(meta.lastPulledAt > 0 ? meta.lastPulledAt : Date.now());
        return true;
      }

      const tsMap = readKeyTimestamps();
      const pendingQueueByKey = new Map<string, DeviceStateRecord>();
      for (const item of readQueue()) {
        const prev = pendingQueueByKey.get(item.key);
        if (!prev || item.updatedAt >= prev.updatedAt) {
          pendingQueueByKey.set(item.key, item);
        }
      }

      const currentPhone = getCurrentOwnerPhone();
      const changedKeys: string[] = [];

      // Lazy-loaded local collections (only written back if actually modified)
      let movementsDirty = false;
      let movements: Array<Record<string, unknown>> | null = null;
      const getMovements = () => {
        if (movements === null) {
          const parsed = safeJsonParse<unknown>(safeLocalGet(VOICE_MOVEMENTS_KEY), []);
          movements = Array.isArray(parsed)
            ? parsed.filter((m): m is Record<string, unknown> => isPlainObject(m))
            : [];
        }
        return movements;
      };

      const ledgersByPhone = new Map<string, BasculeTollLedger>();
      const dirtyLedgerPhones = new Set<string>();
      const getLedger = (phone: string): BasculeTollLedger => {
        const key = normalizePhone(phone) || 'default';
        const cached = ledgersByPhone.get(key);
        if (cached) return cached;
        const parsed = safeJsonParse<unknown>(safeLocalGet(getBasculeLedgerStorageKey(key)), null);
        const ledger: BasculeTollLedger = isPlainObject(parsed)
          ? {
              fixedCustody: Number.isFinite(Number(parsed.fixedCustody))
                ? Number(parsed.fixedCustody)
                : 0,
              currentBalance: Number.isFinite(Number(parsed.currentBalance))
                ? Number(parsed.currentBalance)
                : 0,
              entries: Array.isArray(parsed.entries)
                ? (parsed.entries.filter((e) => isPlainObject(e)) as unknown as BasculeTollEntry[])
                : [],
            }
          : {fixedCustody: 0, currentBalance: 0, entries: []};
        ledgersByPhone.set(key, ledger);
        return ledger;
      };

      const shouldApply = (key: string, rowTs: number, localItemTs?: number): boolean => {
        const queued = pendingQueueByKey.get(key);
        if (queued && queued.updatedAt >= rowTs) {
          return false;
        }
        const storedTs = tsMap[key] ?? 0;
        const effectiveLocalTs = Math.max(storedTs, Number.isFinite(localItemTs) ? localItemTs! : 0);
        if (effectiveLocalTs > rowTs) {
          return false;
        }
        return true;
      };

      for (const rawRow of allRows) {
        if (!isPlainObject(rawRow)) continue;
        const key = typeof rawRow.key === 'string' ? rawRow.key.trim() : '';
        if (!key) continue;
        const rowTs = parseTimestampMs(rawRow.updatedAt);
        if (!Number.isFinite(rowTs)) continue;
        if (rowTs > maxRowTs) maxRowTs = rowTs;

        const deleted = rawRow.deleted === true;
        const rowOwnerPhone =
          typeof rawRow.ownerPhone === 'string' ? normalizePhone(rawRow.ownerPhone) : '';

        if (key.startsWith('mv:')) {
          const mvId = key.slice(3).trim();
          if (!mvId) continue;
          const list = getMovements();
          const idx = list.findIndex((m) => String(m.id || '').trim() === mvId);
          const localItemTs = idx !== -1 ? parseTimestampMs(list[idx].updatedAt) : 0;
          if (!shouldApply(key, rowTs, localItemTs)) continue;

          if (deleted) {
            if (idx !== -1) {
              list.splice(idx, 1);
              movementsDirty = true;
            }
          } else {
            const valid = validateVoiceMovement(mvId, rawRow.value);
            if (!valid) continue;
            if (idx !== -1) {
              list[idx] = valid;
            } else {
              list.push(valid);
            }
            movementsDirty = true;
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key === 'reps') {
          if (!shouldApply(key, rowTs)) continue;
          if (deleted) {
            safeLocalSet(LOCAL_REP_OVERRIDES_KEY, JSON.stringify({}));
          } else {
            const valid = validateRepOverrides(rawRow.value);
            if (!valid) continue;
            safeLocalSet(LOCAL_REP_OVERRIDES_KEY, JSON.stringify(valid));
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key.startsWith('ledger:')) {
          const entryId = key.slice(7).trim();
          if (!entryId) continue;
          const targetPhone = rowOwnerPhone || currentPhone;
          if (!targetPhone) continue;
          if (currentPhone && rowOwnerPhone && rowOwnerPhone !== currentPhone) continue;

          const ledger = getLedger(targetPhone);
          const idx = ledger.entries.findIndex((e) => String(e.id || '').trim() === entryId);
          const localItemTs = idx !== -1 ? parseTimestampMs(ledger.entries[idx].createdAt) : 0;
          if (!shouldApply(key, rowTs, localItemTs)) continue;

          if (deleted) {
            if (idx !== -1) {
              ledger.entries.splice(idx, 1);
              dirtyLedgerPhones.add(targetPhone);
            }
          } else {
            const valid = validateLedgerEntry(entryId, rawRow.value);
            if (!valid) continue;
            const merged = mergeLedgerEntryPreservingProofs(
              valid,
              idx !== -1 ? ledger.entries[idx] : undefined
            );
            if (idx !== -1) {
              ledger.entries[idx] = merged;
            } else {
              ledger.entries.push(merged);
            }
            dirtyLedgerPhones.add(targetPhone);
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key.startsWith('ledgerFixed:')) {
          const phone = normalizePhone(key.slice(12).trim()) || rowOwnerPhone;
          if (!phone) continue;
          if (currentPhone && phone !== currentPhone) continue;
          if (!shouldApply(key, rowTs)) continue;

          const ledger = getLedger(phone);
          if (deleted) {
            ledger.fixedCustody = 0;
            dirtyLedgerPhones.add(phone);
          } else {
            const rawVal = rawRow.value;
            const fixedAmount = isPlainObject(rawVal)
              ? Number(rawVal.fixedCustody)
              : typeof rawVal === 'number'
              ? rawVal
              : NaN;
            if (!Number.isFinite(fixedAmount)) continue;
            ledger.fixedCustody = fixedAmount;
            dirtyLedgerPhones.add(phone);
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key === 'veh:drivers') {
          if (!shouldApply(key, rowTs)) continue;
          if (deleted) {
            safeLocalSet(DRIVERS_STORAGE_KEY, JSON.stringify({}));
          } else {
            const valid = validateDispatchDrivers(rawRow.value);
            if (!valid) continue;
            safeLocalSet(DRIVERS_STORAGE_KEY, JSON.stringify(valid));
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key === 'veh:reps') {
          if (!shouldApply(key, rowTs)) continue;
          if (deleted) {
            safeLocalSet(REPS_STORAGE_KEY, JSON.stringify({}));
          } else {
            const valid = validateDispatchReps(rawRow.value);
            if (!valid) continue;
            safeLocalSet(REPS_STORAGE_KEY, JSON.stringify(valid));
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key === 'veh:routes') {
          if (!shouldApply(key, rowTs)) continue;
          if (deleted) {
            safeLocalSet(ROUTES_STORAGE_KEY, JSON.stringify({fromList: [], toList: []}));
          } else {
            const valid = validateDispatchRoutes(rawRow.value);
            if (!valid) continue;
            safeLocalSet(ROUTES_STORAGE_KEY, JSON.stringify(valid));
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key === 'veh:types') {
          if (!shouldApply(key, rowTs)) continue;
          if (deleted) {
            safeLocalSet(VEHICLE_TYPES_STORAGE_KEY, JSON.stringify([]));
          } else {
            const valid = validateDispatchVehicleTypes(rawRow.value);
            if (!valid) continue;
            safeLocalSet(VEHICLE_TYPES_STORAGE_KEY, JSON.stringify(valid));
          }
          tsMap[key] = rowTs;
          changedKeys.push(key);
          continue;
        }

        if (key.startsWith('board:')) {
          continue;
        }
      }

      if (movementsDirty) {
        const sorted = [...getMovements()].sort((a, b) => {
          const aTs = parseTimestampMs(a.createdAt) || parseTimestampMs(a.updatedAt) || 0;
          const bTs = parseTimestampMs(b.createdAt) || parseTimestampMs(b.updatedAt) || 0;
          return bTs - aTs;
        });
        safeLocalSet(VOICE_MOVEMENTS_KEY, JSON.stringify(sorted.slice(0, MAX_STORED_MOVEMENTS)));
      }

      for (const phone of dirtyLedgerPhones) {
        const ledger = ledgersByPhone.get(phone);
        if (!ledger) continue;
        ledger.entries.sort((a, b) => {
          const aTs = parseTimestampMs(a.createdAt) || 0;
          const bTs = parseTimestampMs(b.createdAt) || 0;
          return bTs - aTs;
        });
        safeLocalSet(getBasculeLedgerStorageKey(phone), JSON.stringify(ledger));
      }

      if (changedKeys.length > 0) {
        writeKeyTimestamps(tsMap);
        try {
          window.dispatchEvent(
            new CustomEvent(DEVICE_STATE_UPDATED_EVENT, {detail: {keys: changedKeys}})
          );
        } catch {
          // Ignore event errors
        }
      }

      writeMeta(maxRowTs > 0 ? maxRowTs : Date.now());
      return true;
    } catch {
      return false;
    } finally {
      if (activePullPromise === run) {
        activePullPromise = null;
      }
    }
  })();

  activePullPromise = run;
  return run;
}
