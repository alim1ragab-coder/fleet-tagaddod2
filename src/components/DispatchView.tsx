import {useMemo, useState} from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  Copy,
  History,
  MapPin,
  Phone,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Truck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {Account, DispatchHistoryItem, DispatchVehicleMapping} from '../types';
import {SharePayload, triggerUniversalShare} from '../utils/shareHelper';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {DispatchSendIcon} from './FleetIcons';
import {
  handleFormEnterAsNext,
  handleFormFocusCapture,
  SmartSuggestionInput,
} from './FormAssist';
import {ShareAppModal} from './ShareAppModal';

const VEHICLES_STORAGE_KEY = 'tagaddod_dispatch_vehicles_v1';
const DISMISSED_VEHICLES_KEY = 'tagaddod_dismissed_dispatch_vehicles_v1';
const DRIVERS_STORAGE_KEY = 'tagaddod_dispatch_drivers_v1';
const ROUTES_STORAGE_KEY = 'tagaddod_dispatch_routes_v1';
const HISTORY_STORAGE_KEY = 'tagaddod_dispatch_history_v1';

interface SavedDriverMapping {
  driverName: string;
  driverPhone: string;
  updatedAt: string;
}

const VEHICLE_TYPES = ['فنطاس', 'دبابة', 'جامبو', 'نقل'];

const DEFAULT_FROM_ROUTES = ['مخزن الأشراف', 'مخزن طنطا', 'مخزن الإسكندرية'];
const DEFAULT_TO_ROUTES = ['طنطا والعودة', 'الإسكندرية والعودة', 'المنصورة والعودة'];

function normalizeFieldPart(val: string): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ar-EG');
}

function normalizeSearchText(val: string): string {
  return String(val || '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ar-EG');
}

function normalizeVehicleKey(val: string): string {
  return normalizeFieldPart(val);
}

function formatPhoneWithLeadingZero(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const ascii = trimmed
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return trimmed;
  if (digits.startsWith('1') && !digits.startsWith('0')) {
    return `0${digits}`;
  }
  return digits;
}

function buildDispatchSignature(parts: {
  vehicleType: string;
  vehicleNumber: string;
  routeFrom: string;
  routeTo: string;
  driverName: string;
  driverPhone: string;
  hasRep: boolean;
  repName: string;
  repPhone: string;
}): string {
  return [
    normalizeFieldPart(parts.vehicleType),
    normalizeFieldPart(parts.vehicleNumber),
    normalizeFieldPart(parts.routeFrom),
    normalizeFieldPart(parts.routeTo),
    normalizeFieldPart(parts.driverName),
    normalizeFieldPart(parts.driverPhone),
    parts.hasRep ? '1' : '0',
    parts.hasRep ? normalizeFieldPart(parts.repName) : '',
    parts.hasRep ? normalizeFieldPart(parts.repPhone) : '',
  ].join('|');
}

function loadSavedVehicles(): DispatchVehicleMapping[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VEHICLES_STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.map((v) => ({
      ...v,
      driverPhone: formatPhoneWithLeadingZero(v?.driverPhone || ''),
    }));
  } catch {
    return [];
  }
}

