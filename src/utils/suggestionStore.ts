import {useEffect, useMemo, useState} from 'react';
import {normalizeArabicText} from './arabicNormalize';

const STORAGE_KEY = 'tagaddod_field_suggestions_v2';
const LEGACY_STORAGE_KEY = 'tagaddod_field_suggestions_v1';
/**
 * Buckets dropped when moving to v2. The client-name field used to keep a list on
 * the device that could survive a deploy and keep offering stale names, so it is
 * rebuilt from the real state instead.
 */
const DROPPED_ON_MIGRATION = new Set(['analysis:client']);

interface TermStat {
  label: string;
  count: number;
  updatedAt: number;
}

interface FieldSuggestionBucket {
  terms: Record<string, TermStat>;
  /**
   * Maps normalized term -> historical occurrence count at dismissal time.
   * Any term present here is hidden until explicitly recorded again in THIS field.
   */
  dismissed: Record<string, number>;
}

type SuggestionStoreShape = Record<string, FieldSuggestionBucket>;

export function normalizeSuggestionTerm(value: string): string {
  // Same Arabic folding as the rest of the app: أ إ آ -> ا, ى -> ي, ة -> ه,
  // and tatweel/diacritics stripped, so «اش» finds «أشرف».
  return normalizeArabicText(String(value || ''));
}

function cleanLabel(value: string): string {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

const LOCATION_FIELD_PREFIX = 'location:';

/**
 * Customer-location fields own their own suggestion pool: 'location:client' / 'location:place'.
 * Every other field must never offer a saved customer location.
 */
export function isLocationFieldKey(fieldKey?: string): boolean {
  return Boolean(fieldKey && fieldKey.startsWith(LOCATION_FIELD_PREFIX));
}

/**
 * Collects every term recorded inside the customer-locations fields, normalized,
 * so it can be kept out of all other fields' suggestion lists.
 */
function collectLocationNorms(store: SuggestionStoreShape): Set<string> {
  const norms = new Set<string>();
  Object.entries(store).forEach(([key, bucket]) => {
    if (!isLocationFieldKey(key) || !bucket?.terms) return;
    Object.values(bucket.terms).forEach((stat) => {
      const norm = normalizeSuggestionTerm(stat?.label || '');
      if (norm) norms.add(norm);
    });
  });
  return norms;
}

function migrateLegacyStore(): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(STORAGE_KEY) !== null) return;
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return;
    const legacy = JSON.parse(legacyRaw);
    const migrated: SuggestionStoreShape =
      legacy && typeof legacy === 'object' && !Array.isArray(legacy) ? legacy : {};
    DROPPED_ON_MIGRATION.forEach((key) => {
      delete migrated[key];
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // A failed migration only costs the old list; never block the app on it.
  }
}

function readStore(): SuggestionStoreShape {
  if (typeof window === 'undefined') return {};
  migrateLegacyStore();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as SuggestionStoreShape;
    }
  } catch {
    // Ignore corrupt localStorage data
  }
  return {};
}

function writeStore(next: SuggestionStoreShape): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota failures
  }
}

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeSuggestionStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Records an active submission/usage of a value in a SPECIFIC field only.
 * Un-dismisses that value in this field (if previously deleted) and increments its frequency count.
 */
export function recordFieldSuggestion(fieldKey: string, rawValue: string): void {
  if (!fieldKey) return;
  const label = cleanLabel(rawValue);
  const norm = normalizeSuggestionTerm(label);
  if (!norm) return;

  const store = readStore();
  const bucket: FieldSuggestionBucket = store[fieldKey] || {terms: {}, dismissed: {}};
  const prev = bucket.terms[norm];

  // Clear dismissal ONLY in this field because user actively submitted with it here again
  if (bucket.dismissed && Object.prototype.hasOwnProperty.call(bucket.dismissed, norm)) {
    delete bucket.dismissed[norm];
  }

  bucket.terms[norm] = {
    label,
    count: (prev?.count || 0) + 1,
    updatedAt: Date.now(),
  };

  store[fieldKey] = bucket;
  writeStore(store);
  notifyListeners();
}

/**
 * Dismisses a suggestion from a SPECIFIC field ONLY.
 * It will remain hidden (even if present in older history/defaults) until
 * someone explicitly submits/saves a record with that value inside THIS field again.
 */
