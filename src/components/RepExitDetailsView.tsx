import {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, CalendarDays, Check, ExternalLink, X} from 'lucide-react';
import {
  Account,
  CloseDaySheetRecord,
  DailyClosingRecord,
  DispatchHistoryItem,
  DispatchVehicleMapping,
  MovementReport,
} from '../types';
import {formatDateDMY, normalizeArabicText} from '../utils/arabicNormalize';
import {DEVICE_STATE_UPDATED_EVENT, enqueueLocalRepOverrides} from '../utils/deviceState';
import {
  formatTime12Ar,
  getLocalDayKey,
  loadVoiceMovements,
  sanitizeTimeString,
  saveVoiceMovements,
  VoiceMovement,
  VoiceRepEntry,
} from '../utils/dispatchVoice';
import {DateInputDMY} from './DateInputDMY';
import {DispatchVoicePanel} from './DispatchVoicePanel';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';

const VEHICLES_STORAGE_KEY = 'tagaddod_dispatch_vehicles_v1';
const REPS_STORAGE_KEY = 'tagaddod_dispatch_reps_v1';
const HISTORY_STORAGE_KEY = 'tagaddod_dispatch_history_v1';
const VEHICLE_TYPES_STORAGE_KEY = 'tagaddod_dispatch_vehicle_types_v1';
const COLLAPSED_DISPATCH_ROWS_KEY = 'tagaddod_rep_exit_collapsed_v1';
const LOCAL_REP_OVERRIDES_KEY = 'tagaddod_rep_exit_local_reps_v1';
const DEFAULT_VEHICLE_TYPES = ['فنطاس', 'دبابة', 'جامبو', 'نقل'];

const VEHICLE_GENERIC_WORDS = new Set([
  'فنطاس',
  'دبابه',
  'جامبو',
  'نقل',
  'عربيه',
  'سياره',
  'رقم',
  'طن',
  'كيلو',
  'لتر',
  'سائق',
  'مندوب',
  'بدون',
]);