function loadDismissedVehicleKeys(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_VEHICLES_KEY) || '[]');
    return Array.isArray(raw) ? raw.map((x) => normalizeVehicleKey(String(x))).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function loadSavedDrivers(): Record<string, SavedDriverMapping> {
  try {
    const raw = JSON.parse(localStorage.getItem(DRIVERS_STORAGE_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, SavedDriverMapping> = {};
    for (const [k, val] of Object.entries(raw)) {
      const entry = val as Partial<SavedDriverMapping> | null;
      const dName = String(entry?.driverName || '').trim();
      const dPhone = formatPhoneWithLeadingZero(entry?.driverPhone || '');
      if (dName && dPhone) {
        out[normalizeFieldPart(k || dName)] = {
          driverName: dName,
          driverPhone: dPhone,
          updatedAt: String(entry?.updatedAt || ''),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function loadSavedRoutes(): {fromList: string[]; toList: string[]} {
  try {
    const raw = JSON.parse(localStorage.getItem(ROUTES_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        fromList: Array.isArray(raw.fromList) ? raw.fromList : [],
        toList: Array.isArray(raw.toList) ? raw.toList : [],
      };
    }
  } catch {
    // Ignore parse failure
  }
  return {fromList: [], toList: []};
}

function loadDispatchHistory(): DispatchHistoryItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

interface DispatchViewProps {
  accounts: Account[];
  savedClients: string[];
  savedPlaces: string[];
  serverDispatches?: DispatchHistoryItem[];
  dispatchesSupported?: boolean;
  onSaveDispatchToSheet?: (item: DispatchHistoryItem) => void;
  onDeleteDispatchFromSheet?: (id: string) => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

export function DispatchView({
  accounts,
  savedClients,
  savedPlaces,
  serverDispatches = [],
  dispatchesSupported = false,
  onSaveDispatchToSheet,
  onDeleteDispatchFromSheet,
  onToast,
}: DispatchViewProps) {
  const [savedVehicles, setSavedVehicles] = useState<DispatchVehicleMapping[]>(loadSavedVehicles);
  const [dismissedVehicleKeys, setDismissedVehicleKeys] = useState<string[]>(loadDismissedVehicleKeys);
  const [savedDrivers, setSavedDrivers] = useState<Record<string, SavedDriverMapping>>(loadSavedDrivers);
  const [savedRoutes, setSavedRoutes] = useState<{fromList: string[]; toList: string[]}>(
    loadSavedRoutes
  );
  const [history, setHistory] = useState<DispatchHistoryItem[]>(loadDispatchHistory);

  const [vehicleType, setVehicleType] = useState('فنطاس');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [routeFrom, setRouteFrom] = useState('مخزن الأشراف');
  const [routeTo, setRouteTo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [hasRep, setHasRep] = useState(true);
  const [repName, setRepName] = useState('');
  const [repPhone, setRepPhone] = useState('');
  const [dispatchSearch, setDispatchSearch] = useState('');
  const [showSavedOperations, setShowSavedOperations] = useState(false);
  const [messageFormat, setMessageFormat] = useState<'standard' | 'compact'>('standard');
  const [copied, setCopied] = useState(false);
  const [shareModalPayload, setShareModalPayload] = useState<SharePayload | null>(null);

  const mergedHistory = useMemo(() => {
    const byId = new Set<string>();
    const bySig = new Set<string>();
    const combined: DispatchHistoryItem[] = [];
    for (const item of [...serverDispatches, ...history]) {
      const id = String(item.id || '').trim();
      const sig = buildDispatchSignature({
        vehicleType: item.vehicleType,
        vehicleNumber: item.vehicleNumber,
        routeFrom: item.routeFrom,
        routeTo: item.routeTo,
        driverName: item.driverName,
        driverPhone: item.driverPhone,
        hasRep: item.hasRep,
        repName: item.repName || '',
        repPhone: item.repPhone || '',
      });
      if ((id && byId.has(id)) || bySig.has(sig)) continue;
      if (id) byId.add(id);
      bySig.add(sig);
      combined.push(item);
    }
    return combined.sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  }, [history, serverDispatches]);

  const repsList = useMemo(
    () =>
      accounts
        .filter((a) => a.name.trim())
        .sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    [accounts]
  );

  const linkedVehicles = useMemo(() => {
    const dismissedSet = new Set(dismissedVehicleKeys.map((k) => normalizeVehicleKey(k)));
    const seen = new Set<string>();
    const list: DispatchVehicleMapping[] = [];

    for (const v of savedVehicles) {
      const key = normalizeVehicleKey(v.vehicleNumber);
      if (!key || dismissedSet.has(key) || seen.has(key)) continue;
      seen.add(key);
      list.push(v);
    }

    for (const item of mergedHistory) {
      const plate = String(item.vehicleNumber || '').trim();
      const dName = String(item.driverName || '').trim();
      const key = normalizeVehicleKey(plate);
      if (!key || !dName || dismissedSet.has(key) || seen.has(key)) continue;
      seen.add(key);
      list.push({
        vehicleNumber: plate,
        vehicleType: String(item.vehicleType || '').trim(),
        driverName: dName,
        driverPhone: formatPhoneWithLeadingZero(item.driverPhone || ''),
        updatedAt: item.createdAt || '',
      });
    }

    return list;
  }, [savedVehicles, mergedHistory, dismissedVehicleKeys]);

  const vehicleNumbersList = useMemo(
    () =>
      [
        ...linkedVehicles.map((v) => v.vehicleNumber),
        ...mergedHistory.map((h) => h.vehicleNumber),
      ].filter(Boolean),
    [linkedVehicles, mergedHistory]
  );

  const fromSuggestions = useMemo(
    () =>
      [
        ...mergedHistory.map((h) => h.routeFrom),
        ...savedRoutes.fromList,
        ...DEFAULT_FROM_ROUTES,
        ...savedPlaces,
      ].filter(Boolean),
    [mergedHistory, savedRoutes.fromList, savedPlaces]
  );

  const toSuggestions = useMemo(
    () =>
      [
        ...mergedHistory.map((h) => h.routeTo),
        ...savedRoutes.toList,
        ...DEFAULT_TO_ROUTES,
        ...savedPlaces,
        ...savedClients,
      ].filter(Boolean),
    [mergedHistory, savedRoutes.toList, savedPlaces, savedClients]
  );

  const driverNameSuggestions = useMemo(
    () =>
      [
        ...Object.values(savedDrivers).map((d) => d.driverName),
        ...mergedHistory.map((h) => h.driverName),
        ...savedVehicles.map((v) => v.driverName),
      ].filter(Boolean),
    [savedDrivers, mergedHistory, savedVehicles]
  );

  const findDriverPhoneByName = (name: string): string => {
    const key = normalizeFieldPart(name);
    if (!key) return '';
    const fromDrivers = savedDrivers[key]?.driverPhone;
    if (fromDrivers) return formatPhoneWithLeadingZero(fromDrivers);
    const fromVehicles = savedVehicles.find(
      (v) => normalizeFieldPart(v.driverName) === key && v.driverPhone.trim()
    )?.driverPhone;
    if (fromVehicles) return formatPhoneWithLeadingZero(fromVehicles);
    const fromHistory = mergedHistory.find(
      (h) => normalizeFieldPart(h.driverName) === key && h.driverPhone.trim()
    )?.driverPhone;
    return fromHistory ? formatPhoneWithLeadingZero(fromHistory) : '';
  };

  const matchedVehicle = useMemo(() => {
    const key = normalizeVehicleKey(vehicleNumber);
    if (!key) return null;
    return linkedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === key) || null;
  }, [vehicleNumber, linkedVehicles]);

  const handleVehicleNumberChange = (nextVal: string) => {
    setVehicleNumber(nextVal);
    const key = normalizeVehicleKey(nextVal);
    if (!key) return;
    const found = linkedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === key);
    if (found) {
      if (found.vehicleType) setVehicleType(found.vehicleType);
      setDriverName(found.driverName);
      const preferredPhone =
        findDriverPhoneByName(found.driverName) ||
        formatPhoneWithLeadingZero(found.driverPhone);
      setDriverPhone(preferredPhone);
    }
  };

  const handleDriverNameChange = (nextName: string) => {
    setDriverName(nextName);
    const matchedPhone = findDriverPhoneByName(nextName);
    if (matchedPhone) {
      setDriverPhone(matchedPhone);
    }
  };

  const handleRepNameChange = (nextName: string) => {
    setRepName(nextName);
    const clean = nextName.trim();
    if (!clean) return;
    const found = repsList.find((r) => r.name.trim() === clean);
    if (found) {
      setRepPhone(formatPhoneWithLeadingZero(found.phone));
    }
  };

  const buildComposedMessage = (dPhoneOverride?: string, rPhoneOverride?: string) => {
    const typePart = vehicleType.trim() ? `${vehicleType.trim()} ` : '';
    const platePart = vehicleNumber.trim() || '---';
    const fromPart = routeFrom.trim() || '---';
    const toPart = routeTo.trim() || '---';
    const finalDriverPhone = formatPhoneWithLeadingZero(dPhoneOverride ?? driverPhone);
    const finalRepPhone = formatPhoneWithLeadingZero(rPhoneOverride ?? repPhone);

    if (messageFormat === 'compact') {
      const lines = [
        `تحرك ${typePart}رقم ${platePart}`,
        toPart,
        `سائق ${driverName.trim() || '---'}`,
        `هاتف ${finalDriverPhone || '---'}`,
      ];

      if (hasRep) {
        lines.push(`مندوب ${repName.trim() || '---'}`);
        lines.push(`هاتف ${finalRepPhone || '---'}`);
      }

      return lines.join('\n');
    }

    const lines = [
      `تحرك ${typePart}رقم ${platePart} من ${fromPart} إلى ${toPart}`,
      `سائق : ${driverName.trim() || '---'}`,
      `هاتف : ${finalDriverPhone || '---'}`,
    ];

    if (hasRep) {
      lines.push(`مندوب : ${repName.trim() || '---'}`);
      lines.push(`هاتف : ${finalRepPhone || '---'}`);
    }

    return lines.join('\n');
  };

  const composedMessage = useMemo(
    () => buildComposedMessage(),
    [
      vehicleType,
      vehicleNumber,
      routeFrom,
      routeTo,
      driverName,
      driverPhone,
      hasRep,
      repName,
      repPhone,
      messageFormat,
    ]
  );

  const persistDispatchData = (finalMessage: string): {savedNew: boolean} => {
    const vType = vehicleType.trim();
    const plate = vehicleNumber.trim();
    const dName = driverName.trim();
    const dPhone = formatPhoneWithLeadingZero(driverPhone);
    const from = messageFormat === 'compact' ? '' : routeFrom.trim();
    const to = routeTo.trim();
    const rName = hasRep ? repName.trim() : '';
    const rPhone = hasRep ? formatPhoneWithLeadingZero(repPhone) : '';

    if (dPhone !== driverPhone) setDriverPhone(dPhone);
    if (hasRep && rPhone !== repPhone) setRepPhone(rPhone);

    if (dName && dPhone) {
      const driverKey = normalizeFieldPart(dName);
      setSavedDrivers((prev) => {
        const next: Record<string, SavedDriverMapping> = {
          ...prev,
          [driverKey]: {
            driverName: dName,
            driverPhone: dPhone,
            updatedAt: new Date().toISOString(),
          },
        };
        try {
          localStorage.setItem(DRIVERS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore quota
        }
        return next;
      });
    }

    if (plate) {
      recordFieldSuggestion('dispatch:vehicle', plate);
      const plateKey = normalizeVehicleKey(plate);
      setDismissedVehicleKeys((prev) => {
        if (!prev.includes(plateKey)) return prev;
        const next = prev.filter((k) => k !== plateKey);
        try {
          localStorage.setItem(DISMISSED_VEHICLES_KEY, JSON.stringify(next));
        } catch {
          // Ignore quota
        }
        return next;
      });
      const mapping: DispatchVehicleMapping = {
        vehicleNumber: plate,
        vehicleType: vType,
        driverName: dName,
        driverPhone: dPhone,
        updatedAt: new Date().toISOString(),
      };
      setSavedVehicles((prev) => {
        const key = normalizeVehicleKey(plate);
        const next = [
          mapping,
          ...prev.filter((item) => normalizeVehicleKey(item.vehicleNumber) !== key),
        ].slice(0, 80);
        try {
          localStorage.setItem(VEHICLES_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore quota
        }
        return next;
      });
    }

    if (from) recordFieldSuggestion('dispatch:from', from);
    if (to) recordFieldSuggestion('dispatch:to', to);
    if (dName) recordFieldSuggestion('dispatch:driver', dName);

    if (from || to) {
      setSavedRoutes((prev) => {
        const next = {
          fromList: from
            ? [from, ...prev.fromList.filter((x) => x !== from)].slice(0, 30)
            : prev.fromList,
          toList: to ? [to, ...prev.toList.filter((x) => x !== to)].slice(0, 40) : prev.toList,
        };
        try {
          localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore quota
        }
        return next;
      });
    }

    const incomingSig = buildDispatchSignature({
      vehicleType: vType,
      vehicleNumber: plate,
      routeFrom: from,
      routeTo: to,
      driverName: dName,
      driverPhone: dPhone,
      hasRep,
      repName: rName,
      repPhone: rPhone,
    });

    const alreadyRecorded = mergedHistory.some(
      (item) =>
        buildDispatchSignature({
          vehicleType: item.vehicleType,
          vehicleNumber: item.vehicleNumber,
          routeFrom: item.routeFrom,
          routeTo: item.routeTo,
          driverName: item.driverName,
          driverPhone: item.driverPhone,
          hasRep: item.hasRep,
          repName: item.repName,
          repPhone: item.repPhone,
        }) === incomingSig
    );

    if (alreadyRecorded) {
      return {savedNew: false};
    }

    const entry: DispatchHistoryItem = {
      id: `disp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      vehicleType: vType,
      vehicleNumber: plate,
      routeFrom: from,
      routeTo: to,
      driverName: dName,
      driverPhone: dPhone,
      hasRep,
      repName: rName,
      repPhone: rPhone,
      message: finalMessage,
      createdAt: new Date().toISOString(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 150);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
    if (dispatchesSupported && onSaveDispatchToSheet) {
      onSaveDispatchToSheet(entry);
    }
    return {savedNew: true};
  };

  const validateBeforeShare = (): boolean => {
    if (!vehicleNumber.trim()) {
      onToast('اكتب رقم العربية أولاً.', 'warning');
      return false;
    }
    if (messageFormat === 'standard' && (!routeFrom.trim() || !routeTo.trim())) {
      onToast('حدد نقطة الانطلاق (من) والوجهة (إلى).', 'warning');
      return false;
    }
    if (messageFormat === 'compact' && !routeTo.trim()) {
      onToast('اكتب المكان أو الوجهة أولاً.', 'warning');
      return false;
    }
    if (!driverName.trim() || !driverPhone.trim()) {
      onToast('أدخل اسم السائق ورقم هاتفه.', 'warning');
      return false;
    }
    if (hasRep && (!repName.trim() || !repPhone.trim())) {
      onToast('أدخل اسم المندوب ورقم هاتفه، أو اختر "سائق فقط".', 'warning');
      return false;
    }
    return true;
  };

  const handleSaveTemplateOnly = () => {
    if (!validateBeforeShare()) return;
    const finalMsg = buildComposedMessage();
    const {savedNew} = persistDispatchData(finalMsg);
    if (savedNew) {
      onToast('تم حفظ العملية في السجل لنشرها لاحقاً بضغطة واحدة.', 'success');
    } else {
      onToast('هذه العملية مسجلة بالفعل بنفس التفاصيل — لم يتم تكرارها.', 'info');
    }
  };

  const handleShareDispatch = async () => {
    if (!validateBeforeShare()) return;
    const finalMsg = buildComposedMessage();
    const {savedNew} = persistDispatchData(finalMsg);

    const payload: SharePayload = {
      title: `تحرك سيارة رقم ${vehicleNumber.trim()}`,
      text: finalMsg,
    };

    const res = await triggerUniversalShare(payload);
    if (res === 'shared') {
      onToast(
        savedNew
          ? 'تمت المشاركة وحفظ العملية وبيانات السائق بنجاح.'
          : 'تمت المشاركة (العملية مسجلة مسبقاً ولم تُكرر).',
        'success'
      );
    } else if (res === 'fallback') {
      setShareModalPayload(payload);
      onToast(
        savedNew
          ? 'تم نسخ الرسالة وحفظ العملية — اختر تطبيق المحادثة.'
          : 'تم نسخ الرسالة (العملية مسجلة مسبقاً ولم تُكرر) — اختر تطبيق المحادثة.',
        'info'
      );
    }
  };

  const handleCopyOnly = async () => {
    if (!validateBeforeShare()) return;
    const finalMsg = buildComposedMessage();
    const {savedNew} = persistDispatchData(finalMsg);
    try {
      await navigator.clipboard.writeText(finalMsg);
      setCopied(true);
      onToast(
        savedNew
          ? 'تم نسخ الرسالة وحفظ العملية وبيانات السائق.'
          : 'تم نسخ الرسالة (هذه العملية مسجلة مسبقاً ولم تُكرر).',
        'success'
      );
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('تم التحقق من البيانات — يمكنك نسخ النص من المعاينة.', 'warning');
    }
  };

  const handleDeleteHistoryItem = (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
    if (dispatchesSupported && onDeleteDispatchFromSheet && serverDispatches.some((s) => s.id === id)) {
      onDeleteDispatchFromSheet(id);
    }
    onToast('تم حذف العملية من السجل.', 'info');
  };

  const handleRemoveSavedVehicle = (plate: string) => {
    const key = normalizeVehicleKey(plate);
    setDismissedVehicleKeys((prev) => {
      if (prev.includes(key)) return prev;
      const next = [key, ...prev].slice(0, 120);
      try {
        localStorage.setItem(DISMISSED_VEHICLES_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
    setSavedVehicles((prev) => {
      const next = prev.filter((item) => normalizeVehicleKey(item.vehicleNumber) !== key);
      try {
        localStorage.setItem(VEHICLES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
    onToast('تم حذف ارتباط السيارة من المحفوظات.', 'info');
  };

  const handleRefillFromHistory = (item: DispatchHistoryItem) => {
    setVehicleType(item.vehicleType || 'فنطاس');
    setVehicleNumber(item.vehicleNumber);
    setMessageFormat(item.routeFrom?.trim() ? 'standard' : 'compact');
    setRouteFrom(item.routeFrom || '');
    setRouteTo(item.routeTo);
    setDriverName(item.driverName);
    setDriverPhone(formatPhoneWithLeadingZero(item.driverPhone));
    setHasRep(item.hasRep);
    setRepName(item.repName || '');
    setRepPhone(formatPhoneWithLeadingZero(item.repPhone || ''));
    setShowSavedOperations(false);
    window.scrollTo({top: 0, behavior: 'smooth'});
    onToast('تم تعبئة بيانات التحرك للتعديل أو إعادة الإرسال.', 'info');
  };

  const filteredHistory = useMemo(() => {
    const tokens = normalizeSearchText(dispatchSearch)
      .split(' ')
      .filter(Boolean);
    if (tokens.length === 0) return mergedHistory;
    return mergedHistory.filter((item) => {
      const haystack = normalizeSearchText(
        [
          item.message,
          item.driverName,
          item.driverPhone,
          item.routeFrom,
          item.routeTo,
          item.vehicleNumber,
          item.vehicleType,
          item.repName,
          item.repPhone,
        ].join(' ')
      );
      return tokens.every((token) => haystack.includes(token));
    });
  }, [mergedHistory, dispatchSearch]);

  const inputClass =
    'w-full px-4 py-3 min-h-[48px] text-base font-bold bg-white dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-[#6b102e] focus:ring-2 focus:ring-[#6b102e]/15';

  if (showSavedOperations) {
    return (
      <div className="space-y-4">
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-teal-600/80 dark:border-teal-400/70 rounded-3xl p-3 sm:p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                <History className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  العمليات المسجلة والجاهزة للنشر (
                  {dispatchSearch.trim()
                    ? `${filteredHistory.length} من ${mergedHistory.length}`
                    : mergedHistory.length}
                  )
                </h1>
                <p className="text-xs font-bold text-[#6B625C] dark:text-[#A89E96]">
                  انشر فوراً بدون إعادة كتابة أو تكرار
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowSavedOperations(false);
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-extrabold rounded-xl bg-[#6b102e] hover:bg-[#881337] text-white inline-flex items-center gap-1.5 shadow-xs"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>العودة لتسجيل التحرك</span>
            </button>
          </div>

          {mergedHistory.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
              <input
                type="search"
                value={dispatchSearch}
                onChange={(e) => setDispatchSearch(e.target.value)}
                placeholder="ابحث بكلمة أو أكثر في نص السجل (مثل: وحيد المنصوره)..."
                className="w-full ps-10 pe-10 py-2.5 min-h-[44px] text-sm font-semibold bg-white dark:bg-[#161214] border-2 border-teal-500/60 dark:border-teal-600 rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-teal-600"
              />
              {dispatchSearch.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setDispatchSearch('')}
                  aria-label="مسح البحث"
                  className="absolute top-1/2 -translate-y-1/2 end-2.5 w-7 h-7 rounded-lg text-[#857A72] hover:text-[#1E1A18] dark:hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {mergedHistory.length === 0 ? (
            <div className="py-10 px-4 text-center bg-white dark:bg-[#161214] rounded-2xl border border-[#DDD4CA] dark:border-[#3A3035] space-y-3">
              <p className="text-sm font-bold text-[#6B625C] dark:text-[#A89E96]">
                لا توجد عمليات مسجلة بعد.
              </p>
              <button
                type="button"
                onClick={() => setShowSavedOperations(false)}
                className="px-4 py-2 text-xs font-extrabold rounded-xl bg-[#6b102e] text-white"
              >
                تسجيل تحرك جديد
              </button>
            </div>
          ) : filteredHistory.length === 0 ? (
            <p className="py-6 text-center text-xs sm:text-sm font-bold text-[#6B625C] dark:text-[#A89E96] bg-white dark:bg-[#161214] rounded-2xl border border-[#DDD4CA] dark:border-[#3A3035]">
              لا توجد سجلات مطابقة لاسم السائق أو المكان المدخل.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredHistory.map((item) => (
                <article
                  key={item.id}
                  className="p-3 sm:p-4 rounded-2xl border-2 border-teal-600/75 dark:border-teal-400/60 bg-white dark:bg-[#161214] space-y-3 shadow-xs"
                >
                  <pre className="text-xs sm:text-sm font-sans whitespace-pre-wrap leading-relaxed text-[#1E1A18] dark:text-[#F5F2F0]">
                    {item.message}
                  </pre>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5DDD5]/80 dark:border-[#2C2428]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRefillFromHistory(item)}
                        className="px-3 py-2 text-xs font-extrabold rounded-xl bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] hover:border-[#6b102e]/50 min-h-[38px]"
                      >
                        تعبئة وتعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHistoryItem(item.id)}
                        aria-label="حذف العملية"
                        className="p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl min-h-[38px]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const payload: SharePayload = {
                          title: `تحرك سيارة رقم ${item.vehicleNumber}`,
                          text: item.message,
                        };
                        const res = await triggerUniversalShare(payload);
                        if (res === 'shared') {
                          onToast('تم نشر العملية بنجاح.', 'success');
                        } else if (res === 'fallback') {
                          setShareModalPayload(payload);
                        }
                      }}
                      className="px-3.5 py-2 text-xs font-extrabold rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white inline-flex items-center gap-1.5 min-h-[38px]"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>نشر الآن</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <ShareAppModal
          payload={shareModalPayload}
          onClose={() => setShareModalPayload(null)}
          onToast={onToast}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6 border-b border-[#EFEAE3] dark:border-[#2C2428]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#6b102e] text-amber-300 flex items-center justify-center shrink-0">
              <DispatchSendIcon className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                توجيه ومشاركة تحرك السيارات
              </h1>
              <p className="text-xs sm:text-sm text-[#6B625C] dark:text-[#A89E96]">
                خاص بالمشرف · رقم العربية يربط تلقائياً باسم السائق ورقم هاتفه
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowSavedOperations(true);
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="px-3.5 py-2 min-h-[40px] text-xs font-extrabold rounded-xl bg-teal-700 hover:bg-teal-800 text-white inline-flex items-center gap-1.5 shadow-xs"
            >
              <History className="w-4 h-4 shrink-0" />
              <span>العمليات المسجلة ({mergedHistory.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                document
                  .getElementById('linkedVehiclesSection')
                  ?.scrollIntoView({behavior: 'smooth', block: 'start'});
              }}
              className="px-3.5 py-2 min-h-[40px] text-xs font-extrabold rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white inline-flex items-center gap-1.5 shadow-xs"
            >
              <Truck className="w-4 h-4 shrink-0" />
              <span>العربيات المرتبطة ({linkedVehicles.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setVehicleNumber('');
                setRouteFrom('');
                setRouteTo('');
                setDriverName('');
                setDriverPhone('');
                setRepName('');
                setRepPhone('');
              }}
              className="px-3 py-2 min-h-[40px] text-xs font-extrabold rounded-xl border-2 border-[#DDD4CA] dark:border-[#3A3035] bg-[#FAF8F5] dark:bg-[#1E191B] hover:border-[#6b102e]/50 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تفريغ الحقول</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => e.preventDefault()}
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          className="p-2.5 sm:p-5 space-y-3.5 sm:space-y-4 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
        >
          {/* Step 1: Vehicle Type + Number */}
          <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#181215] border-2 border-[#881337] dark:border-rose-500 space-y-4 shadow-xs">
            <div className="space-y-2.5">
              <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                1. نوع السيارة
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {VEHICLE_TYPES.map((t) => {
                  const selected = vehicleType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setVehicleType(t)}
                      className={`py-2.5 px-3 min-h-[44px] text-sm font-extrabold rounded-xl border transition-all inline-flex items-center justify-center gap-1.5 ${
                        selected
                          ? 'bg-[#6b102e] text-white border-[#6b102e] shadow-xs'
                          : 'bg-white dark:bg-[#161214] border-[#DDD4CA] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0] hover:border-[#6b102e]/50'
                      }`}
                    >
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>{t}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setVehicleType('')}
                  className={`py-2.5 px-3 min-h-[44px] text-xs font-extrabold rounded-xl border transition-all ${
                    vehicleType === ''
                      ? 'bg-[#6b102e] text-white border-[#6b102e]'
                      : 'bg-white dark:bg-[#161214] border-[#DDD4CA] dark:border-[#3A3035] text-[#6B625C] dark:text-[#A89E96]'
                  }`}
                >
                  بدون نوع
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="dispatchVehicleNumberInput"
                  className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                >
                  2. رقم العربية *
                </label>
                {matchedVehicle && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>مرتبطة بالسائق: {matchedVehicle.driverName}</span>
                  </span>
                )}
              </div>

              <SmartSuggestionInput
                id="dispatchVehicleNumberInput"
                fieldKey="dispatch:vehicle"
                value={vehicleNumber}
                onChangeValue={handleVehicleNumberChange}
                suggestions={vehicleNumbersList}
                suggestionLabel="أرقام العربيات المحفوظة"
                inlineDisplay="always"
                maxInlineChips={4}
                onDismissSuggestion={(removedPlate) => {
                  handleRemoveSavedVehicle(removedPlate);
                }}
                renderChipLabel={(plate) => {
                  const found =
                    savedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === normalizeVehicleKey(plate)) ||
                    mergedHistory.find((h) => normalizeVehicleKey(h.vehicleNumber) === normalizeVehicleKey(plate));
                  return found?.driverName ? `${plate} · ${found.driverName}` : plate;
                }}
                placeholder="مثال: ر.ل.ا 3294"
                className={inputClass}
              />
            </div>
          </div>

          {/* Step 2: Route From & To (with Compact Direct Format Option) */}
          <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#13171D] border-2 border-sky-600 dark:border-sky-400 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                صيغة منشور التحرك
              </span>
              <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setMessageFormat('standard')}
                  className={`px-3 py-2 min-h-[40px] text-xs font-extrabold rounded-xl border transition-all ${
                    messageFormat === 'standard'
                      ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                      : 'bg-white dark:bg-[#161214] border-[#DDD4CA] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0]'
                  }`}
                >
                  خط سير (من / إلى)
                </button>
                <button
                  type="button"
                  onClick={() => setMessageFormat('compact')}
                  className={`px-3 py-2 min-h-[40px] text-xs font-extrabold rounded-xl border transition-all ${
                    messageFormat === 'compact'
                      ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                      : 'bg-white dark:bg-[#161214] border-[#DDD4CA] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0]'
                  }`}
                >
                  صيغة مختصرة (الوجهة فقط)
                </button>
              </div>
            </div>

            <div
              className={`grid ${
                messageFormat === 'standard' ? 'grid-cols-2 gap-2 sm:gap-4' : 'grid-cols-1 gap-4'
              }`}
            >
              {messageFormat === 'standard' && (
                <div className="space-y-1.5 sm:space-y-2.5 min-w-0">
                  <label
                    htmlFor="dispatchRouteFromInput"
                    className="flex items-center gap-1 text-xs sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                  >
                    <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#6b102e] dark:text-amber-300 shrink-0" />
                    <span className="truncate">3. اتحركت من *</span>
                  </label>
                  <SmartSuggestionInput
                    id="dispatchRouteFromInput"
                    fieldKey="dispatch:from"
                    value={routeFrom}
                    onChangeValue={setRouteFrom}
                    suggestions={fromSuggestions}
                    suggestionLabel="مكان التحرك"
                    inlineDisplay="always"
                    maxInlineChips={4}
                    compactChips
                    onDismissSuggestion={(removedFrom) => {
                      setSavedRoutes((prev) => {
                        const next = {
                          ...prev,
                          fromList: prev.fromList.filter(
                            (x) => x.trim() !== removedFrom.trim()
                          ),
                        };
                        try {
                          localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(next));
                        } catch {
                          // Ignore
                        }
                        return next;
                      });
                    }}
                    placeholder="مثال: مخزن الأشراف"
                    className={`${inputClass} px-2.5 sm:px-4 text-xs sm:text-base pe-8 sm:pe-10 min-w-0`}
                  />
                </div>
              )}

              <div className="space-y-1.5 sm:space-y-2.5 min-w-0">
                <label
                  htmlFor="dispatchRouteToInput"
                  className={`flex items-center gap-1 ${
                    messageFormat === 'standard' ? 'text-xs sm:text-[17px]' : 'text-base sm:text-[17px]'
                  } font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]`}
                >
                  <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {messageFormat === 'standard'
                      ? '4. رايحة فين *'
                      : '3. المكان / العميل / الوجهة *'}
                  </span>
                </label>
                <SmartSuggestionInput
                  id="dispatchRouteToInput"
                  fieldKey="dispatch:to"
                  value={routeTo}
                  onChangeValue={setRouteTo}
                  suggestions={toSuggestions}
                  suggestionLabel="الوجهة"
                  inlineDisplay="always"
                  maxInlineChips={4}
                  compactChips={messageFormat === 'standard'}
                  onDismissSuggestion={(removedTo) => {
                    setSavedRoutes((prev) => {
                      const next = {
                        ...prev,
                        toList: prev.toList.filter((x) => x.trim() !== removedTo.trim()),
                      };
                      try {
                        localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(next));
                      } catch {
                        // Ignore
                      }
                      return next;
                    });
                  }}
                  placeholder={
                    messageFormat === 'standard'
                      ? 'مثال: طنطا والعودة'
                      : 'مثال: مطاعم النخاس'
                  }
                  className={`${inputClass} ${
                    messageFormat === 'standard' ? 'px-2.5 sm:px-4 text-xs sm:text-base pe-8 sm:pe-10 min-w-0' : 'pe-10'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Step 3: Driver Details (Linked to Vehicle Number) */}
          <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                5. بيانات السائق (ترتبط تلقائياً برقم العربية)
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:gap-4">
              <div className="space-y-1.5 sm:space-y-2 min-w-0">
                <label
                  htmlFor="dispatchDriverNameInput"
                  className="block text-xs sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                >
                  اسم السائق *
                </label>
                <SmartSuggestionInput
                  id="dispatchDriverNameInput"
                  fieldKey="dispatch:driver"
                  value={driverName}
                  onChangeValue={handleDriverNameChange}
                  suggestions={driverNameSuggestions}
                  suggestionLabel="السائقين"
                  inlineDisplay="always"
                  maxInlineChips={4}
                  compactChips
                  placeholder="مثال: محمد نبيل"
                  className={`${inputClass} px-2.5 sm:px-4 text-xs sm:text-base pe-8 sm:pe-10 min-w-0`}
                />
              </div>

              <div className="space-y-1.5 sm:space-y-2 min-w-0">
                <label
                  htmlFor="dispatchDriverPhoneInput"
                  className="block text-xs sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                >
                  رقم هاتف السائق *
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-2.5 sm:start-3.5 pointer-events-none" />
                  <input
                    id="dispatchDriverPhoneInput"
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    onBlur={() =>
                      setDriverPhone((prev) => formatPhoneWithLeadingZero(prev))
                    }
                    placeholder="01000000000"
                    className={`${inputClass} px-2.5 sm:px-4 ps-8 sm:ps-10 text-xs sm:text-base text-start font-mono-tabular min-w-0`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Step 4: Optional Rep Selection */}
          <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#141918] border-2 border-emerald-600 dark:border-emerald-400 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                6. هل يوجد مندوب مع العربية؟
              </label>

              <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setHasRep(true)}
                  className={`py-2.5 px-4 min-h-[44px] text-xs sm:text-sm font-extrabold rounded-xl border inline-flex items-center justify-center gap-1.5 transition-all ${
                    hasRep
                      ? 'bg-[#6b102e] text-white border-[#6b102e] shadow-xs'
                      : 'bg-white dark:bg-[#161214] border-[#DDD4CA] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0]'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>سائق ومندوب</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHasRep(false)}
                  className={`py-2.5 px-4 min-h-[44px] text-xs sm:text-sm font-extrabold rounded-xl border inline-flex items-center justify-center gap-1.5 transition-all ${
                    !hasRep
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-white dark:bg-[#161214] border-[#DDD4CA] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0]'
                  }`}
                >
                  <UserX className="w-4 h-4" />
                  <span>سائق فقط (بدون مندوب)</span>
                </button>
              </div>
            </div>

            {hasRep && (
              <div className="space-y-4 pt-1">
                {repsList.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-bold text-[#6B625C] dark:text-[#A89E96]">
                      اختيار سريع من المناديب المسجلين (يملأ الاسم والرقم تلقائياً):
                    </span>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                      {repsList.map((rep) => {
                        const selected = repName.trim() === rep.name.trim();
                        return (
                          <button
                            key={rep.id || rep.phone}
                            type="button"
                            onClick={() => {
                              setRepName(rep.name);
                              setRepPhone(rep.phone);
                            }}
                            className={`px-3.5 py-2 min-h-[40px] text-xs font-extrabold rounded-xl border whitespace-nowrap shrink-0 transition-colors ${
                              selected
                                ? 'bg-[#6b102e] text-white border-[#6b102e]'
                                : 'bg-white dark:bg-[#161214] border-[#DDD4CA] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0] hover:border-[#6b102e]/60'
                            }`}
                          >
                            {rep.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 sm:gap-4">
                  <div className="space-y-1.5 sm:space-y-2 min-w-0">
                    <label
                      htmlFor="dispatchRepNameInput"
                      className="block text-xs sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                    >
                      اسم المندوب *
                    </label>
                    <input
                      id="dispatchRepNameInput"
                      type="text"
                      value={repName}
                      onChange={(e) => handleRepNameChange(e.target.value)}
                      placeholder="اسم المندوب"
                      className={`${inputClass} px-2.5 sm:px-4 text-xs sm:text-base min-w-0`}
                    />
                  </div>

                  <div className="space-y-1.5 sm:space-y-2 min-w-0">
                    <label
                      htmlFor="dispatchRepPhoneInput"
                      className="block text-xs sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                    >
                      رقم هاتف المندوب *
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-2.5 sm:start-3.5 pointer-events-none" />
                      <input
                        id="dispatchRepPhoneInput"
                        type="tel"
                        inputMode="numeric"
                        dir="ltr"
                        value={repPhone}
                        onChange={(e) => setRepPhone(e.target.value)}
                        onBlur={() =>
                          setRepPhone((prev) => formatPhoneWithLeadingZero(prev))
                        }
                        placeholder="01200000000"
                        className={`${inputClass} px-2.5 sm:px-4 ps-8 sm:ps-10 text-xs sm:text-base text-start font-mono-tabular min-w-0`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Live Preview & Actions */}
          <div className="p-3 sm:p-5 rounded-2xl bg-gradient-to-l from-[#2B0713] to-[#4A0D20] text-white space-y-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-amber-300">
                معاينة رسالة الجروب قبل المشاركة
              </span>
              <span className="text-[11px] font-bold text-white/75">
                {hasRep ? 'سائق + مندوب' : 'سائق فقط'}
              </span>
            </div>

            <pre className="p-3.5 rounded-xl bg-black/25 border border-white/10 text-sm sm:text-base font-sans whitespace-pre-wrap leading-relaxed text-white">
              {composedMessage}
            </pre>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleShareDispatch}
                className="py-3.5 px-4 min-h-[50px] text-sm sm:text-base font-extrabold text-[#1E1A18] bg-amber-400 hover:bg-amber-300 rounded-xl inline-flex items-center justify-center gap-2 shadow-sm"
              >
                <Share2 className="w-5 h-5 shrink-0" />
                <span>مشاركة على برامج المحادثة</span>
              </button>

              <button
                type="button"
                onClick={handleSaveTemplateOnly}
                className="py-3.5 px-4 min-h-[50px] text-sm font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl inline-flex items-center justify-center gap-2 shadow-sm"
              >
                <BookmarkPlus className="w-5 h-5 shrink-0" />
                <span>حفظ للنشر لاحقاً</span>
              </button>

              <button
                type="button"
                onClick={handleCopyOnly}
                className="py-3.5 px-4 min-h-[50px] text-sm font-extrabold text-white bg-white/12 hover:bg-white/20 border border-white/25 rounded-xl inline-flex items-center justify-center gap-2"
              >
                {copied ? <Check className="w-5 h-5 text-emerald-300 shrink-0" /> : <Copy className="w-5 h-5 shrink-0" />}
                <span>{copied ? 'تم النسخ والحفظ' : 'نسخ وحفظ'}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Saved Vehicles <-> Drivers List */}
      <section
        id="linkedVehiclesSection"
        className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-indigo-500/80 dark:border-indigo-400/70 rounded-3xl p-2.5 sm:p-5 space-y-3 scroll-mt-20"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">
            <Truck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>العربيات المرتبطة بالسائقين ({linkedVehicles.length})</span>
          </h2>
          <span className="text-xs text-[#6B625C] dark:text-[#A89E96]">
            اضغط على أي عربية للتعبئة التلقائية
          </span>
        </div>

        {linkedVehicles.length === 0 ? (
          <p className="p-4 text-center text-xs font-bold text-[#6B625C] dark:text-[#A89E96] bg-white dark:bg-[#161214] rounded-2xl border border-[#DDD4CA] dark:border-[#3A3035]">
            تظهر هنا تلقائياً كل عربية ارتبطت بسائق بمجرد حفظ أو نشر أول تحرك، لاختيارها لاحقاً بضغطة واحدة.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5">
            {linkedVehicles.map((v) => (
              <div
                key={v.vehicleNumber}
                className="min-w-0 p-2 sm:p-3 rounded-xl sm:rounded-2xl border-2 border-indigo-500/75 dark:border-indigo-400/60 bg-white dark:bg-[#161214] flex items-start justify-between gap-1 sm:gap-2 shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    handleVehicleNumberChange(v.vehicleNumber);
                    window.scrollTo({top: 0, behavior: 'smooth'});
                  }}
                  className="text-start flex-1 min-w-0 space-y-0.5"
                >
                  <strong className="block text-xs sm:text-sm font-extrabold text-[#6b102e] dark:text-amber-300 truncate">
                    {v.vehicleType ? `${v.vehicleType} ` : ''}
                    {v.vehicleNumber}
                  </strong>
                  <span className="block text-[11px] sm:text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                    سائق: {v.driverName}
                  </span>
                  <span className="block text-[10px] sm:text-[11px] font-mono-tabular text-[#6B625C] dark:text-[#A89E96] truncate">
                    {v.driverPhone}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveSavedVehicle(v.vehicleNumber)}
                  aria-label="حذف السيارة"
                  className="p-1.5 sm:p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg sm:rounded-xl shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <ShareAppModal
        payload={shareModalPayload}
        onClose={() => setShareModalPayload(null)}
        onToast={onToast}
      />
    </div>
  );
}