export function dismissFieldSuggestion(
  fieldKey: string,
  rawValue: string,
  historicalCount = 0
): void {
  if (!fieldKey) return;
  const norm = normalizeSuggestionTerm(rawValue);
  if (!norm) return;

  const store = readStore();
  const bucket: FieldSuggestionBucket = store[fieldKey] || {terms: {}, dismissed: {}};

  if (bucket.terms && Object.prototype.hasOwnProperty.call(bucket.terms, norm)) {
    delete bucket.terms[norm];
  }
  if (!bucket.dismissed) bucket.dismissed = {};
  bucket.dismissed[norm] = Math.max(0, Number(historicalCount) || 0);

  store[fieldKey] = bucket;
  writeStore(store);
  notifyListeners();
}

const ISOLATION_MIGRATION_KEY = 'tagaddod_suggestions_isolated_v1';

/**
 * One-time cleanup: moves legacy shared:client terms into analysis:client
 * (without overwriting existing analysis:client terms) and removes shared:client.
 */
export function migrateIsolatedSuggestions(): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(ISOLATION_MIGRATION_KEY) === '1') return;
    const store = readStore();
    const sharedBucket = store['shared:client'];
    if (sharedBucket && typeof sharedBucket === 'object') {
      const analysisBucket: FieldSuggestionBucket = store['analysis:client'] || {
        terms: {},
        dismissed: {},
      };
      const sharedTerms = sharedBucket.terms || {};
      for (const [norm, stat] of Object.entries(sharedTerms)) {
        if (
          norm &&
          stat?.label &&
          !analysisBucket.terms[norm] &&
          !(analysisBucket.dismissed && Object.prototype.hasOwnProperty.call(analysisBucket.dismissed, norm))
        ) {
          analysisBucket.terms[norm] = stat;
        }
      }
      store['analysis:client'] = analysisBucket;
      delete store['shared:client'];
      writeStore(store);
      notifyListeners();
    }
    localStorage.setItem(ISOLATION_MIGRATION_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Removes locally stored terms from a specific field bucket when they belong to a foreign
 * source and do NOT exist in that field's own real records.
 */
export function pruneForeignTermsFromBucket(
  fieldKey: string,
  foreignNorms: Set<string>,
  ownNorms: Set<string>,
  normalizeFn: (val: string) => string = normalizeSuggestionTerm
): boolean {
  if (!fieldKey || foreignNorms.size === 0) return false;
  const store = readStore();
  const bucket = store[fieldKey];
  if (!bucket?.terms) return false;
  let changed = false;
  for (const [key, stat] of Object.entries(bucket.terms)) {
    const norm = normalizeFn(stat?.label || key);
    if (!norm) continue;
    if (foreignNorms.has(norm) && !ownNorms.has(norm)) {
      delete bucket.terms[key];
      changed = true;
    }
  }
  if (changed) {
    store[fieldKey] = bucket;
    writeStore(store);
    notifyListeners();
  }
  return changed;
}

const LOCATION_ISOLATION_KEY = 'tagaddod_location_suggestions_isolated_v1';

/**
 * One-time cleanup for devices that already mixed customer locations into other fields'
 * suggestion lists: removes every term that also lives in a customer-locations field from
 * all non-location fields. Runs once, then only the live filter in rankFieldSuggestions applies.
 */
export function pruneLocationTermsFromOtherFields(): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(LOCATION_ISOLATION_KEY) === '1') return;
    const store = readStore();
    const locationNorms = collectLocationNorms(store);
    let changed = false;
    if (locationNorms.size > 0) {
      Object.entries(store).forEach(([key, bucket]) => {
        if (isLocationFieldKey(key) || !bucket?.terms) return;
        for (const [termKey, stat] of Object.entries(bucket.terms)) {
          const norm = normalizeSuggestionTerm(stat?.label || termKey);
          if (norm && locationNorms.has(norm)) {
            delete bucket.terms[termKey];
            changed = true;
          }
        }
      });
      if (changed) writeStore(store);
    }
    localStorage.setItem(LOCATION_ISOLATION_KEY, '1');
    if (changed) notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

const ANALYSIS_CLIENT_ISOLATION_KEY = 'tagaddod_analysis_client_isolated_v1';

/**
 * One-time cleanup for devices already on v2 that cached travel places/destinations
 * inside `analysis:client`. The list is immediately rebuilt from registered customer
 * locations only, while every other field bucket remains untouched.
 */
