import {useMemo, useState} from 'react';
import {ExternalLink, MapPin, Upload} from 'lucide-react';
import {Account, ClientLocation, QueuedMutation, Trip} from '../types';
import {
  formatTimestamp,
  getTodayDateString,
  normalizePhone,
  readProofImage,
} from '../utils/sheetsApi';
import {ExtraShiftIcon, RouteAllowanceIcon} from './FleetIcons';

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
        setPlace('');
        setClient('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="max-w-3xl mx-auto bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-5 sm:p-7 space-y-5">
      <div className="flex items-center gap-3 pb-4 border-b border-[#EFEAE3] dark:border-[#2C2428]">
        <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-center justify-center text-blue-700 dark:text-blue-300">
          <RouteAllowanceIcon className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
            تسجيل بدل السفر
          </h2>
          <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
            تظهر اقتراحات المناطق والعملاء تلقائياً، وتُحفظ الرحلة على الجهاز عند انقطاع الإنترنت
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4]">
          <span>تاريخ الرحلة</span>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
        </label>

        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4]">
          <span>المندوب</span>
          <select
            required
            disabled={!isAdmin}
            value={isAdmin ? repPhone : user.phone}
            onChange={(e) => setRepPhone(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl disabled:opacity-70"
          >
            {reps.map((acc) => (
              <option key={acc.phone} value={acc.phone}>
                {acc.name}
                {acc.role === 'admin' ? ' (مشرف)' : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4]">
          <span>المكان / المحافظة</span>
          <input
            type="text"
            list="tripPlacesList"
            required
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            placeholder="اختر أو اكتب المكان أو المحافظة"
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
          <datalist id="tripPlacesList">
            {savedPlaces.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4]">
          <span>اسم العميل</span>
          <input
            type="text"
            list="tripClientsList"
            required
            value={client}
            onChange={(e) => handleClientChange(e.target.value)}
            placeholder="اختر أو اكتب اسم العميل"
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
          <datalist id="tripClientsList">
            {savedClients.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>

        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4] sm:col-span-2">
          <span>بدل السفر (جنيه - ثابت من المشرف)</span>
          <input
            type="number"
            readOnly
            aria-readonly="true"
            value={Number(allowance).toFixed(2)}
            className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#EFEAE1] dark:bg-[#231D20] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl text-[#5E554F] dark:text-[#A89E96] cursor-not-allowed"
          />
        </label>

        {matchedLocation && (
          <div className="sm:col-span-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4" />
              <span>
                يوجد موقع محفوظ لهذا العميل
                {matchedLocation.place ? ` (${matchedLocation.place})` : ''}
              </span>
            </span>
            <a
              href={matchedLocation.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline font-bold"
            >
              <span>فتح الموقع على الخريطة</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        <div className="sm:col-span-2 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="w-full sm:w-auto px-6 py-3 text-sm font-bold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl transition-colors"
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
    <section className="max-w-3xl mx-auto bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-5 sm:p-7 space-y-5">
      <div className="flex items-center gap-3 pb-4 border-b border-[#EFEAE3] dark:border-[#2C2428]">
        <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-center justify-center text-amber-700 dark:text-amber-300">
          <ExtraShiftIcon className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
            تسجيل يوم عمل إضافي
          </h2>
          <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
            إرفاق صورة إثبات التكليف أو الفاتورة، ويُرفع تلقائياً عند عودة الاتصال
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4]">
          <span>تاريخ اليوم الإضافي</span>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
        </label>

        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4]">
          <span>المندوب</span>
          <select
            required
            disabled={!isAdmin}
            value={isAdmin ? repPhone : user.phone}
            onChange={(e) => setRepPhone(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl disabled:opacity-70"
          >
            {reps.map((acc) => (
              <option key={acc.phone} value={acc.phone}>
                {acc.name}
                {acc.role === 'admin' ? ' (مشرف)' : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4] sm:col-span-2">
          <span>سبب التكليف / ملاحظات</span>
          <input
            type="text"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="مثال: اسم العميل أو المكان الذي تم التحرك إليه"
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
        </label>

        <label className="space-y-1.5 text-xs font-bold text-[#4A433E] dark:text-[#C5BBB4] sm:col-span-2">
          <span>صورة إثبات التكليف أو الفاتورة</span>
          <div className="flex items-center gap-3 p-3 bg-[#FAF8F5] dark:bg-[#1E191B] border border-dashed border-[#D3C7BA] dark:border-[#42363B] rounded-xl">
            <Upload className="w-4 h-4 text-[#6b102e] dark:text-amber-400 shrink-0" />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setProofFile(e.target.files?.[0])}
              className="text-xs w-full file:me-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#6b102e] file:text-white file:text-xs file:font-semibold"
            />
          </div>
        </label>

        <div className="sm:col-span-2 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="w-full sm:w-auto px-6 py-3 text-sm font-bold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl transition-colors"
          >
            {busy ? 'جاري تجهيز اليوم الإضافي...' : 'حفظ اليوم الإضافي'}
          </button>
        </div>
      </form>
    </section>
  );
}
