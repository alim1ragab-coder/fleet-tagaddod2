import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera,
  Image as ImageIcon,
  Loader2,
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
import {useThumbnailSrc} from '../utils/imageThumbs';
import {usePhotoImageSrc} from '../utils/imageSource';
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
import {formatDateDMY} from '../utils/arabicNormalize';
import {ConfirmModal, ConfirmModalConfig} from './ConfirmModal';
import {DateInputDMY} from './DateInputDMY';
import {
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';
import {ShareAppModal} from './ShareAppModal';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';

interface BasculeTollsViewProps {
  repName: string;
  savedClients: string[];
  ledger: BasculeTollLedger;
  sheetCustodySettlements?: Settlement[];
  onSetFixedCustody: (amount: number) => void;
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

const BASCULE_DRAFT_STORAGE_KEY = 'tagaddod_bascule_draft_v1';

interface BasculeDraftState {
  date: string;
  basculeRows: DraftBasculeRow[];
  tollRows: DraftTollRow[];
  notes: string;
}

function sanitizeProofs(raw: unknown): ProofPhotoItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p: any) => p && typeof p.dataUrl === 'string')
    .map((p: any, idx: number) => ({
      id: typeof p.id === 'string' && p.id ? p.id : `ph_${Date.now()}_${idx}`,
      dataUrl: p.dataUrl,
      name: typeof p.name === 'string' && p.name ? p.name : 'proof.jpg',
    }));
}

