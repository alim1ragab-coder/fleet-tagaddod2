import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  History,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import {Account, DispatchHistoryItem, DispatchVehicleMapping} from '../types';
import {SharePayload, triggerUniversalShare} from '../utils/shareHelper';
import {formatDateDMY, matchExistingCanonicalPlace} from '../utils/arabicNormalize';
import {
  DEVICE_STATE_UPDATED_EVENT,
  enqueueDispatchDrivers,
  enqueueDispatchReps,
  enqueueDispatchRoutes,
  enqueueDispatchVehicleTypes,
} from '../utils/deviceState';
import {
  dismissFieldSuggestion,
  normalizeSuggestionTerm,
  pruneForeignTermsFromBucket,
  rankFieldSuggestions,
  recordFieldSuggestion,
  useDismissedSuggestionNorms,
} from '../utils/suggestionStore';
import {ConfirmModal, ConfirmModalConfig} from './ConfirmModal';
import {handleFormEnterAsNext, handleFormFocusCapture} from './FormAssist';
import {ShareAppModal} from './ShareAppModal';
import {SuggestionRow} from './SuggestionRow';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';

const VEHICLES_STORAGE_KEY = 'tagaddod_dispatch_vehicles_v1';
const DISMISSED_VEHICLES_KEY = 'tagaddod_dismissed_dispatch_vehicles_v1';
const DRIVERS_STORAGE_KEY = 'tagaddod_dispatch_drivers_v1';
const REPS_STORAGE_KEY = 'tagaddod_dispatch_reps_v1';
const ROUTES_STORAGE_KEY = 'tagaddod_dispatch_routes_v1';
const HISTORY_STORAGE_KEY = 'tagaddod_dispatch_history_v1';
const DISPATCH_BLOCKS_STORAGE_KEY = 'tagaddod_dispatch_blocks_v1';
const VEHICLE_TYPES_STORAGE_KEY = 'tagaddod_dispatch_vehicle_types_v1';

interface DispatchBlock {
  id: string;
  vehicleType: string;
  vehicleNumber: string;
  driverName: string;
  driverPhone: string;
  repName: string;
  repPhone: string;
  routeFrom: string;
  routeTo: string;
  shared: boolean;
  sharedAt?: string;
}

interface SavedDriverMapping {
  driverName: string;
  driverPhone: string;
  updatedAt: string;
}

interface SavedRepMapping {
  repName: string;
  repPhone: string;
  updatedAt: string;
}

const VEHICLE_TYPES = ['فنطاس', 'دبابة', 'جامبو', 'نقل'];

// One neutral chip for every vehicle type; only the chosen one is filled, so a
// type can never be mistaken for another. Used by the block type selector.
const vehicleTypeChipClass = (selected: boolean) =>
  `px-2.5 py-1 min-h-[32px] text-xs rounded-[10px] border inline-flex items-center gap-1 transition-colors ${
    selected
      ? 'border-[#0F766E] bg-[#0F766E] text-white font-extrabold shadow-sm dark:border-teal-400 dark:bg-teal-600 dark:text-white'
      : 'border-[#D1D4DB] bg-transparent text-[#4A433E] font-semibold hover:border-[#B9BEC7] dark:border-[#A7EAE3]/22 dark:text-[#A7EAE3]/75'
  }`;

function loadCustomVehicleTypes(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VEHICLE_TYPES_STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const defaultSet = new Set(VEHICLE_TYPES.map((t) => t.trim()));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      const clean = String(item || '')
        .trim()
        .replace(/\s+/g, ' ');
      if (!clean || defaultSet.has(clean) || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

const DEFAULT_FROM_ROUTES = ['مخزن الأشراف', 'مخزن طنطا', 'مخزن الإسكندرية'];
const DEFAULT_TO_ROUTES = ['طنطا والعودة', 'الإسكندرية والعودة', 'المنصورة والعودة'];

function createEmptyBlock(seed?: string): DispatchBlock {
  const unique = seed || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    id: `blk_${unique}`,
    vehicleType: 'فنطاس',
    vehicleNumber: '',
    driverName: '',
    driverPhone: '',
    repName: '',
    repPhone: '',
    routeFrom: '',
    routeTo: '',
    shared: false,
  };
}

function createInitialTwoBlocks(): DispatchBlock[] {
  return [createEmptyBlock('init_1'), createEmptyBlock('init_2')];
}

function normalizeFieldPart(val: string): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ar-EG');
}

