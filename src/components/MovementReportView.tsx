import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowUpLeft,
  Camera,
  Check,
  CheckCircle2,
  CornerDownRight,
  Home,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  RotateCcw,
  Share2,
  Sun,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import {Account, ClientLocation, MovementReport, MovementReportType} from '../types';
import {
  apiPost,
  getTodayDateString,
  readProofImage,
} from '../utils/sheetsApi';
import {triggerUniversalShare} from '../utils/shareHelper';
import {normalizeArabicText} from '../utils/arabicNormalize';
import {
  dismissFieldSuggestion,
  normalizeSuggestionTerm,
  recordFieldSuggestion,
  useRankedSuggestions,
} from '../utils/suggestionStore';
import {FieldError, invalidFieldClass, scrollToField} from './FieldMessage';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const DEFAULT_VEHICLE_TYPES = ['فنطاس', 'دبابة', 'جامبو', 'نقل'];
const DEFAULT_SINGLE_PLACES = [
  'مخزن الأشراف',
  'مخزن طنطا',
  'مخزن الإسكندرية',
  'طنطا',
  'الإسكندرية',
  'المنصورة',
];

const ROUTES_STORAGE_KEY = 'tagaddod_dispatch_routes_v1';
const VEHICLE_TYPES_STORAGE_KEY = 'tagaddod_dispatch_vehicle_types_v1';