function loadBasculeDraft(): BasculeDraftState {
  const defaults: BasculeDraftState = {
    date: getTodayDateString(),
    basculeRows: [createEmptyBasculeRow()],
    tollRows: [],
    notes: '',
  };
  try {
    const raw = localStorage.getItem(BASCULE_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const bRows: DraftBasculeRow[] = Array.isArray(parsed.basculeRows)
      ? parsed.basculeRows
          .filter((r: any) => r && typeof r === 'object')
          .map((r: any, idx: number) => ({
            id: typeof r.id === 'string' && r.id ? r.id : `br_${Date.now()}_${idx}`,
            clientName: typeof r.clientName === 'string' ? r.clientName : '',
            amountStr: typeof r.amountStr === 'string' ? r.amountStr : '',
            proofs: sanitizeProofs(r.proofs),
          }))
      : [];
    const tRows: DraftTollRow[] = Array.isArray(parsed.tollRows)
      ? parsed.tollRows
          .filter((r: any) => r && typeof r === 'object')
          .map((r: any, idx: number) => ({
            id: typeof r.id === 'string' && r.id ? r.id : `tr_${Date.now()}_${idx}`,
            label: typeof r.label === 'string' ? r.label : '',
            amountStr: typeof r.amountStr === 'string' ? r.amountStr : '',
            proofs: sanitizeProofs(r.proofs),
          }))
      : [];
    return {
      date: typeof parsed.date === 'string' && parsed.date ? parsed.date : defaults.date,
      basculeRows: bRows.length > 0 ? bRows : defaults.basculeRows,
      tollRows: tRows,
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
    };
  } catch {
    return defaults;
  }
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

function ProofThumbImage({
  photo,
  alt,
  onOpen,
  onFail,
  className,
}: {
  photo: {dataUrl?: string; imageId?: string; url?: string};
  alt: string;
  onOpen: (src: string) => void;
  onFail: () => void;
  className: string;
}) {
  const full = usePhotoImageSrc(photo);
  const cached = useThumbnailSrc(full, 128, photo.imageId ? 'img:' + photo.imageId : undefined);
  return (
    <img
      src={cached || full}
      alt={alt}
      onClick={() => onOpen(full)}
      onError={onFail}
      loading="lazy"
      decoding="async"
      className={className}
    />
  );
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
  const ltrNum = (v: number) => `\u200E${formatMoney(v)}`;
  const lines = [
    `التاريخ : ${formatShareDate(entry.date)}`,
    `الباقي من اخر اوردر : ${ltrNum(entry.balanceBefore)} جنيه`,
  ];

  basculeItems.forEach((item) => {
    if (item.amount > 0) {
      const name = item.clientName.trim() || 'غير محدد';
      lines.push(`بسكول ${name} : ${ltrNum(item.amount)} جنيه`);
    }
  });

  tollItems.forEach((item) => {
    if (item.amount > 0) {
      const label = item.label.trim();
      lines.push(
        label
          ? `كارتات ${label} : ${ltrNum(item.amount)} جنيه`
          : `كارتات : ${ltrNum(item.amount)} جنيه`
      );
    }
  });

  lines.push(`باقي : ${ltrNum(entry.balanceAfter)} جنيه`);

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
  const [initialDraft] = useState<BasculeDraftState>(loadBasculeDraft);
  const [date, setDate] = useState(initialDraft.date);
  const [basculeRows, setBasculeRows] = useState<DraftBasculeRow[]>(initialDraft.basculeRows);
  const [tollRows, setTollRows] = useState<DraftTollRow[]>(initialDraft.tollRows);
  const [notes, setNotes] = useState(initialDraft.notes);
  const [convertingProofKeys, setConvertingProofKeys] = useState<Record<string, boolean>>({});
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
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
        BASCULE_DRAFT_STORAGE_KEY,
        JSON.stringify({date, basculeRows, tollRows, notes})
      );
    } catch {
      try {
        localStorage.setItem(
          BASCULE_DRAFT_STORAGE_KEY,
          JSON.stringify({
            date,
            basculeRows: basculeRows.map((r) => ({...r, proofs: []})),
            tollRows: tollRows.map((r) => ({...r, proofs: []})),
            notes,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [date, basculeRows, tollRows, notes]);

  const [custodyEditOpen, setCustodyEditOpen] = useState(false);
  const [custodyAmountInput, setCustodyAmountInput] = useState(
    ledger.currentBalance !== 0 ? String(ledger.currentBalance) : ''
  );

  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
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

  const liveSharePreviewText = useMemo(() => {
    const ltrNum = (v: number) => `\u200E${formatMoney(v)}`;
    const lines = [
      `التاريخ : ${formatShareDate(date)}`,
      `الباقي من اخر اوردر : ${ltrNum(currentBalance)} جنيه`,
    ];

    let hasAnyItemLine = false;
    basculeRows.forEach((row) => {
      const amt = Math.max(0, Number(row.amountStr) || 0);
      const name = row.clientName.trim();
      if (amt > 0 || name) {
        hasAnyItemLine = true;
        lines.push(`بسكول ${name || '---'} : ${ltrNum(amt)} جنيه`);
      }
    });

    tollRows.forEach((row) => {
      const amt = Math.max(0, Number(row.amountStr) || 0);
      const label = row.label.trim();
      if (amt > 0 || label) {
        hasAnyItemLine = true;
        lines.push(
          label
            ? `كارتات ${label} : ${ltrNum(amt)} جنيه`
            : `كارتات : ${ltrNum(amt)} جنيه`
        );
      }
    });

    if (!hasAnyItemLine) {
      lines.push('بسكول ... : لم يُدخل مبلغ بعد');
    }

    lines.push(`باقي : ${ltrNum(projectedRemaining)} جنيه`);

    if (notes.trim()) {
      lines.push(`ملاحظات: ${notes.trim()}`);
    }
    return lines.join('\n');
  }, [date, currentBalance, basculeRows, tollRows, projectedRemaining, notes]);

  const clientSuggestions = useMemo(() => {
    const historyNames: string[] = [];
    ledger.entries.forEach((e) => {
      if (e.clientName) historyNames.push(e.clientName.trim());
      e.basculeItems?.forEach((b) => {
        if (b.clientName) historyNames.push(b.clientName.trim());
      });
    });
    sheetCustodySettlements.forEach((s) => {
      (s.expenses || []).forEach((exp) => {
        if (exp.type !== 'cards' && exp.name?.trim()) {
          historyNames.push(exp.name.trim());
        }
      });
    });
    return historyNames;
  }, [ledger.entries, sheetCustodySettlements]);

  const tollLabelSuggestions = useMemo(() => {
    const labels: string[] = [];
    ledger.entries.forEach((e) => {
      e.tollItems?.forEach((t) => {
        if (t.label?.trim()) labels.push(t.label.trim());
      });
    });
    sheetCustodySettlements.forEach((s) => {
      (s.expenses || []).forEach((exp) => {
        if (exp.type === 'cards' && exp.name?.trim()) {
          labels.push(exp.name.trim());
        }
      });
    });
    return labels;
  }, [ledger.entries, sheetCustodySettlements]);

  const visibleLedgerEntries = useMemo(
    () => ledger.entries.slice(0, 20),
    [ledger.entries]
  );

  const visibleCustodySettlements = useMemo(
    () => sheetCustodySettlements.slice(0, 20),
    [sheetCustodySettlements]
  );

  const handleCustodySave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = custodyAmountInput.trim();
    const val = Number(trimmed);
    if (!trimmed || !Number.isFinite(val)) {
      onToast('أدخل مبلغاً صحيحاً.', 'warning');
      return;
    }
    onSetFixedCustody(val);
    onToast(`تم ضبط رصيد العهدة إلى ${formatMoney(val)} جنيه.`, 'success');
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

    const rowKey = `${kind}:${rowId}`;
    const addedPhotos: ProofPhotoItem[] = [];
    for (const file of files) {
      try {
        const processed = await readProofImage(file, {
          allowRawFallback: true,
          onConvertingChange: (converting) => {
            setConvertingProofKeys((prev) => {
              if (Boolean(prev[rowKey]) === converting) return prev;
              const next = {...prev};
              if (converting) {
                next[rowKey] = true;
              } else {
                delete next[rowKey];
              }
              return next;
            });
          },
        });
        if (processed.warning) {
          onToast(processed.warning, 'warning', 5500);
        }
        if (processed.dataUrl) {
          addedPhotos.push({
            id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            dataUrl: processed.dataUrl,
            name: processed.name || file.name || 'proof.jpg',
          });
        }
      } catch (err: any) {
        onToast(
          err?.message || `تعذر قراءة الصورة: ${file.name}`,
          'warning',
          5000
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
      onToast('أدخل بيانات وزنة بسكول أو كارتة واحدة على الأقل.', 'warning');
      return null;
    }

    for (let i = 0; i < activeBasculeRows.length; i++) {
      const row = activeBasculeRows[i];
      if (!row.clientName.trim()) {
        onToast('اكتب اسم العميل / الميزان في خانة البسكول.', 'warning');
        return null;
      }
      if ((Number(row.amountStr) || 0) <= 0) {
        onToast(
          `أدخل مبلغ البسكول للعميل ${row.clientName.trim()}.`,
          'warning'
        );
        return null;
      }
      if (row.proofs.length === 0) {
        onToast(
          `يجب إرفاق صورة إيصال البسكول للعميل ${row.clientName.trim()} قبل الحفظ.`,
          'warning',
          4500
        );
        return null;
      }
    }

    for (let i = 0; i < activeTollRows.length; i++) {
      const row = activeTollRows[i];
      if ((Number(row.amountStr) || 0) <= 0) {
        onToast('أدخل مبلغ الكارتة في خانة الكارتات.', 'warning');
        return null;
      }
      if (row.proofs.length === 0) {
        onToast(
          `يجب إرفاق صورة إيصال الكارتة${row.label.trim() ? ` (${row.label.trim()})` : ''} قبل الحفظ.`,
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
      basculeProofDataUrl:
        basculeItems.find((b) => b.proofDataUrl)?.proofDataUrl || '',
      basculeProofName:
        basculeItems.find((b) => b.proofDataUrl)?.proofName || '',
      tollProofDataUrl:
        tollItems.find((t) => t.proofDataUrl)?.proofDataUrl || '',
      tollProofName: tollItems.find((t) => t.proofDataUrl)?.proofName || '',
      createdAt: new Date().toISOString(),
    };
  };

  const resetFormAfterSave = () => {
    skipNextDraftPersistRef.current = true;
    try {
      localStorage.removeItem(BASCULE_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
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
      onToast('تمت مشاركة تفاصيل البسكول والكارتات بنجاح.', 'success');
    } else if (outcome === 'fallback') {
      setShareModalPayload(payload);
    }
  };

  const handleSaveAndDeduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const entry = buildEntryFromForm();
    if (!entry) return;
    entry.basculeItems?.forEach((b) => {
      if (b.clientName.trim()) {
        recordFieldSuggestion('bascule:client', b.clientName.trim());
      }
    });
    entry.tollItems?.forEach((t) => {
      if (t.label.trim()) {
        recordFieldSuggestion('bascule:tollLabel', t.label.trim());
      }
    });
    onAddEntry(entry);
    onToast(
      `تم الحفظ وخصم ${formatMoney(entry.totalDeducted)} جنيه وتحديث الرصيد إلى ${formatMoney(entry.balanceAfter)} جنيه.`,
      'success'
    );
    resetFormAfterSave();
    await shareEntry(entry);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <ScreenBanner spec={SCREEN_BANNERS.bascule} />

      {/* 1. Top Emerald Custody Balance Card */}
      <section className="rounded-3xl bg-[#066945] dark:bg-[#055437] text-white px-5 py-4 sm:px-6 sm:py-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/12 border border-white/15 flex items-center justify-center text-[#F4B400] shrink-0">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-xs sm:text-sm font-bold text-emerald-100/95">
                رصيد عهدة البسكول والكارتات
              </span>
              <strong
                className={`block text-2xl sm:text-3xl font-extrabold font-mono-tabular mt-0.5 ${
                  currentBalance < 0 ? 'text-red-200' : 'text-white'
                }`}
              >
                <span dir="ltr" className="inline-block">
                  {formatMoney(currentBalance)}
                </span>{' '}
                جنيه
              </strong>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCustodyEditOpen((prev) => !prev);
              setCustodyAmountInput(
                currentBalance !== 0 ? String(currentBalance) : ''
              );
            }}
            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-[#F4B400] hover:bg-[#e5a800] text-[#1E1A18] text-xs sm:text-sm font-extrabold transition-colors shadow-xs whitespace-nowrap shrink-0"
          >
            ضبط العهدة
          </button>
        </div>

        {custodyEditOpen && (
          <form
            onSubmit={handleCustodySave}
            onKeyDown={handleFormEnterAsNext}
            onFocusCapture={handleFormFocusCapture}
            className="p-3 rounded-2xl bg-black/25 border border-white/15 space-y-2.5"
          >
            <p className="text-xs sm:text-xs font-extrabold text-amber-200">
              {currentBalance < 0 ? (
                <>
                  الرصيد الحالي{' '}
                  <span dir="ltr" className="inline-block">
                    {formatMoney(currentBalance)}
                  </span>{' '}
                  جنيه — القيمة المدخلة ستُعتمد كرصيد عهدة جديد مباشرة.
                </>
              ) : (
                'أدخل مبلغ العهدة الجديد ليُعتمد مباشرة بدلاً من الرصيد السابق.'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-3 py-2 min-h-[40px] inline-flex items-center rounded-xl bg-[#F4B400] text-[#1E1A18] text-xs font-extrabold whitespace-nowrap">
                ضبط الرصيد
              </span>

              <input
                type="number"
                step="any"
                dir="ltr"
                required
                value={custodyAmountInput}
                onChange={(e) => setCustodyAmountInput(e.target.value)}
                placeholder="2000"
                className="w-32 sm:w-36 px-3.5 py-2 min-h-[40px] text-sm font-bold font-mono-tabular bg-white dark:bg-[#1C3B40] text-[#1E1A18] dark:text-[#EEF1F6] dark:border dark:border-[#204349] rounded-xl focus:outline-none"
              />

              <button
                type="submit"
                className="px-4 py-2 min-h-[40px] text-xs font-extrabold bg-[#F4B400] hover:bg-[#e5a800] text-[#1E1A18] rounded-xl whitespace-nowrap shrink-0"
              >
                حفظ الرصيد
              </button>
              <button
                type="button"
                onClick={() => setCustodyEditOpen(false)}
                className="px-3.5 py-2 min-h-[40px] text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-xl whitespace-nowrap shrink-0"
              >
                إلغاء
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 2. Main Bascule & Tolls Entry Card */}
      <section className="bg-white dark:bg-[#161214] border-2 border-[#066945]/75 dark:border-emerald-500/60 rounded-3xl overflow-hidden shadow-md">
        <form
          onSubmit={handleSaveAndDeduct}
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          className="p-3 sm:p-5 space-y-5 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
        >
          {/* Card Header + Date Picker */}
          <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#171418] border-2 border-indigo-500 dark:border-indigo-400 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">
              <Scale className="w-6 h-6 text-[#066945] dark:text-emerald-400 shrink-0" />
              <span>تسجيل بسكول وكارتات</span>
            </h2>

            <div className="flex items-center gap-2">
              <label
                htmlFor="basculeDateInput"
                className="text-sm font-extrabold text-indigo-900 dark:text-indigo-200"
              >
                التاريخ:
              </label>
              <div className="w-40 sm:w-44">
                <DateInputDMY
                  id="basculeDateInput"
                  required
                  value={date}
                  onChange={setDate}
                  ariaLabel="تاريخ العملية"
                  className="px-3 py-2 min-h-[44px] rounded-xl border-2 border-indigo-300 dark:border-indigo-700 bg-[#FAF8F5] dark:bg-[#141012] text-sm sm:text-base font-bold font-mono-tabular"
                />
              </div>
            </div>
          </div>

          {/* Bascule Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-base sm:text-lg font-extrabold text-[#066945] dark:text-emerald-400">
                وزنات البسكول
              </span>
            </div>

            <div className="space-y-3.5">
              {basculeRows.map((row, rowIdx) => (
                <div
                  key={row.id}
                  className="p-3 sm:p-4 rounded-2xl bg-emerald-50/70 dark:bg-[#101C17] border-2 border-emerald-600/80 dark:border-emerald-500/75 space-y-3 shadow-xs"
                >
                  {(basculeRows.length > 1) && (
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-emerald-200 dark:border-emerald-800/60">
                      <span className="text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                        وزنة بسكول #{rowIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBasculeRows((prev) =>
                            prev.filter((r) => r.id !== row.id)
                          )
                        }
                        aria-label="حذف وزنة البسكول"
                        className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold text-red-700 bg-red-100 hover:bg-red-200 dark:bg-red-950/60 dark:text-red-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                    {/* Box 1: اسم العميل / الميزان */}
                    <div className="sm:col-span-7 p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#141918] border-2 border-emerald-600 dark:border-emerald-400 space-y-2 shadow-xs">
                      <label
                        htmlFor={`basculeClient_${row.id}`}
                        className="block text-sm sm:text-[17px] font-extrabold text-emerald-900 dark:text-emerald-200"
                      >
                        اسم العميل / الميزان *
                      </label>
                      <SmartSuggestionInput
                        id={`basculeClient_${row.id}`}
                        type="text"
                        fieldKey="bascule:client"
                        value={row.clientName}
                        onChangeValue={(val) =>
                          updateBasculeRow(row.id, {clientName: val})
                        }
                        suggestions={clientSuggestions}
                        suggestionLabel="اختر العميل"
                        inlineDisplay="always"
                        maxInlineChips={4}
                        placeholder="مثال: النخاس / ميزان طنطا"
                        className="w-full px-3.5 py-3 pe-10 min-h-[48px] text-base sm:text-lg font-bold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-emerald-600"
                      />
                    </div>

                    {/* Box 2: المبلغ */}
                    <div className="sm:col-span-5 p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-2 shadow-xs">
                      <label
                        htmlFor={`basculeAmount_${row.id}`}
                        className="block text-sm sm:text-[17px] font-extrabold text-amber-900 dark:text-amber-200"
                      >
                        المبلغ (جنيه) *
                      </label>
                      <input
                        id={`basculeAmount_${row.id}`}
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        dir="ltr"
                        value={row.amountStr}
                        onChange={(e) =>
                          updateBasculeRow(row.id, {amountStr: e.target.value})
                        }
                        placeholder="0.00"
                        className="w-full px-3.5 py-3 min-h-[48px] text-base sm:text-lg font-extrabold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-600"
                      />
                    </div>
                  </div>

                  {/* Box 3: صورة إيصال البسكول (إجباري) */}
                  <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#16141A] border-2 border-violet-600 dark:border-violet-400 space-y-2.5 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm sm:text-[17px] font-extrabold text-violet-900 dark:text-violet-200 inline-flex items-center gap-1.5">
                        <Camera className="w-5 h-5 text-violet-700 dark:text-violet-400 shrink-0" />
                        <span>صورة إيصال البسكول *</span>
                      </span>
                      <span
                        className={`text-xs font-extrabold ${
                          row.proofs.length > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-[#6b102e] dark:text-amber-400'
                        }`}
                      >
                        {row.proofs.length > 0
                          ? `مرفق (${row.proofs.length})`
                          : 'إجباري'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <label className="cursor-pointer px-4 py-2.5 min-h-[44px] rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors shadow-xs">
                        {convertingProofKeys[`bascule:${row.id}`] ? (
                          <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                        ) : (
                          <Camera className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {convertingProofKeys[`bascule:${row.id}`]
                            ? 'جاري تحويل الصورة...'
                            : row.proofs.length > 0
                              ? `إضافة صورة أخرى (${row.proofs.length})`
                              : 'التقاط / إرفاق صورة الإيصال *'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,image/*"
                          multiple
                          onChange={async (e) => {
                            const files = e.target.files;
                            await handleRowProofsAppend('bascule', row.id, files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>

                      {row.proofs.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          {row.proofs.map((photo, idx) => (
                            <div key={photo.id} className="relative shrink-0">
                              {failedThumbIds[photo.id] ? (
                                <div
                                  title={photo.name}
                                  className="w-12 h-12 rounded-xl border-2 border-violet-300 dark:border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 flex flex-col items-center justify-center gap-0.5 text-xs font-extrabold"
                                >
                                  <ImageIcon className="w-4 h-4 shrink-0" />
                                  <span>مرفق</span>
                                </div>
                              ) : (
                                <ProofThumbImage
                                  photo={photo}
                                  alt={`إيصال بسكول ${idx + 1}`}
                                  onOpen={(src) => setLightboxImg(src)}
                                  onFail={() =>
                                    setFailedThumbIds((prev) => ({
                                      ...prev,
                                      [photo.id]: true,
                                    }))
                                  }
                                  className="w-12 h-12 rounded-xl object-cover border-2 border-violet-300 dark:border-violet-600 cursor-zoom-in"
                                />
                              )}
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
                </div>
              ))}
            </div>

            <div className="flex justify-start">
              <button
                type="button"
                onClick={addBasculeRow}
                className="px-3.5 py-2 min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة بسكول</span>
              </button>
            </div>
          </div>

          {/* Road Tolls Section (Optional, 0 rows initially) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-base sm:text-lg font-extrabold text-sky-800 dark:text-sky-300 inline-flex items-center gap-1.5">
                <Ticket className="w-5 h-5 shrink-0" />
                <span>كارتات الطريق (اختياري)</span>
              </span>
            </div>

            {tollRows.length > 0 && (
              <div className="space-y-3.5">
                {tollRows.map((row, rowIdx) => (
                  <div
                    key={row.id}
                    className="p-3 sm:p-4 rounded-2xl bg-sky-50/75 dark:bg-[#111922] border-2 border-sky-600/80 dark:border-sky-400/75 space-y-3 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-sky-200 dark:border-sky-800/60">
                      <span className="text-sm font-extrabold text-sky-900 dark:text-sky-200">
                        كارتة طريق #{rowIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTollRows((prev) =>
                            prev.filter((r) => r.id !== row.id)
                          )
                        }
                        aria-label="حذف الكارتة"
                        className="px-2.5 py-1.5 rounded-xl text-xs font-extrabold text-red-700 bg-red-100 hover:bg-red-200 dark:bg-red-950/60 dark:text-red-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                      {/* Box 1: اسم الكارتة / البوابة */}
                      <div className="sm:col-span-7 p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#13171D] border-2 border-sky-600 dark:border-sky-400 space-y-2 shadow-xs">
                        <label
                          htmlFor={`tollLabel_${row.id}`}
                          className="block text-sm sm:text-[17px] font-extrabold text-sky-900 dark:text-sky-200"
                        >
                          اسم الكارتة / البوابة
                        </label>
                        <SmartSuggestionInput
                          id={`tollLabel_${row.id}`}
                          type="text"
                          fieldKey="bascule:tollLabel"
                          value={row.label}
                          onChangeValue={(val) =>
                            updateTollRow(row.id, {label: val})
                          }
                          suggestions={tollLabelSuggestions}
                          suggestionLabel="الكارتة أو البوابة"
                          inlineDisplay="always"
                          maxInlineChips={4}
                          placeholder="مثال: كارتة الدائري (اختياري)"
                          className="w-full px-3.5 py-3 pe-10 min-h-[48px] text-base sm:text-lg font-bold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-sky-600"
                        />
                      </div>

                      {/* Box 2: مبلغ الكارتة */}
                      <div className="sm:col-span-5 p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-2 shadow-xs">
                        <label
                          htmlFor={`tollAmount_${row.id}`}
                          className="block text-sm sm:text-[17px] font-extrabold text-amber-900 dark:text-amber-200"
                        >
                          المبلغ (جنيه) *
                        </label>
                        <input
                          id={`tollAmount_${row.id}`}
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          dir="ltr"
                          value={row.amountStr}
                          onChange={(e) =>
                            updateTollRow(row.id, {amountStr: e.target.value})
                          }
                          placeholder="0.00"
                          className="w-full px-3.5 py-3 min-h-[48px] text-base sm:text-lg font-extrabold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-600"
                        />
                      </div>
                    </div>

                    {/* Box 3: صورة إيصال الكارتة (إجباري) */}
                    <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#16141A] border-2 border-violet-600 dark:border-violet-400 space-y-2.5 shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm sm:text-[17px] font-extrabold text-violet-900 dark:text-violet-200 inline-flex items-center gap-1.5">
                          <Camera className="w-5 h-5 text-violet-700 dark:text-violet-400 shrink-0" />
                          <span>صورة إيصال الكارتة *</span>
                        </span>
                        <span
                          className={`text-xs font-extrabold ${
                            row.proofs.length > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#6b102e] dark:text-amber-400'
                          }`}
                        >
                          {row.proofs.length > 0
                            ? `مرفق (${row.proofs.length})`
                            : 'إجباري'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <label className="cursor-pointer px-4 py-2.5 min-h-[44px] rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors shadow-xs">
                          {convertingProofKeys[`toll:${row.id}`] ? (
                            <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                          ) : (
                            <Camera className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            {convertingProofKeys[`toll:${row.id}`]
                              ? 'جاري تحويل الصورة...'
                              : row.proofs.length > 0
                                ? `إضافة صورة أخرى (${row.proofs.length})`
                                : 'التقاط / إرفاق صورة الكارتة *'}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,image/*"
                            multiple
                            onChange={async (e) => {
                              const files = e.target.files;
                              await handleRowProofsAppend('toll', row.id, files);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>

                        {row.proofs.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            {row.proofs.map((photo, idx) => (
                              <div key={photo.id} className="relative shrink-0">
                                {failedThumbIds[photo.id] ? (
                                  <div
                                    title={photo.name}
                                    className="w-12 h-12 rounded-xl border-2 border-violet-300 dark:border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 flex flex-col items-center justify-center gap-0.5 text-xs font-extrabold"
                                  >
                                    <ImageIcon className="w-4 h-4 shrink-0" />
                                    <span>مرفق</span>
                                  </div>
                                ) : (
                                  <ProofThumbImage
                                    photo={photo}
                                    alt={`إيصال كارتة ${idx + 1}`}
                                    onOpen={(src) => setLightboxImg(src)}
                                    onFail={() =>
                                      setFailedThumbIds((prev) => ({
                                        ...prev,
                                        [photo.id]: true,
                                      }))
                                    }
                                    className="w-12 h-12 rounded-xl object-cover border-2 border-violet-300 dark:border-violet-600 cursor-zoom-in"
                                  />
                                )}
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
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-start">
              <button
                type="button"
                onClick={addTollRow}
                className="px-3.5 py-2 min-h-[40px] rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة كارتة</span>
              </button>
            </div>
          </div>

          {/* General Notes Input */}
          <div className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#17161B] border-2 border-teal-600/80 dark:border-teal-400/75 space-y-2 shadow-xs">
            <label
              htmlFor="basculeGeneralNotes"
              className="block text-sm sm:text-[17px] font-extrabold text-teal-900 dark:text-teal-200"
            >
              ملاحظات عامة (اختياري)
            </label>
            <input
              id="basculeGeneralNotes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اكتب أي ملاحظات إضافية هنا..."
              className="w-full px-3.5 py-3 min-h-[48px] text-base sm:text-lg font-bold bg-[#FAF8F5] dark:bg-[#141012] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-teal-600"
            />
          </div>

          {/* Live Message Preview + Save, Deduct & Share Submit Button */}
          <div className="p-3.5 sm:p-5 rounded-2xl bg-gradient-to-l from-[#04452D] to-[#066945] text-white space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-[#F4B400]">
                معاينة الرسالة قبل الحفظ والمشاركة
              </span>
              {totalDeducted > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-xs font-extrabold">
                  <span className="px-2.5 py-1 rounded-lg bg-black/25 border border-white/15">
                    الخصم:{' '}
                    <span dir="ltr" className="font-mono-tabular inline-block">
                      {formatMoney(totalDeducted)}
                    </span>
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg border ${
                      projectedRemaining < 0
                        ? 'bg-rose-900/70 border-rose-300/60 text-rose-100'
                        : 'bg-black/25 border-white/15 text-emerald-100'
                    }`}
                  >
                    الباقي:{' '}
                    <span dir="ltr" className="font-mono-tabular inline-block">
                      {formatMoney(projectedRemaining)}
                    </span>
                  </span>
                </div>
              )}
            </div>

            <pre className="p-3 sm:p-3.5 rounded-xl bg-black/25 border border-white/15 text-xs sm:text-sm font-sans whitespace-pre-wrap leading-relaxed text-white">
              {liveSharePreviewText}
            </pre>

            <button
              type="submit"
              className="btn-primary-app w-full"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>حفظ وخصم ومشاركة</span>
            </button>
          </div>
        </form>
      </section>

      {/* 3. Recorded Custody Ledger Card (Max 20 recent operations) */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            حركات العهدة المسجلة ({visibleLedgerEntries.length})
          </h3>
          {ledger.entries.length > 0 && (
            <span
              className={`text-xs sm:text-sm font-extrabold font-mono-tabular ${
                currentBalance < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-[#066945] dark:text-emerald-400'
              }`}
            >
              المتبقي الآن:{' '}
              <span dir="ltr" className="inline-block">
                {formatMoney(currentBalance)}
              </span>{' '}
              جنيه
            </span>
          )}
        </div>

        {visibleLedgerEntries.length === 0 ? (
          <p className="text-xs sm:text-sm text-[#4F4742] dark:text-[#D0C7BF] py-6 text-center">
            لا توجد مصاريف بسكول أو كارتات مسجلة بعد.
          </p>
        ) : (
          <div className="space-y-3">
            {visibleLedgerEntries.map((entry) => {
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
                  className="p-3.5 sm:p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#EAE2D8] dark:border-[#312A2E] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                      <span className="font-mono-tabular font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                        {entry.date}
                      </span>
                      <span className="text-[#4F4742]">·</span>
                      <span className="font-extrabold text-rose-700 dark:text-rose-400 font-mono-tabular">
                        خصم: {formatMoney(entry.totalDeducted)} جنيه
                      </span>
                    </div>
                    <span
                      className={`text-xs font-extrabold font-mono-tabular ${
                        entry.balanceAfter < 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-[#066945] dark:text-emerald-400'
                      }`}
                    >
                      الباقي:{' '}
                      <span dir="ltr" className="inline-block">
                        {formatMoney(entry.balanceAfter)}
                      </span>{' '}
                      جنيه
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {basculeItems.map((b, i) => (
                      <div
                        key={`${entry.id}_b_${i}`}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between gap-2"
                      >
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                          بسكول: {b.clientName}
                        </span>
                        <strong className="font-mono-tabular text-[#066945] dark:text-emerald-400 shrink-0">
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
                        <strong className="font-mono-tabular text-sky-700 dark:text-sky-400 shrink-0">
                          {formatMoney(t.amount)} ج
                        </strong>
                      </div>
                    ))}
                  </div>

                  {entry.notes && entry.notes.trim() && (
                    <p className="text-xs text-[#3E3834] dark:text-[#C8C0B8]">
                      ملاحظات: {entry.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {allProofs.map((p, idx) => (
                        <button
                          key={`${entry.id}_p_${idx}`}
                          type="button"
                          onClick={() => setLightboxImg(p.url)}
                          className="w-11 h-11 rounded-xl overflow-hidden border border-[#DDD4CA] dark:border-[#3A3035] shrink-0"
                          title={p.title}
                        >
                          <ProofThumbImage
                            photo={{dataUrl: p.url}}
                            alt={p.title}
                            onOpen={(src) => setLightboxImg(src)}
                            onFail={() => {}}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                      <span className="text-xs text-[#4F4742] dark:text-[#D0C7BF] font-mono-tabular">
                        {formatTimestamp(entry.createdAt)} · كان معه{' '}
                        <span dir="ltr" className="inline-block">
                          {formatMoney(entry.balanceBefore)}
                        </span>{' '}
                        ج
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => shareEntry(entry)}
                        className="px-3.5 py-2 text-xs font-extrabold text-white bg-[#066945] hover:bg-[#055739] rounded-xl inline-flex items-center gap-1.5 min-h-[38px]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>مشاركة</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConfirmModal({
                            title: 'تأكيد حذف حركة البسكول والكارتات',
                            message: `هتحذف حركة بتاريخ ${formatDateDMY(entry.date)} بإجمالي مخصوم ${formatMoney(entry.totalDeducted)} جنيه وهيرجع الرصيد للعهدة. متأكد؟`,
                            confirmLabel: 'نعم، احذف الحركة',
                            onConfirm: () => {
                              setConfirmModal(null);
                              onDeleteEntry(entry.id);
                            },
                          });
                        }}
                        aria-label="حذف وإرجاع الرصيد"
                        className="p-2 text-xs text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-xl min-h-[38px] min-w-[38px] flex items-center justify-center"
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

      {/* Synced Custody Settlements (shown only when records exist, max 20) */}
      {visibleCustodySettlements.length > 0 && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-3xl p-4 sm:p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              سجل العهدة المحفوظ ({visibleCustodySettlements.length})
            </h3>
            <p className="text-xs text-[#4F4742] dark:text-[#D0C7BF] mt-0.5">
              حركات البسكول والكارتات وتغذية العهدة المتزامنة (آخر 20 عملية)
            </p>
          </div>

          <div className="space-y-3">
            {visibleCustodySettlements.map((s) => (
              <article
                key={s.id}
                className="p-3.5 sm:p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#EAE2D8] dark:border-[#312A2E] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="block text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {s.repName}
                    </span>
                    <span className="block text-xs font-mono-tabular font-bold text-[#4F4742] dark:text-[#D0C7BF]">
                      {s.date}
                    </span>
                  </div>

                  <div className="text-end">
                    <span className="block text-xs font-bold text-[#4F4742] dark:text-[#D0C7BF]">
                      الرصيد المتبقي
                    </span>
                    <strong
                      className={`text-base font-mono-tabular font-extrabold ${
                        s.remaining < 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-[#066945] dark:text-emerald-400'
                      }`}
                    >
                      <span dir="ltr" className="inline-block">
                        {formatMoney(s.remaining)}
                      </span>{' '}
                      ج
                    </strong>
                  </div>
                </div>

                {(s.receivedToday > 0 || s.spent > 0) && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between">
                      <span className="text-[#4F4742] dark:text-[#D0C7BF] font-bold">
                        تغذية
                      </span>
                      <strong className="font-mono-tabular text-[#066945] dark:text-emerald-400">
                        {s.receivedToday > 0
                          ? `+ ${formatMoney(s.receivedToday)} ج`
                          : '—'}
                      </strong>
                    </div>
                    <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between">
                      <span className="text-[#4F4742] dark:text-[#D0C7BF] font-bold">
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
                          <strong className="font-mono-tabular text-[#066945] dark:text-emerald-400">
                            {formatMoney(exp.amount)} ج
                          </strong>
                        </span>
                        {Array.isArray(exp.proofImages) &&
                          exp.proofImages.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2">
                              {exp.proofImages.map((img, iIdx) =>
                                img.url ? (
                                  <a
                                    key={`${s.id}_img_${idx}_${iIdx}`}
                                    href={img.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#066945] dark:text-emerald-300 font-extrabold text-xs"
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
              aria-label="إغلاق المعاينة"
              className="absolute top-4 end-4 w-11 h-11 rounded-full bg-black/75 text-white flex items-center justify-center"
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

      <ConfirmModal config={confirmModal} onClose={() => setConfirmModal(null)} />

      {/* Multi-App Share Modal */}
      <ShareAppModal
        payload={shareModalPayload}
        onClose={() => setShareModalPayload(null)}
        onToast={onToast}
      />
    </div>
  );
}