function stripEdgePunctuation(val: string): string {
  return String(val || '')
    .trim()
    .replace(/^[.\-–—،,:;!?/\\|'"()]+|[.\-–—،,:;!?/\\|'"()]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSearchText(val: string): string {
  return String(val || '')
    .trim()
    .replace(/[.\-–—،,:;!?/\\|'"()]+/g, ' ')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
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

interface DispatchAutocompleteOption {
  value: string;
  subtitle?: string;
}

interface DispatchAutocompleteInputProps {
  id: string;
  value: string;
  onChangeValue: (val: string) => void;
  onSelectOption?: (val: string) => void;
  onBlurValue?: () => void;
  options: DispatchAutocompleteOption[];
  placeholder?: string;
  className?: string;
  required?: boolean;
  stackedLayout?: boolean;
  /**
   * Adds a discreet two-step remove control to each row. The callback only hides the
   * value from THIS field's suggestion list; it never deletes a record.
   */
  onRemoveOption?: (val: string) => void;
}

function DispatchAutocompleteInput({
  id,
  value,
  onChangeValue,
  onSelectOption,
  onBlurValue,
  options,
  placeholder,
  className = '',
  required = false,
  stackedLayout = false,
  onRemoveOption,
}: DispatchAutocompleteInputProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  // The list is placed by measurement, not by a fixed side: it grows only where there
  // is room, so a name is never cut at the screen edge and the field keeps its anchor.
  const [menuPos, setMenuPos] = useState<{
    left: number;
    top?: number;
    maxH?: number;
    ready: boolean;
  }>({left: 0, ready: false});

  const matches = useMemo(() => {
    const q = normalizeSearchText(value);
    if (!q) return [];
    const qTokens = q.split(' ').filter(Boolean);
    // Strip "ال" prefix ONLY when at least 2 characters remain after it (prevents "الا" -> "ا")
    const stripAl = (s: string) => s.replace(/(^|\s)ال(?=\S{2,})/g, '$1').trim();
    const qNoAl = stripAl(q);
    const qNoAlTokens = qNoAl.split(' ').filter((t) => t.length >= 2);
    const seen = new Set<string>();
    const ranked: {opt: DispatchAutocompleteOption; rank: number}[] = [];

    for (const opt of options) {
      const clean = opt.value.trim();
      const norm = normalizeSearchText(clean);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);

      const words = norm.split(' ').filter(Boolean);
      let rank = -1;
      if (norm.startsWith(q)) {
        rank = 0;
      } else if (words.some((w) => w.startsWith(q))) {
        rank = 1;
      } else if (norm.includes(q)) {
        rank = 2;
      } else if (qTokens.length >= 2 && qTokens.every((t) => words.some((w) => w.startsWith(t)))) {
        rank = 3;
      } else if (qTokens.length >= 2 && qTokens.every((t) => norm.includes(t))) {
        rank = 4;
      } else if (qNoAl !== q && qNoAl.length >= 3) {
        const normNoAl = stripAl(norm);
        const wordsNoAl = normNoAl.split(' ').filter(Boolean);
        if (
          normNoAl.includes(qNoAl) ||
          (qNoAlTokens.length >= 2 &&
            qNoAlTokens.every((t) => wordsNoAl.some((w) => w.startsWith(t)) || normNoAl.includes(t)))
        ) {
          rank = 5;
        }
      }

      if (rank !== -1) {
        ranked.push({opt: {...opt, value: clean}, rank});
      }
    }

    ranked.sort((a, b) => a.rank - b.rank || a.opt.value.localeCompare(b.opt.value, 'ar'));
    return ranked.map((r) => r.opt);
  }, [value, options]);

  const showDropdown = menuOpen && value.trim().length > 0 && matches.length > 0;

  useLayoutEffect(() => {
    if (!showDropdown) {
      setMenuPos({left: 0, ready: false});
      return;
    }
    const place = () => {
      const wrap = wrapRef.current;
      const menu = menuRef.current;
      if (!wrap || !menu) return;
      // Measure the list at its natural size before re-applying a previous clamp.
      menu.style.maxHeight = '';
      const w = wrap.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const mw = menu.offsetWidth;
      const mh = menu.offsetHeight;
      const margin = 8;

      // Anchor to whichever side of the field has more room, then keep the whole list inside
      // the viewport so a long name is never cut at the screen edge.
      const leftRoom = w.right - margin;
      const rightRoom = vw - margin - w.left;
      let leftAbs = leftRoom >= rightRoom ? w.right - mw : w.left;
      leftAbs = Math.max(margin, Math.min(leftAbs, vw - margin - mw));
      const left = leftAbs - w.left;

      // Open upwards only when the keyboard leaves no room below and the whole list fits
      // above; otherwise stay below and scroll, so the list never slides under the top bar.
      // Either way the list is kept inside the visible area.
      const below = Math.max(0, vh - w.bottom - margin);
      const above = Math.max(0, w.top - margin);
      const openUp = mh > below && mh <= above;
      const space = openUp ? above : below;
      const maxH = mh > space ? Math.max(88, space) : mh;
      const effH = Math.min(mh, maxH);
      let topAbs = openUp ? w.top - 4 - effH : w.bottom + 4;
      topAbs = Math.max(margin, Math.min(topAbs, vh - margin - effH));
      if (maxH < mh) menu.style.maxHeight = `${maxH}px`;
      setMenuPos({
        left,
        top: topAbs - w.top,
        maxH: maxH < mh ? maxH : undefined,
        ready: true,
      });
    };
    place();
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
    };
  }, [showDropdown, value, matches.length]);

  return (
    <div className="relative" ref={wrapRef}>
      <input
        id={id}
        type="text"
        autoComplete="off"
        required={required}
        value={value}
        onFocus={() => {
          if (value.trim().length > 0) {
            setMenuOpen(true);
          }
        }}
        onChange={(e) => {
          const next = e.target.value;
          onChangeValue(next);
          setMenuOpen(next.trim().length > 0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setMenuOpen(false);
          }
        }}
        onBlur={() => {
          window.setTimeout(() => setMenuOpen(false), 160);
          onBlurValue?.();
        }}
        placeholder={placeholder}
        className={className}
      />

      {value.trim().length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            onChangeValue('');
            setMenuOpen(false);
          }}
          aria-label="مسح النص"
          className="absolute top-1/2 -translate-y-1/2 end-1 w-11 h-11 rounded-xl text-[#4F4742] hover:text-[#6b102e] dark:text-[#D0C7BF] dark:hover:text-amber-300 flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {showDropdown && (
        <div
          ref={menuRef}
          role="listbox"
          aria-labelledby={id}
          style={{
            left: menuPos.left,
            top: menuPos.top,
            maxHeight: menuPos.maxH,
            visibility: menuPos.ready ? 'visible' : 'hidden',
          }}
          className="absolute z-30 max-h-56 overflow-y-auto rounded-xl bg-white dark:bg-[#1A1417] border-2 border-[#6b102e]/60 dark:border-amber-400/60 shadow-lg divide-y divide-[#EFEAE3] dark:divide-[#2C2428] w-max min-w-full max-w-[calc(100vw-2rem)]"
        >
          {matches.map((item) => (
            <SuggestionRow
              key={`${normalizeSearchText(item.value)}|${value}`}
              asOption
              label={item.value}
              subtitle={item.subtitle}
              onSelect={() => {
                if (onSelectOption) {
                  onSelectOption(item.value);
                } else {
                  onChangeValue(item.value);
                }
                setMenuOpen(false);
              }}
              onRemove={onRemoveOption ? () => onRemoveOption(item.value) : undefined}
              className="flex items-stretch"
              labelClassName={
                stackedLayout
                  ? 'px-3 py-2.5 min-h-[48px] text-start hover:bg-[#FDF2F6] dark:hover:bg-[#2A141D] active:bg-[#FCE7EE] flex flex-col items-start gap-0.5 transition-colors'
                  : `px-3 py-2.5 min-h-[40px] text-start hover:bg-[#FDF2F6] dark:hover:bg-[#2A141D] active:bg-[#FCE7EE] flex items-center justify-between gap-2 transition-colors ${
                      onRemoveOption ? 'flex-1 min-w-0' : 'w-full'
                    }`
              }
              labelTextClassName={
                stackedLayout
                  ? 'text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] whitespace-normal break-words leading-snug'
                  : 'text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] whitespace-normal break-words leading-snug text-start'
              }
              subtitleClassName={
                stackedLayout
                  ? 'text-xs sm:text-xs font-bold text-[#6b102e] dark:text-amber-300 font-mono-tabular whitespace-nowrap leading-tight'
                  : 'text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF] shrink-0 font-mono-tabular'
              }
              removeClassName="w-10 shrink-0 min-h-[40px] flex items-center justify-center border-s border-[#EFEAE3] dark:border-[#2C2428] text-[#8E8287] dark:text-[#D2C8CC] hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/35 transition-colors"
            />
          ))}
        </div>
      )}
    </div>
  );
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

function buildBlockMessage(block: DispatchBlock): string {
  const typePart = block.vehicleType.trim() ? `${block.vehicleType.trim()} ` : '';
  const platePart = block.vehicleNumber.trim();
  const fromTrim = stripEdgePunctuation(block.routeFrom);
  const toTrim = stripEdgePunctuation(block.routeTo);
  const driverPart = stripEdgePunctuation(block.driverName);
  const finalDriverPhone = formatPhoneWithLeadingZero(block.driverPhone);
  const repPart = stripEdgePunctuation(block.repName);
  const finalRepPhone = formatPhoneWithLeadingZero(block.repPhone);

  const isTwoWay = Boolean(fromTrim && toTrim);
  const lines = [
    platePart ? `تحرك ${typePart}رقم ${platePart}` : `تحرك ${typePart}رقم`,
  ];

  if (isTwoWay) {
    lines.push(`من ${fromTrim} إلى ${toTrim}`);
  } else if (fromTrim || toTrim) {
    lines.push(fromTrim || toTrim);
  }

  lines.push(driverPart ? `سائق: ${driverPart}` : 'سائق:');
  lines.push(finalDriverPhone ? `هاتف: ${finalDriverPhone}` : 'هاتف:');

  if (repPart) {
    lines.push(`مندوب: ${repPart}`);
    lines.push(finalRepPhone ? `هاتف: ${finalRepPhone}` : 'هاتف:');
  }

  return lines.join('\n');
}

function blockHasAnyInput(block: DispatchBlock): boolean {
  return Boolean(
    block.vehicleNumber.trim() ||
      block.driverName.trim() ||
      block.driverPhone.trim() ||
      block.routeFrom.trim() ||
      block.routeTo.trim() ||
      block.repName.trim()
  );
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
      if (dName) {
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

function loadSavedReps(): Record<string, SavedRepMapping> {
  try {
    const raw = JSON.parse(localStorage.getItem(REPS_STORAGE_KEY) || '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, SavedRepMapping> = {};
    for (const [k, val] of Object.entries(raw)) {
      const entry = val as Partial<SavedRepMapping> | null;
      const rName = String(entry?.repName || '').trim();
      const rPhone = formatPhoneWithLeadingZero(entry?.repPhone || '');
      if (rName) {
        out[normalizeFieldPart(k || rName)] = {
          repName: rName,
          repPhone: rPhone,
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

function loadSavedDispatchBlocks(): DispatchBlock[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DISPATCH_BLOCKS_STORAGE_KEY) || 'null');
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((item, idx) => ({
        id: typeof item?.id === 'string' && item.id ? item.id : `blk_restored_${idx}`,
        vehicleType: typeof item?.vehicleType === 'string' ? item.vehicleType : 'فنطاس',
        vehicleNumber: typeof item?.vehicleNumber === 'string' ? item.vehicleNumber : '',
        driverName: typeof item?.driverName === 'string' ? item.driverName : '',
        driverPhone:
          typeof item?.driverPhone === 'string'
            ? formatPhoneWithLeadingZero(item.driverPhone)
            : '',
        repName: typeof item?.repName === 'string' ? item.repName : '',
        repPhone:
          typeof item?.repPhone === 'string'
            ? formatPhoneWithLeadingZero(item.repPhone)
            : '',
        routeFrom: typeof item?.routeFrom === 'string' ? item.routeFrom : '',
        routeTo: typeof item?.routeTo === 'string' ? item.routeTo : '',
        shared: Boolean(item?.shared),
        sharedAt: typeof item?.sharedAt === 'string' ? item.sharedAt : undefined,
      }));
    }
  } catch {
    // Ignore parse failure
  }
  return createInitialTwoBlocks();
}

interface DispatchViewProps {
  accounts: Account[];
  savedClients?: string[];
  savedPlaces?: string[];
  foreignPlacesToPrune?: string[];
  serverDispatches?: DispatchHistoryItem[];
  serverVehicles?: DispatchVehicleMapping[];
  serverDismissedVehicleKeys?: string[];
  dispatchVehiclesSupported?: boolean;
  dispatchesSupported?: boolean;
  onSaveDispatchToSheet?: (item: DispatchHistoryItem) => void;
  onDeleteDispatchFromSheet?: (id: string) => void;
  onSaveVehicleToSheet?: (
    payload: DispatchVehicleMapping & {oldVehicleNumber?: string}
  ) => void;
  onDeleteVehicleFromSheet?: (vehicleNumber: string) => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

export function DispatchView({
  accounts,
  savedClients = [],
  savedPlaces: _savedPlaces = [],
  foreignPlacesToPrune = [],
  serverDispatches = [],
  serverVehicles = [],
  serverDismissedVehicleKeys = [],
  dispatchVehiclesSupported = false,
  dispatchesSupported = false,
  onSaveDispatchToSheet,
  onDeleteDispatchFromSheet,
  onSaveVehicleToSheet,
  onDeleteVehicleFromSheet,
  onToast,
}: DispatchViewProps) {
  const [savedVehicles, setSavedVehicles] = useState<DispatchVehicleMapping[]>(loadSavedVehicles);
  const [dismissedVehicleKeys, setDismissedVehicleKeys] =
    useState<string[]>(loadDismissedVehicleKeys);
  const [savedDrivers, setSavedDrivers] =
    useState<Record<string, SavedDriverMapping>>(loadSavedDrivers);
  const [savedReps, setSavedReps] = useState<Record<string, SavedRepMapping>>(loadSavedReps);
  const [savedRoutes, setSavedRoutes] = useState<{fromList: string[]; toList: string[]}>(
    loadSavedRoutes
  );
  const [history, setHistory] = useState<DispatchHistoryItem[]>(loadDispatchHistory);
  const [blocks, setBlocks] = useState<DispatchBlock[]>(loadSavedDispatchBlocks);

  // Places and names he took off a field's suggestion list on this device. A dismissal
  // is a local suggestion-store flag: no record and no shared sheet row is touched.
  const dismissedFromNorms = useDismissedSuggestionNorms('dispatch:from');
  const dismissedToNorms = useDismissedSuggestionNorms('dispatch:to');
  const dismissedDriverNorms = useDismissedSuggestionNorms('dispatch:driver');
  const dismissedVehicleNorms = useDismissedSuggestionNorms('dispatch:vehicle');
  const dismissedRepNorms = useDismissedSuggestionNorms('dispatch:rep');

  const withoutDismissed = (
    options: DispatchAutocompleteOption[],
    dismissed: Set<string>
  ): DispatchAutocompleteOption[] =>
    dismissed.size === 0
      ? options
      : options.filter((opt) => !dismissed.has(normalizeSuggestionTerm(opt.value)));

  const [dispatchSearch, setDispatchSearch] = useState('');
  const [showSavedOperations, setShowSavedOperations] = useState(false);
  const [shareModalPayload, setShareModalPayload] = useState<SharePayload | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
  const [duplicateConfirmBlockId, setDuplicateConfirmBlockId] = useState<string | null>(null);

  // Add / Edit Vehicle Modal state
  const [customVehicleTypes, setCustomVehicleTypes] = useState<string[]>(loadCustomVehicleTypes);
  const [customVehicleTypeInput, setCustomVehicleTypeInput] = useState('');
  const [editingCustomTypeOriginal, setEditingCustomTypeOriginal] = useState<string | null>(null);
  const [addVehicleModalOpen, setAddVehicleModalOpen] = useState(false);
  const [editingVehicleOriginalKey, setEditingVehicleOriginalKey] = useState<string | null>(null);
  const [editingVehicleOriginalPlate, setEditingVehicleOriginalPlate] = useState<string>('');
  const [editingVehicleSourceBlockId, setEditingVehicleSourceBlockId] = useState<string | null>(null);
  const [newVehicleType, setNewVehicleType] = useState('فنطاس');
  const [newVehicleNumber, setNewVehicleNumber] = useState('');
  const [newVehicleDriverName, setNewVehicleDriverName] = useState('');
  const [newVehicleDriverPhone, setNewVehicleDriverPhone] = useState('');
  const [vehicleModalSearch, setVehicleModalSearch] = useState('');
  const vehicleModalScrollRef = useRef<HTMLDivElement | null>(null);

  const allVehicleTypes = useMemo(
    () => [...VEHICLE_TYPES, ...customVehicleTypes],
    [customVehicleTypes]
  );

  // Track which block ids were auto-filled by a registered driver so editing away clears stale auto-filled data
  const autoFilledDriverByBlockRef = useRef<Map<string, string | null>>(new Map());

  useEffect(() => {
    const onDeviceStateUpdated = (evt: Event) => {
      const keys = (evt as CustomEvent<{keys?: string[]}>)?.detail?.keys;
      if (!Array.isArray(keys)) return;
      if (keys.includes('veh:drivers')) setSavedDrivers(loadSavedDrivers());
      if (keys.includes('veh:reps')) setSavedReps(loadSavedReps());
      if (keys.includes('veh:routes')) setSavedRoutes(loadSavedRoutes());
      if (keys.includes('veh:types')) setCustomVehicleTypes(loadCustomVehicleTypes());
    };
    window.addEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    return () => {
      window.removeEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DISPATCH_BLOCKS_STORAGE_KEY, JSON.stringify(blocks));
    } catch {
      // Ignore storage quota errors
    }
  }, [blocks]);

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

  // Remove polluted places originating from client locations if they were never used in dispatch routes
  useEffect(() => {
    if (!foreignPlacesToPrune.length) return;
    const foreignNorms = new Set(
      foreignPlacesToPrune.map((p) => normalizeSearchText(p)).filter(Boolean)
    );
    if (foreignNorms.size === 0) return;

    const ownFromNorms = new Set<string>();
    const ownToNorms = new Set<string>();
    DEFAULT_FROM_ROUTES.forEach((p) => {
      const norm = normalizeSearchText(p);
      if (norm) ownFromNorms.add(norm);
    });
    DEFAULT_TO_ROUTES.forEach((p) => {
      const norm = normalizeSearchText(p);
      if (norm) ownToNorms.add(norm);
    });
    mergedHistory.forEach((h) => {
      const fromNorm = normalizeSearchText(h.routeFrom);
      const toNorm = normalizeSearchText(h.routeTo);
      if (fromNorm) ownFromNorms.add(fromNorm);
      if (toNorm) ownToNorms.add(toNorm);
    });

    pruneForeignTermsFromBucket('dispatch:from', foreignNorms, ownFromNorms, normalizeSearchText);
    pruneForeignTermsFromBucket('dispatch:to', foreignNorms, ownToNorms, normalizeSearchText);

    setSavedRoutes((prev) => {
      const nextFrom = prev.fromList.filter((p) => {
        const norm = normalizeSearchText(p);
        return !norm || !foreignNorms.has(norm) || ownFromNorms.has(norm);
      });
      const nextTo = prev.toList.filter((p) => {
        const norm = normalizeSearchText(p);
        return !norm || !foreignNorms.has(norm) || ownToNorms.has(norm);
      });
      if (nextFrom.length === prev.fromList.length && nextTo.length === prev.toList.length) {
        return prev;
      }
      const next = {fromList: nextFrom, toList: nextTo};
      try {
        localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      enqueueDispatchRoutes(next);
      return next;
    });
  }, [foreignPlacesToPrune, mergedHistory]);

  const repsList = useMemo(
    () =>
      accounts
        .filter((a) => a.name.trim())
        .sort((a, b) => a.name.localeCompare(b.name, 'ar')),
    [accounts]
  );

  const linkedVehicles = useMemo(() => {
    const dismissedSet = new Set([
      ...dismissedVehicleKeys.map((k) => normalizeVehicleKey(k)),
      ...serverDismissedVehicleKeys.map((k) => normalizeVehicleKey(k)),
    ]);
    const byKey = new Map<string, DispatchVehicleMapping>();

    const upsertVehicle = (candidate: DispatchVehicleMapping, preferIfNewer = true) => {
      const plate = String(candidate.vehicleNumber || '').trim();
      const key = normalizeVehicleKey(plate);
      if (!key || dismissedSet.has(key)) return;
      const cleaned: DispatchVehicleMapping = {
        vehicleNumber: plate,
        vehicleType: String(candidate.vehicleType || '').trim(),
        driverName: stripEdgePunctuation(candidate.driverName || ''),
        driverPhone: formatPhoneWithLeadingZero(candidate.driverPhone || ''),
        updatedAt: String(candidate.updatedAt || ''),
      };
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, cleaned);
        return;
      }
      const existingTime = Date.parse(existing.updatedAt || '') || 0;
      const nextTime = Date.parse(cleaned.updatedAt || '') || 0;
      const incomingWins = preferIfNewer && nextTime > existingTime;
      byKey.set(key, {
        vehicleNumber: incomingWins ? cleaned.vehicleNumber : existing.vehicleNumber,
        vehicleType: incomingWins
          ? cleaned.vehicleType || existing.vehicleType
          : existing.vehicleType || cleaned.vehicleType,
        driverName: incomingWins
          ? cleaned.driverName || existing.driverName
          : existing.driverName || cleaned.driverName,
        driverPhone: incomingWins
          ? cleaned.driverPhone || existing.driverPhone
          : existing.driverPhone || cleaned.driverPhone,
        updatedAt: incomingWins ? cleaned.updatedAt : existing.updatedAt || cleaned.updatedAt,
      });
    };

    for (const v of savedVehicles) {
      upsertVehicle(v, true);
    }

    for (const v of serverVehicles) {
      upsertVehicle(v, true);
    }

    for (const item of mergedHistory) {
      const plate = String(item.vehicleNumber || '').trim();
      if (!plate) continue;
      upsertVehicle(
        {
          vehicleNumber: plate,
          vehicleType: String(item.vehicleType || '').trim(),
          driverName: String(item.driverName || '').trim(),
          driverPhone: item.driverPhone || '',
          updatedAt: item.createdAt || '',
        },
        false
      );
    }

    // Also include any un-dismissed plates stored in suggestionStore so nothing previously entered is missing
    const storedPlateTerms = rankFieldSuggestions('dispatch:vehicle', []);
    for (const term of storedPlateTerms) {
      const plate = term.label.trim();
      const key = normalizeVehicleKey(plate);
      if (!key || dismissedSet.has(key) || byKey.has(key)) continue;
      upsertVehicle(
        {
          vehicleNumber: plate,
          vehicleType: '',
          driverName: '',
          driverPhone: '',
          updatedAt: term.updatedAt ? new Date(term.updatedAt).toISOString() : '',
        },
        false
      );
    }

    return [...byKey.values()];
  }, [savedVehicles, serverVehicles, mergedHistory, dismissedVehicleKeys, serverDismissedVehicleKeys]);

  const filteredLinkedVehicles = useMemo(() => {
    const q = normalizeSearchText(vehicleModalSearch);
    if (!q) return linkedVehicles;
    const tokens = q.split(' ').filter(Boolean);
    return linkedVehicles.filter((v) => {
      const haystack = normalizeSearchText(
        [v.vehicleType, v.vehicleNumber, v.driverName, v.driverPhone].join(' ')
      );
      return tokens.every((token) => haystack.includes(token));
    });
  }, [linkedVehicles, vehicleModalSearch]);

  const normalizedClientsSet = useMemo(() => {
    const set = new Set<string>();
    for (const client of savedClients) {
      const norm = normalizeSearchText(client);
      if (norm) set.add(norm);
    }
    return set;
  }, [savedClients]);

  const normalizedDefaultRoutesSet = useMemo(() => {
    const set = new Set<string>();
    DEFAULT_FROM_ROUTES.forEach((r) => {
      const norm = normalizeSearchText(r);
      if (norm) set.add(norm);
    });
    DEFAULT_TO_ROUTES.forEach((r) => {
      const norm = normalizeSearchText(r);
      if (norm) set.add(norm);
    });
    return set;
  }, []);

  const normalizedAccountRepsSet = useMemo(() => {
    const set = new Set<string>();
    for (const rep of repsList) {
      const norm = normalizeSearchText(stripEdgePunctuation(rep.name));
      if (norm) set.add(norm);
    }
    return set;
  }, [repsList]);

  const normalizedDriversRawSet = useMemo(() => {
    const set = new Set<string>();
    const addName = (raw?: string) => {
      const norm = normalizeSearchText(stripEdgePunctuation(raw || ''));
      if (
        norm &&
        !normalizedClientsSet.has(norm) &&
        !normalizedAccountRepsSet.has(norm) &&
        !normalizedDefaultRoutesSet.has(norm)
      ) {
        set.add(norm);
      }
    };
    linkedVehicles.forEach((v) => addName(v.driverName));
    Object.values(savedDrivers).forEach((d) => addName(d.driverName));
    savedVehicles.forEach((v) => addName(v.driverName));
    mergedHistory.forEach((h) => addName(h.driverName));
    return set;
  }, [
    linkedVehicles,
    savedDrivers,
    savedVehicles,
    mergedHistory,
    normalizedClientsSet,
    normalizedAccountRepsSet,
    normalizedDefaultRoutesSet,
  ]);

  const normalizedPlacesSet = useMemo(() => {
    const set = new Set<string>();
    const addConfirmedPlace = (raw?: string) => {
      const norm = normalizeSearchText(raw || '');
      if (norm && !normalizedAccountRepsSet.has(norm) && !normalizedDriversRawSet.has(norm)) {
        set.add(norm);
      }
    };
    DEFAULT_FROM_ROUTES.forEach(addConfirmedPlace);
    DEFAULT_TO_ROUTES.forEach(addConfirmedPlace);
    savedRoutes.fromList.forEach(addConfirmedPlace);
    savedRoutes.toList.forEach(addConfirmedPlace);
    mergedHistory.forEach((h) => {
      addConfirmedPlace(h.routeFrom);
      addConfirmedPlace(h.routeTo);
    });
    return set;
  }, [
    mergedHistory,
    savedRoutes.fromList,
    savedRoutes.toList,
    normalizedAccountRepsSet,
    normalizedDriversRawSet,
  ]);

  const allRepsMerged = useMemo(() => {
    const map = new Map<string, {name: string; phone: string}>();
    // 1. Registered app accounts are authoritative Reps — never blocked
    for (const acc of repsList) {
      const cleanName = stripEdgePunctuation(acc.name);
      const norm = normalizeSearchText(cleanName);
      if (!norm) continue;
      const phone = formatPhoneWithLeadingZero(acc.phone);
      const prev = map.get(norm);
      map.set(norm, {
        name: prev?.name || cleanName,
        phone: prev?.phone || phone,
      });
    }
    // 2. Saved local reps & historical dispatch reps (excluding clients, places, and drivers)
    const addExtraRep = (rawName?: string, rawPhone?: string) => {
      const cleanName = stripEdgePunctuation(rawName || '');
      const norm = normalizeSearchText(cleanName);
      if (
        !norm ||
        normalizedClientsSet.has(norm) ||
        normalizedPlacesSet.has(norm) ||
        normalizedDriversRawSet.has(norm)
      ) {
        return;
      }
      const phone = formatPhoneWithLeadingZero(rawPhone || '');
      const prev = map.get(norm);
      map.set(norm, {
        name: prev?.name || cleanName,
        phone: prev?.phone || phone,
      });
    };
    Object.values(savedReps).forEach((r) => addExtraRep(r.repName, r.repPhone));
    mergedHistory.forEach((h) => {
      if (h.hasRep && h.repName) addExtraRep(h.repName, h.repPhone);
    });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [
    repsList,
    savedReps,
    mergedHistory,
    normalizedClientsSet,
    normalizedPlacesSet,
    normalizedDriversRawSet,
  ]);

  const normalizedRepsSet = useMemo(() => {
    const set = new Set<string>();
    for (const rep of allRepsMerged) {
      const norm = normalizeSearchText(rep.name);
      if (norm) set.add(norm);
    }
    return set;
  }, [allRepsMerged]);

  const fromSuggestions = useMemo(() => {
    return [
      ...mergedHistory.map((h) => h.routeFrom),
      ...savedRoutes.fromList,
      ...DEFAULT_FROM_ROUTES,
    ].filter((place) => {
      const norm = normalizeSearchText(place);
      return Boolean(norm) && !normalizedRepsSet.has(norm) && !normalizedDriversRawSet.has(norm);
    });
  }, [mergedHistory, savedRoutes.fromList, normalizedRepsSet, normalizedDriversRawSet]);

  const toSuggestions = useMemo(() => {
    return [
      ...mergedHistory.map((h) => h.routeTo),
      ...savedRoutes.toList,
      ...DEFAULT_TO_ROUTES,
    ].filter((place) => {
      const norm = normalizeSearchText(place);
      return Boolean(norm) && !normalizedRepsSet.has(norm) && !normalizedDriversRawSet.has(norm);
    });
  }, [mergedHistory, savedRoutes.toList, normalizedRepsSet, normalizedDriversRawSet]);

  const registeredDriverRecords = useMemo(() => {
    interface DriverRec {
      name: string;
      norm: string;
      words: string[];
      sortedKey: string;
      phone: string;
      vehicleNumber: string;
      vehicleType: string;
    }
    const map = new Map<string, DriverRec>();
    const addRec = (
      rawName: string,
      rawPhone?: string,
      rawPlate?: string,
      rawType?: string
    ) => {
      const name = stripEdgePunctuation(rawName);
      const norm = normalizeSearchText(name);
      if (
        !norm ||
        normalizedClientsSet.has(norm) ||
        normalizedPlacesSet.has(norm)
      ) {
        return;
      }
      const words = norm.split(' ').filter(Boolean);
      const sortedKey = [...words].sort().join('|');
      const existing = map.get(norm);
      const phone = existing?.phone || formatPhoneWithLeadingZero(rawPhone || '');
      const vehicleNumber = existing?.vehicleNumber || String(rawPlate || '').trim();
      const vehicleType = existing?.vehicleType || String(rawType || '').trim();
      map.set(norm, {
        name: existing?.name || name,
        norm,
        words,
        sortedKey,
        phone,
        vehicleNumber,
        vehicleType,
      });
    };
    linkedVehicles.forEach((v) =>
      addRec(v.driverName, v.driverPhone, v.vehicleNumber, v.vehicleType)
    );
    Object.values(savedDrivers).forEach((d) => addRec(d.driverName, d.driverPhone));
    savedVehicles.forEach((v) =>
      addRec(v.driverName, v.driverPhone, v.vehicleNumber, v.vehicleType)
    );
    mergedHistory.forEach((h) =>
      addRec(h.driverName, h.driverPhone, h.vehicleNumber, h.vehicleType)
    );
    return map;
  }, [
    linkedVehicles,
    savedDrivers,
    savedVehicles,
    mergedHistory,
    normalizedClientsSet,
    normalizedPlacesSet,
  ]);

  const driverAutocompleteOptions = useMemo<DispatchAutocompleteOption[]>(
    () =>
      withoutDismissed(
        [...registeredDriverRecords.values()].map((d) => ({
          value: d.name,
          subtitle: d.vehicleNumber
            ? `${d.vehicleType ? `${d.vehicleType} ` : ''}${d.vehicleNumber}`
            : d.phone || undefined,
        })),
        dismissedDriverNorms
      ),
    [registeredDriverRecords, dismissedDriverNorms]
  );

  const vehicleAutocompleteOptions = useMemo<DispatchAutocompleteOption[]>(
    () =>
      withoutDismissed(
        linkedVehicles.map((v) => ({
          value: v.vehicleNumber,
          subtitle: v.driverName
            ? `${v.driverName}${v.vehicleType ? ` · ${v.vehicleType}` : ''}`
            : v.vehicleType || undefined,
        })),
        dismissedVehicleNorms
      ),
    [linkedVehicles, dismissedVehicleNorms]
  );

  const repAutocompleteOptions = useMemo<DispatchAutocompleteOption[]>(
    () =>
      withoutDismissed(
        allRepsMerged.map((r) => ({
          value: r.name,
          subtitle: r.phone || undefined,
        })),
        dismissedRepNorms
      ),
    [allRepsMerged, dismissedRepNorms]
  );

  const fromAutocompleteOptions = useMemo<DispatchAutocompleteOption[]>(
    () =>
      withoutDismissed(
        [...fromSuggestions, ...toSuggestions]
          .filter((place) => Boolean(place))
          .map((place) => ({value: place})),
        dismissedFromNorms
      ),
    [fromSuggestions, toSuggestions, dismissedFromNorms]
  );

  const toAutocompleteOptions = useMemo<DispatchAutocompleteOption[]>(
    () =>
      withoutDismissed(
        [...toSuggestions, ...fromSuggestions]
          .filter((place) => Boolean(place))
          .map((place) => ({value: place})),
        dismissedToNorms
      ),
    [toSuggestions, fromSuggestions, dismissedToNorms]
  );

  // Every suggestion control below shares one removal: hide the value on this device.
  const handleRemoveSuggestion = (fieldKey: string) => (label: string) => {
    dismissFieldSuggestion(fieldKey, label, 0);
  };

  const findRegisteredDriver = (name: string) => {
    const norm = normalizeSearchText(name);
    if (!norm) return null;
    const exact = registeredDriverRecords.get(norm);
    if (exact) return exact;
    const words = norm.split(' ').filter(Boolean);
    if (words.length >= 2) {
      const sortedKey = [...words].sort().join('|');
      for (const rec of registeredDriverRecords.values()) {
        if (rec.words.length >= 2 && rec.sortedKey === sortedKey) {
          return rec;
        }
      }
    }
    return null;
  };

  const findDriverPhoneByName = (name: string): string => {
    return findRegisteredDriver(name)?.phone || '';
  };

  const findRegisteredRep = (name: string) => {
    const norm = normalizeSearchText(name);
    if (!norm) return null;
    const exact = allRepsMerged.find((r) => normalizeSearchText(r.name) === norm);
    if (exact) return exact;
    const words = norm.split(' ').filter(Boolean);
    if (words.length >= 2) {
      const sortedKey = [...words].sort().join('|');
      return (
        allRepsMerged.find((r) => {
          const rWords = normalizeSearchText(r.name).split(' ').filter(Boolean);
          return rWords.length >= 2 && [...rWords].sort().join('|') === sortedKey;
        }) || null
      );
    }
    return null;
  };

  const updateBlock = (blockId: string, updater: (prev: DispatchBlock) => DispatchBlock) => {
    setBlocks((prev) => prev.map((b) => (b.id === blockId ? updater(b) : b)));
  };

  const handleBlockVehicleNumberChange = (blockId: string, nextPlate: string) => {
    const key = normalizeVehicleKey(nextPlate);
    const found = key
      ? linkedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === key)
      : undefined;

    updateBlock(blockId, (b) => {
      if (!found) {
        return {...b, vehicleNumber: nextPlate};
      }
      const cleanDrv = stripEdgePunctuation(found.driverName);
      if (cleanDrv) {
        autoFilledDriverByBlockRef.current.set(blockId, normalizeSearchText(cleanDrv) || null);
      }
      const preferredPhone = cleanDrv
        ? findDriverPhoneByName(cleanDrv) || formatPhoneWithLeadingZero(found.driverPhone)
        : formatPhoneWithLeadingZero(found.driverPhone);
      return {
        ...b,
        vehicleNumber: found.vehicleNumber || nextPlate,
        vehicleType: found.vehicleType || b.vehicleType,
        driverName: cleanDrv || b.driverName,
        driverPhone: preferredPhone || b.driverPhone,
      };
    });
  };

  const handleBlockDriverNameChange = (
    blockId: string,
    nextName: string,
    updateCanonicalName = true
  ) => {
    const rec = findRegisteredDriver(nextName);
    const prevAutoNorm = autoFilledDriverByBlockRef.current.get(blockId) ?? null;

    updateBlock(blockId, (b) => {
      if (!rec) {
        if (prevAutoNorm !== null) {
          autoFilledDriverByBlockRef.current.set(blockId, null);
          return {
            ...b,
            driverName: nextName,
            vehicleNumber: '',
            driverPhone: '',
          };
        }
        return {...b, driverName: nextName};
      }

      autoFilledDriverByBlockRef.current.set(blockId, rec.norm);
      return {
        ...b,
        driverName: updateCanonicalName ? rec.name : stripEdgePunctuation(nextName),
        driverPhone: rec.phone || '',
        vehicleNumber: rec.vehicleNumber || '',
        vehicleType: rec.vehicleType || b.vehicleType,
      };
    });
  };

  const handleBlockDriverSelect = (blockId: string, chosenName: string) => {
    const rec = findRegisteredDriver(chosenName);
    const clean = rec?.name || stripEdgePunctuation(chosenName);
    handleBlockDriverNameChange(blockId, clean, true);
  };

  const handleBlockRepNameChange = (
    blockId: string,
    nextName: string,
    updateCanonicalName = true
  ) => {
    const found = findRegisteredRep(nextName);
    updateBlock(blockId, (b) => {
      if (!nextName.trim()) {
        return {...b, repName: '', repPhone: ''};
      }
      if (found) {
        return {
          ...b,
          repName: updateCanonicalName
            ? stripEdgePunctuation(found.name)
            : stripEdgePunctuation(nextName),
          repPhone: formatPhoneWithLeadingZero(found.phone),
        };
      }
      return {...b, repName: nextName};
    });
  };

  const handleBlockRepSelect = (blockId: string, chosenName: string) => {
    const found = findRegisteredRep(chosenName);
    const canonical = stripEdgePunctuation(found?.name || chosenName);
    handleBlockRepNameChange(blockId, canonical, true);
  };

  const handleAddBlock = () => {
    setBlocks((prev) => [...prev, createEmptyBlock()]);
  };

  const handleRemoveBlock = (blockId: string) => {
    autoFilledDriverByBlockRef.current.delete(blockId);
    setBlocks((prev) => (prev.length > 1 ? prev.filter((b) => b.id !== blockId) : prev));
  };

  const saveRoutePlaceToStorage = (side: 'from' | 'to', rawPlace: string) => {
    const cleanRaw = stripEdgePunctuation(rawPlace);
    const clean = matchExistingCanonicalPlace(cleanRaw, [
      ...savedRoutes.fromList,
      ...savedRoutes.toList,
      ...DEFAULT_FROM_ROUTES,
      ...DEFAULT_TO_ROUTES,
    ]);
    const norm = normalizeSearchText(clean);
    if (
      !clean ||
      clean.length < 2 ||
      !norm ||
      normalizedClientsSet.has(norm) ||
      normalizedRepsSet.has(norm) ||
      normalizedDriversRawSet.has(norm)
    ) {
      return;
    }
    recordFieldSuggestion(side === 'from' ? 'dispatch:from' : 'dispatch:to', clean);
    setSavedRoutes((prev) => {
      const targetList = side === 'from' ? prev.fromList : prev.toList;
      if (targetList.some((x) => normalizeSearchText(x) === norm)) return prev;
      const next = {
        fromList:
          side === 'from'
            ? [clean, ...prev.fromList.filter((x) => normalizeSearchText(x) !== norm)].slice(0, 60)
            : prev.fromList,
        toList:
          side === 'to'
            ? [clean, ...prev.toList.filter((x) => normalizeSearchText(x) !== norm)].slice(0, 60)
            : prev.toList,
      };
      try {
        localStorage.setItem(ROUTES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      enqueueDispatchRoutes(next);
      return next;
    });
  };

  const saveDriverMappingToStorage = (rawName: string, rawPhone: string) => {
    const dName = stripEdgePunctuation(rawName);
    const norm = normalizeSearchText(dName);
    const dPhone = formatPhoneWithLeadingZero(rawPhone);
    if (
      !dName ||
      dName.length < 2 ||
      !norm ||
      normalizedClientsSet.has(norm) ||
      normalizedPlacesSet.has(norm)
    ) {
      return;
    }
    recordFieldSuggestion('dispatch:driver', dName);
    const driverKey = normalizeFieldPart(dName);
    setSavedDrivers((prev) => {
      const existing = prev[driverKey];
      const mergedPhone = dPhone || existing?.driverPhone || '';
      if (existing && existing.driverName === dName && existing.driverPhone === mergedPhone) {
        return prev;
      }
      const next: Record<string, SavedDriverMapping> = {
        ...prev,
        [driverKey]: {
          driverName: dName,
          driverPhone: mergedPhone,
          updatedAt: new Date().toISOString(),
        },
      };
      try {
        localStorage.setItem(DRIVERS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      enqueueDispatchDrivers(next);
      return next;
    });
  };

  const saveVehicleMappingToStorage = (
    rawPlate: string,
    rawType: string,
    rawDriverName: string,
    rawDriverPhone: string
  ) => {
    const plate = stripEdgePunctuation(rawPlate);
    if (!plate || plate.length < 2) return;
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
    const dName = stripEdgePunctuation(rawDriverName);
    const dPhone = formatPhoneWithLeadingZero(rawDriverPhone);
    const vType = rawType.trim();
    setSavedVehicles((prev) => {
      const existing = prev.find((item) => normalizeVehicleKey(item.vehicleNumber) === plateKey);
      const mapping: DispatchVehicleMapping = {
        vehicleNumber: plate,
        vehicleType: vType || existing?.vehicleType || '',
        driverName: dName || existing?.driverName || '',
        driverPhone: dPhone || existing?.driverPhone || '',
        updatedAt: new Date().toISOString(),
      };
      if (
        existing &&
        existing.vehicleNumber === mapping.vehicleNumber &&
        existing.vehicleType === mapping.vehicleType &&
        existing.driverName === mapping.driverName &&
        existing.driverPhone === mapping.driverPhone
      ) {
        return prev;
      }
      const next = [
        mapping,
        ...prev.filter((item) => normalizeVehicleKey(item.vehicleNumber) !== plateKey),
      ];
      try {
        localStorage.setItem(VEHICLES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });
  };

  const saveRepMappingToStorage = (rawName: string, rawPhone: string) => {
    const rName = stripEdgePunctuation(rawName);
    const norm = normalizeSearchText(rName);
    const rPhone = formatPhoneWithLeadingZero(rawPhone);
    if (
      !rName ||
      rName.length < 2 ||
      !norm ||
      normalizedClientsSet.has(norm) ||
      normalizedPlacesSet.has(norm) ||
      normalizedDriversRawSet.has(norm)
    ) {
      return;
    }
    const repKey = normalizeFieldPart(rName);
    recordFieldSuggestion('dispatch:rep', rName);
    setSavedReps((prev) => {
      const existing = prev[repKey];
      const mergedPhone = rPhone || existing?.repPhone || '';
      if (existing && existing.repName === rName && existing.repPhone === mergedPhone) {
        return prev;
      }
      const next: Record<string, SavedRepMapping> = {
        ...prev,
        [repKey]: {
          repName: rName,
          repPhone: mergedPhone,
          updatedAt: new Date().toISOString(),
        },
      };
      try {
        localStorage.setItem(REPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      enqueueDispatchReps(next);
      return next;
    });
  };

  const handleResetAllBlocks = () => {
    const filledBlocksCount = blocks.filter(
      (b) =>
        b.vehicleNumber.trim() ||
        b.driverName.trim() ||
        b.driverPhone.trim() ||
        b.repName.trim() ||
        b.routeFrom.trim() ||
        b.routeTo.trim()
    ).length;
    setConfirmModal({
      title: 'تأكيد إنهاء وتصفير البلوكات',
      message:
        filledBlocksCount > 0
          ? `هتصفّر ${blocks.length} بلوك تحرك سيارة (${filledBlocksCount} منها فيها بيانات مكتوبة) وترجع بلوكين فاضيين. متأكد؟`
          : `هتصفّر ${blocks.length} بلوك تحرك سيارة وترجع بلوكين فاضيين. متأكد؟`,
      confirmLabel: 'تأكيد التصفير',
      tone: 'danger',
      onConfirm: () => {
        autoFilledDriverByBlockRef.current.clear();
        setDuplicateConfirmBlockId(null);
        const fresh = createInitialTwoBlocks();
        setBlocks(fresh);
        try {
          localStorage.setItem(DISPATCH_BLOCKS_STORAGE_KEY, JSON.stringify(fresh));
        } catch {
          // Ignore storage errors
        }
        setConfirmModal(null);
        onToast('تم إنهاء المجموعة وتصفير البلوكات بنجاح.', 'info');
      },
    });
  };

  const persistDispatchData = (block: DispatchBlock, finalMessage: string): {savedNew: boolean} => {
    const vType = block.vehicleType.trim();
    const plate = block.vehicleNumber.trim();
    const dName = stripEdgePunctuation(block.driverName);
    const dPhone = formatPhoneWithLeadingZero(block.driverPhone);
    const knownPlaces = [
      ...savedRoutes.fromList,
      ...savedRoutes.toList,
      ...DEFAULT_FROM_ROUTES,
      ...DEFAULT_TO_ROUTES,
    ];
    const fromTrimRaw = stripEdgePunctuation(block.routeFrom);
    const toTrimRaw = stripEdgePunctuation(block.routeTo);
    const fromTrim = fromTrimRaw ? matchExistingCanonicalPlace(fromTrimRaw, knownPlaces) : '';
    const toTrim = toTrimRaw ? matchExistingCanonicalPlace(toTrimRaw, knownPlaces) : '';
    const isTwoWay = Boolean(fromTrim && toTrim);
    const singleDestination = fromTrim || toTrim;
    const from = isTwoWay ? fromTrim : singleDestination;
    const to = isTwoWay ? toTrim : singleDestination;
    const cleanRepName = stripEdgePunctuation(block.repName);
    const effectiveRep = cleanRepName.length > 0;
    const rName = effectiveRep ? cleanRepName : '';
    const rPhone = effectiveRep ? formatPhoneWithLeadingZero(block.repPhone) : '';

    if (dName) {
      saveDriverMappingToStorage(dName, dPhone);
    }

    if (plate) {
      saveVehicleMappingToStorage(plate, vType, dName, dPhone);
    }

    if (rName) {
      saveRepMappingToStorage(rName, rPhone);
    }

    if (isTwoWay && fromTrim) saveRoutePlaceToStorage('from', fromTrim);
    if (to) saveRoutePlaceToStorage('to', to);

    const incomingSig = buildDispatchSignature({
      vehicleType: vType,
      vehicleNumber: plate,
      routeFrom: from,
      routeTo: to,
      driverName: dName,
      driverPhone: dPhone,
      hasRep: effectiveRep,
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
      hasRep: effectiveRep,
      repName: rName,
      repPhone: rPhone,
      message: finalMessage,
      createdAt: new Date().toISOString(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 500);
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

  const validateBlockForShare = (block: DispatchBlock, indexLabel: string): boolean => {
    if (!block.driverName.trim() || !block.driverPhone.trim()) {
      onToast(`أدخل اسم السائق ورقم هاتفه في (${indexLabel}).`, 'warning');
      return false;
    }
    if (!block.vehicleNumber.trim()) {
      onToast(`أدخل رقم العربية في (${indexLabel}).`, 'warning');
      return false;
    }
    if (!block.routeFrom.trim() && !block.routeTo.trim()) {
      onToast(`أدخل الوجهة في خانة "من" أو حدد "من" و"إلى" في (${indexLabel}).`, 'warning');
      return false;
    }
    if (block.repName.trim() && !block.repPhone.trim()) {
      onToast(`أدخل رقم هاتف المندوب أو اترك خانة المندوب فارغة في (${indexLabel}).`, 'warning');
      return false;
    }
    return true;
  };

  const executeBlockSaveAndShare = async (block: DispatchBlock, indexNum: number) => {
    const indexLabel = `عربية ${indexNum}`;
    if (!validateBlockForShare(block, indexLabel)) return;

    const formattedBlock: DispatchBlock = {
      ...block,
      driverPhone: formatPhoneWithLeadingZero(block.driverPhone),
      repPhone: block.repName.trim() ? formatPhoneWithLeadingZero(block.repPhone) : '',
    };

    const finalMsg = buildBlockMessage(formattedBlock);
    const {savedNew} = persistDispatchData(formattedBlock, finalMsg);

    updateBlock(block.id, () => ({
      ...formattedBlock,
      shared: true,
      sharedAt: new Date().toISOString(),
    }));

    let copiedOk = false;
    try {
      await navigator.clipboard.writeText(finalMsg);
      copiedOk = true;
    } catch {
      copiedOk = false;
    }

    const payload: SharePayload = {
      title: `تحرك سيارة رقم ${formattedBlock.vehicleNumber.trim()}`,
      text: finalMsg,
    };

    const res = await triggerUniversalShare(payload);
    if (res === 'shared') {
      onToast(
        savedNew
          ? copiedOk
            ? `تم حفظ ونسخ ومشاركة ${indexLabel} بنجاح.`
            : `تم حفظ ومشاركة ${indexLabel} بنجاح.`
          : `تمت إعادة مشاركة ${indexLabel} ونسخ الرسالة.`,
        'success'
      );
    } else if (res === 'fallback') {
      setShareModalPayload(payload);
      onToast(
        savedNew
          ? `تم حفظ ونسخ ${indexLabel} — اختر تطبيق المحادثة للمشاركة.`
          : `تم نسخ ${indexLabel} — اختر تطبيق المحادثة للمشاركة.`,
        'info'
      );
    } else if (copiedOk) {
      onToast(`تم حفظ ${indexLabel} ونسخ الرسالة.`, 'success');
    }
  };

  const handleCardShareClick = (block: DispatchBlock, indexNum: number) => {
    const indexLabel = `عربية ${indexNum}`;
    if (!validateBlockForShare(block, indexLabel)) return;
    if (block.shared) {
      setDuplicateConfirmBlockId(block.id);
      return;
    }
    void executeBlockSaveAndShare(block, indexNum);
  };

  const openAddVehicleModalFromTop = () => {
    setEditingVehicleOriginalKey(null);
    setEditingVehicleOriginalPlate('');
    setEditingVehicleSourceBlockId(null);
    setNewVehicleType('فنطاس');
    setNewVehicleNumber('');
    setNewVehicleDriverName('');
    setNewVehicleDriverPhone('');
    setAddVehicleModalOpen(true);
  };

  const openVehicleModalFromBlock = (block: DispatchBlock) => {
    const rawPlate = block.vehicleNumber.trim();
    const key = rawPlate ? normalizeVehicleKey(rawPlate) : '';
    const matchedVeh = key
      ? linkedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === key)
      : undefined;

    setEditingVehicleOriginalKey(matchedVeh ? normalizeVehicleKey(matchedVeh.vehicleNumber) : null);
    setEditingVehicleOriginalPlate(matchedVeh?.vehicleNumber || '');
    setEditingVehicleSourceBlockId(block.id);
    setNewVehicleNumber(rawPlate || matchedVeh?.vehicleNumber || '');
    setNewVehicleType(block.vehicleType || matchedVeh?.vehicleType || 'فنطاس');
    setNewVehicleDriverName(
      stripEdgePunctuation(block.driverName) || matchedVeh?.driverName || ''
    );
    setNewVehicleDriverPhone(
      formatPhoneWithLeadingZero(block.driverPhone) || matchedVeh?.driverPhone || ''
    );
    setAddVehicleModalOpen(true);
  };

  const openEditSavedVehicleInModal = (v: DispatchVehicleMapping) => {
    setEditingVehicleOriginalKey(normalizeVehicleKey(v.vehicleNumber));
    setEditingVehicleOriginalPlate(v.vehicleNumber);
    setEditingVehicleSourceBlockId(null);
    setNewVehicleNumber(v.vehicleNumber);
    setNewVehicleType(v.vehicleType || '');
    setNewVehicleDriverName(v.driverName);
    setNewVehicleDriverPhone(formatPhoneWithLeadingZero(v.driverPhone));
    vehicleModalScrollRef.current?.scrollTo({top: 0, behavior: 'smooth'});
  };

  const closeVehicleModal = () => {
    setAddVehicleModalOpen(false);
    setEditingVehicleOriginalKey(null);
    setEditingVehicleOriginalPlate('');
    setEditingVehicleSourceBlockId(null);
    setCustomVehicleTypeInput('');
    setEditingCustomTypeOriginal(null);
    setVehicleModalSearch('');
  };

  const persistCustomVehicleTypes = (next: string[]) => {
    setCustomVehicleTypes(next);
    try {
      localStorage.setItem(VEHICLE_TYPES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    enqueueDispatchVehicleTypes(next);
  };

  const handleSaveCustomVehicleType = () => {
    const clean = customVehicleTypeInput.trim().replace(/\s+/g, ' ');
    if (!clean) {
      onToast('اكتب مسمى نوع العربية أولاً (مثل: فنطاس 35 طن).', 'warning');
      return;
    }
    if (clean === 'بدون') {
      onToast('«بدون» متاح بالفعل ضمن الخيارات الأساسية.', 'warning');
      return;
    }

    const cleanNorm = normalizeSearchText(clean);
    const defaultDuplicate = VEHICLE_TYPES.some((t) => normalizeSearchText(t) === cleanNorm);

    if (editingCustomTypeOriginal !== null) {
      const oldLabel = editingCustomTypeOriginal;
      const duplicateOther =
        defaultDuplicate ||
        customVehicleTypes.some(
          (t) => t !== oldLabel && normalizeSearchText(t) === cleanNorm
        );
      if (duplicateOther) {
        onToast('هذا المسمى موجود بالفعل ضمن أنواع العربيات.', 'warning');
        return;
      }

      const next = customVehicleTypes.map((t) => (t === oldLabel ? clean : t));
      persistCustomVehicleTypes(next);
      if (newVehicleType === oldLabel) setNewVehicleType(clean);
      setBlocks((prev) =>
        prev.map((b) => (b.vehicleType === oldLabel ? {...b, vehicleType: clean} : b))
      );
      setSavedVehicles((prev) => {
        const updated = prev.map((v) =>
          v.vehicleType === oldLabel ? {...v, vehicleType: clean} : v
        );
        try {
          localStorage.setItem(VEHICLES_STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // Ignore quota
        }
        return updated;
      });
      setEditingCustomTypeOriginal(null);
      setCustomVehicleTypeInput('');
      onToast(`تم تعديل نوع العربية إلى «${clean}».`, 'success');
      return;
    }

    const alreadyExists =
      defaultDuplicate || customVehicleTypes.some((t) => normalizeSearchText(t) === cleanNorm);
    if (alreadyExists) {
      const existingMatch =
        allVehicleTypes.find((t) => normalizeSearchText(t) === cleanNorm) || clean;
      setNewVehicleType(existingMatch);
      setCustomVehicleTypeInput('');
      onToast(`النوع «${existingMatch}» موجود بالفعل وتم اختياره.`, 'info');
      return;
    }

    const next = [...customVehicleTypes, clean];
    persistCustomVehicleTypes(next);
    setNewVehicleType(clean);
    setCustomVehicleTypeInput('');
    onToast(`تمت إضافة نوع العربية «${clean}» وحفظه.`, 'success');
  };

  const handleDeleteCustomVehicleType = (targetType: string) => {
    setConfirmModal({
      title: 'تأكيد حذف نوع العربية',
      message: `هتحذف نوع العربية «${targetType}» من الأنواع المحفوظة. متأكد؟`,
      confirmLabel: 'تأكيد الحذف',
      tone: 'danger',
      onConfirm: () => {
        const next = customVehicleTypes.filter((t) => t !== targetType);
        persistCustomVehicleTypes(next);
        if (newVehicleType === targetType) setNewVehicleType('فنطاس');
        if (editingCustomTypeOriginal === targetType) {
          setEditingCustomTypeOriginal(null);
          setCustomVehicleTypeInput('');
        }
        setConfirmModal(null);
        onToast(`تم حذف نوع العربية «${targetType}».`, 'info');
      },
    });
  };

  const handleSaveNewRegisteredVehicle = () => {
    const plate = newVehicleNumber.trim();
    const dName = stripEdgePunctuation(newVehicleDriverName);
    const dPhone = formatPhoneWithLeadingZero(newVehicleDriverPhone);
    const typedCustomType = customVehicleTypeInput.replace(/\s+/g, ' ').trim();
    let vType = newVehicleType.trim();

    if (typedCustomType) {
      const cleanNorm = normalizeSearchText(typedCustomType);
      const existingMatch = allVehicleTypes.find((t) => normalizeSearchText(t) === cleanNorm);
      if (existingMatch) {
        vType = existingMatch;
      } else if (editingCustomTypeOriginal !== null) {
        const next = customVehicleTypes.map((t) =>
          t === editingCustomTypeOriginal ? typedCustomType : t
        );
        persistCustomVehicleTypes(next);
        vType = typedCustomType;
      } else {
        const next = [...customVehicleTypes, typedCustomType];
        persistCustomVehicleTypes(next);
        vType = typedCustomType;
      }
      setNewVehicleType(vType);
      setCustomVehicleTypeInput('');
      setEditingCustomTypeOriginal(null);
    }

    if (!plate) {
      onToast('أدخل رقم العربية أولاً.', 'warning');
      return;
    }
    if (!dName || !dPhone) {
      onToast('أدخل اسم السائق ورقم تليفونه.', 'warning');
      return;
    }

    const plateKey = normalizeVehicleKey(plate);
    const oldPlateKey = editingVehicleOriginalKey;
    const oldPlateRaw = editingVehicleOriginalPlate;

    setDismissedVehicleKeys((prev) => {
      let next = prev.filter((k) => k !== plateKey);
      if (oldPlateKey && oldPlateKey !== plateKey && !next.includes(oldPlateKey)) {
        next = [oldPlateKey, ...next];
      }
      try {
        localStorage.setItem(DISMISSED_VEHICLES_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });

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
      enqueueDispatchDrivers(next);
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
      const next = [
        mapping,
        ...prev.filter((item) => {
          const itemKey = normalizeVehicleKey(item.vehicleNumber);
          return itemKey !== plateKey && (!oldPlateKey || itemKey !== oldPlateKey);
        }),
      ];
      try {
        localStorage.setItem(VEHICLES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota
      }
      return next;
    });

    if (dispatchVehiclesSupported && onSaveVehicleToSheet) {
      onSaveVehicleToSheet({
        ...mapping,
        ...(oldPlateRaw && normalizeVehicleKey(oldPlateRaw) !== plateKey
          ? {oldVehicleNumber: oldPlateRaw}
          : {}),
      });
    }

    // Reflect immediately across matching open blocks and the source block
    const targetDriverNorm = normalizeSearchText(dName);
    setBlocks((prev) =>
      prev.map((b) => {
        const bPlateKey = normalizeVehicleKey(b.vehicleNumber);
        const bDriverNorm = normalizeSearchText(b.driverName);
        const isSourceBlock = editingVehicleSourceBlockId === b.id;
        const matchesEditedPlate =
          !b.shared &&
          Boolean(
            (oldPlateKey && bPlateKey === oldPlateKey) ||
              (bPlateKey && bPlateKey === plateKey) ||
              (bDriverNorm && bDriverNorm === targetDriverNorm)
          );
        if (!isSourceBlock && !matchesEditedPlate) return b;
        autoFilledDriverByBlockRef.current.set(b.id, targetDriverNorm || null);
        return {
          ...b,
          vehicleType: vType,
          vehicleNumber: plate,
          driverName: dName,
          driverPhone: dPhone,
        };
      })
    );

    recordFieldSuggestion('dispatch:vehicle', plate);
    recordFieldSuggestion('dispatch:driver', dName);

    const wasEditing = Boolean(oldPlateKey);
    setNewVehicleNumber('');
    setNewVehicleDriverName('');
    setNewVehicleDriverPhone('');
    closeVehicleModal();
    onToast(
      wasEditing
        ? 'تم تعديل بيانات العربية والسائق وتحديث الربط التلقائي بنجاح.'
        : 'تم حفظ العربية وبيانات السائق للربط التلقائي بنجاح.',
      'success'
    );
  };

  const handleDeleteHistoryItem = (id: string) => {
    const target = mergedHistory.find((item) => item.id === id);
    const plateLabel = target?.vehicleNumber || 'غير محددة';
    const driverLabel = target?.driverName || 'سائق غير محدد';
    const dateLabel = target?.createdAt ? formatDateDMY(target.createdAt) : '';
    setConfirmModal({
      requireAdminPin: true,
      title: 'تأكيد حذف عملية تحرك سيارة',
      message: `هتحذف عملية تحرك العربية «${plateLabel}» (السائق: ${driverLabel})${
        dateLabel ? ` بتاريخ ${dateLabel}` : ''
      } من السجل. متأكد؟`,
      confirmLabel: 'تأكيد الحذف',
      tone: 'danger',
      onConfirm: () => {
        setHistory((prev) => {
          const next = prev.filter((item) => item.id !== id);
          try {
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore quota
          }
          return next;
        });
        if (
          dispatchesSupported &&
          onDeleteDispatchFromSheet &&
          serverDispatches.some((s) => s.id === id)
        ) {
          onDeleteDispatchFromSheet(id);
        }
        setConfirmModal(null);
        onToast('تم حذف العملية من السجلات.', 'info');
      },
    });
  };

  const handleRemoveSavedVehicle = (plate: string) => {
    const key = normalizeVehicleKey(plate);
    const target = linkedVehicles.find((v) => normalizeVehicleKey(v.vehicleNumber) === key);
    const vehicleDesc = `${target?.vehicleType ? `${target.vehicleType} ` : ''}${plate}`;
    const driverDesc = target?.driverName ? ` (السائق: ${target.driverName})` : '';
    setConfirmModal({
      requireAdminPin: true,
      title: 'تأكيد حذف عربية مسجلة',
      message: `هتحذف العربية «${vehicleDesc}»${driverDesc} من العربيات المسجلة للربط التلقائي. متأكد؟`,
      confirmLabel: 'تأكيد الحذف',
      tone: 'danger',
      onConfirm: () => {
        setDismissedVehicleKeys((prev) => {
          if (prev.includes(key)) return prev;
          const next = [key, ...prev];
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
        if (dispatchVehiclesSupported && onDeleteVehicleFromSheet) {
          onDeleteVehicleFromSheet(plate);
        }
        setConfirmModal(null);
        onToast('تم حذف ارتباط العربية من المحفوظات.', 'info');
      },
    });
  };

  const handleRefillFromHistory = (item: DispatchHistoryItem) => {
    const rawFrom = String(item.routeFrom || '').trim();
    const rawTo = String(item.routeTo || '').trim();
    const hasTwoRoutes = Boolean(
      rawFrom &&
        rawTo &&
        rawFrom !== '-' &&
        normalizeFieldPart(rawFrom) !== normalizeFieldPart(rawTo)
    );
    const cleanDrv = stripEdgePunctuation(item.driverName);
    const itemHasRep = Boolean(item.hasRep && (item.repName?.trim() || item.repPhone?.trim()));

    const filledBlock: DispatchBlock = {
      id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      vehicleType: item.vehicleType || 'فنطاس',
      vehicleNumber: item.vehicleNumber || '',
      routeFrom: hasTwoRoutes ? rawFrom : rawTo || rawFrom,
      routeTo: hasTwoRoutes ? rawTo : '',
      driverName: cleanDrv,
      driverPhone: formatPhoneWithLeadingZero(item.driverPhone),
      repName: itemHasRep ? stripEdgePunctuation(item.repName || '') : '',
      repPhone: itemHasRep ? formatPhoneWithLeadingZero(item.repPhone || '') : '',
      shared: false,
    };

    autoFilledDriverByBlockRef.current.set(
      filledBlock.id,
      findRegisteredDriver(cleanDrv)?.norm || null
    );

    setBlocks((prev) => {
      const emptyIdx = prev.findIndex((b) => !blockHasAnyInput(b));
      if (emptyIdx !== -1) {
        return prev.map((b, idx) => (idx === emptyIdx ? filledBlock : b));
      }
      return [filledBlock, ...prev.slice(1)];
    });

    setShowSavedOperations(false);
    window.scrollTo({top: 0, behavior: 'smooth'});
    onToast('تم تعبئة بيانات التحرك في البلوك للتعديل أو إعادة المشاركة.', 'info');
  };

  const filteredHistory = useMemo(() => {
    const q = normalizeSearchText(dispatchSearch);
    if (!q) return mergedHistory;
    const tokens = q.split(' ').filter(Boolean);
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

  const previewItems = useMemo(
    () =>
      blocks
        .map((block, idx) => ({block, indexNum: idx + 1}))
        .filter(({block}) => blockHasAnyInput(block)),
    [blocks]
  );

  const duplicateConfirmEntry = useMemo(() => {
    if (!duplicateConfirmBlockId) return null;
    const idx = blocks.findIndex((b) => b.id === duplicateConfirmBlockId);
    if (idx === -1) return null;
    return {block: blocks[idx], indexNum: idx + 1};
  }, [blocks, duplicateConfirmBlockId]);

  // Field treatment comes from the shared .app-field rule in index.css.
  const inputClass =
    'app-field w-full px-3 py-2.5 min-h-[44px] text-sm sm:text-base font-bold text-[#1E1A18] dark:text-[#F5F2F0]';

  if (showSavedOperations) {
    return (
      <div className="space-y-3">
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-teal-600/80 dark:border-teal-400/70 rounded-3xl p-3 sm:p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                <History className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  السجلات (
                  {dispatchSearch.trim()
                    ? `${filteredHistory.length} من ${mergedHistory.length}`
                    : mergedHistory.length}
                  )
                </h1>
                <p className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                  ابحث بكلمة أو أكثر بأي ترتيب عبر السائق والوجهة ورقم العربية
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowSavedOperations(false);
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="px-4 py-2 min-h-[42px] text-xs sm:text-sm font-extrabold rounded-xl bg-[#6b102e] hover:bg-[#881337] text-white inline-flex items-center gap-1.5 shadow-xs"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>العودة للبلوكات</span>
            </button>
          </div>

          {mergedHistory.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-[#4F4742] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
              <input
                type="search"
                value={dispatchSearch}
                onChange={(e) => setDispatchSearch(e.target.value)}
                placeholder="ابحث بكلمة أو كلمتين أو أكثر (مثل: حاتم المنصورة)..."
                className="w-full ps-10 pe-10 py-2.5 min-h-[44px] text-sm font-semibold bg-white dark:bg-[#161214] border-2 border-teal-500/60 dark:border-teal-600 rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-teal-600"
              />
              {dispatchSearch.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setDispatchSearch('')}
                  aria-label="مسح البحث"
                  className="absolute top-1/2 -translate-y-1/2 end-1 w-11 h-11 rounded-xl text-[#4F4742] hover:text-[#1E1A18] dark:hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {mergedHistory.length === 0 ? (
            <div className="py-8 px-4 text-center bg-white dark:bg-[#161214] rounded-2xl border border-[#DDD4CA] dark:border-[#3A3035] space-y-2.5">
              <p className="text-sm font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                لا توجد حركات مسجلة في السجلات بعد.
              </p>
              <button
                type="button"
                onClick={() => setShowSavedOperations(false)}
                className="px-4 py-2.5 min-h-[42px] text-xs font-extrabold rounded-xl bg-[#6b102e] text-white"
              >
                تسجيل تحرك جديد
              </button>
            </div>
          ) : filteredHistory.length === 0 ? (
            <p className="py-6 text-center text-xs sm:text-sm font-bold text-[#4A433E] dark:text-[#D0C7BF] bg-white dark:bg-[#161214] rounded-2xl border border-[#DDD4CA] dark:border-[#3A3035]">
              لا توجد سجلات مطابقة لبحثك.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredHistory.map((item) => (
                <article
                  key={item.id}
                  className="p-3 rounded-2xl border border-teal-600/60 dark:border-teal-400/50 bg-white dark:bg-[#161214] flex flex-col justify-between gap-2.5 shadow-2xs"
                >
                  <pre className="text-xs sm:text-sm font-sans whitespace-pre-wrap leading-relaxed text-[#1E1A18] dark:text-[#F5F2F0]">
                    {item.message}
                  </pre>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFEAE3] dark:border-[#2C2428]">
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
                      className="px-3.5 py-2 text-xs font-extrabold rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>نشر الآن</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRefillFromHistory(item)}
                        className="px-3.5 py-2 text-xs font-extrabold rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] hover:border-[#6b102e]/50 min-h-[40px]"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHistoryItem(item.id)}
                        aria-label="حذف العملية"
                        className="p-2 min-h-[40px] min-w-[40px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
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

        <ConfirmModal
          config={confirmModal}
          onClose={() => setConfirmModal(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ScreenBanner spec={SCREEN_BANNERS.dispatch} />

      {/* Main Multi-Block Dispatch Container */}
      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 sm:p-4 border-b border-[#EFEAE3] dark:border-[#2C2428]">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={openAddVehicleModalFromTop}
              className="btn-secondary-app px-3 text-[13px] sm:text-[14px]"
            >
              <Truck className="w-4 h-4 shrink-0" />
              <span>تسجيل عربية جديدة</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowSavedOperations(true);
                window.scrollTo({top: 0, behavior: 'smooth'});
              }}
              className="btn-secondary-app px-3 text-[13px] sm:text-[14px]"
            >
              <History className="w-4 h-4 shrink-0" />
              <span>السجلات ({mergedHistory.length})</span>
            </button>

            <button
              type="button"
              onClick={handleResetAllBlocks}
              className="btn-secondary-danger px-3 text-[13px] sm:text-[14px]"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>إنهاء وتصفير البلوكات</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => e.preventDefault()}
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          className="p-3 sm:p-4 space-y-3 sm:space-y-4 bg-[#EDF2F7] dark:bg-[#0D0A0B]"
        >
          {/* Multi-Block Vehicle Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {blocks.map((block, idx) => {
              const indexNum = idx + 1;
              const isTwoWay = Boolean(block.routeFrom.trim() && block.routeTo.trim());
              const isRegisteredPlate = Boolean(
                block.vehicleNumber.trim() &&
                  linkedVehicles.some(
                    (v) =>
                      normalizeVehicleKey(v.vehicleNumber) ===
                      normalizeVehicleKey(block.vehicleNumber)
                  )
              );

              return (
                <div
                  key={block.id}
                  className={`p-3 sm:p-4 rounded-2xl field-card border-2 space-y-2.5 shadow-2xs transition-colors ${
                    block.shared
                      ? 'border-emerald-600/80 dark:border-emerald-500/70'
                      : 'border-[#881337]/75 dark:border-rose-500/70'
                  }`}
                >
                  {/* Block Header + Inline Edit/Delete Icons beside name + Vehicle Type Switch */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFEAE3] dark:border-[#2C2428]">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#EEF1F6]">
                        عربية {indexNum}
                      </span>
                      <button
                        type="button"
                        data-instant-tap="true"
                        onClick={() => openVehicleModalFromBlock(block)}
                        aria-label={isRegisteredPlate ? 'تعديل العربية' : 'حفظ / إضافة عربية'}
                        title={
                          isRegisteredPlate
                            ? 'تعديل بيانات العربية الحالية والسائق'
                            : 'إضافة أو حفظ عربية جديدة للربط التلقائي'
                        }
                        className="btn-icon-ghost"
                      >
                        {isRegisteredPlate ? (
                          <Pencil className="w-4 h-4 shrink-0" />
                        ) : (
                          <Plus className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                      {blocks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBlock(block.id)}
                          aria-label={`إزالة عربية ${indexNum}`}
                          title={`إزالة عربية ${indexNum}`}
                          className="btn-icon-ghost-danger"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                        </button>
                      )}
                      {block.shared && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-[#A7EAE3] ms-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>تم المشاركة</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      {allVehicleTypes.map((t) => {
                        const selected = block.vehicleType === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => updateBlock(block.id, (b) => ({...b, vehicleType: t}))}
                            className={vehicleTypeChipClass(selected)}
                          >
                            {selected && <Check className="w-3 h-3 shrink-0" />}
                            <span>{t}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => updateBlock(block.id, (b) => ({...b, vehicleType: ''}))}
                        className={vehicleTypeChipClass(block.vehicleType === '')}
                      >
                        {block.vehicleType === '' && <Check className="w-3 h-3 shrink-0" />}
                        <span>بدون</span>
                      </button>
                    </div>
                  </div>

                  {/* Driver Name & Driver Phone */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1 min-w-0">
                      <label
                        htmlFor={`blockDriver_${block.id}`}
                        className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                      >
                        السائق *
                      </label>
                      <DispatchAutocompleteInput
                        id={`blockDriver_${block.id}`}
                        value={block.driverName}
                        onChangeValue={(val) => handleBlockDriverNameChange(block.id, val, true)}
                        onSelectOption={(val) => handleBlockDriverSelect(block.id, val)}
                        onBlurValue={() => {
                          if (block.driverPhone.trim()) {
                            saveDriverMappingToStorage(block.driverName, block.driverPhone);
                            if (block.vehicleNumber.trim()) {
                              saveVehicleMappingToStorage(
                                block.vehicleNumber,
                                block.vehicleType,
                                block.driverName,
                                block.driverPhone
                              );
                            }
                          }
                        }}
                        options={driverAutocompleteOptions}
                        onRemoveOption={handleRemoveSuggestion('dispatch:driver')}
                        stackedLayout
                        placeholder="ابدأ بكتابة اسم السائق..."
                        className={`${inputClass} px-2.5 text-xs sm:text-sm pe-8 min-w-0`}
                      />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <label
                        htmlFor={`blockDriverPhone_${block.id}`}
                        className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                      >
                        رقم التليفون *
                      </label>
                      <div className="relative">
                        <Phone className="w-3.5 h-3.5 text-[#4F4742] absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                        <input
                          id={`blockDriverPhone_${block.id}`}
                          type="tel"
                          inputMode="numeric"
                          dir="ltr"
                          value={block.driverPhone}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({...b, driverPhone: e.target.value}))
                          }
                          onBlur={() => {
                            const formatted = formatPhoneWithLeadingZero(block.driverPhone);
                            updateBlock(block.id, (b) => ({
                              ...b,
                              driverPhone: formatted,
                            }));
                            saveDriverMappingToStorage(block.driverName, formatted);
                            if (block.vehicleNumber.trim()) {
                              saveVehicleMappingToStorage(
                                block.vehicleNumber,
                                block.vehicleType,
                                block.driverName,
                                formatted
                              );
                            }
                          }}
                          placeholder="01000000000"
                          className={`${inputClass} px-2.5 ps-8 text-xs sm:text-sm text-start font-mono-tabular min-w-0`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Vehicle Number */}
                  <div className="space-y-1">
                    <label
                      htmlFor={`blockVehicle_${block.id}`}
                      className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                    >
                      رقم العربية *
                    </label>
                    <DispatchAutocompleteInput
                      id={`blockVehicle_${block.id}`}
                      value={block.vehicleNumber}
                      onChangeValue={(val) => handleBlockVehicleNumberChange(block.id, val)}
                      onSelectOption={(val) => handleBlockVehicleNumberChange(block.id, val)}
                      onBlurValue={() => {
                        saveVehicleMappingToStorage(
                          block.vehicleNumber,
                          block.vehicleType,
                          block.driverName,
                          block.driverPhone
                        );
                      }}
                      options={vehicleAutocompleteOptions}
                      onRemoveOption={handleRemoveSuggestion('dispatch:vehicle')}
                      placeholder="يُملأ تلقائياً مع السائق أو أدخله يدوياً..."
                      className={`${inputClass} px-2.5 text-xs sm:text-sm pe-8`}
                    />
                  </div>

                  {/* Route From & To */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                        خط السير
                      </span>
                      <span className="text-xs font-extrabold text-sky-700 dark:text-sky-300">
                        {isTwoWay ? 'وجهتين (من ← إلى)' : 'وجهة واحدة (اترك "إلى" فارغة)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1 min-w-0">
                        <label
                          htmlFor={`blockFrom_${block.id}`}
                          className="flex items-center gap-1 text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-300 shrink-0" />
                          <span className="truncate">من *</span>
                        </label>
                        <DispatchAutocompleteInput
                          id={`blockFrom_${block.id}`}
                          value={block.routeFrom}
                          onChangeValue={(val) =>
                            updateBlock(block.id, (b) => ({...b, routeFrom: val}))
                          }
                          onBlurValue={() => saveRoutePlaceToStorage('from', block.routeFrom)}
                          options={fromAutocompleteOptions}
                          onRemoveOption={handleRemoveSuggestion('dispatch:from')}
                          placeholder="مثال: الأشراف أو المنصورة"
                          className={`${inputClass} px-2.5 text-xs sm:text-sm pe-8 min-w-0`}
                        />
                      </div>

                      <div className="space-y-1 min-w-0">
                        <label
                          htmlFor={`blockTo_${block.id}`}
                          className="flex items-center gap-1 text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                        >
                          <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">إلى (اختياري)</span>
                        </label>
                        <DispatchAutocompleteInput
                          id={`blockTo_${block.id}`}
                          value={block.routeTo}
                          onChangeValue={(val) =>
                            updateBlock(block.id, (b) => ({...b, routeTo: val}))
                          }
                          onBlurValue={() => saveRoutePlaceToStorage('to', block.routeTo)}
                          options={toAutocompleteOptions}
                          onRemoveOption={handleRemoveSuggestion('dispatch:to')}
                          placeholder="اتركها فارغة لوجهة واحدة"
                          className={`${inputClass} px-2.5 text-xs sm:text-sm pe-8 min-w-0`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Optional Rep & Rep Phone */}
                  <div className="pt-1 space-y-1.5 border-t border-[#EFEAE3] dark:border-[#2C2428]">
                    <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF] inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>المندوب (اختياري — اتركه فارغاً للسائق فقط)</span>
                    </span>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1 min-w-0">
                        <label
                          htmlFor={`blockRep_${block.id}`}
                          className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                        >
                          المندوب
                        </label>
                        <DispatchAutocompleteInput
                          id={`blockRep_${block.id}`}
                          value={block.repName}
                          onChangeValue={(val) => handleBlockRepNameChange(block.id, val, true)}
                          onSelectOption={(val) => handleBlockRepSelect(block.id, val)}
                          onBlurValue={() => {
                            if (block.repPhone.trim()) {
                              saveRepMappingToStorage(block.repName, block.repPhone);
                            }
                          }}
                          options={repAutocompleteOptions}
                          onRemoveOption={handleRemoveSuggestion('dispatch:rep')}
                          stackedLayout
                          placeholder="اختياري..."
                          className={`${inputClass} px-2.5 text-xs sm:text-sm pe-8 min-w-0`}
                        />
                      </div>

                      <div className="space-y-1 min-w-0">
                        <label
                          htmlFor={`blockRepPhone_${block.id}`}
                          className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
                        >
                          هاتف المندوب
                        </label>
                        <div className="relative">
                          <Phone className="w-3.5 h-3.5 text-[#4F4742] absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                          <input
                            id={`blockRepPhone_${block.id}`}
                            type="tel"
                            inputMode="numeric"
                            dir="ltr"
                            value={block.repPhone}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({...b, repPhone: e.target.value}))
                            }
                            onBlur={() => {
                              const formatted = formatPhoneWithLeadingZero(block.repPhone);
                              updateBlock(block.id, (b) => ({
                                ...b,
                                repPhone: formatted,
                              }));
                              saveRepMappingToStorage(block.repName, formatted);
                            }}
                            placeholder="01200000000"
                            className={`${inputClass} px-2.5 ps-8 text-xs sm:text-sm text-start font-mono-tabular min-w-0`}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add-another control: right after the last block, above the preview cards. */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleAddBlock}
              className="btn-secondary-app px-5"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>إضافة بلوك ({blocks.length + 1})</span>
            </button>

            <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
              عدد البلوكات الحالية: {blocks.length}
            </span>
          </div>
        </form>
      </section>

      {/* Independent Preview Cards Section */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            بطاقات المعاينة والمشاركة المستقلة ({previewItems.length})
          </h2>
          {previewItems.some(({block}) => block.shared) && (
            <button
              type="button"
              onClick={handleResetAllBlocks}
              className="btn-ghost-danger"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>إنهاء وتصفير البلوكات</span>
            </button>
          )}
        </div>

        {previewItems.length === 0 ? (
          <div className="p-4 text-center rounded-2xl bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] text-xs sm:text-sm font-bold text-[#4A433E] dark:text-[#D0C7BF]">
            أدخل بيانات أي عربية في البلوكات أعلاه لتظهر بطاقة المعاينة المستقلة وزر «حفظ ومشاركة» هنا.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {previewItems.map(({block, indexNum}) => {
              const msg = buildBlockMessage(block);
              const hasRep = block.repName.trim().length > 0;
              return (
                <article
                  key={`preview_${block.id}`}
                  className={`p-3.5 sm:p-4 rounded-2xl bg-gradient-to-l from-[#2B0713] to-[#4A0D20] text-white space-y-2.5 shadow-sm border-2 ${
                    block.shared
                      ? 'border-emerald-400'
                      : 'border-[#6b102e]/40 dark:border-amber-400/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs sm:text-sm font-extrabold text-amber-300 truncate">
                        بطاقة عربية {indexNum}
                        {block.vehicleNumber.trim() ? ` · ${block.vehicleNumber.trim()}` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {block.shared ? (
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-300">
                          <Check className="w-4 h-4 shrink-0" />
                          <span>تم المشاركة</span>
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-white/75">
                          {hasRep ? 'سائق + مندوب' : 'سائق فقط'}
                        </span>
                      )}
                    </div>
                  </div>

                  <pre className="p-3 rounded-xl bg-black/25 border border-white/10 text-xs sm:text-sm font-sans whitespace-pre-wrap leading-relaxed text-white">
                    {msg}
                  </pre>

                  <button
                    type="button"
                    data-instant-tap="true"
                    onClick={() => handleCardShareClick(block, indexNum)}
                    className={
                      block.shared
                        ? 'btn-secondary-app w-full !border-white/70 !text-white'
                        : // Same green as a selected vehicle-type chip, on the card's dark panel.
                          'w-full min-h-[52px] rounded-[14px] px-5 inline-flex items-center justify-center gap-2 text-[17px] font-extrabold leading-tight text-white bg-[#0F766E] border-[1.5px] border-[#0F766E] shadow-[0_4px_12px_rgba(15,118,110,0.28)] hover:bg-[#0d6b64] hover:border-[#0d6b64] dark:bg-teal-600 dark:border-teal-400 dark:hover:bg-teal-500 dark:hover:border-teal-300 transition-colors'
                    }
                  >
                    {block.shared ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        <span>تم المشاركة · حفظ ومشاركة مرة أخرى</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span>حفظ ومشاركة</span>
                      </>
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Duplicate Share Confirmation Modal */}
      {duplicateConfirmEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#181215] border-2 border-amber-500 p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  تنبيه: تمت مشاركة هذه البطاقة مسبقاً
                </h3>
                <p className="text-xs sm:text-sm font-semibold text-[#3E3834] dark:text-[#DBD2CA] leading-relaxed">
                  تم حفظ ومشاركة «عربية {duplicateConfirmEntry.indexNum}» (
                  {duplicateConfirmEntry.block.vehicleNumber.trim() || 'بدون رقم'}) بالفعل لتجنب
                  التكرار. هل تريد إعادة المشاركة مرة أخرى؟
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDuplicateConfirmBlockId(null)}
                className="btn-secondary-app px-5"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = duplicateConfirmEntry;
                  setDuplicateConfirmBlockId(null);
                  void executeBlockSaveAndShare(target.block, target.indexNum);
                }}
                className="btn-primary-app px-5"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>نعم، إعادة المشاركة</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Vehicle Modal ("إضافة عربية") */}
      {addVehicleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div
            ref={vehicleModalScrollRef}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-[#181215] border-2 border-indigo-600 dark:border-indigo-400 p-4 sm:p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFEAE3] dark:border-[#2C2428]">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                    {editingVehicleOriginalKey
                      ? 'تعديل بيانات العربية والسائق'
                      : editingVehicleSourceBlockId
                        ? 'إضافة عربية وربطها بسائق'
                        : 'تسجيل عربية جديدة وربطها بسائق'}
                  </h3>
                  <p className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                    تُحفظ للربط التلقائي عند كتابة اسم السائق أو رقم العربية
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeVehicleModal}
                aria-label="إغلاق"
                className="p-2 min-h-[40px] min-w-[40px] rounded-xl text-[#4A433E] hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {allVehicleTypes.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNewVehicleType(t)}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-extrabold rounded-lg border transition-colors ${
                        newVehicleType === t
                          ? 'bg-indigo-700 text-white border-indigo-700'
                          : 'bg-white dark:bg-[#141012] border-[#DDD4CA] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setNewVehicleType('')}
                    className={`px-3 py-1.5 min-h-[36px] text-xs font-extrabold rounded-lg border transition-colors ${
                      newVehicleType === ''
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-white dark:bg-[#141012] border-[#DDD4CA] dark:border-[#3A3035] text-[#4A433E] dark:text-[#D0C7BF]'
                    }`}
                  >
                    بدون
                  </button>
                </div>

                {/* Add / Edit Custom Vehicle Types */}
                <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#30262A] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
                      {editingCustomTypeOriginal !== null
                        ? `تعديل مسمى النوع: ${editingCustomTypeOriginal}`
                        : 'إضافة مسمى نوع عربية جديد (مثل: فنطاس 35 طن، فنطاس 50 طن)'}
                    </span>
                    {editingCustomTypeOriginal !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCustomTypeOriginal(null);
                          setCustomVehicleTypeInput('');
                        }}
                        className="text-xs font-extrabold text-[#6b102e] dark:text-amber-300 hover:underline"
                      >
                        إلغاء التعديل
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={customVehicleTypeInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomVehicleTypeInput(val);
                      if (val.trim()) {
                        setNewVehicleType(val.trim());
                      }
                    }}
                    onBlur={() => {
                      if (customVehicleTypeInput.trim()) {
                        handleSaveCustomVehicleType();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveCustomVehicleType();
                      }
                    }}
                    placeholder="اكتب نوع عربية جديد يُحفظ تلقائيًا (مثال: فنطاس 35 طن)"
                    className="w-full min-w-0 px-3 py-2 min-h-[38px] text-xs font-bold bg-white dark:bg-[#181215] border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-indigo-600"
                  />

                  {customVehicleTypes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {customVehicleTypes.map((ct) => (
                        <div
                          key={ct}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#181215] border border-indigo-400/50 text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                        >
                          <button
                            type="button"
                            onClick={() => setNewVehicleType(ct)}
                            className="hover:text-indigo-700 dark:hover:text-amber-300"
                          >
                            {ct}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCustomTypeOriginal(ct);
                              setCustomVehicleTypeInput(ct);
                            }}
                            aria-label={`تعديل ${ct}`}
                            title={`تعديل ${ct}`}
                            className="p-0.5 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomVehicleType(ct)}
                            aria-label={`حذف ${ct}`}
                            title={`حذف ${ct}`}
                            className="p-0.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="addVehPlateInput"
                  className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                >
                  رقم العربية *
                </label>
                <input
                  id="addVehPlateInput"
                  type="text"
                  value={newVehicleNumber}
                  onChange={(e) => setNewVehicleNumber(e.target.value)}
                  placeholder="مثال: ر.ل.ا 3294"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="addVehDriverInput"
                    className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                  >
                    اسم السائق *
                  </label>
                  <input
                    id="addVehDriverInput"
                    type="text"
                    value={newVehicleDriverName}
                    onChange={(e) => setNewVehicleDriverName(e.target.value)}
                    placeholder="مثال: محمد حاتم"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="addVehPhoneInput"
                    className="block text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]"
                  >
                    رقم تليفون السائق *
                  </label>
                  <input
                    id="addVehPhoneInput"
                    type="tel"
                    inputMode="numeric"
                    dir="ltr"
                    value={newVehicleDriverPhone}
                    onChange={(e) => setNewVehicleDriverPhone(e.target.value)}
                    onBlur={() =>
                      setNewVehicleDriverPhone((prev) => formatPhoneWithLeadingZero(prev))
                    }
                    placeholder="01000000000"
                    className={`${inputClass} text-start font-mono-tabular`}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeVehicleModal}
                  className="btn-secondary-app px-5"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  data-instant-tap="true"
                  onClick={handleSaveNewRegisteredVehicle}
                  className="btn-primary-app px-5"
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    {editingVehicleOriginalKey ? 'حفظ التعديلات' : 'حفظ العربية والسائق'}
                  </span>
                </button>
              </div>
            </div>

            {linkedVehicles.length > 0 && (
              <div className="pt-3 border-t border-[#EFEAE3] dark:border-[#2C2428] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
                    العربيات المسجلة للربط التلقائي (
                    {vehicleModalSearch.trim()
                      ? `${filteredLinkedVehicles.length} من ${linkedVehicles.length}`
                      : linkedVehicles.length}
                    )
                  </h4>
                </div>

                {linkedVehicles.length > 4 && (
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#4F4742] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                    <input
                      type="search"
                      value={vehicleModalSearch}
                      onChange={(e) => setVehicleModalSearch(e.target.value)}
                      placeholder="ابحث برقم العربية أو اسم السائق أو التليفون..."
                      className="w-full ps-9 pe-9 py-2 min-h-[40px] text-xs font-bold bg-[#FAF8F5] dark:bg-[#141012] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl text-[#1E1A18] dark:text-[#F5F2F0] focus:outline-none focus:border-indigo-600"
                    />
                    {vehicleModalSearch.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => setVehicleModalSearch('')}
                        aria-label="مسح البحث"
                        className="absolute top-1/2 -translate-y-1/2 end-1 w-11 h-11 rounded-xl text-[#4F4742] hover:text-[#1E1A18] dark:hover:text-white flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {filteredLinkedVehicles.length === 0 ? (
                  <p className="py-4 text-center text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF] bg-[#FAF8F5] dark:bg-[#141012] rounded-xl border border-[#DDD4CA] dark:border-[#3A3035]">
                    لا توجد عربيات مطابقة للبحث.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[44vh] overflow-y-auto pe-0.5">
                    {filteredLinkedVehicles.map((v) => {
                      const isEditingThis =
                        editingVehicleOriginalKey !== null &&
                        normalizeVehicleKey(v.vehicleNumber) === editingVehicleOriginalKey;
                      return (
                        <div
                          key={normalizeVehicleKey(v.vehicleNumber)}
                          className={`p-2 rounded-xl border flex items-center justify-between gap-1.5 transition-colors ${
                            isEditingThis
                              ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/30'
                              : 'border-[#DDD4CA] dark:border-[#3A3035] bg-[#FAF8F5] dark:bg-[#141012]'
                          }`}
                        >
                          <div className="min-w-0">
                            <strong className="block text-xs font-extrabold text-[#6b102e] dark:text-amber-300 truncate">
                              {v.vehicleType ? `${v.vehicleType} ` : ''}
                              {v.vehicleNumber}
                            </strong>
                            <span className="block text-xs font-semibold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                              {v.driverName || 'سائق غير محدد'}
                              {v.driverPhone ? (
                                <>
                                  {' · '}
                                  <span className="font-mono-tabular">{v.driverPhone}</span>
                                </>
                              ) : null}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditSavedVehicleInModal(v)}
                              aria-label={`تعديل ${v.vehicleNumber}`}
                              title="تعديل"
                              className="p-1.5 min-h-[36px] min-w-[36px] text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 rounded-lg inline-flex items-center justify-center"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveSavedVehicle(v.vehicleNumber)}
                              aria-label={`حذف ${v.vehicleNumber}`}
                              title="حذف"
                              className="p-1.5 min-h-[36px] min-w-[36px] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ShareAppModal
        payload={shareModalPayload}
        onClose={() => setShareModalPayload(null)}
        onToast={onToast}
      />

      <ConfirmModal
        config={confirmModal}
        onClose={() => setConfirmModal(null)}
      />
    </div>
  );
}
