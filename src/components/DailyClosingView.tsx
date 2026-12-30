import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Building2,
  Calendar,
  Camera,
  Check,
  ClipboardList,
  ExternalLink,
  Eye,
  Factory,
  FlaskConical,
  Loader2,
  Plus,
  Scale,
  Share2,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  Account,
  AnalysisRecord,
  CloseDaySheetRecord,
  DailyClosingRecord,
  ProofPhotoItem,
} from '../types';
import {useThumbnailSrc} from '../utils/imageThumbs';
import {usePhotoImageSrc} from '../utils/imageSource';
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
import {
  analysisToLabResult,
  getAnalysisById,
  loadAnalyses,
  normalizeClientKey,
  saveAnalysisRecord,
  subscribeAnalyses,
  wasAnalysisShared,
} from '../utils/analysisStore';
import {
  CLOSING_DRAFT_STORAGE_KEY,
  setPendingAnalysisLink,
} from '../utils/analysisLink';
import {
  buildClosingCardOnlyDataUrl,
  buildClosingShareImageDataUrl,
  suggestCropRect,
} from '../utils/canvasShare';
import type {CropRect} from '../utils/canvasShare';
import {DailyClosingIcon} from './FleetIcons';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';
import {
  CompactPhotoPicker,
  SmartSuggestionInput,
  handleFormEnterAsNext,
  handleFormFocusCapture,
} from './FormAssist';
import {ShareAppModal} from './ShareAppModal';
import {FieldError, invalidFieldClass, scrollToField} from './FieldMessage';

