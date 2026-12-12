const STORAGE_KEY = 'tagaddod_smart_suggestions_v1';

interface SuggestionStoreData {
  counts: Record<string, Record<string, number>>;
  dismissed: Record<string, string[]>;
}

function readStore(): SuggestionStoreData {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (parsed && typeof parsed === 'object') {
      return {
        counts: parsed.counts && typeof parsed.counts === 'object' ? parsed.counts : {},
        dismissed:
          parsed.dismissed && typeof parsed.dismissed === 'object' ? parsed.dismissed : {},
      };
    }
  } catch {
    // Ignore parse errors
  }
  return {counts: {}, dismissed: {}};
}

function writeStore(data: SuggestionStoreData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordFieldSuggestion(fieldKey: string, value: string): void {
  const clean = String(value || '').trim();
  if (!fieldKey || !clean) return;
  const store = readStore();
  if (!store.counts[fieldKey]) store.counts[fieldKey] = {};
  store.counts[fieldKey][clean] = (store.counts[fieldKey][clean] || 0) + 1;
  if (Array.isArray(store.dismissed[fieldKey])) {
    store.dismissed[fieldKey] = store.dismissed[fieldKey].filter((v) => v !== clean);
  }
  writeStore(store);
}

export function dismissFieldSuggestion(fieldKey: string, value: string): void {
  const clean = String(value || '').trim();
  if (!fieldKey || !clean) return;
  const store = readStore();
  if (!store.dismissed[fieldKey]) store.dismissed[fieldKey] = [];
  if (!store.dismissed[fieldKey].includes(clean)) {
    store.dismissed[fieldKey].push(clean);
  }
  if (store.counts[fieldKey]) {
    delete store.counts[fieldKey][clean];
  }
  writeStore(store);
}

export function getRankedFieldSuggestions(
  fieldKey: string,
  defaults: string[] = []
): string[] {
  const store = readStore();
  const dismissed = new Set(store.dismissed[fieldKey] || []);
  const learnedCounts = store.counts[fieldKey] || {};

  const frequency = new Map<string, number>();
  defaults.forEach((item) => {
    const clean = String(item || '').trim();
    if (!clean || dismissed.has(clean)) return;
    frequency.set(clean, (frequency.get(clean) || 0) + 1);
  });

  Object.entries(learnedCounts).forEach(([val, count]) => {
    const clean = val.trim();
    if (!clean || dismissed.has(clean)) return;
    frequency.set(clean, (frequency.get(clean) || 0) + Number(count || 1) * 3);
  });

  return Array.from(frequency.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'))
    .map(([label]) => label);
}
