import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Building2,
  Calendar,
  Camera,
  ClipboardList,
  ExternalLink,
  Eye,
  Loader2,
  Scale,
  Share2,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {Account, CloseDaySheetRecord, DailyClosingRecord, ProofPhotoItem} from '../types';
import {
  formatShareDate,
  formatTimestamp,
  getTodayDateString,
  readProofImage,
} from '../utils/sheetsApi';
import {formatDateDMY} from '../utils/arabicNormalize';
import {ConfirmModal, ConfirmModalConfig} from './ConfirmModal';
import {DateInputDMY} from './DateInputDMY';
import {
  ShareAttachment,
  SharePayload,
  triggerUniversalShare,
} from '../utils/shareHelper';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {DailyClosingIcon} from './FleetIcons';
import {
  CompactPhotoPicker,
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';
import {ShareAppModal} from './ShareAppModal';

interface DailyClosingViewProps {
  user: Account | null;
  isAdmin: boolean;
  accounts: Account[];
  savedClients: string[];
  records: DailyClosingRecord[];
  sheetCloseDays?: CloseDaySheetRecord[];
  onSaveRecord: (record: DailyClosingRecord) => void;
  onDeleteRecord: (id: string) => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

const CLOSING_BANNER_IMG =
  '/src/assets/images/telecom_closing_card_1796847735212.jpg';
const SAVED_TRUCKS_KEY = 'tagaddod_saved_truck_owners_v1';
const CLOSING_DRAFT_STORAGE_KEY = 'tagaddod_closing_draft_v1';

interface ClosingDraftState {
  date: string;
  clientName: string;
  quantity: string;
  orderedQuantity: string;
  truckOwner: string;
  invoicePhotos: ProofPhotoItem[];
}

function loadClosingDraft(): ClosingDraftState {
  const defaults: ClosingDraftState = {
    date: getTodayDateString(),
    clientName: '',
    quantity: '',
    orderedQuantity: '',
    truckOwner: '',
    invoicePhotos: [],
  };
  try {
    const raw = localStorage.getItem(CLOSING_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      date: typeof parsed.date === 'string' && parsed.date ? parsed.date : defaults.date,
      clientName: typeof parsed.clientName === 'string' ? parsed.clientName : '',
      quantity: typeof parsed.quantity === 'string' ? parsed.quantity : '',
      orderedQuantity: typeof parsed.orderedQuantity === 'string' ? parsed.orderedQuantity : '',
      truckOwner: typeof parsed.truckOwner === 'string' ? parsed.truckOwner : '',
      invoicePhotos: Array.isArray(parsed.invoicePhotos)
        ? parsed.invoicePhotos.filter((p: any) => p && typeof p.dataUrl === 'string')
        : [],
    };
  } catch {
    return defaults;
  }
}

function loadSavedTruckOwners(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_TRUCKS_KEY) || '[]');
    if (Array.isArray(raw)) {
      return raw.map((x) => String(x || '').trim()).filter(Boolean);
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

function buildOrderedShareText(
  date: string,
  clientName: string,
  quantity: string,
  truckOwner: string
): string {
  return [
    `اليوم: ${formatShareDate(date)}`,
    `اسم العميل : ${clientName}`,
    `الكمية المستلمة : ${quantity}`,
    `عربية : ${truckOwner}`,
  ].join('\n');
}

interface LightboxImageState {
  src: string;
  externalUrl?: string;
  title?: string;
}

function extractGoogleDriveFileId(rawUrl?: string): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  const dMatch = url.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (dMatch) return dMatch[1];
  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idMatch) return idMatch[1];
  return '';
}

function getPhotoThumbnailSrc(photo: ProofPhotoItem): string {
  if (photo.dataUrl) return photo.dataUrl;
  const fileId = extractGoogleDriveFileId(photo.url);
  if (fileId) return `https://drive.google.com/thumbnail?id=${fileId}&sz=w400`;
  return photo.url || '';
}