interface DailyClosingViewProps {
  user: Account | null;
  isAdmin: boolean;
  accounts: Account[];
  savedClients: string[];
  records: DailyClosingRecord[];
  sheetCloseDays?: CloseDaySheetRecord[];
  onSaveRecord: (record: DailyClosingRecord) => void;
  /** Switches to the analysis page with the closing client pre-filled. */
  onRequestNewAnalysis: () => void;
  onDeleteRecord: (id: string) => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

const SAVED_TRUCKS_KEY = 'tagaddod_saved_truck_owners_v1';

// Order the messages are checked in, and where each one lives on screen.
const FIELD_ORDER = ['date', 'clientName', 'quantity', 'truckOwner', 'orderedQuantity', 'invoicePhotos'];
const FIELD_IDS: Record<string, string> = {
  date: 'closingDateInput',
  quantity: 'closingQtyInput',
  clientName: 'closingClientInput',
  truckOwner: 'dailyClosingTruckOwner',
  orderedQuantity: 'dailyClosingOrderedQty',
  invoicePhotos: 'closingInvoicePhoto',
};

interface ClosingDraftState {
  clientName: string;
  quantity: string;
  orderedQuantity: string;
  truckOwner: string;
  invoicePhotos: ProofPhotoItem[];
  analysisId: string | null;
  factoryAnalysis: boolean;
}

function loadClosingDraft(): ClosingDraftState {
  const defaults: ClosingDraftState = {
    clientName: '',
    quantity: '',
    orderedQuantity: '',
    truckOwner: '',
    invoicePhotos: [],
    analysisId: null,
    factoryAnalysis: false,
  };
  try {
    const raw = localStorage.getItem(CLOSING_DRAFT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      clientName: typeof parsed.clientName === 'string' ? parsed.clientName : '',
      quantity: typeof parsed.quantity === 'string' ? parsed.quantity : '',
      orderedQuantity: typeof parsed.orderedQuantity === 'string' ? parsed.orderedQuantity : '',
      truckOwner: typeof parsed.truckOwner === 'string' ? parsed.truckOwner : '',
      invoicePhotos: Array.isArray(parsed.invoicePhotos)
        ? parsed.invoicePhotos.filter((p: any) => p && typeof p.dataUrl === 'string')
        : [],
      analysisId:
        typeof parsed.analysisId === 'string' && parsed.analysisId ? parsed.analysisId : null,
      factoryAnalysis: parsed.factoryAnalysis === true,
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

/**
 * The vehicle line under the client name in the share band: the day-close
 * «عربية مين» first, then the linked analysis' vehicle. Printed once when the
 * two say the same thing, and never left blank if only one of them is there.
 */
function composeVehicleLine(truckOwner: string, analysisVehicle: string): string {
  const own = (truckOwner || '').trim();
  const linked = (analysisVehicle || '').trim();
  const key = (value: string) => value.replace(/\s+/g, ' ').toLowerCase();
  if (!own) return linked;
  if (!linked || key(own) === key(linked)) return own;
  return `${own} · ${linked}`;
}

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** 1 -> ١, so the second invoice image is «_٢». */
function arabicIndicNumber(value: number): string {
  return String(value)
    .split('')
    .map((digit) => ARABIC_INDIC_DIGITS[Number(digit)] ?? digit)
    .join('');
}

/** dd-mm-yyyy: day first like every date he reads, with dashes a file name can hold. */
function formatFileDate(isoDate?: string): string {
  const match = String(isoDate || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return String(isoDate || '').trim() || '-';
  const [, year, month, day] = match;
  return `${day.padStart(2, '0')}-${month.padStart(2, '0')}-${year}`;
}

/**
 * Both quantities are kept to three decimals, the same rounding the sheet does,
 * so what he types is what the row and the share text carry.
 */
function roundQuantity(raw: string): number {
  const normalized = String(raw ?? '').replace(/[٠-٩]/g, (digit) =>
    String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))
  );
  const value = Number(normalized.trim());
  if (!Number.isFinite(value)) return NaN;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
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
  const resolvedImage = usePhotoImageSrc(photo);
  const cachedThumb = useThumbnailSrc(
    resolvedImage,
    160,
    photo.imageId ? 'img:' + photo.imageId : undefined
  );
  const thumbSrc = cachedThumb || getPhotoThumbnailSrc(photo);
  const fullSrc = resolvedImage || getPhotoFullSrc(photo);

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
        loading="lazy"
        decoding="async"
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
  onRequestNewAnalysis,
  onDeleteRecord,
  onToast,
}: DailyClosingViewProps) {
  const [initialDraft] = useState<ClosingDraftState>(loadClosingDraft);
  const [date, setDate] = useState('');
  const [clientName, setClientName] = useState(initialDraft.clientName);
  const [quantity, setQuantity] = useState(initialDraft.quantity);
  const [orderedQuantity, setOrderedQuantity] = useState(initialDraft.orderedQuantity);
  const [truckOwner, setTruckOwner] = useState(initialDraft.truckOwner);
  const [savedTruckOwners, setSavedTruckOwners] = useState<string[]>(loadSavedTruckOwners);
  const [invoicePhotos, setInvoicePhotos] = useState<ProofPhotoItem[]>(initialDraft.invoicePhotos);
  // One message per field, shown under the field after a blocked save.
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clearError = (key: string) =>
    setErrors((prev) => (prev[key] ? {...prev, [key]: ''} : prev));
  const [analysisId, setAnalysisId] = useState<string | null>(initialDraft.analysisId);
  const [factoryAnalysis, setFactoryAnalysis] = useState(initialDraft.factoryAnalysis);
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>(loadAnalyses);
  const [analysisPickerOpen, setAnalysisPickerOpen] = useState(false);
  const [analysisChoiceOpen, setAnalysisChoiceOpen] = useState(false);
  const [analysisChoiceStep, setAnalysisChoiceStep] = useState<'choice' | 'list'>('choice');
  const [quickAnalysisOpen, setQuickAnalysisOpen] = useState(false);
  const [quickWater, setQuickWater] = useState('');
  const [quickSediment, setQuickSediment] = useState('');
  const [quickAcid, setQuickAcid] = useState('');
  const [quickVehicle, setQuickVehicle] = useState('');
  /** The row he tapped in the sheet's list, before he confirms with «مشاركة». */
  const [pendingChoiceId, setPendingChoiceId] = useState<string | null>(null);
  /** The crop step: his box over the invoice before anything is composited. */
  const [cropOpen, setCropOpen] = useState(false);
  const [cropPhoto, setCropPhoto] = useState('');
  const [cropRect, setCropRect] = useState<CropRect>({x: 0, y: 0, w: 1, h: 1});
  const [cropChoice, setCropChoice] = useState<{
    analysisId: string | null;
    factoryAnalysis: boolean;
  } | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const cropDraggingRef = useRef<'nw' | 'ne' | 'sw' | 'se' | null>(null);
  /** When the analysis sheet opened, so a tap that was already on its way cannot pick an option. */
  const choiceOpenedAtRef = useRef(0);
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
      clientName,
      quantity,
      orderedQuantity,
      truckOwner,
      analysisId,
      factoryAnalysis,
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
  }, [clientName, quantity, orderedQuantity, truckOwner, invoicePhotos, analysisId, factoryAnalysis]);
  const [busy, setBusy] = useState(false);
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
    () =>
      mergedAdminRecords
        .map((r) => (r.clientName || '').trim())
        .filter(Boolean),
    [mergedAdminRecords]
  );

  // Every spelling of a client folds onto one key, and the key remembers the
  // spelling that is actually registered (most used; the newest one breaks a
  // tie). A near-identical name is the same client, so the row keeps the
  // registered spelling instead of opening a second client.
  const clientDirectory = useMemo(() => {
    const map = new Map<string, {label: string; count: number}>();
    clientSuggestions.forEach((raw) => {
      const label = raw.replace(/\s+/g, ' ').trim();
      const key = normalizeClientKey(label);
      if (!key) return;
      const entry = map.get(key);
      if (entry) {
        entry.count += 1;
      } else {
        map.set(key, {label, count: 1});
      }
    });
    return map;
  }, [clientSuggestions]);

  const resolveClientName = (raw: string): string => {
    const label = String(raw || '').replace(/\s+/g, ' ').trim();
    const key = normalizeClientKey(label);
    if (!key) return label;
    return clientDirectory.get(key)?.label || label;
  };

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

  useEffect(() => subscribeAnalyses(() => setAnalyses(loadAnalyses())), []);

  const linkedAnalysis = useMemo(
    () => (analysisId ? analyses.find((a) => a.id === analysisId) : undefined),
    [analyses, analysisId]
  );

  // Only the analyses he actually shared, whatever the day: today's for this client
  // first, the rest newest-first underneath. An analysis he calculated and never
  // shared is not his to pick here.
  const analysisSuggestions = useMemo(() => {
    const clientKey = normalizeClientKey(clientName);
    const rankOf = (record: (typeof analyses)[number]): number => {
      const sameClient = clientKey.length > 0 && normalizeClientKey(record.clientName) === clientKey;
      const sameDay = record.date === date;
      if (sameClient && sameDay) return 0;
      if (sameClient) return 1;
      if (sameDay) return 2;
      return 3;
    };
    const stamp = (record: (typeof analyses)[number]): number => {
      const parsed = new Date(record.createdAt).getTime();
      return Number.isFinite(parsed) ? parsed : 0;
    };
    return analyses
      .filter(wasAnalysisShared)
      .sort((a, b) => {
        const diff = rankOf(a) - rankOf(b);
        return diff !== 0 ? diff : stamp(b) - stamp(a);
      });
  }, [analyses, clientName, date]);

  // The one at the top only counts as the match when it is today's for this client.
  const promotedAnalysisId = useMemo(() => {
    const first = analysisSuggestions[0];
    if (!first) return null;
    const clientKey = normalizeClientKey(clientName);
    const sameClient = clientKey.length > 0 && normalizeClientKey(first.clientName) === clientKey;
    return sameClient && first.date === date ? first.id : null;
  }, [analysisSuggestions, clientName, date]);

  const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  /** dd-mm-yyyy, the way he reads a date. */
  const formatDayStamp = (day: string): string => {
    const parts = String(day || '').split('-');
    if (parts.length !== 3) return day;
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  };

  const dayLabelFor = (day: string): string => {
    if (!day) return '';
    const parsed = new Date(`${day}T12:00:00`);
    const todayParsed = new Date(`${date}T12:00:00`);
    const diff = Math.round((todayParsed.getTime() - parsed.getTime()) / 86400000);
    if (diff === 0) return 'النهاردة';
    if (diff === 1) return 'امبارح';
    if (Number.isNaN(parsed.getTime())) return formatDayStamp(day);
    return ARABIC_DAYS[parsed.getDay()] || formatDayStamp(day);
  };

  // One block per day, newest day first; inside a day the best match leads.
  // The list stops at the last three days so it never grows long: today,
  // yesterday, and the day before. Older analyses stay stored and are reachable
  // elsewhere; they just do not show up in this picker.
  const analysisGroups = useMemo(() => {
    const daysBack = (day: string): number => {
      const parsed = new Date(`${day}T12:00:00`).getTime();
      const todayParsed = new Date(`${date}T12:00:00`).getTime();
      if (Number.isNaN(parsed) || Number.isNaN(todayParsed)) return Number.POSITIVE_INFINITY;
      return Math.round((todayParsed - parsed) / 86400000);
    };
    const sorted = [...analysisSuggestions]
      .filter((record) => daysBack(record.date) <= 2)
      .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
    const groups: {
      day: string;
      label: string;
      stamp: string;
      records: typeof analyses;
    }[] = [];
    sorted.forEach((record) => {
      const last = groups[groups.length - 1];
      if (last && last.day === record.date) {
        last.records.push(record);
        return;
      }
      groups.push({
        day: record.date,
        label: dayLabelFor(record.date),
        stamp: formatDayStamp(record.date),
        records: [record],
      });
    });
    return groups.slice(0, 3);
  }, [analysisSuggestions, date]);

  const formatAnalysisDay = (record: {date: string; createdAt: string}): string => {
    const clock = formatAnalysisClock(record.createdAt);
    const today = date;
    if (record.date === today) return `النهاردة ${clock}`.trim();
    const parsed = new Date(`${record.date}T12:00:00`);
    const todayParsed = new Date(`${today}T12:00:00`);
    const dayDiff = Math.round((todayParsed.getTime() - parsed.getTime()) / 86400000);
    if (dayDiff === 1) return `امبارح ${clock}`.trim();
    const dd = record.date.slice(8, 10);
    const mm = record.date.slice(5, 7);
    return `${dd}/${mm} ${clock}`.trim();
  };

  // The link belongs to the client and date typed in the form: when those change,
  // it goes with them instead of quietly riding on the wrong trip.
  useEffect(() => {
    if (!analysisId) return;
    const record = analyses.find((a) => a.id === analysisId);
    if (!record) {
      setAnalysisId(null);
      return;
    }
    const sameClient =
      normalizeClientKey(record.clientName) === normalizeClientKey(clientName);
    if (!sameClient || (date && record.date !== date)) setAnalysisId(null);
  }, [analyses, analysisId, clientName, date]);

  const formatAnalysisClock = (iso: string): string => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '';
    const hour = parsed.getHours();
    return `${hour % 12 || 12}:${String(parsed.getMinutes()).padStart(2, '0')} ${
      hour >= 12 ? 'م' : 'ص'
    }`;
  };

  // «مشاركة تحليل» opens his saved analyses; nothing is picked for him.
  const handleChooseAnalysisShare = () => {
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل الأول عشان نعرض تحاليله.', 'warning');
      return;
    }
    setFactoryAnalysis(false);
    setAnalysisPickerOpen(true);
  };

  const handleSelectAnalysis = (id: string) => {
    setAnalysisId(id);
    setFactoryAnalysis(false);
    setAnalysisPickerOpen(false);
  };

  const handleUnlinkAnalysis = () => {
    setAnalysisId(null);
    setFactoryAnalysis(false);
    setAnalysisPickerOpen(false);
  };

  const handleAdoptFactoryAnalysis = () => {
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل الأول عشان نربط تحليل المصنع بالرحلة.', 'warning');
      return;
    }
    setFactoryAnalysis(true);
    setAnalysisId(null);
    setAnalysisPickerOpen(false);
    onToast('تم اعتماد تحليل المصنع لهذه الرحلة.', 'success', 4000);
  };

  const handleAddAnalysis = () => {
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل الأول عشان نفتح التحليل باسمه.', 'warning');
      return;
    }
    setPendingAnalysisLink({clientName: clientName.trim(), date});
    onRequestNewAnalysis();
  };

  // The rep types the three percentages he measured; the deduction follows the
  // same rule the analysis screen uses.
  const handleSaveQuickAnalysis = () => {
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل الأول عشان التحليل يتسجل باسمه.', 'warning');
      return;
    }
    const parse = (raw: string) => {
      const value = Number(String(raw).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
      return Number.isFinite(value) ? value : NaN;
    };
    const water = parse(quickWater);
    const sediment = parse(quickSediment);
    const acid = parse(quickAcid);
    if (
      [water, sediment, acid].some((v) => !Number.isFinite(v) || v < 0 || v > 100) ||
      !quickWater.trim() ||
      !quickSediment.trim() ||
      !quickAcid.trim()
    ) {
      onToast('اكتب نسبة المياه والرواسب والأحماض كأرقام من 0 لـ 100.', 'warning');
      return;
    }
    const acidPenalty = acid > 3 ? (acid - 3) * 10 : 0;
    const wsPenalty = water + sediment > 2 ? (water + sediment - 2) * 10 : 0;
    const record = saveAnalysisRecord({
      date,
      clientName: clientName.trim(),
      vehicleType: quickVehicle.trim(),
      repName: user?.name || '',
      repPhone: user?.phone || '',
      emptyWeight: 0,
      beforeBoil: 0,
      afterBoil: 0,
      sedimentWeight: 0,
      waterPct: water,
      sedimentPct: sediment,
      acidPct: acid,
      deductionPerTon: Math.round(acidPenalty + wsPenalty),
    });
    setAnalysisId(record.id);
    setFactoryAnalysis(false);
    setQuickAnalysisOpen(false);
    setQuickWater('');
    setQuickSediment('');
    setQuickAcid('');
    setQuickVehicle('');
    onToast('اتحفظ التحليل واتربط بالرحلة.', 'success', 4000);
  };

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
      clearError('invoicePhotos');
    }
  };

  const removePhoto = (photoId: string) => {
    setInvoicePhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const validateCurrentForm = (): boolean => {
    const next: Record<string, string> = {};
    if (!date) next.date = 'اختر التاريخ أولاً';
    if (!clientName.trim()) next.clientName = 'اكتب اسم العميل.';
    const receivedNum = roundQuantity(quantity);
    if (!quantity.trim()) next.quantity = 'أدخل الكمية المستلمة.';
    else if (!Number.isFinite(receivedNum) || receivedNum <= 0)
      next.quantity = 'الكمية المستلمة يجب أن تكون رقماً أكبر من صفر (يقبل الكسور مثل 735.30).';
    if (!truckOwner.trim()) next.truckOwner = 'اكتب اسم صاحب العربية (عربية مين).';
    const orderedNum = roundQuantity(orderedQuantity);
    if (!orderedQuantity.trim()) next.orderedQuantity = 'أدخل الكمية النازلة في الأوردر.';
    else if (!Number.isFinite(orderedNum) || orderedNum <= 0)
      next.orderedQuantity = 'الكمية النازلة في الأوردر يجب أن تكون رقماً أكبر من صفر.';
    if (invoicePhotos.length === 0) next.invoicePhotos = 'أضف صورة واحدة على الأقل للفاتورة.';

    setErrors(next);
    const firstKey = FIELD_ORDER.find((key) => next[key]);
    if (firstKey) {
      scrollToField(FIELD_IDS[firstKey]);
      return false;
    }
    return true;
  };

  const shareRecordToAnyApp = async (rec: DailyClosingRecord, crop?: CropRect | null) => {
    const text = buildOrderedShareText(
      rec.date,
      rec.clientName?.trim() || '-',
      rec.quantity,
      rec.truckOwner
    );

    const photos = getClosingPhotos(rec);
    const analysisRecord = rec.analysisId ? getAnalysisById(rec.analysisId) : undefined;
    const fileDate = formatFileDate(rec.date);
    const safeClient = (rec.clientName?.trim() || rec.truckOwner || 'عميل').replace(/\s+/g, '-');
    const attachments: ShareAttachment[] = [];

    if (photos.length > 0) {
      // The approved image: the invoice photo untouched, the caption band and the
      // results strip appended at the photo's own width.
      const first = photos[0];
      let firstDataUrl = first.dataUrl;
      if (first.dataUrl) {
        try {
          firstDataUrl = await buildClosingShareImageDataUrl({
            photoDataUrl: first.dataUrl,
            clientName: rec.clientName?.trim() || '',
            // Both vehicles, the day-close one first: they describe different
            // things and he wants to see the two together.
            vehicleType: composeVehicleLine(rec.truckOwner || '', analysisRecord?.vehicleType || ''),
            date: rec.date,
            repName: rec.repName || '',
            analysis: analysisRecord ? analysisToLabResult(analysisRecord) : null,
            factoryAnalysis: Boolean(rec.factoryAnalysis),
            crop: crop || null,
          });
        } catch {
          // Never lose the share over a canvas failure: send the photo as it is.
          firstDataUrl = first.dataUrl;
        }
      }
      attachments.push({
        dataUrl: firstDataUrl,
        filename: `تقفيل_${fileDate}_${safeClient}_${arabicIndicNumber(1)}.jpg`,
      });
      photos.slice(1).forEach((photo, index) => {
        if (!photo.dataUrl) return;
        attachments.push({
          dataUrl: photo.dataUrl,
          filename: `تقفيل_${fileDate}_${safeClient}_${arabicIndicNumber(index + 2)}.jpg`,
        });
      });
    } else if (analysisRecord) {
      // No invoice photo at all: the analysis card carries the share on its own.
      try {
        const card = await buildClosingCardOnlyDataUrl({
          clientName: rec.clientName?.trim() || '',
          vehicleType: composeVehicleLine(rec.truckOwner || '', analysisRecord.vehicleType || ''),
          date: rec.date,
          repName: rec.repName || '',
          analysis: analysisToLabResult(analysisRecord),
          factoryAnalysis: Boolean(rec.factoryAnalysis),
        });
        attachments.push({
          dataUrl: card,
          filename: `تقفيل_${fileDate}_${safeClient}_${arabicIndicNumber(1)}.jpg`,
        });
      } catch {
        // Text-only share is still valid.
      }
    }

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

  // The photo goes to him before it is cut: the guess is only a starting box.
  const startCropStep = async (choice: {
    analysisId: string | null;
    factoryAnalysis: boolean;
  }) => {
    setAnalysisChoiceOpen(false);
    setAnalysisChoiceStep('choice');
    const photo = invoicePhotos[0]?.dataUrl || '';
    if (!photo) {
      void performSaveAndShare(choice);
      return;
    }
    setCropChoice(choice);
    setCropPhoto(photo);
    setCropRect({x: 0, y: 0, w: 1, h: 1});
    setCropOpen(true);
    try {
      const guess = await suggestCropRect(photo);
      setCropRect(guess);
    } catch {
      // Keep the whole photo as the box; he can drag it.
    }
  };

  const moveCropCorner = (corner: 'nw' | 'ne' | 'sw' | 'se', clientX: number, clientY: number) => {
    const box = cropBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const min = 0.08;
    setCropRect((prev) => {
      let {x, y, w, h} = prev;
      const right = x + w;
      const bottom = y + h;
      if (corner === 'nw') {
        x = Math.min(px, right - min);
        y = Math.min(py, bottom - min);
        w = right - x;
        h = bottom - y;
      } else if (corner === 'ne') {
        y = Math.min(py, bottom - min);
        w = Math.max(min, px - x);
        h = bottom - y;
      } else if (corner === 'sw') {
        x = Math.min(px, right - min);
        w = right - x;
        h = Math.max(min, py - y);
      } else {
        w = Math.max(min, px - x);
        h = Math.max(min, py - y);
      }
      return {x: Math.max(0, x), y: Math.max(0, y), w: Math.min(w, 1 - x), h: Math.min(h, 1 - y)};
    });
  };

  const performSaveAndShare = async (
    choice: {
      analysisId: string | null;
      factoryAnalysis: boolean;
    },
    crop?: CropRect | null
  ) => {
    setAnalysisChoiceOpen(false);
    setAnalysisChoiceStep('choice');
    if (!validateCurrentForm()) return;
    setBusy(true);
    setAnalysisPickerOpen(false);
    try {
      const chosenAnalysis = choice.analysisId
        ? analyses.find((a) => a.id === choice.analysisId)
        : undefined;
      // The registered spelling wins, and both quantities carry the three decimals.
      const resolvedClientName = resolveClientName(clientName);
      const receivedRounded = roundQuantity(quantity);
      const orderedRounded = roundQuantity(orderedQuantity);
      const record: DailyClosingRecord = {
        id: `close_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date,
        clientName: resolvedClientName,
        quantity: Number.isFinite(receivedRounded) ? String(receivedRounded) : quantity.trim(),
        orderedQuantity: Number.isFinite(orderedRounded)
          ? String(orderedRounded)
          : orderedQuantity.trim(),
        truckOwner: truckOwner.trim(),
        repName: user?.name?.trim() || truckOwner.trim(),
        repPhone: user?.phone || '',
        invoiceDataUrl: invoicePhotos[0]?.dataUrl || '',
        invoiceName: invoicePhotos[0]?.name || 'invoice.jpg',
        invoicePhotos,
        analysisId: chosenAnalysis?.id,
        factoryAnalysis: choice.factoryAnalysis || undefined,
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
      setDate('');
      setClientName('');
      setQuantity('');
      setOrderedQuantity('');
      setTruckOwner('');
      setInvoicePhotos([]);
      setAnalysisId(null);
      setFactoryAnalysis(false);
      setAnalysisPickerOpen(false);
      await shareRecordToAnyApp(record, crop);
    } finally {
      setBusy(false);
    }
  };

  // Pressing «حفظ ومشاركة» asks how the image should carry the analysis.
  const handleShareAndAutoSave = (e: React.FormEvent) => {
    e.preventDefault();
    // Nothing opens until every required field is there: the messages under the
    // fields say what is still missing, and the first one is scrolled into view.
    if (!validateCurrentForm()) return;
    setPendingChoiceId(null);
    setAnalysisChoiceStep('choice');
    choiceOpenedAtRef.current = Date.now();
    setAnalysisChoiceOpen(true);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <ScreenBanner spec={SCREEN_BANNERS.dailyClosing} />

      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        <form
          noValidate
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
                <span className="whitespace-normal break-words">1. التاريخ *</span>
              </label>
              <DateInputDMY
                id="closingDateInput"
                required
                value={date}
                onChange={(next) => {
                  setDate(next);
                  clearError('date');
                }}
                ariaLabel="تاريخ تقفيل اليوم"
                className={`w-full min-w-0 px-2 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus-within:border-[#6b102e]${invalidFieldClass(Boolean(errors.date))}`}
              />
              <FieldError message={errors.date} />
            </div>

            {/* 2. اسم العميل */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#141918] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="closingClientInput"
                className="flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug"
              >
                <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span className="whitespace-normal break-words">2. اسم العميل *</span>
              </label>
              <SmartSuggestionInput
                id="closingClientInput"
                type="text"
                required
                fieldKey="closing:client"
                value={clientName}
                onChangeValue={(val) => {
                  setClientName(val);
                  clearError('clientName');
                }}
                suggestions={clientSuggestions}
                suggestionLabel="اختر العميل"
                maxInlineChips={4}
                compactChips
                placeholder="اسم العميل"
                className={`w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]${invalidFieldClass(Boolean(errors.clientName))}`}
              />
              <FieldError message={errors.clientName} />
            </div>

            {/* 3. الكمية المستلمة */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#191612] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="closingQtyInput"
                className="flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug"
              >
                <Scale className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span className="whitespace-normal break-words">3. الكمية المستلمة *</span>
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
                onChange={(e) => {
                  setQuantity(e.target.value);
                  clearError('quantity');
                }}
                placeholder="مثال: 735.30"
                className={`w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]${invalidFieldClass(Boolean(errors.quantity))}`}
              />
              <FieldError message={errors.quantity} />
            </div>

            {/* 4. عربية مين */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#13171D] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <label
                htmlFor="dailyClosingTruckOwner"
                className="flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug"
              >
                <Truck className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span className="whitespace-normal break-words">4. عربية مين *</span>
              </label>
              <SmartSuggestionInput
                id="dailyClosingTruckOwner"
                type="text"
                required
                fieldKey="closing:truck"
                value={truckOwner}
                onChangeValue={(val) => {
                  setTruckOwner(val);
                  clearError('truckOwner');
                }}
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
                className={`w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 pe-8 sm:pe-10 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-semibold bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]${invalidFieldClass(Boolean(errors.truckOwner))}`}
              />
              <FieldError message={errors.truckOwner} />
            </div>

            {/* 5. الكمية النازلة في الأوردر */}
            <div className="min-w-0 p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#201116] border border-[#DDD4CA] dark:border-[#3A3035] space-y-1.5 sm:space-y-2 shadow-xs">
              <div className="flex items-start justify-between gap-1">
                <label
                  htmlFor="dailyClosingOrderedQty"
                  className="flex items-start gap-1 text-[11.5px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug min-w-0"
                >
                  <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0 mt-0.5" />
                  <span className="whitespace-normal break-words">5. الكمية النازلة في الأوردر *</span>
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
                onChange={(e) => {
                  setOrderedQuantity(e.target.value);
                  clearError('orderedQuantity');
                }}
                placeholder="مثال: 7000"
                className={`w-full min-w-0 px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]${invalidFieldClass(Boolean(errors.orderedQuantity))}`}
              />
              <FieldError message={errors.orderedQuantity} />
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

              <div id="closingInvoicePhoto" className={errors.invoicePhotos ? 'rounded-xl ring-2 ring-red-500 dark:ring-red-400' : ''}>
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
              <FieldError message={errors.invoicePhotos} />
            </div>
          </div>

          {/* 7. التحليل المرتبط بالرحلة */}
          <div className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white dark:bg-[#171418] border border-[#DDD4CA] dark:border-[#3A3035] space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[12px] sm:text-[15px] font-extrabold text-[#6b102e] dark:text-[#EEF0E8] leading-snug">
                <FlaskConical className="w-4 h-4 sm:w-5 sm:h-5 text-[#6b102e] dark:text-[#DFC484] shrink-0" />
                <span>7. التحليل المرتبط بالرحلة</span>
              </span>
              {linkedAnalysis && (
                <span className="shrink-0 px-2 py-1 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 text-[10px] font-extrabold leading-none">
                  متختار
                </span>
              )}
            </div>

            {linkedAnalysis ? (
              <div className="rounded-xl border border-[#6b102e]/35 dark:border-[#DFC484]/40 bg-[#FDF2F6] dark:bg-[#2C141E] px-3 py-2 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                    {linkedAnalysis.clientName}
                  </span>
                  <span className="shrink-0 text-[10px] font-bold font-mono-tabular text-[#4A433E] dark:text-[#D0C7BF]">
                    {formatDayStamp(linkedAnalysis.date)} · {formatAnalysisClock(linkedAnalysis.createdAt)}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <div className="rounded-md bg-white dark:bg-[#1E191B] border border-[#D7DBE2] dark:border-[#3A3035] py-1 text-center">
                    <span className="block text-[9px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">مياه</span>
                    <strong className="block font-mono-tabular text-[11px] font-extrabold text-[#6b102e] dark:text-amber-300">
                      {linkedAnalysis.waterPct.toFixed(2)}%
                    </strong>
                  </div>
                  <div className="rounded-md bg-white dark:bg-[#1E191B] border border-[#D7DBE2] dark:border-[#3A3035] py-1 text-center">
                    <span className="block text-[9px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">رواسب</span>
                    <strong className="block font-mono-tabular text-[11px] font-extrabold text-[#6b102e] dark:text-amber-300">
                      {linkedAnalysis.sedimentPct.toFixed(2)}%
                    </strong>
                  </div>
                  <div className="rounded-md bg-white dark:bg-[#1E191B] border border-[#D7DBE2] dark:border-[#3A3035] py-1 text-center">
                    <span className="block text-[9px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">أحماض</span>
                    <strong className="block font-mono-tabular text-[11px] font-extrabold text-[#6b102e] dark:text-amber-300">
                      {linkedAnalysis.acidPct.toFixed(2)}%
                    </strong>
                  </div>
                  <div className="rounded-md bg-[#6b102e] border border-[#6b102e] py-1 text-center">
                    <span className="block text-[9px] font-bold text-[#ffe4e6]">الخصم</span>
                    <strong className="block font-mono-tabular text-[11px] font-extrabold text-white">
                      {Math.round(linkedAnalysis.deductionPerTon)}
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[11px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                التحليل بيتحدد بعد ما تدوس «حفظ»: اختيار تحليل، إضافة تحليل، أو اعتماد تحليل المصنع.
              </p>
            )}

            {quickAnalysisOpen && (
              <div
                id="closingQuickAnalysis"
                className="rounded-xl border border-[#6b102e]/40 dark:border-[#DFC484]/45 bg-[#FAF8F5] dark:bg-[#141012] p-2.5 space-y-2"
              >
                <span className="block text-[11px] font-extrabold text-[#6b102e] dark:text-[#DFC484]">
                  اكتب النسب اللي قستها
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      {label: 'نسبة المياه', value: quickWater, set: setQuickWater},
                      {label: 'نسبة الرواسب', value: quickSediment, set: setQuickSediment},
                      {label: 'نسبة الأحماض', value: quickAcid, set: setQuickAcid},
                    ] as const
                  ).map((field) => (
                    <label key={field.label} className="block">
                      <span className="block text-[9.5px] font-bold text-[#4A433E] dark:text-[#D0C7BF] text-center mb-1">
                        {field.label}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={field.value}
                        onChange={(e) => field.set(e.target.value)}
                        placeholder=""
                        className="w-full h-10 px-1 text-center text-[18px] font-extrabold font-mono-tabular bg-white dark:bg-[#1C1A1B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg focus:outline-none focus:border-[#6b102e]"
                      />
                    </label>
                  ))}
                </div>
                <label className="block">
                  <span className="block text-[9.5px] font-bold text-[#4A433E] dark:text-[#D0C7BF] mb-1">
                    نوع العربية
                  </span>
                  <input
                    type="text"
                    value={quickVehicle}
                    onChange={(e) => setQuickVehicle(e.target.value)}
                    placeholder="فنطاس 7 طن"
                    className="w-full h-10 px-3 text-[13px] font-extrabold bg-white dark:bg-[#1C1A1B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg focus:outline-none focus:border-[#6b102e]"
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleSaveQuickAnalysis}
                    className="flex-1 h-[36px] rounded-[10px] bg-[#6b102e] text-white text-[11px] font-extrabold"
                  >
                    حفظ التحليل
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAnalysisOpen(false);
                      setQuickWater('');
                      setQuickSediment('');
                      setQuickAcid('');
                      setQuickVehicle('');
                    }}
                    className="h-[36px] px-3 rounded-[10px] border border-[#DDD4CA] dark:border-[#3A3035] text-[11px] font-extrabold text-[#4A433E] dark:text-[#D0C7BF]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Single Action Button: حفظ */}
          <div className="pt-1">
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-app w-full"
            >
              {busy ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              ) : (
                <Check className="w-5 h-5 shrink-0" />
              )}
              <span>{busy ? 'جاري الحفظ...' : 'حفظ'}</span>
            </button>
          </div>
        </form>

        {/* Chooser: how the shared image carries the analysis. */}
        {cropOpen && cropPhoto && (
          <div
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 p-3 pb-4 sm:pb-3"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161214] border-2 border-[#6b102e]/60 dark:border-[#881337] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
              <div className="px-4 py-3 border-b border-[#EFEAE3] dark:border-[#261F23] flex items-center justify-between gap-2 shrink-0">
                <h3 className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  اقصص الفاتورة
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setCropOpen(false);
                    setCropChoice(null);
                  }}
                  className="w-8 h-8 rounded-lg border border-[#DDD4CA] dark:border-[#3A3035] inline-flex items-center justify-center text-[#6b102e] dark:text-[#DFC484]"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 overflow-y-auto space-y-2">
                <p className="text-[11px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                  اسحب الأركان الأربعة على حدود الفاتورة. لو التحديد طلع مظبوط، دوس تمام وكمّل.
                </p>
                <div
                  ref={cropBoxRef}
                  className="relative select-none touch-none rounded-lg overflow-hidden bg-black"
                >
                  <img
                    src={cropPhoto}
                    alt="الفاتورة"
                    draggable={false}
                    className="block w-full h-auto pointer-events-none"
                  />
                  <div
                    className="absolute inset-x-0 top-0 bg-black/55 pointer-events-none"
                    style={{height: `${cropRect.y * 100}%`}}
                  />
                  <div
                    className="absolute inset-x-0 bottom-0 bg-black/55 pointer-events-none"
                    style={{height: `${Math.max(0, 1 - cropRect.y - cropRect.h) * 100}%`}}
                  />
                  <div
                    className="absolute left-0 bg-black/55 pointer-events-none"
                    style={{
                      top: `${cropRect.y * 100}%`,
                      height: `${cropRect.h * 100}%`,
                      width: `${cropRect.x * 100}%`,
                    }}
                  />
                  <div
                    className="absolute right-0 bg-black/55 pointer-events-none"
                    style={{
                      top: `${cropRect.y * 100}%`,
                      height: `${cropRect.h * 100}%`,
                      width: `${Math.max(0, 1 - cropRect.x - cropRect.w) * 100}%`,
                    }}
                  />
                  <div
                    data-crop-box="1"
                    className="absolute border-2 border-amber-300"
                    style={{
                      left: `${cropRect.x * 100}%`,
                      top: `${cropRect.y * 100}%`,
                      width: `${cropRect.w * 100}%`,
                      height: `${cropRect.h * 100}%`,
                    }}
                  >
                    {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                      <div
                        key={corner}
                        role="presentation"
                        data-crop-handle={corner}
                        onPointerDown={(e) => {
                          cropDraggingRef.current = corner;
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // Pointer capture is a nicety; dragging works without it.
                          }
                        }}
                        onPointerMove={(e) => {
                          if (cropDraggingRef.current === corner) {
                            moveCropCorner(corner, e.clientX, e.clientY);
                          }
                        }}
                        onPointerUp={() => {
                          cropDraggingRef.current = null;
                        }}
                        onPointerCancel={() => {
                          cropDraggingRef.current = null;
                        }}
                        className={`absolute w-7 h-7 rounded-full bg-amber-300 border-2 border-white shadow-md ${
                          corner === 'nw'
                            ? '-top-3.5 -left-3.5'
                            : corner === 'ne'
                              ? '-top-3.5 -right-3.5'
                              : corner === 'sw'
                                ? '-bottom-3.5 -left-3.5'
                                : '-bottom-3.5 -right-3.5'
                        }`}
                        style={{touchAction: 'none'}}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-3 pb-3 pt-2 space-y-1.5 shrink-0 border-t border-[#EFEAE3] dark:border-[#261F23]">
                <button
                  type="button"
                  onClick={() => {
                    const choice = cropChoice;
                    const rect = cropRect;
                    setCropOpen(false);
                    setCropChoice(null);
                    if (choice) void performSaveAndShare(choice, rect);
                  }}
                  className="w-full h-[44px] rounded-xl bg-[#6b102e] text-white text-[13px] font-extrabold"
                >
                  تمام، كمّل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void suggestCropRect(cropPhoto)
                      .then((rect) => setCropRect(rect))
                      .catch(() => undefined);
                  }}
                  className="w-full h-9 rounded-xl border border-[#DDD4CA] dark:border-[#3A3035] text-[11.5px] font-extrabold text-[#6b102e] dark:text-[#DFC484]"
                >
                  رجّع التحديد التلقائي
                </button>
              </div>
            </div>
          </div>
        )}

        {analysisChoiceOpen && (
          <div
            className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 p-3 pb-24 sm:pb-3"
            role="dialog"
            aria-modal="true"
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white dark:bg-[#161214] border-2 border-[#6b102e]/60 dark:border-[#881337] shadow-2xl overflow-hidden max-h-[85vh] flex flex-col"
              onClickCapture={(e) => {
                // The sheet opens under the finger that pressed «حفظ». The tail of that
                // same tap must not pick an option: until the sheet has been on screen
                // for a moment, taps on it are ignored.
                if (Date.now() - choiceOpenedAtRef.current < 400) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
            >
              <div className="relative px-4 py-3 border-b border-[#EFEAE3] dark:border-[#261F23] flex items-center justify-center shrink-0">
                <h3 className="w-full px-11 text-center text-[13.5px] font-extrabold leading-snug text-[#1E1A18] dark:text-[#F5F2F0]">
                  {analysisChoiceStep === 'choice'
                    ? 'إضافة نسب التحاليل على صورة الفاتورة'
                    : 'اختار التحليل بالأرقام'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setAnalysisChoiceOpen(false);
                    setAnalysisChoiceStep('choice');
                  }}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg border border-[#DDD4CA] dark:border-[#3A3035] inline-flex items-center justify-center text-[#6b102e] dark:text-[#DFC484]"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {analysisChoiceStep === 'choice' ? (
                <div className="p-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => setAnalysisChoiceStep('list')}
                    className="w-full text-start p-3 rounded-xl border-2 border-[#6b102e]/40 dark:border-[#DFC484]/45 bg-[#FDF2F6] dark:bg-[#2C141E]"
                  >
                    <span className="flex items-center gap-2 text-[13px] font-extrabold text-[#6b102e] dark:text-amber-300">
                      <FlaskConical className="w-4 h-4 shrink-0" />
                      اختيار تحليل
                    </span>
                    <span className="block mt-1 text-[11px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                      تختار من التحليلات اللي شاركتها، والشريط يطلع بأرقام التحليل اللي تختاره.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAnalysisChoiceOpen(false);
                      setQuickAnalysisOpen(true);
                      setTimeout(() => {
                        const el = document.getElementById('closingQuickAnalysis');
                        if (el) el.scrollIntoView({block: 'center', behavior: 'smooth'});
                      }, 120);
                    }}
                    className="w-full text-start p-3 rounded-xl border-2 border-[#6b102e]/40 dark:border-[#DFC484]/45 bg-white dark:bg-[#141012]"
                  >
                    <span className="flex items-center gap-2 text-[13px] font-extrabold text-[#6b102e] dark:text-[#DFC484]">
                      <Plus className="w-4 h-4 shrink-0" />
                      إضافة تحليل
                    </span>
                    <span className="block mt-1 text-[11px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                      تكتب النسب اللي قستها، ويتحفظ التحليل ويتربط بالرحلة.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void startCropStep({analysisId: null, factoryAnalysis: true})}
                    className="w-full text-start p-3 rounded-xl border-2 border-[#6b102e]/40 dark:border-[#DFC484]/45 bg-white dark:bg-[#141012]"
                  >
                    <span className="flex items-center gap-2 text-[13px] font-extrabold text-[#6b102e] dark:text-[#DFC484]">
                      <Factory className="w-4 h-4 shrink-0" />
                      اعتماد تحليل المصنع
                    </span>
                    <span className="block mt-1 text-[11px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                      من غير أرقام: الشريط يطلع «اعتماد تحليل المصنع».
                    </span>
                  </button>
                </div>
              ) : (
                <div className="overflow-y-auto">
                  {analysisSuggestions.length === 0 ? (
                    <div className="p-3 space-y-2">
                      <p className="text-[11.5px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                        مفيش تحليلات مشاركة في آخر 3 أيام. اعمل التحليل وشارك صورته من صفحة التحليل الأول.
                      </p>
                    </div>
                  ) : (
                    <div className="p-2 space-y-2">
                      {analysisGroups.map((group) => (
                        <div
                          key={`day_${group.day}`}
                          className="rounded-2xl border-2 border-[#6b102e]/25 dark:border-[#DFC484]/25 overflow-hidden shadow-xs"
                        >
                          <div className="flex flex-col items-center justify-center gap-1 px-3 py-2.5 bg-[#F3EDE6] dark:bg-[#221B1E] border-b-2 border-[#6b102e]/30 dark:border-[#DFC484]/35">
                            <span className="text-[17px] font-extrabold text-[#6b102e] dark:text-[#DFC484] leading-none">
                              {group.label}
                            </span>
                            <span
                              dir="ltr"
                              className="text-[13px] font-extrabold font-mono-tabular text-[#4A433E] dark:text-[#D0C7BF] leading-none tracking-wide"
                            >
                              {group.stamp}
                            </span>
                          </div>
                          <div className="divide-y-2 divide-[#E3D8CE] dark:divide-[#3A3035]">
                            {group.records.map((item) => (
                              <button
                                key={`choice_${item.id}`}
                                type="button"
                                onClick={() => setPendingChoiceId(item.id)}
                                className={`w-full text-start px-3 space-y-1.5 ${
                                  item.id === pendingChoiceId
                                    ? 'py-3 bg-[#FDF2F6] dark:bg-[#2C141E] border-s-4 border-s-[#6b102e] dark:border-s-amber-400'
                                    : 'py-2.5 bg-white dark:bg-[#141012] border-s-4 border-s-transparent'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span className="w-[70px] shrink-0 text-[10px] font-bold font-mono-tabular text-[#4A433E] dark:text-[#D0C7BF]">
                                    {formatAnalysisClock(item.createdAt)}
                                  </span>
                                  <span className="flex-1 min-w-0 text-center truncate text-[13.5px] font-extrabold text-[#881337] dark:text-[#DFC484]">
                                    {item.clientName}
                                  </span>
                                  <span className="w-[70px] shrink-0 flex justify-end">
                                    {item.id === pendingChoiceId ? (
                                      <span className="whitespace-nowrap px-1.5 py-0.5 rounded-md bg-[#6b102e] text-white text-[8px] font-extrabold leading-none">
                                        متختار
                                      </span>
                                    ) : (
                                      item.id === promotedAnalysisId && (
                                        <span className="whitespace-nowrap px-1 py-0.5 rounded-md bg-[#F3E3EA] dark:bg-[#3A2030] text-[#6b102e] dark:text-amber-300 text-[8px] font-extrabold leading-none">
                                          الأنسب
                                        </span>
                                      )
                                    )}
                                  </span>
                                </div>
                                {item.vehicleType && (
                                  <div className="text-[10px] font-bold text-[#6b7280] dark:text-[#A7A29C] truncate">
                                    {item.vehicleType}
                                  </div>
                                )}
                                <div className="grid grid-cols-4 gap-1">
                                  <div className="rounded-md bg-[#6b102e] border border-[#6b102e] py-1.5 text-center">
                                    <span className="block text-[10.5px] font-extrabold text-[#ffe4e6]">
                                      مياه
                                    </span>
                                    <strong className="block font-mono-tabular text-[15px] font-extrabold leading-tight text-white">
                                      {item.waterPct.toFixed(2)}%
                                    </strong>
                                  </div>
                                  <div className="rounded-md bg-[#6b102e] border border-[#6b102e] py-1.5 text-center">
                                    <span className="block text-[10.5px] font-extrabold text-[#ffe4e6]">
                                      رواسب
                                    </span>
                                    <strong className="block font-mono-tabular text-[15px] font-extrabold leading-tight text-white">
                                      {item.sedimentPct.toFixed(2)}%
                                    </strong>
                                  </div>
                                  <div className="rounded-md bg-[#6b102e] border border-[#6b102e] py-1.5 text-center">
                                    <span className="block text-[10.5px] font-extrabold text-[#ffe4e6]">
                                      أحماض
                                    </span>
                                    <strong className="block font-mono-tabular text-[15px] font-extrabold leading-tight text-white">
                                      {item.acidPct.toFixed(2)}%
                                    </strong>
                                  </div>
                                  <div className="rounded-md bg-[#132B2F] border border-[#132B2F] dark:bg-[#FBBF24] dark:border-[#FBBF24] py-1.5 text-center">
                                    <span className="block text-[10.5px] font-extrabold text-white dark:text-[#6b102e]">
                                      الخصم
                                    </span>
                                    <strong className="block font-mono-tabular text-[15px] font-extrabold leading-tight text-white dark:text-[#6b102e]">
                                      {Math.round(item.deductionPerTon)}
                                    </strong>
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="sticky bottom-0 bg-white dark:bg-[#161214] border-t border-[#EFEAE3] dark:border-[#261F23] px-3 py-2.5 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (!pendingChoiceId) {
                          onToast('اختار تحليل من القايمة الأول.', 'warning');
                          return;
                        }
                        void startCropStep({
                          analysisId: pendingChoiceId,
                          factoryAnalysis: false,
                        });
                      }}
                      className={`w-full h-[42px] rounded-xl text-[13px] font-extrabold inline-flex items-center justify-center gap-2 ${
                        pendingChoiceId
                          ? 'bg-[#6b102e] text-white'
                          : 'bg-[#E7E2DA] dark:bg-[#2A2426] text-[#8A8179] dark:text-[#8F8880]'
                      }`}
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
                      <span>مشاركة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalysisChoiceStep('choice')}
                      className="w-full h-8 text-[11px] font-extrabold text-[#6b102e] dark:text-[#DFC484]"
                    >
                      رجوع للاختيار
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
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
                  اختر يوماً معيناً لعرض المندوب، عربية مين، الكمية المستلمة، الكمية النازلة في الأوردر، وصور الفواتير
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
                  className="btn-secondary-app px-4 whitespace-nowrap"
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
                          <span className="text-[#4A433E] dark:text-[#D0C7BF]">النازلة في الأوردر: </span>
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
                      <th className="py-2.5 px-3 text-start">الكمية النازلة في الأوردر</th>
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
            لا توجد سجلات تقفيل محفوظة بعد. املأ البيانات بالأعلى واضغط حفظ.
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
                      className="btn-secondary-app px-4"
                    >
                      <Share2 className="w-4 h-4 shrink-0" />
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
                      title="حذف"
                      className="btn-icon-ghost-danger"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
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
