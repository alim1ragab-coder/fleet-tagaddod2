import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Mic,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {Account, DispatchVehicleMapping} from '../types';
import {normalizeArabicText} from '../utils/arabicNormalize';
import {
  findMatchingOpenMovements,
  formatQuantityDisplay,
  formatTime12Ar,
  getLocalDayKey,
  getLocalTimeHHMM,
  loadVoiceMovements,
  mergeVehicleLinesWithReturn,
  parseVoiceSentence,
  sanitizeTimeString,
  saveVoiceMovements,
  summarizeTodayMovements,
  VoiceMovement,
  VoiceRepEntry,
  VoiceVehicleLine,
} from '../utils/dispatchVoice';
import {DEVICE_STATE_UPDATED_EVENT} from '../utils/deviceState';
import {ConfirmModal, ConfirmModalConfig} from './ConfirmModal';

export interface DispatchVoicePanelProps {
  accounts: Account[];
  vehicleTypes: string[];
  savedVehicles: DispatchVehicleMapping[];
  savedReps: Record<string, VoiceRepEntry>;
  savedClients: string[];
  savedPlaces: string[];
  hideTodayTable?: boolean;
  inlineEditor?: boolean;
  externalMovementsVersion?: number;
  autoStartVoice?: boolean;
  onAutoStartConsumed?: () => void;
  onMovementsChange?: (movements: VoiceMovement[]) => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

interface DraftVehicleLine {
  text: string;
  quantityRaw: string;
  unit: string;
}

interface ConfirmDraftState {
  mode: 'depart' | 'return' | 'both';
  showModeToggle: boolean;
  repName: string;
  repPhone: string;
  vehicles: DraftVehicleLine[];
  client: string;
  departedAt: string;
  returnedAt: string;
  sourceSentence: string;
  candidateMovementIds: string[];
  selectedMovementId: string;
  noOpenMatchWarning: boolean;
}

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

const MAX_RECORD_SECONDS = 180;
const SILENCE_STOP_MS = 4000;
const SILENCE_CHECK_INTERVAL_MS = 100;
const NOISE_CALIBRATION_MS = 400;
const SPEECH_MIN_RMS_THRESHOLD = 0.018;
const SPEECH_MAX_RMS_THRESHOLD = 0.055;
const PARSE_TIMEOUT_MS = 12000;
const PARSE_LIST_TIMEOUT_MS = 20000;

interface GeminiParsedVehicle {
  text?: string;
  quantity?: number | null;
  unit?: string | null;
}

interface GeminiParsedVoiceResponse {
  intent?: 'depart' | 'return';
  repName?: string;
  vehicles?: GeminiParsedVehicle[];
  destination?: string;
  client?: string;
  departedAt?: string;
  returnedAt?: string;
}

interface GeminiParsedListMovement {
  repName?: string;
  vehicles?: GeminiParsedVehicle[];
  destination?: string;
  client?: string;
  departedAt?: string;
  returnedAt?: string;
  closed?: boolean;
}

interface PastePreviewRow {
  id: string;
  repName: string;
  vehiclesText: string;
  originalVehiclesText: string;
  originalVehicles: VoiceVehicleLine[];
  client: string;
  departedAt: string;
  returnedAt: string;
  closed: boolean;
  rawLine: string;
}

function formatVehiclesForPreviewInput(vehicles: VoiceVehicleLine[]): string {
  return vehicles
    .map((v) => {
      const qty =
        v.quantityText ||
        (v.quantity !== undefined ? formatQuantityDisplay(v.quantity, v.unit) : '');
      if (v.text && qty) return `${v.text} (${qty})`;
      return v.text || qty;
    })
    .filter(Boolean)
    .join(' + ');
}

function buildFallbackPreviewRows(rawText: string): PastePreviewRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line, idx) => ({
    id: `pl_${Date.now()}_${idx}`,
    repName: '',
    vehiclesText: line,
    originalVehiclesText: line,
    originalVehicles: [{text: line}],
    client: '',
    departedAt: '',
    returnedAt: '',
    closed: false,
    rawLine: line,
  }));
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function hasMediaRecorderSupport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  );
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // تجاهل أي نوع غير مدعوم
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx !== -1) {
        resolve(result.slice(commaIdx + 1));
      } else {
        resolve(result);
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة التسجيل'));
    reader.readAsDataURL(blob);
  });
}

