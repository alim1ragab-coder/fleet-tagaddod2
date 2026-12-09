import {useMemo, useState} from 'react';
import {
  Building2,
  Calendar,
  Coins,
  ExternalLink,
  FileText,
  MapPin,
  Upload,
  UserCheck,
} from 'lucide-react';
import {Account, ClientLocation, QueuedMutation, Trip} from '../types';
import {
  formatTimestamp,
  getTodayDateString,
  normalizePhone,
  readProofImage,
} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {ExtraShiftIcon, RouteAllowanceIcon} from './FleetIcons';
import {
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';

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
  const [date, setDate] = useState(getTodayDateString);
  const [repPhone, setRepPhone] = useState(user.phone);
  const [place, setPlace] = useState('');
  const [client, setClient] = useState('');
  const [busy, setBusy] = useState(false);

  const reps = isAdmin ? accounts : [user];

  const matchedLocation = useMemo(() => {
    const trimmed = client.trim();
    if (!trimmed) return null;
    return (
      clientLocations.find(
        (loc) => String(loc.clientName || '').trim() === trimmed && loc.mapsUrl
      ) || null
    );
  }, [client, clientLocations]);

  const handleClientChange = (val: string) => {
    setClient(val);
    const trimmed = val.trim();
    if (!place.trim() && trimmed) {
      const match = clientLocations.find(
        (loc) => String(loc.clientName || '').trim() === trimmed
      );
      if (match?.place) setPlace(match.place);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetPhone = isAdmin ? repPhone || user.phone : user.phone;
    const normalizedRep = normalizePhone(targetPhone);

    if (!date || !place.trim() || !client.trim() || !Number.isFinite(allowance) || allowance < 0) {
      onToast('راجع بيانات الرحلة والبدل قبل التسجيل.', 'warning');
      return;
    }

    const hasQueuedTripForDate = currentUserQueue.some(
      (item) =>
        item.action === 'add_trip' &&
        (item.status === 'queued' || item.status === 'failed') &&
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
      const ok = onEnqueueTrip({
        date,
        place: place.trim(),
        client: client.trim(),
        allowance: Number(allowance),
        repPhone: targetPhone,
        timestamp: formatTimestamp(new Date()),
      });
      if (ok) {
        recordFieldSuggestion('trip:place', place.trim());
        recordFieldSuggestion('trip:client', client.trim());
        setPlace('');
        setClient('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="max-w-3xl mx-auto bg-white dark:bg-[#161214] border-2 border-[#6b102e]/25 dark:border-[#3A3035] rounded-3xl p-4 sm:p-7 space-y-6 shadow-sm">
      <div className="flex items-center gap-3 pb-4 border-b border-[#EFEAE3] dark:border-[#2C2428]">
        <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-center justify-center text-blue-700 dark:text-blue-300 shrink-0">
          <RouteAllowanceIcon className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            تسجيل بدل السفر
          </h2>
          <p className="text-xs text-[#6B625C] dark:text-[#A89E96] mt-0.5">
            اضغط على الخانة لاختيار المنطقة أو العميل من الشريط العرضي أو اكتب مباشرة
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        onKeyDown={handleFormEnterAsNext}
        onFocusCapture={handleFormFocusCapture}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
            <label
              htmlFor="tripDateInput"
              className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
            >
              <Calendar className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
              <span>1. تاريخ الرحلة</span>
            </label>
            <input
              id="tripDateInput"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-white dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
            />
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
            <label
              htmlFor="tripRepSelect"
              className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
            >
              <UserCheck className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
              <span>2. المندوب</span>
            </label>
            <select
              id="tripRepSelect"
              required
              disabled={!isAdmin}
              value={isAdmin ? repPhone : user.phone}
              onChange={(e) => setRepPhone(e.target.value)}
              className="w-full px-4 py-3 min-h-[48px] text-base font-bold bg-white dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl disabled:opacity-70 focus:outline-none focus:border-[#6b102e]"
            >
              {reps.map((acc) => (
                <option key={acc.phone} value={acc.phone}>
                  {acc.name}
                  {acc.role === 'admin' ? ' (مشرف)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
            <label
              htmlFor="tripPlaceInput"
              className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
            >
              <MapPin className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
              <span>3. المكان / المحافظة</span>
            </label>
            <SmartSuggestionInput
              id="tripPlaceInput"
              type="text"
              required
              fieldKey="trip:place"
              value={place}
              onChangeValue={setPlace}
              suggestions={[...trips.map((t) => t.place), ...savedPlaces]}
              suggestionLabel="اختر المكان"
              placeholder="اضغط لاختيار المكان أو اكتبه"
              className="w-full px-4 py-3 pe-10 min-h-[48px] text-base font-semibold bg-white dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
            />
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
            <label
              htmlFor="tripClientInput"
              className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
            >
              <Building2 className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
              <span>4. اسم العميل</span>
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
              placeholder="اضغط لاختيار العميل أو اكتبه"
              className="w-full px-4 py-3 pe-10 min-h-[48px] text-base font-semibold bg-white dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
            />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
          <label
            htmlFor="tripAllowanceInput"
            className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
          >
            <Coins className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
            <span>5. بدل السفر (جنيه)</span>
          </label>
          <input
            id="tripAllowanceInput"
            type="number"
            readOnly
            aria-readonly="true"
            value={Number(allowance).toFixed(2)}
            className="w-full px-4 py-3 min-h-[48px] text-base font-extrabold font-mono-tabular bg-[#EFEAE1] dark:bg-[#231D20] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl text-[#5E554F] dark:text-[#A89E96] cursor-not-allowed"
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
            className="w-full py-4 px-6 min-h-[52px] text-base font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl transition-colors shadow-sm"
          >
            {busy ? 'جاري حفظ الرحلة...' : 'حفظ بدل السفر'}
          </button>
        </div>
      </form>
    </section>
  );
}

interface ExtraDayFormViewProps {
  user: Account;
  isAdmin: boolean;
  accounts: Account[];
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
  onEnqueueExtraDay,
  onToast,
}: ExtraDayFormViewProps) {
  const [date, setDate] = useState(getTodayDateString);
  const [repPhone, setRepPhone] = useState(user.phone);
  const [reason, setReason] = useState('');
  const [proofFile, setProofFile] = useState<File | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const reps = isAdmin ? accounts : [user];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !reason.trim()) {
      onToast('أدخل تاريخ اليوم وسبب التكليف.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const proof = await readProofImage(proofFile);
      const ok = onEnqueueExtraDay({
        date,
        reason: reason.trim(),
        repPhone: isAdmin ? repPhone || user.phone : user.phone,
        proofData: proof.dataUrl,
        proofName: proof.name,
        proofType: proof.type,
      });
      if (ok) {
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
    <section className="max-w-3xl mx-auto bg-white dark:bg-[#161214] border-2 border-[#6b102e]/25 dark:border-[#3A3035] rounded-3xl p-4 sm:p-7 space-y-6 shadow-sm">
      <div className="flex items-center gap-3 pb-4 border-b border-[#EFEAE3] dark:border-[#2C2428]">
        <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
          <ExtraShiftIcon className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            تسجيل يوم عمل إضافي
          </h2>
          <p className="text-xs text-[#6B625C] dark:text-[#A89E96] mt-0.5">
            تحديد التاريخ وسبب التكليف وإرفاق صورة الإثبات أو الفاتورة
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        onKeyDown={handleFormEnterAsNext}
        onFocusCapture={handleFormFocusCapture}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
            <label
              htmlFor="extraDateInput"
              className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
            >
              <Calendar className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
              <span>1. تاريخ اليوم الإضافي</span>
            </label>
            <input
              id="extraDateInput"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-white dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
            />
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
            <label
              htmlFor="extraRepSelect"
              className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
            >
              <UserCheck className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
              <span>2. المندوب</span>
            </label>
            <select
              id="extraRepSelect"
              required
              disabled={!isAdmin}
              value={isAdmin ? repPhone : user.phone}
              onChange={(e) => setRepPhone(e.target.value)}
              className="w-full px-4 py-3 min-h-[48px] text-base font-bold bg-white dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl disabled:opacity-70 focus:outline-none focus:border-[#6b102e]"
            >
              {reps.map((acc) => (
                <option key={acc.phone} value={acc.phone}>
                  {acc.name}
                  {acc.role === 'admin' ? ' (مشرف)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
          <label
            htmlFor="extraReasonInput"
            className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
          >
            <FileText className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
            <span>3. سبب التكليف / ملاحظات</span>
          </label>
          <input
            id="extraReasonInput"
            type="text"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="مثال: اسم العميل أو المكان الذي تم التحرك إليه"
            className="w-full px-4 py-3 min-h-[48px] text-base font-semibold bg-white dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
          />
        </div>

        <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">
          <span className="flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            <Upload className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
            <span>4. صورة إثبات التكليف أو الفاتورة</span>
          </span>
          <label className="flex items-center gap-3 p-3.5 bg-white dark:bg-[#141012] border-2 border-dashed border-[#D3C7BA] dark:border-[#42363B] rounded-xl cursor-pointer">
            <Upload className="w-5 h-5 text-[#6b102e] dark:text-amber-400 shrink-0" />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setProofFile(e.target.files?.[0])}
              className="text-sm w-full file:me-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-[#6b102e] file:text-white file:text-xs file:font-extrabold"
            />
          </label>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={busy}
            className="w-full py-4 px-6 min-h-[52px] text-base font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl transition-colors shadow-sm"
          >
            {busy ? 'جاري تجهيز اليوم الإضافي...' : 'حفظ اليوم الإضافي'}
          </button>
        </div>
      </form>
    </section>
  );
}