export interface RepExitDetailsViewProps {
  accounts: Account[];
  serverDispatches?: DispatchHistoryItem[];
  serverVehicles?: DispatchVehicleMapping[];
  movementReports?: MovementReport[];
  closeDays?: CloseDaySheetRecord[];
  dailyClosings?: DailyClosingRecord[];
  savedClients?: string[];
  savedPlaces?: string[];
  autoStartVoice?: boolean;
  onAutoStartConsumed?: () => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

interface QuantityMatchResult {
  text: string;
  kind: 'matched' | 'warn' | 'muted';
}

interface TimedValue {
  hhmm: string;
  ms: number | null;
  sourceLabel: string;
}

interface RepExitRow {
  id: string;
  voiceId?: string;
  reportId?: string;
  repName: string;
  isLocalRep: boolean;
  destination: string;
  vehicleType: string;
  vehicle: string;
  client: string;
  departed: TimedValue | null;
  returned: TimedValue | null;
  departedAt: string;
  returnedAt: string;
  notes: string[];
  hasProblems: boolean;
  photoUrls: string[];
  quantityMatch: QuantityMatchResult;
  completeness: number;
  collapsed: boolean;
  sortKey: string;
  source: 'dispatch' | 'voice' | 'report' | 'merged';
}

interface NormalizedClosing {
  id: string;
  date: string;
  repName: string;
  client: string;
  vehicle: string;
  qtyText: string;
}

function normalizePart(raw?: string): string {
  return normalizeArabicText(String(raw || ''))
    .replace(/\s+/g, ' ')
    .trim();
}

const RESTAURANTS_KEYWORD = normalizeArabicText('مطاعم');

function isExcludedRestaurantsDestination(raw?: string): boolean {
  const norm = normalizeArabicText(String(raw || ''));
  return Boolean(norm && norm.includes(RESTAURANTS_KEYWORD));
}

function normalizeDigits(raw?: string): string {
  return String(raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\D+/g, '');
}

function stripPlateAndDigits(raw?: string): string {
  return normalizeArabicText(String(raw || ''))
    .replace(/[٠-٩۰-۹0-9]+/g, ' ')
    .replace(/[^\u0600-\u06FFa-zA-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSpecificVehicleWords(raw?: string): string[] {
  const cleaned = stripPlateAndDigits(raw);
  if (!cleaned) return [];
  return cleaned
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !VEHICLE_GENERIC_WORDS.has(w));
}

function loadLocalHistory(): DispatchHistoryItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function loadLocalVehicles(): DispatchVehicleMapping[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VEHICLES_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function loadLocalReps(): Record<string, VoiceRepEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(REPS_STORAGE_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, VoiceRepEntry> = {};
    for (const [k, val] of Object.entries(raw)) {
      const entry = val as {repName?: string; repPhone?: string} | null;
      const repName = String(entry?.repName || '').trim();
      if (repName) {
        out[k] = {
          repName,
          repPhone: entry?.repPhone ? String(entry.repPhone).trim() : undefined,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function loadLocalVehicleTypes(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VEHICLE_TYPES_STORAGE_KEY) || '[]');
    const custom = Array.isArray(raw)
      ? raw.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    return Array.from(new Set([...DEFAULT_VEHICLE_TYPES, ...custom]));
  } catch {
    return DEFAULT_VEHICLE_TYPES;
  }
}

function loadCollapsedDispatchIds(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(COLLAPSED_DISPATCH_ROWS_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map((x) => String(x)) : []);
  } catch {
    return new Set();
  }
}

function saveCollapsedDispatchIds(set: Set<string>): void {
  try {
    localStorage.setItem(COLLAPSED_DISPATCH_ROWS_KEY, JSON.stringify(Array.from(set).slice(-500)));
  } catch {
    // تجاهل امتلاء مساحة التخزين المحلية
  }
}

function loadLocalRepOverrides(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_REP_OVERRIDES_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      const name = String(v || '').trim();
      if (k && name) out[k] = name;
    }
    return out;
  } catch {
    return {};
  }
}

function saveLocalRepOverrides(map: Record<string, string>): void {
  try {
    localStorage.setItem(LOCAL_REP_OVERRIDES_KEY, JSON.stringify(map));
    enqueueLocalRepOverrides(map);
  } catch {
    // تجاهل امتلاء مساحة التخزين المحلية
  }
}

function buildDispatchSignature(item: DispatchHistoryItem): string {
  return [
    normalizePart(item.vehicleType),
    normalizePart(item.vehicleNumber),
    normalizePart(item.routeFrom),
    normalizePart(item.routeTo),
    normalizePart(item.driverName),
    normalizePart(item.driverPhone),
    item.hasRep ? '1' : '0',
    item.hasRep ? normalizePart(item.repName) : '',
    item.hasRep ? normalizePart(item.repPhone) : '',
  ].join('|');
}

function extractDayKey(iso?: string): string {
  const clean = String(iso || '').trim();
  if (!clean) return '';
  const d = new Date(clean);
  if (!Number.isNaN(d.getTime())) {
    return getLocalDayKey(d);
  }
  const m = clean.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function extractLocalTimeHHMM(iso?: string): string {
  const clean = String(iso || '').trim();
  if (!clean) return '';
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return '';
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function timeToMinutes(hhmm?: string): number | null {
  const clean = String(hhmm || '').trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

function parseTimestampMs(iso?: string): number | null {
  const clean = String(iso || '').trim();
  if (!clean) return null;
  const ms = new Date(clean).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function shiftLocalDayKey(dayKey: string, deltaDays: number): string {
  const m = String(dayKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays);
  return getLocalDayKey(d);
}

function isAfterMidnightLocal(iso?: string): boolean {
  const clean = String(iso || '').trim();
  if (!clean) return false;
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return false;
  const hour = d.getHours();
  return hour >= 0 && hour < 6;
}

function getReportDayKey(report: MovementReport): string {
  return extractDayKey(report.reportedAt) || extractDayKey(report.day);
}

function pickEarlierTime(candidates: (TimedValue | null | undefined)[]): TimedValue | null {
  const valid = candidates.filter((c): c is TimedValue => Boolean(c && c.hhmm));
  if (valid.length === 0) return null;
  valid.sort((a, b) => {
    if (a.ms !== null && b.ms !== null && a.ms !== b.ms) return a.ms - b.ms;
    const aMin = timeToMinutes(a.hhmm);
    const bMin = timeToMinutes(b.hhmm);
    if (aMin !== null && bMin !== null && aMin !== bMin) return aMin - bMin;
    if (a.ms !== null && b.ms === null) return -1;
    if (a.ms === null && b.ms !== null) return 1;
    return 0;
  });
  return valid[0];
}

function pickEarlierText(candidates: {value?: string; ms: number | null}[]): string {
  const valid = candidates
    .map((c) => ({value: String(c.value || '').trim(), ms: c.ms}))
    .filter((c) => Boolean(c.value));
  if (valid.length === 0) return '';
  valid.sort((a, b) => {
    if (a.ms !== null && b.ms !== null && a.ms !== b.ms) return a.ms - b.ms;
    if (a.ms !== null && b.ms === null) return -1;
    if (a.ms === null && b.ms !== null) return 1;
    return 0;
  });
  return valid[0].value;
}

function isSafePhotoUrl(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (
    clean.startsWith('https://') ||
    clean.startsWith('http://') ||
    clean.startsWith('data:image/')
  ) {
    return clean;
  }
  return '';
}

function pushUniqueText(list: string[], raw?: string): void {
  const clean = String(raw || '').trim();
  if (!clean) return;
  const norm = normalizePart(clean);
  if (!list.some((existing) => normalizePart(existing) === norm)) {
    list.push(clean);
  }
}

function computeCompleteness(row: {
  destination: string;
  vehicleType: string;
  vehicle: string;
  departedAt: string;
  returnedAt: string;
  quantityMatch: QuantityMatchResult;
}): number {
  let score = 0;
  if (row.destination.trim()) score += 1;
  if (row.vehicleType.trim() || row.vehicle.trim()) score += 1;
  if (row.departedAt.trim()) score += 1;
  if (row.returnedAt.trim()) score += 1;
  if (row.quantityMatch.kind === 'matched') score += 1;
  return score;
}

function formatBlockTitle(destination: string, vehicleType: string): string {
  return [String(destination || '').trim(), String(vehicleType || '').trim()]
    .filter(Boolean)
    .join(' · ');
}

function formatQtyText(rawQty: number | string | undefined, unit?: string): string {
  if (rawQty === undefined || rawQty === null || rawQty === '') return '';
  const cleanedStr = String(rawQty)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٫،,]/g, '.')
    .trim();
  const num = Number(cleanedStr);
  if (!Number.isFinite(num)) return cleanedStr;
  const rounded = Math.round((num + Number.EPSILON) * 1000) / 1000;
  const cleanUnit = String(unit || '').trim();
  return cleanUnit ? `${rounded} ${cleanUnit}` : String(rounded);
}

function normalizeClosings(
  closeDays: CloseDaySheetRecord[],
  dailyClosings: DailyClosingRecord[]
): NormalizedClosing[] {
  const seen = new Set<string>();
  const out: NormalizedClosing[] = [];

  for (const item of closeDays) {
    if (!item || typeof item !== 'object') continue;
    const date = extractDayKey(item.date);
    const repName = String(item.repName || '').trim();
    const client = String(item.client || '').trim();
    const vehicle = String(item.vehicle || '').trim();
    const qtyText = formatQtyText(item.receivedQty);
    if (!date || !qtyText) continue;
    const key = `${date}|${normalizePart(repName)}|${normalizePart(client)}|${stripPlateAndDigits(vehicle)}|${qtyText}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({id: item.id, date, repName, client, vehicle, qtyText});
  }

  for (const item of dailyClosings) {
    if (!item || typeof item !== 'object') continue;
    const date = extractDayKey(item.date);
    const repName = String(item.repName || '').trim();
    const client = String(item.clientName || '').trim();
    const vehicle = String(item.truckOwner || '').trim();
    const qtyText = formatQtyText(item.quantity, item.unit);
    if (!date || !qtyText) continue;
    const key = `${date}|${normalizePart(repName)}|${normalizePart(client)}|${stripPlateAndDigits(vehicle)}|${qtyText}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({id: item.id, date, repName, client, vehicle, qtyText});
  }

  return out;
}

function matchClosingVehicle(pool: NormalizedClosing[], rowVehicle: string): NormalizedClosing[] {
  const rowNoPlate = stripPlateAndDigits(rowVehicle);
  if (!rowNoPlate) return [];

  const rowSpecific = extractSpecificVehicleWords(rowVehicle);
  if (rowSpecific.length > 0) {
    const specificMatches = pool.filter((c) => {
      const cNoPlate = stripPlateAndDigits(c.vehicle);
      if (!cNoPlate) return false;
      const cSpecific = extractSpecificVehicleWords(c.vehicle);
      if (cSpecific.length > 0) {
        return rowSpecific.some((rw) => cSpecific.includes(rw) || cNoPlate.includes(rw));
      }
      return rowSpecific.some((rw) => cNoPlate.includes(rw));
    });
    if (specificMatches.length > 0) return specificMatches;
  }

  return pool.filter((c) => {
    const cNoPlate = stripPlateAndDigits(c.vehicle);
    if (!cNoPlate) return false;
    return rowNoPlate.includes(cNoPlate) || cNoPlate.includes(rowNoPlate);
  });
}

function matchClosingQuantity(
  row: {repName: string; client: string; vehicle: string},
  day: string,
  closings: NormalizedClosing[]
): QuantityMatchResult {
  const repNorm = normalizePart(row.repName);
  if (!repNorm) {
    return {text: 'محتاج اسم المندوب', kind: 'muted'};
  }

  const sameRepDay = closings.filter(
    (c) => c.date === day && normalizePart(c.repName) === repNorm
  );
  if (sameRepDay.length === 0) {
    return {text: 'مفيش تقفيل مطابق', kind: 'muted'};
  }

  const clientNorm = normalizePart(row.client);
  let byClient: NormalizedClosing[] = [];
  if (clientNorm) {
    byClient = sameRepDay.filter((c) => {
      const cc = normalizePart(c.client);
      return Boolean(cc && (cc === clientNorm || cc.includes(clientNorm) || clientNorm.includes(cc)));
    });
    if (byClient.length === 1) {
      return {text: byClient[0].qtyText, kind: 'matched'};
    }
    if (byClient.length > 1) {
      const narrowed = matchClosingVehicle(byClient, row.vehicle);
      if (narrowed.length === 1) {
        return {text: narrowed[0].qtyText, kind: 'matched'};
      }
      return {text: 'أكتر من تقفيل', kind: 'warn'};
    }
  }

  const byVehicle = matchClosingVehicle(sameRepDay, row.vehicle);
  if (byVehicle.length === 1) {
    return {text: byVehicle[0].qtyText, kind: 'matched'};
  }
  if (byVehicle.length > 1) {
    return {text: 'أكتر من تقفيل', kind: 'warn'};
  }

  return {text: 'مفيش تقفيل مطابق', kind: 'muted'};
}

function isSameMovement(dispatch: DispatchHistoryItem, voice: VoiceMovement): boolean {
  const dispRep = normalizePart(dispatch.repName);
  const voiceRep = normalizePart(voice.repName);
  if (!dispRep || !voiceRep || dispRep !== voiceRep) return false;

  const dispPlateDigits = normalizeDigits(dispatch.vehicleNumber);
  const dispVehicleNorm = normalizePart(
    [dispatch.vehicleType, dispatch.driverName, dispatch.vehicleNumber].filter(Boolean).join(' ')
  );
  const voiceVehiclesNorm = voice.vehicles.map((v) => normalizePart(v.text)).filter(Boolean);
  const voiceVehicleJoined = voiceVehiclesNorm.join(' ');
  const voicePlateDigits = normalizeDigits(voiceVehicleJoined);

  const plateMatch = Boolean(
    dispPlateDigits &&
      dispPlateDigits.length >= 2 &&
      voicePlateDigits &&
      voicePlateDigits.includes(dispPlateDigits)
  );
  const textMatch = Boolean(
    dispVehicleNorm &&
      voiceVehiclesNorm.some((vt) => vt === dispVehicleNorm || vt.includes(dispVehicleNorm))
  );
  const driverMatch = Boolean(
    normalizePart(dispatch.driverName) &&
      voiceVehicleJoined &&
      voiceVehicleJoined.includes(normalizePart(dispatch.driverName))
  );

  const dispMins = timeToMinutes(extractLocalTimeHHMM(dispatch.createdAt));
  const voiceMins = timeToMinutes(sanitizeTimeString(voice.departedAt));
  const timeClose =
    dispMins !== null && voiceMins !== null && Math.abs(dispMins - voiceMins) <= 15;

  return plateMatch || textMatch || (driverMatch && timeClose);
}

export function RepExitDetailsView({
  accounts,
  serverDispatches = [],
  serverVehicles = [],
  movementReports = [],
  closeDays = [],
  dailyClosings = [],
  savedClients = [],
  savedPlaces = [],
  autoStartVoice = false,
  onAutoStartConsumed,
  onToast,
}: RepExitDetailsViewProps) {
  const todayKey = getLocalDayKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [voiceMovements, setVoiceMovements] = useState<VoiceMovement[]>(loadVoiceMovements);
  const [externalMovementsVersion, setExternalMovementsVersion] = useState(0);
  const [collapsedDispatchIds, setCollapsedDispatchIds] = useState<Set<string>>(
    loadCollapsedDispatchIds
  );
  const [localRepOverrides, setLocalRepOverrides] = useState<Record<string, string>>(
    loadLocalRepOverrides
  );
  const [editingRepRowId, setEditingRepRowId] = useState<string | null>(null);
  const [repPickerValue, setRepPickerValue] = useState('');

  useEffect(() => {
    const onDeviceStateUpdated = (evt: Event) => {
      const keys = (evt as CustomEvent<{keys?: string[]}>)?.detail?.keys;
      if (!Array.isArray(keys)) return;
      if (keys.some((k) => k.startsWith('mv:'))) {
        setVoiceMovements(loadVoiceMovements());
        setExternalMovementsVersion((v) => v + 1);
      }
      if (keys.includes('reps')) {
        setLocalRepOverrides(loadLocalRepOverrides());
      }
    };
    window.addEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    return () => {
      window.removeEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    };
  }, []);

  const savedVehicles = useMemo(() => {
    const local = loadLocalVehicles();
    if (serverVehicles.length === 0) return local;
    const seen = new Set<string>();
    const out: DispatchVehicleMapping[] = [];
    for (const v of [...serverVehicles, ...local]) {
      const key = normalizeDigits(v.vehicleNumber) || normalizePart(v.vehicleNumber);
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      out.push(v);
    }
    return out;
  }, [serverVehicles]);

  const savedReps = useMemo(() => loadLocalReps(), []);
  const vehicleTypes = useMemo(() => loadLocalVehicleTypes(), []);

  const allClosings = useMemo(
    () => normalizeClosings(closeDays, dailyClosings),
    [closeDays, dailyClosings]
  );

  const repOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const pushName = (raw?: string) => {
      const clean = String(raw || '').trim();
      if (!clean) return;
      const key = normalizePart(clean);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    };
    accounts.forEach((acc) => pushName(acc.name));
    Object.values(savedReps).forEach((entry) => pushName(entry.repName));
    allClosings.forEach((c) => pushName(c.repName));
    return out.sort((a, b) => a.localeCompare(b, 'ar'));
  }, [accounts, allClosings, savedReps]);

  const mergedDispatches = useMemo(() => {
    const localHistory = loadLocalHistory();
    const byId = new Set<string>();
    const bySigDay = new Set<string>();
    const combined: DispatchHistoryItem[] = [];

    for (const item of [...serverDispatches, ...localHistory]) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim();
      const dayKey = extractDayKey(item.createdAt);
      const sig = `${dayKey}|${buildDispatchSignature(item)}`;
      if ((id && byId.has(id)) || (dayKey && bySigDay.has(sig))) continue;
      if (id) byId.add(id);
      if (dayKey) bySigDay.add(sig);
      combined.push(item);
    }
    return combined;
  }, [serverDispatches, voiceMovements]);

  const handleToggleRowCollapsed = (row: RepExitRow, nextVal: boolean) => {
    if (row.voiceId) {
      const updated = loadVoiceMovements().map((m) =>
        m.id === row.voiceId
          ? {...m, collapsed: nextVal, updatedAt: new Date().toISOString()}
          : m
      );
      saveVoiceMovements(updated);
      setVoiceMovements(updated);
      setExternalMovementsVersion((v) => v + 1);
    }
    if (row.source === 'dispatch' || row.source === 'merged' || row.source === 'report') {
      setCollapsedDispatchIds((prev) => {
        const next = new Set(prev);
        if (nextVal) {
          next.add(row.id);
        } else {
          next.delete(row.id);
        }
        saveCollapsedDispatchIds(next);
        return next;
      });
    }
  };

  const handleOpenRepPicker = (row: RepExitRow) => {
    setEditingRepRowId(row.id);
    setRepPickerValue(row.isLocalRep ? row.repName : '');
  };

  const handleCloseRepPicker = () => {
    setEditingRepRowId(null);
    setRepPickerValue('');
  };

  const handleSaveLocalRep = () => {
    if (!editingRepRowId) return;
    const clean = repPickerValue.trim();
    setLocalRepOverrides((prev) => {
      const next = {...prev};
      if (clean) {
        next[editingRepRowId] = clean;
      } else {
        delete next[editingRepRowId];
      }
      saveLocalRepOverrides(next);
      return next;
    });
    handleCloseRepPicker();
  };

  const handleClearLocalRep = () => {
    if (!editingRepRowId) return;
    setLocalRepOverrides((prev) => {
      const next = {...prev};
      delete next[editingRepRowId];
      saveLocalRepOverrides(next);
      return next;
    });
    handleCloseRepPicker();
  };

  const rows = useMemo<RepExitRow[]>(() => {
    const activeDay = selectedDate || todayKey;
    const nextDay = shiftLocalDayKey(activeDay, 1);

    const dayDispatches = mergedDispatches.filter(
      (item) =>
        extractDayKey(item.createdAt) === activeDay &&
        !isExcludedRestaurantsDestination(item.routeTo)
    );
    const dayVoice = voiceMovements.filter(
      (m) => m.day === activeDay && !isExcludedRestaurantsDestination(m.destination)
    );

    // Only departure reports with moved === true create or merge into blocks
    const dayDepartureReports = movementReports
      .filter(
        (r) =>
          r &&
          r.type === 'departure' &&
          r.moved === true &&
          getReportDayKey(r) === activeDay
      )
      .sort((a, b) => (parseTimestampMs(a.reportedAt) || 0) - (parseTimestampMs(b.reportedAt) || 0));

    // Return reports on activeDay, plus overnight after-midnight returns from nextDay
    const candidateReturnReports = movementReports
      .filter((r) => {
        if (!r || r.type !== 'return') return false;
        const rDay = getReportDayKey(r);
        if (rDay === activeDay) return true;
        if (nextDay && rDay === nextDay && isAfterMidnightLocal(r.reportedAt)) return true;
        return false;
      })
      .sort((a, b) => (parseTimestampMs(a.reportedAt) || 0) - (parseTimestampMs(b.reportedAt) || 0));

    interface WorkingRow {
      id: string;
      voiceId?: string;
      reportId?: string;
      sourceRepName: string;
      repName: string;
      isLocalRep: boolean;
      dispDestination: string;
      dispDestMs: number | null;
      dispVehicleType: string;
      dispVehicleMs: number | null;
      reportDestination: string;
      reportDestMs: number | null;
      reportVehicleType: string;
      reportVehicleMs: number | null;
      vehicle: string;
      client: string;
      departedCandidates: (TimedValue | null)[];
      returnedCandidates: (TimedValue | null)[];
      notes: string[];
      hasProblems: boolean;
      photoUrls: string[];
      hasReturnReport: boolean;
      collapsed: boolean;
      source: 'dispatch' | 'voice' | 'report' | 'merged';
    }

    const matchedVoiceIds = new Set<string>();
    const working: WorkingRow[] = [];

    for (const disp of dayDispatches) {
      const matchedVoice = dayVoice.find(
        (vm) => !matchedVoiceIds.has(vm.id) && isSameMovement(disp, vm)
      );
      if (matchedVoice) {
        matchedVoiceIds.add(matchedVoice.id);
      }

      const dispVehicle = [disp.vehicleType, disp.driverName, disp.vehicleNumber]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .join(' ');
      const voiceVehicle = matchedVoice
        ? matchedVoice.vehicles
            .map((v) => String(v.text || '').trim())
            .filter(Boolean)
            .join(' + ')
        : '';
      const dispMs = parseTimestampMs(disp.createdAt);
      const dispHHMM = extractLocalTimeHHMM(disp.createdAt);
      const voiceDepHHMM = matchedVoice ? sanitizeTimeString(matchedVoice.departedAt) : '';
      const voiceRetHHMM = matchedVoice
        ? sanitizeTimeString(matchedVoice.returnedAt) || String(matchedVoice.returnedAt || '').trim()
        : '';
      const client = (matchedVoice?.client || '').trim();
      const sourceRepName =
        String(disp.repName || '').trim() || String(matchedVoice?.repName || '').trim();
      const rowId = `d_${disp.id}`;
      const localRepName = sourceRepName ? '' : (localRepOverrides[rowId] || '').trim();
      const repName = sourceRepName || localRepName;
      const isLocalRep = !sourceRepName && Boolean(localRepName);
      const isCollapsed = Boolean(matchedVoice?.collapsed) || collapsedDispatchIds.has(rowId);

      working.push({
        id: rowId,
        voiceId: matchedVoice?.id,
        sourceRepName,
        repName,
        isLocalRep,
        dispDestination: String(disp.routeTo || '').trim(),
        dispDestMs: dispMs,
        dispVehicleType: String(disp.vehicleType || '').trim(),
        dispVehicleMs: dispMs,
        reportDestination: '',
        reportDestMs: null,
        reportVehicleType: '',
        reportVehicleMs: null,
        vehicle: voiceVehicle || dispVehicle,
        client,
        departedCandidates: [
          dispHHMM
            ? {hhmm: dispHHMM, ms: dispMs, sourceLabel: 'من تسجيل العربية'}
            : null,
          voiceDepHHMM
            ? {
                hhmm: voiceDepHHMM,
                ms: matchedVoice ? parseTimestampMs(matchedVoice.createdAt) : null,
                sourceLabel: 'من تسجيل صوتي',
              }
            : null,
        ],
        returnedCandidates: [
          voiceRetHHMM
            ? {hhmm: voiceRetHHMM, ms: null, sourceLabel: 'من تسجيل صوتي'}
            : null,
        ],
        notes: [],
        hasProblems: false,
        photoUrls: [],
        hasReturnReport: false,
        collapsed: isCollapsed,
        source: matchedVoice ? 'merged' : 'dispatch',
      });
    }

    for (const vm of dayVoice) {
      if (matchedVoiceIds.has(vm.id)) continue;
      const departedAt = sanitizeTimeString(vm.departedAt);
      const returnedAt =
        sanitizeTimeString(vm.returnedAt) || String(vm.returnedAt || '').trim();
      const vehicle = vm.vehicles
        .map((v) => String(v.text || '').trim())
        .filter(Boolean)
        .join(' + ');
      const rowId = `v_${vm.id}`;
      const sourceRepName = String(vm.repName || '').trim();
      const localRepName = sourceRepName ? '' : (localRepOverrides[rowId] || '').trim();
      const repName = sourceRepName || localRepName;
      const isLocalRep = !sourceRepName && Boolean(localRepName);
      const client = String(vm.client || '').trim();

      working.push({
        id: rowId,
        voiceId: vm.id,
        sourceRepName,
        repName,
        isLocalRep,
        dispDestination: '',
        dispDestMs: null,
        dispVehicleType: '',
        dispVehicleMs: null,
        reportDestination: '',
        reportDestMs: null,
        reportVehicleType: '',
        reportVehicleMs: null,
        vehicle,
        client,
        departedCandidates: [
          departedAt
            ? {hhmm: departedAt, ms: parseTimestampMs(vm.createdAt), sourceLabel: 'من تسجيل صوتي'}
            : null,
        ],
        returnedCandidates: [
          returnedAt ? {hhmm: returnedAt, ms: null, sourceLabel: 'من تسجيل صوتي'} : null,
        ],
        notes: [],
        hasProblems: false,
        photoUrls: [],
        hasReturnReport: false,
        collapsed: Boolean(vm.collapsed),
        source: 'voice',
      });
    }

    // Merge departure movementReports into matching rep blocks, or create a new block immediately
    for (const rep of dayDepartureReports) {
      const repNameNorm = normalizePart(rep.repName);
      const repMs = parseTimestampMs(rep.reportedAt);
      const repHHMM = extractLocalTimeHHMM(rep.reportedAt);

      let matched: WorkingRow | undefined;
      if (repNameNorm) {
        const candidates = working.filter(
          (w) => !w.reportId && normalizePart(w.repName) === repNameNorm
        );
        if (candidates.length === 1) {
          matched = candidates[0];
        } else if (candidates.length > 1) {
          const repVehNorm = normalizePart(rep.vehicleType);
          const vehMatch = repVehNorm
            ? candidates.find((w) =>
                normalizePart(w.dispVehicleType || w.vehicle).includes(repVehNorm)
              )
            : undefined;
          if (vehMatch) {
            matched = vehMatch;
          } else {
            matched = [...candidates].sort((a, b) => {
              const aDep = pickEarlierTime(a.departedCandidates);
              const bDep = pickEarlierTime(b.departedCandidates);
              const aDiff =
                aDep?.ms !== null && aDep?.ms !== undefined && repMs !== null
                  ? Math.abs(aDep.ms - repMs)
                  : Number.MAX_SAFE_INTEGER;
              const bDiff =
                bDep?.ms !== null && bDep?.ms !== undefined && repMs !== null
                  ? Math.abs(bDep.ms - repMs)
                  : Number.MAX_SAFE_INTEGER;
              return aDiff - bDiff;
            })[0];
          }
        }
      }

      const photoSafe = isSafePhotoUrl(rep.photoUrl) || isSafePhotoUrl(rep.photoDataUrl);
      if (matched) {
        matched.reportId = rep.id;
        matched.source = 'merged';
        if (rep.destinationTo) {
          matched.reportDestination = String(rep.destinationTo).trim();
          matched.reportDestMs = repMs;
        }
        if (rep.vehicleType) {
          matched.reportVehicleType = String(rep.vehicleType).trim();
          matched.reportVehicleMs = repMs;
          if (!matched.vehicle) matched.vehicle = matched.reportVehicleType;
        }
        if (!matched.client && rep.orderClient) {
          matched.client = String(rep.orderClient).trim();
        }
        if (repHHMM) {
          matched.departedCandidates.push({
            hhmm: repHHMM,
            ms: repMs,
            sourceLabel: 'من إبلاغ المندوب',
          });
        }
        pushUniqueText(matched.notes, rep.notes);
        if (rep.hasProblems === true) matched.hasProblems = true;
        if (photoSafe && !matched.photoUrls.includes(photoSafe)) {
          matched.photoUrls.push(photoSafe);
        }
      } else {
        const rowId = `r_${rep.id}`;
        const sourceRepName = String(rep.repName || '').trim();
        const localRepName = sourceRepName ? '' : (localRepOverrides[rowId] || '').trim();
        const repName = sourceRepName || localRepName;
        const isLocalRep = !sourceRepName && Boolean(localRepName);
        const notes: string[] = [];
        pushUniqueText(notes, rep.notes);

        working.push({
          id: rowId,
          reportId: rep.id,
          sourceRepName,
          repName,
          isLocalRep,
          dispDestination: '',
          dispDestMs: null,
          dispVehicleType: '',
          dispVehicleMs: null,
          reportDestination: String(rep.destinationTo || '').trim(),
          reportDestMs: repMs,
          reportVehicleType: String(rep.vehicleType || '').trim(),
          reportVehicleMs: repMs,
          vehicle: String(rep.vehicleType || '').trim(),
          client: String(rep.orderClient || '').trim(),
          departedCandidates: [
            repHHMM
              ? {hhmm: repHHMM, ms: repMs, sourceLabel: 'من إبلاغ المندوب'}
              : null,
          ],
          returnedCandidates: [],
          notes,
          hasProblems: rep.hasProblems === true,
          photoUrls: photoSafe ? [photoSafe] : [],
          hasReturnReport: false,
          collapsed: collapsedDispatchIds.has(rowId),
          source: 'report',
        });
      }
    }

    // Attach return reports to the latest open departure of the same rep (never create standalone return blocks)
    for (const ret of candidateReturnReports) {
      const repNameNorm = normalizePart(ret.repName);
      if (!repNameNorm) continue;
      const retMs = parseTimestampMs(ret.reportedAt);
      const retHHMM = extractLocalTimeHHMM(ret.reportedAt);
      const retDay = getReportDayKey(ret);

      const openCandidates = working.filter((w) => {
        if (w.hasReturnReport) return false;
        if (normalizePart(w.repName) !== repNameNorm) return false;
        const dep = pickEarlierTime(w.departedCandidates);
        // After-midnight return on activeDay belongs to previous day unless this activeDay departure already left earlier
        if (retDay === activeDay && isAfterMidnightLocal(ret.reportedAt)) {
          if (dep?.ms !== null && dep?.ms !== undefined && retMs !== null) {
            return dep.ms <= retMs;
          }
          return false;
        }
        return true;
      });

      if (openCandidates.length === 0) continue;

      // Latest open departure for the same rep
      const target = [...openCandidates].sort((a, b) => {
        const aDep = pickEarlierTime(a.departedCandidates);
        const bDep = pickEarlierTime(b.departedCandidates);
        const aMs = aDep?.ms ?? -1;
        const bMs = bDep?.ms ?? -1;
        if (aMs !== bMs) return bMs - aMs;
        const aMin = timeToMinutes(aDep?.hhmm) ?? -1;
        const bMin = timeToMinutes(bDep?.hhmm) ?? -1;
        return bMin - aMin;
      })[0];

      target.hasReturnReport = true;
      if (retHHMM) {
        target.returnedCandidates.push({
          hhmm: retHHMM,
          ms: retMs,
          sourceLabel: 'من إبلاغ المندوب',
        });
      }
      pushUniqueText(target.notes, ret.notes);
      if (ret.hasProblems === true) target.hasProblems = true;
      const photoSafe = isSafePhotoUrl(ret.photoUrl) || isSafePhotoUrl(ret.photoDataUrl);
      if (photoSafe && !target.photoUrls.includes(photoSafe)) {
        target.photoUrls.push(photoSafe);
      }
    }

    const out: RepExitRow[] = working.map((w) => {
      const destination = pickEarlierText([
        {value: w.reportDestination, ms: w.reportDestMs},
        {value: w.dispDestination, ms: w.dispDestMs},
      ]);
      const vehicleType = pickEarlierText([
        {value: w.reportVehicleType, ms: w.reportVehicleMs},
        {value: w.dispVehicleType, ms: w.dispVehicleMs},
      ]);
      const departed = pickEarlierTime(w.departedCandidates);
      const returned = pickEarlierTime(w.returnedCandidates);
      const departedAt = departed?.hhmm || '';
      const returnedAt = returned?.hhmm || '';
      const quantityMatch = matchClosingQuantity(
        {repName: w.repName, client: w.client, vehicle: w.vehicle || vehicleType},
        activeDay,
        allClosings
      );
      const completeness = computeCompleteness({
        destination,
        vehicleType,
        vehicle: w.vehicle,
        departedAt,
        returnedAt,
        quantityMatch,
      });

      return {
        id: w.id,
        voiceId: w.voiceId,
        reportId: w.reportId,
        repName: w.repName,
        isLocalRep: w.isLocalRep,
        destination,
        vehicleType,
        vehicle: w.vehicle,
        client: w.client,
        departed,
        returned,
        departedAt,
        returnedAt,
        notes: w.notes,
        hasProblems: w.hasProblems,
        photoUrls: w.photoUrls,
        quantityMatch,
        completeness,
        collapsed: w.collapsed,
        sortKey: departedAt,
        source: w.source,
      };
    });

    return out.sort((a, b) => {
      if (b.completeness !== a.completeness) return b.completeness - a.completeness;
      const aMin = timeToMinutes(a.sortKey);
      const bMin = timeToMinutes(b.sortKey);
      if (aMin !== null && bMin !== null && aMin !== bMin) return bMin - aMin;
      if (aMin !== null && bMin === null) return -1;
      if (aMin === null && bMin !== null) return 1;
      return b.id.localeCompare(a.id);
    });
  }, [
    allClosings,
    collapsedDispatchIds,
    localRepOverrides,
    mergedDispatches,
    movementReports,
    selectedDate,
    todayKey,
    voiceMovements,
  ]);

  const formattedSelectedDate = selectedDate ? formatDateDMY(selectedDate) : formatDateDMY(todayKey);

  return (
    <div className="space-y-4">
      <ScreenBanner spec={SCREEN_BANNERS.repExitDetails} />

      <DispatchVoicePanel
        accounts={accounts}
        vehicleTypes={vehicleTypes}
        savedVehicles={savedVehicles}
        savedReps={savedReps}
        savedClients={savedClients}
        savedPlaces={savedPlaces}
        hideTodayTable
        inlineEditor
        externalMovementsVersion={externalMovementsVersion}
        autoStartVoice={autoStartVoice}
        onAutoStartConsumed={onAutoStartConsumed}
        onMovementsChange={setVoiceMovements}
        onToast={onToast}
      />

      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        <div className="p-3 sm:p-4 border-b border-[#EFEAE3] dark:border-[#2C2428] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                <CalendarDays className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#EEF1F6] leading-tight">
                  سجل خروج المناديب
                </h2>
                <p className="text-[11px] font-bold text-[#4F4742] dark:text-[#A7EAE3]/80">
                  {formattedSelectedDate} · عدد الحركات:{' '}
                  <span dir="ltr" className="font-mono-tabular">
                    {rows.length}
                  </span>
                </p>
              </div>
            </div>

            {selectedDate !== todayKey && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayKey)}
                className="btn-secondary-app px-3 min-h-[38px] text-xs whitespace-nowrap"
              >
                النهاردة
              </button>
            )}
          </div>

          <div className="max-w-xs">
            <label
              htmlFor="repExitDatePicker"
              className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] mb-1"
            >
              التاريخ
            </label>
            <DateInputDMY
              id="repExitDatePicker"
              ariaLabel="اختيار تاريخ تفاصيل خروج المناديب"
              value={selectedDate}
              onChange={(next) => setSelectedDate(next || todayKey)}
              className="app-field w-full px-3 py-2 min-h-[44px] text-sm font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
            />
          </div>
        </div>

        <div className="p-2.5 sm:p-4 bg-[#EDF2F7] dark:bg-[#0D0A0B]">
          {rows.length === 0 ? (
            <div className="rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] bg-white dark:bg-[#161214] px-3 py-8 text-center text-xs sm:text-sm font-bold text-[#4F4742] dark:text-[#A7EAE3]/75">
              لا توجد حركات مسجلة في هذا اليوم.
            </div>
          ) : (
            <div className="space-y-2.5">
              {rows.map((row) => {
                const blockTitle = formatBlockTitle(row.destination, row.vehicleType);
                const qtyClass =
                  row.quantityMatch.kind === 'matched'
                    ? 'font-extrabold text-teal-800 dark:text-[#A7EAE3]'
                    : row.quantityMatch.kind === 'warn'
                    ? 'font-bold text-amber-800 dark:text-amber-300'
                    : 'font-semibold text-[#4F4742]/80 dark:text-[#A7EAE3]/65';

                return (
                  <article
                    key={row.id}
                    className={`rounded-2xl border-2 p-3 sm:p-3.5 transition-all ${
                      row.collapsed
                        ? 'opacity-55 bg-[#EFEAE3]/75 dark:bg-[#1F191C] border-[#C9C0B7] dark:border-[#3A3035]'
                        : 'bg-white dark:bg-[#161214] border-[#EFEAE3] dark:border-[#2C2428] shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {blockTitle && (
                            <h3 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#EEF1F6] leading-snug">
                              {blockTitle}
                            </h3>
                          )}
                          {row.hasProblems && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300 text-[10px] sm:text-xs font-extrabold">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              مشاكل
                            </span>
                          )}
                        </div>

                        {row.notes.length > 0 && (
                          <p className="text-[11px] sm:text-xs font-semibold text-[#594E47] dark:text-[#C7BBB3] leading-snug whitespace-pre-line">
                            {row.notes.join('\n')}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleRowCollapsed(row, !row.collapsed)}
                        aria-pressed={row.collapsed}
                        className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border text-xs font-extrabold px-2.5 py-1.5 min-h-[34px] shrink-0 transition-colors cursor-pointer ${
                          row.collapsed
                            ? 'bg-teal-700 border-teal-800 text-white dark:bg-teal-600 dark:border-teal-500'
                            : 'bg-[#FAF8F5] border-[#DDD4CA] text-[#4F4742] hover:bg-[#EFEAE3] dark:bg-[#1E191B] dark:border-[#3A3035] dark:text-[#A7EAE3]'
                        }`}
                      >
                        {row.collapsed && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span>تم</span>
                      </button>
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2 text-[11px] sm:text-xs">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-[#6B5F58] dark:text-[#A7EAE3]/65">
                          المندوب
                        </span>
                        {!row.repName ? (
                          <button
                            type="button"
                            onClick={() => handleOpenRepPicker(row)}
                            className="text-right font-bold text-amber-800 dark:text-amber-300 underline decoration-dotted leading-tight cursor-pointer"
                          >
                            محتاج اسم المندوب
                          </button>
                        ) : row.isLocalRep ? (
                          <button
                            type="button"
                            onClick={() => handleOpenRepPicker(row)}
                            className="text-right leading-tight cursor-pointer"
                          >
                            <span className="font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                              {row.repName}
                            </span>{' '}
                            <span className="text-[10px] font-semibold text-[#0F766E] dark:text-[#A7EAE3] whitespace-nowrap">
                              (محلي)
                            </span>
                          </button>
                        ) : (
                          <span className="font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                            {row.repName}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-[#6B5F58] dark:text-[#A7EAE3]/65">
                          العميل
                        </span>
                        <span className="font-bold text-[#4F4742] dark:text-[#A7EAE3]/85 break-words">
                          {row.client || '—'}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-[#6B5F58] dark:text-[#A7EAE3]/65">
                          العربية
                        </span>
                        <span className="font-bold text-[#1E1A18] dark:text-[#EEF1F6] break-words">
                          {row.vehicle || '—'}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-[#6B5F58] dark:text-[#A7EAE3]/65">
                          اتحرك
                        </span>
                        {row.departed ? (
                          <div className="leading-snug">
                            <span dir="rtl" className="font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                              {formatTime12Ar(row.departed.hhmm)}
                            </span>
                            <span className="ms-1 text-[10px] font-semibold text-[#6B5F58] dark:text-[#A7EAE3]/75">
                              ({row.departed.sourceLabel})
                            </span>
                          </div>
                        ) : (
                          <span className="font-bold text-[#4F4742]">—</span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-[#6B5F58] dark:text-[#A7EAE3]/65">
                          رجع
                        </span>
                        {row.returned ? (
                          <div className="leading-snug">
                            <span dir="rtl" className="font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                              {formatTime12Ar(row.returned.hhmm)}
                            </span>
                            <span className="ms-1 text-[10px] font-semibold text-[#6B5F58] dark:text-[#A7EAE3]/75">
                              ({row.returned.sourceLabel})
                            </span>
                          </div>
                        ) : (
                          <span className="font-bold text-[#4F4742]">—</span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-[#6B5F58] dark:text-[#A7EAE3]/65">
                          الكمية
                        </span>
                        <span className={`break-words ${qtyClass}`}>{row.quantityMatch.text}</span>
                      </div>
                    </div>

                    {row.photoUrls.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-[#EFEAE3] dark:border-[#2C2428] flex flex-wrap gap-2">
                        {row.photoUrls.map((url, idx) => (
                          <a
                            key={`${row.id}_photo_${idx}`}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-extrabold text-[#6b102e] dark:text-amber-300 underline decoration-dotted hover:opacity-80"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {row.photoUrls.length > 1
                                ? `صورة الإبلاغ ${idx + 1}`
                                : 'صورة الإبلاغ'}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {editingRepRowId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[85] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full max-w-sm bg-white dark:bg-[#161214] rounded-t-3xl sm:rounded-3xl border-t-4 sm:border-2 border-[#6b102e] dark:border-[#881337] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#EFEAE3] dark:border-[#2C2428]">
              <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                تحديد اسم المندوب
              </h3>
              <button
                type="button"
                onClick={handleCloseRepPicker}
                aria-label="إلغاء"
                className="w-9 h-9 rounded-xl bg-[#EDF2F7] dark:bg-[#204349] text-[#1E1A18] dark:text-[#EEF1F6] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] font-bold text-[#4F4742] dark:text-[#A7EAE3]/80 leading-relaxed">
              الاسم بيتحفظ محليًا للربط في الجدول ده بس بدون تعديل السجل أو الشيت.
            </p>

            {repOptions.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  اختر من المناديب
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto py-0.5">
                  {repOptions.map((name) => {
                    const selected = normalizePart(repPickerValue) === normalizePart(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setRepPickerValue(name)}
                        className={`rounded-xl border px-2.5 py-1.5 min-h-[36px] text-xs font-bold transition-colors ${
                          selected
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-[#D1D4DB] bg-white text-[#1E1A18] hover:border-[#0F766E] dark:border-[#204349] dark:bg-[#132B2F] dark:text-[#EEF1F6]'
                        }`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="localRepPickerInput"
                className="block text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
              >
                أو اكتب اسم المندوب
              </label>
              <input
                id="localRepPickerInput"
                type="text"
                value={repPickerValue}
                onChange={(e) => setRepPickerValue(e.target.value)}
                placeholder="اسم المندوب"
                className="app-field w-full px-3 py-2.5 min-h-[44px] text-sm font-bold text-[#1E1A18] dark:text-[#F5F2F0]"
              />
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleSaveLocalRep}
                className="btn-primary-app w-full min-h-[48px]"
              >
                حفظ
              </button>
              <div className={localRepOverrides[editingRepRowId] ? 'grid grid-cols-2 gap-2' : ''}>
                {localRepOverrides[editingRepRowId] && (
                  <button
                    type="button"
                    onClick={handleClearLocalRep}
                    className="btn-secondary-danger w-full min-h-[44px] text-xs sm:text-sm"
                  >
                    مسح الاسم
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseRepPicker}
                  className="btn-secondary-app w-full min-h-[44px] text-xs sm:text-sm"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
