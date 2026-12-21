import {useEffect, useMemo, useState} from 'react';

const STORAGE_KEY = 'tagaddod_field_suggestions_v1';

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
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ar-EG');
}

function cleanLabel(value: string): string {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function readStore(): SuggestionStoreShape {
  if (typeof window === 'undefined') return {};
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
