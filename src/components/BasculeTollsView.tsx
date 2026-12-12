import React, {useState} from 'react';
import {
  Camera,
  Plus,
  Receipt,
  Scale,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  BasculeTollEntry,
  BasculeTollItem,
  BasculeTollLedger,
  BasculeTollProof,
  Settlement,
  TollReceiptItem,
} from '../types';
import {getTodayDateString, readCompressedProofImage} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

interface BasculeTollsViewProps {
  repName: string;
  savedClients: string[];
  ledger: BasculeTollLedger;
  sheetCustodySettlements: Settlement[];
  onSetFixedCustody: (amount: number) => void;
  onTopUpCustody: (amount: number) => void;
  onAddEntry: (entry: BasculeTollEntry) => void;
  onDeleteEntry: (id: string) => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function BasculeTollsView({
  savedClients,
  ledger,
  sheetCustodySettlements,
  onSetFixedCustody,
  onTopUpCustody,
  onAddEntry,
  onDeleteEntry,
  onToast,
}: BasculeTollsViewProps) {
  const [custodyInput, setCustodyInput] = useState('');
  const [topUpInput, setTopUpInput] = useState('');
  const [showCustodyConfig, setShowCustodyConfig] = useState(false);

  const [date, setDate] = useState(getTodayDateString());
  const [basculeItems, setBasculeItems] = useState<
    {clientName: string; amount: string; proofs: BasculeTollProof[]}[]
  >([{clientName: '', amount: '', proofs: []}]);
  const [tollItems, setTollItems] = useState<
    {label: string; amount: string; proofs: BasculeTollProof[]}[]
  >([]);
  const [notes, setNotes] = useState('');

  const handleSetCustody = () => {
    const val = Number(custodyInput);
    if (!Number.isFinite(val) || val < 0) {
      onToast('أدخل مبلغ عهدة ثابتة صحيح.', 'warning');
      return;
    }
    onSetFixedCustody(Math.round(val));
    setCustodyInput('');
    setShowCustodyConfig(false);
    onToast('تم ضبط العهدة الثابتة وتحديث الرصيد.', 'success');
  };

  const handleTopUp = () => {
    const val = Number(topUpInput);
    if (!Number.isFinite(val) || val <= 0) {
      onToast('أدخل مبلغ استعاضة أكبر من صفر.', 'warning');
      return;
    }
    onTopUpCustody(Math.round(val));
    setTopUpInput('');
    setShowCustodyConfig(false);
    onToast('تمت إضافة الاستعاضة للرصيد بنجاح.', 'success');
  };

  const attachProofToBascule = async (idx: number, files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const nextProofs: BasculeTollProof[] = [];
      for (const f of Array.from(files).slice(0, 4)) {
        const dataUrl = await readCompressedProofImage(f, 960);
        nextProofs.push({
          id: `prf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          dataUrl,
          name: f.name,
        });
      }
      setBasculeItems((prev) =>
        prev.map((item, i) =>
          i === idx ? {...item, proofs: [...item.proofs, ...nextProofs].slice(0, 6)} : item
        )
      );
      onToast('تم إرفاق صورة إيصال البسكول.', 'success');
    } catch {
      onToast('تعذر قراءة الصورة.', 'error');
    }
  };

  const attachProofToToll = async (idx: number, files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const nextProofs: BasculeTollProof[] = [];
      for (const f of Array.from(files).slice(0, 4)) {
        const dataUrl = await readCompressedProofImage(f, 960);
        nextProofs.push({
          id: `prf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          dataUrl,
          name: f.name,
        });
      }
      setTollItems((prev) =>
        prev.map((item, i) =>
          i === idx ? {...item, proofs: [...item.proofs, ...nextProofs].slice(0, 6)} : item
        )
      );
      onToast('تم إرفاق صورة الكارتة.', 'success');
    } catch {
      onToast('تعذر قراءة الصورة.', 'error');
    }
  };

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const validBascule: BasculeTollItem[] = basculeItems
      .filter((b) => b.clientName.trim() || Number(b.amount) > 0)
      .map((b) => ({
        id: `bsc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        clientName: b.clientName.trim() || 'وزن بسكول',
        amount: Math.max(0, Number(b.amount) || 0),
        proofs: b.proofs,
      }));

    const validTolls: TollReceiptItem[] = tollItems
      .filter((t) => t.label.trim() || Number(t.amount) > 0)
      .map((t) => ({
        id: `tol_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: t.label.trim() || 'كارتة طريق',
        amount: Math.max(0, Number(t.amount) || 0),
        proofs: t.proofs,
      }));

