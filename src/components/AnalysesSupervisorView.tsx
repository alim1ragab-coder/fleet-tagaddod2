import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Loader2, RefreshCw, Users} from 'lucide-react';
import {Account} from '../types';
import {apiPost, normalizePhone} from '../utils/sheetsApi';
import {SCREEN_BANNERS, ScreenBanner} from './ScreenBanner';

/**
 * Supervisor screen: every rep's analyses, including the ones they calculated and
 * never shared. The rows come from the Analyses sheet (action `list_analyses`),
 * because an analysis is otherwise stored on the rep's own phone.
 *
 * One request loads the whole period for every rep at once (the action returns all
 * reps when no phone is sent). Picking a rep only filters the rows already in
 * memory, so switching names never hits the sheet again.
 */

interface SheetAnalysisRow {
  id: string;
  ownerPhone: string;
  repName: string;
  date: string;
  clientName: string;
  vehicleType: string;
  waterPct: number;
  sedimentPct: number;
  acidPct: number;
  deductionPerTon: number;
  createdAt: string;
  sharedAt: string;
}

interface AnalysesSupervisorViewProps {
  accounts: Account[];
  online: boolean;
  sessionToken: () => string;
  onToast: (message: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

const PERIODS: {days: number; label: string}[] = [
  {days: 1, label: 'آخر يوم'},
  {days: 4, label: 'آخر 4 أيام'},
  {days: 7, label: 'آخر 7 أيام'},
  {days: 30, label: 'آخر 30 يوم'},
];

function dayString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDay(value: string): string {
  const parts = String(value || '').split('-');
  if (parts.length !== 3) return value || '';
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function formatClock(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  const hour = parsed.getHours();
  return `${hour % 12 || 12}:${String(parsed.getMinutes()).padStart(2, '0')} ${hour >= 12 ? 'م' : 'ص'}`;
}

export function AnalysesSupervisorView({
  accounts,
  online,
  sessionToken,
  onToast,
}: AnalysesSupervisorViewProps) {
  const reps = useMemo(
    () =>
      accounts
        .filter((account) => account.role === 'rep')
        .slice()
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar')),
    [accounts]
  );

  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [periodDays, setPeriodDays] = useState<number>(4);
  const [allRows, setAllRows] = useState<SheetAnalysisRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastLoadedAt, setLastLoadedAt] = useState('');

  // The screen keeps the token getter in a ref so a re-render of the app shell
  // cannot turn into a second fetch of the same period.
  const tokenRef = useRef(sessionToken);
  useEffect(() => {
    tokenRef.current = sessionToken;
  }, [sessionToken]);
  const inFlightRef = useRef(false);
  const userPickedRef = useRef(false);

  const range = useMemo(() => {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - (periodDays - 1));
    return {from: dayString(from), to: dayString(to)};
  }, [periodDays]);

  const load = useCallback(async () => {
    if (!online) {
      setError('الإنترنت فاصل. شاشة تحليلات المناديب بتقرأ من Google Sheets.');
      return;
    }
    const token = tokenRef.current();
    if (!token) {
      setError('سجل الدخول الأول عشان تشوف تحليلات المناديب.');
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setError('');
    try {
      // No phone: the sheet returns every rep for the period in this one call.
      const res = await apiPost<{ok: boolean; analyses: SheetAnalysisRow[]}>(
        'list_analyses',
        {from: range.from, to: range.to},
        token
      );
      const list = Array.isArray(res?.analyses) ? res.analyses : [];
      setAllRows(list);
      setLastLoadedAt(
        new Date().toLocaleTimeString('ar-EG', {hour: '2-digit', minute: '2-digit'})
      );
    } catch (err: any) {
      setAllRows([]);
      setError(err?.message || 'تعذر تحميل تحليلات المناديب.');
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [online, range.from, range.to]);

  useEffect(() => {
    void load();
  }, [load]);

  const countsByPhone = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of allRows) {
      const phone = normalizePhone(row.ownerPhone);
      if (!phone) continue;
      counts.set(phone, (counts.get(phone) || 0) + 1);
    }
    return counts;
  }, [allRows]);

  const repPhones = useMemo(
    () => reps.map((rep) => normalizePhone(rep.phone)),
    [reps]
  );

  // Default pick: the first rep who has analyses in the period, otherwise the first
  // rep. It only runs while the supervisor has not tapped a name himself, so a
  // refresh or a period change never moves the screen away from his choice.
  useEffect(() => {
    if (userPickedRef.current) return;
    if (reps.length === 0) {
      if (selectedPhone) setSelectedPhone('');
      return;
    }
    const known = repPhones.includes(selectedPhone);
    if (known && (countsByPhone.get(selectedPhone) || 0) > 0) return;
    const withData = repPhones.find((phone) => (countsByPhone.get(phone) || 0) > 0);
    const next = withData || repPhones[0] || '';
    if (next !== selectedPhone) setSelectedPhone(next);
  }, [reps, repPhones, countsByPhone, selectedPhone]);

  const rows = useMemo(
    () =>
      selectedPhone
        ? allRows.filter((row) => normalizePhone(row.ownerPhone) === selectedPhone)
        : allRows,
    [allRows, selectedPhone]
  );

  const sharedCount = rows.filter((row) => Boolean(String(row.sharedAt || '').trim())).length;
  const notSharedCount = rows.length - sharedCount;

  return (
    <div className="max-w-4xl mx-auto space-y-4" dir="rtl">
      <ScreenBanner spec={SCREEN_BANNERS.repAnalyses} />

      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/70 dark:border-[#DFC484]/50 rounded-3xl overflow-hidden shadow-md">
        <div className="p-3 space-y-3">
          <div>
            <span className="flex items-center gap-1.5 mb-1.5 text-[11px] font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
              <Users className="w-3.5 h-3.5" />
              المندوب
            </span>
            <div
              className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:thin]"
              role="tablist"
              aria-label="المناديب"
            >
              {reps.map((rep) => {
                const phone = normalizePhone(rep.phone);
                const count = countsByPhone.get(phone) || 0;
                const active = phone === selectedPhone;
                const empty = count === 0;
                return (
                  <button
                    key={rep.phone || rep.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      userPickedRef.current = true;
                      setSelectedPhone(phone);
                    }}
                    className={`shrink-0 min-w-[84px] max-w-[124px] rounded-xl border-2 px-2 py-1.5 text-center transition-colors ${
                      active
                        ? 'bg-[#6b102e] text-white border-[#6b102e]'
                        : empty
                          ? 'bg-[#FAF8F5] dark:bg-[#1A1618] text-[#8B8178] dark:text-[#7A7069] border-[#EFEAE3] dark:border-[#2C2428]'
                          : 'bg-white dark:bg-[#1C1A1B] text-[#1E1A18] dark:text-[#F5F2F0] border-[#DDD4CA] dark:border-[#3A3035]'
                    }`}
                  >
                    <span className="block truncate text-[11.5px] font-extrabold leading-tight">
                      {rep.name || 'بدون اسم'}
                    </span>
                    <span
                      className={`block truncate text-[9.5px] font-bold leading-tight ${
                        active ? 'text-white/80' : 'opacity-80'
                      }`}
                      dir="ltr"
                    >
                      {phone}
                    </span>
                    <span
                      className={`mt-0.5 inline-block rounded-md px-1 text-[9px] font-extrabold leading-tight ${
                        active
                          ? 'bg-white/20 text-white'
                          : empty
                            ? 'bg-transparent text-transparent'
                            : 'bg-[#6b102e]/10 text-[#6b102e] dark:bg-[#DFC484]/20 dark:text-[#DFC484]'
                      }`}
                    >
                      {count > 0 ? `${count} تحليل` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block mb-1.5 text-[11px] font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
              الفترة
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {PERIODS.map((period) => (
                <button
                  key={period.days}
                  type="button"
                  onClick={() => setPeriodDays(period.days)}
                  className={`h-10 rounded-xl text-[11px] font-extrabold border-2 transition-colors ${
                    periodDays === period.days
                      ? 'bg-[#6b102e] text-white border-[#6b102e]'
                      : 'bg-white dark:bg-[#1C1A1B] text-[#4A433E] dark:text-[#D0C7BF] border-[#DDD4CA] dark:border-[#3A3035]'
                  }`}
                >
                  {period.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] dark:bg-[#1A1618] border border-[#EFEAE3] dark:border-[#2C2428] px-3 py-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="shrink-0 w-8 h-8 rounded-lg border border-[#DDD4CA] dark:border-[#3A3035] inline-flex items-center justify-center text-[#6b102e] dark:text-[#DFC484] disabled:opacity-50"
              aria-label="تحديث"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="ms-auto text-[11px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              {rows.length} تحليل
            </span>
            <span className="flex items-center gap-1.5">
              <span className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500 text-emerald-700 dark:text-[#062018] border border-emerald-200 dark:border-emerald-300 text-[10px] font-extrabold">
                مشارك {sharedCount}
              </span>
              <span className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-400 text-amber-800 dark:text-[#231703] border border-amber-300 dark:border-amber-200 text-[10px] font-extrabold">
                مش مشارك {notSharedCount}
              </span>
            </span>
          </div>
          <p className="text-[10.5px] font-bold text-[#4A433E] dark:text-[#D0C7BF] leading-relaxed">
            التحليل بيوصل هنا لما المندوب يحسبه وهو متصل. التحليلات القديمة اللي متحفظة على
            تليفوناته من قبل التحديث مش بتظهر هنا غير لما يعملها تاني.
          </p>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border-2 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-[12px] font-extrabold text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading && allRows.length === 0 && !error && (
        <div className="flex items-center justify-center gap-2 py-8 text-[12px] font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
          <Loader2 className="w-4 h-4 animate-spin" />
          جاري تحميل التحليلات...
        </div>
      )}

      {!loading && !error && rows.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-[#DDD4CA] dark:border-[#3A3035] px-4 py-8 text-center">
          <p className="text-[12px] font-extrabold text-[#4A433E] dark:text-[#D0C7BF]">
            مفيش تحليلات في الفترة دي.
          </p>
          <p className="mt-1 text-[10.5px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
            التحليلات بتظهر هنا بعد ما المندوب يحسبها على تليفونه وهو متصل بالإنترنت.
          </p>
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((row) => {
            const shared = Boolean(String(row.sharedAt || '').trim());
            return (
              <div
                key={row.id}
                className={`rounded-2xl border-2 bg-white dark:bg-[#141012] px-3 py-2.5 space-y-1.5 ${
                  shared
                    ? 'border-emerald-200 dark:border-emerald-800'
                    : 'border-amber-200 dark:border-amber-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {row.clientName || 'بدون اسم عميل'}
                    </p>
                    <p className="mt-0.5 text-[10.5px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                      {formatDay(row.date)} · {formatClock(row.createdAt)}
                      {row.vehicleType ? ` · ${row.vehicleType}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-extrabold border ${
                      shared
                        ? 'bg-emerald-50 dark:bg-emerald-500 text-emerald-700 dark:text-[#062018] border-emerald-200 dark:border-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-400 text-amber-800 dark:text-[#231703] border-amber-300 dark:border-amber-200'
                    }`}
                  >
                    {shared ? 'مشارك' : 'مش مشارك'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                  <span className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded-md bg-[#F3EDE6] dark:bg-[#221B1E]">
                      مياه <span dir="ltr">{row.waterPct.toFixed(2)}%</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-[#F3EDE6] dark:bg-[#221B1E]">
                      رواسب <span dir="ltr">{row.sedimentPct.toFixed(2)}%</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-[#F3EDE6] dark:bg-[#221B1E]">
                      أحماض <span dir="ltr">{row.acidPct.toFixed(2)}%</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-extrabold text-[#6b102e] dark:text-amber-300">
                    الخصم {row.deductionPerTon.toFixed(2)} كجم/طن
                  </span>
                </div>
                {!selectedPhone && (
                  <p className="text-[10px] font-extrabold text-[#6b102e] dark:text-[#DFC484]">
                    {row.repName || row.ownerPhone}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {lastLoadedAt && (
        <p className="text-center text-[10px] font-bold text-[#4A433E] dark:text-[#D0C7BF]">
          آخر تحديث {lastLoadedAt} ·{' '}
          <span dir="ltr">{formatDay(range.from)}</span> إلى{' '}
          <span dir="ltr">{formatDay(range.to)}</span>
        </p>
      )}
    </div>
  );
}
