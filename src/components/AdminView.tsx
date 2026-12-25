import {useCallback, useMemo, useState} from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  Clock,
  DatabaseBackup,
  Download,
  KeyRound,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Account,
  AdminKpis,
  ClientLocation,
  ExtraDay,
  MonthlySummaryRow,
  Trip,
} from '../types';
import {AnyBackupPayload, SafeMergeDiff} from '../utils/backupRestore';
import {apiPost, currentSessionToken, formatMoney, normalizePhone} from '../utils/sheetsApi';
import {
  PlaceAliasesMap,
  findDuplicatePlaceGroups,
  loadPlaceAliases,
  savePlaceAlias,
} from '../utils/arabicNormalize';
import {ConfirmModal, ConfirmModalConfig} from './ConfirmModal';
import {FleetAdminIcon} from './FleetIcons';
import {MonthInputAR} from './MonthInputAR';
import {handleFormEnterAsNext, handleFormFocusCapture} from './FormAssist';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';

interface AdminViewProps {
  user: Account;
  accounts: Account[];
  /** The «آخر فتح للبرنامج» list is for the supervisor account only. */
  showAppOpens?: boolean;
  allowance: number;
  adminKpis: AdminKpis | null;
  monthlySummary: MonthlySummaryRow[];
  summaryMonth: string;
  trips: Trip[];
  extraDays: ExtraDay[];
  queuedTrips: Trip[];
  queuedLocations: ClientLocation[];
  clientLocationsCount: number;
  pendingExtraCount: number;
  syncStatusMessage: string;
  onChangeSummaryMonth: (month: string) => Promise<void>;
  onSaveAllowance: (val: number) => Promise<boolean>;
  onAddAccount: (payload: {
    name: string;
    phone: string;
    role: 'rep' | 'admin';
  }) => Promise<boolean>;
  onResetPassword: (phone: string) => Promise<boolean>;
  onDeleteAccount: (phone: string) => Promise<boolean>;
  onSyncNow: () => Promise<boolean>;
  onOpenPendingExtraReview: () => void;
  onExportBackup: () => Promise<void>;
  onPrepareRestoreBackup: (
    file: File
  ) => Promise<{backup: AnyBackupPayload; diff: SafeMergeDiff}>;
  onExecuteRestoreBackup: (
    backup: AnyBackupPayload,
    diff: SafeMergeDiff,
    onProgress: (done: number, total: number, label: string) => void
  ) => Promise<{addedCount: number; skippedCount: number; failedCount: number}>;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

const PRIMARY_ADMIN_PHONE = '01276341407';

/** One row of the 48-hour open log, as the sheet returns it. */
interface AppOpenRow {
  id: string;
  phone: string;
  name: string;
  role: string;
  at: string;
  lat: string;
  lng: string;
  acc: string;
}

function mapsHref(lat: string, lng: string): string {
  return `https://www.google.com/maps?q=${Number(lat)},${Number(lng)}`;
}

/** The position stored with the open, when the phone had a fix. */
function openLocationOf(account: Account): {lat: number; lng: number; acc: number} | null {
  const lat = Number(account.lastSeenLat);
  const lng = Number(account.lastSeenLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const acc = Number(account.lastSeenAcc);
  return {lat, lng, acc: Number.isFinite(acc) ? Math.round(acc) : 0};
}

/** Only a recent open shows its place: an old fix is never presented as current. */
function isRecentOpen(value?: string, hours = 24): boolean {
  const at = new Date(String(value || '')).getTime();
  if (!Number.isFinite(at)) return false;
  return Date.now() - at < hours * 3600 * 1000;
}

/** «من 10 دقايق» / «امبارح 8:15 م» / a plain date for anything older. */
function formatLastSeen(value?: string): string {
  const raw = String(value || '').trim();
  if (!raw) return 'لسه مفتحش';
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return 'لسه مفتحش';
  const now = new Date();
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60000);
  if (minutes < 2) return 'دلوقتي';
  if (minutes < 60) return `من ${minutes} دقيقة`;
  const clock = `${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${
    at.getHours() >= 12 ? 'م' : 'ص'
  }`;
  if (at.toDateString() === now.toDateString()) return `النهاردة ${clock}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return `امبارح ${clock}`;
  return `${String(at.getDate()).padStart(2, '0')}-${String(at.getMonth() + 1).padStart(2, '0')}-${at.getFullYear()} · ${clock}`;
}

function lastSeenClock(value?: string): string {
  const raw = String(value || '').trim();
  if (!raw) return 'لسه مفتحش';
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return 'لسه مفتحش';
  const now = new Date();
  const clock = `${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${
    at.getHours() >= 12 ? 'م' : 'ص'
  }`;
  if (at.toDateString() === now.toDateString()) return `النهاردة ${clock}`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return `امبارح ${clock}`;
  return `${String(at.getDate()).padStart(2, '0')}-${String(at.getMonth() + 1).padStart(2, '0')} · ${clock}`;
}

function lastSeenAgo(value?: string): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return '';
  const minutes = Math.floor((Date.now() - at.getTime()) / 60000);
  if (minutes < 2) return 'دلوقتي';
  if (minutes < 60) return `من ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `من ${hours} ساعة`;
  return '';
}

function avatarSrc(raw?: string): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  const drive = value.match(
    /(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)|docs\.google\.com\/\S*?[?&]id=)([\w-]{10,})/,
  );
  if (drive) return `https://drive.google.com/thumbnail?id=${drive[1]}&sz=w240`;
  return value;
}

const AVATAR_COLORS = ['#6b102e', '#0f766e', '#7c3aed', '#b45309', '#1d4ed8', '#be123c'];

function avatarColor(name?: string): string {
  const text = String(name || '').trim();
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 997;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function RepAvatar({name, src, size = 32}: {name?: string; src?: string; size?: number}) {
  const [broken, setBroken] = useState(false);
  const url = avatarSrc(src);
  const letter = (String(name || '').trim() || '؟').slice(0, 1);
  if (url && !broken) {
    return (
      <img
        src={url}
        alt=""
        onError={() => setBroken(true)}
        style={{width: size, height: size}}
        className="rounded-full object-cover border border-[#DDD4CA] dark:border-[#3A3035] shrink-0 bg-[#F3EDE6] dark:bg-[#221B1E]"
      />
    );
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        backgroundColor: avatarColor(name),
        fontSize: Math.max(10, Math.round(size * 0.44)),
      }}
      className="rounded-full flex items-center justify-center shrink-0 font-extrabold text-white"
    >
      {letter}
    </div>
  );
}