function readDispatchSinglePlaces(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ROUTES_STORAGE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return [];
    const list = [
      ...(Array.isArray(raw.fromList) ? raw.fromList : []),
      ...(Array.isArray(raw.toList) ? raw.toList : []),
    ];
    return list
      .map((item) =>
        String(item || '')
          .replace(/\s+والعودة$/u, '')
          .trim()
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readDispatchVehicleTypes(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VEHICLE_TYPES_STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = String(item || '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = normalizeArabicText(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function newMovementReportId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mr_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `mr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function formatArabicTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleTimeString('ar-EG', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

export function buildMovementShareText(report: Pick<
  MovementReport,
  'type' | 'destinationTo' | 'orderClient' | 'vehicleType' | 'papersOk' | 'licencesOk' | 'hasProblems' | 'notes'
>): string {
  if (report.type === 'departure') {
    const lines: string[] = ['✨ *تم التحرك*'];
    if (report.destinationTo.trim()) {
      lines.push(`📍 الوجهة إلى: ${report.destinationTo.trim()}`);
    }
    if (report.orderClient.trim()) {
      lines.push(`🎯 الأوردر: ${report.orderClient.trim()}`);
    }
    if (report.vehicleType.trim()) {
      lines.push(`🛻 اتحركت بـ: ${report.vehicleType.trim()}`);
    }
    if (report.papersOk === true && report.licencesOk === true) {
      lines.push('✅ الأوراق والرخص: تمام');
    } else {
      const papersLabel = report.papersOk === true ? 'تمام' : 'لا';
      const licencesLabel = report.licencesOk === true ? 'تمام' : 'لا';
      lines.push(`⚠️ الأوراق: ${papersLabel} — الرخص: ${licencesLabel}`);
    }
    if (report.notes.trim()) {
      lines.push(`🗒️ ملاحظات: ${report.notes.trim()}`);
    }
    return lines.join('\n');
  }

  const lines: string[] = ['✨ *تم العودة*'];
  lines.push(report.hasProblems ? '⚠️ مشاكل: آه' : '⚠️ مشاكل: لا');
  if (report.notes.trim()) {
    lines.push(`🗒️ ملاحظات الرحلة: ${report.notes.trim()}`);
  }
  return lines.join('\n');
}

interface TapSuggestionFieldProps {
  id: string;
  fieldKey: string;
  value: string;
  onChangeValue: (val: string) => void;
  suggestions: string[];
  placeholder: string;
  hasError?: boolean;
}

function TapSuggestionField({
  id,
  fieldKey,
  value,
  onChangeValue,
  suggestions,
  placeholder,
  hasError = false,
}: TapSuggestionFieldProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rankedItems = useRankedSuggestions(fieldKey, suggestions);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const queryNorm = normalizeSuggestionTerm(value);
  const visibleItems = useMemo(() => {
    if (!queryNorm) return rankedItems;
    // When the field holds an exact saved item and user taps to reopen, show the full list
    if (rankedItems.some((item) => item.norm === queryNorm)) return rankedItems;
    const starts = rankedItems.filter((item) => item.norm.startsWith(queryNorm));
    const contains = rankedItems.filter(
      (item) => !item.norm.startsWith(queryNorm) && item.norm.includes(queryNorm)
    );
    return [...starts, ...contains];
  }, [rankedItems, queryNorm]);

  return (
    <div ref={containerRef} className="space-y-2.5">
      <input
        id={id}
        type="text"
        value={value}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setOpen(true);
          onChangeValue(e.target.value);
        }}
        placeholder={placeholder}
        className={`w-full min-w-0 px-4 py-3.5 min-h-[56px] text-base sm:text-lg font-semibold bg-white dark:bg-[#141012] border border-[#D8D0C6] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#8A7F78] dark:placeholder:text-[#8E8288] shadow-xs focus:outline-none focus:border-[#0F5C4D] focus:ring-2 focus:ring-[#0F5C4D]/20${invalidFieldClass(hasError)}`}
      />

      {open && visibleItems.length > 0 && (
        <div
          role="listbox"
          className="grid grid-cols-2 gap-1.5 p-2 rounded-xl bg-[#F5F1EC] dark:bg-[#141012] border border-[#E2D9CE] dark:border-[#3A3035]"
        >
          {visibleItems.map((item) => {
            const isSelected = queryNorm === item.norm;
            return (
              <div
                key={item.norm}
                className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 min-h-[40px] rounded-lg bg-white dark:bg-[#1E191C] border shadow-2xs transition-all ${
                  isSelected
                    ? 'border-[#0F5C4D] ring-2 ring-[#0F5C4D]/25 dark:border-emerald-400'
                    : 'border-[#DDD4CA] dark:border-[#3A3035] hover:border-[#0F5C4D]/60'
                }`}
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChangeValue(item.label);
                    setOpen(false);
                  }}
                  className="flex-1 min-w-0 min-h-0 py-0.5 text-right text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-tight break-words"
                >
                  {item.label}
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    dismissFieldSuggestion(fieldKey, item.label, item.historicalCount);
                    if (normalizeSuggestionTerm(value) === item.norm) {
                      onChangeValue('');
                    }
                  }}
                  aria-label={`إزالة ${item.label}`}
                  title="حذف من الاقتراحات"
                  className="w-5 h-5 min-h-0 min-w-0 rounded-md bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 dark:bg-red-950/60 dark:hover:bg-red-900/70 dark:border-red-800 dark:text-red-300 flex items-center justify-center shrink-0 transition-colors"
                >
                  <X className="w-3 h-3" strokeWidth={2.5} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface YesNoChoiceProps {
  id: string;
  label: string;
  yesLabel?: string;
  noLabel?: string;
  value: boolean | null;
  onChange: (val: boolean) => void;
  error?: string;
  invertTone?: boolean;
}

function YesNoChoice({
  id,
  label,
  yesLabel = 'نعم',
  noLabel = 'لا',
  value,
  onChange,
  error,
  invertTone = false,
}: YesNoChoiceProps) {
  const idleClass =
    'bg-white dark:bg-[#181316] border border-[#D8D0C6] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0] shadow-sm hover:border-[#0F5C4D]/50';

  const yesSelectedClass = invertTone
    ? 'bg-white dark:bg-[#2B1F10] border-2 border-amber-600 ring-2 ring-amber-500/30 text-amber-700 dark:text-amber-300 shadow-sm'
    : 'bg-white dark:bg-[#10291E] border-2 border-emerald-600 ring-2 ring-emerald-500/30 text-emerald-700 dark:text-emerald-300 shadow-sm';

  const noSelectedClass = invertTone
    ? 'bg-white dark:bg-[#10291E] border-2 border-emerald-600 ring-2 ring-emerald-500/30 text-emerald-700 dark:text-emerald-300 shadow-sm'
    : 'bg-white dark:bg-[#2C1418] border-2 border-red-600 ring-2 ring-red-500/30 text-red-700 dark:text-red-300 shadow-sm';

  return (
    <div id={id} tabIndex={-1} className="w-full min-w-0 space-y-2.5 focus:outline-none">
      <div className="text-right text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug">
        {label} *
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onChange(true)}
          aria-pressed={value === true}
          className={`w-full min-h-[62px] px-4 py-3 rounded-xl text-lg sm:text-xl font-extrabold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
            value === true ? yesSelectedClass : idleClass
          }${error && value === null ? ' border-red-500 dark:border-red-400' : ''}`}
        >
          {value === true && <Check className="w-5 h-5 shrink-0" strokeWidth={2.8} />}
          <span>{yesLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          aria-pressed={value === false}
          className={`w-full min-h-[62px] px-4 py-3 rounded-xl text-lg sm:text-xl font-extrabold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
            value === false ? noSelectedClass : idleClass
          }${error && value === null ? ' border-red-500 dark:border-red-400' : ''}`}
        >
          {value === false && <Check className="w-5 h-5 shrink-0" strokeWidth={2.8} />}
          <span>{noLabel}</span>
        </button>
      </div>
      <FieldError message={error} />
    </div>
  );
}

interface ReportSyncStatus {
  status: 'saving' | 'saved' | 'failed';
  error?: string;
}

export interface MovementReportViewProps {
  user: Account;
  serverReports: MovementReport[];
  savedPlaces: string[];
  savedClients: string[];
  clientLocations: ClientLocation[];
  sessionToken: () => string;
  onUpsertLocalReport: (report: MovementReport) => void;
  onToast: (
    msg: string,
    type?: 'success' | 'error' | 'warning' | 'info',
    duration?: number
  ) => void;
  online?: boolean;
  syncing?: boolean;
  lastUpdate?: string;
  themeMode?: 'light' | 'dark';
  onHome?: () => void;
  onRefresh?: () => void;
  onToggleTheme?: () => void;
  onProfile?: () => void;
}

export function MovementReportView({
  user,
  serverReports,
  savedPlaces,
  savedClients,
  clientLocations,
  sessionToken,
  onUpsertLocalReport,
  onToast,
  online = true,
  syncing = false,
  lastUpdate = '',
  themeMode = 'light',
  onHome,
  onRefresh,
  onToggleTheme,
  onProfile,
}: MovementReportViewProps) {
  const [selectedType, setSelectedType] = useState<MovementReportType | null>(null);

  // Departure fields — all choices empty on entry
  const [moved, setMoved] = useState<boolean | null>(null);
  const [destinationTo, setDestinationTo] = useState('');
  const [orderClient, setOrderClient] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [papersOk, setPapersOk] = useState<boolean | null>(null);
  const [licencesOk, setLicencesOk] = useState<boolean | null>(null);

  // Return fields — all choices empty on entry
  const [returned, setReturned] = useState<boolean | null>(null);
  const [hasProblems, setHasProblems] = useState<boolean | null>(null);

  // Shared fields
  const [notes, setNotes] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);

  // Validation & submit state
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [savedNoticeId, setSavedNoticeId] = useState('');
  const draftIdRef = useRef<string>(newMovementReportId());
  const confirmedAtRef = useRef<string>('');
  const savedSignatureRef = useRef<string>('');
  const savedReportRef = useRef<MovementReport | null>(null);

  // Per-report sync badges for immediate follow-up block
  const [syncMap, setSyncMap] = useState<Record<string, ReportSyncStatus>>({});

  // Speech dictation state
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [micError, setMicError] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const notesBaseRef = useRef('');

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const stopDictation = useCallback((abort = false) => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (abort) rec.abort();
        else rec.stop();
      } catch {
        // Ignore stop race
      }
    }
    setListening(false);
    setInterimText('');
  }, []);

  useEffect(() => {
    return () => {
      stopDictation(true);
    };
  }, [stopDictation]);

  const toggleDictation = useCallback(() => {
    if (listening) {
      stopDictation(false);
      return;
    }
    const SR = getSpeechRecognitionCtor();
    if (!SR) {
      setMicError('الإملاء الصوتي غير مدعوم في هذا المتصفح.');
      return;
    }
    setMicError('');
    notesBaseRef.current = notes.trim();
    try {
      const rec = new SR();
      rec.lang = 'ar-EG';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;
      setListening(true);
      setInterimText('');

      let finalCollected = '';
      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const item = event.results[i];
          const text = String(item?.[0]?.transcript || '').trim();
          if (!text) continue;
          if (item?.isFinal) {
            finalCollected = `${finalCollected} ${text}`.replace(/\s+/g, ' ').trim();
          } else {
            interim = `${interim} ${text}`.replace(/\s+/g, ' ').trim();
          }
        }
        const combined = [notesBaseRef.current, finalCollected]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (finalCollected) {
          setNotes(combined);
          setErrors((prev) => {
            if (!prev.notes) return prev;
            const next = {...prev};
            delete next.notes;
            return next;
          });
        }
        setInterimText(interim);
      };

      rec.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'no-speech') return;
        stopDictation(true);
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setMicError('اسمح للمتصفح باستخدام المايك من إعدادات الموقع.');
        } else {
          setMicError('تعذر تشغيل الإملاء الصوتي الآن. حاول مرة أخرى.');
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        setInterimText('');
      };

      rec.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setInterimText('');
      setMicError('تعذر تشغيل المايك. تأكد من صلاحيات المتصفح.');
    }
  }, [listening, notes, stopDictation]);

  const resetForm = useCallback(() => {
    stopDictation(true);
    setMoved(null);
    setDestinationTo('');
    setOrderClient('');
    setVehicleType('');
    setPapersOk(null);
    setLicencesOk(null);
    setReturned(null);
    setHasProblems(null);
    setNotes('');
    setPhotoDataUrl('');
    setPhotoMenuOpen(false);
    setErrors({});
    setSubmitError('');
    setSavedNoticeId('');
    setMicError('');
    draftIdRef.current = newMovementReportId();
    confirmedAtRef.current = '';
    savedSignatureRef.current = '';
    savedReportRef.current = null;
  }, [stopDictation]);

  const selectType = (type: MovementReportType) => {
    resetForm();
    setSelectedType(type);
  };

  const handleBackToChoice = () => {
    stopDictation(true);
    setSelectedType(null);
    setPhotoMenuOpen(false);
    setErrors({});
    setSubmitError('');
    setSavedNoticeId('');
  };

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = {...prev};
      delete next[key];
      return next;
    });
  };

  const placeSuggestions = useMemo(() => {
    const dispatchSinglePlaces = readDispatchSinglePlaces();
    const fromReports = serverReports.map((r) => r.destinationTo || '');
    return dedupeStrings([
      ...fromReports,
      ...savedPlaces,
      ...dispatchSinglePlaces,
      ...DEFAULT_SINGLE_PLACES,
    ]);
  }, [savedPlaces, serverReports]);

  const clientSuggestions = useMemo(() => {
    const fromLocations = clientLocations.map((c) => c.clientName || '');
    const fromReports = serverReports.map((r) => r.orderClient || '');
    return dedupeStrings([...fromReports, ...savedClients, ...fromLocations]);
  }, [clientLocations, savedClients, serverReports]);

  const vehicleTypeSuggestions = useMemo(() => {
    const customTypes = readDispatchVehicleTypes();
    const fromReports = serverReports.map((r) => r.vehicleType || '');
    return dedupeStrings([...DEFAULT_VEHICLE_TYPES, ...customTypes, ...fromReports]);
  }, [serverReports]);

  const handlePhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setPhotoMenuOpen(false);
    if (!file) return;
    setPhotoBusy(true);
    try {
      const result = await readProofImage(file, {allowRawFallback: false});
      if (!result.dataUrl) {
        throw new Error('تعذر قراءة الصورة.');
      }
      setPhotoDataUrl(result.dataUrl);
    } catch (err: any) {
      onToast(err?.message || 'تعذر تجهيز الصورة. جرب صورة أخرى.', 'error');
    } finally {
      setPhotoBusy(false);
    }
  };

  const buildPayloadSignature = useCallback(
    (type: MovementReportType) =>
      JSON.stringify({
        type,
        moved,
        destinationTo: destinationTo.trim(),
        orderClient: orderClient.trim(),
        vehicleType: vehicleType.trim(),
        papersOk,
        licencesOk,
        returned,
        hasProblems,
        notes: notes.trim(),
        photoLen: photoDataUrl.length,
      }),
    [destinationTo, hasProblems, licencesOk, moved, notes, orderClient, papersOk, photoDataUrl.length, returned, vehicleType]
  );

  const validate = (type: MovementReportType): boolean => {
    const next: Record<string, string> = {};
    let firstFieldId = '';
    const flag = (key: string, fieldId: string, message: string) => {
      next[key] = message;
      if (!firstFieldId) firstFieldId = fieldId;
    };

    if (type === 'departure') {
      if (moved === null) {
        flag('moved', 'mrMovedField', 'اختر نعم أو لا لبند «تم التحرك».');
      }
      if (moved === true && !destinationTo.trim()) {
        flag('destinationTo', 'mrDestinationInput', 'اكتب الوجهة إلى.');
      }
      if (papersOk === null) {
        flag('papersOk', 'mrPapersField', 'اختر نعم أو لا لبند «تم التأكيد على أوراق السيارة».');
      }
      if (licencesOk === null) {
        flag('licencesOk', 'mrLicencesField', 'اختر نعم أو لا لبند «تم التأكيد على الرخص».');
      }
      const negativeItems: string[] = [];
      if (moved === false) negativeItems.push('تم التحرك');
      if (papersOk === false) negativeItems.push('أوراق السيارة');
      if (licencesOk === false) negativeItems.push('الرخص');
      if (negativeItems.length > 0 && !notes.trim()) {
        flag(
          'notes',
          'mrNotesInput',
          `لازم تكتب السبب في الملاحظات عشان اخترت «لا» في: ${negativeItems.join('، ')}.`
        );
      }
    } else {
      if (returned === null) {
        flag('returned', 'mrReturnedField', 'اختر نعم أو لا لبند «تم العودة».');
      }
      if (hasProblems === null) {
        flag('hasProblems', 'mrProblemsField', 'اختر آه أو لأ لبند المشاكل.');
      }
    }

    setErrors(next);
    if (firstFieldId) {
      scrollToField(firstFieldId);
      return false;
    }
    return true;
  };

  const openSystemShare = useCallback(
    async (report: MovementReport) => {
      const shareText = buildMovementShareText(report);
      const title = report.type === 'departure' ? 'تم التحرك' : 'تم العودة';
      const attachments = report.photoDataUrl
        ? [
            {
              dataUrl: report.photoDataUrl,
              filename: `${report.type === 'departure' ? 'movement' : 'return'}_${report.day}.jpg`,
            },
          ]
        : undefined;
      const result = await triggerUniversalShare({
        title,
        text: shareText,
        attachments,
      });
      if (result === 'fallback') {
        onToast('تم الحفظ ونسخ نص المشاركة. يمكنك لصقه في التطبيق الذي تريده.', 'info', 4500);
      } else if (result === 'shared') {
        onToast('تم حفظ البلاغ ومشاركته بنجاح.', 'success');
      }
    },
    [onToast]
  );

  const handleSubmitAndShare = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedType || submitting) return;
    stopDictation(false);
    setSubmitError('');

    if (!validate(selectedType)) return;

    const currentSignature = buildPayloadSignature(selectedType);
    if (savedSignatureRef.current === currentSignature && savedReportRef.current) {
      await openSystemShare(savedReportRef.current);
      return;
    }

    const reportId = draftIdRef.current || newMovementReportId();
    draftIdRef.current = reportId;
    const isConfirmedYes = selectedType === 'departure' ? moved === true : returned === true;
    const reportedAt =
      isConfirmedYes && confirmedAtRef.current
        ? confirmedAtRef.current
        : new Date().toISOString();
    const day = getTodayDateString();

    const localRecord: MovementReport = {
      id: reportId,
      type: selectedType,
      repName: String(user.name || '').trim(),
      ownerPhone: user.phone || '',
      reportedAt,
      moved: selectedType === 'departure' ? moved : null,
      destinationTo: selectedType === 'departure' ? destinationTo.trim() : '',
      orderClient: selectedType === 'departure' ? orderClient.trim() : '',
      vehicleType: selectedType === 'departure' ? vehicleType.trim() : '',
      papersOk: selectedType === 'departure' ? papersOk : null,
      licencesOk: selectedType === 'departure' ? licencesOk : null,
      returned: selectedType === 'return' ? returned : null,
      hasProblems: selectedType === 'return' ? hasProblems : null,
      notes: notes.trim(),
      photoDataUrl: photoDataUrl || '',
      photoUrl: '',
      source: 'web',
      day,
    };

    // Immediate local follow-up record before syncing
    onUpsertLocalReport(localRecord);
    setSyncMap((prev) => ({...prev, [reportId]: {status: 'saving'}}));
    setSubmitting(true);

    const apiPayload = {
      id: localRecord.id,
      type: localRecord.type,
      repName: localRecord.repName,
      reportedAt: localRecord.reportedAt,
      moved: localRecord.moved,
      destinationTo: localRecord.destinationTo,
      orderClient: localRecord.orderClient,
      vehicleType: localRecord.vehicleType,
      papersOk: localRecord.papersOk,
      licencesOk: localRecord.licencesOk,
      returned: localRecord.returned,
      hasProblems: localRecord.hasProblems,
      notes: localRecord.notes,
      photoDataUrl: localRecord.photoDataUrl || '',
      source: 'web',
      day: localRecord.day,
    };

    try {
      const token = sessionToken();
      const res = await apiPost<{
        ok: boolean;
        id?: string;
        photoUrl?: string;
        error?: string;
      }>('add_movement_report', apiPayload, token);

      if (!res?.ok) {
        throw new Error(res?.error || 'تعذر حفظ البلاغ على الخادم.');
      }

      const savedRecord: MovementReport = {
        ...localRecord,
        id: res.id || localRecord.id,
        photoUrl: res.photoUrl || localRecord.photoUrl || '',
      };

      onUpsertLocalReport(savedRecord);
      setSyncMap((prev) => ({...prev, [savedRecord.id]: {status: 'saved'}}));
      savedSignatureRef.current = currentSignature;
      savedReportRef.current = savedRecord;
      setSavedNoticeId(savedRecord.id);

      if (selectedType === 'departure') {
        if (localRecord.destinationTo) {
          recordFieldSuggestion('movementReport:destination', localRecord.destinationTo);
        }
        if (localRecord.orderClient) {
          recordFieldSuggestion('movementReport:orderClient', localRecord.orderClient);
        }
        if (localRecord.vehicleType) {
          recordFieldSuggestion('movementReport:vehicleType', localRecord.vehicleType);
        }
      }

      await openSystemShare(savedRecord);
    } catch (err: any) {
      const errMsg = err?.message || 'تعذر حفظ ومزامنة البلاغ. تأكد من الاتصال وحاول تاني.';
      setSubmitError(errMsg);
      setSyncMap((prev) => ({
        ...prev,
        [reportId]: {status: 'failed', error: errMsg},
      }));
      onToast(errMsg, 'error', 5000);
    } finally {
      setSubmitting(false);
    }
  };

  const recentReports = useMemo(() => {
    return [...serverReports]
      .sort((a, b) =>
        String(b.reportedAt || b.day || '').localeCompare(String(a.reportedAt || a.day || ''))
      )
      .slice(0, 10);
  }, [serverReports]);

  const needsReasonForNo =
    selectedType === 'departure' &&
    (moved === false || papersOk === false || licencesOk === false);

  const returnPreviewText = useMemo(
    () =>
      buildMovementShareText({
        type: 'return',
        destinationTo: '',
        orderClient: '',
        vehicleType: '',
        papersOk: null,
        licencesOk: null,
        hasProblems,
        notes,
      }),
    [hasProblems, notes]
  );

  return (
    <div dir="rtl" className="max-w-2xl mx-auto space-y-5 pb-10">
      {/* Dark Green App Bar (uses div[role="banner"] so global light-mode header CSS never washes it out) */}
      <div className="space-y-2">
        <div
          role="banner"
          className="rounded-2xl bg-gradient-to-l from-[#0A3A31] via-[#0F4D42] to-[#115E50] text-white px-3.5 py-3 shadow-md flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <span
              dir="ltr"
              className="block text-[10px] sm:text-xs font-black tracking-[0.14em] text-amber-300 leading-none"
            >
              TAGADDOD · DELTA
            </span>
            <span className="block text-base sm:text-lg font-extrabold text-white leading-tight mt-0.5 truncate">
              مشغلي الحركة
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onHome}
              aria-label="الرجوع للصفحة الرئيسية"
              title="الرئيسية"
              className="w-10 h-10 rounded-full border border-white/35 bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <Home className="w-[18px] h-[18px]" strokeWidth={2.3} />
            </button>
            <button
              type="button"
              onClick={onRefresh}
              aria-label="تحديث البيانات"
              title="تحديث"
              className="w-10 h-10 rounded-full border border-white/35 bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <RefreshCw
                className={`w-[18px] h-[18px] ${syncing ? 'animate-spin' : ''}`}
                strokeWidth={2.3}
              />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={themeMode === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
              title={themeMode === 'dark' ? 'نهاري' : 'ليلي'}
              className="w-10 h-10 rounded-full border border-white/35 bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              {themeMode === 'dark' ? (
                <Sun className="w-[18px] h-[18px]" strokeWidth={2.3} />
              ) : (
                <Moon className="w-[18px] h-[18px]" strokeWidth={2.3} />
              )}
            </button>
            <button
              type="button"
              onClick={onProfile}
              aria-label="حسابي"
              title="الحساب"
              className="w-10 h-10 rounded-full border border-white/35 bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <User className="w-[18px] h-[18px]" strokeWidth={2.3} />
            </button>
          </div>
        </div>

        {/* Status Pill Below the Bar */}
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] sm:text-xs font-bold bg-white dark:bg-[#132B2F] border border-[#DDD4CA] dark:border-[#255057] text-[#1E1A18] dark:text-[#E6F2F0] shadow-xs">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncing
                  ? 'bg-amber-500 animate-pulse'
                  : online
                    ? 'bg-emerald-500'
                    : 'bg-red-500'
              }`}
            />
            <span>
              {syncing
                ? 'جاري التحديث...'
                : `${online ? 'متصل' : 'غير متصل'}${lastUpdate ? ` · آخر تحديث: ${lastUpdate}` : ''}`}
            </span>
          </span>
        </div>
      </div>

      {/* Screen Header (keeps day-mode contrast fix on title and subtitle) */}
      <header className="rounded-3xl border border-[#E5D8CC] dark:border-transparent bg-gradient-to-bl from-[#162146] via-[#3A112D] to-[#6b102e] text-[#1E1A18] dark:text-white p-5 sm:p-6 shadow-md">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[#6b102e]/10 border border-[#6b102e]/20 dark:bg-white/15 dark:border-white/25 flex items-center justify-center shrink-0">
            {selectedType === 'return' ? (
              <Home className="w-6 h-6 text-emerald-700 dark:text-emerald-300" />
            ) : (
              <Truck className="w-6 h-6 text-[#6b102e] dark:text-amber-300" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold leading-tight text-[#1E1A18] dark:text-white">
              {selectedType === 'departure'
                ? 'إبلاغ تحرك'
                : selectedType === 'return'
                  ? 'إبلاغ عودة'
                  : 'إبلاغ التحركات'}
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-[#4A433E] dark:text-white/85 mt-0.5 leading-snug">
              {selectedType === 'departure'
                ? 'سجّل تفاصيل خروج السيارة والأوراق والرخص ثم شارك البلاغ'
                : selectedType === 'return'
                  ? 'سجّل تمام العودة وأي مشاكل أو ملاحظات للرحلة ثم شارك البلاغ'
                  : 'اختر نوع البلاغ لتسجيله ومزامنته ومشاركته فوراً'}
            </p>
          </div>
        </div>
      </header>

      {/* Full-page Selection Screen */}
      {!selectedType && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => selectType('departure')}
            className="w-full min-h-[210px] sm:min-h-[240px] rounded-[28px] overflow-hidden border-2 border-[#6b102e]/30 hover:border-[#6b102e] bg-gradient-to-bl from-[#FFF7EC] via-[#FDF2F6] to-[#F7E1E8] dark:from-[#2C141E] dark:via-[#211319] dark:to-[#3A112D] p-6 sm:p-8 flex flex-col items-center justify-center gap-4 shadow-sm hover:shadow-lg active:scale-[0.99] transition-all text-center group"
          >
            <div className="relative flex items-center justify-center w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-br from-[#6b102e] to-[#9b1c43] text-white shadow-lg group-hover:scale-105 transition-transform">
              <Truck className="w-12 h-12 sm:w-14 sm:h-14" strokeWidth={2.2} />
              <span className="absolute -top-2 -start-2 w-9 h-9 rounded-full bg-amber-400 text-[#1E171A] flex items-center justify-center shadow-md">
                <ArrowUpLeft className="w-5 h-5" strokeWidth={2.6} />
              </span>
            </div>
            <div className="space-y-1">
              <span className="block text-3xl sm:text-4xl font-black text-[#6b102e] dark:text-amber-300 tracking-tight">
                تحرك
              </span>
              <span className="block text-xs sm:text-sm font-bold text-[#4A433E] dark:text-[#E5DDD5]">
                إبلاغ خروج السيارة والوجهة والأوراق والرخص
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectType('return')}
            className="w-full min-h-[210px] sm:min-h-[240px] rounded-[28px] overflow-hidden border-2 border-emerald-600/30 hover:border-emerald-600 bg-gradient-to-bl from-[#F0FDF7] via-[#E6FBF1] to-[#D1FAE5] dark:from-[#0E241A] dark:via-[#10291E] dark:to-[#133526] p-6 sm:p-8 flex flex-col items-center justify-center gap-4 shadow-sm hover:shadow-lg active:scale-[0.99] transition-all text-center group"
          >
            <div className="relative flex items-center justify-center w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-lg group-hover:scale-105 transition-transform">
              <Home className="w-12 h-12 sm:w-14 sm:h-14" strokeWidth={2.2} />
              <span className="absolute -top-2 -end-2 w-9 h-9 rounded-full bg-white text-emerald-700 flex items-center justify-center shadow-md">
                <CornerDownRight className="w-5 h-5" strokeWidth={2.6} />
              </span>
            </div>
            <div className="space-y-1">
              <span className="block text-3xl sm:text-4xl font-black text-emerald-800 dark:text-emerald-300 tracking-tight">
                عودة
              </span>
              <span className="block text-xs sm:text-sm font-bold text-[#2F4A40] dark:text-[#D2EDE2]">
                إبلاغ تمام العودة والمشاكل وملاحظات الرحلة
              </span>
            </div>
          </button>
        </div>
      )}

      {/* Departure / Return Form */}
      {selectedType && (
        <form onSubmit={handleSubmitAndShare} noValidate className="space-y-6">
          {/* Full-width «تغيير» row at top of the form */}
          <button
            type="button"
            onClick={handleBackToChoice}
            className="w-full min-h-[52px] px-4 py-3 rounded-xl bg-white dark:bg-[#181316] border border-[#D8D0C6] dark:border-[#3A3035] shadow-sm hover:border-[#0F5C4D]/60 text-[#1E1A18] dark:text-[#F5F2F0] text-base font-extrabold flex items-center justify-between gap-2 transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-[#0F5C4D] dark:text-emerald-300 shrink-0" />
              <span>تغيير</span>
            </span>
            <span className="text-xs sm:text-sm font-bold text-[#6B5F58] dark:text-[#C4B8B0]">
              {selectedType === 'departure' ? 'بلاغ تحرك' : 'بلاغ عودة'}
            </span>
          </button>

          {selectedType === 'departure' ? (
            <>
              {/* 1. تم التحرك */}
              <YesNoChoice
                id="mrMovedField"
                label="تم التحرك"
                value={moved}
                onChange={(val) => {
                  setMoved(val);
                  if (val && !confirmedAtRef.current) {
                    confirmedAtRef.current = new Date().toISOString();
                  }
                  clearError('moved');
                  clearError('notes');
                  if (!val) clearError('destinationTo');
                }}
                error={errors.moved}
              />

              {/* 2. الوجهة إلى */}
              <div className="w-full min-w-0 space-y-2.5">
                <label
                  htmlFor="mrDestinationInput"
                  className="block text-right text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug"
                >
                  الوجهة إلى {moved === true ? '*' : ''}
                </label>
                <TapSuggestionField
                  id="mrDestinationInput"
                  fieldKey="movementReport:destination"
                  value={destinationTo}
                  onChangeValue={(val) => {
                    setDestinationTo(val);
                    clearError('destinationTo');
                  }}
                  suggestions={placeSuggestions}
                  placeholder="اضغط لاختيار الوجهة أو اكتب مكانًا جديدًا"
                  hasError={Boolean(errors.destinationTo)}
                />
                <FieldError message={errors.destinationTo} />
              </div>

              {/* 3. الأوردر إيه (اختياري) */}
              <div className="w-full min-w-0 space-y-2.5">
                <label
                  htmlFor="mrOrderClientInput"
                  className="block text-right text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug"
                >
                  الأوردر إيه (اختياري)
                </label>
                <TapSuggestionField
                  id="mrOrderClientInput"
                  fieldKey="movementReport:orderClient"
                  value={orderClient}
                  onChangeValue={setOrderClient}
                  suggestions={clientSuggestions}
                  placeholder="اضغط لاختيار العميل أو اكتب عميلًا جديدًا"
                />
              </div>

              {/* 4. اتحركت بإيه */}
              <div className="w-full min-w-0 space-y-2.5">
                <label
                  htmlFor="mrVehicleTypeInput"
                  className="block text-right text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug"
                >
                  اتحركت بإيه
                </label>
                <TapSuggestionField
                  id="mrVehicleTypeInput"
                  fieldKey="movementReport:vehicleType"
                  value={vehicleType}
                  onChangeValue={setVehicleType}
                  suggestions={vehicleTypeSuggestions}
                  placeholder="اضغط لاختيار نوع العربية أو اكتب نوعًا جديدًا"
                />
              </div>

              {/* 5. تم التأكيد على أوراق السيارة */}
              <YesNoChoice
                id="mrPapersField"
                label="تم التأكيد على أوراق السيارة"
                value={papersOk}
                onChange={(val) => {
                  setPapersOk(val);
                  clearError('papersOk');
                  clearError('notes');
                }}
                error={errors.papersOk}
              />

              {/* 6. تم التأكيد على الرخص */}
              <YesNoChoice
                id="mrLicencesField"
                label="تم التأكيد على الرخص"
                value={licencesOk}
                onChange={(val) => {
                  setLicencesOk(val);
                  clearError('licencesOk');
                  clearError('notes');
                }}
                error={errors.licencesOk}
              />
            </>
          ) : (
            <>
              {/* Return 1. تم العودة */}
              <YesNoChoice
                id="mrReturnedField"
                label="تم العودة"
                value={returned}
                onChange={(val) => {
                  setReturned(val);
                  if (val && !confirmedAtRef.current) {
                    confirmedAtRef.current = new Date().toISOString();
                  }
                  clearError('returned');
                }}
                error={errors.returned}
              />

              {/* Return 2. هل في مشاكل */}
              <YesNoChoice
                id="mrProblemsField"
                label="هل في مشاكل قابلتك في الأوردر أو في المعدات اللي كانت معاك؟"
                yesLabel="آه"
                noLabel="لأ"
                invertTone
                value={hasProblems}
                onChange={(val) => {
                  setHasProblems(val);
                  clearError('hasProblems');
                }}
                error={errors.hasProblems}
              />
            </>
          )}

          {/* Notes + Dark Green Pill «اكتب بصوتك» */}
          <div className="w-full min-w-0 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="mrNotesInput"
                className="text-right text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug"
              >
                {selectedType === 'departure' ? 'ملاحظات' : 'ملاحظات الرحلة'}
                {needsReasonForNo ? ' *' : ''}
              </label>

              <button
                type="button"
                onClick={toggleDictation}
                aria-label={listening ? 'إيقاف الإملاء الصوتي' : 'اكتب بصوتك'}
                className={`px-4 py-2 min-h-[42px] rounded-full text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm shrink-0 transition-all ${
                  listening
                    ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse'
                    : 'bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white'
                }`}
              >
                {listening ? (
                  <>
                    <MicOff className="w-4 h-4 shrink-0" />
                    <span>إيقاف</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 shrink-0" />
                    <span>اكتب بصوتك</span>
                  </>
                )}
              </button>
            </div>

            <textarea
              id="mrNotesInput"
              rows={4}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                clearError('notes');
              }}
              placeholder={
                selectedType === 'departure'
                  ? needsReasonForNo
                    ? 'سبب أي «لا» يتكتب هنا، أو دوس المايك واتكلم'
                    : 'اكتب أي ملاحظات أو دوس المايك واتكلم'
                  : 'مشاكل معدة / عربية / أثناء الرحلة / عند العميل أو المصنع، أو دوس المايك واتكلم'
              }
              className={`w-full min-w-0 p-4 min-h-[112px] text-base sm:text-lg font-medium bg-white dark:bg-[#141012] border border-[#D8D0C6] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#8A7F78] dark:placeholder:text-[#8E8288] shadow-xs focus:outline-none focus:border-[#0F5C4D] focus:ring-2 focus:ring-[#0F5C4D]/20 resize-y${invalidFieldClass(Boolean(errors.notes))}`}
            />

            {listening && (
              <p className="text-sm font-bold text-[#0F5C4D] dark:text-emerald-300">
                جاري الاستماع... {interimText || 'تحدث الآن'}
              </p>
            )}
            <FieldError message={micError} />
            <FieldError message={errors.notes} />
          </div>

          {/* Photo upload */}
          <div className="w-full min-w-0 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-right text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug">
                {selectedType === 'return' ? 'صور مع الملاحظات' : 'ضيف صورة (اختياري)'}
              </span>
              {photoBusy && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F5C4D] dark:text-emerald-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>جاري تجهيز الصورة...</span>
                </span>
              )}
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoPicked}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoPicked}
              className="hidden"
            />

            {!photoDataUrl ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => setPhotoMenuOpen((prev) => !prev)}
                  className="w-full min-h-[56px] px-4 py-3 rounded-xl bg-white dark:bg-[#181316] border border-[#D8D0C6] dark:border-[#3A3035] hover:border-[#0F5C4D] shadow-sm text-[#1E1A18] dark:text-[#F5F2F0] text-base sm:text-lg font-extrabold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
                >
                  <Camera className="w-5 h-5 text-[#0F5C4D] dark:text-emerald-300 shrink-0" />
                  <span>ضيف صورة (كاميرا / معرض)</span>
                </button>

                {photoMenuOpen && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => cameraInputRef.current?.click()}
                      className="min-h-[52px] px-3 py-2.5 rounded-xl bg-white dark:bg-[#1E191C] border border-[#0F5C4D]/45 text-[#0F5C4D] dark:text-emerald-300 text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-xs hover:bg-[#F0FAF7] dark:hover:bg-[#10291E] transition-colors"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>كاميرا</span>
                    </button>
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => galleryInputRef.current?.click()}
                      className="min-h-[52px] px-3 py-2.5 rounded-xl bg-white dark:bg-[#1E191C] border border-[#D8D0C6] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0] text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-xs hover:border-[#0F5C4D]/60 transition-colors"
                    >
                      <ImageIcon className="w-4 h-4 shrink-0" />
                      <span>معرض</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="relative rounded-2xl overflow-hidden border border-[#D8D0C6] dark:border-[#3A3035] bg-white dark:bg-[#141012] shadow-sm">
                <img
                  src={photoDataUrl}
                  alt="معاينة الصورة المرفقة"
                  className="w-full max-h-64 object-contain bg-black/5"
                />
                <button
                  type="button"
                  onClick={() => {
                    setPhotoDataUrl('');
                    setPhotoMenuOpen(false);
                  }}
                  className="absolute top-2.5 end-2.5 px-3 py-1.5 min-h-[38px] rounded-xl bg-red-600/95 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-md"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف الصورة</span>
                </button>
              </div>
            )}
          </div>

          {/* Return Form Read-Only Share Message Preview */}
          {selectedType === 'return' && (
            <div className="w-full min-w-0 rounded-2xl bg-white dark:bg-[#181316] border border-[#D8D0C6] dark:border-[#3A3035] p-4 space-y-2 shadow-sm">
              <div className="text-right text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                الرسالة اللي هتتبعت:
              </div>
              <div
                aria-readonly="true"
                className="rounded-xl bg-[#FAF8F5] dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2F272B] p-3.5 text-sm sm:text-base font-bold text-[#1E1A18] dark:text-[#EDE6DF] whitespace-pre-line leading-relaxed select-text"
              >
                {returnPreviewText}
              </div>
            </div>
          )}

          {/* Sync failure message + Retry */}
          {submitError && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-700 space-y-2.5"
            >
              <div className="flex items-start gap-2 text-xs sm:text-sm font-extrabold text-red-800 dark:text-red-200 leading-snug">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitAndShare()}
                className="px-4 py-2 min-h-[42px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <RotateCcw className="w-4 h-4" />
                <span>حاول تاني</span>
              </button>
            </div>
          )}

          {/* Success confirmation after saving */}
          {savedNoticeId && !submitError && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>تم الحفظ والمزامنة بنجاح.</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                }}
                className="px-3 py-1.5 min-h-[36px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
              >
                بلاغ جديد
              </button>
            </div>
          )}

          {/* Single Action Button: مشاركة */}
          <button
            type="submit"
            disabled={submitting || photoBusy}
            className="w-full min-h-[58px] px-6 py-3.5 rounded-xl bg-gradient-to-l from-[#6b102e] to-[#8f183d] hover:from-[#5a0d27] hover:to-[#7a1333] text-white text-lg font-extrabold shadow-md inline-flex items-center justify-center gap-2.5 active:scale-[0.99] transition-all disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>جاري الحفظ...</span>
              </>
            ) : (
              <>
                <Share2 className="w-5 h-5" />
                <span>مشاركة</span>
              </>
            )}
          </button>
        </form>
      )}

      {/* Follow-up Block */}
      {recentReports.length > 0 && (
        <section className="rounded-3xl bg-white dark:bg-[#181316] border border-[#DDD4CA] dark:border-[#3A3035] p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              متابعة البلاغات المسجلة
            </h2>
            <span className="text-xs font-bold text-[#6B5F58] dark:text-[#C4B8B0] font-mono-tabular">
              {recentReports.length}
            </span>
          </div>

          <div className="space-y-2.5">
            {recentReports.map((rep) => {
              const syncState = syncMap[rep.id];
              const isDep = rep.type === 'departure';
              const thumbSrc = rep.photoUrl || rep.photoDataUrl || '';
              return (
                <article
                  key={rep.id}
                  className="p-3 rounded-2xl border border-[#ECE4DC] dark:border-[#2F272B] bg-[#FAF8F5] dark:bg-[#141012] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold ${
                          isDep
                            ? 'bg-[#FDF2F6] text-[#6b102e] dark:bg-[#3A112D] dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        }`}
                      >
                        {isDep ? 'تحرك' : 'عودة'}
                      </span>
                      {rep.day && (
                        <span className="text-xs font-bold text-[#6B5F58] dark:text-[#C4B8B0] font-mono-tabular">
                          {rep.day}
                        </span>
                      )}
                      {formatArabicTime(rep.reportedAt) && (
                        <span className="text-xs font-bold text-[#6B5F58] dark:text-[#C4B8B0]">
                          {formatArabicTime(rep.reportedAt)}
                        </span>
                      )}
                    </div>

                    {syncState?.status === 'saving' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-300">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        جاري الإرسال
                      </span>
                    ) : syncState?.status === 'failed' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-red-700 dark:text-red-300">
                        <AlertCircle className="w-3.5 h-3.5" />
                        فشل الإرسال
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        مسجل
                      </span>
                    )}
                  </div>

                  <div className="text-xs sm:text-sm font-semibold text-[#2A2320] dark:text-[#EDE6DF] space-y-0.5 leading-relaxed">
                    {isDep ? (
                      <>
                        {rep.destinationTo && <p>الوجهة: {rep.destinationTo}</p>}
                        {rep.orderClient && <p>الأوردر: {rep.orderClient}</p>}
                        {rep.vehicleType && <p>العربية: {rep.vehicleType}</p>}
                        <p>
                          تم التحرك: {rep.moved === true ? 'نعم' : rep.moved === false ? 'لا' : '—'} •
                          الأوراق: {rep.papersOk === true ? 'تمام' : rep.papersOk === false ? 'لا' : '—'} •
                          الرخص: {rep.licencesOk === true ? 'تمام' : rep.licencesOk === false ? 'لا' : '—'}
                        </p>
                      </>
                    ) : (
                      <p>
                        تم العودة: {rep.returned === true ? 'نعم' : rep.returned === false ? 'لا' : '—'} •
                        مشاكل: {rep.hasProblems === true ? 'آه' : rep.hasProblems === false ? 'لأ' : '—'}
                      </p>
                    )}
                    {rep.notes && (
                      <p className="text-[#594E47] dark:text-[#C7BBB3]">ملاحظات: {rep.notes}</p>
                    )}
                  </div>

                  {thumbSrc && (
                    <img
                      src={thumbSrc}
                      alt="صورة البلاغ"
                      className="w-20 h-20 object-cover rounded-xl border border-[#DDD4CA] dark:border-[#3A3035]"
                    />
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
