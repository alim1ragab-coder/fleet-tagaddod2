import {AnalysisRecord, LabSampleResult} from '../types';
import {getTodayDateString} from './sheetsApi';
import {pushAnalysisRecord} from './analysisSync';

export const ANALYSES_STORAGE_KEY = 'tagaddod_analyses_v1';
export const ANALYSES_CHANGED_EVENT = 'tagaddod:analyses-changed';
const MAX_STORED_ANALYSES = 500;

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function notifyAnalysesChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(ANALYSES_CHANGED_EVENT));
  } catch {
    // Ignore: listeners are optional.
  }
}

export function newAnalysisId(): string {
  return `analysis_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Same client name, ignoring diacritics, alef/ya/ta variants and spacing. */
export function normalizeClientKey(name?: string): string {
  return String(name || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function sanitizeRecord(raw: any): AnalysisRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const date = String(raw.date || '').trim();
  const clientName = String(raw.clientName || '').trim();
  if (!id || !date) return null;
  const num = (v: any) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    id,
    date,
    clientName,
    vehicleType: String(raw.vehicleType || '').trim(),
    repName: String(raw.repName || '').trim(),
    repPhone: String(raw.repPhone || '').trim(),
    emptyWeight: num(raw.emptyWeight),
    beforeBoil: num(raw.beforeBoil),
    afterBoil: num(raw.afterBoil),
    sedimentWeight: num(raw.sedimentWeight),
    waterPct: num(raw.waterPct),
    sedimentPct: num(raw.sedimentPct),
    acidPct: num(raw.acidPct),
    deductionPerTon: num(raw.deductionPerTon),
    createdAt: String(raw.createdAt || new Date().toISOString()),
    sharedAt: sanitizeSharedAt(raw.sharedAt),
  };
}

/**
 * Tri-state on purpose: a string is the share time, null is "saved but never
 * shared", and undefined is a record written before the flag existed.
 */
function sanitizeSharedAt(raw: any): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const value = String(raw).trim();
  if (!value) return null;
  return value;
}

export function loadAnalyses(): AnalysisRecord[] {
  if (!hasStorage()) return [];
  try {
    const raw = window.localStorage.getItem(ANALYSES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeRecord)
      .filter((r): r is AnalysisRecord => Boolean(r))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  } catch {
    return [];
  }
}

function persistAnalyses(list: AnalysisRecord[]): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(
      ANALYSES_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_STORED_ANALYSES))
    );
  } catch {
    // Ignore storage quota errors: the analysis still shows for this session.
  }
}

/** Upserts by id and returns the stored record. */
export function saveAnalysisRecord(
  input: Omit<AnalysisRecord, 'id' | 'createdAt'> & {
    id?: string;
    createdAt?: string;
    sharedAt?: string | null;
  }
): AnalysisRecord {
  const id = input.id || newAnalysisId();
  const existing = loadAnalyses();
  const index = existing.findIndex((r) => r.id === id);
  const previous = index >= 0 ? existing[index] : undefined;
  const record: AnalysisRecord = {
    id,
    date: input.date || getTodayDateString(),
    clientName: String(input.clientName || '').trim(),
    vehicleType: String(input.vehicleType || '').trim(),
    repName: String(input.repName || '').trim(),
    repPhone: String(input.repPhone || '').trim(),
    emptyWeight: Number(input.emptyWeight) || 0,
    beforeBoil: Number(input.beforeBoil) || 0,
    afterBoil: Number(input.afterBoil) || 0,
    sedimentWeight: Number(input.sedimentWeight) || 0,
    waterPct: Number(input.waterPct) || 0,
    sedimentPct: Number(input.sedimentPct) || 0,
    acidPct: Number(input.acidPct) || 0,
    deductionPerTon: Number(input.deductionPerTon) || 0,
    createdAt: input.createdAt || new Date().toISOString(),
    // A re-save (an edit or a second share) never clears a share that already happened.
    sharedAt: input.sharedAt !== undefined ? input.sharedAt : previous ? previous.sharedAt : null,
  };
  const next = index >= 0 ? existing.map((r, i) => (i === index ? record : r)) : [record, ...existing];
  persistAnalyses(next);
  notifyAnalysesChanged();
  // A copy goes to the sheet so the supervisor can see it; the record above is
  // already safe on the phone whatever the network does.
  void pushAnalysisRecord(record);
  return record;
}

export function deleteAnalysisRecord(id: string): void {
  const next = loadAnalyses().filter((r) => r.id !== id);
  persistAnalyses(next);
  notifyAnalysesChanged();
}

export function getAnalysisById(id?: string | null): AnalysisRecord | undefined {
  const key = String(id || '').trim();
  if (!key) return undefined;
  return loadAnalyses().find((r) => r.id === key);
}

/**
 * Records that the rep shared this analysis, so تقفيل اليوم can list it.
 * The first share time is kept when he shares the same analysis again.
 */
export function markAnalysisShared(id?: string | null, at?: string): void {
  const key = String(id || '').trim();
  if (!key) return;
  const list = loadAnalyses();
  const index = list.findIndex((r) => r.id === key);
  if (index < 0) return;
  if (list[index].sharedAt) return;
  const next = list.slice();
  next[index] = {...next[index], sharedAt: at || new Date().toISOString()};
  persistAnalyses(next);
  notifyAnalysesChanged();
  void pushAnalysisRecord(next[index]);
}

/**
 * Whether an analysis counts as shared for the تقفيل اليوم picker.
 * Records saved before the flag existed carry no value at all; they cannot be
 * classified, so they stay visible and drop out with the picker's three-day window.
 */
export function wasAnalysisShared(record: AnalysisRecord): boolean {
  return record.sharedAt === undefined ? true : Boolean(record.sharedAt);
}

export function subscribeAnalyses(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(ANALYSES_CHANGED_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(ANALYSES_CHANGED_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * The analyses this rep did for this client on this date, newest first.
 * The client name and date always come from the closing form, never from a photo.
 */
export function suggestAnalysesFor(
  params: {repPhone?: string; repName?: string; clientName?: string; date?: string},
  list?: AnalysisRecord[]
): AnalysisRecord[] {
  const clientKey = normalizeClientKey(params.clientName);
  const date = String(params.date || '').trim();
  if (!clientKey || !date) return [];
  const phone = String(params.repPhone || '').trim();
  const repKey = normalizeClientKey(params.repName);
  const all = list || loadAnalyses();
  return all
    .filter((r) => r.date === date && normalizeClientKey(r.clientName) === clientKey)
    .filter((r) => {
      const recordPhone = String(r.repPhone || '').trim();
      if (recordPhone && phone) return recordPhone === phone;
      return normalizeClientKey(r.repName) === repKey;
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function analysisToLabResult(record: AnalysisRecord): LabSampleResult {
  return {
    clientName: record.clientName,
    vehicleType: record.vehicleType,
    emptyWeight: record.emptyWeight,
    beforeBoil: record.beforeBoil,
    afterBoil: record.afterBoil,
    sedimentWeight: record.sedimentWeight,
    waterPct: record.waterPct,
    sedimentPct: record.sedimentPct,
    acidPct: record.acidPct,
    deductionPerTon: record.deductionPerTon,
  };
}
