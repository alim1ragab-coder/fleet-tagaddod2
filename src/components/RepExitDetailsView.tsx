import {useEffect, useMemo, useState} from 'react';
import {CalendarDays, Check, ChevronDown, X} from 'lucide-react';
import {
  Account,
  CloseDaySheetRecord,
  DailyClosingRecord,
  DispatchHistoryItem,
  DispatchVehicleMapping,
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

interface RepExitRow {
  id: string;
  voiceId?: string;
  repName: string;
  isLocalRep: boolean;
  vehicle: string;
  client: string;
  departedAt: string;
  returnedAt: string;
  quantityMatch: QuantityMatchResult;
  collapsed: boolean;
  sortKey: string;
  source: 'dispatch' | 'voice' | 'merged';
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
    if (row.source === 'dispatch' || row.source === 'merged') {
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

    const dayDispatches = mergedDispatches.filter(
      (item) => extractDayKey(item.createdAt) === activeDay
    );
    const dayVoice = voiceMovements.filter((m) => m.day === activeDay);

    const matchedVoiceIds = new Set<string>();
    const out: RepExitRow[] = [];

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
      const vehicle = voiceVehicle || dispVehicle;
      const departedAt =
        extractLocalTimeHHMM(disp.createdAt) ||
        (matchedVoice ? sanitizeTimeString(matchedVoice.departedAt) : '');
      const returnedAt = matchedVoice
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

      out.push({
        id: rowId,
        voiceId: matchedVoice?.id,
        repName,
        isLocalRep,
        vehicle,
        client,
        departedAt,
        returnedAt,
        quantityMatch: matchClosingQuantity({repName, client, vehicle}, activeDay, allClosings),
        collapsed: isCollapsed,
        sortKey: departedAt || extractLocalTimeHHMM(disp.createdAt) || '',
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

      out.push({
        id: rowId,
        voiceId: vm.id,
        repName,
        isLocalRep,
        vehicle,
        client,
        departedAt,
        returnedAt,
        quantityMatch: matchClosingQuantity({repName, client, vehicle}, activeDay, allClosings),
        collapsed: Boolean(vm.collapsed),
        sortKey: departedAt || extractLocalTimeHHMM(vm.createdAt) || '',
        source: 'voice',
      });
    }

    return out.sort((a, b) => {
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

        <div className="p-2 sm:p-4 bg-[#EDF2F7] dark:bg-[#0D0A0B]">
          <div className="overflow-hidden rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] bg-white dark:bg-[#161214]">
            <table className="w-full table-fixed text-[9.5px] sm:text-[12px]">
              <colgroup>
                <col className="w-[16%]" />
                <col className="w-[21%]" />
                <col className="w-[15%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[9%]" />
              </colgroup>
              <thead>
                <tr className="bg-[#EDF5F3] dark:bg-[#0F1A19] text-[#1E1A18] dark:text-[#EEF1F6]">
                  <th className="px-1 py-2 sm:px-2 text-right font-extrabold leading-tight break-words">
                    المندوب
                  </th>
                  <th className="px-1 py-2 sm:px-2 text-right font-extrabold leading-tight break-words">
                    العربية
                  </th>
                  <th className="px-1 py-2 sm:px-2 text-right font-extrabold leading-tight break-words">
                    العميل
                  </th>
                  <th className="px-1 py-2 sm:px-2 text-right font-extrabold leading-tight whitespace-nowrap">
                    اتحرك
                  </th>
                  <th className="px-1 py-2 sm:px-2 text-right font-extrabold leading-tight whitespace-nowrap">
                    رجع
                  </th>
                  <th className="px-1 py-2 sm:px-2 text-right font-extrabold leading-tight break-words">
                    الكمية
                  </th>
                  <th className="px-0.5 py-2 sm:px-2 text-center font-extrabold leading-tight whitespace-nowrap">
                    تم
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-8 text-center text-xs sm:text-sm font-bold text-[#4F4742] dark:text-[#A7EAE3]/75"
                    >
                      لا توجد حركات مسجلة في هذا اليوم.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    if (row.collapsed) {
                      return (
                        <tr
                          key={row.id}
                          onClick={() => handleToggleRowCollapsed(row, false)}
                          className="border-t border-[#EFEAE3] dark:border-[#2C2428] opacity-60 cursor-pointer hover:opacity-80 bg-[#FAF8F5] dark:bg-[#1C1618]"
                        >
                          <td colSpan={7} className="px-2 py-1.5 align-middle">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 font-bold text-[#1E1A18] dark:text-[#EEF1F6]">
                                <Check className="w-3.5 h-3.5 shrink-0 text-teal-700 dark:text-[#A7EAE3]" />
                                <span className="truncate">
                                  {row.repName || 'محتاج اسم المندوب'}
                                  {row.isLocalRep && (
                                    <span className="ms-1 text-[10px] font-semibold text-[#0F766E] dark:text-[#A7EAE3]">
                                      (محلي)
                                    </span>
                                  )}
                                </span>
                                {row.departedAt && (
                                  <span
                                    dir="rtl"
                                    className="text-[10px] sm:text-[11px] font-bold text-[#4F4742] dark:text-[#A7EAE3]/80 whitespace-nowrap shrink-0"
                                  >
                                    {formatTime12Ar(row.departedAt)}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleRowCollapsed(row, false);
                                }}
                                className="btn-ghost-app text-[10px] sm:text-[11px] min-h-[28px] py-0.5 px-2 shrink-0"
                              >
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                <span>فتح</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    const qtyClass =
                      row.quantityMatch.kind === 'matched'
                        ? 'font-extrabold text-teal-800 dark:text-[#A7EAE3]'
                        : row.quantityMatch.kind === 'warn'
                        ? 'font-bold text-amber-800 dark:text-amber-300'
                        : 'font-semibold text-[#4F4742]/80 dark:text-[#A7EAE3]/65';

                    return (
                      <tr
                        key={row.id}
                        className="border-t border-[#EFEAE3] dark:border-[#2C2428] hover:bg-[#FAF8F5] dark:hover:bg-[#1C1618]"
                      >
                        <td className="px-1 py-2 sm:px-2 align-top font-extrabold text-[#1E1A18] dark:text-[#EEF1F6] leading-tight break-words">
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
                              <span className="text-[8.5px] sm:text-[10px] font-semibold text-[#0F766E] dark:text-[#A7EAE3] whitespace-nowrap">
                                (محلي)
                              </span>
                            </button>
                          ) : (
                            row.repName
                          )}
                        </td>
                        <td className="px-1 py-2 sm:px-2 align-top font-bold text-[#1E1A18] dark:text-[#EEF1F6] leading-snug break-words">
                          {row.vehicle || '—'}
                        </td>
                        <td className="px-1 py-2 sm:px-2 align-top font-bold text-[#4F4742] dark:text-[#A7EAE3]/85 leading-snug break-words">
                          {row.client || '—'}
                        </td>
                        <td className="px-0.5 py-2 sm:px-2 align-top text-[#1E1A18] dark:text-[#EEF1F6] leading-tight">
                          <span dir="rtl" className="whitespace-nowrap font-bold text-[9px] sm:text-[12px]">
                            {formatTime12Ar(row.departedAt) || '—'}
                          </span>
                        </td>
                        <td className="px-0.5 py-2 sm:px-2 align-top text-[#1E1A18] dark:text-[#EEF1F6] leading-tight">
                          <span dir="rtl" className="whitespace-nowrap font-bold text-[9px] sm:text-[12px]">
                            {formatTime12Ar(row.returnedAt) || '—'}
                          </span>
                        </td>
                        <td className={`px-1 py-2 sm:px-2 align-top leading-tight break-words text-[9px] sm:text-[11px] ${qtyClass}`}>
                          {row.quantityMatch.text}
                        </td>
                        <td className="px-0.5 py-1.5 sm:px-1.5 align-top text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleRowCollapsed(row, true)}
                            className="inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-transparent border-0 text-[9.5px] sm:text-[12px] font-bold leading-tight px-1 py-0.5 sm:px-2 sm:py-1 min-h-[28px] text-[#5b626e] hover:text-[#1f2937] hover:bg-[#111827]/5 dark:text-[#a7eae3] dark:opacity-85 dark:hover:opacity-100 dark:hover:bg-[#a7eae3]/10 cursor-pointer"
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