function formatRecordTimer(seconds: number): string {
  const safe = Math.max(0, Math.min(MAX_RECORD_SECONDS, Math.floor(seconds)));
  const m = Math.floor(safe / 60);
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function normalizeSimpleArabic(raw: string): string {
  return String(raw || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function toDraftVehicle(line: VoiceVehicleLine): DraftVehicleLine {
  return {
    text: line.text || '',
    quantityRaw:
      line.quantity !== undefined && Number.isFinite(line.quantity)
        ? String(line.quantity)
        : '',
    unit: line.unit || '',
  };
}

function toStoredVehicle(draft: DraftVehicleLine): VoiceVehicleLine | null {
  const text = draft.text.trim();
  const normalizedQty = draft.quantityRaw
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٫،,]/g, '.');
  const parsedQty = normalizedQty ? Number(normalizedQty) : undefined;
  const hasValidQty = parsedQty !== undefined && Number.isFinite(parsedQty) && parsedQty >= 0;
  const unit = draft.unit.trim() || (hasValidQty ? 'طن' : '');

  if (!text && !hasValidQty) return null;

  return {
    text,
    quantity: hasValidQty ? parsedQty : undefined,
    unit: hasValidQty ? unit : undefined,
    quantityText: hasValidQty ? formatQuantityDisplay(parsedQty, unit) : undefined,
  };
}

function createEmptyDraftVehicle(): DraftVehicleLine {
  return {text: '', quantityRaw: '', unit: ''};
}

const WAVE_HEIGHTS = ['h-3', 'h-6', 'h-8', 'h-5', 'h-7', 'h-4'];

export function DispatchVoicePanel({
  accounts,
  vehicleTypes,
  savedVehicles,
  savedReps,
  savedClients,
  savedPlaces,
  hideTodayTable = false,
  inlineEditor = false,
  externalMovementsVersion = 0,
  autoStartVoice = false,
  onAutoStartConsumed,
  onMovementsChange,
  onToast,
}: DispatchVoicePanelProps) {
  const [movements, setMovements] = useState<VoiceMovement[]>(loadVoiceMovements);
  const [mediaRecorderSupported] = useState<boolean>(() => hasMediaRecorderSupport());
  const [speechSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [recordingOpen, setRecordingOpen] = useState(false);
  const [needsMicGesture, setNeedsMicGesture] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [recordingMode, setRecordingMode] = useState<'media' | 'speech'>('media');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micError, setMicError] = useState('');
  const [confirmDraft, setConfirmDraft] = useState<ConfirmDraftState | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteAnalyzing, setPasteAnalyzing] = useState(false);
  const [pasteStep, setPasteStep] = useState<'input' | 'preview'>('input');
  const [pasteNotice, setPasteNotice] = useState('');
  const [pasteRows, setPasteRows] = useState<PastePreviewRow[]>([]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordMimeRef = useRef<string>('audio/webm');
  const recordIntervalRef = useRef<number | null>(null);
  const maxRecordTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const silenceMonitorRef = useRef<number | null>(null);
  const hasSpokenRef = useRef(false);
  const lastSpeechAtRef = useRef(0);
  const micSessionIdRef = useRef(0);
  const autoStartTriggeredRef = useRef(false);
  const autoStartModeRef = useRef(false);
  const finalTextRef = useRef('');
  const interimTextRef = useRef('');
  const userCancelledRef = useRef(false);
  const deniedOrFailedRef = useRef(false);
  const finalizedOnceRef = useRef(false);

  const voiceSupported = mediaRecorderSupported || speechSupported;

  const todayKey = getLocalDayKey();

  const todayMovements = useMemo(() => {
    const keyword = normalizeArabicText('مطاعم');
    return movements.filter((m) => {
      if (m.day !== todayKey) return false;
      const destNorm = normalizeArabicText(String(m.destination || ''));
      return !(destNorm && destNorm.includes(keyword));
    });
  }, [movements, todayKey]);

  const summary = useMemo(() => summarizeTodayMovements(todayMovements), [todayMovements]);

  const inputClass =
    'app-field w-full px-3 py-2.5 min-h-[44px] text-sm sm:text-base font-bold text-[#1E1A18] dark:text-[#F5F2F0]';

  const persistMovements = useCallback((updater: (prev: VoiceMovement[]) => VoiceMovement[]) => {
    setMovements((prev) => {
      const next = updater(prev);
      saveVoiceMovements(next);
      return next;
    });
  }, []);

  useEffect(() => {
    onMovementsChange?.(movements);
  }, [movements, onMovementsChange]);

  useEffect(() => {
    if (externalMovementsVersion > 0) {
      setMovements(loadVoiceMovements());
    }
  }, [externalMovementsVersion]);

  useEffect(() => {
    const onDeviceStateUpdated = (evt: Event) => {
      const keys = (evt as CustomEvent<{keys?: string[]}>)?.detail?.keys;
      if (!Array.isArray(keys)) return;
      if (keys.some((k) => k.startsWith('mv:'))) {
        setMovements(loadVoiceMovements());
      }
    };
    window.addEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    return () => {
      window.removeEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    };
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopSilenceMonitor = useCallback(() => {
    if (silenceMonitorRef.current !== null) {
      window.clearInterval(silenceMonitorRef.current);
      silenceMonitorRef.current = null;
    }
    const ctx = audioContextRef.current;
    audioContextRef.current = null;
    if (ctx) {
      try {
        void ctx.close();
      } catch {
        // تجاهل أخطاء إغلاق سياق الصوت
      }
    }
  }, []);

  const clearRecordTimers = useCallback(() => {
    stopSilenceMonitor();
    if (recordIntervalRef.current !== null) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (maxRecordTimerRef.current !== null) {
      window.clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
  }, [stopSilenceMonitor]);

  const stopMediaStream = useCallback(() => {
    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // تجاهل أخطاء إغلاق المايك
        }
      });
    }
  }, []);

  const stopMediaRecorderInstance = useCallback(
    (discard = false) => {
      clearRecordTimers();
      const mr = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      if (mr) {
        if (discard) {
          mr.ondataavailable = null;
          mr.onstop = null;
          mr.onerror = null;
        }
        try {
          if (mr.state !== 'inactive') mr.stop();
        } catch {
          // تجاهل أخطاء الإيقاف بعد الإغلاق
        }
      }
      if (discard) {
        audioChunksRef.current = [];
        stopMediaStream();
      }
    },
    [clearRecordTimers, stopMediaStream]
  );

  const stopRecognitionInstance = useCallback(
    (abort = false) => {
      clearSilenceTimer();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (!rec) return;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (abort) rec.abort();
        else rec.stop();
      } catch {
        // تجاهل أخطاء الإيقاف بعد الإغلاق
      }
    },
    [clearSilenceTimer]
  );

  const openConfirmationFromSentence = useCallback(
    (sentence: string) => {
      const parsed = parseVoiceSentence(sentence, {
        accounts,
        vehicleTypes,
        savedVehicles,
        savedReps,
        savedClients,
        savedPlaces,
        now: new Date(),
      });

      const currentToday = getLocalDayKey();

      if (parsed.intent === 'both' && parsed.depart && parsed.ret) {
        const mergedVehicles = mergeVehicleLinesWithReturn(
          parsed.depart.vehicles,
          parsed.ret.vehicles
        );
        setConfirmDraft({
          mode: 'both',
          showModeToggle: false,
          repName: parsed.depart.repName || parsed.ret.repName || '',
          repPhone: parsed.depart.repPhone || parsed.ret.repPhone || '',
          vehicles:
            mergedVehicles.length > 0
              ? mergedVehicles.map(toDraftVehicle)
              : [createEmptyDraftVehicle()],
          client: parsed.depart.client || parsed.ret.client || '',
          departedAt: sanitizeTimeString(parsed.depart.time),
          returnedAt: parsed.ret.time || getLocalTimeHHMM(),
          sourceSentence: sentence,
          candidateMovementIds: [],
          selectedMovementId: '',
          noOpenMatchWarning: false,
        });
        return;
      }

      if (parsed.intent === 'return' && parsed.ret) {
        const seg = parsed.ret;
        const matches = findMatchingOpenMovements(
          movements,
          currentToday,
          seg.repName,
          seg.vehicles
        );
        const onlyMatch = matches.length === 1 ? matches[0] : null;
        const vehicleSource = onlyMatch
          ? mergeVehicleLinesWithReturn(onlyMatch.vehicles, seg.vehicles)
          : seg.vehicles;

        setConfirmDraft({
          mode: 'return',
          showModeToggle: !seg.hasExplicitVerb,
          repName: onlyMatch?.repName || seg.repName || '',
          repPhone: onlyMatch?.repPhone || seg.repPhone || '',
          vehicles:
            vehicleSource.length > 0
              ? vehicleSource.map(toDraftVehicle)
              : [createEmptyDraftVehicle()],
          client: onlyMatch?.client || seg.client || '',
          departedAt: sanitizeTimeString(onlyMatch?.departedAt),
          returnedAt: seg.time || getLocalTimeHHMM(),
          sourceSentence: sentence,
          candidateMovementIds: matches.length > 1 ? matches.map((m) => m.id) : [],
          selectedMovementId: onlyMatch ? onlyMatch.id : '',
          noOpenMatchWarning: matches.length === 0,
        });
        return;
      }

      const dep = parsed.depart || parsed.primary;
      setConfirmDraft({
        mode: 'depart',
        showModeToggle: !dep.hasExplicitVerb,
        repName: dep.repName || '',
        repPhone: dep.repPhone || '',
        vehicles:
          dep.vehicles.length > 0
            ? dep.vehicles.map(toDraftVehicle)
            : [createEmptyDraftVehicle()],
        client: dep.client || '',
        departedAt: sanitizeTimeString(dep.time),
        returnedAt: '',
        sourceSentence: sentence,
        candidateMovementIds: [],
        selectedMovementId: '',
        noOpenMatchWarning: false,
      });
    },
    [accounts, vehicleTypes, savedVehicles, savedReps, savedClients, savedPlaces, movements]
  );

  const openEmptyManualDraft = useCallback(() => {
    setMicError('');
    setConfirmDraft({
      mode: 'depart',
      showModeToggle: true,
      repName: '',
      repPhone: '',
      vehicles: [createEmptyDraftVehicle()],
      client: '',
      departedAt: '',
      returnedAt: '',
      sourceSentence: '',
      candidateMovementIds: [],
      selectedMovementId: '',
      noOpenMatchWarning: false,
    });
  }, []);

  const buildVoiceLists = useCallback(() => {
    const repsSet = new Set<string>();
    accounts.forEach((acc) => {
      const nm = String(acc.name || '').trim();
      if (nm) repsSet.add(nm);
    });
    Object.values(savedReps || {}).forEach((entry) => {
      const nm = String(entry?.repName || '').trim();
      if (nm) repsSet.add(nm);
    });
    return {
      reps: [...repsSet],
      clients: savedClients.filter((c) => Boolean(c && c.trim())),
      places: savedPlaces.filter((p) => Boolean(p && p.trim())),
    };
  }, [accounts, savedReps, savedClients, savedPlaces]);

  const lookupExactRepPhone = useCallback(
    (repName: string): string => {
      const norm = normalizeSimpleArabic(repName);
      if (!norm) return '';
      for (const acc of accounts) {
        if (normalizeSimpleArabic(acc.name) === norm) {
          return String(acc.phone || '').trim();
        }
      }
      for (const entry of Object.values(savedReps || {})) {
        if (normalizeSimpleArabic(entry?.repName || '') === norm) {
          return String(entry?.repPhone || '').trim();
        }
      }
      return '';
    },
    [accounts, savedReps]
  );

  const callParseVoiceApi = useCallback(
    async (payload: {
      audioBase64?: string;
      mimeType?: string;
      transcript?: string;
    }): Promise<GeminiParsedVoiceResponse | null> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), PARSE_TIMEOUT_MS);
      try {
        const response = await fetch('/api/parse-voice', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            ...payload,
            lists: buildVoiceLists(),
          }),
          signal: controller.signal,
        });
        if (!response.ok) return null;
        const data = await response.json();
        if (!data || typeof data !== 'object' || data.ok === false) return null;
        return data as GeminiParsedVoiceResponse;
      } catch {
        return null;
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    [buildVoiceLists]
  );

  const openConfirmationFromGemini = useCallback(
    (data: GeminiParsedVoiceResponse, sourceTranscript = '') => {
      const mode: 'depart' | 'return' = data.intent === 'return' ? 'return' : 'depart';
      const repName = typeof data.repName === 'string' ? data.repName.trim() : '';
      const repPhone = repName ? lookupExactRepPhone(repName) : '';
      const client = typeof data.client === 'string' ? data.client.trim() : '';

      const mappedVehicles: VoiceVehicleLine[] = Array.isArray(data.vehicles)
        ? data.vehicles
            .slice(0, 4)
            .map((v) => {
              const text = typeof v?.text === 'string' ? v.text.trim() : '';
              const hasQty =
                mode === 'return' &&
                typeof v?.quantity === 'number' &&
                Number.isFinite(v.quantity) &&
                v.quantity >= 0;
              const unit = hasQty
                ? (typeof v?.unit === 'string' && v.unit.trim() ? v.unit.trim() : 'طن')
                : undefined;
              return {
                text,
                quantity: hasQty ? v.quantity! : undefined,
                unit,
                quantityText: hasQty ? formatQuantityDisplay(v.quantity!, unit) : undefined,
              };
            })
            .filter((v) => Boolean(v.text || v.quantity !== undefined))
        : [];

      const currentToday = getLocalDayKey();

      if (mode === 'return') {
        const matches = findMatchingOpenMovements(
          movements,
          currentToday,
          repName,
          mappedVehicles
        );
        const onlyMatch = matches.length === 1 ? matches[0] : null;
        const vehicleSource = onlyMatch
          ? mergeVehicleLinesWithReturn(onlyMatch.vehicles, mappedVehicles)
          : mappedVehicles;

        setConfirmDraft({
          mode: 'return',
          showModeToggle: false,
          repName: onlyMatch?.repName || repName,
          repPhone: onlyMatch?.repPhone || repPhone,
          vehicles:
            vehicleSource.length > 0
              ? vehicleSource.map(toDraftVehicle)
              : [createEmptyDraftVehicle()],
          client: onlyMatch?.client || client,
          departedAt: sanitizeTimeString(onlyMatch?.departedAt),
          returnedAt: sanitizeTimeString(data.returnedAt) || getLocalTimeHHMM(),
          sourceSentence: sourceTranscript,
          candidateMovementIds: matches.length > 1 ? matches.map((m) => m.id) : [],
          selectedMovementId: onlyMatch ? onlyMatch.id : '',
          noOpenMatchWarning: matches.length === 0,
        });
        return;
      }

      setConfirmDraft({
        mode: 'depart',
        showModeToggle: false,
        repName,
        repPhone,
        vehicles:
          mappedVehicles.length > 0
            ? mappedVehicles.map(toDraftVehicle)
            : [createEmptyDraftVehicle()],
        client,
        departedAt: sanitizeTimeString(data.departedAt),
        returnedAt: '',
        sourceSentence: sourceTranscript,
        candidateMovementIds: [],
        selectedMovementId: '',
        noOpenMatchWarning: false,
      });
    },
    [lookupExactRepPhone, movements]
  );

  const runFallbackChain = useCallback(
    async (transcriptCandidate: string) => {
      const cleanTranscript = transcriptCandidate.trim();
      if (cleanTranscript) {
        const geminiFromText = await callParseVoiceApi({transcript: cleanTranscript});
        if (userCancelledRef.current) return;
        if (geminiFromText) {
          setIsAnalyzing(false);
          setRecordingOpen(false);
          setMicError('');
          openConfirmationFromGemini(geminiFromText, cleanTranscript);
          return;
        }
        setIsAnalyzing(false);
        setRecordingOpen(false);
        setMicError('');
        openConfirmationFromSentence(cleanTranscript);
        return;
      }
      if (userCancelledRef.current) return;
      setIsAnalyzing(false);
      setRecordingOpen(false);
      onToast('تعذر تحليل الصوت، سجّل الحركة بالكتابة.', 'warning');
      openEmptyManualDraft();
    },
    [callParseVoiceApi, onToast, openConfirmationFromGemini, openConfirmationFromSentence, openEmptyManualDraft]
  );

  const finalizeSpeechRecording = useCallback(async () => {
    if (finalizedOnceRef.current) return;
    finalizedOnceRef.current = true;
    clearSilenceTimer();
    const fullText = `${finalTextRef.current} ${interimTextRef.current}`
      .replace(/\s+/g, ' ')
      .trim();
    setFinalTranscript('');
    setInterimTranscript('');

    if (userCancelledRef.current || deniedOrFailedRef.current) {
      setIsAnalyzing(false);
      setRecordingOpen(false);
      return;
    }

    if (!fullText) {
      setIsAnalyzing(false);
      setRecordingOpen(false);
      setMicError('مسِعتش حاجة، جرّب تاني أو سجّل بالكتابة.');
      return;
    }

    setMicError('');
    setIsAnalyzing(true);
    await runFallbackChain(fullText);
  }, [clearSilenceTimer, runFallbackChain]);

  const resetSilenceTimer = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = window.setTimeout(() => {
      const rec = recognitionRef.current;
      if (rec) {
        try {
          rec.stop();
        } catch {
          void finalizeSpeechRecording();
        }
      } else {
        void finalizeSpeechRecording();
      }
    }, SILENCE_STOP_MS);
  }, [clearSilenceTimer, finalizeSpeechRecording]);

  const startSpeechFallbackRecording = useCallback(
    (isAutoStart = false) => {
      const SR = getSpeechRecognitionCtor();
      if (!SR) {
        setRecordingOpen(false);
        setNeedsMicGesture(false);
        setIsAnalyzing(false);
        openEmptyManualDraft();
        return;
      }

      stopRecognitionInstance(true);
      clearRecordTimers();
      setRecordingMode('speech');
      setRecordSeconds(0);
      setMicError('');
      setNeedsMicGesture(false);
      setIsAnalyzing(false);
      autoStartModeRef.current = isAutoStart;
    setFinalTranscript('');
    setInterimTranscript('');
    finalTextRef.current = '';
    interimTextRef.current = '';
    hasSpokenRef.current = false;
    lastSpeechAtRef.current = 0;
    userCancelledRef.current = false;
    deniedOrFailedRef.current = false;
    finalizedOnceRef.current = false;
    setRecordingOpen(true);

    recordIntervalRef.current = window.setInterval(() => {
      setRecordSeconds((prev) => Math.min(MAX_RECORD_SECONDS, prev + 1));
    }, 1000);

    try {
      const rec = new SR();
      rec.lang = 'ar-EG';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        let finalChunk = finalTextRef.current;
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript || '';
          if (item?.isFinal) {
            finalChunk = `${finalChunk} ${text}`.replace(/\s+/g, ' ').trim();
          } else {
            interimChunk = `${interimChunk} ${text}`.replace(/\s+/g, ' ').trim();
          }
        }
        finalTextRef.current = finalChunk;
        interimTextRef.current = interimChunk;
        setFinalTranscript(finalChunk);
        setInterimTranscript(interimChunk);
        if (finalChunk || interimChunk) {
          hasSpokenRef.current = true;
          lastSpeechAtRef.current = Date.now();
          resetSilenceTimer();
        }
      };

      rec.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          deniedOrFailedRef.current = true;
          clearSilenceTimer();
          clearRecordTimers();
          setIsAnalyzing(false);
          stopRecognitionInstance(true);
          if (autoStartModeRef.current) {
            setNeedsMicGesture(true);
            setRecordingOpen(true);
            return;
          }
          setRecordingOpen(false);
          setNeedsMicGesture(false);
          setMicError('محتاج تسمح للمتصفح يستخدم المايك من إعدادات الموقع.');
          return;
        }
        if (code === 'no-speech') {
          return;
        }
        deniedOrFailedRef.current = true;
        clearSilenceTimer();
        clearRecordTimers();
        setIsAnalyzing(false);
        stopRecognitionInstance(true);
        if (autoStartModeRef.current) {
          setNeedsMicGesture(true);
          setRecordingOpen(true);
          return;
        }
        setRecordingOpen(false);
        setNeedsMicGesture(false);
        openEmptyManualDraft();
      };

      rec.onend = () => {
        recognitionRef.current = null;
        clearRecordTimers();
        void finalizeSpeechRecording();
      };

      recognitionRef.current = rec;
      rec.start();
      maxRecordTimerRef.current = window.setTimeout(() => {
        try {
          rec.stop();
        } catch {
          void finalizeSpeechRecording();
        }
      }, MAX_RECORD_SECONDS * 1000);
    } catch {
      deniedOrFailedRef.current = true;
      clearSilenceTimer();
      clearRecordTimers();
      setIsAnalyzing(false);
      if (isAutoStart) {
        setNeedsMicGesture(true);
        setRecordingOpen(true);
        return;
      }
      setRecordingOpen(false);
      setNeedsMicGesture(false);
      openEmptyManualDraft();
    }
  }, [
    clearRecordTimers,
    clearSilenceTimer,
    finalizeSpeechRecording,
    openEmptyManualDraft,
    resetSilenceTimer,
    stopRecognitionInstance,
  ]);

  const finalizeMediaRecording = useCallback(async () => {
    if (finalizedOnceRef.current) return;
    finalizedOnceRef.current = true;
    clearRecordTimers();
    stopMediaStream();

    if (userCancelledRef.current || deniedOrFailedRef.current) {
      audioChunksRef.current = [];
      setIsAnalyzing(false);
      setRecordingOpen(false);
      return;
    }

    const chunks = audioChunksRef.current;
    audioChunksRef.current = [];
    const fallbackTranscript = `${finalTextRef.current} ${interimTextRef.current}`
      .replace(/\s+/g, ' ')
      .trim();

    if (!chunks || chunks.length === 0) {
      await runFallbackChain(fallbackTranscript);
      return;
    }

    setIsAnalyzing(true);
    setMicError('');

    try {
      const blob = new Blob(chunks, {type: recordMimeRef.current || 'audio/webm'});
      if (blob.size < 256) {
        await runFallbackChain(fallbackTranscript);
        return;
      }
      const audioBase64 = await blobToBase64(blob);
      const mimeType = (recordMimeRef.current || blob.type || 'audio/webm')
        .split(';')[0]
        .trim()
        .toLowerCase();

      const geminiResult = await callParseVoiceApi({audioBase64, mimeType});
      if (userCancelledRef.current) return;
      if (geminiResult) {
        setIsAnalyzing(false);
        setRecordingOpen(false);
        setMicError('');
        openConfirmationFromGemini(geminiResult, fallbackTranscript);
        return;
      }
    } catch {
      // المتابعة لسلسلة الاحتياط بالأسفل
    }
    if (userCancelledRef.current) return;

    await runFallbackChain(fallbackTranscript);
  }, [
    callParseVoiceApi,
    clearRecordTimers,
    openConfirmationFromGemini,
    runFallbackChain,
    stopMediaStream,
  ]);

  const startVoiceRecording = useCallback(async (isAutoStart = false) => {
    if (!hasMediaRecorderSupport()) {
      startSpeechFallbackRecording(isAutoStart);
      return;
    }

    stopRecognitionInstance(true);
    stopMediaRecorderInstance(true);
    setMicError('');
    setNeedsMicGesture(false);
    setIsAnalyzing(false);
    setRecordingMode('media');
    setRecordSeconds(0);
    setFinalTranscript('');
    setInterimTranscript('');
    finalTextRef.current = '';
    interimTextRef.current = '';
    hasSpokenRef.current = false;
    lastSpeechAtRef.current = 0;
    audioChunksRef.current = [];
    userCancelledRef.current = false;
    deniedOrFailedRef.current = false;
    finalizedOnceRef.current = false;
    autoStartModeRef.current = isAutoStart;
    const sessionId = ++micSessionIdRef.current;
    const isStale = () => userCancelledRef.current || micSessionIdRef.current !== sessionId;
    setRecordingOpen(true);

    let timedOut = false;
    let permTimer: number | null = null;
    const clearPermTimer = () => {
      if (permTimer !== null) {
        window.clearTimeout(permTimer);
        permTimer = null;
      }
    };

    const failToManualDraft = (msg: string) => {
      if (isStale()) return;
      stopMediaStream();
      clearRecordTimers();
      clearPermTimer();
      deniedOrFailedRef.current = true;
      setIsAnalyzing(false);
      if (isAutoStart) {
        setNeedsMicGesture(true);
        setRecordingOpen(true);
        return;
      }
      setRecordingOpen(false);
      setNeedsMicGesture(false);
      openEmptyManualDraft();
      setMicError(msg);
      onToast(msg, 'warning');
    };

    try {
      const micPromise = navigator.mediaDevices.getUserMedia({audio: true});
      const stream = await new Promise<MediaStream>((resolve, reject) => {
        permTimer = window.setTimeout(() => {
          if (isStale()) return;
          timedOut = true;
          reject(new Error('MIC_TIMEOUT'));
        }, 4000);

        micPromise.then(
          (resolvedStream) => {
            clearPermTimer();
            if (timedOut || isStale()) {
              resolvedStream.getTracks().forEach((t) => t.stop());
              return;
            }
            resolve(resolvedStream);
          },
          (micErr) => {
            clearPermTimer();
            if (timedOut || isStale()) return;
            reject(micErr);
          }
        );
      });

      if (isStale() || timedOut) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      const supportedMime = pickSupportedAudioMimeType();
      recordMimeRef.current = supportedMime || 'audio/webm';

      const recorder = supportedMime
        ? new MediaRecorder(stream, {mimeType: supportedMime})
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        clearRecordTimers();
        stopMediaStream();
        mediaRecorderRef.current = null;
        if (!userCancelledRef.current && !finalizedOnceRef.current) {
          failToManualDraft('المايك مش متاح حاليًا، سجّل الحركة بالكتابة.');
        }
      };

      recorder.onstop = () => {
        mediaRecorderRef.current = null;
        void finalizeMediaRecording();
      };

      mediaRecorderRef.current = recorder;
      recorder.start();

      // مراقبة مستوى الصوت لإيقاف التسجيل تلقائيًا بعد 4 ثوانٍ سكوت حقيقي متصل فقط بعد بدء الكلام
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);
          const samples = new Uint8Array(analyser.fftSize);

          const monitorStartedAt = Date.now();
          let noiseFloor = 0.008;
          let calibrationSum = 0;
          let calibrationCount = 0;
          let consecutiveSpeechFrames = 0;

          silenceMonitorRef.current = window.setInterval(() => {
            if (isStale() || finalizedOnceRef.current) {
              stopSilenceMonitor();
              return;
            }
            const mr = mediaRecorderRef.current;
            if (!mr || mr.state === 'inactive') {
              stopSilenceMonitor();
              return;
            }

            analyser.getByteTimeDomainData(samples);
            let sumSq = 0;
            for (let i = 0; i < samples.length; i++) {
              const centered = (samples[i] - 128) / 128;
              sumSq += centered * centered;
            }
            const rms = Math.sqrt(sumSq / samples.length);
            const now = Date.now();

            // معايرة مبدئية بسيطة لضوضاء الخلفية مع سقف أمان حتى لا يُرفع فوق صوت المتحدث
            if (!hasSpokenRef.current && now - monitorStartedAt <= NOISE_CALIBRATION_MS) {
              calibrationSum += rms;
              calibrationCount += 1;
              const avgNoise = calibrationSum / calibrationCount;
              noiseFloor = Math.min(0.015, Math.max(0.006, avgNoise));
            }

            const threshold = Math.max(
              SPEECH_MIN_RMS_THRESHOLD,
              Math.min(SPEECH_MAX_RMS_THRESHOLD, noiseFloor * 2.5)
            );

            if (rms >= threshold) {
              consecutiveSpeechFrames += 1;
              if (!hasSpokenRef.current && consecutiveSpeechFrames >= 2) {
                hasSpokenRef.current = true;
                lastSpeechAtRef.current = now;
              } else if (hasSpokenRef.current) {
                lastSpeechAtRef.current = now;
              }
            } else {
              consecutiveSpeechFrames = 0;
              if (
                hasSpokenRef.current &&
                lastSpeechAtRef.current > 0 &&
                now - lastSpeechAtRef.current >= SILENCE_STOP_MS
              ) {
                stopSilenceMonitor();
                try {
                  mr.stop();
                } catch {
                  void finalizeMediaRecording();
                }
              }
            }
          }, SILENCE_CHECK_INTERVAL_MS);
        }
      } catch {
        // لو مراقبة مستوى الصوت مش مدعومة، التسجيل يكمّل طبيعي لحد زر الإيقاف أو سقف الأمان
      }

      recordIntervalRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => Math.min(MAX_RECORD_SECONDS, prev + 1));
      }, 1000);

      maxRecordTimerRef.current = window.setTimeout(() => {
        const mr = mediaRecorderRef.current;
        if (mr && mr.state !== 'inactive') {
          try {
            mr.stop();
          } catch {
            void finalizeMediaRecording();
          }
        }
      }, MAX_RECORD_SECONDS * 1000);
    } catch (err) {
      clearPermTimer();
      if (isStale()) return;
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as {name: unknown}).name)
          : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        failToManualDraft('إذن المايك مرفوض، سجّل الحركة بالكتابة.');
        return;
      }
      failToManualDraft('المايك مش متاح، سجّل الحركة بالكتابة.');
    }
  }, [
    clearRecordTimers,
    finalizeMediaRecording,
    onToast,
    openEmptyManualDraft,
    startSpeechFallbackRecording,
    stopMediaRecorderInstance,
    stopMediaStream,
    stopRecognitionInstance,
    stopSilenceMonitor,
  ]);

  const handleFinishRecording = () => {
    if (isAnalyzing) return;
    clearRecordTimers();
    clearSilenceTimer();

    if (recordingMode === 'media') {
      const mr = mediaRecorderRef.current;
      if (mr && mr.state !== 'inactive') {
        setIsAnalyzing(true);
        try {
          mr.stop();
        } catch {
          void finalizeMediaRecording();
        }
      } else {
        void finalizeMediaRecording();
      }
      return;
    }

    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        void finalizeSpeechRecording();
      }
      window.setTimeout(() => {
        void finalizeSpeechRecording();
      }, 450);
    } else {
      void finalizeSpeechRecording();
    }
  };

  const handleCancelRecording = () => {
    userCancelledRef.current = true;
    autoStartModeRef.current = false;
    micSessionIdRef.current++;
    clearRecordTimers();
    stopMediaRecorderInstance(true);
    stopRecognitionInstance(true);
    setRecordingOpen(false);
    setNeedsMicGesture(false);
    setIsAnalyzing(false);
    setRecordSeconds(0);
    setFinalTranscript('');
    setInterimTranscript('');
    finalTextRef.current = '';
    interimTextRef.current = '';
  };

  useEffect(() => {
    if (!autoStartVoice) {
      autoStartTriggeredRef.current = false;
      return;
    }
    if (autoStartTriggeredRef.current) return;
    autoStartTriggeredRef.current = true;
    onAutoStartConsumed?.();
    if (voiceSupported) {
      void startVoiceRecording(true);
    } else {
      openEmptyManualDraft();
    }
  }, [
    autoStartVoice,
    onAutoStartConsumed,
    openEmptyManualDraft,
    startVoiceRecording,
    voiceSupported,
  ]);

  useEffect(() => {
    return () => {
      userCancelledRef.current = true;
      micSessionIdRef.current++;
      clearRecordTimers();
      stopMediaRecorderInstance(true);
      stopRecognitionInstance(true);
    };
  }, [clearRecordTimers, stopMediaRecorderInstance, stopRecognitionInstance]);

  const handleSelectCandidateMovement = (movementId: string) => {
    const target = movements.find((m) => m.id === movementId);
    if (!target) return;
    setConfirmDraft((prev) => {
      if (!prev) return prev;
      const incomingLines = prev.vehicles
        .map(toStoredVehicle)
        .filter((v): v is VoiceVehicleLine => Boolean(v));
      const merged = mergeVehicleLinesWithReturn(target.vehicles, incomingLines);
      return {
        ...prev,
        selectedMovementId: target.id,
        repName: target.repName || prev.repName,
        repPhone: target.repPhone || prev.repPhone,
        client: target.client || prev.client,
        departedAt: target.departedAt || prev.departedAt,
        vehicles: merged.length > 0 ? merged.map(toDraftVehicle) : [createEmptyDraftVehicle()],
        noOpenMatchWarning: false,
      };
    });
  };

  const handleSaveDraft = () => {
    if (!confirmDraft) return;
    if (
      confirmDraft.mode === 'return' &&
      confirmDraft.candidateMovementIds.length > 1 &&
      !confirmDraft.selectedMovementId
    ) {
      onToast('اختار الحركة المفتوحة اللي عايز تقفلها الأول.', 'warning');
      return;
    }

    const storedVehicles = confirmDraft.vehicles
      .map(toStoredVehicle)
      .filter((v): v is VoiceVehicleLine => Boolean(v))
      .slice(0, 4);

    const repClean = confirmDraft.repName.trim();
    const nowIso = new Date().toISOString();
    const currentToday = getLocalDayKey();

    if (confirmDraft.mode === 'return' && confirmDraft.selectedMovementId) {
      persistMovements((prev) =>
        prev.map((m) => {
          if (m.id !== confirmDraft.selectedMovementId) return m;
          const incomingVehicles =
            m.vehicles.length === 1 &&
            storedVehicles.length === 1 &&
            !storedVehicles[0].text
              ? [
                  {
                    ...storedVehicles[0],
                    text: m.vehicles[0].text,
                  },
                ]
              : storedVehicles;
          return {
            ...m,
            repName: repClean || m.repName,
            repPhone: confirmDraft.repPhone.trim() || m.repPhone,
            vehicles: mergeVehicleLinesWithReturn(m.vehicles, incomingVehicles),
            client: confirmDraft.client.trim() || m.client,
            departedAt: sanitizeTimeString(confirmDraft.departedAt) || m.departedAt,
            returnedAt: confirmDraft.returnedAt.trim() || getLocalTimeHHMM(),
            status: 'closed',
            collapsed: false,
            updatedAt: nowIso,
          };
        })
      );
    } else {
      const isClosed = confirmDraft.mode === 'return' || confirmDraft.mode === 'both';
      const newEntry: VoiceMovement = {
        id: `vm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        day: currentToday,
        repName: repClean,
        repPhone: confirmDraft.repPhone.trim() || undefined,
        vehicles: storedVehicles,
        client: confirmDraft.client.trim() || undefined,
        departedAt: sanitizeTimeString(confirmDraft.departedAt) || undefined,
        returnedAt: isClosed
          ? confirmDraft.returnedAt.trim() || getLocalTimeHHMM()
          : undefined,
        status: isClosed ? 'closed' : 'open',
        collapsed: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        sourceSentence: confirmDraft.sourceSentence || undefined,
      };
      persistMovements((prev) => [newEntry, ...prev]);
    }

    setConfirmDraft(null);
    onToast('اتسجلت', 'success');
  };

  const handleToggleCollapsed = (id: string, nextVal: boolean) => {
    persistMovements((prev) =>
      prev.map((m) =>
        m.id === id ? {...m, collapsed: nextVal, updatedAt: new Date().toISOString()} : m
      )
    );
  };

  const handleRequestClearTable = () => {
    setConfirmModal({
      title: 'مسح جدول الحركات',
      message: 'هيتمسح كل حركات اليوم من الشاشة. مفيش أي حاجة بتتأثر في Google Sheets.',
      confirmLabel: 'مسح الجدول',
      cancelLabel: 'إلغاء',
      tone: 'danger',
      onConfirm: () => {
        persistMovements((prev) => prev.filter((m) => m.day !== todayKey));
        setConfirmModal(null);
        onToast('اتمسح جدول اليوم.', 'info');
      },
    });
  };

  const handleOpenPasteModal = () => {
    setPasteNotice('');
    setPasteStep(pasteRows.length > 0 ? 'preview' : 'input');
    setPasteOpen(true);
  };

  const handleClosePasteModal = () => {
    setPasteOpen(false);
    setPasteAnalyzing(false);
  };

  const handleAnalyzePasteList = async () => {
    const cleanText = pasteText.trim();
    if (!cleanText) {
      onToast('الزق القائمة الأول.', 'warning');
      return;
    }

    const sourceLines = cleanText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    setPasteAnalyzing(true);
    setPasteNotice('');

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), PARSE_LIST_TIMEOUT_MS);

    try {
      const response = await fetch('/api/parse-voice-list', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          text: cleanText,
          lists: buildVoiceLists(),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error('parse_list_failed');
      }

      const data = await response.json();
      const items: GeminiParsedListMovement[] = Array.isArray(data?.movements)
        ? data.movements
        : [];

      if (items.length === 0) {
        throw new Error('parse_list_empty');
      }

      const mappedRows: PastePreviewRow[] = items.map((item, idx) => {
        const returnedAt = sanitizeTimeString(item.returnedAt);
        const closed = Boolean(returnedAt);
        const rawVehicles: VoiceVehicleLine[] = Array.isArray(item.vehicles)
          ? item.vehicles
              .slice(0, 4)
              .map((v) => {
                const text = typeof v?.text === 'string' ? v.text.trim() : '';
                const hasQty =
                  closed &&
                  typeof v?.quantity === 'number' &&
                  Number.isFinite(v.quantity) &&
                  v.quantity >= 0;
                const unit = hasQty
                  ? typeof v?.unit === 'string' && v.unit.trim()
                    ? v.unit.trim()
                    : 'طن'
                  : undefined;
                return {
                  text,
                  quantity: hasQty ? v.quantity! : undefined,
                  unit,
                  quantityText: hasQty ? formatQuantityDisplay(v.quantity!, unit) : undefined,
                };
              })
              .filter((v) => Boolean(v.text || v.quantity !== undefined))
          : [];
        const vehText = formatVehiclesForPreviewInput(rawVehicles);
        return {
          id: `pl_${Date.now()}_${idx}`,
          repName: typeof item.repName === 'string' ? item.repName.trim() : '',
          vehiclesText: vehText,
          originalVehiclesText: vehText,
          originalVehicles: rawVehicles,
          client: typeof item.client === 'string' ? item.client.trim() : '',
          departedAt: sanitizeTimeString(item.departedAt),
          returnedAt: closed ? returnedAt : '',
          closed,
          rawLine: sourceLines[idx] || '',
        };
      });

      setPasteRows(mappedRows);
      setPasteNotice('');
      setPasteStep('preview');
    } catch {
      const fallbackRows = buildFallbackPreviewRows(cleanText);
      setPasteRows(fallbackRows);
      setPasteNotice('تعذر التحليل التلقائي حاليًا. السطور الأصلية محفوظة تقدر تعدّلها وتضيفها بنفسك.');
      setPasteStep('preview');
      onToast('تعذر تحليل القائمة، السطور الأصلية محفوظة للتعديل.', 'warning');
    } finally {
      window.clearTimeout(timeoutId);
      setPasteAnalyzing(false);
    }
  };

  const updatePasteRow = (id: string, patch: Partial<PastePreviewRow>) => {
    setPasteRows((prev) => prev.map((row) => (row.id === id ? {...row, ...patch} : row)));
  };

  const removePasteRow = (id: string) => {
    setPasteRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleCommitPasteRows = () => {
    if (pasteRows.length === 0) return;
    const nowIso = new Date().toISOString();
    const currentToday = getLocalDayKey();

    const newEntries: VoiceMovement[] = pasteRows.map((row, idx) => {
      const repClean = row.repName.trim();
      const repPhone = repClean ? lookupExactRepPhone(repClean) : '';
      const vehTrim = row.vehiclesText.trim();
      const vehicles: VoiceVehicleLine[] =
        vehTrim === row.originalVehiclesText.trim() && row.originalVehicles.length > 0
          ? row.originalVehicles
          : vehTrim
          ? vehTrim
              .split(/\s*\+\s*/)
              .map((part) => part.trim())
              .filter(Boolean)
              .slice(0, 4)
              .map((text) => ({text}))
          : [];
      const departedAt = sanitizeTimeString(row.departedAt) || undefined;
      const safeReturned = sanitizeTimeString(row.returnedAt);
      const isClosed = row.closed && Boolean(safeReturned);

      return {
        id: `vm_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        day: currentToday,
        repName: repClean,
        repPhone: repPhone || undefined,
        vehicles,
        client: row.client.trim() || undefined,
        departedAt,
        returnedAt: isClosed ? safeReturned : undefined,
        status: isClosed ? 'closed' : 'open',
        collapsed: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        sourceSentence: row.rawLine || undefined,
      };
    });

    persistMovements((prev) => [...newEntries, ...prev]);
    setPasteOpen(false);
    setPasteText('');
    setPasteRows([]);
    setPasteNotice('');
    setPasteStep('input');
    onToast(`اتضافت ${newEntries.length} حركة للجدول`, 'success');
  };

  const updateDraftVehicle = (
    idx: number,
    patch: Partial<DraftVehicleLine>
  ) => {
    setConfirmDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        vehicles: prev.vehicles.map((v, i) => (i === idx ? {...v, ...patch} : v)),
      };
    });
  };

  const handleAddDraftVehicle = () => {
    setConfirmDraft((prev) => {
      if (!prev || prev.vehicles.length >= 4) return prev;
      return {...prev, vehicles: [...prev.vehicles, createEmptyDraftVehicle()]};
    });
  };

  const handleRemoveDraftVehicle = (idx: number) => {
    setConfirmDraft((prev) => {
      if (!prev || prev.vehicles.length <= 1) return prev;
      return {...prev, vehicles: prev.vehicles.filter((_, i) => i !== idx)};
    });
  };

  const handleSwitchDraftMode = (nextMode: 'depart' | 'return') => {
    setConfirmDraft((prev) => {
      if (!prev) return prev;
      if (nextMode === 'return') {
        const storedVehicles = prev.vehicles
          .map(toStoredVehicle)
          .filter((v): v is VoiceVehicleLine => Boolean(v));
        const matches = findMatchingOpenMovements(
          movements,
          todayKey,
          prev.repName,
          storedVehicles
        );
        const onlyMatch = matches.length === 1 ? matches[0] : null;
        return {
          ...prev,
          mode: 'return',
          returnedAt: prev.returnedAt || getLocalTimeHHMM(),
          candidateMovementIds: matches.length > 1 ? matches.map((m) => m.id) : [],
          selectedMovementId: onlyMatch ? onlyMatch.id : '',
          noOpenMatchWarning: matches.length === 0,
        };
      }
      return {
        ...prev,
        mode: 'depart',
        candidateMovementIds: [],
        selectedMovementId: '',
        noOpenMatchWarning: false,
      };
    });
  };

  const candidateMovements = useMemo(() => {
    if (!confirmDraft || confirmDraft.candidateMovementIds.length <= 1) return [];
    const ids = new Set(confirmDraft.candidateMovementIds);
    return movements.filter((m) => ids.has(m.id));
  }, [confirmDraft, movements]);

  const chipNeutralClass =
    'rounded-[10px] border px-2.5 py-1 text-[11px] font-extrabold border-[#D1D4DB] bg-white text-[#1E1A18] dark:border-[#204349] dark:bg-[#132B2F] dark:text-[#EEF1F6]';

  return (
    <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
      <div className="flex items-center gap-2.5 p-3 sm:p-4 border-b border-[#EFEAE3] dark:border-[#2C2428]">
        <div className="w-10 h-10 rounded-xl bg-[#6b102e] text-white flex items-center justify-center shrink-0">
          <Mic className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
            حركات اليوم
          </h2>
          <p className="text-[11px] sm:text-xs font-semibold text-[#4F4742] dark:text-[#A7EAE3]/80">
            سجّل الحركة بصوتك، والسطر بيتقفل لوحده لما تقول رجع
          </p>
        </div>
      </div>

      <div className="p-3 sm:p-4 bg-[#EDF2F7] dark:bg-[#0D0A0B] space-y-3">
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={voiceSupported ? () => void startVoiceRecording(false) : openEmptyManualDraft}
            className="btn-primary-app flex-1 min-w-0 min-h-[52px] px-2.5 sm:px-4 text-[13px] sm:text-base whitespace-nowrap"
          >
            <Mic className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span className="truncate">
              {voiceSupported ? 'اتكلم وسجّل الحركة' : 'سجّل الحركة بالكتابة'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleOpenPasteModal}
            className="btn-secondary-app shrink-0 min-h-[52px] px-3 sm:px-4 text-[13px] sm:text-sm whitespace-nowrap"
          >
            <ClipboardPaste className="w-4 h-4 shrink-0" />
            <span>الصق قائمة</span>
          </button>
        </div>

        {!voiceSupported && (
          <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300 leading-relaxed">
            التسجيل بالصوت مش متاح في المتصفح ده. افتح البرنامج من Chrome على الأندرويد، أو سجّل الحركة بالكتابة.
          </p>
        )}

        {micError && (
          <p className="text-[12px] font-bold text-red-700 dark:text-red-300 leading-relaxed">
            {micError}
          </p>
        )}

        {inlineEditor && confirmDraft && (
          <div className="rounded-2xl border-2 border-[#6b102e]/60 dark:border-[#881337] bg-white dark:bg-[#161214] p-3 sm:p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#EFEAE3] dark:border-[#2C2428]">
              <h3 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                اللي فهمته
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDraft(null)}
                aria-label="إغلاق"
                className="w-10 h-10 rounded-xl bg-[#EDF2F7] dark:bg-[#204349] text-[#1E1A18] dark:text-[#EEF1F6] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmDraft.showModeToggle && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchDraftMode('depart')}
                  className={`px-3 py-2 min-h-[40px] rounded-[10px] border text-sm font-extrabold ${
                    confirmDraft.mode === 'depart'
                      ? 'border-[#0F766E] bg-[#0F766E] text-white'
                      : 'border-[#D1D4DB] text-[#4A433E] dark:border-[#A7EAE3]/25 dark:text-[#A7EAE3]'
                  }`}
                >
                  تحرك
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchDraftMode('return')}
                  className={`px-3 py-2 min-h-[40px] rounded-[10px] border text-sm font-extrabold ${
                    confirmDraft.mode === 'return'
                      ? 'border-[#0F766E] bg-[#0F766E] text-white'
                      : 'border-[#D1D4DB] text-[#4A433E] dark:border-[#A7EAE3]/25 dark:text-[#A7EAE3]'
                  }`}
                >
                  رجوع
                </button>
              </div>
            )}

            {confirmDraft.mode === 'return' && confirmDraft.noOpenMatchWarning && (
              <p className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-2.5 text-xs font-extrabold text-amber-800 dark:text-amber-300 leading-relaxed">
                مفيش حركة مفتوحة لـ {confirmDraft.repName.trim() || 'المندوب'} النهاردة، هتتسجل كحركة جديدة
              </p>
            )}

            {candidateMovements.length > 1 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                  اختار الحركة المفتوحة اللي عايز تقفلها:
                </span>
                <div className="space-y-1.5">
                  {candidateMovements.map((cand) => {
                    const selected = confirmDraft.selectedMovementId === cand.id;
                    const vehText = cand.vehicles
                      .map((v) => v.text.trim())
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => handleSelectCandidateMovement(cand.id)}
                        className={`w-full text-right rounded-xl border-2 px-3 py-2 text-xs font-bold transition-colors ${
                          selected
                            ? 'border-[#0F766E] bg-teal-50 dark:bg-teal-500/15 text-[#1E1A18] dark:text-[#EEF1F6]'
                            : 'border-[#D1D4DB] dark:border-[#204349] text-[#1E1A18] dark:text-[#EEF1F6]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{vehText || cand.repName || 'حركة مفتوحة'}</span>
                          <span dir="rtl" className="font-mono-tabular whitespace-nowrap shrink-0">
                            {formatTime12Ar(cand.departedAt) || '—'}
                          </span>
                        </div>
                        {cand.client && (
                          <div className="text-[11px] text-[#4F4742] dark:text-[#A7EAE3]/75 mt-0.5">
                            {cand.client}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="inlineVoiceRepInput"
                  className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                >
                  المندوب
                </label>
                <input
                  id="inlineVoiceRepInput"
                  type="text"
                  list="inlineVoiceRepsDatalist"
                  value={confirmDraft.repName}
                  onChange={(e) => {
                    const nextRep = e.target.value;
                    const accMatch = accounts.find(
                      (a) => a.name.trim() === nextRep.trim()
                    );
                    setConfirmDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            repName: nextRep,
                            repPhone: accMatch?.phone || prev.repPhone,
                          }
                        : prev
                    );
                  }}
                  placeholder="مسِعتوش، اكتبه"
                  className={inputClass}
                />
                <datalist id="inlineVoiceRepsDatalist">
                  {accounts.map((acc) => (
                    <option key={acc.phone || acc.id} value={acc.name} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                    العربية
                  </span>
                  {confirmDraft.vehicles.length < 4 && (
                    <button
                      type="button"
                      onClick={handleAddDraftVehicle}
                      className="btn-ghost-app text-xs min-h-[32px] px-2"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>عربية</span>
                    </button>
                  )}
                </div>

                {confirmDraft.vehicles.map((veh, idx) => (
                  <div
                    key={idx}
                    className="field-card rounded-xl border-2 border-[#881337]/30 p-2 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                        عربية {idx + 1}
                      </span>
                      {confirmDraft.vehicles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftVehicle(idx)}
                          aria-label={`حذف عربية ${idx + 1}`}
                          className="btn-ghost-app text-xs min-h-[30px] px-1.5 text-red-600 dark:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                        العربية
                      </label>
                      <input
                        type="text"
                        value={veh.text}
                        onChange={(e) => updateDraftVehicle(idx, {text: e.target.value})}
                        placeholder="مثال: فنطاس محمود 50 طن"
                        className={inputClass}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          الكمية
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          value={veh.quantityRaw}
                          onChange={(e) =>
                            updateDraftVehicle(idx, {quantityRaw: e.target.value})
                          }
                          placeholder="مسِعتوش، اكتبه"
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          الوحدة
                        </label>
                        <input
                          type="text"
                          value={veh.unit}
                          onChange={(e) => updateDraftVehicle(idx, {unit: e.target.value})}
                          placeholder="طن"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="inlineVoiceClientInput"
                  className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                >
                  العميل
                </label>
                <input
                  id="inlineVoiceClientInput"
                  type="text"
                  value={confirmDraft.client}
                  onChange={(e) =>
                    setConfirmDraft((prev) =>
                      prev ? {...prev, client: e.target.value} : prev
                    )
                  }
                  placeholder="مسِعتوش، اكتبه"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="inlineVoiceDepartTime"
                    className="flex items-center justify-between gap-1 text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                  >
                    <span>اتحرك</span>
                    {sanitizeTimeString(confirmDraft.departedAt) && (
                      <span
                        dir="rtl"
                        className="text-[11px] font-bold text-[#0F766E] dark:text-[#A7EAE3] whitespace-nowrap"
                      >
                        {formatTime12Ar(confirmDraft.departedAt)}
                      </span>
                    )}
                  </label>
                  <input
                    id="inlineVoiceDepartTime"
                    type="time"
                    dir="ltr"
                    value={sanitizeTimeString(confirmDraft.departedAt)}
                    onChange={(e) => {
                      const safeVal = sanitizeTimeString(e.target.value);
                      setConfirmDraft((prev) =>
                        prev ? {...prev, departedAt: safeVal} : prev
                      );
                    }}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="inlineVoiceReturnTime"
                    className="flex items-center justify-between gap-1 text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                  >
                    <span>رجع</span>
                    {(confirmDraft.mode === 'return' || confirmDraft.mode === 'both') &&
                      sanitizeTimeString(confirmDraft.returnedAt) && (
                        <span
                          dir="rtl"
                          className="text-[11px] font-bold text-[#0F766E] dark:text-[#A7EAE3] whitespace-nowrap"
                        >
                          {formatTime12Ar(confirmDraft.returnedAt)}
                        </span>
                      )}
                  </label>
                  {confirmDraft.mode === 'return' || confirmDraft.mode === 'both' ? (
                    <input
                      id="inlineVoiceReturnTime"
                      type="time"
                      dir="ltr"
                      value={confirmDraft.returnedAt}
                      onChange={(e) =>
                        setConfirmDraft((prev) =>
                          prev ? {...prev, returnedAt: e.target.value} : prev
                        )
                      }
                      className={inputClass}
                    />
                  ) : (
                    <div className="app-field w-full px-3 py-2.5 min-h-[44px] text-sm font-bold text-[#4F4742] dark:text-[#A7EAE3]/75 flex items-center">
                      لسه مفتوحة
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                className="btn-primary-app w-full"
              >
                سجّل الحركة
              </button>
              <button
                type="button"
                onClick={() => setConfirmDraft(null)}
                className="btn-secondary-app w-full"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {inlineEditor && pasteOpen && (
          <div className="rounded-2xl border-2 border-[#6b102e]/60 dark:border-[#881337] bg-white dark:bg-[#161214] p-3 sm:p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#EFEAE3] dark:border-[#2C2428]">
              <h3 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                {pasteStep === 'input' ? 'الصق قائمة الحركات' : `معاينة القائمة (${pasteRows.length})`}
              </h3>
              <button
                type="button"
                onClick={handleClosePasteModal}
                aria-label="إغلاق"
                className="w-10 h-10 rounded-xl bg-[#EDF2F7] dark:bg-[#204349] text-[#1E1A18] dark:text-[#EEF1F6] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pasteStep === 'input' ? (
              <div className="space-y-3">
                <p className="text-xs font-bold text-[#4F4742] dark:text-[#A7EAE3]/80 leading-relaxed">
                  الزق قائمة آخر اليوم، كل سطر حركة واحدة. هتتراجع الأول قبل ما تتضاف للجدول.
                </p>
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={6}
                  dir="rtl"
                  placeholder={'عاطف أحمد — فنطاس محمود + جامبو عبد الرؤوف — العميل أشرف أبو العزم — اتحرك ١٢:٠٠ — رجع ١٩:٤٧'}
                  className="app-field w-full p-3 text-sm font-bold leading-relaxed text-[#1E1A18] dark:text-[#F5F2F0] min-h-[144px] resize-y"
                />
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={pasteAnalyzing || !pasteText.trim()}
                    onClick={() => void handleAnalyzePasteList()}
                    className="btn-primary-app w-full min-h-[52px]"
                  >
                    <ClipboardPaste className="w-4 h-4 shrink-0" />
                    <span>{pasteAnalyzing ? 'جاري تحليل القائمة…' : 'حلّل القائمة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClosePasteModal}
                    className="btn-secondary-app w-full min-h-[44px]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {pasteNotice && (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-2.5 text-xs font-extrabold text-amber-800 dark:text-amber-300 leading-relaxed">
                    {pasteNotice}
                  </p>
                )}

                {pasteRows.length === 0 ? (
                  <div className="py-6 text-center text-sm font-bold text-[#4F4742] dark:text-[#A7EAE3]/75">
                    مفيش صفوف للمعاينة. ارجع للنص وعدّله.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pasteRows.map((row, idx) => (
                      <div
                        key={row.id}
                        className="field-card rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                              حركة {idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updatePasteRow(row.id, {
                                  closed: !row.closed,
                                  returnedAt: !row.closed ? row.returnedAt : '',
                                })
                              }
                              className={`rounded-lg border px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap ${
                                row.closed
                                  ? 'bg-teal-50 text-teal-800 border-teal-300 dark:bg-teal-500/15 dark:text-[#A7EAE3] dark:border-teal-500/30'
                                  : 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                              }`}
                            >
                              {row.closed ? 'مقفولة' : 'مفتوحة'}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removePasteRow(row.id)}
                            aria-label={`حذف حركة ${idx + 1}`}
                            className="btn-ghost-app text-xs min-h-[32px] px-2 text-red-600 dark:text-red-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>حذف</span>
                          </button>
                        </div>

                        {row.rawLine && (
                          <div className="text-[11px] font-semibold text-[#4F4742] dark:text-[#A7EAE3]/70 break-words leading-snug bg-[#FAF8F5] dark:bg-[#132B2F]/60 rounded-lg px-2 py-1">
                            {row.rawLine}
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                            المندوب
                          </label>
                          <input
                            type="text"
                            value={row.repName}
                            onChange={(e) => updatePasteRow(row.id, {repName: e.target.value})}
                            placeholder="اسم المندوب"
                            className="app-field w-full px-2.5 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                            العربية
                          </label>
                          <input
                            type="text"
                            value={row.vehiclesText}
                            onChange={(e) =>
                              updatePasteRow(row.id, {vehiclesText: e.target.value})
                            }
                            placeholder="مثال: فنطاس محمود + جامبو عبد الرؤوف"
                            className="app-field w-full px-2.5 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                          />
                        </div>

                        <div className="space-y-1 min-w-0">
                          <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                            العميل
                          </label>
                          <input
                            type="text"
                            value={row.client}
                            onChange={(e) => updatePasteRow(row.id, {client: e.target.value})}
                            placeholder="اسم العميل"
                            className="app-field w-full px-2.5 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1 min-w-0">
                            <label className="flex items-center justify-between gap-1 text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                              <span>اتحرك</span>
                              {sanitizeTimeString(row.departedAt) && (
                                <span
                                  dir="rtl"
                                  className="text-[10px] font-bold text-[#0F766E] dark:text-[#A7EAE3] whitespace-nowrap"
                                >
                                  {formatTime12Ar(row.departedAt)}
                                </span>
                              )}
                            </label>
                            <input
                              type="time"
                              dir="ltr"
                              value={sanitizeTimeString(row.departedAt)}
                              onChange={(e) =>
                                updatePasteRow(row.id, {
                                  departedAt: sanitizeTimeString(e.target.value),
                                })
                              }
                              className="app-field w-full px-2 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                            />
                          </div>
                          <div className="space-y-1 min-w-0">
                            <label className="flex items-center justify-between gap-1 text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                              <span>رجع</span>
                              {sanitizeTimeString(row.returnedAt) && (
                                <span
                                  dir="rtl"
                                  className="text-[10px] font-bold text-[#0F766E] dark:text-[#A7EAE3] whitespace-nowrap"
                                >
                                  {formatTime12Ar(row.returnedAt)}
                                </span>
                              )}
                            </label>
                            <input
                              type="time"
                              dir="ltr"
                              value={sanitizeTimeString(row.returnedAt)}
                              onChange={(e) => {
                                const safeVal = sanitizeTimeString(e.target.value);
                                updatePasteRow(row.id, {
                                  returnedAt: safeVal,
                                  closed: Boolean(safeVal),
                                });
                              }}
                              className="app-field w-full px-2 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={pasteRows.length === 0}
                    onClick={handleCommitPasteRows}
                    className="btn-primary-app w-full min-h-[52px]"
                  >
                    ضيف للجدول ({pasteRows.length})
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPasteStep('input')}
                      className="btn-secondary-app w-full min-h-[44px] text-sm"
                    >
                      رجوع للنص
                    </button>
                    <button
                      type="button"
                      onClick={handleClosePasteModal}
                      className="btn-secondary-app w-full min-h-[44px] text-sm"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {!hideTodayTable && (
          <>
            <p className="text-[11px] leading-relaxed text-[#4F4742] dark:text-[#A7EAE3]/70">
              مثال: عاطف اتحرك ١١:٠٠ بفنطاس محمود وجامبو عبد الرؤوف عند العميل مطاعم طنطا. وبعدين: رجع ٤:٠٠، الفنطاس جاب ٥ طن والجامبو ٣
            </p>

            <div className="flex flex-wrap gap-1.5">
          <span className={chipNeutralClass}>
            حركات النهاردة: <span dir="ltr">{summary.total}</span>
          </span>
          <span className="rounded-[10px] border px-2.5 py-1 text-[11px] font-extrabold bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
            مفتوحة: <span dir="ltr">{summary.open}</span>
          </span>
          <span className="rounded-[10px] border px-2.5 py-1 text-[11px] font-extrabold bg-teal-50 text-teal-800 border-teal-300 dark:bg-teal-500/15 dark:text-[#A7EAE3] dark:border-teal-500/30">
            مقفولة: <span dir="ltr">{summary.closed}</span>
          </span>
          <span className={chipNeutralClass}>
            إجمالي: <span dir="ltr">{summary.totalTons}</span> طن
            {summary.otherUnits.map((u) => (
              <span key={u.unit}>
                {' '}
                + {u.unit}: <span dir="ltr">{u.total}</span>
              </span>
            ))}
          </span>
        </div>

        <div className="overflow-x-auto rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] bg-white dark:bg-[#161214]">
          <table className="w-full table-fixed text-[10px] sm:text-[12px]">
            <colgroup>
              <col className="w-[18%]" />
              <col className="w-[28%]" />
              <col className="w-[13%]" />
              <col className="w-[13%]" />
              <col className="w-[16%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead>
              <tr className="bg-[#EDF5F3] dark:bg-[#0F1A19] text-[#1E1A18] dark:text-[#EEF1F6]">
                <th className="px-1 py-1.5 sm:px-2 sm:py-2 text-right font-extrabold break-words leading-tight">
                  المندوب
                </th>
                <th className="px-1 py-1.5 sm:px-2 sm:py-2 text-right font-extrabold break-words leading-tight">
                  العربيات والكميات
                </th>
                <th className="px-1 py-1.5 sm:px-2 sm:py-2 text-right font-extrabold break-words leading-tight">
                  تحرك
                </th>
                <th className="px-1 py-1.5 sm:px-2 sm:py-2 text-right font-extrabold break-words leading-tight">
                  رجع
                </th>
                <th className="px-1 py-1.5 sm:px-2 sm:py-2 text-right font-extrabold break-words leading-tight">
                  الحالة
                </th>
                <th className="px-1 py-1.5 sm:px-2 sm:py-2 text-right font-extrabold break-words leading-tight">
                  الإجراء
                </th>
              </tr>
            </thead>
            <tbody>
              {todayMovements.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-1 py-6 sm:px-2 text-center font-bold text-[#4F4742] dark:text-[#A7EAE3]/75"
                  >
                    لسه مفيش حركات النهاردة. دوس على الزرار واتكلم.
                  </td>
                </tr>
              ) : (
                todayMovements.map((m) => {
                  if (m.collapsed) {
                    return (
                      <tr
                        key={m.id}
                        onClick={() => handleToggleCollapsed(m.id, false)}
                        className="border-t border-[#EFEAE3] dark:border-[#2C2428] opacity-60 cursor-pointer hover:opacity-80"
                      >
                        <td colSpan={6} className="px-1 py-1 sm:px-2 align-middle">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 font-bold text-[#1E1A18] dark:text-[#EEF1F6]">
                              <Check className="w-3.5 h-3.5 shrink-0 text-teal-700 dark:text-[#A7EAE3]" />
                              <span className="truncate">{m.repName || 'بدون اسم'}</span>
                              {m.departedAt && (
                                <span
                                  dir="ltr"
                                  className="text-[10px] sm:text-[11px] font-mono-tabular text-[#4F4742] dark:text-[#A7EAE3]/80 shrink-0"
                                >
                                  {m.departedAt}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleCollapsed(m.id, false);
                              }}
                              className="btn-ghost-app text-[11px] min-h-[28px] py-0.5 px-2 shrink-0"
                            >
                              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              <span>فتح</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  const isOpen = m.status === 'open';
                  return (
                    <tr
                      key={m.id}
                      className={`border-t border-[#EFEAE3] dark:border-[#2C2428] ${
                        isOpen ? 'bg-amber-50/40 dark:bg-amber-500/5' : ''
                      }`}
                    >
                      <td className="px-1 py-1.5 sm:px-2 sm:py-2 align-top break-words">
                        <div className="font-extrabold text-[#1E1A18] dark:text-[#EEF1F6] leading-tight">
                          {m.repName || '—'}
                        </div>
                        {m.client && (
                          <div className="text-[9px] sm:text-[11px] text-[#4F4742] dark:text-[#A7EAE3]/75 mt-0.5 leading-tight break-words">
                            {m.client}
                          </div>
                        )}
                      </td>

                      <td className="px-1 py-1.5 sm:px-2 sm:py-2 align-top break-words">
                        {m.vehicles.length === 0 ? (
                          <span className="text-[#4F4742] dark:text-[#A7EAE3]/60">—</span>
                        ) : (
                          <div className="space-y-0.5">
                            {m.vehicles.map((v, vIdx) => {
                              const qtyLabel =
                                v.quantityText ||
                                (v.quantity !== undefined
                                  ? formatQuantityDisplay(v.quantity, v.unit)
                                  : '');
                              return (
                                <div
                                  key={`${m.id}_v_${vIdx}`}
                                  className="text-[#1E1A18] dark:text-[#EEF1F6] leading-snug break-words"
                                >
                                  <span className="font-bold">{v.text || 'عربية'}</span>
                                  {qtyLabel && (
                                    <span
                                      dir="ltr"
                                      className="inline-block max-w-full break-words ms-1 sm:ms-1.5 font-extrabold text-teal-800 dark:text-[#A7EAE3]"
                                    >
                                      {qtyLabel}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>

                      <td className="px-1 py-1.5 sm:px-2 sm:py-2 align-top font-mono-tabular text-[#1E1A18] dark:text-[#EEF1F6] leading-tight">
                        <span dir="ltr" className="whitespace-nowrap text-[10px] sm:text-[12px]">
                          {m.departedAt || '—'}
                        </span>
                      </td>

                      <td className="px-1 py-1.5 sm:px-2 sm:py-2 align-top font-mono-tabular text-[#1E1A18] dark:text-[#EEF1F6] leading-tight">
                        <span dir="ltr" className="whitespace-nowrap text-[10px] sm:text-[12px]">
                          {m.returnedAt || '—'}
                        </span>
                      </td>

                      <td className="px-1 py-1.5 sm:px-2 sm:py-2 align-top">
                        {isOpen ? (
                          <span className="inline-block whitespace-nowrap text-center rounded-lg px-1 py-0.5 sm:px-2 text-[8px] sm:text-[11px] leading-tight font-extrabold bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                            مفتوحة
                          </span>
                        ) : (
                          <span className="inline-block whitespace-nowrap text-center rounded-lg px-1 py-0.5 sm:px-2 text-[8px] sm:text-[11px] leading-tight font-extrabold bg-teal-50 text-teal-800 border border-teal-300 dark:bg-teal-500/15 dark:text-[#A7EAE3] dark:border-teal-500/30">
                            مقفولة
                          </span>
                        )}
                      </td>

                      <td className="px-1 py-1.5 sm:px-2 sm:py-2 align-top">
                        <button
                          type="button"
                          onClick={() => handleToggleCollapsed(m.id, true)}
                          className="inline-flex items-center justify-center whitespace-nowrap max-w-full rounded-lg bg-transparent border-0 text-[10px] sm:text-[12px] font-bold leading-tight px-1.5 py-0.5 sm:px-2 sm:py-1 min-h-[28px] text-[#5b626e] hover:text-[#1f2937] hover:bg-[#111827]/5 dark:text-[#a7eae3] dark:opacity-85 dark:hover:opacity-100 dark:hover:bg-[#a7eae3]/10 cursor-pointer"
                        >
                          <span>تم</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

            <div className="flex justify-start">
              <button
                type="button"
                disabled={todayMovements.length === 0}
                onClick={handleRequestClearTable}
                className="btn-secondary-danger px-3 text-[12px]"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>مسح الجدول</span>
              </button>
            </div>
          </>
        )}
      </div>

      {recordingOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] bg-black/40 flex items-end justify-center"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#161214] rounded-t-3xl border-t-4 border-[#6b102e] dark:border-[#881337] p-4 space-y-3 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-base font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                  {isAnalyzing
                    ? 'جاري فهم الحركة…'
                    : needsMicGesture
                    ? 'إملاء صوتي'
                    : 'بسمعك…'}
                </span>
                {!isAnalyzing && !needsMicGesture && (
                  <span className="text-xs font-bold text-[#4F4742]/80 dark:text-[#A7EAE3]/80">
                    هوقف لوحده بعد 4 ثواني سكوت، أو دوس إيقاف
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCancelRecording}
                aria-label="إلغاء"
                className="w-10 h-10 shrink-0 rounded-xl bg-[#EDF2F7] dark:bg-[#204349] text-[#1E1A18] dark:text-[#EEF1F6] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {needsMicGesture ? (
              <>
                <div className="flex flex-col items-center gap-3 py-4 text-center">
                  <div className="w-16 h-16 rounded-full bg-[#6b102e]/15 text-[#6b102e] dark:bg-[#0C9488]/20 dark:text-[#A7EAE3] flex items-center justify-center">
                    <Mic className="w-8 h-8" />
                  </div>
                  <p className="text-sm font-extrabold text-[#1E1A18] dark:text-[#EEF1F6] leading-relaxed px-2">
                    دوس زرار التسجيل مرة واحدة للسماح بالمايك
                  </p>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void startVoiceRecording(false)}
                    className="btn-primary-app w-full min-h-[56px] text-base"
                  >
                    <Mic className="w-5 h-5 shrink-0" />
                    <span>ابدأ التسجيل</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelRecording}
                    className="btn-secondary-app w-full"
                  >
                    إلغاء
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col items-center gap-3 py-2">
                  <div className="w-16 h-16 rounded-full bg-[#6b102e] text-white flex items-center justify-center shadow-md">
                    <Mic className="w-8 h-8" />
                  </div>

                  <div className="flex items-end justify-center gap-1.5 h-8" aria-hidden="true">
                    {WAVE_HEIGHTS.map((hClass, idx) => (
                      <span
                        key={idx}
                        className={`w-1.5 ${hClass} rounded-full bg-[#6b102e] dark:bg-[#0C9488] animate-pulse`}
                        style={{animationDelay: `${idx * 120}ms`}}
                      />
                    ))}
                  </div>

                  <div
                    dir="ltr"
                    className="font-mono-tabular text-sm font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]"
                  >
                    {formatRecordTimer(recordSeconds)} / {formatRecordTimer(MAX_RECORD_SECONDS)}
                  </div>
                </div>

                <div className="min-h-[68px] max-h-36 overflow-y-auto rounded-2xl border border-[#EFEAE3] dark:border-[#204349] bg-[#FAF8F5] dark:bg-[#1C3B40] p-3 text-sm font-bold leading-relaxed text-[#1E1A18] dark:text-[#EEF1F6]">
                  {isAnalyzing ? (
                    <span className="text-[#4F4742]/80 dark:text-[#A7EAE3]/80">
                      ثواني بنفهم تفاصيل الحركة…
                    </span>
                  ) : finalTranscript || interimTranscript ? (
                    <>
                      <span>{finalTranscript}</span>
                      {interimTranscript && (
                        <span className="text-[#4F4742]/60 dark:text-[#A7EAE3]/55">
                          {finalTranscript ? ' ' : ''}
                          {interimTranscript}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[#4F4742]/65 dark:text-[#A7EAE3]/65">
                      ابدأ اتكلم باسم المندوب والعربية والعميل والوقت...
                    </span>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={handleFinishRecording}
                    className="btn-primary-app w-full"
                  >
                    <Square className="w-4 h-4 shrink-0" />
                    <span>{isAnalyzing ? 'جاري التحليل…' : 'خلصت'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelRecording}
                    className="btn-secondary-app w-full"
                  >
                    إلغاء
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {!inlineEditor && confirmDraft && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] bg-black/40 flex items-end justify-center"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#161214] rounded-t-3xl border-t-4 border-[#6b102e] dark:border-[#881337] p-4 space-y-3 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#EFEAE3] dark:border-[#2C2428]">
              <h3 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                اللي فهمته
              </h3>
              <button
                type="button"
                onClick={() => setConfirmDraft(null)}
                aria-label="إغلاق"
                className="w-10 h-10 rounded-xl bg-[#EDF2F7] dark:bg-[#204349] text-[#1E1A18] dark:text-[#EEF1F6] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmDraft.showModeToggle && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchDraftMode('depart')}
                  className={`px-3 py-2 min-h-[40px] rounded-[10px] border text-sm font-extrabold ${
                    confirmDraft.mode === 'depart'
                      ? 'border-[#0F766E] bg-[#0F766E] text-white'
                      : 'border-[#D1D4DB] text-[#4A433E] dark:border-[#A7EAE3]/25 dark:text-[#A7EAE3]'
                  }`}
                >
                  تحرك
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchDraftMode('return')}
                  className={`px-3 py-2 min-h-[40px] rounded-[10px] border text-sm font-extrabold ${
                    confirmDraft.mode === 'return'
                      ? 'border-[#0F766E] bg-[#0F766E] text-white'
                      : 'border-[#D1D4DB] text-[#4A433E] dark:border-[#A7EAE3]/25 dark:text-[#A7EAE3]'
                  }`}
                >
                  رجوع
                </button>
              </div>
            )}

            {confirmDraft.mode === 'return' && confirmDraft.noOpenMatchWarning && (
              <p className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-2.5 text-xs font-extrabold text-amber-800 dark:text-amber-300 leading-relaxed">
                مفيش حركة مفتوحة لـ {confirmDraft.repName.trim() || 'المندوب'} النهاردة، هتتسجل كحركة جديدة
              </p>
            )}

            {candidateMovements.length > 1 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                  اختار الحركة المفتوحة اللي عايز تقفلها:
                </span>
                <div className="space-y-1.5">
                  {candidateMovements.map((cand) => {
                    const selected = confirmDraft.selectedMovementId === cand.id;
                    const vehText = cand.vehicles
                      .map((v) => v.text.trim())
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => handleSelectCandidateMovement(cand.id)}
                        className={`w-full text-right rounded-xl border-2 px-3 py-2 text-xs font-bold transition-colors ${
                          selected
                            ? 'border-[#0F766E] bg-teal-50 dark:bg-teal-500/15 text-[#1E1A18] dark:text-[#EEF1F6]'
                            : 'border-[#D1D4DB] dark:border-[#204349] text-[#1E1A18] dark:text-[#EEF1F6]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span>{vehText || cand.repName || 'حركة مفتوحة'}</span>
                          <span dir="ltr" className="font-mono-tabular shrink-0">
                            {cand.departedAt || '—'}
                          </span>
                        </div>
                        {cand.client && (
                          <div className="text-[11px] text-[#4F4742] dark:text-[#A7EAE3]/75 mt-0.5">
                            {cand.client}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="voiceRepInput"
                  className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                >
                  المندوب
                </label>
                <input
                  id="voiceRepInput"
                  type="text"
                  list="voiceRepsDatalist"
                  value={confirmDraft.repName}
                  onChange={(e) => {
                    const nextRep = e.target.value;
                    const accMatch = accounts.find(
                      (a) => a.name.trim() === nextRep.trim()
                    );
                    setConfirmDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            repName: nextRep,
                            repPhone: accMatch?.phone || prev.repPhone,
                          }
                        : prev
                    );
                  }}
                  placeholder="مسِعتوش، اكتبه"
                  className={inputClass}
                />
                <datalist id="voiceRepsDatalist">
                  {accounts.map((acc) => (
                    <option key={acc.phone || acc.id} value={acc.name} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                    العربيات
                  </span>
                  {confirmDraft.vehicles.length < 4 && (
                    <button
                      type="button"
                      onClick={handleAddDraftVehicle}
                      className="btn-ghost-app text-xs min-h-[32px] px-2"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>عربية</span>
                    </button>
                  )}
                </div>

                {confirmDraft.vehicles.map((veh, idx) => (
                  <div
                    key={idx}
                    className="field-card rounded-xl border-2 border-[#881337]/30 p-2 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                        عربية {idx + 1}
                      </span>
                      {confirmDraft.vehicles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftVehicle(idx)}
                          aria-label={`حذف عربية ${idx + 1}`}
                          className="btn-ghost-app text-xs min-h-[30px] px-1.5 text-red-600 dark:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                        العربية
                      </label>
                      <input
                        type="text"
                        value={veh.text}
                        onChange={(e) => updateDraftVehicle(idx, {text: e.target.value})}
                        placeholder="مثال: فنطاس محمود 50 طن"
                        className={inputClass}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          الكمية
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          value={veh.quantityRaw}
                          onChange={(e) =>
                            updateDraftVehicle(idx, {quantityRaw: e.target.value})
                          }
                          placeholder="مسِعتوش، اكتبه"
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                          الوحدة
                        </label>
                        <input
                          type="text"
                          value={veh.unit}
                          onChange={(e) => updateDraftVehicle(idx, {unit: e.target.value})}
                          placeholder="طن"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="voiceClientInput"
                  className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                >
                  العميل
                </label>
                <input
                  id="voiceClientInput"
                  type="text"
                  value={confirmDraft.client}
                  onChange={(e) =>
                    setConfirmDraft((prev) =>
                      prev ? {...prev, client: e.target.value} : prev
                    )
                  }
                  placeholder="مسِعتوش، اكتبه"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="voiceDepartTime"
                    className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                  >
                    وقت التحرك
                  </label>
                  <input
                    id="voiceDepartTime"
                    type="time"
                    dir="ltr"
                    value={sanitizeTimeString(confirmDraft.departedAt)}
                    onChange={(e) => {
                      const safeVal = sanitizeTimeString(e.target.value);
                      setConfirmDraft((prev) =>
                        prev ? {...prev, departedAt: safeVal} : prev
                      );
                    }}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="voiceReturnTime"
                    className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                  >
                    وقت الرجوع
                  </label>
                  {confirmDraft.mode === 'return' || confirmDraft.mode === 'both' ? (
                    <input
                      id="voiceReturnTime"
                      type="time"
                      dir="ltr"
                      value={confirmDraft.returnedAt}
                      onChange={(e) =>
                        setConfirmDraft((prev) =>
                          prev ? {...prev, returnedAt: e.target.value} : prev
                        )
                      }
                      className={inputClass}
                    />
                  ) : (
                    <div className="app-field w-full px-3 py-2.5 min-h-[44px] text-sm font-bold text-[#4F4742] dark:text-[#A7EAE3]/75 flex items-center">
                      لسه مفتوحة
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                className="btn-primary-app w-full"
              >
                سجّل الحركة
              </button>
              <button
                type="button"
                onClick={() => setConfirmDraft(null)}
                className="btn-secondary-app w-full"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {!inlineEditor && pasteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] bg-black/40 flex items-end justify-center"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#161214] rounded-t-3xl border-t-4 border-[#6b102e] dark:border-[#881337] p-4 space-y-3 max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#EFEAE3] dark:border-[#2C2428]">
              <h3 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                {pasteStep === 'input' ? 'الصق قائمة الحركات' : `معاينة القائمة (${pasteRows.length})`}
              </h3>
              <button
                type="button"
                onClick={handleClosePasteModal}
                aria-label="إغلاق"
                className="w-10 h-10 rounded-xl bg-[#EDF2F7] dark:bg-[#204349] text-[#1E1A18] dark:text-[#EEF1F6] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pasteStep === 'input' ? (
              <div className="space-y-3">
                <p className="text-xs font-bold text-[#4F4742] dark:text-[#A7EAE3]/80 leading-relaxed">
                  الزق قائمة آخر اليوم، كل سطر حركة واحدة. هتتراجع الأول قبل ما تتضاف للجدول.
                </p>
                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={7}
                  dir="rtl"
                  placeholder={'عاطف أحمد — فنطاس محمود + جامبو عبد الرؤوف — العميل أشرف أبو العزم، طنطا — اتحرك ١٢:٠٠ — رجع ١٩:٤٧'}
                  className="app-field w-full p-3 text-sm font-bold leading-relaxed text-[#1E1A18] dark:text-[#F5F2F0] min-h-[168px] resize-y"
                />
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={pasteAnalyzing || !pasteText.trim()}
                    onClick={() => void handleAnalyzePasteList()}
                    className="btn-primary-app w-full min-h-[52px]"
                  >
                    <ClipboardPaste className="w-4 h-4 shrink-0" />
                    <span>{pasteAnalyzing ? 'جاري تحليل القائمة…' : 'حلّل القائمة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClosePasteModal}
                    className="btn-secondary-app w-full min-h-[44px]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {pasteNotice && (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 p-2.5 text-xs font-extrabold text-amber-800 dark:text-amber-300 leading-relaxed">
                    {pasteNotice}
                  </p>
                )}

                {pasteRows.length === 0 ? (
                  <div className="py-6 text-center text-sm font-bold text-[#4F4742] dark:text-[#A7EAE3]/75">
                    مفيش صفوف للمعاينة. ارجع للنص وعدّله.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pasteRows.map((row, idx) => (
                      <div
                        key={row.id}
                        className="field-card rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                              حركة {idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updatePasteRow(row.id, {
                                  closed: !row.closed,
                                  returnedAt: !row.closed ? row.returnedAt : '',
                                })
                              }
                              className={`rounded-lg border px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap ${
                                row.closed
                                  ? 'bg-teal-50 text-teal-800 border-teal-300 dark:bg-teal-500/15 dark:text-[#A7EAE3] dark:border-teal-500/30'
                                  : 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                              }`}
                            >
                              {row.closed ? 'مقفولة' : 'مفتوحة'}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removePasteRow(row.id)}
                            aria-label={`حذف حركة ${idx + 1}`}
                            className="btn-ghost-app text-xs min-h-[32px] px-2 text-red-600 dark:text-red-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>حذف</span>
                          </button>
                        </div>

                        {row.rawLine && (
                          <div className="text-[11px] font-semibold text-[#4F4742] dark:text-[#A7EAE3]/70 break-words leading-snug bg-[#FAF8F5] dark:bg-[#132B2F]/60 rounded-lg px-2 py-1">
                            {row.rawLine}
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                            المندوب
                          </label>
                          <input
                            type="text"
                            value={row.repName}
                            onChange={(e) => updatePasteRow(row.id, {repName: e.target.value})}
                            placeholder="اسم المندوب"
                            className="app-field w-full px-2.5 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                            العربيات والكميات
                          </label>
                          <input
                            type="text"
                            value={row.vehiclesText}
                            onChange={(e) =>
                              updatePasteRow(row.id, {vehiclesText: e.target.value})
                            }
                            placeholder="مثال: فنطاس محمود + جامبو عبد الرؤوف"
                            className="app-field w-full px-2.5 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                          />
                        </div>

                        <div className="space-y-1 min-w-0">
                          <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                            العميل
                          </label>
                          <input
                            type="text"
                            value={row.client}
                            onChange={(e) => updatePasteRow(row.id, {client: e.target.value})}
                            placeholder="اسم العميل"
                            className="app-field w-full px-2.5 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1 min-w-0">
                            <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                              تحرك
                            </label>
                            <input
                              type="time"
                              dir="ltr"
                              value={sanitizeTimeString(row.departedAt)}
                              onChange={(e) =>
                                updatePasteRow(row.id, {
                                  departedAt: sanitizeTimeString(e.target.value),
                                })
                              }
                              className="app-field w-full px-2 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                            />
                          </div>
                          <div className="space-y-1 min-w-0">
                            <label className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                              رجع
                            </label>
                            <input
                              type="time"
                              dir="ltr"
                              value={sanitizeTimeString(row.returnedAt)}
                              onChange={(e) => {
                                const safeVal = sanitizeTimeString(e.target.value);
                                updatePasteRow(row.id, {
                                  returnedAt: safeVal,
                                  closed: Boolean(safeVal),
                                });
                              }}
                              className="app-field w-full px-2 py-2 min-h-[40px] text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={pasteRows.length === 0}
                    onClick={handleCommitPasteRows}
                    className="btn-primary-app w-full min-h-[52px]"
                  >
                    ضيف للجدول ({pasteRows.length})
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPasteStep('input')}
                      className="btn-secondary-app w-full min-h-[44px] text-sm"
                    >
                      رجوع للنص
                    </button>
                    <button
                      type="button"
                      onClick={handleClosePasteModal}
                      className="btn-secondary-app w-full min-h-[44px] text-sm"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal config={confirmModal} onClose={() => setConfirmModal(null)} />
    </section>
  );
}
