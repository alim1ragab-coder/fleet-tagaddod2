import {Account, DispatchVehicleMapping} from '../types';
import {matchExistingCanonicalPlace, normalizeArabicText} from './arabicNormalize';
import {enqueueVoiceMovement, enqueueVoiceMovementDeleted} from './deviceState';

export const VOICE_MOVEMENTS_STORAGE_KEY = 'tagaddod_dispatch_voice_movements_v1';
const MAX_STORED_MOVEMENTS = 300;
const MAX_VEHICLES_PER_MOVEMENT = 4;

export interface VoiceVehicleLine {
  text: string;
  quantity?: number;
  unit?: string;
  quantityText?: string;
}

export interface VoiceMovement {
  id: string;
  day: string;
  repName: string;
  repPhone?: string;
  vehicles: VoiceVehicleLine[];
  destination?: string;
  client?: string;
  departedAt?: string;
  returnedAt?: string;
  status: 'open' | 'closed';
  collapsed: boolean;
  createdAt: string;
  updatedAt: string;
  sourceSentence?: string;
}

export interface VoiceRepEntry {
  repName: string;
  repPhone?: string;
}

export interface ParseVoiceContext {
  accounts: Account[];
  vehicleTypes: string[];
  savedVehicles: DispatchVehicleMapping[];
  savedReps: Record<string, VoiceRepEntry>;
  savedClients: string[];
  savedPlaces: string[];
  now?: Date;
}

export interface ParsedVoiceSegment {
  intent: 'depart' | 'return';
  hasExplicitVerb: boolean;
  repName: string;
  repPhone?: string;
  vehicles: VoiceVehicleLine[];
  destination?: string;
  client?: string;
  time?: string;
  rawText: string;
}

export interface ParsedVoiceResult {
  intent: 'depart' | 'return' | 'both';
  depart?: ParsedVoiceSegment;
  ret?: ParsedVoiceSegment;
  primary: ParsedVoiceSegment;
  sourceSentence: string;
}

export interface TodaySummary {
  total: number;
  open: number;
  closed: number;
  totalTons: number;
  otherUnits: Array<{unit: string; total: number}>;
}

export function getLocalDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalTimeHHMM(date: Date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function sanitizeTimeString(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const match = clean.match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return '';
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return '';
  }
  if (h === 0 && m === 0) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12Ar(raw?: string): string {
  const clean = String(raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();
  if (!clean) return '';
  const match = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return clean;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return clean;
  }
  const period = h < 12 ? 'ص' : 'م';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const toArDigits = (s: string) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  return `${toArDigits(`${h12}:${String(m).padStart(2, '0')}`)} ${period}`;
}

export function formatQuantityDisplay(quantity?: number, unit?: string): string {
  if (quantity === undefined || quantity === null || !Number.isFinite(quantity)) {
    return '';
  }
  const rounded = Math.round((quantity + Number.EPSILON) * 1000) / 1000;
  const cleanUnit = (unit || 'طن').trim() || 'طن';
  return `${rounded} ${cleanUnit}`;
}

export function loadVoiceMovements(): VoiceMovement[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VOICE_MOVEMENTS_STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const out: VoiceMovement[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim();
      const day = String(item.day || '').trim();
      if (!id || !day) continue;
      const vehicles: VoiceVehicleLine[] = Array.isArray(item.vehicles)
        ? item.vehicles
            .filter((v: unknown) => v && typeof v === 'object')
            .slice(0, MAX_VEHICLES_PER_MOVEMENT)
            .map((v: any) => {
              const directText = typeof v.text === 'string' ? v.text.trim() : '';
              const legacyParts = [v.type, v.driverName, v.plate]
                .map((part) => (part ? String(part).trim() : ''))
                .filter(Boolean);
              const text = directText || legacyParts.join(' ');
              const quantity =
                typeof v.quantity === 'number' && Number.isFinite(v.quantity)
                  ? v.quantity
                  : undefined;
              const unit = v.unit ? String(v.unit).trim() : undefined;
              const quantityText = v.quantityText
                ? String(v.quantityText).trim()
                : quantity !== undefined
                ? formatQuantityDisplay(quantity, unit)
                : undefined;
              return {
                text,
                quantity,
                unit,
                quantityText,
              };
            })
        : [];
      out.push({
        id,
        day,
        repName: String(item.repName || '').trim(),
        repPhone: item.repPhone ? String(item.repPhone).trim() : undefined,
        vehicles,
        destination: item.destination ? String(item.destination).trim() : undefined,
        client: item.client ? String(item.client).trim() : undefined,
        departedAt: sanitizeTimeString(item.departedAt) || undefined,
        returnedAt: item.returnedAt ? String(item.returnedAt).trim() : undefined,
        status: item.status === 'closed' ? 'closed' : 'open',
        collapsed: Boolean(item.collapsed),
        createdAt: String(item.createdAt || new Date().toISOString()),
        updatedAt: String(item.updatedAt || item.createdAt || new Date().toISOString()),
        sourceSentence: item.sourceSentence ? String(item.sourceSentence) : undefined,
      });
    }
    return out.slice(0, MAX_STORED_MOVEMENTS);
  } catch {
    return [];
  }
}