    const totalDeducted =
      validBascule.reduce((s, x) => s + x.amount, 0) +
      validTolls.reduce((s, x) => s + x.amount, 0);

    if (totalDeducted <= 0) {
      onToast('أدخل مبلغ بسكول أو كارتات طريق أكبر من صفر.', 'warning');
      return;
    }

    validBascule.forEach((b) => recordFieldSuggestion('bascule:client', b.clientName));

    const balanceBefore = Number(ledger.currentBalance || 0);
    const balanceAfter = balanceBefore - totalDeducted;

    const entry: BasculeTollEntry = {
      id: `bt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date,
      balanceBefore,
      totalDeducted,
      balanceAfter,
      basculeItems: validBascule,
      tollItems: validTolls,
      notes: notes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    onAddEntry(entry);
    setBasculeItems([{clientName: '', amount: '', proofs: []}]);
    setTollItems([]);
    setNotes('');
    onToast('تم خصم المصاريف وحفظ السجل.', 'success');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Custody Balance Banner */}
      <section className="bg-gradient-to-l from-[#047857] to-[#065F46] text-white rounded-[26px] p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <p className="text-xs font-bold text-emerald-100">
                رصيد عهدة البسكول والكارتات
              </p>
              <h2 className="text-2xl font-extrabold font-mono-tabular">
                {Number(ledger.currentBalance || 0).toLocaleString('ar-EG')} جنيه
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCustodyConfig((v) => !v)}
            className="px-4 py-2 text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-[#1E1A18] rounded-xl shadow-xs"
          >
            {showCustodyConfig ? 'إخفاء ضبط العهدة' : 'ضبط / استعاضة العهدة'}
          </button>
        </div>

        {showCustodyConfig && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/15">
            <div className="p-3 rounded-2xl bg-white/10 space-y-2">
              <span className="block text-[11px] font-bold text-emerald-100">
                تحديد عهدة جديدة من الصفر
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  value={custodyInput}
                  onChange={(e) => setCustodyInput(e.target.value)}
                  placeholder="مثال: 1000"
                  className="flex-1 px-3 py-2 text-sm font-mono-tabular text-left text-[#1E1A18] bg-white rounded-xl"
                />
                <button
                  type="button"
                  onClick={handleSetCustody}
                  className="px-3.5 py-2 text-xs font-extrabold bg-[#0F2942] text-white rounded-xl shrink-0"
                >
                  ضبط
                </button>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-white/10 space-y-2">
              <span className="block text-[11px] font-bold text-emerald-100">
                إضافة استعاضة للرصيد الحالي
              </span>
              <div className="flex gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  value={topUpInput}
                  onChange={(e) => setTopUpInput(e.target.value)}
                  placeholder="مثال: 500"
                  className="flex-1 px-3 py-2 text-sm font-mono-tabular text-left text-[#1E1A18] bg-white rounded-xl"
                />
                <button
                  type="button"
                  onClick={handleTopUp}
                  className="px-3.5 py-2 text-xs font-extrabold bg-amber-400 text-[#1E1A18] rounded-xl shrink-0"
                >
                  إضافة
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Entry Form */}
      <form
        onSubmit={handleSubmitEntry}
        className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#047857]" />
            <span>تسجيل بسكول وكارتات</span>
          </h3>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 text-xs font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
          />
        </div>

        {/* Bascule Rows */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#047857] dark:text-emerald-300">
              وزنات البسكول
            </span>
            <button
              type="button"
              onClick={() =>
                setBasculeItems((prev) => [
                  ...prev,
                  {clientName: '', amount: '', proofs: []},
                ])
              }
              className="px-2.5 py-1 text-[11px] font-extrabold text-[#047857] bg-emerald-50 dark:bg-emerald-950/40 rounded-lg inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة بسكول</span>
            </button>
          </div>

          {basculeItems.map((row, idx) => (
            <div
              key={idx}
              className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] space-y-2"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <SmartSuggestionInput
                    fieldKey="bascule:client"
                    value={row.clientName}
                    onChangeValue={(v) =>
                      setBasculeItems((prev) =>
                        prev.map((item, i) => (i === idx ? {...item, clientName: v} : item))
                      )
                    }
                    suggestions={savedClients}
                    suggestionLabel="العميل"
                    placeholder="اسم العميل / الميزان"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    dir="ltr"
                    value={row.amount}
                    onChange={(e) =>
                      setBasculeItems((prev) =>
                        prev.map((item, i) =>
                          i === idx ? {...item, amount: e.target.value} : item
                        )
                      )
                    }
                    placeholder="المبلغ"
                    className="w-full px-3 py-3 text-sm font-extrabold font-mono-tabular text-left bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
                  />
                  {basculeItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setBasculeItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-2.5 text-red-600 rounded-xl shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 text-[11px] font-bold bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl inline-flex items-center gap-1.5 cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-[#047857]" />
                  <span>إرفاق صورة الإيصال ({row.proofs.length})</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => attachProofToBascule(idx, e.target.files)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>

        {/* Toll Rows */}
        <div className="space-y-2.5 pt-2 border-t border-[#EFEAE3] dark:border-[#2C2428]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#0369A1] dark:text-sky-300 flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5" />
              <span>كارتات الطريق (اختياري)</span>
            </span>
            <button
              type="button"
              onClick={() =>
                setTollItems((prev) => [...prev, {label: '', amount: '', proofs: []}])
              }
              className="px-2.5 py-1 text-[11px] font-extrabold text-[#0369A1] bg-sky-50 dark:bg-sky-950/40 rounded-lg inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة كارتة</span>
            </button>
          </div>

          {tollItems.map((row, idx) => (
            <div
              key={idx}
              className="p-3 rounded-2xl bg-[#F0F9FF]/70 dark:bg-[#151D26] border border-sky-200 dark:border-sky-900/50 space-y-2"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) =>
                    setTollItems((prev) =>
                      prev.map((item, i) => (i === idx ? {...item, label: e.target.value} : item))
                    )
                  }
                  placeholder="اسم البوابة / الكارتة"
                  className="sm:col-span-2 px-3.5 py-2.5 text-sm font-semibold bg-white dark:bg-[#161214] border border-sky-200 dark:border-sky-900 rounded-xl"
                />
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    dir="ltr"
                    value={row.amount}
                    onChange={(e) =>
                      setTollItems((prev) =>
                        prev.map((item, i) =>
                          i === idx ? {...item, amount: e.target.value} : item
                        )
                      )
                    }
                    placeholder="المبلغ"
                    className="w-full px-3 py-2.5 text-sm font-extrabold font-mono-tabular text-left bg-white dark:bg-[#161214] border border-sky-200 dark:border-sky-900 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={() => setTollItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-red-600 rounded-xl shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <label className="px-3 py-1.5 text-[11px] font-bold bg-white dark:bg-[#161214] border border-sky-200 dark:border-sky-900 rounded-xl inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5 text-[#0369A1]" />
                <span>صورة الكارتة ({row.proofs.length})</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => attachProofToToll(idx, e.target.files)}
                  className="hidden"
                />
              </label>
            </div>
          ))}
        </div>

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="ملاحظات عامة (اختياري)"
          className="w-full px-3.5 py-2.5 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
        />

        <button
          type="submit"
          className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-[#047857] hover:bg-[#065F46] rounded-2xl shadow-xs"
        >
          حفظ وخصم من العهدة
        </button>
      </form>

      {/* Ledger History */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3 shadow-xs">
        <h3 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
          حركات العهدة المسجلة ({ledger.entries.length})
        </h3>
        {ledger.entries.length === 0 && sheetCustodySettlements.length === 0 ? (
          <p className="text-center py-5 text-xs text-[#6B625C] dark:text-[#A89E96]">
            لا توجد مصاريف بسكول أو كارتات مسجلة بعد.
          </p>
        ) : (
          <div className="space-y-2.5">
            {ledger.entries.map((entry) => (
              <div
                key={entry.id}
                className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-start justify-between gap-3"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E]">
                      {entry.date}
                    </span>
                    <strong className="text-red-700 dark:text-rose-300 font-mono-tabular">
                      - {entry.totalDeducted.toLocaleString('ar-EG')} ج
                    </strong>
                    <span className="text-[#5E554F] dark:text-[#A89E96] font-mono-tabular">
                      (المتبقي: {entry.balanceAfter.toLocaleString('ar-EG')} ج)
                    </span>
                  </div>
                  <p className="font-semibold text-[#1E1A18] dark:text-[#F5F2F0]">
                    {[
                      ...entry.basculeItems.map((b) => `بسكول ${b.clientName}: ${b.amount}ج`),
                      ...entry.tollItems.map((t) => `${t.label}: ${t.amount}ج`),
                    ].join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteEntry(entry.id)}
                  className="p-2 text-red-600 rounded-xl shrink-0"
                  aria-label="حذف العملية"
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