function getPhotoFullSrc(photo: ProofPhotoItem): string {
  if (photo.dataUrl) return photo.dataUrl;
  const fileId = extractGoogleDriveFileId(photo.url);
  if (fileId) return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`;
  return photo.url || '';
}

function InvoiceThumbButton({
  photo,
  label,
  onPreview,
}: {
  photo: ProofPhotoItem;
  label: string;
  onPreview: (img: LightboxImageState) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const thumbSrc = getPhotoThumbnailSrc(photo);
  const fullSrc = getPhotoFullSrc(photo);

  if (!thumbSrc || imgFailed) {
    if (photo.url) {
      return (
        <a
          href={photo.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/30 text-xs font-extrabold hover:opacity-90"
          title={label}
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </a>
      );
    }
    return null;
  }

  return (
    <button
      type="button"
      onClick={() =>
        onPreview({
          src: fullSrc,
          externalUrl: photo.url,
          title: label,
        })
      }
      className="w-10 h-10 rounded-xl overflow-hidden border-2 border-[#DDD4CA] dark:border-[#3A3035] hover:border-[#6b102e] dark:hover:border-amber-400 shrink-0 transition-colors cursor-zoom-in"
      title={label}
    >
      <img
        src={thumbSrc}
        alt={label}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover"
      />
    </button>
  );
}

function getClosingPhotos(rec: {
  invoicePhotos?: ProofPhotoItem[];
  invoiceDataUrl?: string;
  invoiceName?: string;
}): ProofPhotoItem[] {
  if (Array.isArray(rec.invoicePhotos) && rec.invoicePhotos.length > 0) {
    return rec.invoicePhotos.filter((p) => Boolean(p?.dataUrl || p?.url));
  }
  if (rec.invoiceDataUrl) {
    return [
      {
        id: 'legacy_invoice',
        dataUrl: rec.invoiceDataUrl,
        name: rec.invoiceName || 'invoice.jpg',
      },
    ];
  }
  return [];
}

export function DailyClosingView({
  user,
  isAdmin,
  accounts,
  savedClients,
  records,
  sheetCloseDays = [],
  onSaveRecord,
  onDeleteRecord,
  onToast,
}: DailyClosingViewProps) {
  const [initialDraft] = useState<ClosingDraftState>(loadClosingDraft);
  const [date, setDate] = useState(initialDraft.date);
  const [clientName, setClientName] = useState(initialDraft.clientName);
  const [quantity, setQuantity] = useState(initialDraft.quantity);
  const [orderedQuantity, setOrderedQuantity] = useState(initialDraft.orderedQuantity);
  const [truckOwner, setTruckOwner] = useState(initialDraft.truckOwner);
  const [savedTruckOwners, setSavedTruckOwners] = useState<string[]>(loadSavedTruckOwners);
  const [invoicePhotos, setInvoicePhotos] = useState<ProofPhotoItem[]>(initialDraft.invoicePhotos);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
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
    const baseDraft = {
      date,
      clientName,
      quantity,
      orderedQuantity,
      truckOwner,
    };
    try {
      localStorage.setItem(
        CLOSING_DRAFT_STORAGE_KEY,
        JSON.stringify({...baseDraft, invoicePhotos})
      );
    } catch {
      try {
        localStorage.setItem(
          CLOSING_DRAFT_STORAGE_KEY,
          JSON.stringify({...baseDraft, invoicePhotos: []})
        );
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [date, clientName, quantity, orderedQuantity, truckOwner, invoicePhotos]);
  const [busy, setBusy] = useState(false);
  const [bannerErr, setBannerErr] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<LightboxImageState | null>(null);
  const [lightboxImgError, setLightboxImgError] = useState(false);
  const [shareModalPayload, setShareModalPayload] =
    useState<SharePayload | null>(null);

  const openLightbox = (img: LightboxImageState) => {
    setLightboxImgError(false);
    setLightboxImg(img);
  };

  const [adminSelectedDate, setAdminSelectedDate] = useState(getTodayDateString);

  const mergedAdminRecords = useMemo(() => {
    const byId = new Set<string>();
    const bySignature = new Set<string>();
    const localById = new Map<string, DailyClosingRecord>();
    const localBySignature = new Map<string, DailyClosingRecord>();

    for (const r of records) {
      if (r.id) localById.set(r.id, r);
      const sig = `${r.date}|${r.clientName || ''}|${Number(r.quantity) || 0}|${r.truckOwner || ''}`;
      if (!localBySignature.has(sig)) localBySignature.set(sig, r);
    }

    const combined: (DailyClosingRecord & {syncedInSheet?: boolean})[] = [];

    for (const s of sheetCloseDays) {
      const id = String(s.id || '');
      const sig = `${s.date}|${s.client}|${s.receivedQty}|${s.vehicle}`;
      if (id) byId.add(id);
      bySignature.add(sig);

      const sheetPhotos: ProofPhotoItem[] = Array.isArray(s.invoiceImages)
        ? s.invoiceImages
            .filter((img) => Boolean(img?.url))
            .map((img, idx) => ({
              id: `sheet_inv_${id || sig}_${idx}`,
              dataUrl: '',
              url: img.url,
              name: img.name || `فاتورة ${idx + 1}`,
            }))
        : [];

      const localMatch = (id ? localById.get(id) : undefined) || localBySignature.get(sig);
      const fallbackLocalPhotos =
        sheetPhotos.length === 0 && localMatch ? getClosingPhotos(localMatch) : [];
      const resolvedPhotos = sheetPhotos.length > 0 ? sheetPhotos : fallbackLocalPhotos;

      combined.push({
        id: id || `sheet_${s.date}_${s.client}_${s.receivedQty}`,
        date: s.date,
        clientName: s.client,
        quantity: String(s.receivedQty),
        orderedQuantity: String(s.orderQty),
        truckOwner: s.vehicle,
        repName: s.repName,
        repPhone: s.ownerPhone,
        invoiceDataUrl: resolvedPhotos[0]?.dataUrl || '',
        invoiceName: resolvedPhotos[0]?.name || '',
        invoicePhotos: resolvedPhotos,
        createdAt: s.createdAt || s.timestamp || s.date,
        syncedInSheet: true,
      });
    }

    for (const r of records) {
      const sig = `${r.date}|${r.clientName || ''}|${Number(r.quantity) || 0}|${r.truckOwner || ''}`;
      if ((r.id && byId.has(r.id)) || bySignature.has(sig)) continue;
      combined.push({...r, syncedInSheet: false});
    }

    return combined.sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  }, [sheetCloseDays, records]);

  const truckSuggestions = useMemo(() => {
    const repNames = new Set(
      accounts.map((a) => a.name.trim()).filter(Boolean)
    );
    const saved = savedTruckOwners.map((t) => t.trim()).filter(Boolean);
    const fromRecords = mergedAdminRecords
      .map((r) => (r.truckOwner || '').trim())
      .filter((name) => Boolean(name) && !repNames.has(name));

    return [...fromRecords, ...saved];
  }, [savedTruckOwners, mergedAdminRecords, accounts]);

  const clientSuggestions = useMemo(
    () => [
      ...mergedAdminRecords.map((r) => (r.clientName || '').trim()).filter(Boolean),
      ...savedClients.map((c) => c.trim()).filter(Boolean),
    ],
    [savedClients, mergedAdminRecords]
  );

  const adminDayRecords = useMemo(() => {
    if (!isAdmin) return [];
    if (!adminSelectedDate) return mergedAdminRecords;
    return mergedAdminRecords.filter((r) => r.date === adminSelectedDate);
  }, [isAdmin, mergedAdminRecords, adminSelectedDate]);

  const adminDayTotalQuantity = useMemo(
    () =>
      adminDayRecords.reduce(
        (sum, r) => sum + (Number(r.quantity) || 0),
        0
      ),
    [adminDayRecords]
  );

  const handleFilesAppend = async (fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const added: ProofPhotoItem[] = [];
    for (const file of files) {
      try {
        const processed = await readProofImage(file);
        added.push({
          id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          dataUrl: processed.dataUrl,
          name: processed.name || file.name || 'invoice.jpg',
        });
      } catch (error: any) {
        onToast(
          error?.message || `تعذر قراءة الصورة: ${file.name}`,
          'error'
        );
      }
    }
    if (added.length > 0) {
      setInvoicePhotos((prev) => [...prev, ...added]);
    }
  };

  const removePhoto = (photoId: string) => {
    setInvoicePhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const validateCurrentForm = (): boolean => {
    if (!date) {
      onToast('اختر التاريخ أولاً.', 'warning');
      return false;
    }
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل أولاً.', 'warning');
      return false;
    }
    const receivedNum = Number(quantity);
    if (!quantity.trim() || !Number.isFinite(receivedNum) || receivedNum <= 0) {
      onToast('أدخل الكمية المستلمة كرقم أكبر من صفر (يقبل الكسور مثل 735.30).', 'warning');
      return false;
    }
    if (!truckOwner.trim()) {
      onToast('اكتب اسم صاحب العربية (عربية مين).', 'warning');
      return false;
    }
    const orderedNum = Number(orderedQuantity);
    if (
      !orderedQuantity.trim() ||
      !Number.isFinite(orderedNum) ||
      orderedNum <= 0
    ) {
      onToast(
        'أدخل الكمية المطلوبة في الأوردر كرقم أكبر من صفر (حقل إجباري للمشرف).',
        'warning',
        4500
      );
      return false;
    }
    if (invoicePhotos.length === 0) {
      onToast('يجب رفع صورة واحدة على الأقل للفاتورة قبل الحفظ والمشاركة.', 'warning', 4500);
      return false;
    }
    return true;
  };

  const shareRecordToAnyApp = async (rec: DailyClosingRecord) => {
    const text = buildOrderedShareText(
      rec.date,
      rec.clientName?.trim() || '-',
      rec.quantity,
      rec.truckOwner
    );

    const photos = getClosingPhotos(rec);
    const attachments: ShareAttachment[] = photos.map((p, idx) => ({
      dataUrl: p.dataUrl,
      filename: `تقفيل_${rec.date}_${rec.clientName?.trim() || rec.truckOwner}_${idx + 1}.jpg`,
    }));

    const payload: SharePayload = {
      title: 'تقفيل اليوم',
      text,
      attachments,
    };

    const outcome = await triggerUniversalShare(payload);
    if (outcome === 'shared') {
      onToast('تم حفظ ومشاركة تقفيل اليوم بنجاح.', 'success');
    } else if (outcome === 'fallback') {
      setShareModalPayload(payload);
    }
  };

  const handleShareAndAutoSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCurrentForm()) return;
    setBusy(true);
    try {
      const record: DailyClosingRecord = {
        id: `close_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date,
        clientName: clientName.trim(),
        quantity: quantity.trim(),
        orderedQuantity: orderedQuantity.trim(),
        truckOwner: truckOwner.trim(),
        repName: user?.name?.trim() || truckOwner.trim(),
        repPhone: user?.phone || '',
        invoiceDataUrl: invoicePhotos[0]?.dataUrl || '',
        invoiceName: invoicePhotos[0]?.name || 'invoice.jpg',
        invoicePhotos,
        createdAt: new Date().toISOString(),
      };
      onSaveRecord(record);
      if (record.clientName) {
        recordFieldSuggestion('closing:client', record.clientName);
      }
      const cleanTruck = truckOwner.trim();
      if (cleanTruck) {
        recordFieldSuggestion('closing:truck', cleanTruck);
        setSavedTruckOwners((prev) => {
          const next = [cleanTruck, ...prev.filter((t) => t !== cleanTruck)].slice(0, 25);
          try {
            localStorage.setItem(SAVED_TRUCKS_KEY, JSON.stringify(next));
          } catch {
            // Ignore quota
          }
          return next;
        });
      }
      onToast('تم حفظ تقفيل اليوم تلقائياً وجاري تجهيز المشاركة.', 'success');
      skipNextDraftPersistRef.current = true;
      try {
        localStorage.removeItem(CLOSING_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setClientName('');
      setQuantity('');
      setOrderedQuantity('');
      setTruckOwner('');
      setInvoicePhotos([]);
      await shareRecordToAnyApp(record);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        {/* Visual Header Banner */}
        <div className="relative h-32 sm:h-36 bg-[#241319] overflow-hidden">
          {!bannerErr && (
            <img
              src={CLOSING_BANNER_IMG}
              alt="تقفيل اليوم ومراجعة فاتورة الحمولة"
              referrerPolicy="no-referrer"
              onError={() => setBannerErr(true)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1E0810] via-[#1E0810]/65 to-transparent flex items-end p-5 sm:p-6">
            <div className="flex items-center gap-3 text-white">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#6b102e] to-[#9b1640] border border-amber-300/40 flex items-center justify-center text-amber-300 shrink-0 shadow-md">
                <DailyClosingIcon className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold text-white">
                  تقفيل اليوم
                </h2>
                <p className="text-xs text-white/85">
                  سجل التاريخ واسم العميل والكمية المستلمة وعربية مين وصورة الفاتورة
                </p>
              </div>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleShareAndAutoSave}
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          className="p-2.5 sm:p-5 space-y-3.5 sm:space-y-5 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
        >
          <div className="grid grid-cols-2 gap-2 sm:gap-4">
            {/* 1. التاريخ */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#171418] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="closingDateInput"
                className="flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug"
              >
                <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span className="whitespace-normal break-words">1. التاريخ</span>
              </label>
              <DateInputDMY
                id="closingDateInput"
                required
                value={date}
                onChange={setDate}
                ariaLabel="تاريخ تقفيل اليوم"
                className="w-full min-w-0 px-2 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus-within:border-[#6b102e]"
              />
            </div>

            {/* 2. الكمية المستلمة */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#191612] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="closingQtyInput"
                className="flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug"
              >
                <Scale className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span className="whitespace-normal break-words">2. الكمية المستلمة</span>
              </label>
              <input
                id="closingQtyInput"
                type="number"
                required
                min="0"
                step="any"
                inputMode="decimal"
                dir="ltr"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="مثال: 735.30"
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </div>

            {/* 3. اسم العميل */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#141918] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="closingClientInput"
                className="flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug"
              >
                <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span className="whitespace-normal break-words">3. اسم العميل</span>
              </label>
              <SmartSuggestionInput
                id="closingClientInput"
                type="text"
                required
                fieldKey="closing:client"
                value={clientName}
                onChangeValue={setClientName}
                suggestions={clientSuggestions}
                suggestionLabel="اختر العميل"
                maxInlineChips={4}
                compactChips
                placeholder="اسم العميل"
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </div>

            {/* 4. عربية مين */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#13171D] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="dailyClosingTruckOwner"
                className="flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug"
              >
                <Truck className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span className="whitespace-normal break-words">4. عربية مين</span>
              </label>
              <SmartSuggestionInput
                id="dailyClosingTruckOwner"
                type="text"
                required
                fieldKey="closing:truck"
                value={truckOwner}
                onChangeValue={setTruckOwner}
                suggestions={truckSuggestions}
                suggestionLabel="اختر العربية"
                inlineDisplay="always"
                maxInlineChips={4}
                compactChips
                onDismissSuggestion={(removedTruck) => {
                  setSavedTruckOwners((prev) => {
                    const next = prev.filter((t) => t.trim() !== removedTruck.trim());
                    try {
                      localStorage.setItem(SAVED_TRUCKS_KEY, JSON.stringify(next));
                    } catch {
                      // Ignore
                    }
                    return next;
                  });
                }}
                placeholder={
                  truckSuggestions.length > 0
                    ? 'اكتب أو اختر العربية'
                    : 'مثال: فنطاس محمود'
                }
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </div>

            {/* 5. الكمية المطلوبة في الأوردر */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#201116] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <div className="flex items-start justify-between gap-1">
                <label
                  htmlFor="dailyClosingOrderedQty"
                  className="flex items-start gap-1 text-[11.5px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug min-w-0"
                >
                  <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0 mt-0.5" />
                  <span className="whitespace-normal break-words">5. الكمية المطلوبة بالأوردر *</span>
                </label>
                <span className="hidden sm:inline text-xs font-extrabold text-[#6b102e] dark:text-[#DFC484] shrink-0">
                  للمشرف فقط
                </span>
              </div>

              <input
                id="dailyClosingOrderedQty"
                type="number"
                required
                min="0"
                step="any"
                inputMode="decimal"
                dir="ltr"
                value={orderedQuantity}
                onChange={(e) => setOrderedQuantity(e.target.value)}
                placeholder="مثال: 7000"
                className="w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </div>

            {/* 6. صورة الفاتورة (زر واحد مدمج) */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#16141A] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <div className="flex items-start justify-between gap-1">
                <span className="text-[11.5px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug inline-flex items-start gap-1 min-w-0">
                  <Camera className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0 mt-0.5" />
                  <span className="whitespace-normal break-words">6. صورة الفاتورة *</span>
                </span>
                <span className="hidden sm:inline text-xs font-extrabold text-[#6b102e] dark:text-[#DFC484] shrink-0">
                  إجباري
                </span>
              </div>

              <CompactPhotoPicker
                label="صورة الفاتورة *"
                photos={invoicePhotos}
                onFilesSelected={handleFilesAppend}
                onRemovePhoto={removePhoto}
                onPreviewPhoto={(url) => openLightbox({src: url, title: 'صورة الفاتورة'})}
                accent="burgundy"
                compact
              />
            </div>
          </div>

          {/* Single Action Button: حفظ ومشاركة */}
          <div className="pt-1">
            <button
              type="submit"
              disabled={busy}
              className="w-full py-4 px-5 text-base font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-sm min-h-[52px]"
            >
              {busy ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              ) : (
                <Share2 className="w-5 h-5 shrink-0" />
              )}
              <span>{busy ? 'جاري الحفظ والمشاركة...' : 'حفظ ومشاركة'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Admin Daily Closings Review by Selected Date */}
      {isAdmin && (
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#7D0F2E]/70 dark:border-[#881337] rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#6b102e]/20 dark:border-[#261F23]">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border-2 border-[#7D0F2E]/40 dark:border-[#6b102e] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  متابعة المشرف للأوردرات المقفلة
                </h3>
                <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
                  اختر يوماً معيناً لعرض المندوب، عربية مين، الكمية المستلمة، كمية الأوردر، وصور الفواتير
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-40">
                <DateInputDMY
                  value={adminSelectedDate}
                  onChange={setAdminSelectedDate}
                  ariaLabel="تاريخ متابعة المشرف"
                  className="px-3 py-2 min-h-[38px] text-xs font-bold font-mono-tabular bg-white dark:bg-[#1E191B] border-2 border-[#6b102e]/40 dark:border-[#3A3035] rounded-xl"
                />
              </div>
              {adminSelectedDate !== getTodayDateString() && (
                <button
                  type="button"
                  onClick={() => setAdminSelectedDate(getTodayDateString())}
                  className="px-3 py-2 text-xs font-bold bg-white dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border-2 border-[#6b102e]/40 rounded-xl whitespace-nowrap"
                >
                  اليوم
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3 rounded-xl bg-white dark:bg-[#1E191B] border-2 border-sky-500/75 dark:border-sky-400/60">
              <span className="block text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                عدد الأوردرات في اليوم المختار
              </span>
              <strong className="block text-lg font-extrabold font-mono-tabular text-[#6b102e] dark:text-amber-400 mt-0.5">
                {adminDayRecords.length}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-[#1E191B] border-2 border-emerald-600/75 dark:border-emerald-400/60">
              <span className="block text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                إجمالي الكمية المستلمة
              </span>
              <strong className="block text-lg font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-0.5">
                {Number.isInteger(adminDayTotalQuantity)
                  ? adminDayTotalQuantity
                  : adminDayTotalQuantity.toFixed(2)}
              </strong>
            </div>
          </div>

          {adminDayRecords.length === 0 ? (
            <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] py-5 text-center bg-white/70 dark:bg-[#161214] rounded-xl">
              لا توجد عمليات تقفيل مسجلة في تاريخ {formatShareDate(adminSelectedDate)}.
            </p>
          ) : (
            <>
              {/* Mobile Vertical Cards */}
              <div className="block md:hidden space-y-3">
                {adminDayRecords.map((rec) => {
                  const photos = getClosingPhotos(rec);
                  return (
                    <div
                      key={`adm_mob_${rec.id}`}
                      className="p-3 sm:p-4 rounded-2xl bg-white dark:bg-[#161214] border-2 border-sky-500/75 dark:border-sky-400/60 space-y-2.5 text-xs shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-sm text-[#1E1A18] dark:text-[#F5F2F0]">
                          {rec.repName || rec.truckOwner || 'غير محدد'}
                        </span>
                        <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                          {formatShareDate(rec.date)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                        <div>
                          <span className="text-[#4A433E] dark:text-[#D0C7BF]">عربية: </span>
                          <strong className="text-[#1E1A18] dark:text-[#F5F2F0]">
                            {rec.truckOwner}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#4A433E] dark:text-[#D0C7BF]">العميل: </span>
                          <strong className="text-[#1E1A18] dark:text-[#F5F2F0]">
                            {rec.clientName || '-'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#4A433E] dark:text-[#D0C7BF]">الكمية المستلمة: </span>
                          <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                            {rec.quantity}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#4A433E] dark:text-[#D0C7BF]">نازل بالأوردر: </span>
                          <strong className="font-mono-tabular text-amber-700 dark:text-amber-300">
                            {rec.orderedQuantity || '—'}
                          </strong>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#EFEAE3] dark:border-[#261F23] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                          الفواتير ({photos.length}):
                        </span>
                        {photos.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {photos.map((photo, idx) => (
                              <InvoiceThumbButton
                                key={`adm_mob_img_${rec.id}_${idx}`}
                                photo={photo}
                                label={`فاتورة ${rec.clientName || rec.repName || ''} (${idx + 1})`}
                                onPreview={openLightbox}
                              />
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                openLightbox({
                                  src: getPhotoFullSrc(photos[0]),
                                  externalUrl: photos[0].url,
                                  title: `فاتورة ${rec.clientName || rec.repName || ''}`,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/30 text-xs font-extrabold inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>عرض الفاتورة</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#4F4742]">لا توجد صورة مرفوعة</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto border border-[#E5DDD5] dark:border-[#2C2428] rounded-xl">
                <table className="w-full text-start border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#FAF8F5] dark:bg-[#1E191B] border-b border-[#E5DDD5] dark:border-[#2C2428] text-xs font-bold">
                      <th className="py-2.5 px-3 text-start">التاريخ</th>
                      <th className="py-2.5 px-3 text-start">اسم المندوب</th>
                      <th className="py-2.5 px-3 text-start">اتحرك بعربية مين</th>
                      <th className="py-2.5 px-3 text-start">اسم العميل</th>
                      <th className="py-2.5 px-3 text-start">الكمية المطلوبة في الأوردر</th>
                      <th className="py-2.5 px-3 text-start">الكمية المستلمة</th>
                      <th className="py-2.5 px-3 text-start">الفواتير</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
                    {adminDayRecords.map((rec) => {
                      const photos = getClosingPhotos(rec);
                      return (
                        <tr
                          key={`adm_${rec.id}`}
                          className="hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B]/60"
                        >
                          <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                            {formatShareDate(rec.date)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-[#1E1A18] dark:text-[#F5F2F0] whitespace-nowrap">
                            {rec.repName || rec.truckOwner || 'غير محدد'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            {rec.truckOwner}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-[#3D3631] dark:text-[#D5CCC4] whitespace-nowrap">
                            {rec.clientName || '-'}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                            {rec.orderedQuantity || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {rec.quantity}
                          </td>
                          <td className="py-2.5 px-3">
                            {photos.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {photos.map((photo, idx) => (
                                  <InvoiceThumbButton
                                    key={`adm_desk_img_${rec.id}_${idx}`}
                                    photo={photo}
                                    label={`فاتورة ${rec.clientName || rec.repName || ''} (${idx + 1})`}
                                    onPreview={openLightbox}
                                  />
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-[#4F4742]">لا توجد</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* Saved Daily Closings History */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-emerald-600/75 dark:border-emerald-400/65 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-emerald-600/20">
          <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            سجل تقفيل اليوم المحفوظ ({records.length})
          </h3>
          <span className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
            مرتبة من الأحدث للأقدم
          </span>
        </div>

        {records.length === 0 ? (
          <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] py-6 text-center bg-white/70 dark:bg-[#161214] rounded-xl">
            لا توجد سجلات تقفيل محفوظة بعد. املأ البيانات بالأعلى واضغط حفظ ومشاركة.
          </p>
        ) : (
          <div className="space-y-3">
            {records.map((rec) => {
              const photos = getClosingPhotos(rec);
              return (
                <div
                  key={rec.id}
                  className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-[#161214] border-2 border-emerald-500/70 dark:border-emerald-500/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 max-w-[130px]">
                      {photos.length > 0 ? (
                        photos.map((photo, idx) => (
                          <InvoiceThumbButton
                            key={`${rec.id}_img_${idx}`}
                            photo={photo}
                            label={`صورة الفاتورة ${idx + 1}`}
                            onPreview={openLightbox}
                          />
                        ))
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-center text-[#4F4742] shrink-0">
                          <DailyClosingIcon className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                          {formatShareDate(rec.date)}
                        </span>
                        {rec.clientName && (
                          <>
                            <span className="text-[#4F4742]">·</span>
                            <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
                              {rec.clientName}
                            </span>
                          </>
                        )}
                        <span className="text-[#4F4742]">·</span>
                        <span className="font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400">
                          {rec.quantity}
                        </span>
                        <span className="text-[#4F4742]">·</span>
                        <span className="font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                          عربية {rec.truckOwner}
                        </span>
                      </div>
                      <p className="text-xs text-[#4F4742] dark:text-[#D0C7BF] font-mono-tabular">
                        {rec.repName ? `المندوب: ${rec.repName} · ` : ''}
                        {rec.orderedQuantity ? `نازل: ${rec.orderedQuantity} · ` : ''}
                        {photos.length > 0 ? `${photos.length} صور · ` : ''}
                        حُفظ في {formatTimestamp(rec.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => shareRecordToAnyApp(rec)}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>مشاركة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmModal({
                          title: 'تأكيد حذف سجل تقفيل اليوم',
                          message: `هتحذف سجل تقفيل اليوم للعميل «${rec.clientName}» بتاريخ ${formatDateDMY(rec.date)} بكمية ${rec.quantity} كجم. متأكد؟`,
                          confirmLabel: 'نعم، احذف السجل',
                          onConfirm: () => {
                            setConfirmModal(null);
                            onDeleteRecord(rec.id);
                          },
                        });
                      }}
                      aria-label="حذف"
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

      {/* Invoice Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
          onClick={() => setLightboxImg(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-[#161214] rounded-2xl p-3 space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                {lightboxImg.title || 'صورة الفاتورة'}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                aria-label="إغلاق المعاينة"
                className="w-11 h-11 rounded-full bg-black/75 text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {!lightboxImgError && lightboxImg.src ? (
              <img
                src={lightboxImg.src}
                alt={lightboxImg.title || 'الفاتورة'}
                referrerPolicy="no-referrer"
                onError={() => setLightboxImgError(true)}
                className="w-full max-h-[75vh] object-contain rounded-xl bg-black/5 dark:bg-black/30"
              />
            ) : (
              <div className="py-10 px-4 text-center space-y-2 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428]">
                <p className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                  تعذر عرض معاينة الصورة مباشرة داخل النافذة.
                </p>
              </div>
            )}
            {lightboxImg.externalUrl && (
              <div className="flex justify-end">
                <a
                  href={lightboxImg.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-[#6b102e] hover:bg-[#881337] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح الفاتورة في Google Drive</span>
                </a>
              </div>
            )}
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