export function saveVoiceMovements(list: VoiceMovement[]): void {
  try {
    const trimmed = list.slice(0, MAX_STORED_MOVEMENTS);
    let prevById = new Map<string, string>();
    try {
      const prevRaw = JSON.parse(localStorage.getItem(VOICE_MOVEMENTS_STORAGE_KEY) || '[]');
      if (Array.isArray(prevRaw)) {
        for (const item of prevRaw) {
          if (item && typeof item === 'object' && typeof item.id === 'string' && item.id.trim()) {
            prevById.set(item.id.trim(), JSON.stringify(item));
          }
        }
      }
    } catch {
      prevById = new Map();
    }

    localStorage.setItem(VOICE_MOVEMENTS_STORAGE_KEY, JSON.stringify(trimmed));

    const nextIds = new Set<string>();
    for (const item of trimmed) {
      const id = String(item?.id || '').trim();
      if (!id) continue;
      nextIds.add(id);
      const serialized = JSON.stringify(item);
      if (prevById.get(id) !== serialized) {
        enqueueVoiceMovement(item);
      }
    }
    for (const oldId of prevById.keys()) {
      if (!nextIds.has(oldId)) {
        enqueueVoiceMovementDeleted(oldId);
      }
    }
  } catch {
    // تجاهل امتلاء مساحة التخزين المحلية
  }
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

// تحويل الأرقام العربية والفارسية والفواصل العشرية وتوحيد الحروف الأساسية
function prepareSpokenText(raw: string): string {
  return String(raw || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[،,;؛:]+/g, (m) => (m.includes(':') ? ':' : ' ، '))
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDisplayToken(raw: string): string {
  return String(raw || '')
    .replace(/^[،,.\-–—:;!?()]+|[،,.\-–—:;!?()]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normWord(raw: string): string {
  return normalizeArabicText(cleanDisplayToken(raw));
}

const DEPART_VERBS = [
  'اتحركوا',
  'تحركوا',
  'اتحرك',
  'تحرك',
  'طلعوا',
  'طلع',
  'خرجوا',
  'خرج',
  'مشوا',
  'مشي',
  'راحوا',
  'راح',
  'سافروا',
  'سافر',
  'انطلقوا',
  'انطلق',
];

const RETURN_VERBS = [
  'رجعوا',
  'رجع',
  'عادوا',
  'عاد',
  'وصلوا',
  'وصل',
  'خلصوا',
  'خلص',
  'قفلوا',
  'قفل',
];

const QUANTITY_VERBS = [
  'جابوا',
  'جاب',
  'نزلوا',
  'نزل',
  'حملوا',
  'حمل',
  'وصلوا',
  'وصل',
  'سلموا',
  'سلم',
  'معاه',
  'معاهم',
  'محمل',
  'شايل',
];

const NUMBER_WORDS: Record<string, number> = {
  واحد: 1,
  واحده: 1,
  اتنين: 2,
  اثنين: 2,
  تنين: 2,
  تلاته: 3,
  ثلاثه: 3,
  اربعه: 4,
  خمسه: 5,
  سته: 6,
  سبعه: 7,
  تمانيه: 8,
  ثمانيه: 8,
  تسعه: 9,
  عشره: 10,
  حداشر: 11,
  احداشر: 11,
  اتناشر: 12,
  اثناشر: 12,
};

const KNOWN_UNITS: Array<{match: string; canonical: string}> = [
  {match: 'طنات', canonical: 'طن'},
  {match: 'طنان', canonical: 'طن'},
  {match: 'طن', canonical: 'طن'},
  {match: 'اطنان', canonical: 'طن'},
  {match: 'كجم', canonical: 'كجم'},
  {match: 'كيلوجرام', canonical: 'كجم'},
  {match: 'كيلو', canonical: 'كيلو'},
  {match: 'شيكاره', canonical: 'شيكارة'},
  {match: 'شكاره', canonical: 'شيكارة'},
  {match: 'شكاير', canonical: 'شيكارة'},
  {match: 'شيكارات', canonical: 'شيكارة'},
  {match: 'جركن', canonical: 'جركن'},
  {match: 'جراكن', canonical: 'جركن'},
  {match: 'برميل', canonical: 'برميل'},
  {match: 'براميل', canonical: 'برميل'},
  {match: 'تنك', canonical: 'تنك'},
  {match: 'لتر', canonical: 'لتر'},
  {match: 'عبوه', canonical: 'عبوة'},
  {match: 'كرتونه', canonical: 'كرتونة'},
];

const COMPOUND_NAME_PREFIXES = new Set(['عبد', 'ابو', 'ام', 'بن', 'ابن', 'ال', 'علي', 'نور', 'سيف', 'عز']);

function stripLeadingConnectors(word: string): string {
  let w = normWord(word);
  if (w.startsWith('وبعدين')) return w;
  if (w.startsWith('و') && w.length > 2) {
    w = w.slice(1);
  }
  return w;
}

function matchVerbInList(token: string, verbs: string[]): string | null {
  const n = normWord(token);
  if (!n) return null;
  if (verbs.includes(n)) return n;
  const noWaw = stripLeadingConnectors(token);
  if (verbs.includes(noWaw)) return noWaw;
  return null;
}

// فحص هل كلمة «وصل» تشير لكمية تم تسليمها وليس لوقت رجوع
function isDeliveryWassal(tokens: string[], idx: number): boolean {
  const n = stripLeadingConnectors(tokens[idx]);
  if (n !== 'وصل' && n !== 'وصلوا') return false;
  const next = tokens[idx + 1] ? normWord(tokens[idx + 1]) : '';
  if (!next) return false;
  if (/^\d+(?:\.\d+)?$/.test(next) && !tokens[idx + 1].includes(':')) {
    const afterNext = tokens[idx + 2] ? normWord(tokens[idx + 2]) : '';
    if (matchUnit(afterNext)) return true;
  }
  if (next === 'نص' || next === 'نصف' || next === 'ربع' || next === 'تلت' || next === 'ثلث') {
    return true;
  }
  return false;
}

function findFirstVerbIndex(
  tokens: string[],
  verbs: string[],
  startAt = 0,
  skipDeliveryWassal = false
): number {
  for (let i = startAt; i < tokens.length; i++) {
    const matched = matchVerbInList(tokens[i], verbs);
    if (!matched) continue;
    if (skipDeliveryWassal && isDeliveryWassal(tokens, i)) continue;
    return i;
  }
  return -1;
}

function matchUnit(word: string): string | null {
  const n = normWord(word);
  if (!n) return null;
  for (const u of KNOWN_UNITS) {
    if (n === u.match || n === `ال${u.match}`) return u.canonical;
  }
  return null;
}

function parseSpokenHourToken(raw: string): number | null {
  const n = normWord(raw);
  if (!n) return null;
  if (/^\d{1,2}$/.test(n)) {
    const val = Number(n);
    if (val >= 0 && val <= 23) return val;
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, n)) {
    return NUMBER_WORDS[n];
  }
  if (n === 'احدي' || n === 'اثنا' || n === 'اثني') {
    return null;
  }
  return null;
}

function parseSpokenQuantityNumber(raw: string): number | null {
  const clean = cleanDisplayToken(raw);
  if (!clean) return null;
  if (/^\d+(?:\.\d+)?$/.test(clean) && !clean.includes(':')) {
    const v = Number(clean);
    return Number.isFinite(v) && v >= 0 ? v : null;
  }
  const n = normWord(clean);
  if (n === 'نص' || n === 'نصف') return 0.5;
  if (n === 'ربع') return 0.25;
  if (n === 'تلت' || n === 'ثلث') return 0.33;
  if (n === 'طن') return 1;
  if (Object.prototype.hasOwnProperty.call(NUMBER_WORDS, n)) {
    return NUMBER_WORDS[n];
  }
  return null;
}

function applyPeriodToHour(rawHour: number, period: 'am' | 'pm' | 'none'): number {
  if (rawHour >= 13 && rawHour <= 23) return rawHour;
  if (rawHour === 0) return 0;
  if (period === 'am') {
    return rawHour === 12 ? 0 : rawHour;
  }
  if (period === 'pm') {
    return rawHour === 12 ? 12 : rawHour + 12;
  }
  // لو مقالش صباح أو مساء: من 1 لـ 7 مساء، ومن 8 لـ 12 صباح/ضهر
  if (rawHour >= 1 && rawHour <= 7) return rawHour + 12;
  return rawHour;
}

function detectPeriodNear(tokens: string[], start: number, end: number): 'am' | 'pm' | 'none' {
  const slice = tokens
    .slice(Math.max(0, start), Math.min(tokens.length, end))
    .map((t) => normWord(t));
  const joined = slice.join(' ');
  if (
    joined.includes('بعد الضهر') ||
    joined.includes('بعد الظهر') ||
    slice.some((w) =>
      ['بالليل', 'بليل', 'مساء', 'مساءا', 'العصر', 'المغرب', 'الليل', 'ليل', 'ضهرا', 'ظهرا'].includes(w)
    )
  ) {
    return 'pm';
  }
  if (slice.some((w) => ['الصبح', 'صبح', 'صباح', 'صباحا', 'الفجر', 'فجر'].includes(w))) {
    return 'am';
  }
  return 'none';
}

// استخراج الوقت مع إرجاع قائمة المواضع المستهلكة عشان متتخلطش مع الكميات
function extractTimeFromTokens(tokens: string[]): {
  time?: string;
  usedIndices: Set<number>;
} {
  const used = new Set<number>();

  // أولاً: صيغة رقمية صريحة مثل 11:00 أو 4:30 أو 11.00
  for (let i = 0; i < tokens.length; i++) {
    const clean = cleanDisplayToken(tokens[i]);
    const colonMatch = clean.match(/^(\d{1,2})[:.](\d{2})$/);
    if (!colonMatch) continue;
    const hRaw = Number(colonMatch[1]);
    const mRaw = Number(colonMatch[2]);
    if (hRaw < 0 || hRaw > 23 || mRaw < 0 || mRaw > 59) continue;
    if (hRaw === 0 && mRaw === 0) continue;

    // تجنب اعتبار أرقام عشرية متبوعة بوحدة (مثل 5.50 طن) كوقت
    const nextUnit = tokens[i + 1] ? matchUnit(tokens[i + 1]) : null;
    if (clean.includes('.') && nextUnit) continue;

    used.add(i);
    const prevNorm = i > 0 ? normWord(tokens[i - 1]) : '';
    if (prevNorm === 'الساعه' || prevNorm === 'ساعه') {
      used.add(i - 1);
    }
    const period = detectPeriodNear(tokens, i + 1, i + 4);
    for (let k = i + 1; k < Math.min(tokens.length, i + 4); k++) {
      const wn = normWord(tokens[k]);
      if (['الصبح', 'صباح', 'صباحا', 'بالليل', 'بليل', 'مساء', 'مساءا', 'العصر', 'المغرب'].includes(wn)) {
        used.add(k);
      } else if (wn === 'بعد' && tokens[k + 1] && ['الضهر', 'الظهر'].includes(normWord(tokens[k + 1]))) {
        used.add(k);
        used.add(k + 1);
      }
    }
    const h24 = applyPeriodToHour(hRaw, period);
    return {
      time: `${String(h24).padStart(2, '0')}:${String(mRaw).padStart(2, '0')}`,
      usedIndices: used,
    };
  }

  // ثانياً: كلمة «الساعة» أو فعل تحرك/رجوع متبوع برقم أو كسر زمني
  for (let i = 0; i < tokens.length; i++) {
    const tNorm = normWord(tokens[i]);
    const isHourCue = tNorm === 'الساعه' || tNorm === 'ساعه';
    const isVerbCue =
      matchVerbInList(tokens[i], DEPART_VERBS) !== null ||
      matchVerbInList(tokens[i], RETURN_VERBS) !== null;

    let hourIdx = -1;
    if (isHourCue && i + 1 < tokens.length) {
      hourIdx = i + 1;
    } else if (isVerbCue && i + 1 < tokens.length) {
      hourIdx = i + 1;
    } else {
      // رقم متبوع مباشرة بعبارة وقت مثل «4 ونص» أو «5 إلا ربع» أو «11 الصبح»
      const next1 = tokens[i + 1] ? normWord(tokens[i + 1]) : '';
      const next2 = tokens[i + 2] ? normWord(tokens[i + 2]) : '';
      const hasFractionCue =
        ['ونص', 'ونصف', 'والربع', 'وربع', 'وتلت', 'وثلث'].includes(next1) ||
        ((next1 === 'الا' || next1 === 'إلا') && ['ربع', 'الربع', 'تلت', 'ثلث', 'التلت', 'الثلث'].includes(next2)) ||
        (next1 === 'و' && ['نص', 'نصف', 'ربع', 'الربع', 'تلت', 'ثلث'].includes(next2)) ||
        ['الصبح', 'صباحا', 'بالليل', 'بليل', 'مساء', 'مساءا'].includes(next1);
      if (hasFractionCue) {
        hourIdx = i;
      }
    }

    if (hourIdx === -1) continue;

    let hRaw = parseSpokenHourToken(tokens[hourIdx]);
    let hourEnd = hourIdx;

    if (hRaw === null) {
      const w1 = normWord(tokens[hourIdx]);
      const w2 = tokens[hourIdx + 1] ? normWord(tokens[hourIdx + 1]) : '';
      if (w1 === 'احدي' && w2 === 'عشر') {
        hRaw = 11;
        hourEnd = hourIdx + 1;
      } else if ((w1 === 'اثنا' || w1 === 'اثني') && w2 === 'عشر') {
        hRaw = 12;
        hourEnd = hourIdx + 1;
      }
    }

    if (hRaw === null || hRaw < 1 || hRaw > 12) continue;

    // إذا كان الرقم متبوعاً بوحدة كمية فلا نعتبره وقتاً
    const afterHour = tokens[hourEnd + 1] ? normWord(tokens[hourEnd + 1]) : '';
    if (matchUnit(afterHour)) continue;

    let mins = 0;
    let extraEnd = hourEnd;
    const f1 = tokens[hourEnd + 1] ? normWord(tokens[hourEnd + 1]) : '';
    const f2 = tokens[hourEnd + 2] ? normWord(tokens[hourEnd + 2]) : '';

    if (f1 === 'ونص' || f1 === 'ونصف') {
      mins = 30;
      extraEnd = hourEnd + 1;
    } else if (f1 === 'والربع' || f1 === 'وربع') {
      mins = 15;
      extraEnd = hourEnd + 1;
    } else if (f1 === 'وتلت' || f1 === 'وثلث') {
      mins = 20;
      extraEnd = hourEnd + 1;
    } else if (f1 === 'و' && (f2 === 'نص' || f2 === 'نصف')) {
      mins = 30;
      extraEnd = hourEnd + 2;
    } else if (f1 === 'و' && (f2 === 'ربع' || f2 === 'الربع')) {
      mins = 15;
      extraEnd = hourEnd + 2;
    } else if (f1 === 'و' && (f2 === 'تلت' || f2 === 'ثلث')) {
      mins = 20;
      extraEnd = hourEnd + 2;
    } else if (f1 === 'الا' && (f2 === 'ربع' || f2 === 'الربع')) {
      hRaw = hRaw === 1 ? 12 : hRaw - 1;
      mins = 45;
      extraEnd = hourEnd + 2;
    } else if (f1 === 'الا' && (f2 === 'تلت' || f2 === 'ثلث' || f2 === 'التلت' || f2 === 'الثلث')) {
      hRaw = hRaw === 1 ? 12 : hRaw - 1;
      mins = 40;
      extraEnd = hourEnd + 2;
    }

    if (isHourCue) used.add(i);
    for (let k = hourIdx; k <= extraEnd; k++) used.add(k);

    const period = detectPeriodNear(tokens, extraEnd + 1, extraEnd + 4);
    for (let k = extraEnd + 1; k < Math.min(tokens.length, extraEnd + 4); k++) {
      const wn = normWord(tokens[k]);
      if (['الصبح', 'صباح', 'صباحا', 'بالليل', 'بليل', 'مساء', 'مساءا', 'العصر', 'المغرب'].includes(wn)) {
        used.add(k);
      } else if (wn === 'بعد' && tokens[k + 1] && ['الضهر', 'الظهر'].includes(normWord(tokens[k + 1]))) {
        used.add(k);
        used.add(k + 1);
      }
    }

    const h24 = applyPeriodToHour(hRaw, period);
    const formatted = sanitizeTimeString(
      `${String(h24).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
    );
    if (!formatted) continue;
    return {
      time: formatted,
      usedIndices: used,
    };
  }

  return {time: undefined, usedIndices: used};
}

// كلمات دلالية لبداية عبارة العربية فقط، بدون مطابقة مع قوائم محفوظة أو فرض نوع افتراضي
const VEHICLE_STARTER_WORDS = new Set([
  'فنطاس',
  'فناطيس',
  'جامبو',
  'دبابه',
  'نقل',
  'تريلا',
  'مقطوره',
  'قلاب',
  'لوري',
  'عربيه',
  'سياره',
  'تلاجه',
  'ثلاجه',
  'جرار',
  'شاحنه',
  'سوزوكي',
  'فان',
  'ميكروباص',
  'تانك',
  'كساحه',
]);

const LEADING_VEHICLE_PREPOSITIONS = ['وب', 'فب', 'ب', 'و', 'ف'];

function stripLeadingVehiclePreposition(rawToken: string): {
  display: string;
  norm: string;
} {
  const displayRaw = cleanDisplayToken(rawToken);
  const normRaw = normalizeArabicText(displayRaw);
  if (!displayRaw || !normRaw) return {display: '', norm: ''};

  const checkWord = (candidateNorm: string) =>
    VEHICLE_STARTER_WORDS.has(candidateNorm) ||
    (candidateNorm.startsWith('ال') &&
      VEHICLE_STARTER_WORDS.has(candidateNorm.slice(2)));

  if (checkWord(normRaw)) {
    return {display: displayRaw, norm: normRaw};
  }

  for (const p of LEADING_VEHICLE_PREPOSITIONS) {
    if (normRaw.startsWith(p) && normRaw.length - p.length >= 3) {
      const restNorm = normRaw.slice(p.length);
      if (checkWord(restNorm)) {
        return {
          display: displayRaw.slice(p.length),
          norm: restNorm,
        };
      }
    }
  }

  return {display: displayRaw, norm: normRaw};
}

function matchVehicleStarterAt(
  tokens: string[],
  idx: number
): {span: number} | null {
  if (idx < 0 || idx >= tokens.length) return null;
  const {norm} = stripLeadingVehiclePreposition(tokens[idx]);
  if (!norm) return null;

  const baseNorm = norm.startsWith('ال') && norm.length > 4 ? norm.slice(2) : norm;

  // عبارات من كلمتين مثل «ربع نقل» أو «نص نقل»
  if (
    ['ربع', 'نص', 'نصف', 'وربع', 'ونص', 'ونصف', 'بربع', 'بنص', 'بنصف'].includes(norm) &&
    tokens[idx + 1] &&
    ['نقل', 'النقل'].includes(normWord(tokens[idx + 1]))
  ) {
    return {span: 2};
  }

  if (VEHICLE_STARTER_WORDS.has(baseNorm)) {
    return {span: 1};
  }

  return null;
}

function stripLeadingPrefixForCompoundStarter(rawToken: string): string {
  const displayRaw = cleanDisplayToken(rawToken);
  const normRaw = normalizeArabicText(displayRaw);
  for (const p of LEADING_VEHICLE_PREPOSITIONS) {
    if (
      normRaw.startsWith(p) &&
      ['ربع', 'نص', 'نصف'].includes(normRaw.slice(p.length))
    ) {
      return displayRaw.slice(p.length);
    }
  }
  return displayRaw;
}

function isStopWordForDriver(token: string, nextToken?: string): boolean {
  const clean = cleanDisplayToken(token);
  if (!clean || clean === '،' || clean === ',') return true;
  if (token.includes('،') || token.includes(',')) return false;
  const n = normWord(token);
  if (!n) return true;

  if (
    [
      'عند',
      'للعميل',
      'لعميل',
      'ناحيه',
      'علي',
      'في',
      'الي',
      'من',
      'بعدين',
      'وبعدين',
      'ثم',
      'الساعه',
      'ساعه',
      'الصبح',
      'بالليل',
      'بليل',
      'مساء',
      'مساءا',
      'صباحا',
      'المندوب',
      'مندوب',
    ].includes(n)
  ) {
    return true;
  }

  if (
    QUANTITY_VERBS.includes(n) ||
    QUANTITY_VERBS.includes(stripLeadingConnectors(token)) ||
    DEPART_VERBS.includes(n) ||
    DEPART_VERBS.includes(stripLeadingConnectors(token)) ||
    RETURN_VERBS.includes(n) ||
    RETURN_VERBS.includes(stripLeadingConnectors(token))
  ) {
    return true;
  }

  // حرف «ل» الملزوق في اسم وجهة (مثل «لطنطا» أو «للمنصورة») بشرط لا يكون اسماً شائعاً مثل «لطفي»
  if (isAttachedDestinationToken(token)) return true;

  // رقم أو كمية
  if (/^\d/.test(clean) || matchUnit(n)) return true;

  // إذا كان الحرف التالي كلمة «العميل»
  if (n === 'عند' && nextToken && normWord(nextToken).includes('عميل')) return true;

  return false;
}

const KNOWN_LAM_NAMES = new Set(['لطفي', 'لبيب', 'لؤي', 'لينا', 'لمياء', 'ليلي']);

function isAttachedDestinationToken(token: string): boolean {
  const n = normWord(token);
  if (!n) return false;
  if (n === 'ل' || n === 'لـ') return true;
  if (
    n === 'للعميل' ||
    n === 'لعميل' ||
    n === 'للمندوب' ||
    n === 'لمندوب' ||
    n === 'للسواق' ||
    n === 'لسواق' ||
    n === 'لالعميل'
  ) {
    return false;
  }
  if (KNOWN_LAM_NAMES.has(n)) return false;
  // كلمات تبدأ بـ «لل» غالباً تكون وجهة مثل «للمنصورة» / «للأشراف» / «للإسكندرية»
  if (n.startsWith('لل') && n.length >= 4) return true;
  // كلمات تبدأ بـ «ل» متبوعة باسم مكان شائع أو طول >= 4 حروف مثل «لطنطا»
  if (n.startsWith('ل') && n.length >= 4) {
    const rest = n.slice(1);
    const commonPlaces = [
      'طنطا',
      'المنصوره',
      'اسكندريه',
      'الاسكندريه',
      'القاهره',
      'الجيزه',
      'الاشراف',
      'الزقازيق',
      'بنها',
      'المحله',
      'دمنهور',
      'كفر',
      'دمياط',
      'السويس',
      'بورسعيد',
      'الاسماعيليه',
      'شبين',
      'ميت',
      'بلبيس',
      'العاشر',
      'اكتوبر',
      'حلوان',
      'فيصل',
      'شبرا',
      'قليوب',
      'الفيوم',
      'بني',
      'المنيا',
      'اسيوط',
      'سوهاج',
      'قنا',
      'اسوان',
      'الاقصر',
      'مخزن',
      'مصنع',
      'شركه',
    ];
    if (commonPlaces.some((p) => rest === p || rest.startsWith(p))) {
      return true;
    }
  }
  return false;
}

function isStopWordForVehiclePhrase(
  token: string,
  rawOriginalToken: string,
  nextToken?: string
): boolean {
  const clean = cleanDisplayToken(token);
  if (!clean || clean === '،' || clean === ',') return true;
  const n = normWord(token);
  if (!n) return true;

  if (
    [
      'عند',
      'العميل',
      'عميل',
      'للعميل',
      'لعميل',
      'ناحيه',
      'في',
      'الي',
      'من',
      'بعدين',
      'وبعدين',
      'ثم',
      'الساعه',
      'ساعه',
      'الصبح',
      'بالليل',
      'بليل',
      'مساء',
      'مساءا',
      'صباحا',
      'المندوب',
      'مندوب',
      'ل',
      'لـ',
    ].includes(n)
  ) {
    return true;
  }

  if (isPrepositionAla(rawOriginalToken, nextToken)) {
    return true;
  }

  if (
    QUANTITY_VERBS.includes(n) ||
    QUANTITY_VERBS.includes(stripLeadingConnectors(token)) ||
    DEPART_VERBS.includes(n) ||
    DEPART_VERBS.includes(stripLeadingConnectors(token)) ||
    RETURN_VERBS.includes(n) ||
    RETURN_VERBS.includes(stripLeadingConnectors(token))
  ) {
    return true;
  }

  if (isAttachedDestinationToken(token)) return true;

  return false;
}

function matchQuantityAt(
  tokens: string[],
  startIdx: number,
  timeUsed: Set<number>
): {quantity: number; unit: string; endIdx: number} | null {
  if (startIdx >= tokens.length || timeUsed.has(startIdx)) return null;

  const w0 = normWord(tokens[startIdx]);
  const w1 = tokens[startIdx + 1] ? normWord(tokens[startIdx + 1]) : '';
  const w2 = tokens[startIdx + 2] ? normWord(tokens[startIdx + 2]) : '';

  // «طن ونص» / «طن وربع»
  if (matchUnit(w0) === 'طن' && (w1 === 'ونص' || w1 === 'ونصف')) {
    return {quantity: 1.5, unit: 'طن', endIdx: startIdx + 1};
  }
  if (matchUnit(w0) === 'طن' && (w1 === 'وربع' || w1 === 'والربع')) {
    return {quantity: 1.25, unit: 'طن', endIdx: startIdx + 1};
  }
  if (matchUnit(w0) === 'طن' && w1 === 'و' && (w2 === 'نص' || w2 === 'نصف')) {
    return {quantity: 1.5, unit: 'طن', endIdx: startIdx + 2};
  }

  // «نص طن» / «ربع طن» / «تلت طن»
  if (w0 === 'نص' || w0 === 'نصف') {
    const u = matchUnit(w1);
    return {quantity: 0.5, unit: u || 'طن', endIdx: u ? startIdx + 1 : startIdx};
  }
  if (w0 === 'ربع') {
    const u = matchUnit(w1);
    return {quantity: 0.25, unit: u || 'طن', endIdx: u ? startIdx + 1 : startIdx};
  }
  if (w0 === 'تلت' || w0 === 'ثلث') {
    const u = matchUnit(w1);
    return {quantity: 0.33, unit: u || 'طن', endIdx: u ? startIdx + 1 : startIdx};
  }

  // رقم (أو كلمة رقمية) متبوع بوحدة أو كسر «ونص» أو بدون وحدة
  const baseNum = parseSpokenQuantityNumber(tokens[startIdx]);
  if (baseNum === null || w0 === 'طن') return null;

  let qty = baseNum;
  let endIdx = startIdx;
  let unit = 'طن';

  // حالة «2 ونص طن»
  if (w1 === 'ونص' || w1 === 'ونصف') {
    qty += 0.5;
    endIdx = startIdx + 1;
    const uAfter = tokens[endIdx + 1] ? matchUnit(tokens[endIdx + 1]) : null;
    if (uAfter) {
      unit = uAfter;
      endIdx += 1;
    }
    return {quantity: qty, unit, endIdx};
  }
  if (w1 === 'وربع') {
    qty += 0.25;
    endIdx = startIdx + 1;
    const uAfter = tokens[endIdx + 1] ? matchUnit(tokens[endIdx + 1]) : null;
    if (uAfter) {
      unit = uAfter;
      endIdx += 1;
    }
    return {quantity: qty, unit, endIdx};
  }

  // حالة «2 طن ونص»
  const u1 = matchUnit(w1);
  if (u1) {
    unit = u1;
    endIdx = startIdx + 1;
    const afterU = tokens[endIdx + 1] ? normWord(tokens[endIdx + 1]) : '';
    const afterU2 = tokens[endIdx + 2] ? normWord(tokens[endIdx + 2]) : '';
    const hasFollowingUnit = Boolean(afterU2 && matchUnit(afterU2));
    if (!hasFollowingUnit && (afterU === 'ونص' || afterU === 'ونصف')) {
      qty += 0.5;
      endIdx += 1;
    } else if (!hasFollowingUnit && afterU === 'وربع') {
      qty += 0.25;
      endIdx += 1;
    } else if (
      afterU === 'و' &&
      (afterU2 === 'نص' || afterU2 === 'نصف') &&
      !matchUnit(tokens[endIdx + 3] || '')
    ) {
      qty += 0.5;
      endIdx += 2;
    }
    return {quantity: qty, unit, endIdx};
  }

  return {quantity: qty, unit: 'طن', endIdx};
}

function extractVehiclesAndQuantities(
  tokens: string[],
  rawOriginalTokens: string[],
  timeUsed: Set<number>,
  intent: 'depart' | 'return'
): VoiceVehicleLine[] {
  const foundPositions: Array<{idx: number; span: number}> = [];

  for (let i = 0; i < tokens.length; i++) {
    if (timeUsed.has(i)) continue;
    const clean = cleanDisplayToken(tokens[i]);
    if (!clean || clean === '،') continue;
    const match = matchVehicleStarterAt(tokens, i);
    if (match) {
      foundPositions.push({idx: i, span: match.span});
      i += match.span - 1;
    }
  }

  const lines: VoiceVehicleLine[] = [];
  let sawQuantityVerb = false;

  for (let p = 0; p < foundPositions.length && lines.length < MAX_VEHICLES_PER_MOVEMENT; p++) {
    const cur = foundPositions[p];
    const nextStart = foundPositions[p + 1]?.idx ?? tokens.length;

    const textWords: string[] = [];
    if (cur.span === 2) {
      textWords.push(
        stripLeadingPrefixForCompoundStarter(rawOriginalTokens[cur.idx] || tokens[cur.idx])
      );
      textWords.push(cleanDisplayToken(rawOriginalTokens[cur.idx + 1] || tokens[cur.idx + 1]));
    } else {
      const stripped = stripLeadingVehiclePreposition(
        rawOriginalTokens[cur.idx] || tokens[cur.idx]
      );
      if (stripped.display) textWords.push(stripped.display);
    }

    let qtyInfo: {quantity: number; unit: string} | null = null;
    let cursor = cur.idx + cur.span;

    while (cursor < nextStart) {
      if (timeUsed.has(cursor)) break;
      const rawTok = tokens[cursor];
      const origTok = rawOriginalTokens[cursor] || rawTok;
      const nTok = normWord(rawTok);
      if (!nTok || rawTok === '،') break;

      // في جملة الرجوع: الكمية بتتاخد فقط بعد فعل كمية صريح (جاب/نزل/حمّل/سلّم...)
      if (
        intent === 'return' &&
        (QUANTITY_VERBS.includes(nTok) ||
          QUANTITY_VERBS.includes(stripLeadingConnectors(rawTok)))
      ) {
        const qMatch = matchQuantityAt(tokens, cursor + 1, timeUsed);
        if (qMatch && !qtyInfo) {
          qtyInfo = {quantity: qMatch.quantity, unit: qMatch.unit};
          sawQuantityVerb = true;
          cursor = qMatch.endIdx + 1;
          continue;
        }
        break;
      }

      // في جملة الرجوع لو سبق ذكر فعل كمية وتبع العربية التالية رقم مجرد بدون وحدة (مثل: الفنطاس جاب 5 طن والجامبو 3)
      if (
        intent === 'return' &&
        sawQuantityVerb &&
        !qtyInfo &&
        textWords.length > 0 &&
        cursor === cur.idx + cur.span &&
        !matchUnit(tokens[cursor + 1] || '')
      ) {
        const bareQty = parseSpokenQuantityNumber(tokens[cursor]);
        const nextTok = tokens[cursor + 1] ? normWord(tokens[cursor + 1]) : '';
        const isTrailingOrStopped =
          cursor + 1 >= nextStart ||
          nextTok === '،' ||
          nextTok === '' ||
          isStopWordForVehiclePhrase(tokens[cursor + 1], rawOriginalTokens[cursor + 1] || tokens[cursor + 1], tokens[cursor + 2]);
        if (bareQty !== null && nTok !== 'طن' && isTrailingOrStopped) {
          qtyInfo = {quantity: bareQty, unit: 'طن'};
          cursor++;
          continue;
        }
      }

      if (isStopWordForVehiclePhrase(rawTok, origTok, tokens[cursor + 1])) break;

      const cleanOrig = cleanDisplayToken(origTok);
      if (cleanOrig && normWord(cleanOrig) !== 'و') {
        textWords.push(cleanOrig);
      } else if (normWord(cleanOrig) === 'و') {
        const nextRaw = tokens[cursor + 1];
        if (!nextRaw || isStopWordForVehiclePhrase(nextRaw, rawOriginalTokens[cursor + 1] || nextRaw, tokens[cursor + 2])) {
          break;
        }
        textWords.push(cleanOrig);
      }

      if (origTok.includes('،') || origTok.includes(',')) break;
      cursor++;
    }

    while (
      textWords.length > 0 &&
      ['و', 'ف'].includes(normWord(textWords[textWords.length - 1]))
    ) {
      textWords.pop();
    }

    const text = textWords.join(' ').replace(/\s+/g, ' ').trim();
    const line: VoiceVehicleLine = {text};
    if (qtyInfo) {
      line.quantity = qtyInfo.quantity;
      line.unit = qtyInfo.unit;
      line.quantityText = formatQuantityDisplay(qtyInfo.quantity, qtyInfo.unit);
    }
    if (line.text || line.quantity !== undefined) {
      lines.push(line);
    }
  }

  // في جملة الرجوع لو لم تُذكر عربية وذُكرت كمية صريحة بعد فعل كمية
  if (lines.length === 0 && intent === 'return') {
    for (let i = 0; i < tokens.length; i++) {
      if (
        QUANTITY_VERBS.includes(normWord(tokens[i])) ||
        QUANTITY_VERBS.includes(stripLeadingConnectors(tokens[i]))
      ) {
        const q = matchQuantityAt(tokens, i + 1, timeUsed);
        if (q) {
          lines.push({
            text: '',
            quantity: q.quantity,
            unit: q.unit,
            quantityText: formatQuantityDisplay(q.quantity, q.unit),
          });
          break;
        }
      }
    }
  }

  // لو فيه أكتر من عربية في جملة رجوع ومفيش أي كمية اتربطت لكن فيه فعل كمية صريح بعدها
  if (
    intent === 'return' &&
    lines.length >= 2 &&
    lines.every((l) => l.quantity === undefined)
  ) {
    for (let i = 0; i < tokens.length; i++) {
      if (
        QUANTITY_VERBS.includes(normWord(tokens[i])) ||
        QUANTITY_VERBS.includes(stripLeadingConnectors(tokens[i]))
      ) {
        const q = matchQuantityAt(tokens, i + 1, timeUsed);
        if (q) {
          lines[0].quantity = q.quantity;
          lines[0].unit = q.unit;
          lines[0].quantityText = formatQuantityDisplay(q.quantity, q.unit);
          break;
        }
      }
    }
  }

  return lines.slice(0, MAX_VEHICLES_PER_MOVEMENT);
}

function matchRep(spokenRep: string, ctx: ParseVoiceContext): {name: string; phone?: string} {
  const clean = cleanDisplayToken(spokenRep);
  const norm = normalizeArabicText(clean);
  if (!norm) return {name: ''};

  const candidates: Array<{name: string; phone?: string}> = [];
  const seen = new Set<string>();
  for (const acc of ctx.accounts) {
    const nm = String(acc.name || '').trim();
    const key = normalizeArabicText(nm);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    candidates.push({name: nm, phone: acc.phone ? String(acc.phone).trim() : undefined});
  }
  for (const entry of Object.values(ctx.savedReps || {})) {
    const nm = String(entry?.repName || '').trim();
    const key = normalizeArabicText(nm);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    candidates.push({name: nm, phone: entry?.repPhone ? String(entry.repPhone).trim() : undefined});
  }

  // المطابقة للتهجئة الكاملة بس بدون توسيع اسم أول إلى حساب كامل مش متقال في الجملة
  const exact = candidates.find((c) => normalizeArabicText(c.name) === norm);
  if (exact) return exact;

  return {name: clean};
}

const REP_SKIP_WORDS = new Set([
  'المندوب',
  'مندوب',
  'الاستاذ',
  'استاذ',
  'كابتن',
  'و',
  'ف',
  'بعدين',
  'وبعدين',
  'ثم',
  'الساعه',
  'ساعه',
  'الصبح',
  'صباح',
  'صباحا',
  'بالليل',
  'بليل',
  'مساء',
  'مساءا',
]);

const REP_STOP_WORDS = new Set([
  'عند',
  'العميل',
  'عميل',
  'للعميل',
  'لعميل',
  'السواق',
  'سواق',
  'ناحيه',
  'في',
  'من',
  'الي',
  'ل',
  'لـ',
  'مع',
  'ب',
]);

function isPrepositionAla(rawToken: string, nextToken?: string): boolean {
  const cleanedRaw = cleanDisplayToken(rawToken).replace(/[أإآٱ]/g, 'ا');
  if (cleanedRaw === 'على' || cleanedRaw === 'وعلى') return true;
  if (normWord(rawToken) === 'علي' && nextToken) {
    const nextNorm = normWord(nextToken);
    if (
      [
        'العميل',
        'عميل',
        'عند',
        'مخزن',
        'مصنع',
        'شركه',
        'المندوب',
        'مندوب',
        'السواق',
        'سواق',
      ].includes(nextNorm)
    ) {
      return true;
    }
  }
  return false;
}

function extractRepName(
  tokens: string[],
  rawOriginalTokens: string[],
  verbIdx: number,
  ctx: ParseVoiceContext
): {name: string; phone?: string} {
  // أولاً: بحث صريح بعد كلمة «المندوب» أو «مندوب»
  for (let i = 0; i < tokens.length; i++) {
    const n = normWord(tokens[i]);
    if (n === 'المندوب' || n === 'مندوب') {
      const words: string[] = [];
      for (let k = i + 1; k < tokens.length && words.length < 3; k++) {
        const kn = normWord(tokens[k]);
        if (!kn || tokens[k] === '،') break;
        if (
          REP_STOP_WORDS.has(kn) ||
          REP_SKIP_WORDS.has(kn) ||
          isPrepositionAla(rawOriginalTokens[k] || tokens[k], tokens[k + 1]) ||
          matchVerbInList(tokens[k], DEPART_VERBS) ||
          matchVerbInList(tokens[k], RETURN_VERBS) ||
          matchVehicleStarterAt(tokens, k) ||
          isStopWordForDriver(tokens[k], tokens[k + 1])
        ) {
          break;
        }
        words.push(cleanDisplayToken(rawOriginalTokens[k] || tokens[k]));
      }
      if (words.length > 0) return matchRep(words.join(' '), ctx);
    }
  }

  // ثانياً: الاسم اللي قبل الفعل مباشرة
  if (verbIdx > 0) {
    const words: string[] = [];
    for (let i = 0; i < verbIdx; i++) {
      const n = normWord(tokens[i]);
      if (!n || tokens[i] === '،') continue;
      if (REP_SKIP_WORDS.has(n)) continue;
      if (
        REP_STOP_WORDS.has(n) ||
        isPrepositionAla(rawOriginalTokens[i] || tokens[i], tokens[i + 1]) ||
        isAttachedDestinationToken(tokens[i]) ||
        matchVehicleStarterAt(tokens, i) ||
        /^\d/.test(cleanDisplayToken(tokens[i]))
      ) {
        if (words.length > 0) break;
        continue;
      }
      words.push(cleanDisplayToken(rawOriginalTokens[i] || tokens[i]));
    }
    if (words.length > 0) {
      return matchRep(words.join(' '), ctx);
    }
  }

  return {name: ''};
}

function stopForDestinationOrClient(
  tokens: string[],
  idx: number,
  timeUsed: Set<number>
): boolean {
  if (timeUsed.has(idx)) return true;
  const raw = tokens[idx];
  const n = normWord(raw);
  if (!n || raw === '،') return true;
  if (
    [
      'عند',
      'العميل',
      'عميل',
      'للعميل',
      'لعميل',
      'المندوب',
      'مندوب',
      'السواق',
      'سواق',
      'بعدين',
      'وبعدين',
      'ثم',
      'الساعه',
      'ساعه',
    ].includes(n)
  ) {
    return true;
  }
  if (
    matchVerbInList(raw, DEPART_VERBS) ||
    matchVerbInList(raw, RETURN_VERBS) ||
    QUANTITY_VERBS.includes(n) ||
    QUANTITY_VERBS.includes(stripLeadingConnectors(raw))
  ) {
    return true;
  }
  if (matchVehicleStarterAt(tokens, idx)) return true;
  return false;
}

function findPhraseSpan(
  tokens: string[],
  startIdx: number,
  phrases: string[][]
): number {
  for (const phrase of phrases) {
    if (phrase.length === 0 || startIdx + phrase.length > tokens.length) continue;
    let ok = true;
    for (let k = 0; k < phrase.length; k++) {
      if (normWord(tokens[startIdx + k]) !== phrase[k]) {
        ok = false;
        break;
      }
    }
    if (ok) return phrase.length;
  }
  return 0;
}

function sanitizeDestinationText(
  rawDest: string,
  vehiclePhrases: string[][]
): string {
  const words = rawDest.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const n = normWord(words[i]);
    if (
      !n ||
      ['عند', 'العميل', 'عميل', 'للعميل', 'لعميل', 'سواق', 'السواق', 'المندوب', 'مندوب'].includes(n)
    ) {
      break;
    }
    if (matchVehicleStarterAt(words, i)) {
      break;
    }
    if (findPhraseSpan(words, i, vehiclePhrases) > 0) {
      break;
    }
    kept.push(words[i]);
  }
  return kept.join(' ').trim();
}

function extractDestinationAndClient(
  tokens: string[],
  rawOriginalTokens: string[],
  verbIdx: number,
  ctx: ParseVoiceContext,
  vehicles: VoiceVehicleLine[],
  timeUsed: Set<number>
): {destination?: string; client?: string} {
  let rawClient = '';
  let rawDest = '';
  let clientStart = -1;
  let clientEnd = -1;

  const vehiclePhrases: string[][] = [];
  const seenPhrases = new Set<string>();
  for (const v of vehicles) {
    const norm = normalizeArabicText(v.text || '');
    if (!norm || seenPhrases.has(norm)) continue;
    const parts = norm.split(' ').filter(Boolean);
    if (parts.length === 0) continue;
    seenPhrases.add(norm);
    vehiclePhrases.push(parts);
  }
  vehiclePhrases.sort((a, b) => b.length - a.length);

  // استخراج العميل أولاً: بعد «عند العميل» / «عند» / «للعميل» / «على العميل» / «لـ العميل» / «العميل»
  for (let i = 0; i < tokens.length; i++) {
    const n = normWord(tokens[i]);
    let markerStart = i;
    let start = -1;
    if (n === 'عند' && tokens[i + 1] && ['العميل', 'عميل'].includes(normWord(tokens[i + 1]))) {
      start = i + 2;
    } else if (n === 'للعميل' || n === 'لعميل' || n === 'عند') {
      start = i + 1;
    } else if (
      ['علي', 'ل', 'لـ', 'الي', 'في'].includes(n) &&
      tokens[i + 1] &&
      ['العميل', 'عميل'].includes(normWord(tokens[i + 1]))
    ) {
      start = i + 2;
    } else if (n === 'العميل' || n === 'عميل') {
      if (i > 0 && ['علي', 'ل', 'لـ', 'الي', 'في', 'عند'].includes(normWord(tokens[i - 1]))) {
        markerStart = i - 1;
      }
      start = i + 1;
    }
    if (start === -1) continue;
    const words: string[] = [];
    let k = start;
    for (; k < tokens.length; k++) {
      if (stopForDestinationOrClient(tokens, k, timeUsed)) break;
      words.push(cleanDisplayToken(tokens[k]));
    }
    if (words.length > 0) {
      rawClient = words.join(' ').trim();
      clientStart = markerStart;
      clientEnd = k;
      break;
    }
  }

  // استخراج الوجهة: بعد «ناحية» / «على» / «في» / «إلى» / «لـ» أو «ل» ملزوقة، مع التوقف عند العميل أو العربية
  for (let i = 0; i < tokens.length; i++) {
    if (clientStart !== -1 && i >= clientStart && i < clientEnd) continue;
    const rawTok = tokens[i];
    const n = normWord(rawTok);
    const words: string[] = [];

    if (['ناحيه', 'علي', 'في', 'الي', 'ل', 'لـ'].includes(n)) {
      if (n === 'علي') {
        if (verbIdx >= 0 && i < verbIdx) continue;
        if (
          verbIdx === -1 &&
          !isPrepositionAla(rawOriginalTokens[i] || rawTok, tokens[i + 1])
        ) {
          continue;
        }
      }
      if (
        tokens[i + 1] &&
        ['العميل', 'عميل', 'عند', 'المندوب', 'مندوب', 'الساعه', 'ساعه', 'الصبح', 'الليل'].includes(
          normWord(tokens[i + 1])
        )
      ) {
        continue;
      }
      for (let k = i + 1; k < tokens.length; k++) {
        if (clientStart !== -1 && k >= clientStart) break;
        if (stopForDestinationOrClient(tokens, k, timeUsed)) break;
        if (findPhraseSpan(tokens, k, vehiclePhrases) > 0) break;
        words.push(cleanDisplayToken(tokens[k]));
      }
    } else if (isAttachedDestinationToken(rawTok)) {
      const clean = cleanDisplayToken(rawTok);
      let firstPlaceWord = clean;
      if (clean.startsWith('لل') && clean.length >= 4) {
        firstPlaceWord = `ال${clean.slice(2)}`;
      } else if (clean.startsWith('ل') && clean.length >= 4) {
        firstPlaceWord = clean.slice(1);
      }
      const firstNorm = normalizeArabicText(firstPlaceWord);
      if (
        !firstPlaceWord ||
        ['العميل', 'عميل', 'عند'].includes(firstNorm) ||
        matchVehicleStarterAt([firstPlaceWord], 0)
      ) {
        continue;
      }
      words.push(firstPlaceWord);
      for (let k = i + 1; k < tokens.length; k++) {
        if (clientStart !== -1 && k >= clientStart) break;
        if (stopForDestinationOrClient(tokens, k, timeUsed)) break;
        if (findPhraseSpan(tokens, k, vehiclePhrases) > 0) break;
        words.push(cleanDisplayToken(tokens[k]));
      }
    }

    if (words.length > 0) {
      rawDest = sanitizeDestinationText(words.join(' '), vehiclePhrases);
      if (rawDest) break;
    }
  }

  const dest = rawDest
    ? matchExistingCanonicalPlace(rawDest, ctx.savedPlaces)
    : undefined;
  const client = rawClient
    ? matchExistingCanonicalPlace(rawClient, ctx.savedClients)
    : undefined;

  return {
    destination: dest || undefined,
    client: client || undefined,
  };
}

function parseSingleSegment(
  rawText: string,
  intent: 'depart' | 'return',
  hasExplicitVerb: boolean,
  ctx: ParseVoiceContext
): ParsedVoiceSegment {
  const rawOriginalTokens = String(rawText || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[،,;؛:]+/g, (m) => (m.includes(':') ? ':' : ' ، '))
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const prepared = prepareSpokenText(rawText);
  const tokens = prepared ? prepared.split(' ').filter(Boolean) : [];

  const verbIdx = findFirstVerbIndex(
    tokens,
    intent === 'depart' ? DEPART_VERBS : RETURN_VERBS,
    0,
    intent === 'return'
  );

  const {time: extractedTime, usedIndices: timeUsed} = extractTimeFromTokens(tokens);
  const repMatch = extractRepName(tokens, rawOriginalTokens, verbIdx, ctx);
  const vehicles = extractVehiclesAndQuantities(tokens, rawOriginalTokens, timeUsed, intent);
  const {destination, client} = extractDestinationAndClient(
    tokens,
    rawOriginalTokens,
    verbIdx,
    ctx,
    vehicles,
    timeUsed
  );

  const now = ctx.now || new Date();
  const safeExtracted = sanitizeTimeString(extractedTime);
  const finalTime =
    intent === 'return'
      ? safeExtracted || getLocalTimeHHMM(now)
      : safeExtracted || undefined;

  return {
    intent,
    hasExplicitVerb,
    repName: repMatch.name,
    repPhone: repMatch.phone,
    vehicles,
    destination: intent === 'depart' ? destination : destination || undefined,
    client: intent === 'depart' ? client : client || undefined,
    time: finalTime,
    rawText: rawText.trim(),
  };
}

export function parseVoiceSentence(
  rawSentence: string,
  ctx: ParseVoiceContext
): ParsedVoiceResult {
  const sourceSentence = String(rawSentence || '').trim();
  const prepared = prepareSpokenText(sourceSentence);
  const tokens = prepared ? prepared.split(' ').filter(Boolean) : [];

  const departIdx = findFirstVerbIndex(tokens, DEPART_VERBS, 0, false);
  const returnIdx = findFirstVerbIndex(tokens, RETURN_VERBS, 0, true);

  if (departIdx !== -1 && returnIdx !== -1 && returnIdx > departIdx) {
    // تقسيم عند أول كلمة رجوع مع إزالة أدوات الربط السابقة مثل «وبعدين» أو «ثم»
    let splitEnd = returnIdx;
    while (splitEnd > departIdx + 1) {
      const prev = normWord(tokens[splitEnd - 1]);
      if (['وبعدين', 'بعدين', 'ثم', 'وبعدها', 'بعدها', 'و', '،'].includes(prev) || tokens[splitEnd - 1] === '،') {
        splitEnd--;
      } else {
        break;
      }
    }
    const departText = tokens.slice(0, splitEnd).join(' ').trim();
    const retText = tokens.slice(returnIdx).join(' ').trim();
    const departSeg = parseSingleSegment(departText, 'depart', true, ctx);
    const retSeg = parseSingleSegment(retText, 'return', true, ctx);
    if (!retSeg.repName && departSeg.repName) {
      retSeg.repName = departSeg.repName;
      retSeg.repPhone = departSeg.repPhone;
    }
    return {
      intent: 'both',
      depart: departSeg,
      ret: retSeg,
      primary: departSeg,
      sourceSentence,
    };
  }

  if (returnIdx !== -1 && departIdx === -1) {
    const retSeg = parseSingleSegment(sourceSentence, 'return', true, ctx);
    return {
      intent: 'return',
      ret: retSeg,
      primary: retSeg,
      sourceSentence,
    };
  }

  const hasDepart = departIdx !== -1;
  const departSeg = parseSingleSegment(sourceSentence, 'depart', hasDepart, ctx);
  return {
    intent: 'depart',
    depart: departSeg,
    primary: departSeg,
    sourceSentence,
  };
}

function normalizeVehicleMatchWords(text: string): string[] {
  return normalizeArabicText(text || '')
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.startsWith('ال') && w.length > 3 ? w.slice(2) : w));
}

function vehicleLineMatchScore(existingText: string, incomingText: string): number {
  const eWords = normalizeVehicleMatchWords(existingText);
  const iWords = normalizeVehicleMatchWords(incomingText);
  if (eWords.length === 0 || iWords.length === 0) return 0;

  const eJoined = eWords.join(' ');
  const iJoined = iWords.join(' ');
  if (eJoined === iJoined) return 3;

  const eSet = new Set(eWords);
  if (iWords.every((w) => eSet.has(w))) return 2;

  const iNonNumeric = iWords.filter((w) => !/^\d/.test(w) && !matchUnit(w));
  if (iNonNumeric.length > 0 && iNonNumeric.some((w) => eSet.has(w))) {
    return 1;
  }

  return 0;
}

// مطابقة حركة الرجوع بالحركات المفتوحة اليوم فقط
export function findMatchingOpenMovements(
  movements: VoiceMovement[],
  today: string,
  repName: string,
  vehicles: VoiceVehicleLine[]
): VoiceMovement[] {
  const openToday = movements.filter(
    (m) => m.day === today && m.status === 'open' && !m.collapsed
  );
  if (openToday.length === 0) return [];

  const repNorm = normalizeArabicText(repName);
  let candidates = openToday;

  if (repNorm) {
    const repWords = repNorm.split(' ').filter(Boolean);
    const exactRep = openToday.filter((m) => normalizeArabicText(m.repName) === repNorm);
    if (exactRep.length > 0) {
      candidates = exactRep;
    } else {
      const partialRep = openToday.filter((m) => {
        const mNorm = normalizeArabicText(m.repName);
        if (!mNorm) return false;
        const mWords = mNorm.split(' ').filter(Boolean);
        return repWords.length >= 2 ? mNorm.startsWith(repNorm) : mWords[0] === repWords[0];
      });
      if (partialRep.length > 0) {
        candidates = partialRep;
      } else {
        return [];
      }
    }
  }

  if (candidates.length <= 1) return candidates;

  // محاولة تضييق النتائج عند ذكر عربية في جملة الرجوع
  const spokenSpecs = vehicles.filter((v) => v.text.trim());
  if (spokenSpecs.length > 0) {
    const narrowed = candidates.filter((m) =>
      spokenSpecs.some((sv) =>
        m.vehicles.some((mv) => vehicleLineMatchScore(mv.text, sv.text) > 0)
      )
    );
    if (narrowed.length > 0) return narrowed;
  }

  return candidates;
}

// دمج بيانات الرجوع والكميات جوه الحركة المفتوحة دون مسح بياناتها الأصلية
export function mergeVehicleLinesWithReturn(
  existing: VoiceVehicleLine[],
  returned: VoiceVehicleLine[]
): VoiceVehicleLine[] {
  const result: VoiceVehicleLine[] = existing.map((v) => ({...v}));
  const matchedIndices = new Set<number>();

  for (const rv of returned) {
    const rText = rv.text.trim();
    let matchIdx = -1;

    if (rText) {
      let bestScore = 0;
      for (let idx = 0; idx < result.length; idx++) {
        if (matchedIndices.has(idx)) continue;
        const score = vehicleLineMatchScore(result[idx].text, rText);
        if (score > bestScore) {
          bestScore = score;
          matchIdx = idx;
        }
      }
    }

    if (matchIdx !== -1) {
      matchedIndices.add(matchIdx);
      const cur = result[matchIdx];
      const nextQty = rv.quantity !== undefined ? rv.quantity : cur.quantity;
      const nextUnit = rv.unit || cur.unit || (nextQty !== undefined ? 'طن' : undefined);
      result[matchIdx] = {
        text: cur.text || rText,
        quantity: nextQty,
        unit: nextUnit,
        quantityText: nextQty !== undefined ? formatQuantityDisplay(nextQty, nextUnit) : cur.quantityText,
      };
    } else if (result.length < MAX_VEHICLES_PER_MOVEMENT && (rText || rv.quantity !== undefined)) {
      result.push({
        text: rText,
        quantity: rv.quantity,
        unit: rv.unit || (rv.quantity !== undefined ? 'طن' : undefined),
        quantityText:
          rv.quantity !== undefined
            ? formatQuantityDisplay(rv.quantity, rv.unit || 'طن')
            : rv.quantityText,
      });
    }
  }

  return result.slice(0, MAX_VEHICLES_PER_MOVEMENT);
}

export function summarizeTodayMovements(movements: VoiceMovement[]): TodaySummary {
  let open = 0;
  let closed = 0;
  let totalTons = 0;
  const otherUnitMap = new Map<string, number>();

  for (const m of movements) {
    if (m.status === 'open') open++;
    else closed++;
    for (const v of m.vehicles) {
      if (v.quantity === undefined || v.quantity === null || !Number.isFinite(v.quantity)) {
        continue;
      }
      const unit = (v.unit || 'طن').trim() || 'طن';
      if (normalizeArabicText(unit) === 'طن') {
        totalTons += v.quantity;
      } else {
        otherUnitMap.set(unit, (otherUnitMap.get(unit) || 0) + v.quantity);
      }
    }
  }

  const roundedTons = Math.round((totalTons + Number.EPSILON) * 1000) / 1000;
  const otherUnits = [...otherUnitMap.entries()].map(([unit, total]) => ({
    unit,
    total: Math.round((total + Number.EPSILON) * 1000) / 1000,
  }));

  return {
    total: movements.length,
    open,
    closed,
    totalTons: roundedTons,
    otherUnits,
  };
}
