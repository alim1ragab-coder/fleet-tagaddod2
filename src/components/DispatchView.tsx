import {useMemo, useState} from 'react';
import {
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
const ROUTES_STORAGE_KEY = 'tagaddod_dispatch_routes_v1';
const HISTORY_STORAGE_KEY = 'tagaddod_dispatch_history_v1';
const DRIVER_PHONES_STORAGE_KEY = 'tagaddod_driver_phones_v1';

const VEHICLE_TYPES = ['فنطاس', 'دبابة', 'جامبو', 'نقل'];

const DEFAULT_FROM_ROUTES = ['مخزن الأشراف', 'مخزن طنطا', 'مخزن الإسكندرية'];
const DEFAULT_TO_ROUTES = ['طنطا والعودة', 'الإسكندرية والعودة', 'المنصورة والعودة'];

const EASTERN_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function normalizeFieldPart(val: string): string {
  return String(val || '')
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ar-EG');
}

function normalizeVehicleKey(val: string): string {
  return normalizeFieldPart(val);
}

function toAsciiDigits(raw: string): string {
  return String(raw || '').replace(/[٠-٩۰-۹]/g, (ch) => EASTERN_DIGIT_MAP[ch] || ch);
}

function normalizeEgyptianPhone(raw: string): string {
  const ascii = toAsciiDigits(raw).trim();
  const digits = ascii.replace(/\D/g, '');
  if (!digits) return ascii;
  if (/^201\d{9}$/.test(digits)) {
    return `0${digits.slice(2)}`;
  }
  if (/^1\d{9}$/.test(digits)) {
    return `0${digits}`;
  }
  return digits.length === 11 && /^01\d{9}$/.test(digits) ? digits : ascii;
}

function formatEgyptianPhoneInput(prevRaw: string, nextRaw: string): string {
  const asciiNext = toAsciiDigits(nextRaw);
  const nextDigits = asciiNext.replace(/\D/g, '');
  const prevDigits = toAsciiDigits(prevRaw).replace(/\D/g, '');

  // If user is inserting/pasting digits (not deleting), automatically prepend 0 for 10-digit 1xxxxxxxxx or +201...
  if (nextDigits.length > prevDigits.length) {
    if (/^201\d{9}$/.test(nextDigits)) {
      return `0${nextDigits.slice(2)}`;
    }
    if (/^1\d{9}$/.test(nextDigits)) {
      return `0${nextDigits}`;
    }
  }
  return asciiNext;
}

interface SavedDriverPhoneEntry {
  driverName: string;
  driverPhone: string;
  updatedAt: string;
}

function loadSavedDriverPhones(): Record<string, SavedDriverPhoneEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(DRIVER_PHONES_STORAGE_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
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
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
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
  const [savedRoutes, setSavedRoutes] = useState<{fromList: string[]; toList: string[]}>(
    loadSavedRoutes
  );
  const [history, setHistory] = useState<DispatchHistoryItem[]>(loadDispatchHistory);
  const [savedDriverPhones, setSavedDriverPhones] = useState<
    Record<string, SavedDriverPhoneEntry>
  >(loadSavedDriverPhones);

  const [vehicleType, setVehicleType] = useState('فنطاس');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [routeFrom, setRouteFrom] = useState('مخزن الأشراف');
  const [routeTo, setRouteTo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [hasRep, setHasRep] = useState(true);
  const [repName, setRepName] = useState('');
  const [repPhone, setRepPhone] = useState('');
  const [historySearch, setHistorySearch] = useState('');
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

  const vehicleNumbersList = useMemo(
    () =>
      [
        ...mergedHistory.map((h) => h.vehicleNumber),
        ...savedVehicles.map((v) => v.vehicleNumber),
      ].filter(Boolean),
    [mergedHistory, savedVehicles]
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

  const driverPhoneLookup = useMemo(() => {
    const map = new Map<string, string>();
    // Seed from oldest history up to newest, then savedVehicles, then explicit driver->phone map
    for (let i = mergedHistory.length - 1; i >= 0; i--) {
      const h = mergedHistory[i];
      const key = normalizeFieldPart(h.driverName);
      const phone = normalizeEgyptianPhone(h.driverPhone);
      if (key && phone) map.set(key, phone);
    }
    for (let i = savedVehicles.length - 1; i >= 0; i--) {
      const v = savedVehicles[i];
      const key = normalizeFieldPart(v.driverName);
      const phone = normalizeEgyptianPhone(v.driverPhone);
      if (key && phone) map.set(key, phone);
    }
    Object.values(savedDriverPhones).forEach((entry) => {
      const key = normalizeFieldPart(entry.driverName);
      const phone = normalizeEgyptianPhone(entry.driverPhone);
      if (key && phone) map.set(key, phone);
    });
    return map;
  }, [mergedHistory, savedVehicles, savedDriverPhones]);

  const driverNameSuggestions = useMemo(
    () =>
      [
        ...Object.values(savedDriverPhones).map((d) => d.driverName),
        ...mergedHistory.map((h) => h.driverName),
        ...savedVehicles.map((v) => v.driverName),
      ].filter(Boolean),
    [savedDriverPhones, mergedHistory, savedVehicles]
  );

  const saveDriverPhoneLink = (name: string, phone: string) => {
    const cleanName = name.trim();
    const cleanPhone = normalizeEgyptianPhone(phone);
    const key = normalizeFieldPart(cleanName);
    if (!key || !cleanPhone) return;
    setSavedDriverPhones((prev) => {
      const existing = prev[key];
      if (
        existing &&
        existing.driverName === cleanName &&
        existing.driverPhone === cleanPhone
      ) {
        return prev;
      }
      const next = {
        ...prev,
        [key]: {
          driverName: cleanName,
          driverPhone: cleanPhone,
          updatedAt: new Date().toISOString(),
        },
      };
      try {
        localStorage.setItem(DRIVER_PHONES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
  };

  const matchedDriverPhone = useMemo(() => {
    const key = normalizeFieldPart(driverName);
    if (!key) return '';
    return driverPhoneLookup.get(key) || '';
  }, [driverName, driverPhoneLookup]);

  const filteredHistory = useMemo(() => {
    const q = normalizeFieldPart(historySearch);
    if (!q) return mergedHistory;
    const tokens = q.split(' ').filter(Boolean);
    return mergedHistory.filter((item) => {
      const haystack = normalizeFieldPart(
        `${item.driverName} ${item.routeFrom} ${item.routeTo}`
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [mergedHistory, historySearch]);

  const matchedVehicle = useMemo(() => {
    const key = normalizeVehicleKey(vehicleNumber);
    if (!key) return null;
    const localFound = savedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === key);
    if (localFound) return localFound;
    const histFound = mergedHistory.find((h) => normalizeVehicleKey(h.vehicleNumber) === key);
    if (!histFound) return null;
    return {
      vehicleNumber: histFound.vehicleNumber,
      vehicleType: histFound.vehicleType,
      driverName: histFound.driverName,
      driverPhone: histFound.driverPhone,
      updatedAt: histFound.createdAt,
    };
  }, [vehicleNumber, savedVehicles, mergedHistory]);

  const handleVehicleNumberChange = (nextVal: string) => {
    setVehicleNumber(nextVal);
    const key = normalizeVehicleKey(nextVal);
    if (!key) return;
    const found =
      savedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === key) ||
      mergedHistory.find((h) => normalizeVehicleKey(h.vehicleNumber) === key);
    if (found) {
      if (found.vehicleType) setVehicleType(found.vehicleType);
      setDriverName(found.driverName);
      const linkedPhone =
        driverPhoneLookup.get(normalizeFieldPart(found.driverName)) ||
        normalizeEgyptianPhone(found.driverPhone);
      setDriverPhone(linkedPhone);
    }
  };

  const handleDriverNameChange = (nextName: string) => {
    setDriverName(nextName);
    const key = normalizeFieldPart(nextName);
    if (!key) return;
    const linked = driverPhoneLookup.get(key);
    if (linked) {
      setDriverPhone(normalizeEgyptianPhone(linked));
    }
  };

  const handleRepNameChange = (nextName: string) => {
    setRepName(nextName);
    const clean = nextName.trim();
    if (!clean) return;
    const found = repsList.find((r) => r.name.trim() === clean);
    if (found) {
      setRepPhone(normalizeEgyptianPhone(found.phone));
    }
  };

  const composedMessage = useMemo(() => {
    const typePart = vehicleType.trim() ? `${vehicleType.trim()} ` : '';
    const platePart = vehicleNumber.trim() || '---';
    const fromPart = routeFrom.trim() || '---';
    const toPart = routeTo.trim() || '---';

    const lines = [
      `تحرك ${typePart}رقم ${platePart} من ${fromPart} إلى ${toPart}`,
      `سائق : ${driverName.trim() || '---'}`,
      `هاتف : ${driverPhone.trim() || '---'}`,
    ];

    if (hasRep) {
      lines.push(`مندوب : ${repName.trim() || '---'}`);
      lines.push(`هاتف : ${repPhone.trim() || '---'}`);
    }

    return lines.join('\n');
  }, [vehicleType, vehicleNumber, routeFrom, routeTo, driverName, driverPhone, hasRep, repName, repPhone]);

  const persistDispatchData = (finalMessage: string): {savedNew: boolean} => {
    const vType = vehicleType.trim();
    const plate = vehicleNumber.trim();
    const dName = driverName.trim();
    const dPhone = normalizeEgyptianPhone(driverPhone);
    const from = routeFrom.trim();
    const to = routeTo.trim();
    const rName = hasRep ? repName.trim() : '';
    const rPhone = hasRep ? normalizeEgyptianPhone(repPhone) : '';

    if (dPhone !== driverPhone.trim()) setDriverPhone(dPhone);
    if (hasRep && rPhone !== repPhone.trim()) setRepPhone(rPhone);
    if (dName && dPhone) {
      saveDriverPhoneLink(dName, dPhone);
    }

    if (plate) {
      recordFieldSuggestion('dispatch:vehicle', plate);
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
    if (!routeFrom.trim() || !routeTo.trim()) {
      onToast('حدد نقطة الانطلاق (من) والوجهة (إلى).', 'warning');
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
    const {savedNew} = persistDispatchData(composedMessage);
    if (savedNew) {
      onToast('تم حفظ العملية في السجل لنشرها لاحقاً بضغطة واحدة.', 'success');
    } else {
      onToast('هذه العملية مسجلة بالفعل بنفس التفاصيل — لم يتم تكرارها.', 'info');
    }
  };

  const handleShareDispatch = async () => {
    if (!validateBeforeShare()) return;
    const {savedNew} = persistDispatchData(composedMessage);

    const payload: SharePayload = {
      title: `تحرك سيارة رقم ${vehicleNumber.trim()}`,
      text: composedMessage,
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
    const {savedNew} = persistDispatchData(composedMessage);
    try {
      await navigator.clipboard.writeText(composedMessage);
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
    setRouteFrom(item.routeFrom);
    setRouteTo(item.routeTo);
    setDriverName(item.driverName);
    setDriverPhone(normalizeEgyptianPhone(item.driverPhone));
    setHasRep(item.hasRep);
    setRepName(item.repName || '');
    setRepPhone(normalizeEgyptianPhone(item.repPhone || ''));
    window.scrollTo({top: 0, behavior: 'smooth'});
    onToast('تم تعبئة بيانات التحرك للتعديل أو إعادة الإرسال.', 'info');
  };

  const inputClass =
    'w-full px-4 py-3 min-h-[48px] text-base font-bold bg-white dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-[#6b102e] focus:ring-2 focus:ring-[#6b102e]/15';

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
            className="px-3 py-2 text-xs font-extrabold rounded-xl border-2 border-[#DDD4CA] dark:border-[#3A3035] bg-[#FAF8F5] dark:bg-[#1E191B] hover:border-[#6b102e]/50 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>تفريغ الحقول</span>
          </button>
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
                <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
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
                fieldKey="dispatch:vehicle"
                value={vehicleNumber}
                onChangeValue={handleVehicleNumberChange}
                suggestions={vehicleNumbersList}
                suggestionLabel="أرقام العربيات المحفوظة"
                inlineDisplay="always"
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

          {/* Step 2: Route From & To */}
          <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#13171D] border-2 border-sky-600 dark:border-sky-400 grid grid-cols-1 md:grid-cols-2 gap-4 shadow-xs">
            <div className="space-y-2.5 min-w-0">
              <label className="flex items-center gap-1.5 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                <MapPin className="w-4 h-4 text-[#6b102e] dark:text-amber-300 shrink-0" />
                <span>3. اتحركت من (مكان التحرك) *</span>
              </label>
              <SmartSuggestionInput
                fieldKey="dispatch:from"
                value={routeFrom}
                onChangeValue={setRouteFrom}
                suggestions={fromSuggestions}
                suggestionLabel="مكان التحرك"
                inlineDisplay="always"
                onDismissSuggestion={(removedFrom) => {
                  setSavedRoutes((prev) => {
                    const next = {
                      ...prev,
                      fromList: prev.fromList.filter((x) => x.trim() !== removedFrom.trim()),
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
                className={`${inputClass} pe-10`}
              />
            </div>

            <div className="space-y-2.5 min-w-0">
              <label className="flex items-center gap-1.5 text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>4. رايحة فين (الوجهة) *</span>
              </label>
              <SmartSuggestionInput
                fieldKey="dispatch:to"
                value={routeTo}
                onChangeValue={setRouteTo}
                suggestions={toSuggestions}
                suggestionLabel="الوجهة"
                inlineDisplay="always"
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
                placeholder="مثال: طنطا والعودة"
                className={`${inputClass} pe-10`}
              />
            </div>
          </div>

          {/* Step 3: Driver Details (Linked to Vehicle Number & Driver Name) */}
          <div className="p-3 sm:p-5 rounded-2xl bg-white dark:bg-[#191612] border-2 border-amber-500 dark:border-amber-400 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                5. بيانات السائق (يرتبط رقم الهاتف تلقائياً باسم السائق)
              </h2>
              {matchedDriverPhone && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>تم ربط رقم السائق تلقائياً</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  اسم السائق *
                </label>
                <SmartSuggestionInput
                  fieldKey="dispatch:driver"
                  value={driverName}
                  onChangeValue={handleDriverNameChange}
                  suggestions={driverNameSuggestions}
                  suggestionLabel="السائقين"
                  inlineDisplay="always"
                  placeholder="مثال: محمد نبيل"
                  className={`${inputClass} pe-10`}
                />
              </div>

              <div className="space-y-2">
                <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  رقم هاتف السائق *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    value={driverPhone}
                    onChange={(e) =>
                      setDriverPhone((prev) => formatEgyptianPhoneInput(prev, e.target.value))
                    }
                    onBlur={(e) => {
                      const fixed = normalizeEgyptianPhone(e.target.value);
                      if (fixed !== driverPhone) setDriverPhone(fixed);
                      if (driverName.trim() && fixed.trim()) {
                        saveDriverPhoneLink(driverName, fixed);
                      }
                    }}
                    placeholder="01000000000"
                    className={`${inputClass} ps-10 text-start font-mono-tabular`}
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      اسم المندوب *
                    </label>
                    <input
                      type="text"
                      value={repName}
                      onChange={(e) => handleRepNameChange(e.target.value)}
                      placeholder="اختر من الأزرار بالأعلى أو اكتب الاسم"
                      className={inputClass}
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-base sm:text-[17px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      رقم هاتف المندوب *
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        dir="ltr"
                        value={repPhone}
                        onChange={(e) =>
                          setRepPhone((prev) => formatEgyptianPhoneInput(prev, e.target.value))
                        }
                        onBlur={(e) => {
                          const fixed = normalizeEgyptianPhone(e.target.value);
                          if (fixed !== repPhone) setRepPhone(fixed);
                        }}
                        placeholder="01200000000"
                        className={`${inputClass} ps-10 text-start font-mono-tabular`}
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
      {savedVehicles.length > 0 && (
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-indigo-500/80 dark:border-indigo-400/70 rounded-3xl p-2.5 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">
              <Truck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>العربيات المرتبطة بالسائقين ({savedVehicles.length})</span>
            </h2>
            <span className="text-xs text-[#6B625C] dark:text-[#A89E96]">
              اضغط للاختيار التلقائي
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {savedVehicles.map((v) => (
              <div
                key={v.vehicleNumber}
                className="p-3 rounded-2xl border-2 border-indigo-500/75 dark:border-indigo-400/60 bg-white dark:bg-[#161214] flex items-center justify-between gap-2 shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    handleVehicleNumberChange(v.vehicleNumber);
                    window.scrollTo({top: 0, behavior: 'smooth'});
                  }}
                  className="text-start flex-1 min-w-0 space-y-0.5"
                >
                  <strong className="block text-sm font-extrabold text-[#6b102e] dark:text-amber-300 truncate">
                    {v.vehicleType ? `${v.vehicleType} ` : ''}
                    {v.vehicleNumber}
                  </strong>
                  <span className="block text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                    سائق: {v.driverName}
                  </span>
                  <span className="block text-[11px] font-mono-tabular text-[#6B625C] dark:text-[#A89E96]">
                    {v.driverPhone}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveSavedVehicle(v.vehicleNumber)}
                  aria-label="حذف السيارة"
                  className="p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Saved Dispatch Operations (Deduplicated & Searchable by Driver & Place) */}
      {mergedHistory.length > 0 && (
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-teal-600/80 dark:border-teal-400/70 rounded-3xl p-2.5 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">
              <History className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <span>
                العمليات المسجلة والجاهزة للنشر ({filteredHistory.length}
                {historySearch.trim() ? ` من ${mergedHistory.length}` : ''})
              </span>
            </h2>
            <span className="text-xs font-bold text-[#6B625C] dark:text-[#A89E96]">
              انشر فوراً بدون إعادة كتابة أو تكرار
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="search"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="ابحث باسم السائق أو المكان (من / إلى)..."
              className="w-full ps-10 pe-10 py-2.5 min-h-[44px] text-sm font-bold bg-white dark:bg-[#141012] border-2 border-teal-500/40 dark:border-teal-700/60 rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-teal-600"
            />
            {historySearch && (
              <button
                type="button"
                onClick={() => setHistorySearch('')}
                aria-label="مسح البحث"
                className="p-1 text-[#857A72] hover:text-[#1E1A18] dark:hover:text-white absolute top-1/2 -translate-y-1/2 end-2.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white/80 dark:bg-[#161214] border border-teal-500/30 text-center text-sm font-bold text-[#6B625C] dark:text-[#A89E96]">
              لا توجد نتائج مطابقة للبحث «{historySearch.trim()}».
            </div>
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
      )}

      <ShareAppModal
        payload={shareModalPayload}
        onClose={() => setShareModalPayload(null)}
        onToast={onToast}
      />
    </div>
  );
}
