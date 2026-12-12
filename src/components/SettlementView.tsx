import React, {useMemo, useState} from 'react';
import {
  Banknote,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import {Account, QueuedMutation, Settlement, SettlementExpense} from '../types';
import {generateAndShareSettlementImage} from '../utils/canvasShare';
import {getTodayDateString, normalizePhone} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

interface SettlementViewProps {
  user: Account;
  isAdmin: boolean;
  accounts: Account[];
  savedClients: string[];
  settlements: Settlement[];
  queuedSettlements: QueuedMutation[];
  onEnqueueSettlement: (payload: Record<string, any>) => boolean;
  onRetryQueue: (requestId: string) => Promise<void>;
  onRemoveQueue: (requestId: string) => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function SettlementView({
  user,
  isAdmin,
  accounts,
  savedClients,
  settlements,
  queuedSettlements,
  onEnqueueSettlement,
  onRetryQueue,
  onRemoveQueue,
  onToast,
}: SettlementViewProps) {
  const [date, setDate] = useState(getTodayDateString());
  const [repPhone, setRepPhone] = useState(user.phone);
  const [receivedToday, setReceivedToday] = useState('');
  const [priorBalance, setPriorBalance] = useState('');
  const [expenses, setExpenses] = useState<{name: string; amount: string; gratuity: string}[]>(
    [{name: '', amount: '', gratuity: ''}]
  );
  const [shareBusyId, setShareBusyId] = useState('');

  const selectedAccount = useMemo(
    () =>
      accounts.find((a) => normalizePhone(a.phone) === normalizePhone(repPhone)) || user,
    [accounts, repPhone, user]
  );

  const calcTotals = useMemo(() => {
    const rec = Number(receivedToday || 0);
    const prior = Number(priorBalance || 0);
    const expTotal = expenses.reduce(
      (sum, row) => sum + Number(row.amount || 0) + Number(row.gratuity || 0),
      0
    );
    return {
      totalAvailable: rec + prior,
      expTotal,
      remaining: rec + prior - expTotal,
    };
  }, [expenses, priorBalance, receivedToday]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanExpenses: SettlementExpense[] = expenses
      .filter((r) => r.name.trim() || Number(r.amount) > 0 || Number(r.gratuity) > 0)
      .map((r) => ({
        name: r.name.trim() || 'مصروف',
        amount: Math.max(0, Number(r.amount) || 0),
        gratuity: Math.max(0, Number(r.gratuity) || 0),
      }));

    if (
      cleanExpenses.length === 0 &&
      Number(receivedToday || 0) <= 0 &&
      Number(priorBalance || 0) <= 0
    ) {
      onToast('أدخل بيانات العهدة أو بند مصروفات واحد على الأقل.', 'warning');
      return;
    }

    cleanExpenses.forEach((ex) => recordFieldSuggestion('settlement:expense', ex.name));

    const ok = onEnqueueSettlement({
      date,
      repPhone: normalizePhone(isAdmin ? selectedAccount.phone : user.phone),
      repName: isAdmin ? selectedAccount.name : user.name,
      receivedToday: Number(receivedToday || 0),
      priorBalance: Number(priorBalance || 0),
      expenses: cleanExpenses,
    });

    if (ok) {
      setReceivedToday('');
      setPriorBalance('');
      setExpenses([{name: '', amount: '', gratuity: ''}]);
      if (navigator.onLine) {
        onToast('جاري حفظ تسوية العهدة...', 'info');
      }
    }
  };

  const handleShare = async (st: Settlement) => {
    setShareBusyId(st.id);
    try {
      const outcome = await generateAndShareSettlementImage(st);
      onToast(
        outcome === 'shared'
          ? 'تمت مشاركة بيان التسوية بنجاح.'
          : 'تم حفظ صورة بيان التسوية.',
        'success'
      );
    } catch (err: any) {
      onToast(err?.message || 'تعذر مشاركة الصورة.', 'error');
    } finally {
      setShareBusyId('');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#047857] text-white flex items-center justify-center">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                تسوية العهدة والمصروفات
              </h2>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
                حساب الوارد والمنصرف والإكراميات ومشاركة البيان
              </p>
            </div>
          </div>

          <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-center">
            <span className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              المتبقي في العهدة
            </span>
            <strong className="text-sm font-extrabold font-mono-tabular text-[#047857] dark:text-emerald-200">
              {calcTotals.remaining.toLocaleString('ar-EG')} جنيه
            </strong>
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

            {isAdmin && accounts.length > 0 && (
              <label className="block space-y-1.5 text-xs font-bold">
                <span>المندوب</span>
                <select
                  value={repPhone}
                  onChange={(e) => setRepPhone(e.target.value)}
                  className="w-full px-3.5 py-3 text-sm font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
                >
                  {accounts.map((acc) => (
                    <option key={acc.phone} value={acc.phone}>
                      {acc.name} ({acc.phone})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-xs font-bold">
              <span>المستلم اليوم (جنيه)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                dir="ltr"
                value={receivedToday}
                onChange={(e) => setReceivedToday(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-3 text-sm font-extrabold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              />
            </label>

            <label className="block space-y-1.5 text-xs font-bold">
              <span>رصيد سابق (جنيه)</span>
              <input
                type="number"
                inputMode="decimal"
                dir="ltr"
                value={priorBalance}
                onChange={(e) => setPriorBalance(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-3 text-sm font-extrabold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
              />
            </label>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                بنود المصروفات والإكراميات
              </span>
              <button
                type="button"
                onClick={() =>
                  setExpenses((prev) => [...prev, {name: '', amount: '', gratuity: ''}])
                }
                className="px-3 py-1 text-[11px] font-extrabold text-[#047857] bg-emerald-50 dark:bg-emerald-950/40 rounded-lg inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بند</span>
              </button>
            </div>

            {expenses.map((row, idx) => (
              <div
                key={idx}
                className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
              >
                <div className="sm:col-span-6">
                  <SmartSuggestionInput
                    fieldKey="settlement:expense"
                    value={row.name}
                    onChangeValue={(v) =>
                      setExpenses((prev) =>
                        prev.map((item, i) => (i === idx ? {...item, name: v} : item))
                      )
                    }
                    suggestions={savedClients}
                    suggestionLabel="البيان / العميل"
                    placeholder="البيان أو اسم العميل"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    dir="ltr"
                    value={row.amount}
                    onChange={(e) =>
                      setExpenses((prev) =>
                        prev.map((item, i) => (i === idx ? {...item, amount: e.target.value} : item))
                      )
                    }
                    placeholder="المبلغ"
                    className="w-full px-3 py-2.5 text-sm font-extrabold font-mono-tabular text-left bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-3 flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    dir="ltr"
                    value={row.gratuity}
                    onChange={(e) =>
                      setExpenses((prev) =>
                        prev.map((item, i) =>
                          i === idx ? {...item, gratuity: e.target.value} : item
                        )
                      )
                    }
                    placeholder="إكرامية"
                    className="w-full px-3 py-2.5 text-sm font-extrabold font-mono-tabular text-left bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
                  />
                  {expenses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setExpenses((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 text-red-600 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-[#047857] hover:bg-[#065F46] rounded-2xl shadow-xs"
          >
            حفظ التسوية
          </button>
        </form>
      </section>

      {/* Queued Settlements */}
      {queuedSettlements.length > 0 && (
        <section className="bg-amber-50 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-800 rounded-[26px] p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
            تسويات بانتظار المزامنة ({queuedSettlements.length})
          </h3>
          {queuedSettlements.map((q) => (
            <div
              key={q.requestId}
              className="p-3 rounded-2xl bg-white dark:bg-[#161214] border border-amber-200 dark:border-amber-900 flex items-center justify-between gap-2 text-xs"
            >
              <div>
                <strong>{q.payload?.repName || user.name}</strong> ·{' '}
                <span className="font-mono-tabular">{q.payload?.date}</span>
                {q.error && <p className="text-red-600 mt-0.5">{q.error}</p>}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onRetryQueue(q.requestId)}
                  className="px-2.5 py-1.5 font-bold text-white bg-emerald-600 rounded-xl inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>إرسال</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveQueue(q.requestId)}
                  className="p-1.5 text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Saved Settlements */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3 shadow-xs">
        <h3 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
          سجل التسويات ({settlements.length})
        </h3>
        {settlements.length === 0 ? (
          <p className="text-center py-6 text-xs text-[#6B625C] dark:text-[#A89E96]">
            لا توجد تسويات مسجلة بعد.
          </p>
        ) : (
          <div className="space-y-2.5">
            {settlements.slice(0, 20).map((st) => {
              const totalExp = (st.expenses || []).reduce(
                (s, e) => s + Number(e.amount || 0) + Number(e.gratuity || 0),
                0
              );
              const rem =
                Number(st.receivedToday || 0) + Number(st.priorBalance || 0) - totalExp;
              return (
                <div
                  key={st.id}
                  className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-extrabold">{st.repName}</strong>
                      <span className="font-mono-tabular px-2 py-0.5 rounded-lg bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E]">
                        {st.date}
                      </span>
                    </div>
                    <p className="font-bold text-[#5E554F] dark:text-[#C5BBB4] font-mono-tabular">
                      وارد: {st.receivedToday} · مصروف: {totalExp} · متبقي: {rem} ج
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={shareBusyId === st.id}
                    onClick={() => handleShare(st)}
                    className="px-3 py-2 text-xs font-extrabold text-white bg-[#047857] hover:bg-[#065F46] rounded-xl inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>مشاركة</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
