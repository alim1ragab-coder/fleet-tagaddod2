import {AnalysisRecord} from '../types';
import {APP_CONFIG, apiPost} from './sheetsApi';

/**
 * Sends a rep's analysis to the sheet so the supervisor can see it.
 *
 * The analysis itself stays on the phone: this is a copy of the figures, keyed by
 * the same id. A row that fails to send is remembered and retried later, because a
 * supervisor screen that silently misses analyses is worse than one that lags.
 */
const PENDING_SYNC_KEY = 'tagaddod_analyses_sync_pending_v1';
const MAX_FLUSH_PER_RUN = 12;

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function sessionToken(): string {
  if (!hasStorage()) return '';
  return window.localStorage.getItem(APP_CONFIG.sessionKey) || '';
}

function readPending(): string[] {
  if (!hasStorage()) return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PENDING_SYNC_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.map((id) => String(id || '')).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function writePending(ids: string[]): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify([...new Set(ids)].slice(0, 200)));
  } catch {
    // Ignore quota errors: the next save will try again anyway.
  }
}

function markPending(id: string): void {
  if (!id) return;
  writePending([...readPending(), id]);
}

function clearPending(id: string): void {
  const next = readPending().filter((item) => item !== id);
  writePending(next);
}

export function pendingAnalysisSyncCount(): number {
  return readPending().length;
}

export function analysisSyncPayload(record: AnalysisRecord): Record<string, any> {
  return {
    id: record.id,
    date: record.date,
    clientName: record.clientName,
    vehicleType: record.vehicleType,
    repName: record.repName,
    repPhone: record.repPhone || '',
    emptyWeight: record.emptyWeight,
    beforeBoil: record.beforeBoil,
    afterBoil: record.afterBoil,
    sedimentWeight: record.sedimentWeight,
    waterPct: record.waterPct,
    sedimentPct: record.sedimentPct,
    acidPct: record.acidPct,
    deductionPerTon: record.deductionPerTon,
    createdAt: record.createdAt,
    // '' rather than null on the wire: the sheet stores text, and an empty cell is
    // what the supervisor screen reads as "not shared".
    sharedAt: record.sharedAt || '',
  };
}

/** Fire-and-forget: the rep's screen never waits for the sheet. */
export async function pushAnalysisRecord(record: AnalysisRecord): Promise<boolean> {
  const token = sessionToken();
  if (!token || typeof navigator === 'undefined' || !navigator.onLine) {
    markPending(record.id);
    return false;
  }
  try {
    await apiPost('save_analysis', analysisSyncPayload(record), token);
    clearPending(record.id);
    return true;
  } catch {
    markPending(record.id);
    return false;
  }
}

/**
 * Retries what did not reach the sheet, one record at a time. `records` is the
 * caller's current list, so a deleted analysis is simply dropped from the queue.
 */
export async function flushPendingAnalyses(
  records: AnalysisRecord[]
): Promise<number> {
  const pending = readPending();
  if (!pending.length) return 0;
  const token = sessionToken();
  if (!token || typeof navigator === 'undefined' || !navigator.onLine) return 0;
  const byId = new Map(records.map((record) => [record.id, record]));
  const missing = pending.filter((id) => !byId.has(id));
  if (missing.length) writePending(pending.filter((id) => byId.has(id)));
  let sent = 0;
  for (const id of pending.slice(0, MAX_FLUSH_PER_RUN)) {
    const record = byId.get(id);
    if (!record) continue;
    if (await pushAnalysisRecord(record)) sent += 1;
  }
  return sent;
}
