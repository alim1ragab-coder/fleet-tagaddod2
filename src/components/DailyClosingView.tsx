import React, {useMemo, useState} from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Plus,
  Trash2,
  Truck,
} from 'lucide-react';
import {Account, CloseDaySheetRecord, DailyClosingRecord} from '../types';
import {getTodayDateString} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

interface DailyClosingViewProps {
  user: Account | null;
  isAdmin: boolean;
  accounts: Account[];
  savedClients: string[];
  records: DailyClosingRecord[];
  sheetCloseDays: CloseDaySheetRecord[];
  onSaveRecord: (record: DailyClosingRecord) => void;
  onDeleteRecord: (id: string) => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

const DEFAULT_TRUCK_OWNERS = [
  'سيارة الشركة (تجدد)',
  'فنطاس مقاول خارجي',
  'جامبو الشركة',
  'دبابة الشركة',
];

export function DailyClosingView({
  user,
  savedClients,
  records,
  sheetCloseDays,
  onSaveRecord,
  onDeleteRecord,
  onToast,
}: DailyClosingViewProps) {
  const [date, setDate] = useState(getTodayDateString());
  const [clientName, setClientName] = useState('');
  const [orderedQuantity, setOrderedQuantity] = useState('');
  const [quantity, setQuantity] = useState('');
  const [truckOwner, setTruckOwner] = useState('');
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const recQty = Number(quantity);
    const ordQty = Number(orderedQuantity || 0);
    if (!date) {
      onToast('اختر التاريخ أولًا.', 'warning');
      return;
    }
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل.', 'warning');
      return;
    }
    if (!Number.isFinite(recQty) || recQty <= 0) {
      onToast('أدخل الكمية المستلمة الفعلية (أكبر من صفر).', 'warning');
      return;
    }
    if (!truckOwner.trim()) {
      onToast('اختر أو اكتب نوع/مالك السيارة.', 'warning');
      return;
    }

    recordFieldSuggestion('closing:client', clientName.trim());
    recordFieldSuggestion('closing:truck', truckOwner.trim());

