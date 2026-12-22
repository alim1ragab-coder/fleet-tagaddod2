import {Account, ClientLocation, QueuedMutation} from '../types';
import {normalizeArabicText} from './arabicNormalize';
import {normalizePhone} from './sheetsApi';

export type DuplicateLocationResolution =
  | {kind: 'none'}
  | {kind: 'unchanged'}
  | {kind: 'blocked'; message: string}
  | {kind: 'updated-pending'; nextQueue: QueuedMutation[]}
  | {kind: 'replaced'; payload: Record<string, any>}
  | {kind: 'confirm-replace'; message: string; payload: Record<string, any>};

/**
 * Guards the customer-locations sheet against duplicate rows for the same client.
 * Names are compared after Arabic normalization, so "أحمد  على" and "احمد علي" are one client.
 *
 * - Same client + same area/URL -> nothing is written.
 * - Same client, saved record has no area yet -> an admin fills that record in (and refreshes its
 *   time) instead of adding a second row; a rep is told to ask the admin.
 * - Same client with a different saved area -> an admin is asked to confirm the replacement, a rep
 *   is told to ask the admin. A location is never silently overwritten and never duplicated.
 */
export function resolveDuplicateClientLocation(
  payload: Record<string, any>,
  activeUser: Account,
  queue: QueuedMutation[],
  sheetLocations: ClientLocation[]
): DuplicateLocationResolution {
  // Already confirmed as a replacement by the person: pass straight through to the queue.
  if (String(payload?.replaceLocationId || '').trim()) {
    return {kind: 'replaced', payload};
  }
  const rawName = String(payload?.clientName || '').trim();
  const normName = normalizeArabicText(rawName);
  if (!normName) return {kind: 'none'};
  const ownerPhone = normalizePhone(activeUser.phone);
  const nextPlace = String(payload?.place || '').trim();
  const normNextPlace = normalizeArabicText(nextPlace);
  const nextMapsUrl = String(payload?.mapsUrl || '').trim();

  const pending = queue.find(
    (q) =>
      q.action === 'add_location' &&
      normalizePhone(q.userPhone) === ownerPhone &&
      (q.status === 'queued' || q.status === 'saving' || q.status === 'failed') &&
      normalizeArabicText(q.payload?.clientName) === normName
  );

  if (pending) {
    const pendingPlace = String(pending.payload?.place || '').trim();
    const normPendingPlace = normalizeArabicText(pendingPlace);
    const pendingMapsUrl = String(pending.payload?.mapsUrl || '').trim();
    const placeMatches = Boolean(normNextPlace) && normNextPlace === normPendingPlace;
    const urlMatches = Boolean(nextMapsUrl) && nextMapsUrl === pendingMapsUrl;

    if (!normPendingPlace || (normNextPlace && !placeMatches)) {
      if (!normNextPlace) return {kind: 'unchanged'};
      const nextQueue = queue.map((q) =>
        q.requestId === pending.requestId
          ? {
              ...q,
              createdAt: new Date().toISOString(),
              payload: {
                ...q.payload,
                place: nextPlace,
                mapsUrl: nextMapsUrl || pendingMapsUrl,
                lat: payload?.lat !== undefined && payload?.lat !== '' ? payload.lat : q.payload?.lat,
                lng: payload?.lng !== undefined && payload?.lng !== '' ? payload.lng : q.payload?.lng,
                notes: String(payload?.notes || '').trim() || String(q.payload?.notes || ''),
              },
            }
          : q
      );
      return {kind: 'updated-pending', nextQueue};
    }

    return {kind: 'unchanged'};
  }

  const existing = sheetLocations.find(
    (loc) => normalizeArabicText(loc.clientName) === normName
  );
  if (!existing) return {kind: 'none'};

  const rowPlace = String(existing.place || '').trim();
  const normRowPlace = normalizeArabicText(rowPlace);
  const rowMapsUrl = String(existing.mapsUrl || '').trim();
  const placeMatches = Boolean(normNextPlace) && normNextPlace === normRowPlace;
  const urlMatches = Boolean(nextMapsUrl) && nextMapsUrl === rowMapsUrl;

  // Changing a saved row means removing the old one, and only the admin removes locations.
  const isAdmin = activeUser.role === 'admin';

  if (!normRowPlace) {
    if (!normNextPlace) return {kind: 'unchanged'};
    if (!isAdmin) {
      return {
        kind: 'blocked',
        message: `سجل «${rawName}» موجود من غير منطقة، وتعديله من صلاحية المشرف. اطلب من المشرف يحدّثه.`,
      };
    }
    return {kind: 'replaced', payload: {...payload, replaceLocationId: existing.id}};
  }

  if (!normNextPlace || placeMatches || urlMatches) return {kind: 'unchanged'};
  if (!isAdmin) {
    return {
      kind: 'blocked',
      message: `موقع «${rawName}» محفوظ بالفعل بمنطقة تانية. لو محتاج تغيّره، اطلب من المشرف.`,
    };
  }
  return {
    kind: 'confirm-replace',
    message: `موقع «${rawName}» محفوظ بالفعل بمنطقة تانية. تحب تغيّره للمنطقة الجديدة؟`,
    payload: {...payload, replaceLocationId: existing.id},
  };
}