export function AdminView({
  user,
  accounts,
  showAppOpens = false,
  allowance,
  adminKpis,
  monthlySummary,
  summaryMonth,
  trips,
  extraDays,
  queuedTrips,
  queuedLocations,
  clientLocationsCount,
  pendingExtraCount,
  syncStatusMessage,
  onChangeSummaryMonth,
  onSaveAllowance,
  onAddAccount,
  onResetPassword,
  onDeleteAccount,
  onSyncNow,
  onOpenPendingExtraReview,
  onExportBackup,
  onPrepareRestoreBackup,
  onExecuteRestoreBackup,
  onToast,
}: AdminViewProps) {
  const [allowanceInput, setAllowanceInput] = useState(Number(allowance).toFixed(2));
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<'rep' | 'admin'>('rep');
  const [chartMetric, setChartMetric] = useState<'days' | 'allowance'>('days');
  const [busy, setBusy] = useState(false);
  // «آخر ظهور في البرنامج» opens as its own view from the top of the screen.
  const [appOpensOpen, setAppOpensOpen] = useState(false);
  const [appLogOpen, setAppLogOpen] = useState(false);
  const [appLogRows, setAppLogRows] = useState<AppOpenRow[]>([]);
  const [appLogLoading, setAppLogLoading] = useState(false);
  const [appLogError, setAppLogError] = useState('');
  const [appLogPerson, setAppLogPerson] = useState('');
  const [appLogPersonName, setAppLogPersonName] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
  const [placeAliases, setPlaceAliases] = useState<PlaceAliasesMap>(() => loadPlaceAliases());
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    backup: AnyBackupPayload;
    diff: SafeMergeDiff;
  } | null>(null);
  const [restoreProgress, setRestoreProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);
  const [lastRestoreResult, setLastRestoreResult] = useState<{
    addedCount: number;
    skippedCount: number;
    failedCount: number;
  } | null>(null);

  const monthQueuedTrips = queuedTrips.filter(
    (t) => !summaryMonth || String(t.date || '').slice(0, 7) === summaryMonth
  );
  const kpis = adminKpis || {
    monthTripsCount: monthlySummary.reduce((s, r) => s + Number(r.days || 0), 0),
    monthAllowanceTotal: monthlySummary.reduce((s, r) => s + Number(r.allowance || 0), 0),
    locationsCount: clientLocationsCount,
  };
  const totalTrips = Number(kpis.monthTripsCount || 0) + monthQueuedTrips.length;
  const totalAllowance =
    Number(kpis.monthAllowanceTotal || 0) +
    monthQueuedTrips.reduce((s, t) => s + Number(t.allowance || 0), 0);
  const totalLocations =
    Number(kpis.locationsCount ?? clientLocationsCount) + queuedLocations.length;

  // Newest app open first; accounts that never opened it sink to the bottom.
  const appOpenRows = useMemo(() => {
    const stampOf = (account: Account): number => {
      const parsed = new Date(String(account.lastSeenAt || '')).getTime();
      return Number.isFinite(parsed) ? parsed : 0;
    };
    return accounts
      .slice()
      .sort((a, b) => {
        const diff = stampOf(b) - stampOf(a);
        if (diff !== 0) return diff;
        return String(a.name || '').localeCompare(String(b.name || ''), 'ar');
      });
  }, [accounts]);

  const repChartRows = useMemo(() => {
    const map = new Map<string, {repName: string; repPhone: string; days: number; allowance: number}>();
    for (const row of monthlySummary) {
      const key = normalizePhone(row.repPhone) || row.repName;
      map.set(key, {
        repName: row.repName || row.repPhone,
        repPhone: row.repPhone,
        days: Number(row.days || 0),
        allowance: Number(row.allowance || 0),
      });
    }
    for (const qt of monthQueuedTrips) {
      const key = normalizePhone(qt.ownerPhone || qt.repPhone) || qt.repName;
      const prev = map.get(key) || {
        repName: qt.repName || qt.ownerPhone || 'مندوب',
        repPhone: qt.ownerPhone || '',
        days: 0,
        allowance: 0,
      };
      map.set(key, {
        ...prev,
        days: prev.days + 1,
        allowance: prev.allowance + Number(qt.allowance || 0),
      });
    }
    return [...map.values()].sort((a, b) =>
      chartMetric === 'days' ? b.days - a.days : b.allowance - a.allowance
    );
  }, [monthlySummary, monthQueuedTrips, chartMetric]);

  const maxRepValue = useMemo(() => {
    const vals = repChartRows.map((r) => (chartMetric === 'days' ? r.days : r.allowance));
    return Math.max(1, ...vals);
  }, [repChartRows, chartMetric]);

  const topPlaces = useMemo(() => {
    const all = [...monthQueuedTrips, ...trips].filter(
      (t) => !summaryMonth || String(t.date || '').slice(0, 7) === summaryMonth
    );
    const counts = new Map<string, number>();
    for (const t of all) {
      const place = String(t.place || '').trim();
      if (!place) continue;
      counts.set(place, (counts.get(place) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [monthQueuedTrips, trips, summaryMonth]);

  const extraBreakdown = useMemo(() => {
    const filtered = extraDays.filter(
      (e) => !summaryMonth || String(e.date || '').slice(0, 7) === summaryMonth
    );
    return {
      approved: filtered.filter((e) => e.status === 'approved').length,
      pending: filtered.filter((e) => e.status === 'pending').length,
      rejected: filtered.filter((e) => e.status === 'rejected').length,
    };
  }, [extraDays, summaryMonth]);

  const currentIsPrimary = normalizePhone(user.phone) === PRIMARY_ADMIN_PHONE;

  const loadAppLog = useCallback(async () => {
    const token = currentSessionToken();
    if (!token) {
      setAppLogError('سجل الدخول الأول عشان تشوف سجل الفتحات.');
      return;
    }
    setAppLogLoading(true);
    setAppLogError('');
    try {
      const res = await apiPost<{ok: boolean; opens: AppOpenRow[]}>('list_app_opens', {hours: 48}, token);
      if (!res?.ok) throw new Error('تعذر تحميل سجل الفتحات.');
      setAppLogRows(Array.isArray(res.opens) ? res.opens : []);
    } catch (err: any) {
      setAppLogError(err?.message || 'تعذر تحميل سجل الفتحات.');
    } finally {
      setAppLogLoading(false);
    }
  }, []);

  const openAppLogFor = useCallback(
    (phone: string, name: string) => {
      setAppLogPerson(phone);
      setAppLogPersonName(name);
      setAppOpensOpen(false);
      setAppLogOpen(true);
      void loadAppLog();
    },
    [loadAppLog]
  );

  const appLogPeople = useMemo(() => {
    const map = new Map<string, {phone: string; name: string; count: number}>();
    for (const row of appLogRows) {
      const key = normalizePhone(row.phone);
      const entry = map.get(key);
      if (entry) entry.count += 1;
      else map.set(key, {phone: key, name: row.name || key, count: 1});
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [appLogRows]);

  const avatarByPhone = useMemo(() => {
    const map = new Map<string, string>();
    for (const account of accounts) {
      const key = normalizePhone(account.phone);
      if (key && String(account.avatar || '').trim()) map.set(key, String(account.avatar).trim());
    }
    return map;
  }, [accounts]);

  const appLogVisible = useMemo(
    () => (appLogPerson ? appLogRows.filter((row) => normalizePhone(row.phone) === appLogPerson) : appLogRows),
    [appLogRows, appLogPerson]
  );

  const appOpensCount = useMemo(
    () => appOpenRows.filter((account) => String(account.lastSeenAt || '').trim()).length,
    [appOpenRows]
  );

  return (
    <div className="space-y-6">
      <ScreenBanner spec={SCREEN_BANNERS.admin} />

      {/* First thing on the screen: the app-opens list, for the supervisor only */}
      {showAppOpens && (
        <button
          type="button"
          onClick={() => setAppOpensOpen(true)}
          className="w-full text-start rounded-3xl border-2 border-[#6b102e]/70 dark:border-[#DFC484]/50 bg-white dark:bg-[#161214] px-3 py-3 sm:px-4 sm:py-3.5 flex items-center gap-3"
        >
          <span className="w-11 h-11 shrink-0 rounded-2xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#E7A9BE] dark:border-[#881337] text-[#6b102e] dark:text-amber-300 inline-flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-extrabold leading-tight text-[#1E1A18] dark:text-[#F5F2F0]">
              آخر ظهور في البرنامج
            </span>
            <span className="mt-0.5 block text-[11px] font-bold leading-tight text-[#4A433E] dark:text-[#D0C7BF]">
              مين فتح البرنامج وامتى
            </span>
          </span>
          <span className="shrink-0 px-2 py-1 rounded-lg bg-[#6b102e]/10 dark:bg-[#DFC484]/20 text-[#6b102e] dark:text-[#DFC484] text-[10.5px] font-extrabold font-mono-tabular">
            {appOpensCount} من {accounts.length}
          </span>
          <ChevronLeft className="w-4 h-4 shrink-0 text-[#6b102e] dark:text-[#DFC484]" />
        </button>
      )}

      {/* Where the app was opened from, over the last 48 hours */}
      {showAppOpens && (
        <button
          type="button"
          onClick={() => {
            setAppLogPerson('');
            setAppLogPersonName('');
            setAppLogOpen(true);
            void loadAppLog();
          }}
          className="w-full text-start rounded-3xl border-2 border-[#0f766e]/60 dark:border-[#5EEAD4]/40 bg-white dark:bg-[#161214] px-3 py-3 sm:px-4 sm:py-3.5 flex items-center gap-3"
        >
          <span className="w-11 h-11 shrink-0 rounded-2xl bg-[#ECFDF5] dark:bg-[#0E241A] border border-[#7BD8AF] dark:border-emerald-700 text-[#0f766e] dark:text-emerald-300 inline-flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-extrabold leading-tight text-[#1E1A18] dark:text-[#F5F2F0]">
              سجل الفتحات · 48 ساعة
            </span>
            <span className="mt-0.5 block text-[11px] font-bold leading-tight text-[#4A433E] dark:text-[#D0C7BF]">
              كل مكان فتح فيه البرنامج
            </span>
          </span>
          <ChevronLeft className="w-4 h-4 shrink-0 text-[#0f766e] dark:text-emerald-300" />
        </button>
      )}

      {/* KPIs Strip */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#C8BFB6] dark:border-[#3A3035] rounded-2xl p-2.5 sm:p-4 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="bg-white dark:bg-[#161214] border-2 border-[#881337] dark:border-amber-400 rounded-2xl p-3 sm:p-5 shadow-2xs">
          <span className="text-xs font-extrabold text-[#6b102e] dark:text-amber-300">
            رحلات الشهر
          </span>
          <strong className="mt-2 block text-2xl font-extrabold font-mono-tabular text-[#6b102e] dark:text-amber-400">
            {totalTrips}
          </strong>
        </div>

        <div className="bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-3 sm:p-5 shadow-2xs">
          <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
            إجمالي بدلات الشهر
          </span>
          <strong className="mt-2 block text-2xl font-extrabold font-mono-tabular text-[#1E1A18] dark:text-[#F5F2F0]">
            {formatMoney(totalAllowance)}
          </strong>
        </div>

        <div className="bg-white dark:bg-[#161214] border-2 border-red-600 dark:border-red-500 rounded-2xl p-3 sm:p-5 flex flex-col justify-between gap-2 shadow-2xs">
          <div>
            <span className="text-xs font-extrabold text-red-700 dark:text-red-400">
              أيام إضافية للمراجعة
            </span>
            <strong className="mt-1 block text-2xl font-extrabold font-mono-tabular text-red-700 dark:text-red-400">
              {pendingExtraCount}
            </strong>
          </div>
          <button
            type="button"
            disabled={pendingExtraCount <= 0}
            onClick={onOpenPendingExtraReview}
            className="self-start px-3 py-1 text-xs font-bold bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-200 rounded-lg disabled:opacity-40"
          >
            مراجعة الآن
          </button>
        </div>

        <div className="bg-white dark:bg-[#161214] border-2 border-teal-600 dark:border-teal-400 rounded-2xl p-3 sm:p-5 shadow-2xs">
          <span className="text-xs font-extrabold text-teal-800 dark:text-teal-300">
            مواقع العملاء المحفوظة
          </span>
          <strong className="mt-2 block text-2xl font-extrabold font-mono-tabular text-teal-700 dark:text-teal-400">
            {totalLocations}
          </strong>
        </div>
      </section>

      {/* Feature #5: Monthly Performance Report & Visual Charts */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-2.5 sm:p-5 space-y-4 sm:space-y-5">
        <div className="bg-white dark:bg-[#161214] border-2 border-indigo-400/70 dark:border-indigo-700 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#F3D3DF] dark:border-[#4D1E2F] flex items-center justify-center text-[#6b102e] dark:text-amber-400">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                تقرير الأداء الشهري والرسوم البيانية
              </h2>
              <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
                مقارنة نشاط المناديب وأكثر المناطق تجميعاً خلال الشهر
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <MonthInputAR
              ariaLabel="اختر الشهر لتقرير الأداء"
              value={summaryMonth}
              onChange={onChangeSummaryMonth}
            />
            <div className="inline-flex rounded-lg border border-[#DDD4CA] dark:border-[#3A3035] overflow-hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => setChartMetric('days')}
                className={`px-3 py-1.5 transition-colors ${
                  chartMetric === 'days'
                    ? 'bg-[#6b102e] text-white'
                    : 'bg-transparent text-[#3E3834] dark:text-[#D0C7BF]'
                }`}
              >
                الرحلات
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('allowance')}
                className={`px-3 py-1.5 transition-colors ${
                  chartMetric === 'allowance'
                    ? 'bg-[#6b102e] text-white'
                    : 'bg-transparent text-[#3E3834] dark:text-[#D0C7BF]'
                }`}
              >
                البدلات
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Rep Performance Horizontal Bar Chart */}
          <div className="lg:col-span-7 bg-white dark:bg-[#161214] border-2 border-[#881337]/70 dark:border-[#881337] rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#6b102e] dark:text-amber-300">
              أداء المناديب ({chartMetric === 'days' ? 'عدد الرحلات' : 'إجمالي بدل السفر'})
            </h3>

            {repChartRows.length === 0 ? (
              <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] py-6 text-center bg-[#FAF8F5] dark:bg-[#1E191B] rounded-xl">
                لا توجد رحلات مسجلة لهذا الشهر بعد.
              </p>
            ) : (
              <div className="space-y-3">
                {repChartRows.map((row) => {
                  const val = chartMetric === 'days' ? row.days : row.allowance;
                  const pct = Math.max(4, Math.round((val / maxRepValue) * 100));
                  return (
                    <div key={row.repPhone || row.repName} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                          {row.repName}
                        </span>
                        <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400 shrink-0">
                          {row.days} رحلة · {formatMoney(row.allowance)}
                        </span>
                      </div>
                      <div className="h-2.5 w-full bg-[#EFEAE3] dark:bg-[#261F23] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${pct}%`,
                            background: 'linear-gradient(90deg, #6b102e, #d97706)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Top Regions + Extra Days Status Breakdown */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#161214] border-2 border-teal-600 dark:border-teal-400 space-y-3">
              <h3 className="text-sm font-extrabold text-teal-800 dark:text-teal-300 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>أكثر المناطق نشاطاً في الشهر</span>
              </h3>
              {topPlaces.length === 0 ? (
                <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
                  تظهر المناطق هنا بعد مزامنة سجل الرحلات.
                </p>
              ) : (
                <div className="space-y-2">
                  {topPlaces.map(([placeName, count]) => {
                    const maxP = topPlaces[0][1] || 1;
                    const pPct = Math.max(8, Math.round((count / maxP) * 100));
                    return (
                      <div key={placeName} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold truncate">{placeName}</span>
                          <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                            {count}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#E7DFD5] dark:bg-[#2E262A] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-teal-600 dark:bg-teal-400 rounded-full"
                            style={{width: `${pPct}%`}}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 space-y-2.5">
              <h3 className="text-sm font-extrabold text-amber-800 dark:text-amber-300">
                ملخص حالات الأيام الإضافية
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                  <span className="block text-xs text-emerald-800 dark:text-emerald-300">
                    مقبول
                  </span>
                  <strong className="text-sm font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    {extraBreakdown.approved}
                  </strong>
                </div>
                <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                  <span className="block text-xs text-amber-800 dark:text-amber-300">
                    معلّق
                  </span>
                  <strong className="text-sm font-extrabold font-mono-tabular text-amber-700 dark:text-amber-400">
                    {extraBreakdown.pending}
                  </strong>
                </div>
                <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900">
                  <span className="block text-xs text-red-800 dark:text-red-300">
                    مرفوض
                  </span>
                  <strong className="text-sm font-extrabold font-mono-tabular text-red-700 dark:text-red-400">
                    {extraBreakdown.rejected}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Default Allowance */}
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-2.5 sm:p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <FleetAdminIcon className="w-5 h-5 text-amber-700 dark:text-amber-400" />
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              بدل السفر الافتراضي
            </h2>
          </div>

          <div
            onFocusCapture={handleFormFocusCapture}
            className="bg-white dark:bg-[#161214] border-2 border-amber-400 dark:border-amber-600 rounded-2xl p-4 flex flex-wrap items-end gap-3"
          >
            <label className="flex-1 min-w-[180px] space-y-2">
              <span className="block text-base font-extrabold text-amber-900 dark:text-amber-300">
                قيمة البدل (جنيه)
              </span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={allowanceInput}
                onChange={(e) => setAllowanceInput(e.target.value)}
                className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-500"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const val = Number(allowanceInput);
                if (!Number.isFinite(val) || val < 0) {
                  onToast('أدخل قيمة بدل صحيحة.', 'warning');
                  return;
                }
                setBusy(true);
                try {
                  await onSaveAllowance(val);
                } finally {
                  setBusy(false);
                }
              }}
              data-instant-tap="true"
              className="px-5 py-3 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl min-h-[48px]"
            >
              حفظ البدل
            </button>
          </div>
        </section>

        {/* Sync Control */}
        <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-sky-600 dark:border-sky-400 rounded-2xl p-2.5 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              مزامنة البيانات
            </h2>
            <p className="text-xs font-semibold text-[#3E3834] dark:text-[#D5CCC4] bg-white dark:bg-[#161214] border-2 border-sky-400/70 dark:border-sky-700 rounded-xl p-3.5">
              {syncStatusMessage}
            </p>
          </div>
          <button
            type="button"
            onClick={onSyncNow}
            className="self-start px-4 py-2.5 text-sm font-extrabold border-2 border-sky-600 dark:border-sky-400 bg-white dark:bg-[#161214] text-sky-800 dark:text-sky-300 rounded-xl inline-flex items-center gap-1.5 hover:bg-sky-50 dark:hover:bg-sky-950/30 min-h-[44px]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>مزامنة الآن</span>
          </button>
        </section>
      </div>

      {/* Add Account Form */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-emerald-600 dark:border-emerald-400 rounded-2xl p-2.5 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <UserPlus className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            إضافة مندوب أو مشرف
          </h2>
        </div>

        <form
          onKeyDown={handleFormEnterAsNext}
          onFocusCapture={handleFormFocusCapture}
          onSubmit={async (e) => {
            e.preventDefault();
            const phone = normalizePhone(newPhone);
            if (!newName.trim() || phone.length < 10) {
              onToast('أدخل اسمًا ورقم تليفون صحيحًا.', 'warning');
              return;
            }
            setBusy(true);
            try {
              const ok = await onAddAccount({
                name: newName.trim(),
                phone,
                role: newRole,
              });
              if (ok) {
                setNewName('');
                setNewPhone('');
              }
            } finally {
              setBusy(false);
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-4 gap-3.5 items-end"
        >
          <label className="block bg-white dark:bg-[#161214] border-2 border-emerald-600 dark:border-emerald-400 rounded-2xl p-3 space-y-2">
            <span className="block text-base font-extrabold text-emerald-800 dark:text-emerald-300">
              الاسم
            </span>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="اسم المندوب"
              className="w-full px-4 py-3 min-h-[48px] text-base font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-emerald-600"
            />
          </label>
          <label className="block bg-white dark:bg-[#161214] border-2 border-sky-600 dark:border-sky-400 rounded-2xl p-3 space-y-2">
            <span className="block text-base font-extrabold text-sky-800 dark:text-sky-300">
              رقم التليفون
            </span>
            <input
              type="tel"
              inputMode="numeric"
              required
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="01xxxxxxxxx"
              className="w-full px-4 py-3 min-h-[48px] text-base font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-sky-600"
            />
          </label>
          <label className="block bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-3 space-y-2">
            <span className="block text-base font-extrabold text-amber-800 dark:text-amber-300">
              نوع الحساب
            </span>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as 'rep' | 'admin')}
              className="w-full px-4 py-3 min-h-[48px] text-base font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-amber-500"
            >
              <option value="rep">مندوب</option>
              <option value="admin">مشرف</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-3 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] border-2 border-[#881337] disabled:opacity-50 rounded-2xl min-h-[58px]"
          >
            إضافة الحساب
          </button>
        </form>
      </section>

      {/* Registered Accounts List */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-2.5 sm:p-5 space-y-4">
        <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
          الحسابات المسجلة ({accounts.length})
        </h2>

        <ul className="space-y-3">
          {accounts.map((account) => {
            const isPrimary = normalizePhone(account.phone) === PRIMARY_ADMIN_PHONE;
            const lockReset =
              (isPrimary && !currentIsPrimary) ||
              (account.role === 'admin' && !currentIsPrimary);
            const lockDelete =
              normalizePhone(account.phone) === normalizePhone(user.phone) ||
              isPrimary ||
              (account.role === 'admin' && !currentIsPrimary);

            return (
              <li
                key={account.id}
                className="p-3.5 rounded-2xl bg-white dark:bg-[#161214] border-2 border-indigo-400/70 dark:border-indigo-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <RepAvatar name={account.name} src={account.avatar} size={36} />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                      {account.name}
                    </p>
                    <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] font-mono-tabular">
                      {account.phone} · {account.role === 'admin' ? 'مشرف' : 'مندوب'}
                      {account.firstLogin ? ' · يحتاج لإنشاء رقم سري' : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={lockReset}
                    onClick={() => {
                      setConfirmModal({
                        requireAdminPin: true,
                        title: 'تأكيد تصفير الرقم السري',
                        message: `هتلغي الرقم السري لحساب «${account.name}» (${account.phone}). عند الدخول القادم سيتعيّن عليه تعيين رقم سري جديد. متأكد؟`,
                        confirmLabel: 'نعم، صفّر الرقم السري',
                        tone: 'warning',
                        onConfirm: async () => {
                          setConfirmModal(null);
                          await onResetPassword(account.phone);
                        },
                      });
                    }}
                    className="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>تصفير الرقم السري</span>
                  </button>

                  <button
                    type="button"
                    disabled={lockDelete}
                    onClick={() => {
                      setConfirmModal({
                        requireAdminPin: true,
                        title: 'تأكيد حذف الحساب',
                        message: `هتحذف حساب «${account.name}» (${account.phone} · ${account.role === 'admin' ? 'مشرف' : 'مندوب'}) نهائياً من النظام. متأكد؟`,
                        confirmLabel: 'نعم، احذف الحساب',
                        onConfirm: async () => {
                          setConfirmModal(null);
                          await onDeleteAccount(account.phone);
                        },
                      });
                    }}
                    className="px-3 py-1.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Local Canonical Place Duplicate Merger (no sheet changes) */}
      {(() => {
        const duplicateGroups = findDuplicatePlaceGroups(
          [
            ...trips.map((t) => t.place),
            ...queuedTrips.map((t) => t.place),
            ...queuedLocations.map((l) => l.place),
          ],
          placeAliases
        );
        return (
          <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-teal-600 dark:border-teal-400 rounded-2xl p-2.5 sm:p-5 space-y-3">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  اقتراحات توحيد أسماء الأماكن المكررة ({duplicateGroups.length})
                </h2>
                <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] mt-0.5">
                  توحيد محلي فقط دون تعديل Google Sheets — اختر الشكل القياسي ليُستخدم في التقارير والاقتراحات والإدخالات الجديدة.
                </p>
              </div>
            </div>

            {duplicateGroups.length === 0 ? (
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-white dark:bg-[#161214] border border-emerald-200 dark:border-emerald-900 rounded-xl p-3">
                لا توجد أسماء أماكن مكررة حالياً بعد التطبيع العربي.
              </p>
            ) : (
              <div className="space-y-2.5">
                {duplicateGroups.map((group) => (
                  <div
                    key={group.normKey}
                    className="p-3 rounded-xl bg-white dark:bg-[#161214] border border-teal-300 dark:border-teal-800 space-y-2"
                  >
                    <p className="text-xs font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      المعتمد حالياً:{' '}
                      <span className="text-teal-700 dark:text-teal-300">
                        {group.currentCanonical}
                      </span>{' '}
                      <span className="text-[#4A433E] dark:text-[#D0C7BF] font-mono-tabular">
                        ({group.totalCount} سجل)
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {group.variants.map((variant) => {
                        const isSelected = group.currentCanonical === variant.label;
                        return (
                          <button
                            key={variant.label}
                            type="button"
                            onClick={() => {
                              const next = savePlaceAlias(group.normKey, variant.label);
                              setPlaceAliases(next);
                              onToast(
                                `تم اعتماد «${variant.label}» كاسم قياسي محلياً.`,
                                'success'
                              );
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border inline-flex items-center gap-1.5 transition-colors ${
                              isSelected
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-[#FAF8F5] dark:bg-[#1E191B] text-[#1E1A18] dark:text-[#F5F2F0] border-[#DDD4CA] dark:border-[#3A3035] hover:border-teal-500'
                            }`}
                          >
                            {isSelected && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                            <span>{variant.label}</span>
                            <span className="opacity-75 font-mono-tabular">
                              ({variant.count})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* Admin Backup & Safe Merge Restore */}
      <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#881337] dark:border-[#881337] rounded-2xl p-2.5 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/20 flex items-center justify-center shrink-0">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                النسخ الاحتياطي ونقل البيانات (دمج آمن)
              </h2>
              <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] mt-0.5">
                تصدير نسخة كاملة من الحسابات والرحلات والأيام الإضافية والتسويات والمواقع، أو استرجاعها لبرنامج آخر — إضافة غير الموجود فقط دون استبدال الموجود.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={backupBusy || restoreBusy}
            onClick={async () => {
              setBackupBusy(true);
              try {
                await onExportBackup();
              } finally {
                setBackupBusy(false);
              }
            }}
            className="py-3 px-4 text-xs sm:text-sm font-extrabold text-white bg-gradient-to-l from-[#6b102e] to-[#881337] hover:opacity-95 disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-2 shadow-sm min-h-[46px]"
          >
            <Download className="w-4 h-4 text-amber-300" />
            <span>{backupBusy ? 'جاري تجهيز النسخة الاحتياطية...' : 'عمل نسخة احتياطية كاملة (JSON)'}</span>
          </button>

          <label
            className={`py-3 px-4 text-xs sm:text-sm font-extrabold border-2 border-dashed border-[#6b102e]/40 dark:border-amber-400/40 bg-[#FDF2F6]/60 dark:bg-[#2C141E]/50 text-[#6b102e] dark:text-amber-300 hover:bg-[#FDF2F6] dark:hover:bg-[#2C141E] rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer min-h-[46px] ${
              backupBusy || restoreBusy ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>استرجاع نسخة احتياطية (دمج آمن)</span>
            <input
              type="file"
              accept=".json,application/json"
              disabled={backupBusy || restoreBusy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setLastRestoreResult(null);
                setBackupBusy(true);
                try {
                  const prepared = await onPrepareRestoreBackup(file);
                  setPendingRestore({
                    fileName: file.name,
                    ...prepared,
                  });
                } catch (err: any) {
                  onToast(err?.message || 'تعذر قراءة ملف النسخة الاحتياطية.', 'error', 6000);
                } finally {
                  setBackupBusy(false);
                }
              }}
              className="hidden"
            />
          </label>
        </div>

        {/* Safe Merge Preview Panel */}
        {pendingRestore && (() => {
          const d = pendingRestore.diff;
          const extraOtherNew =
            d.newExtraDaysCount +
            d.newCloseDaysCount +
            d.newSettlementsCount +
            d.newDispatchesCount +
            d.newDailyClosings.length +
            d.newBasculeEntries.length;
          const extraOtherSkipped =
            d.skippedCounts.extraDays +
            d.skippedCounts.closeDays +
            d.skippedCounts.settlements +
            d.skippedCounts.dispatches +
            d.skippedCounts.dailyClosings +
            d.skippedCounts.basculeEntries;
          const totalNew =
            d.newAccountsCount +
            d.newLocationsCount +
            d.newTripsCount +
            extraOtherNew;
          const totalSkipped =
            d.skippedCounts.accounts +
            d.skippedCounts.locations +
            d.skippedCounts.trips +
            extraOtherSkipped;

          return (
            <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[#6b102e] dark:text-amber-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>معاينة الدمج الآمن — {pendingRestore.fileName}</span>
                  {d.isNativeSheetsBackup && (
                    <span className="px-2 py-0.5 text-xs rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                      نسخة Google Sheets أصلية
                    </span>
                  )}
                </div>
                {!restoreBusy && (
                  <button
                    type="button"
                    onClick={() => setPendingRestore(null)}
                    className="p-1 text-[#4A433E] hover:text-[#1E1A18] dark:hover:text-white rounded-lg"
                    aria-label="إلغاء المعاينة"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428]">
                  <span className="text-[#4A433E] dark:text-[#D0C7BF] block">حسابات جديدة</span>
                  <strong className="text-sm font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    +{d.newAccountsCount}
                  </strong>
                  <span className="text-xs text-[#4F4742] block">تخطي {d.skippedCounts.accounts}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428]">
                  <span className="text-[#4A433E] dark:text-[#D0C7BF] block">رحلات جديدة</span>
                  <strong className="text-sm font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    +{d.newTripsCount}
                  </strong>
                  <span className="text-xs text-[#4F4742] block">تخطي {d.skippedCounts.trips}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428]">
                  <span className="text-[#4A433E] dark:text-[#D0C7BF] block">مواقع عملاء جديدة</span>
                  <strong className="text-sm font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    +{d.newLocationsCount}
                  </strong>
                  <span className="text-xs text-[#4F4742] block">تخطي {d.skippedCounts.locations}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#141012] border border-[#E5DDD5] dark:border-[#2C2428]">
                  <span className="text-[#4A433E] dark:text-[#D0C7BF] block">تقفيل / إضافي / تسويات</span>
                  <strong className="text-sm font-mono-tabular text-emerald-700 dark:text-emerald-400">
                    +{extraOtherNew}
                  </strong>
                  <span className="text-xs text-[#4F4742] block">
                    تخطي {extraOtherSkipped}
                  </span>
                </div>
              </div>

              {restoreProgress && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-[#6b102e] dark:text-amber-300">
                    <span>{restoreProgress.label}</span>
                    <span className="font-mono-tabular">
                      {restoreProgress.done} / {restoreProgress.total}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-[#E5DDD5] dark:bg-[#2C2428] overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-200 rounded-full"
                      style={{
                        width: `${
                          restoreProgress.total > 0
                            ? Math.min(100, Math.round((restoreProgress.done / restoreProgress.total) * 100))
                            : 100
                        }%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs font-semibold text-[#3E3834] dark:text-[#DBD2CA]">
                  {totalNew > 0 || (d.isNativeSheetsBackup && d.newSettingsCount > 0)
                    ? `سيتم إضافة ${totalNew} سجل جديد وتخطي ${totalSkipped} سجل موجود مسبقاً دون المساس به.`
                    : `جميع السجلات (${totalSkipped}) موجودة بالفعل — لا توجد بيانات جديدة للدمج.`}
                </span>
                <div className="flex items-center gap-2">
                  {(totalNew > 0 || (d.isNativeSheetsBackup && d.newSettingsCount > 0)) && (
                    <button
                      type="button"
                      disabled={restoreBusy}
                      onClick={() => {
                        setConfirmModal({
                          requireAdminPin: true,
                          title: 'تأكيد الدمج من النسخة الاحتياطية',
                          message: `هيتم إضافة ${totalNew} سجل جديد من النسخة الاحتياطية، والسجلات الموجودة مش هتتغير. متأكد؟`,
                          confirmLabel: 'نعم، ابدأ الدمج',
                          tone: 'warning',
                          onConfirm: async () => {
                            setConfirmModal(null);
                            setRestoreBusy(true);
                            setRestoreProgress({
                              done: 0,
                              total: Math.max(1, totalNew),
                              label: 'بدء الدمج الآمن...',
                            });
                            try {
                              const res = await onExecuteRestoreBackup(
                                pendingRestore.backup,
                                pendingRestore.diff,
                                (done, total, label) => setRestoreProgress({done, total, label})
                              );
                              setLastRestoreResult(res);
                              setPendingRestore(null);
                              setRestoreProgress(null);
                            } finally {
                              setRestoreBusy(false);
                            }
                          },
                        });
                      }}
                      className="px-4 py-2 text-xs font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl"
                    >
                      {restoreBusy ? 'جاري الدمج...' : 'تأكيد الدمج الآمن الآن'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={restoreBusy}
                    onClick={() => setPendingRestore(null)}
                    className="px-3 py-2 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {lastRestoreResult && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              اكتمل الدمج الآمن: تمت إضافة {lastRestoreResult.addedCount} سجل جديد، وتخطي{' '}
              {lastRestoreResult.skippedCount} سجل موجود مسبقاً
              {lastRestoreResult.failedCount > 0
                ? `، وتعذر إرسال ${lastRestoreResult.failedCount} سجل.`
                : '.'}
            </span>
          </div>
        )}
      </section>

      {/* «سجل الفتحات» as its own view */}
      {showAppOpens && appLogOpen && (
        <div className="fixed inset-0 z-[70] bg-[#FBF8F4] dark:bg-[#0D0A0B] overflow-y-auto">
          <div className="max-w-3xl mx-auto px-3 pt-3 pb-28 space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAppLogOpen(false)}
                className="h-9 px-3 rounded-xl border-2 border-[#DDD4CA] dark:border-[#3A3035] bg-white dark:bg-[#161214] text-[#6b102e] dark:text-[#DFC484] text-[12px] font-extrabold inline-flex items-center gap-1"
              >
                <ArrowRight className="w-4 h-4" />
                <span>رجوع</span>
              </button>
              <h2 className="text-[15px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                سجل الفتحات · 48 ساعة
              </h2>
            </div>

            <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setAppLogPerson('')}
                className={`shrink-0 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold ${
                  appLogPerson === ''
                    ? 'bg-[#6b102e] text-white border-[#6b102e]'
                    : 'bg-white dark:bg-[#1C1A1B] text-[#4A433E] dark:text-[#D0C7BF] border-[#DDD4CA] dark:border-[#3A3035]'
                }`}
              >
                الكل ({appLogRows.length})
              </button>
              {appLogPerson && !appLogPeople.some((person) => person.phone === appLogPerson) && (
                <button
                  type="button"
                  onClick={() => setAppLogPerson(appLogPerson)}
                  className="shrink-0 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold bg-[#6b102e] text-white border-[#6b102e]"
                >
                  {appLogPersonName || appLogPerson} (0)
                </button>
              )}
              {appLogPeople.map((person) => (
                <button
                  key={person.phone}
                  type="button"
                  onClick={() => setAppLogPerson(person.phone)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border-2 px-2.5 py-1.5 text-[11px] font-extrabold ${
                    appLogPerson === person.phone
                      ? 'bg-[#6b102e] text-white border-[#6b102e]'
                      : 'bg-white dark:bg-[#1C1A1B] text-[#4A433E] dark:text-[#D0C7BF] border-[#DDD4CA] dark:border-[#3A3035]'
                  }`}
                >
                  <RepAvatar name={person.name} src={avatarByPhone.get(person.phone)} size={18} />
                  <span>
                    {person.name} ({person.count})
                  </span>
                </button>
              ))}
            </div>

            {appLogError && (
              <div className="rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-[12px] font-extrabold text-rose-800 dark:text-rose-200">
                {appLogError}
              </div>
            )}

            {appLogLoading && appLogRows.length === 0 && !appLogError && (
              <div className="flex items-center justify-center gap-2 py-8 text-[12px] font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
                <RefreshCw className="w-4 h-4 animate-spin" />
                جاري تحميل سجل الفتحات...
              </div>
            )}

            {!appLogLoading && !appLogError && appLogVisible.length === 0 && (
              <div className="rounded-2xl border-2 border-dashed border-[#DDD4CA] dark:border-[#3A3035] px-4 py-8 text-center">
                <p className="text-[12px] font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
                  {appLogPerson
                    ? `مفيش فتحات لـ ${appLogPersonName || appLogPerson} في آخر 48 ساعة.`
                    : 'مفيش فتحات في آخر 48 ساعة.'}
                </p>
              </div>
            )}

            <ul className="space-y-2">
              {appLogVisible.map((row) => (
                <li
                  key={row.id}
                  className="rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] bg-white dark:bg-[#161214] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <RepAvatar name={row.name} src={avatarByPhone.get(normalizePhone(row.phone))} size={30} />
                    <div className="min-w-0">
                    <p className="truncate text-[13px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {row.name || row.phone}
                    </p>
                    <p
                      className="text-[10px] font-bold text-[#4A433E] dark:text-[#D0C7BF] font-mono-tabular"
                      dir="ltr"
                    >
                      {row.phone}
                    </p>
                    </div>
                  </div>
                  <span className="shrink-0 flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold border ${
                        row.role === 'admin'
                          ? 'bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border-[#E7A9BE] dark:border-[#881337]'
                          : 'bg-[#F3EDE6] dark:bg-[#221B1E] text-[#4A433E] dark:text-[#D0C7BF] border-[#DDD4CA] dark:border-[#3A3035]'
                      }`}
                    >
                      {row.role === 'admin' ? 'مشرف' : 'مندوب'}
                    </span>
                    <span className="text-[11px] font-extrabold text-[#6b102e] dark:text-amber-300">
                      {formatLastSeen(row.at)}
                    </span>
                    {String(row.lat || '').trim() && String(row.lng || '').trim() ? (
                      <a
                        href={mapsHref(row.lat, row.lng)}
                        target="_blank"
                        rel="noreferrer"
                        title={`${row.lat}, ${row.lng}${row.acc ? ` · ±${row.acc}م` : ''}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[#DDD4CA] dark:border-[#3A3035] bg-[#F3EDE6] dark:bg-[#221B1E] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#6b102e] dark:text-[#DFC484]"
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>الموقع</span>
                      </a>
                    ) : (
                      <span className="text-[9.5px] font-bold text-[#8B8178] dark:text-[#7A7069]">
                        من غير موقع
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <p className="text-[10px] font-bold leading-relaxed text-[#4A433E] dark:text-[#D0C7BF]">
              الفتحة بتتسجل أول ما الحساب يفتح البرنامج. لو الموقع مقفول أو مفيش قراءة، الفتحة تظهر
              من غير مكان. الأقدم من 48 ساعة بيفضل محفوظ في الشيت ومش بيظهر هنا.
            </p>
          </div>
        </div>
      )}

      {/* «آخر ظهور في البرنامج» as its own view */}
      {showAppOpens && appOpensOpen && (
        <div className="fixed inset-0 z-[60] bg-[#FBF8F4] dark:bg-[#0D0A0B] overflow-y-auto">
          <div className="max-w-3xl mx-auto px-3 pt-3 pb-28 space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAppOpensOpen(false)}
                className="h-9 px-3 rounded-xl border-2 border-[#DDD4CA] dark:border-[#3A3035] bg-white dark:bg-[#161214] text-[#6b102e] dark:text-[#DFC484] text-[12px] font-extrabold inline-flex items-center gap-1"
              >
                <ArrowRight className="w-4 h-4" />
                <span>رجوع</span>
              </button>
              <h2 className="text-[15px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                آخر ظهور في البرنامج
              </h2>
            </div>

            <div className="rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] bg-white dark:bg-[#161214] px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                {appOpensCount} من {accounts.length} فتحوا
              </span>
              <span className="text-[10px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                الأحدث الأول
              </span>
            </div>

            <ul className="grid grid-cols-2 gap-2">
              {appOpenRows.map((account) => {
                const place = openLocationOf(account);
                const showPlace = Boolean(place) && isRecentOpen(account.lastSeenAt);
                return (
                <li
                  key={account.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openAppLogFor(normalizePhone(account.phone), account.name || '')}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      openAppLogFor(normalizePhone(account.phone), account.name || '');
                    }
                  }}
                  className="aspect-square w-[88%] mx-auto min-w-0 rounded-2xl border-2 border-[#EFEAE3] dark:border-[#2C2428] bg-white dark:bg-[#161214] p-2 flex flex-col justify-between cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1">
                    <RepAvatar name={account.name} src={account.avatar} size={30} />
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold border ${
                        account.role === 'admin'
                          ? 'bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border-[#E7A9BE] dark:border-[#881337]'
                          : 'bg-[#F3EDE6] dark:bg-[#221B1E] text-[#4A433E] dark:text-[#D0C7BF] border-[#DDD4CA] dark:border-[#3A3035]'
                      }`}
                    >
                      {account.role === 'admin' ? 'مشرف' : 'مندوب'}
                    </span>
                  </div>

                  <div className="mt-1 min-w-0">
                    <p className="text-[14px] font-extrabold leading-[1.15] text-[#1E1A18] dark:text-[#F5F2F0] line-clamp-2 break-words">
                      {account.name || 'بدون اسم'}
                    </p>
                    <p
                      className="mt-0.5 text-[9.5px] font-bold text-[#6E655D] dark:text-[#A79E96] font-mono-tabular truncate text-right"
                      dir="ltr"
                    >
                      {account.phone}
                    </p>
                  </div>

                  <div className="mt-auto pt-1 min-w-0">
                    <span
                      className={`block text-[12.5px] font-extrabold leading-tight ${
                        String(account.lastSeenAt || '').trim()
                          ? 'text-[#6b102e] dark:text-amber-300'
                          : 'text-[#8B8178] dark:text-[#7A7069]'
                      }`}
                    >
                      {lastSeenClock(account.lastSeenAt)}
                    </span>
                    {lastSeenAgo(account.lastSeenAt) && (
                      <span className="mt-0.5 block text-[10px] font-bold leading-tight text-[#8B8178] dark:text-[#7A7069]">
                        {lastSeenAgo(account.lastSeenAt)}
                      </span>
                    )}
                    {showPlace && place && (
                      <a
                        href={`https://www.google.com/maps?q=${place.lat},${place.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        title={`${place.lat}, ${place.lng}${place.acc ? ` · ±${place.acc}م` : ''}`}
                        onClick={(event) => event.stopPropagation()}
                        className="mt-1 max-w-full inline-flex items-center gap-1 rounded-md border border-[#DDD4CA] dark:border-[#3A3035] bg-[#F3EDE6] dark:bg-[#221B1E] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#6b102e] dark:text-[#DFC484]"
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          الموقع{place.acc ? ` ±${place.acc}م` : ''}
                        </span>
                      </a>
                    )}
                  </div>
                </li>
                );
              })}
            </ul>

            <p className="text-[10px] font-bold leading-relaxed text-[#4A433E] dark:text-[#D0C7BF]">
              الوقت بيتسجل لما الحساب يفتح البرنامج أو يسجل دخول، وبحد أقصى كل ٥ دقايق. اللي مفتحش
              بعد التحديث بيظهر «لسه مفتحش».
            </p>
          </div>
        </div>
      )}

      <ConfirmModal
        config={confirmModal}
        busy={busy}
        onClose={() => setConfirmModal(null)}
      />
    </div>
  );
}
