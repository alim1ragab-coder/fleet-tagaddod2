export const PLACE_ALIASES_STORAGE_KEY = 'tagaddod_place_aliases_v1';

const TASHKEEL_RE = /[\u064B-\u065F\u0670\u0640]/g;

/**
 * Unified Arabic text normalization used across places, clients, and duplicate detection:
 * - Unifies أ إ آ ا -> ا
 * - Unifies ى -> ي
 * - Unifies ة -> ه
 * - Strips Arabic tashkeel / tatweel
 * - Collapses multiple spaces and trims both ends
 */
export function normalizeArabicText(value?: string): string {
  return String(value ?? '')
    .replace(TASHKEEL_RE, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function cleanDisplayLabel(value?: string): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export type PlaceAliasesMap = Record<string, string>;

export function loadPlaceAliases(): PlaceAliasesMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = JSON.parse(localStorage.getItem(PLACE_ALIASES_STORAGE_KEY) || '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const cleaned: PlaceAliasesMap = {};
      for (const [key, val] of Object.entries(raw)) {
        const normKey = normalizeArabicText(key);
        const label = cleanDisplayLabel(String(val || ''));
        if (normKey && label) {
          cleaned[normKey] = label;
        }
      }
      return cleaned;
    }
  } catch {
    // Ignore corrupt localStorage
  }
  return {};
}

export function savePlaceAlias(rawKey: string, canonicalLabel: string): PlaceAliasesMap {
  const normKey = normalizeArabicText(rawKey);
  const label = cleanDisplayLabel(canonicalLabel);
  const current = loadPlaceAliases();
  if (!normKey || !label) return current;
  const next: PlaceAliasesMap = {...current, [normKey]: label};
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PLACE_ALIASES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota
    }
  }
  return next;
}

export function resolveCanonicalPlace(
  rawPlace?: string,
  aliases?: PlaceAliasesMap
): string {
  const clean = cleanDisplayLabel(rawPlace);
  if (!clean) return '';
  const norm = normalizeArabicText(clean);
  if (!norm) return clean;
  const map = aliases ?? loadPlaceAliases();
  return map[norm] || clean;
}

/**
 * Deduplicates a list of places using Arabic normalization + supervisor-chosen aliases.
 * Preserves first-seen spelling (or chosen alias) and avoids adding normalized duplicates.
 */
export function buildCanonicalPlaceList(
  rawPlaces: Array<string | undefined | null>,
  aliases?: PlaceAliasesMap
): string[] {
  const map = aliases ?? loadPlaceAliases();
  const seen = new Map<string, string>();
  for (const raw of rawPlaces) {
    const clean = cleanDisplayLabel(raw || '');
    if (!clean) continue;
    const norm = normalizeArabicText(clean);
    if (!norm) continue;
    if (!seen.has(norm)) {
      seen.set(norm, map[norm] || clean);
    }
  }
  return [...seen.values()];
}

/**
 * Given a new place typed by the user, if it normalizes to an existing canonical place,
 * returns the existing canonical spelling instead of creating a duplicate.
 */
export function matchExistingCanonicalPlace(
  rawPlace: string,
  existingPlaces: string[],
  aliases?: PlaceAliasesMap
): string {
  const clean = cleanDisplayLabel(rawPlace);
  if (!clean) return '';
  const norm = normalizeArabicText(clean);
  if (!norm) return clean;
  const map = aliases ?? loadPlaceAliases();
  if (map[norm]) return map[norm];
  for (const existing of existingPlaces) {
    const exClean = cleanDisplayLabel(existing);
    if (exClean && normalizeArabicText(exClean) === norm) {
      return exClean;
    }
  }
  return clean;
}

export interface DuplicatePlaceVariant {
  label: string;
  count: number;
}

export interface DuplicatePlaceGroup {
  normKey: string;
  variants: DuplicatePlaceVariant[];
  totalCount: number;
  currentCanonical: string;
}

/**
 * Finds groups of place spellings that collapse to the same Arabic-normalized key.
 * Used locally in AdminView to suggest canonical spellings without modifying Google Sheets.
 */
export function findDuplicatePlaceGroups(
  rawPlaces: Array<string | undefined | null>,
  aliases?: PlaceAliasesMap
): DuplicatePlaceGroup[] {
  const map = aliases ?? loadPlaceAliases();
  const buckets = new Map<string, Map<string, number>>();

  for (const raw of rawPlaces) {
    const clean = cleanDisplayLabel(raw || '');
    if (!clean) continue;
    const norm = normalizeArabicText(clean);
    if (!norm) continue;
    let variants = buckets.get(norm);
    if (!variants) {
      variants = new Map<string, number>();
      buckets.set(norm, variants);
    }
    variants.set(clean, (variants.get(clean) || 0) + 1);
  }

  const groups: DuplicatePlaceGroup[] = [];
  buckets.forEach((variantsMap, normKey) => {
    if (variantsMap.size <= 1) return;
    const variants: DuplicatePlaceVariant[] = [...variantsMap.entries()]
      .map(([label, count]) => ({label, count}))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ar'));
    const totalCount = variants.reduce((sum, v) => sum + v.count, 0);
    groups.push({
      normKey,
      variants,
      totalCount,
      currentCanonical: map[normKey] || variants[0].label,
    });
  });

  groups.sort((a, b) => b.totalCount - a.totalCount || a.currentCanonical.localeCompare(b.currentCanonical, 'ar'));
  return groups;
}

/**
 * Formats an ISO date string (YYYY-MM-DD or ISO timestamp) as DD/MM/YYYY for UI display.
 */
export function formatDateDMY(rawDate?: string): string {
  const raw = String(rawDate || '').trim();
  if (!raw) return '-';
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    return `${dd.padStart(2, '0')}/${mm.padStart(2, '0')}/${yyyy}`;
  }
  const dmyMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    return `${dd.padStart(2, '0')}/${mm.padStart(2, '0')}/${yyyy}`;
  }
  return raw;
}

const PLACEHOLDER_ACCOUNT_NAMES = new Set([
  'جديد',
  'مستخدم جديد',
  'مندوب جديد',
  'حساب جديد',
  'غير معروف',
  'بدون اسم',
  'new',
  'unknown',
  '-',
  '—',
]);

/**
 * Returns the real user/rep name, or '' if the stored value is empty or a placeholder such as "جديد".
 */
export function getDisplayRepName(rawName?: string | null): string {
  const clean = cleanDisplayLabel(rawName || '');
  if (!clean) return '';
  const norm = normalizeArabicText(clean);
  if (!norm || PLACEHOLDER_ACCOUNT_NAMES.has(norm)) return '';
  return clean;
}

