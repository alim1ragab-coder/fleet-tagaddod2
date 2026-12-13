import {useMemo, useState} from 'react';
import {
  Camera,
  Plus,
  Scale,
  Share2,
  Ticket,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  BasculeClientItem,
  BasculeTollEntry,
  BasculeTollLedger,
  ProofPhotoItem,
  Settlement,
  TollExpenseItem,
} from '../types';
import {
  formatShareDate,
  formatTimestamp,
  getTodayDateString,
  readProofImage,
} from '../utils/sheetsApi';
import {
  ShareAttachment,
  SharePayload,
  triggerUniversalShare,
} from '../utils/shareHelper';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';
import {ShareAppModal} from './ShareAppModal';

interface BasculeTollsViewProps {
  repName: string;
  savedClients: string[];
  ledger: BasculeTollLedger;
  sheetCustodySettlements?: Settlement[];
  onSetFixedCustody: (amount: number) => void;
  onTopUpCustody: (amount: number) => void;
  onAddEntry: (entry: BasculeTollEntry) => void;
  onDeleteEntry: (id: string) => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

interface DraftBasculeRow {
  id: string;
  clientName: string;
  amountStr: string;
  proofs: ProofPhotoItem[];
}

interface DraftTollRow {
  id: string;
  label: string;
  amountStr: string;
  proofs: ProofPhotoItem[];
}

function createEmptyBasculeRow(): DraftBasculeRow {
  return {
    id: `br_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    clientName: '',
    amountStr: '',
    proofs: [],
  };
}

function createEmptyTollRow(): DraftTollRow {
  return {
    id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: '',
    amountStr: '',
    proofs: [],
  };
}

function formatMoney(n: number): string {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

function getItemProofs(item: {
  proofs?: ProofPhotoItem[];
  proofDataUrl?: string;
  proofName?: string;
}): ProofPhotoItem[] {
  if (Array.isArray(item.proofs) && item.proofs.length > 0) {
    return item.proofs.filter((p) => Boolean(p?.dataUrl));
  }
  if (item.proofDataUrl) {
    return [
      {
        id: 'legacy_photo',
        dataUrl: item.proofDataUrl,
        name: item.proofName || 'proof.jpg',
      },
    ];
  }
  return [];
}

function getNormalizedItems(entry: {
  clientName?: string;
  basculeAmount?: number;
  tollAmount?: number;
  basculeProofDataUrl?: string;
  basculeProofName?: string;
  tollProofDataUrl?: string;
  tollProofName?: string;
  basculeItems?: BasculeClientItem[];
  tollItems?: TollExpenseItem[];
}): {basculeItems: BasculeClientItem[]; tollItems: TollExpenseItem[]} {
  const basculeItems: BasculeClientItem[] = Array.isArray(entry.basculeItems)
    ? entry.basculeItems
    : Number(entry.basculeAmount || 0) > 0
      ? [
          {
            id: 'legacy_b',
            clientName: entry.clientName || 'غير محدد',
            amount: Number(entry.basculeAmount || 0),
            proofDataUrl: entry.basculeProofDataUrl || '',
            proofName: entry.basculeProofName || 'bascule.jpg',
            proofs: entry.basculeProofDataUrl
              ? [
                  {
                    id: 'legacy_b_p',
                    dataUrl: entry.basculeProofDataUrl,
                    name: entry.basculeProofName || 'bascule.jpg',
                  },
                ]
              : [],
          },
        ]
      : [];

  const tollItems: TollExpenseItem[] = Array.isArray(entry.tollItems)
    ? entry.tollItems
    : Number(entry.tollAmount || 0) > 0
      ? [
          {
            id: 'legacy_t',
            label: '',
            amount: Number(entry.tollAmount || 0),
            proofDataUrl: entry.tollProofDataUrl || '',
            proofName: entry.tollProofName || 'toll.jpg',
            proofs: entry.tollProofDataUrl
              ? [
                  {
                    id: 'legacy_t_p',
                    dataUrl: entry.tollProofDataUrl,
                    name: entry.tollProofName || 'toll.jpg',
                  },
                ]
              : [],
          },
        ]
      : [];

  return {basculeItems, tollItems};
}

export function buildBasculeShareText(entry: {
  date: string;
  clientName?: string;
  basculeAmount?: number;
  tollAmount?: number;
  basculeItems?: BasculeClientItem[];
  tollItems?: TollExpenseItem[];
  balanceBefore: number;
  balanceAfter: number;
  notes?: string;
}): string {
  const {basculeItems, tollItems} = getNormalizedItems(entry);
  const lines = [
    `التاريخ : ${formatShareDate(entry.date)}`,
    `الباقي من اخر اوردر : ${formatMoney(entry.balanceBefore)} جنيه`,
  ];

  basculeItems.forEach((item) => {
    if (item.amount > 0) {
      const name = item.clientName.trim() || 'غير محدد';
      lines.push(`بسكول ${name} : ${formatMoney(item.amount)} جنيه`);
    }
  });

  tollItems.forEach((item) => {
    if (item.amount > 0) {
      const label = item.label.trim();
      lines.push(
        label
          ? `كارتات ${label} : ${formatMoney(item.amount)} جنيه`
          : `كارتات : ${formatMoney(item.amount)} جنيه`
      );
    }
  });

  lines.push(`باقي : ${formatMoney(entry.balanceAfter)} جنيه`);

  if (entry.notes && entry.notes.trim()) {
    lines.push(`ملاحظات: ${entry.notes.trim()}`);
  }
  return lines.join('\n');
}

export function BasculeTollsView({
  savedClients,
  ledger,
  sheetCustodySettlements = [],
  onSetFixedCustody,
  onAddEntry,
  onDeleteEntry,
  onToast,
}: BasculeTollsViewProps) {
  const [date, setDate] = useState(getTodayDateString);
  const [basculeRows, setBasculeRows] = useState<DraftBasculeRow[]>(() => [
    createEmptyBasculeRow(),
  ]);
  const [tollRows, setTollRows] = useState<DraftTollRow[]>([]);
  const [notes, setNotes] = useState('');

  const [custodyEditOpen, setCustodyEditOpen] = useState(false);
  const [custodyAmountInput, setCustodyAmountInput] = useState(
    ledger.fixedCustody > 0 ? String(ledger.fixedCustody) : ''
  );

  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [shareModalPayload, setShareModalPayload] =
    useState<SharePayload | null>(null);

  const currentBalance = Number(ledger.currentBalance || 0);

  const basculeVal = useMemo(
    () =>
      basculeRows.reduce(
        (sum, r) => sum + Math.max(0, Number(r.amountStr) || 0),
        0
      ),
    [basculeRows]
  );

  const tollVal = useMemo(
    () =>
      tollRows.reduce(
        (sum, r) => sum + Math.max(0, Number(r.amountStr) || 0),
        0
      ),
    [tollRows]
  );

  const totalDeducted = basculeVal + tollVal;
  const projectedRemaining = currentBalance - totalDeducted;

  const clientSuggestions = useMemo(() => {
    const historyNames: string[] = [];
    ledger.entries.forEach((e) => {
      if (e.clientName) historyNames.push(e.clientName.trim());
      e.basculeItems?.forEach((b) => {
        if (b.clientName) historyNames.push(b.clientName.trim());
      });
    });
    return [...historyNames, ...savedClients.map((c) => c.trim()).filter(Boolean)];
  }, [savedClients, ledger.entries]);

  const tollLabelSuggestions = useMemo(() => {
    const labels: string[] = [];
    ledger.entries.forEach((e) => {
      e.tollItems?.forEach((t) => {
        if (t.label?.trim()) labels.push(t.label.trim());
      });
    });
    return [...labels, ...savedClients.map((c) => c.trim()).filter(Boolean)];
  }, [savedClients, ledger.entries]);

  const handleCustodySave = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(custodyAmountInput);
    if (!Number.isFinite(val) || val < 0) {
      onToast('أدخل مبلغاً صحيحاً.', 'warning');
      return;
    }
    onSetFixedCustody(val);
    onToast(
      `تم تعديل رصيد عهدة البسكول والكارتات إلى ${formatMoney(val)} جنيه.`,
      'success'
    );
    setCustodyEditOpen(false);
  };

  const addBasculeRow = () => {
    setBasculeRows((prev) => [...prev, createEmptyBasculeRow()]);
  };

  const addTollRow = () => {
    setTollRows((prev) => [...prev, createEmptyTollRow()]);
  };

  const updateBasculeRow = (
    id: string,
    patch: Partial<DraftBasculeRow>
  ) => {
    setBasculeRows((prev) =>
      prev.map((row) => (row.id === id ? {...row, ...patch} : row))
    );
  };

  const updateTollRow = (id: string, patch: Partial<DraftTollRow>) => {
    setTollRows((prev) =>
      prev.map((row) => (row.id === id ? {...row, ...patch} : row))
    );
  };

  const handleRowProofsAppend = async (
    kind: 'bascule' | 'toll',
    rowId: string,
    fileList: FileList | null
  ) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const addedPhotos: ProofPhotoItem[] = [];
    for (const file of files) {
      try {
        const processed = await readProofImage(file);
        addedPhotos.push({
          id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          dataUrl: processed.dataUrl,
          name: processed.name || file.name || 'proof.jpg',
        });
      } catch (err: any) {
        onToast(
          err?.message || `تعذر قراءة الصورة: ${file.name}`,
          'error'
        );
      }
    }

    if (!addedPhotos.length) return;

    if (kind === 'bascule') {
      setBasculeRows((prev) =>
        prev.map((row) =>
          row.id === rowId
            ? {...row, proofs: [...row.proofs, ...addedPhotos]}
            : row
        )
      );
    } else {
      setTollRows((prev) =>
        prev.map((row) =>
          row.id === rowId
            ? {...row, proofs: [...row.proofs, ...addedPhotos]}
            : row
        )
      );
    }
  };

  const removeRowProof = (
    kind: 'bascule' | 'toll',
    rowId: string,
    photoId: string
  ) => {
    if (kind === 'bascule') {
      setBasculeRows((prev) =>
        prev.map((row) =>
          row.id === rowId
            ? {...row, proofs: row.proofs.filter((p) => p.id !== photoId)}
            : row
        )
      );
    } else {
      setTollRows((prev) =>
        prev.map((row) =>
          row.id === rowId
            ? {...row, proofs: row.proofs.filter((p) => p.id !== photoId)}
            : row
        )
      );
    }
  };

  const buildEntryFromForm = (): BasculeTollEntry | null => {
    if (!date) {
      onToast('اختر التاريخ أولاً.', 'warning');
      return null;
    }

    const activeBasculeRows = basculeRows.filter(
      (r) =>
        r.clientName.trim() !== '' ||
        r.amountStr.trim() !== '' ||
        r.proofs.length > 0
    );
    const activeTollRows = tollRows.filter(
      (r) =>
        r.label.trim() !== '' ||
        r.amountStr.trim() !== '' ||
        r.proofs.length > 0
    );

    if (activeBasculeRows.length === 0 && activeTollRows.length === 0) {
      onToast('أدخل بيانات بند بسكول أو بند كارتات واحد على الأقل.', 'warning');
      return null;
    }

    for (let i = 0; i < activeBasculeRows.length; i++) {
      const row = activeBasculeRows[i];
      if (!row.clientName.trim()) {
        onToast('اكتب اسم العميل / الميزان في بند البسكول.', 'warning');
        return null;
      }
      if ((Number(row.amountStr) || 0) <= 0) {
        onToast(`أدخل مبلغ البسكول للعميل ${row.clientName.trim()}.`, 'warning');
        return null;
      }
      if (row.proofs.length === 0) {
        onToast(
          `يجب إرفاق صورة الإيصال لبسكول العميل ${row.clientName.trim()}.`,
          'warning',
          4500
        );
        return null;
      }
    }

    for (let i = 0; i < activeTollRows.length; i++) {
      const row = activeTollRows[i];
      if ((Number(row.amountStr) || 0) <= 0) {
        onToast('أدخل مبلغ الكارتات في بند الكارتات.', 'warning');
        return null;
      }
      if (row.proofs.length === 0) {
        onToast(
          `يجب إرفاق صورة الإيصال لبند الكارتات ${row.label.trim() || i + 1}.`,
          'warning',
          4500
        );
        return null;
      }
    }

    if (totalDeducted <= 0) {
      onToast('أدخل مبلغاً أكبر من صفر للبسكول أو الكارتات.', 'warning');
      return null;
    }

    const basculeItems: BasculeClientItem[] = activeBasculeRows.map((r) => ({
      id: r.id,
      clientName: r.clientName.trim(),
      amount: Math.max(0, Number(r.amountStr) || 0),
      proofDataUrl: r.proofs[0]?.dataUrl || '',
      proofName: r.proofs[0]?.name || 'bascule.jpg',
      proofs: r.proofs,
    }));

    const tollItems: TollExpenseItem[] = activeTollRows.map((r) => ({
      id: r.id,
      label: r.label.trim(),
      amount: Math.max(0, Number(r.amountStr) || 0),
      proofDataUrl: r.proofs[0]?.dataUrl || '',
      proofName: r.proofs[0]?.name || 'toll.jpg',
      proofs: r.proofs,
    }));

    const summaryClientName = basculeItems
      .map((b) => b.clientName)
      .filter(Boolean)
      .join('، ');

    return {
      id: `bt_${Date.now()}`,
      date,
      clientName: summaryClientName || 'كارتات طريق',
      basculeAmount: basculeVal,
      tollAmount: tollVal,
      basculeItems,
      tollItems,
      totalDeducted,
      balanceBefore: currentBalance,
      balanceAfter: projectedRemaining,
      notes: notes.trim(),
      basculeProofDataUrl: basculeItems.find((b) => b.proofDataUrl)?.proofDataUrl || '',
      basculeProofName: basculeItems.find((b) => b.proofDataUrl)?.proofName || '',
      tollProofDataUrl: tollItems.find((t) => t.proofDataUrl)?.proofDataUrl || '',
      tollProofName: tollItems.find((t) => t.proofDataUrl)?.proofName || '',
      createdAt: new Date().toISOString(),
    };
  };

  const resetFormAfterSave = () => {
    setBasculeRows([createEmptyBasculeRow()]);
    setTollRows([]);
    setNotes('');
  };

  const shareEntry = async (entry: BasculeTollEntry) => {
    const text = buildBasculeShareText(entry);
    const {basculeItems, tollItems} = getNormalizedItems(entry);
    const attachments: ShareAttachment[] = [];

    basculeItems.forEach((b, bIdx) => {
      const photos = getItemProofs(b);
      photos.forEach((p, pIdx) => {
        attachments.push({
          dataUrl: p.dataUrl,
          filename: `بسكول_${b.clientName || bIdx + 1}_${pIdx + 1}_${entry.date}.jpg`,
        });
      });
    });

    tollItems.forEach((t, tIdx) => {
      const photos = getItemProofs(t);
      photos.forEach((p, pIdx) => {
        attachments.push({
          dataUrl: p.dataUrl,
          filename: `كارتات_${t.label || tIdx + 1}_${pIdx + 1}_${entry.date}.jpg`,
        });
      });
    });

    const payload: SharePayload = {
      title: `مصاريف ${entry.date}`,
      text,
      attachments,
    };

    const outcome = await triggerUniversalShare(payload);
    if (outcome === 'shared') {
      onToast('تمت مشاركة تفاصيل البسكول والكارتات والصور بنجاح.', 'success');
    } else if (outcome === 'fallback') {
      setShareModalPayload(payload);
    }
  };

  const handleSaveAndShare = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const entry = buildEntryFromForm();
    if (!entry) return;
    entry.basculeItems?.forEach((b) => {
      if (b.clientName.trim()) recordFieldSuggestion('bascule:client', b.clientName.trim());
    });
    entry.tollItems?.forEach((t) => {
      if (t.label.trim()) recordFieldSuggestion('bascule:tollLabel', t.label.trim());
    });
    onAddEntry(entry);
    onToast(
      `تم خصم ${formatMoney(entry.totalDeducted)} جنيه وتحديث الباقي إلى ${formatMoney(entry.balanceAfter)} جنيه.`,
      'success'
    );
    resetFormAfterSave();
    await shareEntry(entry);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Top Emerald Custody Banner */}
      <section className="rounded-3xl bg-[#066945] text-white px-5 py-4 sm:px-6 sm:py-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-amber-300 shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <span className="block text-xs font-bold text-white/85">
                رصيد عهدة البسكول والكارتات
              </span>
              <strong
                className={`block text-2xl sm:text-[26px] font-extrabold font-mono-tabular leading-tight mt-0.5 ${
                  currentBalance < 0 ? 'text-red-200' : 'text-white'
                }`}
              >
                {formatMoney(currentBalance)} جنيه
              </strong>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCustodyEditOpen((prev) => !prev);
              setCustodyAmountInput(
                ledger.fixedCustody > 0 ? String(ledger.fixedCustody) : ''
              );
            }}
            className="px-4 py-2 text-xs sm:text-sm font-extrabold bg-[#F59E0B] hover:bg-amber-400 text-[#1E1A18] rounded-full shadow-xs transition-colors"
          >
            ضبط / استعاضة العهدة
          </button>
        </div>

        {custodyEditOpen && (
          <form
            onSubmit={handleCustodySave}
            onKeyDown={handleFormEnterAsNext}
            onFocusCapture={handleFormFocusCapture}
            className="pt-2 border-t border-white/15 flex flex-wrap items-center gap-2"
          >
            <input
              type="number"
              min="0"
              step="any"
              dir="ltr"
              required
              value={custodyAmountInput}
              onChange={(e) => setCustodyAmountInput(e.target.value)}
              placeholder="2000"
              className="w-32 px-3 py-2 text-sm font-bold font-mono-tabular bg-white text-[#1E1A18] rounded-xl focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-[#1E1A18] rounded-xl"
            >
              حفظ
            </button>
            <button
              type="button"
              onClick={() => setCustodyEditOpen(false)}
              className="px-3 py-2 text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-xl"
            >
              إلغاء
            </button>
          </form>
        )}
      </section>

      {/* Main White Registration Card */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5E1D8] dark:border-[#2C2428] rounded-3xl p-4 sm:p-6 shadow-xs">
        <form
          onSubmit={handleSaveAndShare}
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          className="space-y-4"
        >
          {/* Card Header with Single Date Field */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#066945] shrink-0" />
              <span>تسجيل بسكول وكارتات</span>
            </h2>

            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="px-3 py-1.5 text-xs sm:text-sm font-bold font-mono-tabular bg-[#F9F8F6] dark:bg-[#1E191B] border border-[#DFDAD0] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-[#066945]"
            />
          </div>

          {/* Bascule Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-[#066945] dark:text-emerald-400">
                وزنات البسكول
              </span>
              <button
                type="button"
                onClick={addBasculeRow}
                className="px-3 py-1.5 text-xs font-extrabold text-[#066945] dark:text-emerald-300 bg-[#ECFDF5] hover:bg-[#D1FAE5] dark:bg-emerald-950/40 border border-[#A7F3D0]/70 dark:border-emerald-800/60 rounded-xl inline-flex items-center gap-1 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بسكول</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {basculeRows.map((row) => (
                <div
                  key={row.id}
                  className="p-3 sm:p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1B1719] border border-[#E7E2D8] dark:border-[#32292D] space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-8">
                      <SmartSuggestionInput
                        type="text"
                        fieldKey="bascule:client"
                        value={row.clientName}
                        onChangeValue={(val) =>
                          updateBasculeRow(row.id, {clientName: val})
                        }
                        suggestions={clientSuggestions}
                        suggestionLabel="اختر العميل"
                        placeholder="اسم العميل / الميزان"
                        className="w-full px-3.5 py-2.5 pe-10 text-sm font-semibold bg-white dark:bg-[#141012] border border-[#DFDAD0] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-[#066945]"
                      />
                    </div>

                    <div className="sm:col-span-4 flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={row.amountStr}
                        onChange={(e) =>
                          updateBasculeRow(row.id, {amountStr: e.target.value})
                        }
                        placeholder="المبلغ"
                        className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular bg-white dark:bg-[#141012] border border-[#DFDAD0] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-[#066945]"
                      />
                      {basculeRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setBasculeRows((prev) =>
                              prev.filter((r) => r.id !== row.id)
                            )
                          }
                          aria-label="حذف بسكول"
                          className="p-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 rounded-xl shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {row.proofs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 me-auto">
                        {row.proofs.map((p) => (
                          <div
                            key={p.id}
                            className="relative w-10 h-10 rounded-lg overflow-hidden border border-[#DFDAD0]"
                          >
                            <button
                              type="button"
                              onClick={() => setLightboxImg(p.dataUrl)}
                              className="w-full h-full block"
                            >
                              <img
                                src={p.dataUrl}
                                alt={p.name}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                removeRowProof('bascule', row.id, p.id)
                              }
                              aria-label="إزالة الصورة"
                              className="absolute top-0.5 end-0.5 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <label className="px-3 py-1.5 text-xs font-bold text-[#3D3631] dark:text-[#E5DDD5] bg-white dark:bg-[#141012] border border-[#DFDAD0] dark:border-[#3A3035] hover:border-[#066945] rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                      <Camera className="w-3.5 h-3.5 text-[#066945] shrink-0" />
                      <span>إرفاق صورة الإيصال ({row.proofs.length})</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="sr-only"
                        onChange={(e) => {
                          handleRowProofsAppend(
                            'bascule',
                            row.id,
                            e.target.files
                          );
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[#EFEAE3] dark:border-[#2C2428]" />

          {/* Optional Tolls Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-sky-700 dark:text-sky-400 inline-flex items-center gap-1.5">
                <Ticket className="w-4 h-4 shrink-0" />
                <span>كارتات الطريق (اختياري)</span>
              </span>
              <button
                type="button"
                onClick={addTollRow}
                className="px-3 py-1.5 text-xs font-extrabold text-sky-700 dark:text-sky-300 bg-[#F0F9FF] hover:bg-[#E0F2FE] dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 rounded-xl inline-flex items-center gap-1 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة كارتة</span>
              </button>
            </div>

            {tollRows.length > 0 && (
              <div className="space-y-2.5">
                {tollRows.map((row) => (
                  <div
                    key={row.id}
                    className="p-3 sm:p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1B1719] border border-[#E7E2D8] dark:border-[#32292D] space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-8">
                        <SmartSuggestionInput
                          type="text"
                          fieldKey="bascule:tollLabel"
                          value={row.label}
                          onChangeValue={(val) =>
                            updateTollRow(row.id, {label: val})
                          }
                          suggestions={tollLabelSuggestions}
                          suggestionLabel="الكارتة أو البوابة"
                          placeholder="اسم الكارتة / البوابة (اختياري)"
                          className="w-full px-3.5 py-2.5 pe-10 text-sm font-semibold bg-white dark:bg-[#141012] border border-[#DFDAD0] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-sky-600"
                        />
                      </div>

                      <div className="sm:col-span-4 flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          value={row.amountStr}
                          onChange={(e) =>
                            updateTollRow(row.id, {amountStr: e.target.value})
                          }
                          placeholder="المبلغ"
                          className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular bg-white dark:bg-[#141012] border border-[#DFDAD0] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-sky-600"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setTollRows((prev) =>
                              prev.filter((r) => r.id !== row.id)
                            )
                          }
                          aria-label="حذف كارتة"
                          className="p-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 rounded-xl shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {row.proofs.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 me-auto">
                          {row.proofs.map((p) => (
                            <div
                              key={p.id}
                              className="relative w-10 h-10 rounded-lg overflow-hidden border border-[#DFDAD0]"
                            >
                              <button
                                type="button"
                                onClick={() => setLightboxImg(p.dataUrl)}
                                className="w-full h-full block"
                              >
                                <img
                                  src={p.dataUrl}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  removeRowProof('toll', row.id, p.id)
                                }
                                aria-label="إزالة الصورة"
                                className="absolute top-0.5 end-0.5 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <label className="px-3 py-1.5 text-xs font-bold text-[#3D3631] dark:text-[#E5DDD5] bg-white dark:bg-[#141012] border border-[#DFDAD0] dark:border-[#3A3035] hover:border-sky-600 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                        <Camera className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                        <span>إرفاق صورة الإيصال ({row.proofs.length})</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="sr-only"
                          onChange={(e) => {
                            handleRowProofsAppend(
                              'toll',
                              row.id,
                              e.target.files
                            );
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* General Notes Field */}
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات عامة (اختياري)"
            className="w-full px-4 py-3 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5E1D8] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-[#066945]"
          />

          {/* Submit Button */}
          <button
            type="submit"
            className="w-full py-3.5 px-5 text-sm sm:text-base font-extrabold text-white bg-[#066945] hover:bg-[#055739] rounded-xl transition-colors shadow-xs"
          >
            حفظ وخصم من العهدة
          </button>
        </form>
      </section>

      {/* Bottom Recorded Ledger Card */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5E1D8] dark:border-[#2C2428] rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
        <h3 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
          حركات العهدة المسجلة ({ledger.entries.length})
        </h3>

        {ledger.entries.length === 0 ? (
          <p className="text-xs sm:text-sm text-[#7A716A] dark:text-[#A89E96] py-5 text-center">
            لا توجد مصاريف بسكول أو كارتات مسجلة بعد.
          </p>
        ) : (
          <div className="space-y-3">
            {ledger.entries.map((entry) => {
              const {basculeItems, tollItems} = getNormalizedItems(entry);
              const allProofs: {url: string; title: string}[] = [];

              basculeItems.forEach((b) => {
                getItemProofs(b).forEach((p, idx) => {
                  allProofs.push({
                    url: p.dataUrl,
                    title: `بسكول ${b.clientName || ''} (${idx + 1})`,
                  });
                });
              });

              tollItems.forEach((t) => {
                getItemProofs(t).forEach((p, idx) => {
                  allProofs.push({
                    url: p.dataUrl,
                    title: `${t.label || 'كارتات'} (${idx + 1})`,
                  });
                });
              });

              return (
                <article
                  key={entry.id}
                  className="p-3 sm:p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1B1719] border border-[#E7E2D8] dark:border-[#32292D] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                      <span className="font-mono-tabular font-extrabold text-[#066945] dark:text-emerald-400">
                        {entry.date}
                      </span>
                      <span className="text-[#857A72]">·</span>
                      <span className="font-extrabold text-rose-700 dark:text-rose-400 font-mono-tabular">
                        إجمالي الخصم: {formatMoney(entry.totalDeducted)} ج
                      </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-[#066945] dark:text-emerald-300 font-extrabold text-xs font-mono-tabular">
                      الباقي: {formatMoney(entry.balanceAfter)} ج
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {basculeItems.map((b, i) => (
                      <div
                        key={`${entry.id}_b_${i}`}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5E1D8] dark:border-[#2C2428] flex items-center justify-between gap-2"
                      >
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                          بسكول: {b.clientName}
                        </span>
                        <strong className="font-mono-tabular text-[#066945] dark:text-emerald-300 shrink-0">
                          {formatMoney(b.amount)} ج
                        </strong>
                      </div>
                    ))}
                    {tollItems.map((t, i) => (
                      <div
                        key={`${entry.id}_t_${i}`}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5E1D8] dark:border-[#2C2428] flex items-center justify-between gap-2"
                      >
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                          {t.label ? `كارتات: ${t.label}` : 'كارتات طريق'}
                        </span>
                        <strong className="font-mono-tabular text-sky-700 dark:text-sky-300 shrink-0">
                          {formatMoney(t.amount)} ج
                        </strong>
                      </div>
                    ))}
                  </div>

                  {entry.notes && entry.notes.trim() && (
                    <p className="text-xs font-semibold text-[#5E554F] dark:text-[#C8C0B8]">
                      ملاحظات: {entry.notes.trim()}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {allProofs.map((p, idx) => (
                        <button
                          key={`${entry.id}_p_${idx}`}
                          type="button"
                          onClick={() => setLightboxImg(p.url)}
                          className="w-11 h-11 rounded-xl overflow-hidden border border-[#DFDAD0] shrink-0"
                          title={p.title}
                        >
                          <img
                            src={p.url}
                            alt={p.title}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                      <span className="text-[11px] text-[#7A6F67] dark:text-[#A89E96] font-mono-tabular">
                        {formatTimestamp(entry.createdAt)} · كان معه{' '}
                        {formatMoney(entry.balanceBefore)} ج
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => shareEntry(entry)}
                        className="px-3.5 py-2 text-xs font-bold text-white bg-[#066945] hover:bg-[#055739] rounded-xl inline-flex items-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>مشاركة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            confirm(
                              `حذف هذه العملية وإرجاع مبلغ ${formatMoney(
                                entry.totalDeducted
                              )} جنيه إلى رصيد العهدة؟`
                            )
                          ) {
                            onDeleteEntry(entry.id);
                          }
                        }}
                        aria-label="حذف وإرجاع الرصيد"
                        className="p-2 text-xs text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-xl"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Synced Custody Settlements from Google Sheets */}
      {sheetCustodySettlements.length > 0 && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5E1D8] dark:border-[#2C2428] rounded-3xl p-4 sm:p-6 shadow-xs space-y-3">
          <div className="pb-2 border-b border-[#EFEAE3] dark:border-[#2C2428]">
            <h3 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              سجل العهدة المحفوظ ({sheetCustodySettlements.length})
            </h3>
          </div>

          <div className="space-y-3">
            {sheetCustodySettlements.map((s) => (
              <article
                key={s.id}
                className="p-3 sm:p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1B1719] border border-[#E7E2D8] dark:border-[#32292D] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {s.repName}
                    </span>
                    <span className="block text-xs font-mono-tabular font-bold text-[#066945] dark:text-emerald-400">
                      {s.date}
                    </span>
                  </div>

                  <div className="text-end">
                    <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#A89E96]">
                      الرصيد المتبقي
                    </span>
                    <strong className="text-base font-mono-tabular font-extrabold text-[#066945] dark:text-emerald-400">
                      {formatMoney(s.remaining)} ج
                    </strong>
                  </div>
                </div>

                {Array.isArray(s.expenses) && s.expenses.length > 0 && (
                  <div className="space-y-1.5">
                    {s.expenses.map((exp, idx) => (
                      <div
                        key={`${s.id}_e_${idx}`}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5E1D8] dark:border-[#2C2428] flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
                          {exp.type === 'cards' ? 'كارتات' : 'بسكول'} — {exp.name}:{' '}
                          <strong className="font-mono-tabular text-[#066945] dark:text-emerald-300">
                            {formatMoney(exp.amount)} ج
                          </strong>
                        </span>
                        {Array.isArray(exp.proofImages) && exp.proofImages.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            {exp.proofImages.map((img, iIdx) =>
                              img.url ? (
                                <a
                                  key={`${s.id}_img_${idx}_${iIdx}`}
                                  href={img.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-[#ECFDF5] dark:bg-emerald-950/40 text-[#066945] dark:text-emerald-300 font-extrabold text-[11px]"
                                >
                                  صورة {iIdx + 1}
                                </a>
                              ) : null
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Proof Image Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
          onClick={() => setLightboxImg(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-[#161214] rounded-2xl p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImg}
              alt="صورة إثبات"
              className="w-full max-h-[78vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}

      {/* Multi-App Share Modal */}
      <ShareAppModal
        payload={shareModalPayload}
        onClose={() => setShareModalPayload(null)}
        onToast={onToast}
      />
    </div>
  );
}
