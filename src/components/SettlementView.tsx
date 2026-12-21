import {useEffect, useRef, useState} from 'react';
import {AlertTriangle, Plus, Share2, Trash2} from 'lucide-react';
import {Account, QueuedMutation, Settlement, SettlementExpense} from '../types';
import {generateAndShareSettlementImage} from '../utils/canvasShare';
import {formatMoney, getTodayDateString, normalizePhone} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {formatDateDMY} from '../utils/arabicNormalize';
import {DateInputDMY} from './DateInputDMY';
import {SaveStatusBadge} from './SaveStatusBadge';
import {SettlementWalletIcon} from './FleetIcons';
import {
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';

interface SettlementViewProps {
  user: Account;
  isAdmin: boolean;
  accounts: Account[];
  savedClients?: string[];
  settlements: Settlement[];
  queuedSettlements: QueuedMutation[];
  onEnqueueSettlement: (payload: {
    date: string;
    repPhone: string;
    repName: string;
    receivedToday: number;
    priorBalance: number;
    expenses: SettlementExpense[];
  }) => boolean;
  onRetryQueue: (requestId: string) => Promise<void>;
  onRemoveQueue: (requestId: string) => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

interface DraftExpenseRow {
  id: string;
  name: string;
  amount: string;
  gratuity: string;
}

const SETTLEMENT_DRAFT_STORAGE_KEY = 'tagaddod_settlement_draft_v1';

interface SettlementDraftState {
  date: string;
  repPhone: string;
  receivedToday: string;
  priorBalance: string;
  rows: DraftExpenseRow[];
}

function loadSettlementDraft(defaultPhone: string): SettlementDraftState {
  const defaults: SettlementDraftState = {
    date: getTodayDateString(),
    repPhone: defaultPhone,
    receivedToday: '0',
    priorBalance: '0',
    rows: [{id: 'row-1', name: '', amount: '', gratuity: ''}],
  };
  try {
    const raw = localStorage.getItem(SETTLEMENT_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const rows: DraftExpenseRow[] = Array.isArray(parsed.rows)
      ? parsed.rows
          .filter((r: any) => r && typeof r === 'object')
          .map((r: any, idx: number) => ({
            id: typeof r.id === 'string' && r.id ? r.id : `row-${Date.now()}-${idx}`,
            name: typeof r.name === 'string' ? r.name : '',
            amount: typeof r.amount === 'string' ? r.amount : '',
            gratuity: typeof r.gratuity === 'string' ? r.gratuity : '',
          }))
      : [];
    return {
      date: typeof parsed.date === 'string' && parsed.date ? parsed.date : defaults.date,
      repPhone: typeof parsed.repPhone === 'string' && parsed.repPhone ? parsed.repPhone : defaultPhone,
      receivedToday: typeof parsed.receivedToday === 'string' ? parsed.receivedToday : '0',
      priorBalance: typeof parsed.priorBalance === 'string' ? parsed.priorBalance : '0',
      rows: rows.length > 0 ? rows : defaults.rows,
    };
  } catch {
    return defaults;
  }
}

export function SettlementView({
  user,
  isAdmin,
  accounts,
  savedClients = [],
  settlements,
  queuedSettlements,
  onEnqueueSettlement,
  onRetryQueue,
  onRemoveQueue,
  onToast,
}: SettlementViewProps) {
  const settlementReps = isAdmin ? (accounts.length ? accounts : [user]) : [user];
  const defaultRepPhone = user.phone;
  const [initialDraft] = useState<SettlementDraftState>(() =>
    loadSettlementDraft(defaultRepPhone)
  );
  const [date, setDate] = useState(initialDraft.date);
  const [repPhone, setRepPhone] = useState(isAdmin ? user.phone : user.phone);
  const selectedRepAccount = settlementReps.find(
    (acc) => normalizePhone(acc.phone) === normalizePhone(isAdmin ? repPhone : user.phone)
  );
  const isWritingForOther =
    isAdmin && normalizePhone(repPhone) !== normalizePhone(user.phone);
  const [receivedToday, setReceivedToday] = useState(initialDraft.receivedToday);
  const [priorBalance, setPriorBalance] = useState(initialDraft.priorBalance);
  const [rows, setRows] = useState<DraftExpenseRow[]>(initialDraft.rows);
  const [shareBusy, setShareBusy] = useState(false);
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
        SETTLEMENT_DRAFT_STORAGE_KEY,
        JSON.stringify({date, repPhone, receivedToday, priorBalance, rows})
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [date, repPhone, receivedToday, priorBalance, rows]);

  const receivedNum = Math.max(0, Number(receivedToday || 0) || 0);
  const priorNum = Math.max(0, Number(priorBalance || 0) || 0);
  const totalCash = receivedNum + priorNum;
  const spent = rows.reduce((sum, row) => {
    const a = Number(row.amount || 0);
    const g = Number(row.gratuity || 0);
    return (
      sum +
      (Number.isFinite(a) && a >= 0 ? a : 0) +
      (Number.isFinite(g) && g >= 0 ? g : 0)
    );
  }, 0);
  const remaining = totalCash - spent;

  const collectForm = () => {
    const selectedPhone = isAdmin ? repPhone || user.phone : user.phone;
    if (!date) throw new Error('اختر تاريخ التسوية.');
    if (!selectedPhone) throw new Error('اختر المندوب.');
    const rec = Number(receivedToday || 0);
    const prior = Number(priorBalance || 0);
    if (!Number.isFinite(rec) || rec < 0 || !Number.isFinite(prior) || prior < 0) {
      throw new Error('أدخل مبالغ صحيحة غير سالبة للمبلغ المستلم والرصيد السابق.');
    }
    const expenses: SettlementExpense[] = [];
    for (const r of rows) {
      const n = r.name.trim();
      const aStr = r.amount.trim();
      const gStr = r.gratuity.trim();
      if (!n && !aStr && !gStr) continue;
      const a = Number(aStr);
      const g = Number(gStr || 0);
      if (
        !n ||
        !aStr ||
        !Number.isFinite(a) ||
        a < 0 ||
        !Number.isFinite(g) ||
        g < 0
      ) {
        throw new Error('أكمل البيان والمبلغ، وتأكد من صحة قيمة الإكرامية.');
      }
      expenses.push({name: n, amount: a, gratuity: g});
    }
    if (expenses.length > 100) {
      throw new Error('لا يمكن إضافة أكثر من 100 بند في التسوية.');
    }
    const account = accounts.find(
      (item) => normalizePhone(item.phone) === normalizePhone(selectedPhone)
    );
    const repName = account?.name || user.name;
    return {
      date,
      repPhone: selectedPhone,
      repName,
      receivedToday: rec,
      priorBalance: prior,
      expenses,
    };
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = collectForm();
      const ok = onEnqueueSettlement(payload);
      if (ok) {
        payload.expenses.forEach((exp) => {
          if (exp.name.trim()) recordFieldSuggestion('settlement:label', exp.name.trim());
        });
        skipNextDraftPersistRef.current = true;
        try {
          localStorage.removeItem(SETTLEMENT_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setReceivedToday('0');
        setPriorBalance('0');
        setRows([{id: `row-${Date.now()}`, name: '', amount: '', gratuity: ''}]);
      }
    } catch (error: any) {
      onToast(error?.message || 'راجع بيانات التسوية.', 'warning', 6000);
    }
  };

  const handleShareImage = async () => {
    setShareBusy(true);
    try {
      const payload = collectForm();
      const outcome = await generateAndShareSettlementImage(payload);
      if (outcome === 'shared') onToast('تمت مشاركة صورة التسوية.', 'success');
      else if (outcome === 'downloaded')
        onToast('تم حفظ صورة التسوية على الجهاز.', 'success');
    } catch (error: any) {
      onToast(error?.message || 'تعذر تجهيز صورة التسوية.', 'error', 6000);
    } finally {
      setShareBusy(false);
    }
  };

  const queuedRows: Settlement[] = queuedSettlements.map((item) => {
    const p = item.payload || {};
    const phone = normalizePhone(p.repPhone || item.userPhone);
    const acc = accounts.find((entry) => normalizePhone(entry.phone) === phone);
    const rec = Number(p.receivedToday || 0);
    const prior = Number(p.priorBalance || 0);
    const exps = Array.isArray(p.expenses) ? p.expenses : [];
    const total = rec + prior;
    const sp = exps.reduce(
      (s: number, e: any) => s + Number(e.amount || 0) + Number(e.gratuity || 0),
      0
    );
    return {
      id: item.localRecordId || item.requestId,
      date: p.date || '',
      repName: acc?.name || user.name,
      receivedToday: rec,
      priorBalance: prior,
      totalCash: total,
      expenses: exps,
      spent: sp,
      remaining: total - sp,
      createdAt: item.createdAt,
      localQueueItem: item,
    };
  });

  const allSettlements = [
    ...queuedRows,
    ...settlements.map((s) => ({...s, localQueueItem: null})),
  ].sort(
    (a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-[#161214] border-2 border-emerald-600/80 dark:border-emerald-400/70 rounded-3xl overflow-hidden shadow-md">
        <div className="flex items-center gap-3 p-3 sm:p-5 border-b border-[#EFEAE3] dark:border-[#2C2428]">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-300 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-300">
            <SettlementWalletIcon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              تسوية العهدة
            </h2>
            <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
              تُحفظ التسوية على الجهاز عند انقطاع الإنترنت، ثم تُزامَن مع Google Sheets تلقائياً
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSave}
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          className="p-2.5 sm:p-5 space-y-4 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-[#171418] border-2 border-indigo-500 dark:border-indigo-400 space-y-2 shadow-xs">
              <span className="block text-base sm:text-[17px] font-extrabold text-indigo-900 dark:text-indigo-200">
                1. التاريخ
              </span>
              <DateInputDMY
                required
                value={date}
                onChange={setDate}
                ariaLabel="تاريخ التسوية"
                className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
              />
            </div>

            <label className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-[#13171D] border-2 border-sky-600 dark:border-sky-400 space-y-2 shadow-xs">
              <span className="block text-base sm:text-[17px] font-extrabold text-sky-900 dark:text-sky-200">
                2. اسم المندوب
              </span>
              <select
                required
                disabled={!isAdmin}
                value={isAdmin ? repPhone : user.phone}
                onChange={(e) => setRepPhone(e.target.value)}
                className="w-full px-4 py-3 min-h-[48px] text-base font-bold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl disabled:opacity-70 focus:outline-none focus:border-sky-600"
              >
                {(settlementReps.length ? settlementReps : [user]).map((acc) => (
                  <option key={acc.phone} value={acc.phone}>
                    {acc.name}
                    {acc.role === 'admin' ? ' (مشرف)' : ''}
                  </option>
                ))}
              </select>
              {isWritingForOther && (
                <p className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-100 dark:bg-amber-950/50 border border-amber-400 dark:border-amber-700 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    تنبيه: أنت تسجّل الآن على حساب «{selectedRepAccount?.name || repPhone}».
                  </span>
                </p>
              )}
            </label>

            <label className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-[#141918] border-2 border-emerald-600 dark:border-emerald-400 space-y-2 shadow-xs">
              <span className="block text-base sm:text-[17px] font-extrabold text-emerald-900 dark:text-emerald-200">
                3. المستلم اليوم (جنيه)
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                dir="ltr"
                value={receivedToday}
                onChange={(e) => setReceivedToday(e.target.value)}
                className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-2 shadow-xs">
              <span className="block text-base sm:text-[17px] font-extrabold text-amber-900 dark:text-amber-200">
                4. المتبقي السابق (جنيه)
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                dir="ltr"
                value={priorBalance}
                onChange={(e) => setPriorBalance(e.target.value)}
                className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-600"
              />
            </label>
          </div>

          {/* Dynamic Expense Rows */}
          <div className="space-y-3 p-2.5 sm:p-4 rounded-2xl bg-[#FDF4F7] dark:bg-[#1F1116] border-2 border-[#881337] dark:border-rose-500 shadow-xs">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#6b102e]/20">
              <h3 className="text-lg font-extrabold text-[#6b102e] dark:text-amber-300">
                5. المبالغ المصروفة
              </h3>
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    {id: `row-${Date.now()}-${prev.length}`, name: '', amount: '', gratuity: ''},
                  ])
                }
                className="px-4 py-2 text-xs sm:text-sm font-extrabold border-2 border-[#6b102e]/40 dark:border-rose-400/50 bg-white dark:bg-[#161214] rounded-xl inline-flex items-center gap-1.5 hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] min-h-[42px]"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة بند</span>
              </button>
            </div>

            <div className="space-y-3">
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-2.5 sm:p-4 rounded-2xl bg-white dark:bg-[#141012] border-2 border-[#6b102e]/75 dark:border-rose-400/75 shadow-xs"
                >
                  <div className="sm:col-span-5 space-y-1.5">
                    <span className="block text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      البيان / العميل
                    </span>
                    <SmartSuggestionInput
                      type="text"
                      maxLength={150}
                      fieldKey="settlement:label"
                      value={row.name}
                      onChangeValue={(val) =>
                        setRows((prev) =>
                          prev.map((r) => (r.id === row.id ? {...r, name: val} : r))
                        )
                      }
                      suggestions={[
                        ...settlements.flatMap((s) =>
                          (s.expenses || []).map((e) => e.name).filter(Boolean)
                        ),
                        ...savedClients,
                        'بسكول',
                        'كارتة',
                        'بنزين',
                        'إكرامية',
                        'صيانة',
                      ]}
                      suggestionLabel="اختر البيان"
                      placeholder="مثال: اسم العميل / بنزين / كارتة"
                      className="w-full px-3.5 py-2.5 pe-9 min-h-[46px] text-sm sm:text-base font-semibold bg-white dark:bg-[#161214] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                    />
                  </div>

                  <label className="sm:col-span-3 space-y-1.5">
                    <span className="block text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      المبلغ (جنيه)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      dir="ltr"
                      value={row.amount}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? {...r, amount: e.target.value} : r
                          )
                        )
                      }
                      placeholder="0.00"
                      className="w-full px-3.5 py-2.5 min-h-[46px] text-sm sm:text-base font-bold font-mono-tabular bg-white dark:bg-[#161214] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                    />
                  </label>

                  <label className="sm:col-span-3 space-y-1.5">
                    <span className="block text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      الإكرامية (جنيه)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      dir="ltr"
                      value={row.gratuity}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? {...r, gratuity: e.target.value} : r
                          )
                        )
                      }
                      placeholder="0.00"
                      className="w-full px-3.5 py-2.5 min-h-[46px] text-sm sm:text-base font-bold font-mono-tabular bg-white dark:bg-[#161214] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                    />
                  </label>

                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setRows((prev) =>
                          prev.length > 1 ? prev.filter((r) => r.id !== row.id) : prev
                        )
                      }
                      aria-label="حذف البند"
                      className="p-2.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl min-h-[46px]"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Totals Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#141918] border-2 border-teal-600 dark:border-teal-400 shadow-xs">
            <div>
              <span className="block text-xs font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
                إجمالي المبلغ معك
              </span>
              <strong className="text-xl font-extrabold font-mono-tabular text-[#1E1A18] dark:text-[#F5F2F0]">
                {formatMoney(totalCash)}
              </strong>
            </div>
            <div>
              <span className="block text-xs font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
                إجمالي المصروف اليوم
              </span>
              <strong className="text-xl font-extrabold font-mono-tabular text-amber-700 dark:text-amber-400">
                {formatMoney(spent)}
              </strong>
            </div>
            <div>
              <span className="block text-xs font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
                المتبقي معك
              </span>
              <strong
                className={`text-xl font-extrabold font-mono-tabular ${
                  remaining < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatMoney(remaining)}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="flex-1 sm:flex-initial px-6 py-3.5 min-h-[50px] text-base font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl"
            >
              حفظ التسوية
            </button>
            <button
              type="button"
              disabled={shareBusy}
              onClick={handleShareImage}
              className="flex-1 sm:flex-initial px-5 py-3.5 min-h-[50px] text-sm font-extrabold border-2 border-[#DDD4CA] dark:border-[#3A3035] bg-white dark:bg-[#1E191B] hover:bg-[#FAF8F5] dark:hover:bg-[#2A2226] rounded-xl inline-flex items-center justify-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              <span>{shareBusy ? 'جاري تجهيز الصورة...' : 'مشاركة صورة التسوية'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Last 10 Settlements Table */}
      <section className="bg-white dark:bg-[#161214] border-2 border-indigo-500/80 dark:border-indigo-400/70 rounded-2xl p-2.5 sm:p-5 space-y-4 shadow-xs">
        <div>
          <h2 className="text-base font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
            التسويات المسجلة
          </h2>
          <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
            آخر 10 تسويات محفوظة في Google Sheets
            {queuedRows.length ? ` · ${queuedRows.length} بانتظار المزامنة` : ''}
          </p>
        </div>

        <div className="overflow-x-auto border border-[#E5DDD5] dark:border-[#2C2428] rounded-xl">
          <table className="w-full text-start border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#FAF8F5] dark:bg-[#1E191B] border-b border-[#E5DDD5] dark:border-[#2C2428] text-xs font-bold text-[#3E3834] dark:text-[#D0C7BF]">
                <th className="py-3 px-3.5 text-start">التاريخ</th>
                <th className="py-3 px-3.5 text-start">المندوب</th>
                <th className="py-3 px-3.5 text-end">إجمالي المبلغ</th>
                <th className="py-3 px-3.5 text-end">المصروف</th>
                <th className="py-3 px-3.5 text-end">المتبقي</th>
                <th className="py-3 px-3.5 text-end">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
              {allSettlements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-[#4A433E]">
                    لا توجد تسويات مسجلة بعد.
                  </td>
                </tr>
              ) : (
                allSettlements.map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B]/60">
                    <td className="py-3 px-3.5 font-mono-tabular whitespace-nowrap">
                      {formatDateDMY(s.date)}
                    </td>
                    <td className="py-3 px-3.5 font-semibold whitespace-nowrap">
                      {s.repName}
                    </td>
                    <td className="py-3 px-3.5 text-end font-mono-tabular whitespace-nowrap">
                      {formatMoney(s.totalCash)}
                    </td>
                    <td className="py-3 px-3.5 text-end font-mono-tabular whitespace-nowrap">
                      {formatMoney(s.spent)}
                    </td>
                    <td className="py-3 px-3.5 text-end font-mono-tabular font-bold whitespace-nowrap">
                      {formatMoney(s.remaining)}
                    </td>
                    <td className="py-3 px-3.5 text-end whitespace-nowrap">
                      {s.localQueueItem ? (
                        <div className="inline-flex items-center gap-1.5">
                          <SaveStatusBadge
                            status={
                              s.localQueueItem.status === 'failed'
                                ? 'failed'
                                : s.localQueueItem.status === 'saving'
                                  ? 'saving'
                                  : 'queued'
                            }
                            error={s.localQueueItem.error}
                            onRetry={
                              s.localQueueItem.status === 'failed'
                                ? () => onRetryQueue(s.localQueueItem!.requestId)
                                : undefined
                            }
                            compact
                          />
                          <button
                            type="button"
                            onClick={() => onRemoveQueue(s.localQueueItem!.requestId)}
                            className="px-2 py-1 text-xs font-bold text-red-600"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <SaveStatusBadge status="saved" savedAt={s.createdAt} compact />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
