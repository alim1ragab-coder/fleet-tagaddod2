import React, {useMemo, useState} from 'react';
import {CalendarPlus, Camera, CheckCircle2, Clock, Route, XCircle} from 'lucide-react';
import {Account, ClientLocation, ExtraDay, QueuedMutation, Trip} from '../types';
import {
  getTodayDateString,
  normalizePhone,
  readCompressedProofImage,
} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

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
  onEnqueueTrip: (payload: Record<string, any>) => boolean;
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
  onEnqueueTrip,
  onToast,
}: TripFormViewProps) {
  const [date, setDate] = useState(getTodayDateString());
  const [repPhone, setRepPhone] = useState(user.phone);
  const [client, setClient] = useState('');
  const [place, setPlace] = useState('');

  const repOptions = useMemo(
    () => (accounts.length > 0 ? accounts : [user]),
    [accounts, user]
  );

  const handleClientSelect = (nextClient: string) => {
    setClient(nextClient);
    const norm = nextClient.trim().toLowerCase();
    if (norm && !place.trim()) {
      const matched = clientLocations.find(
        (l) => l.clientName.trim().toLowerCase() === norm && l.place?.trim()
      );
      if (matched?.place) {
        setPlace(matched.place.trim());
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      onToast('اختر تاريخ الرحلة.', 'warning');
      return;
    }
    if (!client.trim()) {
      onToast('اكتب اسم العميل.', 'warning');
      return;
    }
    if (!place.trim()) {
      onToast('اكتب المحافظة أو البلد.', 'warning');
      return;
    }

    const targetPhone = normalizePhone(isAdmin ? repPhone : user.phone);
    const alreadyExists = trips.some(
      (t) =>
        t.date === date &&
        normalizePhone(t.ownerPhone || t.repPhone) === targetPhone &&
        t.client.trim() === client.trim()
    );
    if (alreadyExists) {
      onToast('هذه الرحلة لنفس العميل في نفس اليوم مسجلة بالفعل.', 'warning');
      return;
    }

    recordFieldSuggestion('trip:client', client.trim());
    recordFieldSuggestion('trip:place', place.trim());

    const ok = onEnqueueTrip({
      date,
      client: client.trim(),
      place: place.trim(),
      allowance: Number(allowance || 50),
      repPhone: targetPhone,
      timestamp: new Date().toISOString(),
    });
    if (ok) {
      setClient('');
      setPlace('');
      if (navigator.onLine) {
        onToast('جاري تسجيل رحلة بدل السفر...', 'info');
      }
    }
  };

  return (
    <section className="max-w-xl mx-auto bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 sm:p-7 shadow-xs space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-[#0369A1] text-white flex items-center justify-center">
            <Route className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              تسجيل بدل السفر
            </h2>
            <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
              قيمة البدل الافتراضية:{' '}
              <strong className="font-mono-tabular text-[#0369A1] dark:text-sky-300">
                {allowance} جنيه
              </strong>
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1.5 text-xs font-bold">
            <span>تاريخ الرحلة</span>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3.5 py-3 text-sm font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
            />
          </label>

          {isAdmin ? (
            <label className="block space-y-1.5 text-xs font-bold">
              <span>المندوب</span>
              <select
                value={repPhone}
                onChange={(e) => setRepPhone(e.target.value)}
                className="w-full px-3.5 py-3 text-sm font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              >
                {repOptions.map((acc) => (
                  <option key={acc.phone} value={acc.phone}>
                    {acc.name} ({acc.phone})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="space-y-1.5 text-xs font-bold">
              <span>المندوب</span>
              <div className="px-3.5 py-3 text-sm font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl truncate">
                {user.name}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-1.5 text-xs font-bold">
          <label htmlFor="tripClientInput" className="block">
            العميل <span className="text-red-600">*</span>
          </label>
          <SmartSuggestionInput
            id="tripClientInput"
            fieldKey="trip:client"
            value={client}
            onChangeValue={handleClientSelect}
            suggestions={savedClients}
            suggestionLabel="العملاء"
            placeholder="اسم العميل"
            required
          />
        </div>

        <div className="space-y-1.5 text-xs font-bold">
          <label htmlFor="tripPlaceInput" className="block">
            البلد / المحافظة <span className="text-red-600">*</span>
          </label>
          <SmartSuggestionInput
            id="tripPlaceInput"
            fieldKey="trip:place"
            value={place}
            onChangeValue={setPlace}
            suggestions={savedPlaces}
            suggestionLabel="الأماكن"
            placeholder="مثال: طنطا / المنصورة / دمنهور"
            required
          />
        </div>

        <button
          type="submit"
          className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-gradient-to-l from-[#0369A1] to-[#0284C7] hover:opacity-95 rounded-2xl shadow-xs"
        >
          تسجيل الرحلة
        </button>
      </form>
    </section>
  );
}

interface ExtraDayFormViewProps {
  user: Account;
  isAdmin: boolean;
  accounts: Account[];
  extraDays: ExtraDay[];
  recordsSyncReady: boolean;
  currentUserQueue: QueuedMutation[];
  onFetchAllExtraDays: (from: string, to: string) => Promise<ExtraDay[]>;
  onEnqueueExtraDay: (payload: Record<string, any>) => boolean;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function ExtraDayFormView({
  user,
  isAdmin,
  accounts,
  extraDays,
  onEnqueueExtraDay,
  onToast,
}: ExtraDayFormViewProps) {
  const [date, setDate] = useState(getTodayDateString());
  const [repPhone, setRepPhone] = useState(user.phone);
  const [reason, setReason] = useState('');
  const [proofData, setProofData] = useState('');
  const [proofName, setProofName] = useState('');
  const [proofType, setProofType] = useState('');

  const repOptions = useMemo(
    () => (accounts.length > 0 ? accounts : [user]),
    [accounts, user]
  );

  const handleAttachProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await readCompressedProofImage(file, 960);
      setProofData(compressed);
      setProofName(file.name);
      setProofType('image/jpeg');
      onToast('تم إرفاق صورة الإثبات.', 'success');
    } catch {
      onToast('تعذر قراءة الصورة.', 'error');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      onToast('اختر تاريخ اليوم الإضافي.', 'warning');
      return;
    }
    if (!reason.trim()) {
      onToast('اكتب سبب العمل الإضافي.', 'warning');
      return;
    }
    const ok = onEnqueueExtraDay({
      date,
      reason: reason.trim(),
      repPhone: normalizePhone(isAdmin ? repPhone : user.phone),
      proofData,
      proofName,
      proofType,
    });
    if (ok) {
      setReason('');
      setProofData('');
      setProofName('');
      setProofType('');
      if (navigator.onLine) {
        onToast('تم إرسال طلب اليوم الإضافي للمراجعة.', 'info');
      }
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex items-center gap-2.5 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3.5">
          <div className="w-10 h-10 rounded-2xl bg-[#B45309] text-white flex items-center justify-center">
            <CalendarPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              تسجيل يوم عمل إضافي
            </h2>
            <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
              يُرسل الطلب لاعتماد المشرف في السجلات
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-xs font-bold">
              <span>التاريخ</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-3 text-sm font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              />
            </label>

            {isAdmin && (
              <label className="block space-y-1.5 text-xs font-bold">
                <span>المندوب</span>
                <select
                  value={repPhone}
                  onChange={(e) => setRepPhone(e.target.value)}
                  className="w-full px-3.5 py-3 text-sm font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
                >
                  {repOptions.map((acc) => (
                    <option key={acc.phone} value={acc.phone}>
                      {acc.name} ({acc.phone})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <label className="block space-y-1.5 text-xs font-bold">
            <span>
              سبب العمل الإضافي <span className="text-red-600">*</span>
            </span>
            <textarea
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="مثال: تعبئة يوم الجمعة / تفريغ طارئ في المصنع"
              className="w-full px-4 py-3 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
            />
          </label>

          <label className="px-4 py-3 text-xs font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-dashed border-[#DFC7CF] dark:border-[#4D1E2F] rounded-2xl flex items-center justify-between gap-2 cursor-pointer">
            <span className="inline-flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#B45309]" />
              <span>{proofName ? `تم إرفاق: ${proofName}` : 'إرفاق صورة إثبات (اختياري)'}</span>
            </span>
            <input type="file" accept="image/*" onChange={handleAttachProof} className="hidden" />
          </label>

          <button
            type="submit"
            className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-gradient-to-l from-[#B45309] to-[#D97706] hover:opacity-95 rounded-2xl shadow-xs"
          >
            إرسال طلب اليوم الإضافي
          </button>
        </form>
      </section>

      {/* Recent extra days status */}
      {extraDays.length > 0 && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3 shadow-xs">
          <h3 className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            آخر الأيام الإضافية المسجلة
          </h3>
          <div className="space-y-2">
            {extraDays.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <strong className="font-mono-tabular">{item.date}</strong>{' '}
                  <span className="text-[#5E554F] dark:text-[#A89E96]">· {item.reason}</span>
                </div>
                <span
                  className={`px-2 py-1 rounded-lg font-extrabold inline-flex items-center gap-1 shrink-0 ${
                    item.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : item.status === 'rejected'
                        ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                  }`}
                >
                  {item.status === 'approved' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : item.status === 'rejected' ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {item.status === 'approved'
                      ? 'مقبول'
                      : item.status === 'rejected'
                        ? 'مرفوض'
                        : 'قيد المراجعة'}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
