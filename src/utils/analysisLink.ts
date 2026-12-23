/**
 * Hand-off between تقفيل اليوم and صفحة التحليل.
 *
 * The rep can start a new analysis from the closing card. That switches tabs, so
 * the closing form unmounts: the only thing that survives is its draft in
 * localStorage. The link therefore travels as (1) a pending prefill held in
 * memory while the app is open, and (2) the analysis id written back into the
 * closing draft once the analysis is saved.
 */

export const CLOSING_DRAFT_STORAGE_KEY = 'tagaddod_closing_draft_v1';

export interface PendingAnalysisLink {
  clientName: string;
  /** YYYY-MM-DD — the close's own date, so the analysis is filed on the right day. */
  date: string;
}

let pendingAnalysisLink: PendingAnalysisLink | null = null;

export function setPendingAnalysisLink(link: PendingAnalysisLink): void {
  pendingAnalysisLink = {
    clientName: String(link.clientName || '').trim(),
    date: String(link.date || '').trim(),
  };
}

/** Reads and clears the pending link, so it is applied once. */
export function takePendingAnalysisLink(): PendingAnalysisLink | null {
  const link = pendingAnalysisLink;
  pendingAnalysisLink = null;
  return link;
}

export function peekPendingAnalysisLink(): PendingAnalysisLink | null {
  return pendingAnalysisLink;
}

/** Writes the saved analysis id into the closing draft the rep left behind. */
export function linkAnalysisToClosingDraft(analysisId: string): boolean {
  const id = String(analysisId || '').trim();
  if (!id || typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(CLOSING_DRAFT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return false;
    parsed.analysisId = id;
    localStorage.setItem(CLOSING_DRAFT_STORAGE_KEY, JSON.stringify(parsed));
    return true;
  } catch {
    return false;
  }
}
