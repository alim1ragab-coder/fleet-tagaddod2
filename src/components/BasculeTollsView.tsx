import {useMemo, useState} from 'react';
import {
  Calendar,
  Camera,
  Coins,
  FileText,
  Image as ImageIcon,
  Plus,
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
import {BasculeTollIcon} from './FleetIcons';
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
  '/src/assets/images/bascule_scale_booth_1796759441520.jpg';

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
  const [basculeRows, setBasculeRows] = useState<DraftBasculeRow[]>([]);
  const [tollRows, setTollRows] = useState<DraftTollRow[]>([]);
  const [notes, setNotes] = useState('');

  const [custodyMode, setCustodyMode] = useState<'none' | 'set' | 'topup'>(
    ledger.fixedCustody === 0 && ledger.currentBalance === 0 ? 'set' : 'none'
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
    const s = new Set([...savedClients.map((c) => c.trim()), ...historyNames]);
    return [...s].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [savedClients, ledger.entries]);

  const totalSpentAllTime = useMemo(
    () =>
      ledger.entries.reduce(
        (sum, item) => sum + Number(item.totalDeducted || 0),
        0
      ),
    [ledger.entries]
  );

  const handleCustodySave = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(custodyAmountInput);
    if (!Number.isFinite(val) || val < 0) {
      onToast('أدخل مبلغ عهدة صحيح.', 'warning');
      return;
    }
    if (custodyMode === 'set') {
      onSetFixedCustody(val);
      onToast(
        `تم تثبيت رصيد العهدة الكامل (${formatMoney(val)} جنيه) وتحديث الرصيد المتاح.`,
        'success'
      );
    } else if (custodyMode === 'topup') {
      if (val <= 0) {
        onToast('أدخل مبلغاً أكبر من صفر للإضافة.', 'warning');
        return;
      }
      onTopUpCustody(val);
      onToast(
        `تمت إضافة ${formatMoney(val)} جنيه إلى رصيدك الحالي.`,
        'success'
      );
    }
    setCustodyMode('none');
  };

  const addBasculeRow = () => {
    setBasculeRows((prev) => [
      ...prev,
      {
        id: `br_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        clientName: '',
        amountStr: '',
        proofs: [],
      },
    ]);
  };

  const addTollRow = () => {
    setTollRows((prev) => [
      ...prev,
      {
        id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: '',
        amountStr: '',
        proofs: [],
      },
    ]);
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
    if (basculeRows.length === 0 && tollRows.length === 0) {
      onToast('أضف بند عميل (بسكول) أو بند كارتات أولاً.', 'warning');
      return null;
    }

    for (let i = 0; i < basculeRows.length; i++) {
      const row = basculeRows[i];
      if (!row.clientName.trim()) {
        onToast('اكتب اسم العميل في جميع بنود البسكول المضافة.', 'warning');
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

    for (let i = 0; i < tollRows.length; i++) {
      const row = tollRows[i];
      if ((Number(row.amountStr) || 0) <= 0) {
        onToast('أدخل مبلغ الكارتات في جميع بنود الكارتات المضافة.', 'warning');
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

    const basculeItems: BasculeClientItem[] = basculeRows.map((r) => ({
      id: r.id,
      clientName: r.clientName.trim(),
      amount: Math.max(0, Number(r.amountStr) || 0),
      proofDataUrl: r.proofs[0]?.dataUrl || '',
      proofName: r.proofs[0]?.name || 'bascule.jpg',
      proofs: r.proofs,
    }));

    const tollItems: TollExpenseItem[] = tollRows.map((r) => ({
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
    setBasculeRows([]);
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
      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e] dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        {/* Banner */}
        <div className="relative h-36 sm:h-40 bg-[#241319] overflow-hidden">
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
                <h2 className="text-lg sm:text-xl font-extrabold text-white">
                  مصاريف البسكول والكارتات
                </h2>
                <p className="text-xs text-white/80">
                  إضافة عملاء وبنود كارتات · رفع أي عدد من صور الإثبات · حفظ المتبقي والمشاركة لأي تطبيق
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-7 space-y-6">
          {/* Persistent Custody Balance Card */}
          <div className="rounded-2xl bg-gradient-to-bl from-[#4E0B22] via-[#340817] to-[#1D050D] text-white p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <Wallet className="w-4 h-4" />
                <span>
                  رصيد عهدة البسكول والكارتات {repName ? `— ${repName}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustodyMode((m) => (m === 'set' ? 'none' : 'set'));
                    setCustodyAmountInput(
                      ledger.fixedCustody > 0 ? String(ledger.fixedCustody) : ''
                    );
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-bold bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3 text-amber-300" />
                  <span>تعديل العهدة الثابتة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustodyMode((m) => (m === 'topup' ? 'none' : 'topup'));
                    setCustodyAmountInput('');
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-bold bg-amber-400 text-[#1E1A18] hover:bg-amber-300 rounded-lg inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>إضافة رصيد</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-white/10 border border-white/10">
                <span className="block text-[11px] text-white/75">
                  رصيد العهدة الثابت الكامل
                </span>
                <strong className="block text-lg sm:text-xl font-extrabold font-mono-tabular text-white mt-0.5">
                  {formatMoney(ledger.fixedCustody)} جنيه
                </strong>
              </div>

              <div className="p-3 rounded-xl bg-amber-400/15 border border-amber-300/40">
                <span className="block text-[11px] text-amber-200 font-bold">
                  معاك حالياً (الباقي المحفوظ)
                </span>
                <strong
                  className={`block text-lg sm:text-xl font-extrabold font-mono-tabular mt-0.5 ${
                    currentBalance < 0 ? 'text-red-300' : 'text-amber-300'
                  }`}
                >
                  {formatMoney(currentBalance)} جنيه
                </strong>
              </div>

              <div className="p-3 rounded-xl bg-white/10 border border-white/10">
                <span className="block text-[11px] text-white/75">
                  إجمالي المنصرف المسجل
                </span>
                <strong className="block text-lg sm:text-xl font-extrabold font-mono-tabular text-emerald-300 mt-0.5">
                  {formatMoney(totalSpentAllTime)} جنيه
                </strong>
              </div>
            </div>

            {custodyMode !== 'none' && (
              <form
                onSubmit={handleCustodySave}
                className="p-3.5 rounded-xl bg-black/30 border border-white/15 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
              >
                <label className="flex-1 space-y-1 text-xs font-bold">
                  <span className="text-amber-200">
                    {custodyMode === 'set'
                      ? 'أدخل مبلغ العهدة الكامل الثابت (جنيه)'
                      : 'أدخل المبلغ المضاف للرصيد الحالي (جنيه)'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    dir="ltr"
                    required
                    value={custodyAmountInput}
                    onChange={(e) => setCustodyAmountInput(e.target.value)}
                    placeholder={custodyMode === 'set' ? 'مثال: 2000' : 'مثال: 500'}
                    className="w-full px-3.5 py-2 text-sm font-bold font-mono-tabular bg-white text-[#1E1A18] rounded-xl focus:outline-none"
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-[#0B1C14] rounded-xl"
                  >
                    {custodyMode === 'set' ? 'تثبيت العهدة' : 'إضافة للرصيد'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustodyMode('none')}
                    className="px-3 py-2 text-xs font-bold bg-white/10 hover:bg-white/20 text-white rounded-xl"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Entry Form */}
          <form onSubmit={handleSaveAndShare} className="space-y-5">
            {/* Date Field */}
            <label className="block space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                <span>التاريخ</span>
              </span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </label>

            <datalist id="basculeClientsList">
              {clientSuggestions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>

            {/* Dynamic Client Bascule Rows */}
            {basculeRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#6b102e] dark:text-amber-400 inline-flex items-center gap-1.5">
                    <Scale className="w-4 h-4" />
                    <span>بنود بسكول العملاء ({basculeRows.length})</span>
                  </span>
                </div>

                {basculeRows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#6b102e] dark:text-amber-300">
                        عميل رقم {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBasculeRows((prev) =>
                            prev.filter((r) => r.id !== row.id)
                          )
                        }
                        aria-label="حذف بند العميل"
                        className="p-1.5 text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                        <span>اسم العميل</span>
                        <input
                          type="text"
                          required
                          list="basculeClientsList"
                          value={row.clientName}
                          onChange={(e) =>
                            updateBasculeRow(row.id, {clientName: e.target.value})
                          }
                          placeholder="مثال: محمد سعيد"
                          className="w-full px-3.5 py-2.5 text-sm font-semibold bg-white dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                        />
                      </label>

                      <label className="space-y-1 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                        <span>مبلغ البسكول (جنيه)</span>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          dir="ltr"
                          value={row.amountStr}
                          onChange={(e) =>
                            updateBasculeRow(row.id, {amountStr: e.target.value})
                          }
                          placeholder="0"
                          className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular bg-white dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                        />
                      </label>
                    </div>

                    {/* Multi-Photo Upload for this Client Bascule */}
                    <div className="p-3 rounded-xl bg-white dark:bg-[#141012] border border-dashed border-[#CFC4B8] dark:border-[#3E3338] space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 flex items-center justify-center shrink-0">
                            <Camera className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
                              {row.proofs.length > 0
                                ? `صور إثبات البسكول (${row.proofs.length} مرفقة)`
                                : 'إرفاق صور إثبات البسكول * (إجباري)'}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <label className="cursor-pointer px-2.5 py-1.5 text-[11px] font-extrabold bg-[#6b102e] hover:bg-[#881337] text-white rounded-lg inline-flex items-center gap-1 min-h-[34px]">
                            <Camera className="w-3.5 h-3.5" />
                            <span>التقاط صورة</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={async (e) => {
                                const files = e.target.files;
                                await handleRowProofsAppend('bascule', row.id, files);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                          <label className="cursor-pointer px-2.5 py-1.5 text-[11px] font-extrabold bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/25 dark:border-[#881337] rounded-lg inline-flex items-center gap-1 min-h-[34px]">
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>من المعرض</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={async (e) => {
                                const files = e.target.files;
                                await handleRowProofsAppend('bascule', row.id, files);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>

                      {row.proofs.length > 0 && (
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          {row.proofs.map((photo, pIdx) => (
                            <div key={photo.id} className="relative shrink-0">
                              <img
                                src={photo.dataUrl}
                                alt={`إثبات البسكول ${pIdx + 1}`}
                                onClick={() => setLightboxImg(photo.dataUrl)}
                                className="w-16 h-16 rounded-xl object-cover border border-[#DDD4CA] cursor-zoom-in"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  removeRowProof('bascule', row.id, photo.id)
                                }
                                aria-label="إزالة الصورة"
                                className="absolute -top-1.5 -end-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Dynamic Toll Rows */}
            {tollRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
                    <Ticket className="w-4 h-4" />
                    <span>بنود الكارتات ({tollRows.length})</span>
                  </span>
                </div>

                {tollRows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                        بند كارتات {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTollRows((prev) =>
                            prev.filter((r) => r.id !== row.id)
                          )
                        }
                        aria-label="حذف بند الكارتات"
                        className="p-1.5 text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                        <span>مبلغ الكارتات (جنيه)</span>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          dir="ltr"
                          value={row.amountStr}
                          onChange={(e) =>
                            updateTollRow(row.id, {amountStr: e.target.value})
                          }
                          placeholder="0"
                          className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular bg-white dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                        />
                      </label>

                      <label className="space-y-1 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                        <span>اسم العميل / البوابة (اختياري)</span>
                        <input
                          type="text"
                          list="basculeClientsList"
                          value={row.label}
                          onChange={(e) =>
                            updateTollRow(row.id, {label: e.target.value})
                          }
                          placeholder="مثال: محمد سعيد"
                          className="w-full px-3.5 py-2.5 text-sm font-semibold bg-white dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
                        />
                      </label>
                    </div>

                    {/* Multi-Photo Upload for this Toll Row */}
                    <div className="p-3 rounded-xl bg-white dark:bg-[#141012] border border-dashed border-[#CFC4B8] dark:border-[#3E3338] space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 flex items-center justify-center shrink-0">
                            <ImageIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
                              {row.proofs.length > 0
                                ? `صور إثبات الكارتات (${row.proofs.length} مرفقة)`
                                : 'إرفاق صور إثبات الكارتات * (إجباري)'}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <label className="cursor-pointer px-2.5 py-1.5 text-[11px] font-extrabold bg-[#6b102e] hover:bg-[#881337] text-white rounded-lg inline-flex items-center gap-1 min-h-[34px]">
                            <Camera className="w-3.5 h-3.5" />
                            <span>التقاط صورة</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={async (e) => {
                                const files = e.target.files;
                                await handleRowProofsAppend('toll', row.id, files);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                          <label className="cursor-pointer px-2.5 py-1.5 text-[11px] font-extrabold bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border border-amber-300/60 dark:border-amber-800 rounded-lg inline-flex items-center gap-1 min-h-[34px]">
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>من المعرض</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={async (e) => {
                                const files = e.target.files;
                                await handleRowProofsAppend('toll', row.id, files);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>

                      {row.proofs.length > 0 && (
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          {row.proofs.map((photo, pIdx) => (
                            <div key={photo.id} className="relative shrink-0">
                              <img
                                src={photo.dataUrl}
                                alt={`إثبات الكارتات ${pIdx + 1}`}
                                onClick={() => setLightboxImg(photo.dataUrl)}
                                className="w-16 h-16 rounded-xl object-cover border border-[#DDD4CA] cursor-zoom-in"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  removeRowProof('toll', row.id, photo.id)
                                }
                                aria-label="إزالة الصورة"
                                className="absolute -top-1.5 -end-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Dynamic Add Buttons Placed at Bottom of Rows */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={addBasculeRow}
                className="py-3 px-4 text-xs sm:text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                <UserPlus className="w-4 h-4 text-amber-300" />
                <span>
                  {basculeRows.length > 0
                    ? 'إضافة بند عميل آخر'
                    : 'إضافة عميل (بسكول)'}
                </span>
              </button>

              <button
                type="button"
                onClick={addTollRow}
                className="py-3 px-4 text-xs sm:text-sm font-extrabold text-[#1E1A18] bg-amber-400 hover:bg-amber-300 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                <Ticket className="w-4 h-4" />
                <span>
                  {tollRows.length > 0
                    ? 'إضافة بند كارتات آخر'
                    : 'إضافة بند كارتات'}
                </span>
              </button>
            </div>

            {/* Live Balance Deduction Summary Box */}
            <div className="p-4 rounded-2xl bg-[#FDF2F6] dark:bg-[#231018] border border-[#E9C5D2] dark:border-[#4D1E2F] grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div>
                <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#C4B5AE]">
                  معاك حالياً
                </span>
                <strong className="block text-sm sm:text-base font-extrabold font-mono-tabular text-[#1E1A18] dark:text-white mt-0.5">
                  {formatMoney(currentBalance)} ج
                </strong>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#C4B5AE]">
                  سيخصم بسكول
                </span>
                <strong className="block text-sm sm:text-base font-extrabold font-mono-tabular text-[#6b102e] dark:text-rose-300 mt-0.5">
                  - {formatMoney(basculeVal)} ج
                </strong>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#C4B5AE]">
                  سيخصم كارتات
                </span>
                <strong className="block text-sm sm:text-base font-extrabold font-mono-tabular text-[#6b102e] dark:text-rose-300 mt-0.5">
                  - {formatMoney(tollVal)} ج
                </strong>
              </div>
              <div>
                <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#C4B5AE]">
                  الباقي بعد الخصم
                </span>
                <strong
                  className={`block text-sm sm:text-base font-extrabold font-mono-tabular mt-0.5 ${
                    projectedRemaining < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatMoney(projectedRemaining)} ج
                </strong>
              </div>
            </div>

            {/* Optional Notes */}
            <label className="block space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                <span>ملاحظات إضافية (اختياري)</span>
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: خط الدلتا / بسكول عمومي"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </label>

            {/* Single Submit Button: Auto-Save, Deduct & Share */}
            <div className="pt-1">
              <button
                type="submit"
                className="w-full py-3.5 px-5 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Share2 className="w-4 h-4" />
                <span>حفظ ومشاركة</span>
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Saved Entries Ledger */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#6b102e] dark:text-amber-400" />
            <span>سجل مصاريف البسكول والكارتات ({ledger.entries.length})</span>
          </h3>
          <span className="text-xs font-bold text-[#6b102e] dark:text-amber-400 font-mono-tabular">
            المتبقي الآن: {formatMoney(currentBalance)} جنيه
          </span>
        </div>

        {ledger.entries.length === 0 ? (
          <p className="text-xs text-[#6B625C] dark:text-[#A89E96] py-6 text-center">
            لا توجد عمليات بسكول أو كارتات مسجلة بعد. اضبط رصيد العهدة بالأعلى وأضف أول بند.
          </p>
        ) : (
          <div className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
            {ledger.entries.map((entry) => {
              const {basculeItems, tollItems} = getNormalizedItems(entry);
              const allProofs: {url: string; title: string}[] = [];
              basculeItems.forEach((b) => {
                getItemProofs(b).forEach((p, idx) => {
                  allProofs.push({
                    url: p.dataUrl,
                    title: `بسكول ${b.clientName} (${idx + 1})`,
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
                <div
                  key={entry.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 max-w-[140px]">
                      {allProofs.length > 0 ? (
                        allProofs.map((p, idx) => (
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
                        ))
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-center text-[#857A72] shrink-0">
                          <BasculeTollIcon className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                          {entry.date}
                        </span>
                        <span className="text-[#857A72]">·</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold font-mono-tabular">
                          الباقي: {formatMoney(entry.balanceAfter)} ج
                        </span>
                        {allProofs.length > 0 && (
                          <>
                            <span className="text-[#857A72]">·</span>
                            <span className="text-[11px] text-[#6B625C] dark:text-[#A89E96]">
                              {allProofs.length} صور مرفقة
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {basculeItems.map((b, i) => (
                          <span
                            key={`${entry.id}_b_${i}`}
                            className="text-[#3D3631] dark:text-[#D5CCC4]"
                          >
                            بسكول {b.clientName}:{' '}
                            <strong className="font-mono-tabular">
                              {formatMoney(b.amount)} ج
                            </strong>
                          </span>
                        ))}
                        {tollItems.map((t, i) => (
                          <span
                            key={`${entry.id}_t_${i}`}
                            className="text-[#3D3631] dark:text-[#D5CCC4]"
                          >
                            {t.label ? `كارتات (${t.label})` : 'كارتات'}:{' '}
                            <strong className="font-mono-tabular">
                              {formatMoney(t.amount)} ج
                            </strong>
                          </span>
                        ))}
                      </div>

                      {entry.notes && (
                        <p className="text-[11px] text-[#6B625C] dark:text-[#A89E96]">
                          {entry.notes}
                        </p>
                      )}
                      <p className="text-[10px] text-[#857A72] font-mono-tabular">
                        {formatTimestamp(entry.createdAt)} · كان معه{' '}
                        {formatMoney(entry.balanceBefore)} ج
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => shareEntry(entry)}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1.5"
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
                      className="p-2 text-xs text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Synced Custody Settlements from Google Sheets */}
      {sheetCustodySettlements.length > 0 && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                سجل العهدة المحفوظ في Google Sheets ({sheetCustodySettlements.length})
              </h3>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
                آخر حركات البسكول والكارتات وتغذية العهدة المتزامنة سحابياً
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
            {sheetCustodySettlements.map((s) => (
              <div key={s.id} className="py-3 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                      {s.date}
                    </span>
                    <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {s.repName}
                    </span>
                    {s.receivedToday > 0 && (
                      <span className="text-emerald-700 dark:text-emerald-400 font-bold font-mono-tabular">
                        + تغذية {formatMoney(s.receivedToday)} ج
                      </span>
                    )}
                    {s.spent > 0 && (
                      <span className="text-rose-700 dark:text-rose-400 font-bold font-mono-tabular">
                        - منصرف {formatMoney(s.spent)} ج
                      </span>
                    )}
                  </div>
                  <span className="font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400">
                    المتبقي: {formatMoney(s.remaining)} ج
                  </span>
                </div>

                {Array.isArray(s.expenses) && s.expenses.length > 0 && (
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#5E554F] dark:text-[#B5ABA3]">
                    {s.expenses.map((exp, idx) => (
                      <span
                        key={`${s.id}_e_${idx}`}
                        className="px-2 py-1 rounded-lg bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] inline-flex items-center gap-1.5"
                      >
                        <span>
                          {exp.type === 'cards' ? 'كارتات' : 'بسكول'} {exp.name}:{' '}
                          <strong className="font-mono-tabular">{formatMoney(exp.amount)} ج</strong>
                        </span>
                        {Array.isArray(exp.proofImages) &&
                          exp.proofImages.map((img, iIdx) =>
                            img.url ? (
                              <a
                                key={`${s.id}_img_${idx}_${iIdx}`}
                                href={img.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[#6b102e] dark:text-amber-300 underline font-bold"
                              >
                                صورة {iIdx + 1}
                              </a>
                            ) : null
                          )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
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
