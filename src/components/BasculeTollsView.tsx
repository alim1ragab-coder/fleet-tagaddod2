import {useMemo, useState} from 'react';
import {
  Calendar,
  Coins,
  RefreshCw,
  Scale,
  Share2,
  Ticket,
  Trash2,
  UserPlus,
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
import {BasculeTollIcon} from './FleetIcons';
import {
  CompactPhotoPicker,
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

const BASCULE_BANNER_IMG =
  '/src/assets/images/telecom_bascule_card_1796847735290.jpg';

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
      lines.push(`بسكول العميل ${name} : ${formatMoney(item.amount)} جنيه`);
    }
  });

  tollItems.forEach((item) => {
    if (item.amount > 0) {
      const label = item.label.trim();
      lines.push(
        label
          ? `كارتات العميل ${label} : ${formatMoney(item.amount)} جنيه`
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
  repName,
  savedClients,
  ledger,
  sheetCustodySettlements = [],
  onSetFixedCustody,
  onTopUpCustody,
  onAddEntry,
  onDeleteEntry,
  onToast,
}: BasculeTollsViewProps) {
  const [date, setDate] = useState(getTodayDateString);
  // Open with 1 Bascule row AND 1 Toll row ready to fill immediately
  const [basculeRows, setBasculeRows] = useState<DraftBasculeRow[]>(() => [
    createEmptyBasculeRow(),
  ]);
  const [tollRows, setTollRows] = useState<DraftTollRow[]>(() => [
    createEmptyTollRow(),
  ]);

  const [custodyEditOpen, setCustodyEditOpen] = useState(
    ledger.fixedCustody === 0 && ledger.currentBalance === 0
  );
  const [custodyAmountInput, setCustodyAmountInput] = useState(
    ledger.fixedCustody > 0 ? String(ledger.fixedCustody) : ''
  );

  const [bannerErr, setBannerErr] = useState(false);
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

  const latestLocalEntry = ledger.entries[0] || null;
  const latestSheetPayment =
    !latestLocalEntry
      ? sheetCustodySettlements.find(
          (s) => Array.isArray(s.expenses) && s.expenses.length > 0
        ) || sheetCustodySettlements[0] || null
      : null;

  const handleCustodySave = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(custodyAmountInput);
    if (!Number.isFinite(val) || val < 0) {
      onToast('أدخل مبلغاً صحيحاً.', 'warning');
      return;
    }
    onSetFixedCustody(val);
    onToast(
      `تم تعديل المبلغ اللي معاك إلى ${formatMoney(val)} جنيه.`,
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

    // Keep only rows where the user entered something; untouched default empty row is ignored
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
        onToast('اكتب اسم العميل في بند البسكول.', 'warning');
        return null;
      }
      if ((Number(row.amountStr) || 0) <= 0) {
        onToast(`أدخل مبلغ البسكول للعميل ${row.clientName.trim()}.`, 'warning');
        return null;
      }
      if (row.proofs.length === 0) {
        onToast(
          `يجب رفع صورة إثبات واحدة على الأقل لبسكول العميل ${row.clientName.trim()} قبل المشاركة.`,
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
          `يجب رفع صورة إثبات واحدة على الأقل لبند الكارتات ${row.label.trim() || i + 1} قبل المشاركة.`,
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
      notes: '',
      basculeProofDataUrl: basculeItems.find((b) => b.proofDataUrl)?.proofDataUrl || '',
      basculeProofName: basculeItems.find((b) => b.proofDataUrl)?.proofName || '',
      tollProofDataUrl: tollItems.find((t) => t.proofDataUrl)?.proofDataUrl || '',
      tollProofName: tollItems.find((t) => t.proofDataUrl)?.proofName || '',
      createdAt: new Date().toISOString(),
    };
  };

  const resetFormAfterSave = () => {
    setBasculeRows([createEmptyBasculeRow()]);
    setTollRows([createEmptyTollRow()]);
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
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Main Form & Custody Section */}
      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        {/* Banner */}
        <div className="relative h-32 sm:h-36 bg-[#241319] overflow-hidden">
          {!bannerErr && (
            <img
              src={BASCULE_BANNER_IMG}
              alt="مصاريف البسكول والكارتات"
              referrerPolicy="no-referrer"
              onError={() => setBannerErr(true)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1E0810] via-[#1E0810]/65 to-transparent flex items-end p-5 sm:p-6">
            <div className="flex items-center gap-3 text-white">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#6b102e] to-[#9b1640] border border-amber-300/40 flex items-center justify-center text-amber-300 shrink-0 shadow-md">
                <BasculeTollIcon className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-white">
                  مصاريف البسكول والكارتات
                </h2>
                <p className="text-xs text-white/85">
                  متابعة العهدة · تسجيل البسكول والكارتات بصور الإثبات · الحفظ والمشاركة
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-2.5 sm:p-5 space-y-4 bg-[#EDF2F7] dark:bg-[#0D0A0B]">
          {/* Persistent Balance Card (Simple Naming + Compact Inline Edit) */}
          <div className="rounded-2xl bg-gradient-to-bl from-[#4E0B22] via-[#340817] to-[#1D050D] text-white p-3 sm:p-5 space-y-3 shadow-sm border-2 border-[#881337]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-300/35 flex items-center justify-center text-amber-300 shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <span className="block text-xs sm:text-sm font-bold text-amber-200">
                    المبلغ اللي معاك {repName ? `— ${repName}` : ''}
                  </span>
                  <strong
                    className={`block text-2xl sm:text-3xl font-extrabold font-mono-tabular mt-0.5 ${
                      currentBalance < 0 ? 'text-red-300' : 'text-amber-300'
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
                className="px-3.5 py-2 text-xs sm:text-sm font-extrabold bg-amber-400 hover:bg-amber-300 text-[#1E1A18] rounded-xl inline-flex items-center gap-1.5 min-h-[42px] shadow-xs"
              >
                <RefreshCw className="w-4 h-4" />
                <span>تعديل المبلغ اللي معاك</span>
              </button>
            </div>

            {custodyEditOpen && (
              <form
                onSubmit={handleCustodySave}
                onKeyDown={handleFormEnterAsNext}
                onFocusCapture={handleFormFocusCapture}
                className="p-2.5 sm:p-3 rounded-xl bg-black/35 border border-white/20 flex flex-wrap items-center gap-2"
              >
                <span className="text-xs font-extrabold text-amber-200 whitespace-nowrap">
                  المبلغ اللي معاك:
                </span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  dir="ltr"
                  required
                  value={custodyAmountInput}
                  onChange={(e) => setCustodyAmountInput(e.target.value)}
                  placeholder="2000"
                  className="w-28 sm:w-32 px-3 py-1.5 min-h-[38px] text-sm font-bold font-mono-tabular bg-white text-[#1E1A18] rounded-lg focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-[#0B1C14] rounded-lg min-h-[38px] whitespace-nowrap shrink-0"
                >
                  حفظ
                </button>
                <button
                  type="button"
                  onClick={() => setCustodyEditOpen(false)}
                  className="px-3 py-1.5 text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-lg min-h-[38px] whitespace-nowrap shrink-0"
                >
                  إلغاء
                </button>
              </form>
            )}
          </div>

          {/* Always-Visible Latest Payment Summary Immediately Below Custody */}
          <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#15181C] border-2 border-sky-600 dark:border-sky-400 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-sky-200 dark:border-sky-800/60">
              <span className="text-base font-extrabold text-sky-900 dark:text-sky-300">
                آخر مبلغ دفعته (بسكول / كارتات)
              </span>
              {(latestLocalEntry || latestSheetPayment) && (
                <span className="text-xs font-mono-tabular font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  التاريخ: {formatShareDate(latestLocalEntry ? latestLocalEntry.date : latestSheetPayment?.date)}
                </span>
              )}
            </div>

            {latestLocalEntry ? (
              (() => {
                const items = getNormalizedItems(latestLocalEntry);
                const paymentRows = [
                  ...items.basculeItems.map((b) => ({
                    kind: 'بسكول',
                    who: b.clientName || 'غير محدد',
                    amount: b.amount,
                    badgeCls: 'text-[#6b102e] dark:text-rose-300',
                  })),
                  ...items.tollItems.map((t) => ({
                    kind: 'كارتات',
                    who: t.label?.trim() || 'كارتات طريق',
                    amount: t.amount,
                    badgeCls: 'text-amber-700 dark:text-amber-300',
                  })),
                ];

                return (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {paymentRows.map((p, idx) => (
                        <div
                          key={`last_pay_${idx}`}
                          className="p-3 rounded-xl bg-[#F4F8FC] dark:bg-[#1B222C] border border-sky-300 dark:border-sky-700/60 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`font-extrabold text-sm ${p.badgeCls}`}>
                              النوع: {p.kind}
                            </span>
                            <strong className="font-mono-tabular text-sm font-extrabold text-[#1E1A18] dark:text-white">
                              كانت بكام: {formatMoney(p.amount)} ج
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[#4B443F] dark:text-[#C8C0B8] font-bold">
                            <span>عند مين: {p.who}</span>
                            <span className="font-mono-tabular">{formatShareDate(latestLocalEntry.date)}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                      <span className="font-mono-tabular font-extrabold text-rose-700 dark:text-rose-400">
                        إجمالي المدفوع: {formatMoney(latestLocalEntry.totalDeducted)} ج · الباقي معاك:{' '}
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {formatMoney(latestLocalEntry.balanceAfter)} ج
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => shareEntry(latestLocalEntry)}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>مشاركة</span>
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : latestSheetPayment ? (
              <div className="space-y-2">
                {Array.isArray(latestSheetPayment.expenses) && latestSheetPayment.expenses.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {latestSheetPayment.expenses.map((exp, idx) => (
                      <div
                        key={`last_sh_${idx}`}
                        className="p-3 rounded-xl bg-[#F4F8FC] dark:bg-[#1B222C] border border-sky-300 dark:border-sky-700/60 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-sm text-[#6b102e] dark:text-amber-300">
                            النوع: {exp.type === 'cards' ? 'كارتات' : 'بسكول'}
                          </span>
                          <strong className="font-mono-tabular text-sm font-extrabold text-[#1E1A18] dark:text-white">
                            كانت بكام: {formatMoney(exp.amount)} ج
                          </strong>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[#4B443F] dark:text-[#C8C0B8] font-bold">
                          <span>عند مين: {exp.name || 'غير محدد'}</span>
                          <span className="font-mono-tabular">{formatShareDate(latestSheetPayment.date)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-[#1E1A18] dark:text-[#F5F2F0]">
                      النوع: تغذية رصيد · كانت بكام: {formatMoney(latestSheetPayment.receivedToday)} ج
                    </span>
                    <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                      المتبقي: {formatMoney(latestSheetPayment.remaining)} ج
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs font-semibold text-[#5E554F] dark:text-[#A89E96] py-1">
                لا يوجد مبلغ مدفوع مسجل بعد — عند تسجيل بسكول أو كارتات سيظهر هنا النوع والتاريخ والمبلغ وعند مين.
              </p>
            )}
          </div>

          {/* Entry Form */}
          <form
            onSubmit={handleSaveAndShare}
            onKeyDown={handleFormEnterAsNext}
            onFocusCapture={handleFormFocusCapture}
            className="space-y-4 sm:space-y-6"
          >
            {/* Step 1: Date */}
            <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#171418] border-2 border-indigo-500 dark:border-indigo-400 shadow-xs">
              <label className="block space-y-2">
                <span className="inline-flex items-center gap-2 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  <Calendar className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>1. التاريخ</span>
                </span>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-indigo-600"
                />
              </label>
            </div>

            {/* Step 2: Bascule Rows Section */}
            <div className="p-2.5 sm:p-5 rounded-2xl bg-[#FDF4F7] dark:bg-[#1F1116] border-2 border-[#881337] dark:border-rose-500 space-y-3 sm:space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#6b102e]/20 dark:border-[#4D1E2F]">
                <h3 className="text-lg font-extrabold text-[#6b102e] dark:text-amber-300 inline-flex items-center gap-2">
                  <Scale className="w-5 h-5 shrink-0" />
                  <span>2. بنود البسكول ({basculeRows.length})</span>
                </h3>
                <span className="text-xs font-bold text-[#6B625C] dark:text-[#BBAAB2]">
                  اختر اسم العميل من الاقتراحات وأدخل المبلغ وصورة الإيصال
                </span>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {basculeRows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="p-2.5 sm:p-4 rounded-2xl bg-white dark:bg-[#141012] border-2 border-[#6b102e]/75 dark:border-rose-400/75 space-y-3 sm:space-y-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-[#6b102e] dark:text-amber-300">
                        بسكول عميل رقم {idx + 1}
                      </span>
                      {basculeRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setBasculeRows((prev) =>
                              prev.filter((r) => r.id !== row.id)
                            )
                          }
                          aria-label="حذف بند العميل"
                          className="px-2.5 py-1.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          اسم العميل
                        </label>
                        <SmartSuggestionInput
                          type="text"
                          fieldKey="bascule:client"
                          value={row.clientName}
                          onChangeValue={(val) =>
                            updateBasculeRow(row.id, {clientName: val})
                          }
                          suggestions={clientSuggestions}
                          suggestionLabel="اختر العميل"
                          placeholder="اضغط لاختيار العميل أو اكتب الاسم"
                          className="w-full px-4 py-3 pe-10 min-h-[48px] text-base font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                        />
                      </div>

                      <label className="block space-y-2">
                        <span className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          مبلغ البسكول (جنيه)
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          dir="ltr"
                          value={row.amountStr}
                          onChange={(e) =>
                            updateBasculeRow(row.id, {amountStr: e.target.value})
                          }
                          placeholder="0"
                          className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                        />
                      </label>
                    </div>

                    {/* Compact Single-Button Photo Picker for Bascule Receipt */}
                    <CompactPhotoPicker
                      label="صورة إيصال البسكول *"
                      photos={row.proofs}
                      onFilesSelected={(files) =>
                        handleRowProofsAppend('bascule', row.id, files)
                      }
                      onRemovePhoto={(photoId) =>
                        removeRowProof('bascule', row.id, photoId)
                      }
                      onPreviewPhoto={setLightboxImg}
                      accent="burgundy"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addBasculeRow}
                className="w-full py-3 px-4 min-h-[46px] text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-2xs"
              >
                <UserPlus className="w-4 h-4 text-amber-300" />
                <span>إضافة بند عميل آخر</span>
              </button>
            </div>

            {/* Step 3: Toll Rows Section */}
            <div className="p-2.5 sm:p-5 rounded-2xl bg-[#FFFBEB] dark:bg-[#1E180E] border-2 border-amber-500 dark:border-amber-400 space-y-3 sm:space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-500/30">
                <h3 className="text-lg font-extrabold text-amber-900 dark:text-amber-300 inline-flex items-center gap-2">
                  <Ticket className="w-5 h-5 shrink-0" />
                  <span>3. بنود الكارتات ({tollRows.length})</span>
                </h3>
                <span className="text-xs font-bold text-[#6B625C] dark:text-[#BBAAB2]">
                  أدخل مبلغ الكارتة وصورتها (واتركه فارغاً لو عندك بسكول فقط)
                </span>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {tollRows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="p-2.5 sm:p-4 rounded-2xl bg-white dark:bg-[#141012] border-2 border-amber-500/80 dark:border-amber-400/75 space-y-3 sm:space-y-4 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-amber-800 dark:text-amber-300">
                        بند كارتات رقم {idx + 1}
                      </span>
                      {tollRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTollRows((prev) =>
                              prev.filter((r) => r.id !== row.id)
                            )
                          }
                          aria-label="حذف بند الكارتات"
                          className="px-2.5 py-1.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block space-y-2">
                        <span className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          مبلغ الكارتات (جنيه)
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          dir="ltr"
                          value={row.amountStr}
                          onChange={(e) =>
                            updateTollRow(row.id, {amountStr: e.target.value})
                          }
                          placeholder="0"
                          className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-600"
                        />
                      </label>

                      <div className="space-y-2">
                        <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          اسم العميل / البوابة (اختياري)
                        </label>
                        <SmartSuggestionInput
                          type="text"
                          fieldKey="bascule:tollLabel"
                          value={row.label}
                          onChangeValue={(val) =>
                            updateTollRow(row.id, {label: val})
                          }
                          suggestions={tollLabelSuggestions}
                          suggestionLabel="العميل أو البوابة"
                          placeholder="مثال: بوابة الإسكندرية / محمد سعيد"
                          className="w-full px-4 py-3 pe-10 min-h-[48px] text-base font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-600"
                        />
                      </div>
                    </div>

                    {/* Compact Single-Button Photo Picker for Toll Receipt */}
                    <CompactPhotoPicker
                      label="صورة إيصال الكارتة *"
                      photos={row.proofs}
                      onFilesSelected={(files) =>
                        handleRowProofsAppend('toll', row.id, files)
                      }
                      onRemovePhoto={(photoId) =>
                        removeRowProof('toll', row.id, photoId)
                      }
                      onPreviewPhoto={setLightboxImg}
                      accent="amber"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addTollRow}
                className="w-full py-3 px-4 min-h-[46px] text-sm font-extrabold text-[#1E1A18] bg-amber-400 hover:bg-amber-300 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-2xs"
              >
                <Ticket className="w-4 h-4" />
                <span>إضافة بند كارتات آخر</span>
              </button>
            </div>

            {/* Live Balance Deduction Summary Box */}
            <div className="p-2.5 sm:p-4 rounded-2xl bg-white dark:bg-[#141918] border-2 border-emerald-600 dark:border-emerald-400 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 text-center shadow-xs">
              <div className="p-2.5 rounded-xl bg-[#F4F8F6] dark:bg-black/25 border border-emerald-200 dark:border-emerald-800/60">
                <span className="block text-xs font-extrabold text-[#5E554F] dark:text-[#C4B5AE]">
                  معاك حالياً
                </span>
                <strong className="block text-lg font-extrabold font-mono-tabular text-[#1E1A18] dark:text-white mt-0.5">
                  {formatMoney(currentBalance)} ج
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F4F8F6] dark:bg-black/25 border border-emerald-200 dark:border-emerald-800/60">
                <span className="block text-xs font-extrabold text-[#5E554F] dark:text-[#C4B5AE]">
                  سيخصم بسكول
                </span>
                <strong className="block text-lg font-extrabold font-mono-tabular text-[#6b102e] dark:text-rose-300 mt-0.5">
                  - {formatMoney(basculeVal)} ج
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F4F8F6] dark:bg-black/25 border border-emerald-200 dark:border-emerald-800/60">
                <span className="block text-xs font-extrabold text-[#5E554F] dark:text-[#C4B5AE]">
                  سيخصم كارتات
                </span>
                <strong className="block text-lg font-extrabold font-mono-tabular text-[#6b102e] dark:text-rose-300 mt-0.5">
                  - {formatMoney(tollVal)} ج
                </strong>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F4F8F6] dark:bg-black/25 border border-emerald-200 dark:border-emerald-800/60">
                <span className="block text-xs font-extrabold text-[#5E554F] dark:text-[#C4B5AE]">
                  الباقي بعد الخصم
                </span>
                <strong
                  className={`block text-lg font-extrabold font-mono-tabular mt-0.5 ${
                    projectedRemaining < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatMoney(projectedRemaining)} ج
                </strong>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-1">
              <button
                type="submit"
                className="w-full py-4 px-5 min-h-[52px] text-base font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Share2 className="w-5 h-5" />
                <span>حفظ ومشاركة</span>
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Saved Entries Ledger (Structured Cards) */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-indigo-500/80 dark:border-indigo-400/70 rounded-2xl p-2.5 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-200 dark:border-indigo-800/50">
          <h3 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">
            <Coins className="w-5 h-5 text-[#6b102e] dark:text-amber-400" />
            <span>سجل مصاريف البسكول والكارتات ({ledger.entries.length})</span>
          </h3>
          <span className="text-sm font-extrabold text-[#6b102e] dark:text-amber-400 font-mono-tabular">
            المتبقي الآن: {formatMoney(currentBalance)} جنيه
          </span>
        </div>

        {ledger.entries.length === 0 ? (
          <p className="text-sm text-[#6B625C] dark:text-[#A89E96] py-6 text-center bg-white/70 dark:bg-[#161214] rounded-xl">
            لا توجد حركات مسجلة بعد. أدخل بنود البسكول أو الكارتات واضغط حفظ ومشاركة.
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
                  className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#161214] border-2 border-indigo-400/75 dark:border-indigo-500/60 space-y-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-mono-tabular font-extrabold text-[#6b102e] dark:text-amber-400">
                        {entry.date}
                      </span>
                      <span className="text-[#857A72]">·</span>
                      <span className="font-extrabold text-rose-700 dark:text-rose-400 font-mono-tabular">
                        إجمالي الخصم: {formatMoney(entry.totalDeducted)} ج
                      </span>
                    </div>
                    <span className="px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-extrabold text-xs font-mono-tabular">
                      الباقي بعد العملية: {formatMoney(entry.balanceAfter)} ج
                    </span>
                  </div>

                  {/* Clean itemized breakdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {basculeItems.map((b, i) => (
                      <div
                        key={`${entry.id}_b_${i}`}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between gap-2"
                      >
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                          بسكول: {b.clientName}
                        </span>
                        <strong className="font-mono-tabular text-[#6b102e] dark:text-amber-300 shrink-0">
                          {formatMoney(b.amount)} ج
                        </strong>
                      </div>
                    ))}
                    {tollItems.map((t, i) => (
                      <div
                        key={`${entry.id}_t_${i}`}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between gap-2"
                      >
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                          {t.label ? `كارتات: ${t.label}` : 'كارتات طريق'}
                        </span>
                        <strong className="font-mono-tabular text-amber-700 dark:text-amber-300 shrink-0">
                          {formatMoney(t.amount)} ج
                        </strong>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {allProofs.map((p, idx) => (
                        <button
                          key={`${entry.id}_p_${idx}`}
                          type="button"
                          onClick={() => setLightboxImg(p.url)}
                          className="w-12 h-12 rounded-xl overflow-hidden border border-[#DDD4CA] shrink-0"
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
                        className="px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl inline-flex items-center gap-1.5 min-h-[38px]"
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
                        className="p-2 text-xs text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-xl min-h-[38px]"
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

      {/* Synced Custody Settlements from Google Sheets — Structured Cards */}
      {sheetCustodySettlements.length > 0 && (
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-teal-600/80 dark:border-teal-400/70 rounded-2xl p-2.5 sm:p-5 space-y-3 sm:space-y-4">
          <div className="pb-3 border-b border-teal-300/60 dark:border-teal-800/50">
            <h3 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              سجل العهدة المحفوظ ({sheetCustodySettlements.length})
            </h3>
            <p className="text-xs text-[#6B625C] dark:text-[#A89E96] mt-0.5">
              حركات البسكول والكارتات وتغذية العهدة المتزامنة
            </p>
          </div>

          <div className="space-y-3">
            {sheetCustodySettlements.map((s) => (
              <article
                key={s.id}
                className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#161214] border-2 border-teal-500/75 dark:border-teal-500/60 space-y-3 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="block text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {s.repName}
                    </span>
                    <span className="block text-xs font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                      {s.date}
                    </span>
                  </div>

                  <div className="text-end">
                    <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#A89E96]">
                      الرصيد المتبقي
                    </span>
                    <strong className="text-base font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(s.remaining)} ج
                    </strong>
                  </div>
                </div>

                {(s.receivedToday > 0 || s.spent > 0) && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between">
                      <span className="text-[#6B625C] dark:text-[#A89E96] font-bold">
                        تغذية
                      </span>
                      <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                        {s.receivedToday > 0 ? `+ ${formatMoney(s.receivedToday)} ج` : '—'}
                      </strong>
                    </div>
                    <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between">
                      <span className="text-[#6B625C] dark:text-[#A89E96] font-bold">
                        منصرف
                      </span>
                      <strong className="font-mono-tabular text-rose-700 dark:text-rose-400">
                        {s.spent > 0 ? `- ${formatMoney(s.spent)} ج` : '—'}
                      </strong>
                    </div>
                  </div>
                )}

                {Array.isArray(s.expenses) && s.expenses.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {s.expenses.map((exp, idx) => (
                      <div
                        key={`${s.id}_e_${idx}`}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
                          {exp.type === 'cards' ? 'كارتات' : 'بسكول'} — {exp.name}:{' '}
                          <strong className="font-mono-tabular text-[#6b102e] dark:text-amber-300">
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
                                  className="px-2.5 py-1 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 font-extrabold text-[11px]"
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
