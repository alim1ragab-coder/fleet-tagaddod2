import {normalizeArabicText} from './arabicNormalize';

export interface ClientSuggestionInputs {
  savedClients?: string[];
  tripClients?: Array<string | undefined>;
  savedPlaces?: string[];
  locationPlaces?: Array<string | undefined>;
  draftClient?: string;
}

/**
 * Customer names for the analysis form, and nothing else.
 *
 * Places are a different field's vocabulary: any name that is also a known place
 * is dropped here, so «مخزن الاشراف» can never be offered as a customer. Names
 * come from the registered-customer list, the client on بدل السفر records and
 * the client of the last saved analysis.
 */
export function buildAnalysisClientSuggestions({
  savedClients = [],
  tripClients = [],
  savedPlaces = [],
  locationPlaces = [],
  draftClient = '',
}: ClientSuggestionInputs): string[] {
  const placeNorms = new Set<string>();
  const addPlace = (value?: string) => {
    const norm = normalizeArabicText(value || '');
    if (norm) placeNorms.add(norm);
  };
  savedPlaces.forEach(addPlace);
  locationPlaces.forEach(addPlace);

  const raw = [...savedClients, ...tripClients, draftClient];
  const seen = new Map<string, string>();
  for (const value of raw) {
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
