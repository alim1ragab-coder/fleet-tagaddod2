import {normalizeArabicText} from './arabicNormalize';

export interface ClientSuggestionInputs {
  locationClients?: Array<string | undefined>;
  savedPlaces?: string[];
  locationPlaces?: Array<string | undefined>;
  tripPlaces?: Array<string | undefined>;
}

/**
 * Registered customer names for the analysis form, and nothing else.
 *
 * Travel places and trip destinations (such as «مطاعم المنصورة», «مخزن الأشراف»,
 * «مخزن طنطا») belong strictly to بدل السفر and must never be offered in the
 * analysis client field. The sole source here is registered customer names
 * (`clientLocations.clientName` plus any queued registrations), with any known
 * place name excluded as an extra guard.
 */
export function buildAnalysisClientSuggestions({
  locationClients = [],
  savedPlaces = [],
  locationPlaces = [],
  tripPlaces = [],
}: ClientSuggestionInputs): string[] {
  const placeNorms = new Set<string>();
  const addPlace = (value?: string) => {
    const norm = normalizeArabicText(value || '');
    if (norm) placeNorms.add(norm);
  };
  savedPlaces.forEach(addPlace);
  locationPlaces.forEach(addPlace);
  tripPlaces.forEach(addPlace);

  const seen = new Map<string, string>();
  for (const value of locationClients) {
    const clean = String(value || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = normalizeArabicText(clean);
    if (!key || seen.has(key) || placeNorms.has(key)) continue;
    seen.set(key, clean);
  }
  return [...seen.values()];
}

export function readLastAnalysisClient(): string {
  try {
    const raw = JSON.parse(localStorage.getItem('tagaddod_analysis_draft_v1') || 'null');
    return String(raw?.clientName || '');
  } catch {
    return '';
  }
}