    const record: DailyClosingRecord = {
      id: `close_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date,
      clientName: clientName.trim(),
      orderedQuantity: Number.isFinite(ordQty) && ordQty > 0 ? Math.round(ordQty) : 0,
      quantity: Math.round(recQty),
      truckOwner: truckOwner.trim(),
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    onSaveRecord(record);
    setClientName('');
    setOrderedQuantity('');
    setQuantity('');
    setNotes('');
    onToast(
      user
        ? 'تم تسجيل تقفيل اليوم وجاري مزامنته مع Google Sheets.'
        : 'تم حفظ تقفيل اليوم محليًا على الجهاز.',
      'success'
    );
  };

  const mergedRecent = useMemo(() => {
    const localIds = new Set(records.map((r) => r.id));
    const fromSheet: DailyClosingRecord[] = (sheetCloseDays || [])
      .filter((s) => !localIds.has(s.id))
      .map((s) => ({
        id: s.id,
        date: s.date,
        clientName: s.client,
        orderedQuantity: Number(s.orderQty || 0),
        quantity: Number(s.receivedQty || 0),
        truckOwner: s.vehicle || '',
        createdAt: s.createdAt || s.timestamp,
      }));
    return {
      local: records,
      sheetOnly: fromSheet.slice(0, 20),
    };
  }, [records, sheetCloseDays]);

  const todayTotalQty = useMemo(() => {
    const today = getTodayDateString();
    return records
      .filter((r) => r.date === today)
      .reduce((sum, r) => sum + Number(r.quantity || 0), 0);
  }, [records]);

  const handleCopySummary = async () => {
    const today = getTodayDateString();
    const todayItems = records.filter((r) => r.date === today);
    if (todayItems.length === 0) {
      onToast('لا توجد سجلات تقفيل لليوم للنسخ.', 'warning');
      return;
    }
    const lines = [
      `تقفيل يوم ${today}${user?.name ? ` - ${user.name}` : ''}:`,
      ...todayItems.map(
        (r, i) =>
          `${i + 1}) ${r.clientName}: مستلم ${r.quantity} كجم${
            r.orderedQuantity ? ` (مطلوب ${r.orderedQuantity})` : ''
          } - ${r.truckOwner}`
      ),
      `الإجمالي: ${todayTotalQty.toLocaleString('ar-EG')} كجم`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onToast('تم نسخ ملخص تقفيل اليوم.', 'success');
    } catch {
      onToast('تعذر النسخ التلقائي للحافظة.', 'warning');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#9E3D07] text-white flex items-center justify-center">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                تقفيل اليوم والفاتورة
              </h2>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
                تسجيل كميات الاستلام الفعلية والأوردر لكل عميل
              </p>
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-2xl bg-[#FFF8EB] dark:bg-[#261D12] border border-amber-300/70 dark:border-amber-800 text-center">
            <span className="block text-[10px] font-bold text-[#78350F] dark:text-amber-300">
              إجمالي استلام اليوم
            </span>
            <strong className="text-sm font-extrabold font-mono-tabular text-[#9E3D07] dark:text-amber-200">
              {todayTotalQty.toLocaleString('ar-EG')} كجم
            </strong>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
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

            <div className="block space-y-1.5 text-xs font-bold">
              <label htmlFor="closingClientInput" className="block">
                اسم العميل <span className="text-red-600">*</span>
              </label>
              <SmartSuggestionInput
                id="closingClientInput"
                fieldKey="closing:client"
                value={clientName}
                onChangeValue={setClientName}
                suggestions={savedClients}
                suggestionLabel="العملاء المسجلون"
                placeholder="اختر أو اكتب اسم العميل"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-xs font-bold">
              <span>كمية الأوردر (كجم)</span>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                dir="ltr"
                value={orderedQuantity}
                onChange={(e) => setOrderedQuantity(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-3 text-sm font-extrabold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              />
            </label>

            <label className="block space-y-1.5 text-xs font-bold">
              <span>
                الكمية المستلمة (كجم) <span className="text-red-600">*</span>
              </span>
              <input
                type="number"
                inputMode="numeric"
                min="1"
                required
                dir="ltr"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-3 text-sm font-extrabold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              />
            </label>
          </div>

          <div className="block space-y-1.5 text-xs font-bold">
            <label htmlFor="closingTruckInput" className="block">
              نوع / مالك السيارة <span className="text-red-600">*</span>
            </label>
            <SmartSuggestionInput
              id="closingTruckInput"
              fieldKey="closing:truck"
              value={truckOwner}
              onChangeValue={setTruckOwner}
              suggestions={DEFAULT_TRUCK_OWNERS}
              suggestionLabel="السيارة"
              placeholder="مثال: سيارة الشركة أو رقم السيارة"
              required
            />
          </div>

          <label className="block space-y-1.5 text-xs font-bold">
            <span>ملاحظات (اختياري)</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: فاتورة رقم أو ملاحظة وزن"
              className="w-full px-3.5 py-2.5 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
            />
          </label>

          <button
            type="submit"
            className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-gradient-to-l from-[#9E3D07] to-[#B45309] hover:opacity-95 rounded-2xl inline-flex items-center justify-center gap-2 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>حفظ تقفيل اليوم</span>
          </button>
        </form>
      </section>

      {/* Local Closing Records */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            سجل التقفيل المحفوظ ({mergedRecent.local.length})
          </h3>
          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-1.5 text-xs font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl inline-flex items-center gap-1.5 hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B]"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>نسخ تقفيل اليوم</span>
          </button>
        </div>

        {mergedRecent.local.length === 0 && mergedRecent.sheetOnly.length === 0 ? (
          <p className="text-center py-6 text-xs text-[#6B625C] dark:text-[#A89E96]">
            لا توجد سجلات تقفيل يومي مسجلة حتى الآن.
          </p>
        ) : (
          <div className="space-y-2.5">
            {mergedRecent.local.map((rec) => {
              const diff =
                rec.orderedQuantity > 0 ? rec.quantity - rec.orderedQuantity : null;
              return (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                        {rec.clientName}
                      </strong>
                      <span className="text-[11px] font-mono-tabular px-2 py-0.5 rounded-lg bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E]">
                        {rec.date}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#5E554F] dark:text-[#C5BBB4]">
                      <span className="font-extrabold text-[#9E3D07] dark:text-amber-300 font-mono-tabular">
                        المستلم: {rec.quantity.toLocaleString('ar-EG')} كجم
                      </span>
                      {rec.orderedQuantity > 0 && (
                        <span className="font-mono-tabular">
                          الأوردر: {rec.orderedQuantity.toLocaleString('ar-EG')} كجم
                          {diff !== null && diff !== 0
                            ? ` (${diff > 0 ? '+' : ''}${diff})`
                            : ''}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5" />
                        {rec.truckOwner}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRecord(rec.id)}
                    aria-label="حذف السجل"
                    className="p-2 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}

            {mergedRecent.sheetOnly.length > 0 && (
              <div className="pt-2 border-t border-[#EFEAE3] dark:border-[#2C2428] space-y-2">
                <p className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>سجلات متزامنة من Google Sheets</span>
                </p>
                {mergedRecent.sheetOnly.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <strong className="font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                        {rec.clientName}
                      </strong>{' '}
                      <span className="font-mono-tabular text-[#5E554F] dark:text-[#A89E96]">
                        ({rec.date})
                      </span>
                      <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 font-mono-tabular mt-0.5">
                        مستلم: {rec.quantity.toLocaleString('ar-EG')} كجم · {rec.truckOwner}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