export function resetLegacyAnalysisClientBucket(): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(ANALYSIS_CLIENT_ISOLATION_KEY) === '1') return;
    const store = readStore();
    let changed = false;
    if (store['analysis:client']) {
      delete store['analysis:client'];
      writeStore(store);
      changed = true;
    }
    localStorage.setItem(ANALYSIS_CLIENT_ISOLATION_KEY, '1');
    if (changed) notifyListeners();
  } catch {
    // Ignore storage errors
  }
}

export interface RankedSuggestionItem {
  label: string;
  norm: string;
  score: number;
  localCount: number;
  historicalCount: number;
  updatedAt: number;
}

/**
 * Merges candidate strings (preserving duplicate counts from records!) with field-local counts,
 * filters out dismissed terms for this field, and ranks strictly from most-used to least-used.
 */
export function rankFieldSuggestions(
  fieldKey: string | undefined,
  candidates: string[]
): RankedSuggestionItem[] {
  const store = fieldKey ? readStore() : {};
  const bucket: FieldSuggestionBucket | undefined = fieldKey ? store[fieldKey] : undefined;
  const dismissed = bucket?.dismissed || {};
  const localTerms = bucket?.terms || {};

  const map = new Map<
    string,
    {
      label: string;
      historicalCount: number;
      firstOrder: number;
    }
  >();

  candidates.forEach((raw, idx) => {
    const label = cleanLabel(raw);
    const norm = normalizeSuggestionTerm(label);
    if (!norm) return;
    if (Object.prototype.hasOwnProperty.call(dismissed, norm)) return;
    const existing = map.get(norm);
    if (existing) {
      existing.historicalCount += 1;
    } else {
      map.set(norm, {label, historicalCount: 1, firstOrder: idx});
    }
  });

  // Also include terms recorded locally in this field (e.g. re-added after dismissal or newly entered)
  Object.entries(localTerms).forEach(([norm, stat]) => {
    if (Object.prototype.hasOwnProperty.call(dismissed, norm)) return;
    if (!map.has(norm) && stat?.label) {
      map.set(norm, {
        label: cleanLabel(stat.label),
        historicalCount: 0,
        firstOrder: Number.MAX_SAFE_INTEGER,
      });
    }
  });

  // Customer locations stay inside the locations feature: a term saved there is dropped from
  // another field's list unless that field's own records already use it (historicalCount > 0).
  if (!isLocationFieldKey(fieldKey)) {
    const locationNorms = collectLocationNorms(store);
    if (locationNorms.size > 0) {
      map.forEach((entry, norm) => {
        if (entry.historicalCount > 0) return;
        const labelNorm = normalizeSuggestionTerm(entry.label);
        if (locationNorms.has(norm) || (labelNorm && locationNorms.has(labelNorm))) {
          map.delete(norm);
        }
      });
    }
  }

  const ranked: (RankedSuggestionItem & {firstOrder: number})[] = [];
  map.forEach((entry, norm) => {
    const localStat = localTerms[norm];
    const localCount = localStat?.count || 0;
    const updatedAt = localStat?.updatedAt || 0;
    // Weight active submissions heavily so most-typed items lead immediately, plus historical frequency
    const score = localCount * 3 + entry.historicalCount;
    ranked.push({
      label: localStat?.label ? cleanLabel(localStat.label) : entry.label,
      norm,
      score,
      localCount,
      historicalCount: entry.historicalCount,
      updatedAt,
      firstOrder: entry.firstOrder,
    });
  });

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
    return a.label.localeCompare(b.label, 'ar');
  });

  return ranked;
}

/**
 * Normalized terms dismissed from ONE field's suggestion list, live-updated.
 * Dismissal lives in this device's localStorage bucket only: it never touches the
 * records it came from, any other field, or the shared client-locations sheet.
 */
export function useDismissedSuggestionNorms(fieldKey: string | undefined): Set<string> {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!fieldKey) return;
    return subscribeSuggestionStore(() => setRevision((r) => r + 1));
  }, [fieldKey]);

  return useMemo(() => {
    void revision;
    if (!fieldKey) return new Set<string>();
    const bucket = readStore()[fieldKey];
    return new Set(Object.keys(bucket?.dismissed || {}));
  }, [fieldKey, revision]);
}

export function useRankedSuggestions(
  fieldKey: string | undefined,
  candidates: string[]
): RankedSuggestionItem[] {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!fieldKey) return;
    return subscribeSuggestionStore(() => setRevision((r) => r + 1));
  }, [fieldKey]);

  return useMemo(() => {
    void revision;
    return rankFieldSuggestions(fieldKey, candidates);
  }, [fieldKey, candidates, revision]);
}
