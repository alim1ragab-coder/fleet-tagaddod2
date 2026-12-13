import React, {useMemo, useState} from 'react';
import {Copy, Send, Trash2, Truck} from 'lucide-react';
import {Account, DispatchRecord} from '../types';
import {getTodayDateString} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

interface DispatchViewProps {
  accounts: Account[];
  savedClients: string[];
  savedPlaces: string[];
  serverDispatches: DispatchRecord[];
  dispatchesSupported: boolean;
  onSaveDispatchToSheet: (item: Omit<DispatchRecord, 'id'>) => boolean;
  onDeleteDispatchFromSheet: (id: string) => Promise<boolean>;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function DispatchView({
  accounts,
  savedClients,
  savedPlaces,
  serverDispatches,
  dispatchesSupported,
  onSaveDispatchToSheet,
  onDeleteDispatchFromSheet,
  onToast,
}: DispatchViewProps) {
  const [date, setDate] = useState(getTodayDateString());
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [repPhone, setRepPhone] = useState(accounts[0]?.phone || '');
  const [clientName, setClientName] = useState('');
  const [place, setPlace] = useState('');
  const [notes, setNotes] = useState('');

  const selectedRep = useMemo(
    () => accounts.find((a) => a.phone === repPhone),
    [accounts, repPhone]
  );

  const formattedMessage = useMemo(() => {
    const lines = [
      `تحرك سيارة بتاريخ ${date}`,
      vehicleNumber.trim() ? `السيارة: ${vehicleNumber.trim()}` : '',
      driverName.trim() ? `السائق: ${driverName.trim()}` : '',
      selectedRep ? `المندوب: ${selectedRep.name}` : '',
      clientName.trim() ? `العميل: ${clientName.trim()}` : '',
      place.trim() ? `الجهة: ${place.trim()}` : '',
      notes.trim() ? `ملاحظات: ${notes.trim()}` : '',
    ].filter(Boolean);
    return lines.join('\n');
  }, [clientName, date, driverName, notes, place, selectedRep, vehicleNumber]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleNumber.trim()) {
      onToast('اكتب رقم أو نوع السيارة.', 'warning');
      return;
    }
    const duplicate = serverDispatches.some(
      (d) =>
        d.date === date &&
        d.vehicleNumber.trim() === vehicleNumber.trim() &&
        (d.clientName || '').trim() === clientName.trim()
    );
    if (duplicate) {
      onToast('هذه الحركة لنفس السيارة والعميل مسجلة بالفعل في نفس اليوم.', 'warning');
      return;
    }

    recordFieldSuggestion('dispatch:vehicle', vehicleNumber.trim());
    if (driverName.trim()) recordFieldSuggestion('dispatch:driver', driverName.trim());

    const ok = onSaveDispatchToSheet({
      date,
      vehicleNumber: vehicleNumber.trim(),
      driverName: driverName.trim(),
      repPhone: selectedRep?.phone || '',
      repName: selectedRep?.name || '',
      clientName: clientName.trim(),
      place: place.trim(),
      notes: notes.trim(),
      timestamp: new Date().toISOString(),
    });
    if (ok) {
      setClientName('');
      setPlace('');
      setNotes('');
      onToast('تم حفظ تحرك السيارة.', 'success');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedMessage);
      onToast('تم نسخ رسالة التحرك لجروب الواتساب.', 'success');
    } catch {
      onToast('تعذر النسخ التلقائي.', 'warning');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3.5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center">
            <Send className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold">تحرك السيارات (جروب الواتساب)</h2>
            <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
              تجهيز وحفظ خطوط السير ومنع تكرار التحركات
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-bold">
              <span>التاريخ</span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              />
            </label>
            <div className="space-y-1 text-xs font-bold">
              <label>المندوب</label>
              <select
                value={repPhone}
                onChange={(e) => setRepPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              >
                <option value="">اختر المندوب</option>
                {accounts.map((acc) => (
                  <option key={acc.phone} value={acc.phone}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 text-xs font-bold">
              <label>
                رقم / نوع السيارة <span className="text-red-600">*</span>
              </label>
              <SmartSuggestionInput
                fieldKey="dispatch:vehicle"
                value={vehicleNumber}
                onChangeValue={setVehicleNumber}
                suggestions={['فنطاس 1', 'فنطاس 2', 'جامبو', 'دبابة']}
                suggestionLabel="السيارة"
                placeholder="مثال: س ص د 1234"
                required
              />
            </div>
            <div className="space-y-1 text-xs font-bold">
              <label>اسم السائق</label>
              <SmartSuggestionInput
                fieldKey="dispatch:driver"
                value={driverName}
                onChangeValue={setDriverName}
                suggestions={[]}
                suggestionLabel="السائق"
                placeholder="اسم السائق"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 text-xs font-bold">
              <label>العميل</label>
              <SmartSuggestionInput
                fieldKey="dispatch:client"
                value={clientName}
                onChangeValue={setClientName}
                suggestions={savedClients}
                suggestionLabel="العميل"
                placeholder="العميل"
              />
            </div>
            <div className="space-y-1 text-xs font-bold">
              <label>المكان / المحافظة</label>
              <SmartSuggestionInput
                fieldKey="dispatch:place"
                value={place}
                onChangeValue={setPlace}
                suggestions={savedPlaces}
                suggestionLabel="الجهة"
                placeholder="الجهة"
              />
            </div>
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات التحرك"
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
          />

          <div className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] text-xs whitespace-pre-line font-semibold">
            {formattedMessage}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!dispatchesSupported}
              className="flex-1 py-3 text-sm font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-2xl"
            >
              حفظ في Google Sheets
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-3 text-xs font-extrabold border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl inline-flex items-center gap-1.5"
            >
              <Copy className="w-4 h-4" />
              <span>نسخ الرسالة</span>
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3 shadow-xs">
        <h3 className="text-sm font-extrabold">التحركات المسجلة ({serverDispatches.length})</h3>
        {serverDispatches.length === 0 ? (
          <p className="text-center py-5 text-xs text-[#6B625C]">لا توجد تحركات مسجلة.</p>
        ) : (
          <div className="space-y-2">
            {serverDispatches.map((d) => (
              <div
                key={d.id}
                className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-emerald-600" />
                    <strong className="text-sm font-extrabold">{d.vehicleNumber}</strong>
                    <span className="font-mono-tabular text-[#6B625C]">{d.date}</span>
                  </div>
                  <p className="text-[#5E554F] dark:text-[#C5BBB4]">
                    {[d.repName, d.driverName, d.clientName, d.place].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteDispatchFromSheet(d.id)}
                  className="p-2 text-red-600 rounded-xl"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
