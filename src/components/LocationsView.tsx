import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ExternalLink,
  MapPin,
  RefreshCw,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import {Account, ClientLocation, QueuedMutation} from '../types';
import {SharePayload, triggerUniversalShare} from '../utils/shareHelper';
import {
  checkGeolocationPermission,
  extractLatLngFromMapsUrl,
  getCurrentGpsCoordinates,
  getGpsCoordinatesWithFallback,
  reverseGeocodePlace,
} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {cleanDisplayLabel, matchExistingCanonicalPlace, normalizeArabicText} from '../utils/arabicNormalize';
import {ConfirmModal, ConfirmModalConfig} from './ConfirmModal';
import {SaveStatusBadge} from './SaveStatusBadge';
import {ClientGpsIcon} from './FleetIcons';
import {
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';
import {ShareAppModal} from './ShareAppModal';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';

interface LocationsViewProps {
  user: Account;
  isAdmin: boolean;
  savedPlaces: string[];
  savedClients: string[];
  clientLocations: ClientLocation[];
  queuedLocations: ClientLocation[];
  findQueueItem: (action: string, localId: string) => QueuedMutation | null;
  onEnqueueLocation: (payload: {
    clientName: string;
    place: string;
    mapsUrl: string;
    lat: string;
    lng: string;
    notes: string;
  }) => boolean;
  onDeleteLocation: (id: string) => Promise<boolean>;
  onRetryQueue: (requestId: string) => Promise<void>;
  onRemoveQueue: (requestId: string) => void;
  onSyncNow: () => Promise<boolean>;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

const LOCATION_DRAFT_STORAGE_KEY = 'tagaddod_location_draft_v1';

interface DuplicateLocationGroup {
  normName: string;
  displayName: string;
  keeper: ClientLocation;
  extras: ClientLocation[];
}

function locationCompleteness(loc: ClientLocation): number {
  let score = 0;
  if (String(loc.mapsUrl || '').trim()) score += 3;
  if (String(loc.place || '').trim()) score += 2;
  if (String(loc.notes || '').trim()) score += 1;
  if (loc.lat !== undefined && loc.lat !== '' && loc.lng !== undefined && loc.lng !== '') score += 1;
  return score;
}

/**
 * Groups saved customer locations that belong to the same client after Arabic normalization.
 * Each group keeps the most complete record and lists the extras that would be removed.
 */
function findDuplicateLocationGroups(locations: ClientLocation[]): DuplicateLocationGroup[] {
  const buckets = new Map<string, ClientLocation[]>();
  for (const loc of locations) {
    if (loc.isLocalQueue) continue;
    const norm = normalizeArabicText(loc.clientName);
    if (!norm) continue;
    const list = buckets.get(norm) || [];
    list.push(loc);
    buckets.set(norm, list);
  }

  const groups: DuplicateLocationGroup[] = [];
  buckets.forEach((list, normName) => {
    if (list.length < 2) return;
    const sorted = [...list].sort(
      (a, b) =>
        locationCompleteness(b) - locationCompleteness(a) ||
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    groups.push({
      normName,
      displayName: cleanDisplayLabel(sorted[0].clientName),
      keeper: sorted[0],
      extras: sorted.slice(1),
    });
  });

  groups.sort(
    (a, b) =>
      b.extras.length - a.extras.length ||
      a.displayName.localeCompare(b.displayName, 'ar')
  );
  return groups;
}

interface LocationDraftState {
  clientName: string;
  place: string;
  mapsUrl: string;
  notes: string;
  lat: string;
  lng: string;
}

function loadLocationDraft(): LocationDraftState {
  const defaults: LocationDraftState = {
    clientName: '',
    place: '',
    mapsUrl: '',
    notes: '',
    lat: '',
    lng: '',
  };
  try {
    const raw = localStorage.getItem(LOCATION_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      clientName: typeof parsed.clientName === 'string' ? parsed.clientName : '',
      place: typeof parsed.place === 'string' ? parsed.place : '',
      mapsUrl: typeof parsed.mapsUrl === 'string' ? parsed.mapsUrl : '',
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      lat: typeof parsed.lat === 'string' ? parsed.lat : '',
      lng: typeof parsed.lng === 'string' ? parsed.lng : '',
    };
  } catch {
    return defaults;
  }
}

export function LocationsView({
  user,
  isAdmin,
  savedPlaces,
  savedClients,
  clientLocations,
  queuedLocations,
  findQueueItem,
  onEnqueueLocation,
  onDeleteLocation,
  onRetryQueue,
  onRemoveQueue,
  onSyncNow,
  onToast,
}: LocationsViewProps) {
  const [initialDraft] = useState<LocationDraftState>(loadLocationDraft);
  const [clientName, setClientName] = useState(initialDraft.clientName);
  const [place, setPlace] = useState(initialDraft.place);
  const [mapsUrl, setMapsUrl] = useState(initialDraft.mapsUrl);
  const [notes, setNotes] = useState(initialDraft.notes);
  const [lat, setLat] = useState(initialDraft.lat);
  const [lng, setLng] = useState(initialDraft.lng);
  const [search, setSearch] = useState('');
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
  const isFirstDraftRenderRef = useRef(true);
  const skipNextDraftPersistRef = useRef(false);

  useEffect(() => {
    if (isFirstDraftRenderRef.current) {
      isFirstDraftRenderRef.current = false;
      return;
    }
    if (skipNextDraftPersistRef.current) {
      skipNextDraftPersistRef.current = false;
      return;
    }
    try {
      localStorage.setItem(
        LOCATION_DRAFT_STORAGE_KEY,
        JSON.stringify({clientName, place, mapsUrl, notes, lat, lng})
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [clientName, place, mapsUrl, notes, lat, lng]);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [gpsWarning, setGpsWarning] = useState('');
  // A failed save stays on screen with its reason until the rep retries or it succeeds.
  const [saveError, setSaveError] = useState('');
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);

  const duplicateGroups = useMemo(
    () => findDuplicateLocationGroups(clientLocations),
    [clientLocations]
  );
  const duplicateExtrasCount = useMemo(
    () => duplicateGroups.reduce((sum, group) => sum + group.extras.length, 0),
    [duplicateGroups]
  );

  const handleCleanupDuplicates = () => {
    if (duplicateGroups.length === 0) {
      onToast('مفيش تكرار في مواقع العملاء.', 'info', 3000);
      return;
    }
    const lines = duplicateGroups.slice(0, 6).map((group) => {
      const keeperPlace = group.keeper.place?.trim() || 'بدون منطقة';
      const keeperBy = group.keeper.createdByName?.trim() || '—';
      return `• «${group.displayName}» — هيفضل سجل ${keeperPlace} (أضافه: ${keeperBy}) وهيتم مسح ${group.extras.length}`;
    });
    if (duplicateGroups.length > 6) {
      lines.push(`و${duplicateGroups.length - 6} عميل كمان.`);
    }
    setConfirmModal({
      requireAdminPin: true,
      title: 'تنظيف التكرار',
      message: `فيه ${duplicateGroups.length} عميل عندهم سجلات مكررة:\n\n${lines.join(
        '\n'
      )}\n\nالسجل اللي هيفضل هو الأكمل بيانات وصاحبه الأصلي زي ما هو. متأكد؟`,
      confirmLabel: `امسح ${duplicateExtrasCount} سجل`,
      cancelLabel: 'إلغاء',
      tone: 'warning',
      onConfirm: async () => {
        setConfirmModal(null);
        if (!navigator.onLine) {
          onToast('النت فاصل. افتحه الأول وحاول تاني.', 'warning', 5000);
          return;
        }
        let removed = 0;
        for (const group of duplicateGroups) {
          for (const extra of group.extras) {
            const ok = await onDeleteLocation(extra.id);
            if (ok) removed += 1;
          }
        }
        onToast(
          removed ? `تم مسح ${removed} سجل مكرر ✓` : 'مفيش سجلات اتسمحت. حاول تاني.',
          removed ? 'success' : 'warning',
          4000
        );
      },
    });
  };

  const handleShareLocation = async (loc: ClientLocation) => {
    const clientLabel = loc.clientName?.trim() || 'عميل';
    const regionLabel = loc.place?.trim() || 'غير محددة';
    const lines = [
      `📍 اسم العميل: ${clientLabel}`,
      `📌 المنطقة: ${regionLabel}`,
      ...(loc.notes?.trim() ? [`📝 ملاحظات: ${loc.notes.trim()}`] : []),
      `🗺️ رابط الموقع: ${loc.mapsUrl}`,
    ];
    const payload: SharePayload = {
      title: `موقع العميل: ${clientLabel} (${regionLabel})`,
      text: lines.join('\n'),
    };
    const res = await triggerUniversalShare(payload);
    if (res === 'shared') {
      onToast('تمت مشاركة موقع العميل بنجاح.', 'success');
    } else if (res === 'fallback') {
      setSharePayload(payload);
    }
  };

  useEffect(() => {
    let active = true;
    const ensureLocationPromptOrWarn = async () => {
      const perm = await checkGeolocationPermission();
      if (!active) return;

      if (perm === 'denied' || perm === 'unsupported') {
        setGpsWarning(
          'افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات أو فعّل أذونات الموقع للتطبيق حتى يتم حفظ موقع العميل.'
        );
        return;
      }

      if (perm === 'prompt') {
        try {
          await getCurrentGpsCoordinates();
          if (active) setGpsWarning('');
        } catch (err: any) {
          if (active) {
            setGpsWarning(
              err?.message ||
                'افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات أو فعّل أذونات الموقع للتطبيق.'
            );
          }
        }
      }
    };

    void ensureLocationPromptOrWarn();
    return () => {
      active = false;
    };
  }, []);

  const filteredLocations = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('ar-EG');
    const all = [...queuedLocations, ...clientLocations];
    if (!q) return all;
    return all.filter((loc) => {
      const text = `${loc.clientName || ''} ${loc.place || ''} ${loc.notes || ''} ${
        loc.createdByName || ''
      }`.toLocaleLowerCase('ar-EG');
      return text.includes(q);
    });
  }, [queuedLocations, clientLocations, search]);

  const handleCaptureGps = async () => {
    setGpsBusy(true);
    try {
      const coords = await getCurrentGpsCoordinates();
      setGpsWarning('');
      setLat(String(coords.lat));
      setLng(String(coords.lng));
      setMapsUrl(`https://www.google.com/maps?q=${coords.lat},${coords.lng}`);
      if (!place.trim()) {
        const resolved = await reverseGeocodePlace(coords.lat, coords.lng).catch(() => '');
        if (resolved) {
          setPlace((prev) => prev.trim() || resolved);
        }
      }
      onToast('تم التقاط موقعك الحالي بنجاح.', 'success');
    } catch (error: any) {
      const msg =
        error?.message ||
        'افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات أو فعّل أذونات الموقع للتطبيق.';
      setGpsWarning(msg);
      onToast(msg, 'warning', 7000);
    } finally {
      setGpsBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    const trimmedName = clientName.trim();
    if (!trimmedName) {
      onToast('أدخل اسم العميل أولًا.', 'warning');
      return;
    }

    let finalUrl = mapsUrl.trim();
    let finalLat = lat;
    let finalLng = lng;

    if (finalUrl && !/^https?:\/\//i.test(finalUrl)) {
      onToast('رابط الخريطة يجب أن يبدأ بـ http:// أو https://', 'warning');
      return;
    }

    setSaveBusy(true);
    try {
      if (!finalUrl && (!finalLat || !finalLng)) {
        // Precise fix first, one relaxed retry after it: a slow fix is not a failure.
        const coords = await getGpsCoordinatesWithFallback();
        setGpsWarning('');
        finalLat = String(coords.lat);
        finalLng = String(coords.lng);
        finalUrl = `https://www.google.com/maps?q=${coords.lat},${coords.lng}`;
      } else if (!finalUrl && finalLat && finalLng) {
        finalUrl = `https://www.google.com/maps?q=${finalLat},${finalLng}`;
      } else if (finalUrl && (!finalLat || !finalLng)) {
        const extracted = extractLatLngFromMapsUrl(finalUrl);
        if (extracted) {
          finalLat = String(extracted.lat);
          finalLng = String(extracted.lng);
        }
      }

      let finalPlace = place.trim();
      if (!finalPlace && finalLat && finalLng) {
        const latNum = Number(finalLat);
        const lngNum = Number(finalLng);
        if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
          const resolved = await reverseGeocodePlace(latNum, lngNum).catch(() => '');
          if (resolved) {
            finalPlace = resolved.slice(0, 150);
          }
        }
      }
      if (finalPlace) {
        finalPlace = matchExistingCanonicalPlace(finalPlace, [
          ...clientLocations.map((l) => l.place),
          ...queuedLocations.map((l) => l.place),
        ]);
      }

      const ok = onEnqueueLocation({
        clientName: trimmedName,
        place: finalPlace,
        mapsUrl: finalUrl,
        lat: finalLat,
        lng: finalLng,
        notes: notes.trim(),
      });
      if (ok) {
        setSaveError('');
        recordFieldSuggestion('location:client', trimmedName);
        if (finalPlace) {
          recordFieldSuggestion('location:place', finalPlace);
        }
        skipNextDraftPersistRef.current = true;
        try {
          localStorage.removeItem(LOCATION_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setClientName('');
        setPlace('');
        setMapsUrl('');
        setNotes('');
        setLat('');
        setLng('');
      }
    } catch (error: any) {
      const msg =
        error?.message ||
        'افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات أو فعّل أذونات الموقع للتطبيق.';
      setGpsWarning(msg);
      setSaveError(msg);
      onToast(msg, 'warning', 7000);
    } finally {
      setSaveBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <ScreenBanner spec={SCREEN_BANNERS.locations} />

      {/* Add Client Location Form */}
      <section className="bg-white dark:bg-[#161214] border-2 border-teal-600/80 dark:border-teal-400/70 rounded-3xl overflow-hidden shadow-md">
        <div className="flex items-center gap-3 p-3 sm:p-5 border-b border-[#EFEAE3] dark:border-[#2C2428]">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/40 border-2 border-teal-300 dark:border-teal-800 flex items-center justify-center text-teal-700 dark:text-teal-300">
            <ClientGpsIcon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              حفظ موقع عميل جديد
            </h2>
            <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
              اكتب اسم العميل واضغط «تحديد الموقع وحفظ العميل» وسيتم التقاط موقعك GPS وحفظه تلقائياً فوراً
            </p>
          </div>
        </div>

        {gpsWarning && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#7D0F2E]/40 dark:border-[#9B1D42] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs font-bold text-[#6b102e] dark:text-amber-200 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-[#7D0F2E] dark:text-amber-300 shrink-0 mt-0.5" />
              <span>{gpsWarning}</span>
            </div>
            <button
              type="button"
              disabled={gpsBusy || saveBusy}
              onClick={handleCaptureGps}
              className="px-3.5 py-2 text-xs font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl whitespace-nowrap shrink-0"
            >
              {gpsBusy ? 'جاري الفحص...' : 'طلب الإذن / إعادة المحاولة'}
            </button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          className="p-2.5 sm:p-5 space-y-3.5 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
        >
          <div className="grid grid-cols-2 gap-2 sm:gap-4">
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#141918] border-2 border-emerald-600 dark:border-emerald-400 space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="locClientInput"
                className="block text-xs sm:text-[17px] font-extrabold text-emerald-900 dark:text-emerald-200 truncate"
              >
                1. اسم العميل
              </label>
              <SmartSuggestionInput
                id="locClientInput"
                type="text"
                maxLength={150}
                required
                fieldKey="location:client"
                value={clientName}
                onChangeValue={setClientName}
                suggestions={[
                  ...clientLocations.map((l) => l.clientName),
                  ...queuedLocations.map((l) => l.clientName),
                ]}
                suggestionLabel="اختر العميل"
                maxInlineChips={4}
                compactChips
                placeholder="اسم العميل"
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#13171D] border-2 border-sky-600 dark:border-sky-400 space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="locPlaceInput"
                className="block text-xs sm:text-[17px] font-extrabold text-sky-900 dark:text-sky-200 truncate"
              >
                2. المنطقة / المحافظة
              </label>
              <SmartSuggestionInput
                id="locPlaceInput"
                type="text"
                maxLength={150}
                fieldKey="location:place"
                value={place}
                onChangeValue={setPlace}
                suggestions={[
                  ...clientLocations.map((l) => l.place),
                  ...queuedLocations.map((l) => l.place),
                ]}
                suggestionLabel="اختر المنطقة"
                maxInlineChips={4}
                compactChips
                placeholder="طنطا / كفر الشيخ"
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-sky-600"
              />
            </div>

            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#171418] border-2 border-indigo-500 dark:border-indigo-400 space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="locMapsUrlInput"
                className="block text-xs sm:text-[17px] font-extrabold text-indigo-900 dark:text-indigo-200 truncate"
              >
                3. رابط الخريطة (تلقائي GPS)
              </label>
              <input
                id="locMapsUrlInput"
                type="url"
                dir="ltr"
                value={mapsUrl}
                onChange={(e) => setMapsUrl(e.target.value)}
                placeholder="تلقائي أو الصق"
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="locNotesInput"
                className="block text-xs sm:text-[17px] font-extrabold text-amber-900 dark:text-amber-200 truncate"
              >
                4. ملاحظات الوصول (اختياري)
              </label>
              <input
                id="locNotesInput"
                type="text"
                maxLength={250}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="بجوار / مدخل..."
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-600"
              />
            </div>
          </div>

          <div className="pt-1 space-y-2.5">
            {saveError && (
              <div
                role="alert"
                className="rounded-2xl bg-[#FDF2F6] dark:bg-[#2C141E] border-2 border-[#7D0F2E]/60 dark:border-[#9B1D42] p-3.5 space-y-2.5"
              >
                <div className="flex items-start gap-2.5 text-xs font-bold text-[#6b102e] dark:text-amber-200 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-[#7D0F2E] dark:text-amber-300 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-extrabold">موقع العميل ماتحفظش. السبب:</p>
                    <p className="mt-0.5 break-words">{saveError}</p>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={saveBusy || gpsBusy}
                  className="w-full min-h-[40px] rounded-xl bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 text-white text-xs font-extrabold"
                >
                  حاول تاني
                </button>
              </div>
            )}
            <button
              type="submit"
              disabled={saveBusy || gpsBusy}
              className="btn-primary-app w-full"
            >
              <MapPin className="w-5 h-5 shrink-0" />
              <span>
                {saveBusy || gpsBusy
                  ? 'جاري تحديد الموقع وحفظ العميل...'
                  : 'تحديد الموقع وحفظ العميل'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Saved Locations List (Vertical Mobile Cards + Desktop Table) */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-teal-600/80 dark:border-teal-400/70 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
              دليل مواقع العملاء المحفوظة
            </h2>
            <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] font-mono-tabular">
              إجمالي المواقع المحفوظة: {clientLocations.length}
              {queuedLocations.length ? ` · بانتظار الإرسال: ${queuedLocations.length}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64 sm:flex-1">
              <Search className="w-4 h-4 text-neutral-600 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث باسم العميل أو المنطقة..."
                className="w-full ps-9 pe-3 py-2 text-xs bg-white dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
              />
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={handleCleanupDuplicates}
                className="px-3.5 py-2 text-xs font-bold border-2 border-amber-500 dark:border-amber-400 bg-white dark:bg-[#1E191B] text-amber-900 dark:text-amber-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-amber-50 dark:hover:bg-amber-950/30 min-h-[40px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>تنظيف التكرار</span>
                {duplicateExtrasCount > 0 && (
                  <span className="px-1.5 min-w-[20px] h-5 text-xs font-extrabold font-mono-tabular bg-red-600 text-white rounded-full inline-flex items-center justify-center">
                    {duplicateExtrasCount > 99 ? '99+' : duplicateExtrasCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={syncBusy}
              onClick={async () => {
                setSyncBusy(true);
                try {
                  await onSyncNow();
                } finally {
                  setSyncBusy(false);
                }
              }}
              className="px-3.5 py-2 text-xs font-bold border-2 border-[#DDD4CA] dark:border-[#3A3035] bg-white dark:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] min-h-[40px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {/* Mobile Vertical Cards View */}
        <div className="block md:hidden space-y-3">
          {filteredLocations.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#4A433E] dark:text-[#D0C7BF] bg-white/70 dark:bg-[#161214] rounded-xl">
              لا توجد مواقع محفوظة مطابقة للبحث.
            </p>
          ) : (
            filteredLocations.map((loc) => {
              const queueItem = loc.isLocalQueue
                ? findQueueItem('add_location', loc.id)
                : null;
              // Only the admin removes a location; a rep can add one but never delete one.
              const canDelete = isAdmin;
              const hasValidUrl = Boolean(loc.mapsUrl && /^https?:\/\//i.test(loc.mapsUrl));

              return (
                <div
                  key={`mob_${loc.id}`}
                  className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#161214] border-2 border-teal-500/80 dark:border-teal-400/65 space-y-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                        {loc.clientName}
                      </h3>
                      <p className="text-xs text-[#3E3834] dark:text-[#DBD2CA]">
                        {loc.place || 'بدون منطقة'} · أضافه: {loc.createdByName || '—'}
                      </p>
                    </div>
                    {canDelete && !loc.isLocalQueue && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmModal({
                            requireAdminPin: true,
                            title: 'تأكيد حذف موقع العميل',
                            message: `هتحذف موقع العميل «${loc.clientName}» (${loc.place || 'بدون منطقة'}) من الدليل ومن Google Sheets. متأكد؟`,
                            confirmLabel: 'نعم، احذف الموقع',
                            onConfirm: async () => {
                              setConfirmModal(null);
                              await onDeleteLocation(loc.id);
                            },
                          });
                        }}
                        className="p-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 rounded-xl shrink-0"
                        title="حذف الموقع"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {loc.notes && (
                    <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] bg-white dark:bg-[#161214] px-3 py-2 rounded-xl border border-[#EFEAE3] dark:border-[#2A2226]">
                      {loc.notes}
                    </p>
                  )}

                  {loc.isLocalQueue && queueItem ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <SaveStatusBadge
                        status={queueItem.status === 'failed' ? 'failed' : queueItem.status === 'saving' ? 'saving' : 'queued'}
                        error={queueItem.error}
                        onRetry={queueItem.status === 'failed' ? () => onRetryQueue(queueItem.requestId) : undefined}
                        compact
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveQueue(queueItem.requestId)}
                        className="px-2.5 py-1 text-xs font-bold text-red-600 dark:text-[#EEF1F6] inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  ) : (
                    <div className="pt-0.5">
                      <SaveStatusBadge status="saved" compact />
                    </div>
                  )}

                  {hasValidUrl && (
                    <div className="flex items-center gap-2 pt-1">
                      <a
                        href={loc.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 py-2.5 px-3 text-xs font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center justify-center gap-1.5 min-h-[42px]"
                      >
                        <span>فتح الخريطة</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleShareLocation(loc)}
                        className="py-2.5 px-3.5 text-xs font-extrabold border border-emerald-600/35 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl inline-flex items-center gap-1.5 min-h-[42px] shadow-2xs transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>مشاركة</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto border border-[#E5DDD5] dark:border-[#2C2428] rounded-xl">
          <table className="w-full text-start border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#FAF8F5] dark:bg-[#1E191B] border-b border-[#E5DDD5] dark:border-[#2C2428] text-xs font-bold text-[#3E3834] dark:text-[#D0C7BF]">
                <th className="py-3 px-3.5 text-start">العميل</th>
                <th className="py-3 px-3.5 text-start">المنطقة</th>
                <th className="py-3 px-3.5 text-start">ملاحظات</th>
                <th className="py-3 px-3.5 text-start">أضيف بواسطة</th>
                <th className="py-3 px-3.5 text-start">الخريطة</th>
                <th className="py-3 px-3.5 text-end">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
              {filteredLocations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#4A433E]">
                    لا توجد مواقع محفوظة مطابقة للبحث.
                  </td>
                </tr>
              ) : (
                filteredLocations.map((loc) => {
                  const queueItem = loc.isLocalQueue
                    ? findQueueItem('add_location', loc.id)
                    : null;
                  // Only the admin removes a location; a rep can add one but never delete one.
                  const canDelete = isAdmin;
                  return (
                    <tr
                      key={loc.id}
                      className="hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B]/60 transition-colors"
                    >
                      <td className="py-3 px-3.5 font-bold text-[#1E1A18] dark:text-[#F5F2F0] whitespace-nowrap">
                        {loc.clientName}
                      </td>
                      <td className="py-3 px-3.5 text-[#3E3834] dark:text-[#DBD2CA] whitespace-nowrap">
                        {loc.place || '—'}
                      </td>
                      <td className="py-3 px-3.5 text-[#3E3834] dark:text-[#DBD2CA] max-w-xs truncate">
                        {loc.notes || '—'}
                      </td>
                      <td className="py-3 px-3.5 text-xs text-[#4A433E] dark:text-[#D0C7BF] whitespace-nowrap">
                        {loc.createdByName || '—'}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {loc.mapsUrl && /^https?:\/\//i.test(loc.mapsUrl) ? (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={loc.mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 text-xs font-bold text-white bg-[#6b102e] hover:bg-[#881337] rounded-lg inline-flex items-center gap-1"
                            >
                              <span>فتح</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleShareLocation(loc)}
                              className="px-2.5 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg inline-flex items-center gap-1 transition-colors"
                              title="مشاركة موقع العميل"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>مشاركة</span>
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-end whitespace-nowrap">
                        {loc.isLocalQueue && queueItem ? (
                          <div className="inline-flex items-center gap-1.5">
                            <SaveStatusBadge
                              status={queueItem.status === 'failed' ? 'failed' : queueItem.status === 'saving' ? 'saving' : 'queued'}
                              error={queueItem.error}
                              onRetry={queueItem.status === 'failed' ? () => onRetryQueue(queueItem.requestId) : undefined}
                              compact
                            />
                            <button
                              type="button"
                              onClick={() => onRemoveQueue(queueItem.requestId)}
                              className="px-2 py-1 text-xs font-bold text-red-600 dark:text-[#EEF1F6] inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          </div>
                        ) : canDelete ? (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmModal({
                                requireAdminPin: true,
                                title: 'تأكيد حذف موقع العميل',
                                message: `هتحذف موقع العميل «${loc.clientName}» (${loc.place || 'بدون منطقة'}) من الدليل ومن Google Sheets. متأكد؟`,
                                confirmLabel: 'نعم، احذف الموقع',
                                onConfirm: async () => {
                                  setConfirmModal(null);
                                  await onDeleteLocation(loc.id);
                                },
                              });
                            }}
                            className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg"
                            title="حذف الموقع"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <SaveStatusBadge status="saved" compact />
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmModal config={confirmModal} onClose={() => setConfirmModal(null)} />

      <ShareAppModal
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
        onToast={onToast}
      />
    </div>
  );
}
