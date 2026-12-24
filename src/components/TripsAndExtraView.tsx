import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Coins,
  ExternalLink,
  FileText,
  MapPin,
  Upload,
  UserCheck,
} from 'lucide-react';
import {Account, ClientLocation, ExtraDay, QueuedMutation, Trip} from '../types';
import {
  formatTimestamp,
  getTodayDateString,
  normalizePhone,
  readProofImage,
} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {
  formatDateDMY,
  matchExistingCanonicalPlace,
  normalizeArabicText,
} from '../utils/arabicNormalize';
import {DateInputDMY} from './DateInputDMY';
import {ExtraShiftIcon, RouteAllowanceIcon} from './FleetIcons';
import {
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';
import {FieldError, invalidFieldClass, scrollToField} from './FieldMessage';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';

interface TripFormViewProps {
  user: Account;
  isAdmin: boolean;
  accounts: Account[];
  allowance: number;
  savedPlaces: string[];
  savedClients: string[];
  clientLocations: ClientLocation[];
  trips: Trip[];
  recordsSyncReady: boolean;
  currentUserQueue: QueuedMutation[];
  onEnqueueTrip: (payload: {
    date: string;
    place: string;
    client: string;
    allowance: number;
    repPhone: string;
    timestamp: string;
  }) => boolean;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

const TRIP_DRAFT_STORAGE_KEY = 'tagaddod_trip_draft_v1';
const EXTRA_DRAFT_STORAGE_KEY = 'tagaddod_extra_draft_v1';

interface TripDraftState {
  date: string;
  repPhone: string;
  place: string;
  client: string;
}

function loadTripDraft(defaultPhone: string): TripDraftState {
  const defaults: TripDraftState = {
    date: getTodayDateString(),
    repPhone: defaultPhone,
    place: '',
    client: '',
  };
  try {
    const raw = localStorage.getItem(TRIP_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      date: typeof parsed.date === 'string' && parsed.date ? parsed.date : defaults.date,
      repPhone: typeof parsed.repPhone === 'string' && parsed.repPhone ? parsed.repPhone : defaultPhone,
      place: typeof parsed.place === 'string' ? parsed.place : '',
      client: typeof parsed.client === 'string' ? parsed.client : '',
    };
  } catch {
    return defaults;
  }
}

interface ExtraDraftState {
  date: string;
  repPhone: string;
  reason: string;
}

function loadExtraDraft(defaultPhone: string): ExtraDraftState {
  const defaults: ExtraDraftState = {
    date: getTodayDateString(),
    repPhone: defaultPhone,
    reason: '',
  };
  try {
    const raw = localStorage.getItem(EXTRA_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      date: typeof parsed.date === 'string' && parsed.date ? parsed.date : defaults.date,
      repPhone: typeof parsed.repPhone === 'string' && parsed.repPhone ? parsed.repPhone : defaultPhone,
      reason: typeof parsed.reason === 'string' ? parsed.reason : '',
    };
  } catch {
    return defaults;
  }
}

export function TripFormView({
  user,
  isAdmin,
  accounts,
  allowance,
  savedPlaces,
  savedClients,
  clientLocations,
  trips,
  recordsSyncReady,
  currentUserQueue,
  onEnqueueTrip,
  onToast,
}: TripFormViewProps) {
  const [initialDraft] = useState<TripDraftState>(() => loadTripDraft(user.phone));
  const [date, setDate] = useState(initialDraft.date);
  const [repPhone, setRepPhone] = useState(user.phone);
  const [place, setPlace] = useState(initialDraft.place);
  const [client, setClient] = useState(initialDraft.client);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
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
        TRIP_DRAFT_STORAGE_KEY,
        JSON.stringify({date, repPhone, place, client})
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [date, repPhone, place, client]);

  const reps = isAdmin ? accounts : [user];

  const matchedLocation = useMemo(() => {
    const target = normalizeArabicText(client);
    if (!target) return null;
    return (
      clientLocations.find(
        (loc) => normalizeArabicText(loc.clientName) === target && loc.mapsUrl
      ) || null
    );
  }, [client, clientLocations]);

  const handleClientChange = (val: string) => {
    setClient(val);
    setErrors((prev) => (prev.client ? {...prev, client: ''} : prev));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!date) next.date = 'اختر تاريخ الرحلة.';
    if (!(isAdmin ? repPhone : user.phone).trim()) next.repPhone = 'اختر المندوب.';
    if (!place.trim()) next.place = 'اكتب المكان.';
    if (!client.trim()) next.client = 'اكتب اسم العميل.';
    setErrors(next);
    const firstFieldId = next.date
      ? 'tripDateInput'
      : next.repPhone
        ? 'tripRepSelect'
        : next.place
          ? 'tripPlaceInput'
          : next.client
            ? 'tripClientInput'
            : undefined;
    if (firstFieldId) {
      scrollToField(firstFieldId);
      return;
    }

    const targetPhone = isAdmin ? repPhone || user.phone : user.phone;
    const normalizedRep = normalizePhone(targetPhone);

    if (!date || !place.trim() || !client.trim() || !Number.isFinite(allowance) || allowance < 0) {
      onToast('راجع بيانات الرحلة والبدل قبل التسجيل.', 'warning');
      return;
    }

    const hasQueuedTripForDate = currentUserQueue.some(
      (item) =>
        item.action === 'add_trip' &&
        (item.status === 'queued' || item.status === 'saving' || item.status === 'failed') &&
        item.payload?.date === date &&
        normalizePhone(item.payload.repPhone || item.userPhone) === normalizedRep
    );
    const hasRecordedTripForDate =
      recordsSyncReady &&
      trips.some(
        (trip) =>
          trip.date === date &&
          normalizePhone(trip.ownerPhone || trip.repPhone) === normalizedRep
      );

    if (hasQueuedTripForDate || hasRecordedTripForDate) {
      onToast('تم تسجيل رحلة لهذا المندوب في هذا التاريخ بالفعل.', 'warning', 6000);
      return;
    }

    setBusy(true);
    try {
      const canonicalPlace = matchExistingCanonicalPlace(place.trim(), [
        ...savedPlaces,
        ...trips.map((t) => t.place),
      ]);
      const ok = onEnqueueTrip({
        date,
        place: canonicalPlace,
        client: client.trim(),
        allowance: Number(allowance),
        repPhone: targetPhone,
        timestamp: formatTimestamp(new Date()),
      });
      if (ok) {
        recordFieldSuggestion('trip:place', canonicalPlace);
        recordFieldSuggestion('trip:client', client.trim());
        skipNextDraftPersistRef.current = true;
        try {
          localStorage.removeItem(TRIP_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setPlace('');
        setClient('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <ScreenBanner spec={SCREEN_BANNERS.trips} />

      <section className="bg-white dark:bg-[#161214] border-2 border-blue-600/80 dark:border-blue-400/70 rounded-3xl overflow-hidden shadow-md">
      <form
        noValidate
        onSubmit={handleSubmit}
        onKeyDown={handleFormEnterAsNext}
        onFocusCapture={handleFormFocusCapture}
        className="p-2.5 sm:p-5 space-y-3.5 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
      >
        <div className="grid grid-cols-2 gap-2 sm:gap-4">
          <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#171418] border-2 border-indigo-500 dark:border-indigo-400 space-y-1.5 sm:space-y-2 shadow-xs">
            <label
              htmlFor="tripDateInput"
              className="flex items-center gap-1.5 text-xs sm:text-[17px] font-extrabold text-indigo-900 dark:text-indigo-200"
            >
              <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="truncate">1. تاريخ الرحلة</span>
            </label>
            <DateInputDMY
              id="tripDateInput"
              required
              value={date}
              onChange={(next) => {
                setDate(next);
                setErrors((prev) => (prev.date ? {...prev, date: ''} : prev));
              }}
              ariaLabel="تاريخ الرحلة"
              className={`w-full min-w-0 px-2 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl${invalidFieldClass(Boolean(errors.date))}`}
            />
            <FieldError message={errors.date} />
          </div>

          <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#13171D] border-2 border-sky-600 dark:border-sky-400 space-y-1.5 sm:space-y-2 shadow-xs">
            <label
              htmlFor="tripRepSelect"
              className="flex items-center gap-1.5 text-xs sm:text-[17px] font-extrabold text-sky-900 dark:text-sky-200"
            >
              <UserCheck className="w-4 h-4 sm:w-5 sm:h-5 text-sky-700 dark:text-sky-400 shrink-0" />
              <span className="truncate">2. المندوب</span>
            </label>
            <select
              id="tripRepSelect"
              required
              disabled={!isAdmin}
              value={isAdmin ? repPhone : user.phone}
              onChange={(e) => {
                setRepPhone(e.target.value);
                setErrors((prev) => (prev.repPhone ? {...prev, repPhone: ''} : prev));
              }}
              className={`w-full min-w-0 px-2 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl disabled:opacity-70 focus:outline-none focus:border-sky-600${invalidFieldClass(Boolean(errors.repPhone))}`}
            >
              {reps.map((acc) => (
                <option key={acc.phone} value={acc.phone}>
                  {acc.name}
                  {acc.role === 'admin' ? ' (مشرف)' : ''}
                </option>
              ))}
            </select>
            <FieldError message={errors.repPhone} />
            {isAdmin && normalizePhone(repPhone) !== normalizePhone(user.phone) && (
              <p className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/50 border border-amber-400 dark:border-amber-700 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  تنبيه: أنت تسجّل الآن على حساب «
                  {reps.find((a) => normalizePhone(a.phone) === normalizePhone(repPhone))?.name || repPhone}
                  ».
                </span>
              </p>
            )}
          </div>

          <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#141918] border-2 border-teal-600 dark:border-teal-400 space-y-1.5 sm:space-y-2 shadow-xs">
            <label
              htmlFor="tripPlaceInput"
              className="flex items-center gap-1.5 text-xs sm:text-[17px] font-extrabold text-teal-900 dark:text-teal-200"
            >
              <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-teal-700 dark:text-teal-400 shrink-0" />
              <span className="truncate">3. المكان</span>
            </label>
            <SmartSuggestionInput
              id="tripPlaceInput"
              type="text"
              required
              fieldKey="trip:place"
              value={place}
              onChangeValue={(value) => {
                setPlace(value);
                setErrors((prev) => (prev.place ? {...prev, place: ''} : prev));
              }}
              suggestions={[...trips.map((t) => t.place), ...savedPlaces]}
              suggestionLabel="اختر المكان"
              maxInlineChips={4}
              compactChips
              placeholder="اكتب أو اختر المكان"
              className={`w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-teal-600${invalidFieldClass(Boolean(errors.place))}`}
            />
            <FieldError message={errors.place} />
          </div>

          <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#141918] border-2 border-emerald-600 dark:border-emerald-400 space-y-1.5 sm:space-y-2 shadow-xs">
            <label
              htmlFor="tripClientInput"
              className="flex items-center gap-1.5 text-xs sm:text-[17px] font-extrabold text-emerald-900 dark:text-emerald-200"
            >
              <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span className="truncate">4. اسم العميل</span>
            </label>
            <SmartSuggestionInput
              id="tripClientInput"
              type="text"
              required
              fieldKey="trip:client"
              value={client}
              onChangeValue={handleClientChange}
              suggestions={[...trips.map((t) => t.client), ...savedClients]}
              suggestionLabel="اختر العميل"
              maxInlineChips={4}
              compactChips
              placeholder="اكتب أو اختر العميل"
              className={`w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-emerald-600${invalidFieldClass(Boolean(errors.client))}`}
            />
            <FieldError message={errors.client} />
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-2 shadow-xs">
          <label
            htmlFor="tripAllowanceInput"
            className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-amber-900 dark:text-amber-200"
          >
            <Coins className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>5. بدل السفر (جنيه)</span>
          </label>
          <input
            id="tripAllowanceInput"
            type="number"
            readOnly
            aria-readonly="true"
            value={Number(allowance).toFixed(2)}
            className="w-full px-4 py-3 min-h-[48px] text-base font-extrabold font-mono-tabular bg-[#EFEAE1] dark:bg-[#231D20] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl text-[#3E3834] dark:text-[#D0C7BF] cursor-not-allowed"
          />
        </div>

        {matchedLocation && (
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-300">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>
                يوجد موقع محفوظ لهذا العميل
                {matchedLocation.place ? ` (${matchedLocation.place})` : ''}
              </span>
            </span>
            <a
              href={matchedLocation.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline font-extrabold"
            >
              <span>فتح الموقع على الخريطة</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        <div className="pt-2">
          <button
            type="submit"
            disabled={busy}
            className="btn-primary-app w-full"
          >
            {busy ? 'جاري حفظ الرحلة...' : 'حفظ بدل السفر'}
          </button>
        </div>
      </form>
      </section>
    </div>
  );
}

interface ExtraDayFormViewProps {
  user: Account;
  isAdmin: boolean;
  accounts: Account[];
  extraDays: ExtraDay[];
  recordsSyncReady: boolean;
  currentUserQueue: QueuedMutation[];
  onFetchAllExtraDays?: (from: string, to: string) => Promise<ExtraDay[]>;
  onEnqueueExtraDay: (payload: {
    date: string;
    reason: string;
    repPhone: string;
    proofData: string;
    proofName: string;
    proofType: string;
  }) => boolean;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function ExtraDayFormView({
  user,
  isAdmin,
  accounts,
  extraDays,
  recordsSyncReady,
  currentUserQueue,
  onFetchAllExtraDays,
  onEnqueueExtraDay,
  onToast,
}: ExtraDayFormViewProps) {
  const [initialDraft] = useState<ExtraDraftState>(() => loadExtraDraft(user.phone));
  const [date, setDate] = useState(initialDraft.date);
  const [repPhone, setRepPhone] = useState(user.phone);
  const [reason, setReason] = useState(initialDraft.reason);
  const [proofFile, setProofFile] = useState<File | undefined>(undefined);
  const [busy, setBusy] = useState(false);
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
        EXTRA_DRAFT_STORAGE_KEY,
        JSON.stringify({date, repPhone, reason})
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [date, repPhone, reason]);

  // One message per field, shown under the field after a blocked save.
  const [errors, setErrors] = useState<Record<string, string>>({});

  const reps = isAdmin ? accounts : [user];
  const targetPhone = isAdmin ? repPhone || user.phone : user.phone;
  const normalizedTargetPhone = normalizePhone(targetPhone);
  const selectedRepName =
    reps.find((acc) => normalizePhone(acc.phone) === normalizedTargetPhone)?.name?.trim() || '';

  const matchesExtraRecord = (item: ExtraDay, targetDate: string) => {
    if (String(item.date || '').trim() !== targetDate) return false;
    if (item.ownerPhone) {
      return normalizePhone(item.ownerPhone) === normalizedTargetPhone;
    }
    return Boolean(selectedRepName && String(item.repName || '').trim() === selectedRepName);
  };

  const hasDuplicateExtraForDate = useMemo(() => {
    if (!date) return false;
    const queuedMatch = currentUserQueue.some(
      (item) =>
        item.action === 'add_extra_day' &&
        (item.status === 'queued' || item.status === 'saving' || item.status === 'failed') &&
        String(item.payload?.date || '').trim() === date &&
        normalizePhone(item.payload?.repPhone || item.userPhone) === normalizedTargetPhone
    );
    if (queuedMatch) return true;
    return extraDays.some((item) => {
      if (String(item.date || '').trim() !== date) return false;
      if (item.ownerPhone) {
        return normalizePhone(item.ownerPhone) === normalizedTargetPhone;
      }
      return Boolean(selectedRepName && String(item.repName || '').trim() === selectedRepName);
    });
  }, [date, currentUserQueue, normalizedTargetPhone, extraDays, selectedRepName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!date) next.date = 'اختر تاريخ اليوم الإضافي.';
    if (!reason.trim()) next.reason = 'اكتب سبب التكليف.';
    setErrors(next);
    if (next.date) {
      scrollToField('extraDateInput');
      return;
    }
    if (next.reason) {
      scrollToField('extraReasonInput');
      return;
    }
    if (hasDuplicateExtraForDate) {
      onToast(
        'تم تسجيل يوم عمل إضافي لهذا المندوب في هذا التاريخ بالفعل. اختر تاريخًا آخر.',
        'warning',
        6000
      );
      return;
    }
    setBusy(true);
    try {
      if (navigator.onLine && onFetchAllExtraDays && recordsSyncReady) {
        try {
          const serverExtraForDate = await onFetchAllExtraDays(date, date);
          if (serverExtraForDate.some((item) => matchesExtraRecord(item, date))) {
            onToast(
              'تم تسجيل يوم عمل إضافي لهذا المندوب في هذا التاريخ بالفعل. اختر تاريخًا آخر.',
              'warning',
              6000
            );
            return;
          }
        } catch {
          // Proceed with local/page check if remote lookup fails
        }
      }
      const proof = await readProofImage(proofFile);
      const ok = onEnqueueExtraDay({
        date,
        reason: reason.trim(),
        repPhone: targetPhone,
        proofData: proof.dataUrl,
        proofName: proof.name,
        proofType: proof.type,
      });
      if (ok) {
        skipNextDraftPersistRef.current = true;
        try {
          localStorage.removeItem(EXTRA_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setReason('');
        setProofFile(undefined);
      }
    } catch (error: any) {
      onToast(error?.message || 'تعذر تجهيز صورة الإثبات.', 'error', 6000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <ScreenBanner spec={SCREEN_BANNERS.extraDay} />

      <section className="bg-white dark:bg-[#161214] border-2 border-amber-500/80 dark:border-amber-400/70 rounded-3xl overflow-hidden shadow-md">
      <form
        noValidate
        onSubmit={handleSubmit}
        onKeyDown={handleFormEnterAsNext}
        onFocusCapture={handleFormFocusCapture}
        className="p-2.5 sm:p-5 space-y-3.5 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
      >
        <div className="grid grid-cols-2 gap-2 sm:gap-4">
          <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#171418] border-2 border-indigo-500 dark:border-indigo-400 space-y-1.5 sm:space-y-2 shadow-xs">
            <label
              htmlFor="extraDateInput"
              className="flex items-center gap-1.5 text-xs sm:text-[17px] font-extrabold text-indigo-900 dark:text-indigo-200"
            >
              <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="truncate">1. التاريخ</span>
            </label>
            <DateInputDMY
              id="extraDateInput"
              required
              value={date}
              onChange={(next) => {
                setDate(next);
                setErrors((prev) => (prev.date ? {...prev, date: ''} : prev));
              }}
              ariaLabel="تاريخ اليوم الإضافي"
              className={`w-full min-w-0 px-2 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl${invalidFieldClass(Boolean(errors.date))}`}
            />
            <FieldError message={errors.date} />
            {hasDuplicateExtraForDate && (
              <p className="p-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-xs font-extrabold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  مسجل بالفعل يوم إضافي بتاريخ {formatDateDMY(date)} — اختر تاريخًا آخر.
                </span>
              </p>
            )}
          </div>

          <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#13171D] border-2 border-sky-600 dark:border-sky-400 space-y-1.5 sm:space-y-2 shadow-xs">
            <label
              htmlFor="extraRepSelect"
              className="flex items-center gap-1.5 text-xs sm:text-[17px] font-extrabold text-sky-900 dark:text-sky-200"
            >
              <UserCheck className="w-4 h-4 sm:w-5 sm:h-5 text-sky-700 dark:text-sky-400 shrink-0" />
              <span className="truncate">2. المندوب</span>
            </label>
            <select
              id="extraRepSelect"
              required
              disabled={!isAdmin}
              value={isAdmin ? repPhone : user.phone}
              onChange={(e) => setRepPhone(e.target.value)}
              className="w-full min-w-0 px-2 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl disabled:opacity-70 focus:outline-none focus:border-sky-600"
            >
              {reps.map((acc) => (
                <option key={acc.phone} value={acc.phone}>
                  {acc.name}
                  {acc.role === 'admin' ? ' (مشرف)' : ''}
                </option>
              ))}
            </select>
            {isAdmin && normalizePhone(repPhone) !== normalizePhone(user.phone) && (
              <p className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/50 border border-amber-400 dark:border-amber-700 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  تنبيه: أنت تسجّل الآن على حساب «{selectedRepName || repPhone}».
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-2 shadow-xs">
          <label
            htmlFor="extraReasonInput"
            className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-amber-900 dark:text-amber-200"
          >
            <FileText className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>3. سبب التكليف / ملاحظات</span>
          </label>
          <input
            id="extraReasonInput"
            type="text"
            required
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrors((prev) => (prev.reason ? {...prev, reason: ''} : prev));
            }}
            placeholder="مثال: اسم العميل أو المكان الذي تم التحرك إليه"
            className={`w-full px-4 py-3 min-h-[48px] text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-600${invalidFieldClass(Boolean(errors.reason))}`}
          />
          <FieldError message={errors.reason} />
        </div>

        <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#16141A] border-2 border-violet-600 dark:border-violet-400 space-y-2 shadow-xs">
          <span className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-violet-900 dark:text-violet-200">
            <Upload className="w-5 h-5 text-violet-700 dark:text-violet-400 shrink-0" />
            <span>4. صورة إثبات التكليف أو الفاتورة</span>
          </span>
          <label className="flex items-center gap-3 p-3.5 bg-[#FAF8F5] dark:bg-[#141012] border-2 border-dashed border-violet-300 dark:border-violet-700 rounded-xl cursor-pointer">
            <Upload className="w-5 h-5 text-violet-700 dark:text-violet-400 shrink-0" />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setProofFile(e.target.files?.[0])}
              className="text-sm w-full file:me-3 file:py-2 file:px-4 file:rounded-[14px] file:border-[1.5px] file:border-[#891336] dark:file:border-[#0E766D] file:bg-transparent file:text-[#891336] dark:file:text-[#A7EAE3] file:text-xs file:font-extrabold"
            />
          </label>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={busy}
            className="btn-primary-app w-full"
          >
            {busy ? 'جاري تجهيز اليوم الإضافي...' : 'حفظ اليوم الإضافي'}
          </button>
        </div>
      </form>
      </section>
    </div>
  );
}
