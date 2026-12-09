import {useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Account,
  ExtraDay,
  MonthlySummaryRow,
  QueuedMutation,
  RecordsSubView,
  ReviewStatus,
  Trip,
} from '../types';
import {
  APP_CONFIG,
  formatMoney,
  formatTimestamp,
  normalizePhone,
  reviewLabel,
} from '../utils/sheetsApi';
import {ExtraShiftIcon, RouteAllowanceIcon} from './FleetIcons';
import {handleFormFocusCapture} from './FormAssist';

interface RecordsViewProps {
  user: Account;
  isAdmin: boolean;
  subView: RecordsSubView;
  onChangeSubView: (view: RecordsSubView) => void;
  trips: Trip[];
  tripCount: number;
  tripAllowanceTotal: number;
  queuedTrips: Trip[];
  currentPage: number;
  onChangeTripPage: (nextPage: number) => Promise<void>;
  extraDays: ExtraDay[];
  extraCount: number;
  pendingExtraCount: number;
  pendingExtraIds: string[];
  queuedExtraDays: ExtraDay[];
  extraCurrentPage: number;
  onChangeExtraPage: (nextPage: number) => Promise<void>;
  monthlySummary: MonthlySummaryRow[];
  summaryMonth: string;
  onChangeSummaryMonth: (month: string) => Promise<void>;
  recordsSyncReady: boolean;
  recordsSyncBusy: boolean;
  recordsSyncError: string;
  recordsLastUpdate: string;
  onSyncNow: () => Promise<boolean>;
  onDeleteTrip: (id: string) => Promise<boolean>;
  onDeleteExtraDay: (id: string) => Promise<boolean>;
  onBulkReviewExtra: (status: 'approved' | 'rejected') => Promise<void>;
  onSingleReviewExtra: (id: string, status: 'approved' | 'rejected') => void;
  onRetryFailedExtraReviews: () => Promise<void>;
  hasFailedExtraReviews: boolean;
  findQueuedReview: (type: 'extra', recordId: string) => QueuedMutation | null;
  findQueuedRecord: (action: string, localId: string) => QueuedMutation | null;
  onRetryQueue: (requestId: string) => Promise<void>;
  onRemoveQueue: (requestId: string) => void;
  onExportTripsExcel: (from: string, to: string) => Promise<void>;
  onExportExtraExcel: (from: string, to: string) => Promise<void>;
  onFetchAllTrips: (from: string, to: string) => Promise<Trip[]>;
  onFetchAllExtraDays: (from: string, to: string) => Promise<ExtraDay[]>;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function RecordsView({
  user,
  isAdmin,
  subView,
  onChangeSubView,
  trips,
  tripCount,
  tripAllowanceTotal,
  queuedTrips,
  currentPage,
  onChangeTripPage,
  extraDays,
  extraCount,
  pendingExtraCount,
  pendingExtraIds,
  queuedExtraDays,
  extraCurrentPage,
  onChangeExtraPage,
  monthlySummary,
  summaryMonth,
  onChangeSummaryMonth,
  recordsSyncReady,
  recordsSyncBusy,
  recordsSyncError,
  recordsLastUpdate,
  onSyncNow,
  onDeleteTrip,
  onDeleteExtraDay,
  onBulkReviewExtra,
  onSingleReviewExtra,
  onRetryFailedExtraReviews,
  hasFailedExtraReviews,
  findQueuedReview,
  findQueuedRecord,
  onRetryQueue,
  onRemoveQueue,
  onExportTripsExcel,
  onExportExtraExcel,
  onFetchAllTrips,
  onFetchAllExtraDays,
  onToast,
}: RecordsViewProps) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [tripSearch, setTripSearch] = useState('');
  const [allTripsCache, setAllTripsCache] = useState<Trip[] | null>(null);
  const [allTripsBusy, setAllTripsBusy] = useState(false);
  const [allTripsError, setAllTripsError] = useState('');

  const [extraFromDate, setExtraFromDate] = useState('');
  const [extraToDate, setExtraToDate] = useState('');
  const [extraSearch, setExtraSearch] = useState('');
  const [allExtraCache, setAllExtraCache] = useState<ExtraDay[] | null>(null);
  const [allExtraBusy, setAllExtraBusy] = useState(false);
  const [allExtraError, setAllExtraError] = useState('');

  const [exportBusy, setExportBusy] = useState(false);

  const currentPhone = normalizePhone(user.phone);
  const currentName = user.name.trim();

  const isFullTripFilterActive = Boolean(
    tripSearch.trim() || (isAdmin && (fromDate || toDate))
  );
  const isFullExtraFilterActive = Boolean(
    extraSearch.trim() || (isAdmin && (extraFromDate || extraToDate))
  );

  // Invalidate full-search caches when records sync completes
  useEffect(() => {
    setAllTripsCache(null);
    setAllExtraCache(null);
  }, [recordsLastUpdate, trips.length, extraDays.length]);

  useEffect(() => {
    if (subView !== 'trips' || !isFullTripFilterActive) return;
    let cancelled = false;
    setAllTripsBusy(true);
    setAllTripsError('');
    const timer = window.setTimeout(() => {
      onFetchAllTrips(isAdmin ? fromDate : '', isAdmin ? toDate : '')
        .then((rows) => {
          if (!cancelled) {
            setAllTripsCache(rows);
          }
        })
        .catch((err: any) => {
          if (!cancelled) {
            setAllTripsError(err?.message || 'تعذر تحميل كافة الرحلات للبحث.');
          }
        })
        .finally(() => {
          if (!cancelled) setAllTripsBusy(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subView, isFullTripFilterActive, isAdmin, fromDate, toDate, onFetchAllTrips]);

  useEffect(() => {
    if (subView !== 'extra' || !isFullExtraFilterActive) return;
    let cancelled = false;
    setAllExtraBusy(true);
    setAllExtraError('');
    const timer = window.setTimeout(() => {
      onFetchAllExtraDays(isAdmin ? extraFromDate : '', isAdmin ? extraToDate : '')
        .then((rows) => {
          if (!cancelled) {
            setAllExtraCache(rows);
          }
        })
        .catch((err: any) => {
          if (!cancelled) {
            setAllExtraError(err?.message || 'تعذر تحميل كافة الأيام الإضافية للبحث.');
          }
        })
        .finally(() => {
          if (!cancelled) setAllExtraBusy(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [subView, isFullExtraFilterActive, isAdmin, extraFromDate, extraToDate, onFetchAllExtraDays]);

  const visibleTrips = useMemo(() => {
    const q = tripSearch.trim().toLocaleLowerCase('ar-EG');
    let merged: Trip[];
    if (isFullTripFilterActive && allTripsCache) {
      const seen = new Set(allTripsCache.map((t) => t.id));
      merged = [...allTripsCache, ...queuedTrips.filter((t) => !seen.has(t.id))];
    } else {
      merged = currentPage === 1 ? [...trips, ...queuedTrips] : trips;
    }
    return merged.filter((trip) => {
      if (!isAdmin) {
        const matchPhone = trip.repPhone && normalizePhone(trip.repPhone) === currentPhone;
        const matchOwner = trip.ownerPhone && normalizePhone(trip.ownerPhone) === currentPhone;
        const matchName = currentName && (trip.repName || '').trim() === currentName;
        if (!matchPhone && !matchOwner && !matchName) return false;
      }
      if (isAdmin && fromDate && trip.date < fromDate) return false;
      if (isAdmin && toDate && trip.date > toDate) return false;
      if (!q) return true;
      const text = `${trip.repName || ''} ${trip.place || ''} ${trip.client || ''} ${trip.date || ''}`.toLocaleLowerCase(
        'ar-EG'
      );
      return text.includes(q);
    });
  }, [
    trips,
    queuedTrips,
    allTripsCache,
    isFullTripFilterActive,
    currentPage,
    isAdmin,
    currentPhone,
    currentName,
    fromDate,
    toDate,
    tripSearch,
  ]);

  const matchedTripAllowanceTotal = useMemo(
    () => visibleTrips.reduce((s, t) => s + Number(t.allowance || 0), 0),
    [visibleTrips]
  );

  const tripPages = Math.max(
    1,
    Math.ceil((tripCount + queuedTrips.length) / APP_CONFIG.pageSize)
  );
  const localAllowance = queuedTrips.reduce((s, t) => s + Number(t.allowance || 0), 0);

  const computedMonthlyRows = useMemo(() => {
    if (!isAdmin) return [];
    const totals = new Map<string, MonthlySummaryRow>();
    monthlySummary.forEach((row) => {
      const phone = normalizePhone(row.repPhone);
      totals.set(phone, {
        repPhone: phone,
        repName: row.repName || '',
        days: Number(row.days || 0),
        allowance: Number(row.allowance || 0),
      });
    });
    queuedTrips
      .filter((t) => !summaryMonth || String(t.date || '').slice(0, 7) === summaryMonth)
      .forEach((trip) => {
        const phone = normalizePhone(trip.repPhone || trip.ownerPhone);
        const existing = totals.get(phone) || {
          repPhone: phone,
          repName: trip.repName || '',
          days: 0,
          allowance: 0,
        };
        existing.days += 1;
        existing.allowance += Number(trip.allowance || 0);
        totals.set(phone, existing);
      });
    return [...totals.values()].sort((a, b) => a.repName.localeCompare(b.repName, 'ar'));
  }, [isAdmin, monthlySummary, queuedTrips, summaryMonth]);

  const visibleExtraDays = useMemo(() => {
    const q = extraSearch.trim().toLocaleLowerCase('ar-EG');
    let merged: ExtraDay[];
    if (isFullExtraFilterActive && allExtraCache) {
      const seen = new Set(allExtraCache.map((e) => e.id));
      merged = [...allExtraCache, ...queuedExtraDays.filter((e) => !seen.has(e.id))];
    } else {
      merged = extraCurrentPage === 1 ? [...extraDays, ...queuedExtraDays] : extraDays;
    }
    return merged.filter((item) => {
      if (!isAdmin && normalizePhone(item.ownerPhone) !== currentPhone) return false;
      if (isAdmin && extraFromDate && item.date < extraFromDate) return false;
      if (isAdmin && extraToDate && item.date > extraToDate) return false;
      if (!q) return true;
      const text = `${item.repName || ''} ${item.reason || ''} ${item.date || ''}`.toLocaleLowerCase(
        'ar-EG'
      );
      return text.includes(q);
    });
  }, [
    extraDays,
    queuedExtraDays,
    allExtraCache,
    isFullExtraFilterActive,
    extraCurrentPage,
    isAdmin,
    currentPhone,
    extraFromDate,
    extraToDate,
    extraSearch,
  ]);

  const extraPages = Math.max(
    1,
    Math.ceil((extraCount + queuedExtraDays.length) / APP_CONFIG.pageSize)
  );

  const getStatusBadgeClass = (status: ReviewStatus) => {
    switch (status) {
      case 'approved':
        return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
      case 'rejected':
        return 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300';
      case 'sync-pending':
        return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300';
      case 'sync-failed':
        return 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300';
      case 'pending':
      default:
        return 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
    }
  };

  const syncFailed = !recordsSyncBusy && (!recordsSyncReady || Boolean(recordsSyncError));
  const syncSucceeded = !recordsSyncBusy && recordsSyncReady && !recordsSyncError;

  return (
    <div className="space-y-5">

      {/* Subview 1: Records Launcher */}
      {subView === 'home' && (
        <div className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#C8BFB6] dark:border-[#3A3035] rounded-2xl p-2.5 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onChangeSubView('trips')}
            className="text-start bg-white dark:bg-[#161214] border-2 border-blue-600 dark:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 rounded-2xl p-6 space-y-4 transition-all hover:-translate-y-0.5 shadow-xs"
          >
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/40 border-2 border-blue-300 dark:border-blue-700 flex items-center justify-center text-blue-700 dark:text-blue-300">
              <RouteAllowanceIcon className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs text-blue-700 dark:text-blue-300 font-bold font-mono-tabular">
                {tripCount} رحلة مسجلة
              </p>
              <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] mt-0.5">
                سجل بدل السفر
              </h2>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96] mt-1">
                استعراض الرحلات وبدل السفر والملخص الشهري وتصدير Excel
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeSubView('extra')}
            className="text-start bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 hover:bg-amber-50/40 dark:hover:bg-amber-950/20 rounded-2xl p-6 space-y-4 transition-all hover:-translate-y-0.5 relative shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700 flex items-center justify-center text-amber-700 dark:text-amber-300">
                <ExtraShiftIcon className="w-6 h-6" />
              </div>
              {isAdmin && pendingExtraCount > 0 && (
                <span className="px-2.5 py-1 text-xs font-bold font-mono-tabular bg-red-600 text-white rounded-md">
                  {pendingExtraCount} معلّق
                </span>
              )}
            </div>
            <div>
              <p className="text-xs text-amber-700 dark:text-amber-300 font-bold font-mono-tabular">
                {extraCount} يوم إضافي
              </p>
              <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] mt-0.5">
                سجل الأيام الإضافية
              </h2>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96] mt-1">
                استعراض أيام العمل الإضافية وصور الإثبات وحالات المراجعة
              </p>
            </div>
          </button>
        </div>
      )}

      {/* Subview 2: Trips Record */}
      {subView === 'trips' && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => onChangeSubView('home')}
            className="px-3.5 py-2 text-xs font-extrabold border-2 border-[#881337] dark:border-amber-400 bg-white dark:bg-[#161214] text-[#6b102e] dark:text-amber-300 rounded-xl inline-flex items-center gap-1.5"
          >
            <ArrowRight className="w-4 h-4" />
            <span>كل السجلات</span>
          </button>

          {isAdmin && (
            <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">
              <div className="bg-white dark:bg-[#161214] border-2 border-indigo-400/70 dark:border-indigo-700 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                    ملخص بدل السفر الشهري
                  </h2>
                  <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
                    من أول يوم في {summaryMonth || 'الشهر المحدد'} إلى آخر يوم فيه
                  </p>
                </div>
                <input
                  type="month"
                  value={summaryMonth}
                  onChange={(e) => onChangeSummaryMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono-tabular font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-indigo-300 dark:border-indigo-700 rounded-xl"
                />
              </div>

              {/* Mobile Vertical Cards for Monthly Summary */}
              <div className="block md:hidden space-y-3">
                {computedMonthlyRows.length === 0 ? (
                  <p className="py-6 text-center text-xs font-bold text-[#6B625C] bg-white dark:bg-[#161214] rounded-xl border-2 border-[#C8BFB6] dark:border-[#3A3035]">
                    لا توجد رحلات مسجلة لهذا الشهر.
                  </p>
                ) : (
                  <>
                    {computedMonthlyRows.map((row) => (
                      <div
                        key={row.repPhone}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#161214] border-2 border-indigo-400/80 dark:border-indigo-700 flex items-center justify-between gap-3 shadow-2xs"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                            {row.repName}
                          </p>
                          <p className="text-xs text-[#6B625C] dark:text-[#A89E96] font-mono-tabular mt-0.5">
                            {row.days} يوم رحلات
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#881337]/30 text-[#6b102e] dark:text-amber-300 text-xs font-extrabold font-mono-tabular shrink-0">
                          {formatMoney(row.allowance)}
                        </span>
                      </div>
                    ))}
                    <div className="p-3.5 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border-2 border-[#881337] dark:border-amber-400 flex items-center justify-between gap-2 text-[#6b102e] dark:text-amber-300 font-extrabold text-xs">
                      <span>
                        الإجمالي ({computedMonthlyRows.reduce((s, r) => s + r.days, 0)} يوم)
                      </span>
                      <span className="font-mono-tabular text-sm">
                        {formatMoney(
                          computedMonthlyRows.reduce((s, r) => s + r.allowance, 0)
                        )}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Desktop Table for Monthly Summary */}
              <div className="hidden md:block overflow-x-auto bg-white dark:bg-[#161214] border-2 border-indigo-400/70 dark:border-indigo-700 rounded-xl">
                <table className="w-full text-center border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#FAF8F5] dark:bg-[#1E191B] border-b border-[#E5DDD5] dark:border-[#2C2428] font-bold">
                      <th className="py-2.5 px-3">المندوب</th>
                      <th className="py-2.5 px-3">عدد أيام الرحلات</th>
                      <th className="py-2.5 px-3">إجمالي بدل السفر</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
                    {computedMonthlyRows.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-xs text-[#6B625C]">
                          لا توجد رحلات مسجلة لهذا الشهر.
                        </td>
                      </tr>
                    ) : (
                      computedMonthlyRows.map((row) => (
                        <tr key={row.repPhone}>
                          <td className="py-2.5 px-3 font-semibold">{row.repName}</td>
                          <td className="py-2.5 px-3 font-mono-tabular">{row.days}</td>
                          <td className="py-2.5 px-3 font-mono-tabular font-bold">
                            {formatMoney(row.allowance)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {computedMonthlyRows.length > 0 && (
                    <tfoot>
                      <tr className="bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 font-bold border-t border-[#E5DDD5] dark:border-[#2C2428]">
                        <th className="py-2.5 px-3">الإجمالي</th>
                        <th className="py-2.5 px-3 font-mono-tabular">
                          {computedMonthlyRows.reduce((s, r) => s + r.days, 0)}
                        </th>
                        <th className="py-2.5 px-3 font-mono-tabular">
                          {formatMoney(
                            computedMonthlyRows.reduce((s, r) => s + r.allowance, 0)
                          )}
                        </th>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          )}

          <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-blue-600 dark:border-blue-400 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">
            <div className="bg-white dark:bg-[#161214] border-2 border-blue-500/70 dark:border-blue-600 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  سجل بدل السفر
                </h2>
                <p className="text-xs font-semibold text-[#5E554F] dark:text-[#B5ABA3] font-mono-tabular">
                  إجمالي الرحلات: {tripCount} · إجمالي البدل:{' '}
                  {formatMoney(tripAllowanceTotal + localAllowance)}
                  {queuedTrips.length ? ` · بانتظار المزامنة: ${queuedTrips.length}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setAllTripsCache(null);
                  await onSyncNow();
                }}
                className="px-3.5 py-2 text-xs font-extrabold border-2 border-blue-500/60 dark:border-blue-600 bg-[#FAF8F5] dark:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recordsSyncBusy ? 'animate-spin' : ''}`} />
                <span>تحديث من Google Sheets</span>
              </button>
            </div>

            <div
              onFocusCapture={handleFormFocusCapture}
              className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-1'} gap-3 items-end`}
            >
              {isAdmin && (
                <>
                  <label className="block bg-white dark:bg-[#161214] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">
                    <span className="text-indigo-800 dark:text-indigo-300">من تاريخ</span>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                    />
                  </label>
                  <label className="block bg-white dark:bg-[#161214] border-2 border-sky-600 dark:border-sky-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">
                    <span className="text-sky-800 dark:text-sky-300">إلى تاريخ</span>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                    />
                  </label>
                </>
              )}
              <label className="block bg-white dark:bg-[#161214] border-2 border-teal-600 dark:border-teal-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">
                <span className="text-teal-800 dark:text-teal-300">بحث شامل في كل الأيام</span>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="search"
                    value={tripSearch}
                    onChange={(e) => setTripSearch(e.target.value)}
                    placeholder={isAdmin ? 'اسم المندوب أو العميل أو المكان...' : 'بحث في كل أيامك بالعميل أو المكان...'}
                    className="w-full ps-9 pe-3 py-2.5 min-h-[44px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                  />
                </div>
              </label>
              {isAdmin && (
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={async () => {
                    setExportBusy(true);
                    try {
                      await onExportTripsExcel(fromDate, toDate);
                    } finally {
                      setExportBusy(false);
                    }
                  }}
                  className="px-4 py-3 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 border-2 border-emerald-500 disabled:opacity-50 rounded-2xl inline-flex items-center justify-center gap-1.5 min-h-[54px]"
                >
                  <Download className="w-4 h-4" />
                  <span>{exportBusy ? 'جاري التصدير...' : 'تصدير Excel'}</span>
                </button>
              )}
            </div>

            {isFullTripFilterActive && (
              <div className="p-3 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                {allTripsBusy ? (
                  <span className="inline-flex items-center gap-2 font-bold text-[#6b102e] dark:text-amber-300">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري البحث في جميع الصفحات والأيام من الشيت...</span>
                  </span>
                ) : allTripsError ? (
                  <span className="text-red-600 dark:text-red-400 font-bold">{allTripsError}</span>
                ) : (
                  <span className="font-extrabold text-[#6b102e] dark:text-amber-300 font-mono-tabular">
                    نتائج البحث الشامل: {visibleTrips.length} رحلة · إجمالي البدل:{' '}
                    {formatMoney(matchedTripAllowanceTotal)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setTripSearch('');
                    setFromDate('');
                    setToDate('');
                  }}
                  className="px-2.5 py-1 text-[11px] font-bold bg-white dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg"
                >
                  مسح الفلتر
                </button>
              </div>
            )}

            {/* Mobile Vertical Cards for Trips */}
            <div className="block md:hidden space-y-3.5">
              {visibleTrips.length === 0 ? (
                <p className="py-8 text-center text-xs font-bold text-[#6B625C] bg-white dark:bg-[#161214] rounded-xl border-2 border-[#C8BFB6] dark:border-[#3A3035]">
                  لا توجد رحلات في هذا العرض.
                </p>
              ) : (
                visibleTrips.map((trip) => {
                  const qItem = trip.isLocalQueue
                    ? findQueuedRecord('add_trip', trip.id)
                    : null;
                  return (
                    <article
                      key={trip.id}
                      className="rounded-2xl border-2 border-blue-500/80 dark:border-blue-400/70 bg-white dark:bg-[#161214] p-3 sm:p-4 space-y-2.5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                            {trip.repName}
                          </h3>
                          <p className="text-xs font-mono-tabular text-[#6B625C] dark:text-[#A89E96]">
                            {trip.date}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#881337]/30 text-[#6b102e] dark:text-amber-300 text-xs font-extrabold font-mono-tabular shrink-0">
                          {Number(trip.allowance || 0).toFixed(2)} ج.م
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#E5DDD5] dark:border-[#2C2428]">
                        <div>
                          <span className="block text-[11px] text-[#7A6F67] dark:text-[#A89E96]">العميل</span>
                          <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] break-words">
                            {trip.client || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[#7A6F67] dark:text-[#A89E96]">المكان</span>
                          <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0] break-words">
                            {trip.place || '—'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5DDD5] dark:border-[#2C2428]">
                        <span className="text-[11px] font-mono-tabular text-[#7A6F67] dark:text-[#A89E96]">
                          {formatTimestamp(trip.timestamp)}
                        </span>
                        {trip.isLocalQueue && qItem ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onRetryQueue(qItem.requestId)}
                              className="px-2.5 py-1 text-xs font-bold bg-neutral-200 dark:bg-neutral-800 rounded-lg"
                            >
                              إعادة
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveQueue(qItem.requestId)}
                              className="px-2.5 py-1 text-xs font-bold text-red-600"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!recordsSyncReady}
                            onClick={async () => {
                              if (!recordsSyncReady) {
                                onToast('حدّث السجل أولًا.', 'warning');
                                return;
                              }
                              if (!confirm('حذف نهائي من Google Sheets. هل أنت متأكد؟')) return;
                              await onDeleteTrip(trip.id);
                            }}
                            className="px-2.5 py-1 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Desktop Table for Trips */}
            <div className="hidden md:block overflow-x-auto bg-white dark:bg-[#161214] border-2 border-blue-500/70 dark:border-blue-600 rounded-xl">
              <table className="w-full text-start border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#FAF8F5] dark:bg-[#1E191B] border-b border-[#E5DDD5] dark:border-[#2C2428] text-[11px] font-bold">
                    <th className="py-3 px-3 text-start">الطابع الزمني</th>
                    <th className="py-3 px-3 text-start">التاريخ</th>
                    <th className="py-3 px-3 text-start">المندوب</th>
                    <th className="py-3 px-3 text-start">المكان</th>
                    <th className="py-3 px-3 text-start">العميل</th>
                    <th className="py-3 px-3 text-end">بدل السفر</th>
                    <th className="py-3 px-3 text-end">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
                  {visibleTrips.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-[#6B625C]">
                        لا توجد رحلات في هذا العرض.
                      </td>
                    </tr>
                  ) : (
                    visibleTrips.map((trip) => {
                      const qItem = trip.isLocalQueue
                        ? findQueuedRecord('add_trip', trip.id)
                        : null;
                      return (
                        <tr key={trip.id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B]/60">
                          <td className="py-2.5 px-3 text-xs font-mono-tabular whitespace-nowrap">
                            {formatTimestamp(trip.timestamp)}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                            {trip.date}
                          </td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            {trip.repName}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{trip.place}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">{trip.client}</td>
                          <td className="py-2.5 px-3 text-end font-mono-tabular whitespace-nowrap">
                            {Number(trip.allowance || 0).toFixed(2)} ج.م
                          </td>
                          <td className="py-2.5 px-3 text-end whitespace-nowrap">
                            {trip.isLocalQueue && qItem ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onRetryQueue(qItem.requestId)}
                                  className="px-2 py-1 text-[11px] font-bold bg-neutral-200 dark:bg-neutral-800 rounded"
                                >
                                  إعادة
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveQueue(qItem.requestId)}
                                  className="px-2 py-1 text-[11px] font-bold text-red-600"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={!recordsSyncReady}
                                onClick={async () => {
                                  if (!recordsSyncReady) {
                                    onToast('حدّث السجل أولًا.', 'warning');
                                    return;
                                  }
                                  if (!confirm('حذف نهائي من Google Sheets. هل أنت متأكد؟'))
                                    return;
                                  await onDeleteTrip(trip.id);
                                }}
                                className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg disabled:opacity-40"
                                title="حذف الرحلة"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {!isFullTripFilterActive && tripPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => onChangeTripPage(currentPage - 1)}
                  className="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>السابق</span>
                </button>
                <span className="text-xs font-mono-tabular">
                  صفحة {currentPage} من {tripPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= tripPages}
                  onClick={() => onChangeTripPage(currentPage + 1)}
                  className="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Subview 3: Extra Days Record */}
      {subView === 'extra' && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => onChangeSubView('home')}
            className="px-3.5 py-2 text-xs font-extrabold border-2 border-[#881337] dark:border-amber-400 bg-white dark:bg-[#161214] text-[#6b102e] dark:text-amber-300 rounded-xl inline-flex items-center gap-1.5"
          >
            <ArrowRight className="w-4 h-4" />
            <span>كل السجلات</span>
          </button>

          <section className="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">
            <div className="bg-white dark:bg-[#161214] border-2 border-amber-500/70 dark:border-amber-500 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  سجل الأيام الإضافية
                </h2>
                <p className="text-xs font-semibold text-[#5E554F] dark:text-[#B5ABA3] font-mono-tabular">
                  الإجمالي: {extraCount} · تحت المراجعة: {pendingExtraCount}
                  {queuedExtraDays.length
                    ? ` · محفوظة على الجهاز: ${queuedExtraDays.length}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setAllExtraCache(null);
                  await onSyncNow();
                }}
                className="px-3.5 py-2 text-xs font-extrabold border-2 border-amber-500/60 dark:border-amber-500 bg-[#FAF8F5] dark:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recordsSyncBusy ? 'animate-spin' : ''}`} />
                <span>تحديث من Google Sheets</span>
              </button>
            </div>

            <div
              onFocusCapture={handleFormFocusCapture}
              className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-1'} gap-3 items-end`}
            >
              {isAdmin && (
                <>
                  <label className="block bg-white dark:bg-[#161214] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">
                    <span className="text-indigo-800 dark:text-indigo-300">من تاريخ</span>
                    <input
                      type="date"
                      value={extraFromDate}
                      onChange={(e) => setExtraFromDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                    />
                  </label>
                  <label className="block bg-white dark:bg-[#161214] border-2 border-sky-600 dark:border-sky-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">
                    <span className="text-sky-800 dark:text-sky-300">إلى تاريخ</span>
                    <input
                      type="date"
                      value={extraToDate}
                      onChange={(e) => setExtraToDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                    />
                  </label>
                </>
              )}
              <label className="block bg-white dark:bg-[#161214] border-2 border-teal-600 dark:border-teal-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">
                <span className="text-teal-800 dark:text-teal-300">بحث شامل في كل الأيام الإضافية</span>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#857A72] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="search"
                    value={extraSearch}
                    onChange={(e) => setExtraSearch(e.target.value)}
                    placeholder={isAdmin ? 'اسم المندوب أو سبب التكليف...' : 'بحث في كل أيامك الإضافية...'}
                    className="w-full ps-9 pe-3 py-2.5 min-h-[44px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                  />
                </div>
              </label>
              {isAdmin && (
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={async () => {
                    setExportBusy(true);
                    try {
                      await onExportExtraExcel(extraFromDate, extraToDate);
                    } finally {
                      setExportBusy(false);
                    }
                  }}
                  className="px-4 py-3 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 border-2 border-emerald-500 disabled:opacity-50 rounded-2xl inline-flex items-center justify-center gap-1.5 min-h-[54px]"
                >
                  <Download className="w-4 h-4" />
                  <span>{exportBusy ? 'جاري التصدير...' : 'تصدير Excel'}</span>
                </button>
              )}
            </div>

            {isFullExtraFilterActive && (
              <div className="p-3 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                {allExtraBusy ? (
                  <span className="inline-flex items-center gap-2 font-bold text-[#6b102e] dark:text-amber-300">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري تحميل كافة الأيام الإضافية من الشيت...</span>
                  </span>
                ) : allExtraError ? (
                  <span className="text-red-600 dark:text-red-400 font-bold">{allExtraError}</span>
                ) : (
                  <span className="font-extrabold text-[#6b102e] dark:text-amber-300 font-mono-tabular">
                    نتائج البحث الشامل: {visibleExtraDays.length} يوم إضافي
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setExtraSearch('');
                    setExtraFromDate('');
                    setExtraToDate('');
                  }}
                  className="px-2.5 py-1 text-[11px] font-bold bg-white dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg"
                >
                  مسح الفلتر
                </button>
              </div>
            )}

            {isAdmin && (pendingExtraIds.length > 0 || pendingExtraCount > 0) && (
              <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center gap-2.5">
                <strong className="text-xs">
                  السجلات المعلّقة على الخادم: {pendingExtraIds.length || pendingExtraCount}
                </strong>
                <button
                  type="button"
                  onClick={() => onBulkReviewExtra('approved')}
                  className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  قبول كل الأيام المعلّقة
                </button>
                <button
                  type="button"
                  onClick={() => onBulkReviewExtra('rejected')}
                  className="px-3 py-1.5 text-xs font-bold text-red-700 bg-red-100 hover:bg-red-200 rounded-lg"
                >
                  رفض كل الأيام المعلّقة
                </button>
                {hasFailedExtraReviews && (
                  <button
                    type="button"
                    onClick={onRetryFailedExtraReviews}
                    className="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] rounded-lg"
                  >
                    إعادة إرسال القرارات المتعذرة
                  </button>
                )}
              </div>
            )}

            {/* Mobile Vertical Cards for Extra Days */}
            <div className="block md:hidden space-y-3.5">
              {visibleExtraDays.length === 0 ? (
                <p className="py-8 text-center text-xs font-bold text-[#6B625C] bg-white dark:bg-[#161214] rounded-xl border-2 border-[#C8BFB6] dark:border-[#3A3035]">
                  لا توجد أيام إضافية في هذا العرض.
                </p>
              ) : (
                visibleExtraDays.map((item) => {
                  const reviewQueueItem = !item.isLocalQueue
                    ? findQueuedReview('extra', item.id)
                    : null;
                  const displayStatus: ReviewStatus = reviewQueueItem
                    ? reviewQueueItem.status === 'failed'
                      ? 'sync-failed'
                      : 'sync-pending'
                    : item.isLocalQueue
                      ? item.status
                      : item.status || 'pending';
                  const qItem = item.isLocalQueue
                    ? findQueuedRecord('add_extra_day', item.id)
                    : null;

                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border-2 border-amber-500/80 dark:border-amber-400/70 bg-white dark:bg-[#161214] p-3 sm:p-4 space-y-2.5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                            {item.repName}
                          </h3>
                          <p className="text-xs font-mono-tabular text-[#6B625C] dark:text-[#A89E96]">
                            {item.date}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-bold rounded-md shrink-0 ${getStatusBadgeClass(
                            displayStatus
                          )}`}
                        >
                          {reviewLabel(displayStatus)}
                        </span>
                      </div>

                      <div className="text-xs pt-2 border-t border-[#E5DDD5]/80 dark:border-[#2C2428] space-y-1.5">
                        <div>
                          <span className="block text-[11px] text-[#7A6F67] dark:text-[#A89E96]">
                            السبب / الملاحظات
                          </span>
                          <p className="font-semibold text-[#1E1A18] dark:text-[#F5F2F0]">
                            {item.reason || '—'}
                          </p>
                        </div>
                        <div>
                          {item.isLocalQueue && item.proofData ? (
                            <span className="text-xs text-[#6B625C]">مرفق محلي</span>
                          ) : item.proofUrl ? (
                            <a
                              href={item.proofUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#6b102e] dark:text-amber-400 underline"
                            >
                              <span>عرض صورة الإثبات</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-xs text-[#857A72]">لا توجد صورة إثبات</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5DDD5]/60 dark:border-[#2C2428]">
                        <span className="text-[11px] font-mono-tabular text-[#7A6F67] dark:text-[#A89E96]">
                          {formatTimestamp(item.timestamp)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {reviewQueueItem && (
                            <button
                              type="button"
                              onClick={() => onRemoveQueue(reviewQueueItem.requestId)}
                              className="text-xs text-red-600 underline"
                            >
                              إلغاء
                            </button>
                          )}
                          {isAdmin &&
                            item.status === 'pending' &&
                            !reviewQueueItem &&
                            !item.isLocalQueue && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={!recordsSyncReady}
                                  onClick={() => {
                                    if (!confirm('هل تريد قبول اليوم الإضافي؟')) return;
                                    onSingleReviewExtra(item.id, 'approved');
                                  }}
                                  className="px-2 py-1 text-xs font-bold text-emerald-700 bg-emerald-100 hover:bg-emerald-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>قبول</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!recordsSyncReady}
                                  onClick={() => {
                                    if (!confirm('هل تريد رفض اليوم الإضافي؟')) return;
                                    onSingleReviewExtra(item.id, 'rejected');
                                  }}
                                  className="px-2 py-1 text-xs font-bold text-red-700 bg-red-100 hover:bg-red-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>رفض</span>
                                </button>
                              </div>
                            )}

                          {item.isLocalQueue && qItem ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onRetryQueue(qItem.requestId)}
                                className="px-2 py-1 text-xs font-bold bg-neutral-200 dark:bg-neutral-800 rounded-lg"
                              >
                                إعادة
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveQueue(qItem.requestId)}
                                className="px-2 py-1 text-xs font-bold text-red-600"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(reviewQueueItem) || !recordsSyncReady}
                              onClick={async () => {
                                if (!recordsSyncReady) {
                                  onToast('حدّث السجل أولًا.', 'warning');
                                  return;
                                }
                                if (!confirm('حذف نهائي من Google Sheets. هل أنت متأكد؟')) return;
                                await onDeleteExtraDay(item.id);
                              }}
                              className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg disabled:opacity-40"
                              title="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Desktop Table for Extra Days */}
            <div className="hidden md:block overflow-x-auto bg-white dark:bg-[#161214] border-2 border-amber-500/70 dark:border-amber-500 rounded-xl">
              <table className="w-full text-start border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#FAF8F5] dark:bg-[#1E191B] border-b border-[#E5DDD5] dark:border-[#2C2428] text-[11px] font-bold">
                    <th className="py-3 px-3 text-start">الطابع الزمني</th>
                    <th className="py-3 px-3 text-start">التاريخ</th>
                    <th className="py-3 px-3 text-start">المندوب</th>
                    <th className="py-3 px-3 text-start">السبب / الملاحظات</th>
                    <th className="py-3 px-3 text-start">الإثبات</th>
                    <th className="py-3 px-3 text-start">الحالة</th>
                    <th className="py-3 px-3 text-end">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
                  {visibleExtraDays.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-[#6B625C]">
                        لا توجد أيام إضافية في هذا العرض.
                      </td>
                    </tr>
                  ) : (
                    visibleExtraDays.map((item) => {
                      const reviewQueueItem = !item.isLocalQueue
                        ? findQueuedReview('extra', item.id)
                        : null;
                      const displayStatus: ReviewStatus = reviewQueueItem
                        ? reviewQueueItem.status === 'failed'
                          ? 'sync-failed'
                          : 'sync-pending'
                        : item.isLocalQueue
                          ? item.status
                          : item.status || 'pending';
                      const qItem = item.isLocalQueue
                        ? findQueuedRecord('add_extra_day', item.id)
                        : null;

                      return (
                        <tr key={item.id} className="hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B]/60">
                          <td className="py-2.5 px-3 text-xs font-mono-tabular whitespace-nowrap">
                            {formatTimestamp(item.timestamp)}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                            {item.date}
                          </td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                            {item.repName}
                          </td>
                          <td className="py-2.5 px-3 max-w-xs truncate">{item.reason}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {item.isLocalQueue && item.proofData ? (
                              <span className="text-xs text-[#6B625C]">مرفق محلي</span>
                            ) : item.proofUrl ? (
                              <a
                                href={item.proofUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-[#6b102e] dark:text-amber-400 underline"
                              >
                                <span>عرض الصورة</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-xs text-[#857A72]">لا توجد صورة</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 text-[11px] font-bold rounded-md ${getStatusBadgeClass(
                                  displayStatus
                                )}`}
                              >
                                {reviewLabel(displayStatus)}
                              </span>
                              {reviewQueueItem && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveQueue(reviewQueueItem.requestId)}
                                  className="text-[11px] text-red-600 underline"
                                >
                                  إلغاء
                                </button>
                              )}
                              {isAdmin && item.status === 'pending' && !reviewQueueItem && !item.isLocalQueue && (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={!recordsSyncReady}
                                    onClick={() => {
                                      if (!confirm('هل تريد قبول اليوم الإضافي؟')) return;
                                      onSingleReviewExtra(item.id, 'approved');
                                    }}
                                    className="p-1 text-emerald-700 bg-emerald-100 hover:bg-emerald-200 rounded disabled:opacity-40"
                                    title="قبول"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!recordsSyncReady}
                                    onClick={() => {
                                      if (!confirm('هل تريد رفض اليوم الإضافي؟')) return;
                                      onSingleReviewExtra(item.id, 'rejected');
                                    }}
                                    className="p-1 text-red-700 bg-red-100 hover:bg-red-200 rounded disabled:opacity-40"
                                    title="رفض"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-end whitespace-nowrap">
                            {item.isLocalQueue && qItem ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onRetryQueue(qItem.requestId)}
                                  className="px-2 py-1 text-[11px] font-bold bg-neutral-200 dark:bg-neutral-800 rounded"
                                >
                                  إعادة
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveQueue(qItem.requestId)}
                                  className="px-2 py-1 text-[11px] font-bold text-red-600"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(reviewQueueItem) || !recordsSyncReady}
                                onClick={async () => {
                                  if (!recordsSyncReady) {
                                    onToast('حدّث السجل أولًا.', 'warning');
                                    return;
                                  }
                                  if (!confirm('حذف نهائي من Google Sheets. هل أنت متأكد؟'))
                                    return;
                                  await onDeleteExtraDay(item.id);
                                }}
                                className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg disabled:opacity-40"
                                title="حذف"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {!isFullExtraFilterActive && extraPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={extraCurrentPage <= 1}
                  onClick={() => onChangeExtraPage(extraCurrentPage - 1)}
                  className="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>السابق</span>
                </button>
                <span className="text-xs font-mono-tabular">
                  صفحة {extraCurrentPage} من {extraPages}
                </span>
                <button
                  type="button"
                  disabled={extraCurrentPage >= extraPages}
                  onClick={() => onChangeExtraPage(extraCurrentPage + 1)}
                  className="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Bottom Sheet Sync Progress & Status Bar */}
      <section
        aria-live="polite"
        className={`rounded-2xl border-2 p-4 transition-colors duration-300 shadow-xs space-y-2.5 ${
          recordsSyncBusy
            ? 'bg-[#F4F3F6] dark:bg-[#1E191B] border-indigo-500 dark:border-indigo-400 text-[#1E1A18] dark:text-[#F5F2F0]'
            : syncFailed
              ? 'bg-red-50 dark:bg-red-950/35 border-red-500 dark:border-red-600 text-red-900 dark:text-red-100'
              : 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-600 dark:border-emerald-500 text-emerald-900 dark:text-emerald-100'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {recordsSyncBusy ? (
              <RefreshCw className="w-4 h-4 text-[#6b102e] dark:text-amber-300 animate-spin shrink-0" />
            ) : syncFailed ? (
              <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}

            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold">
                {recordsSyncBusy
                  ? 'جاري تحديث البيانات من الشيت...'
                  : syncFailed
                    ? 'لم يتم تحديث البيانات من الشيت'
                    : 'تم التحديث'}
              </p>
              {syncFailed && recordsSyncError ? (
                <p className="text-[11px] text-red-700/90 dark:text-red-300/90 truncate">
                  {recordsSyncError}
                </p>
              ) : syncSucceeded && recordsLastUpdate ? (
                <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90 font-mono-tabular">
                  آخر تحديث من الشيت: {recordsLastUpdate}
                </p>
              ) : null}
            </div>
          </div>

          {syncFailed && (
            <button
              type="button"
              onClick={onSyncNow}
              className="px-3.5 py-1.5 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl inline-flex items-center gap-1.5 shadow-xs shrink-0 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          )}
        </div>

        {/* Visual Progress Bar */}
        <div
          className={`w-full h-2 rounded-full overflow-hidden ${
            recordsSyncBusy
              ? 'bg-[#E2D9DE] dark:bg-[#2C2428]'
              : syncFailed
                ? 'bg-red-200 dark:bg-red-900/50'
                : 'bg-emerald-200 dark:bg-emerald-900/50'
          }`}
        >
          {recordsSyncBusy ? (
            <div className="h-full rounded-full bg-gradient-to-l from-[#6b102e] to-[#9b1640] animate-sheet-progress" />
          ) : syncFailed ? (
            <div className="h-full w-full rounded-full bg-red-500/80" />
          ) : (
            <div className="h-full w-full rounded-full bg-emerald-600 transition-all duration-300" />
          )}
        </div>
      </section>
    </div>
  );
}
