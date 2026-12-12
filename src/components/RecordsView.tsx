import React, {useMemo, useState} from 'react';
import {
  BarChart3,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  RefreshCw,
  Route,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Account,
  CloseDaySheetRecord,
  ExtraDay,
  MonthlySummaryRow,
  QueuedMutation,
  RecordsSubView,
  Trip,
} from '../types';
import {normalizePhone} from '../utils/sheetsApi';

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
  onChangeTripPage: (page: number) => Promise<void>;
  extraDays: ExtraDay[];
  extraCount: number;
  pendingExtraCount: number;
  pendingExtraIds: string[];
  queuedExtraDays: ExtraDay[];
  extraCurrentPage: number;
  onChangeExtraPage: (page: number) => Promise<void>;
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
  findQueuedReview: (type: 'trip' | 'extra', recordId: string) => QueuedMutation | null;
  findQueuedRecord: (action: string, localId: string) => QueuedMutation | null;
  onRetryQueue: (requestId: string) => Promise<void>;
  onRemoveQueue: (requestId: string) => void;
  onExportTripsExcel: (from: string, to: string) => Promise<void>;
  onExportExtraExcel: (from: string, to: string) => Promise<void>;
  onFetchAllTrips: (from: string, to: string) => Promise<Trip[]>;
  onFetchAllExtraDays: (from: string, to: string) => Promise<ExtraDay[]>;
  closeDays: CloseDaySheetRecord[];
  queuedCloseDays: CloseDaySheetRecord[];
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
  queuedExtraDays,
  extraCurrentPage,
  onChangeExtraPage,
  monthlySummary,
  summaryMonth,
  onChangeSummaryMonth,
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
  closeDays,
  queuedCloseDays,
}: RecordsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [exportFrom, setExportFrom] = useState(`${summaryMonth}-01`);
  const [exportTo, setExportTo] = useState('');
  const [previewProof, setPreviewProof] = useState<string | null>(null);
  const [closingModalRep, setClosingModalRep] = useState<{
    name: string;
    phone: string;
  } | null>(null);

  // Month bounds: Day 1 to the exact last day of the selected YYYY-MM month
  const monthBounds = useMemo(() => {
    const [yStr, mStr] = (summaryMonth || new Date().toISOString().slice(0, 7)).split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const month = Number(mStr) || new Date().getMonth() + 1;
    const lastDay = new Date(year, month, 0).getDate();
    const paddedMonth = String(month).padStart(2, '0');
    return {
      start: `${year}-${paddedMonth}-01`,
      end: `${year}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`,
    };
  }, [summaryMonth]);

  // All CloseDay records in selected month (Day 1 -> Last Day) merged with queued close days
  const monthCloseDays = useMemo(() => {
    const seenIds = new Set<string>();
    const all = [...queuedCloseDays, ...closeDays].filter((item) => {
      if (!item || !item.date) return false;
      if (item.date < monthBounds.start || item.date > monthBounds.end) return false;
      if (item.id && seenIds.has(item.id)) return false;
      if (item.id) seenIds.add(item.id);
      return true;
    });
    return all.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [closeDays, monthBounds.end, monthBounds.start, queuedCloseDays]);

  // Compute exact monthly received quantity & top clients per rep from CloseDay records
  const computedSummaryRows = useMemo(() => {
    const map = new Map<string, MonthlySummaryRow>();
    monthlySummary.forEach((row) => {
      const key = normalizePhone(row.phone) || row.name;
      map.set(key, {...row});
    });

    const closeStats = new Map<
      string,
      {
        qty: number;
        ordQty: number;
        count: number;
        name: string;
        phone: string;
        clients: Map<string, number>;
      }
    >();

    monthCloseDays.forEach((c) => {
      const phone = normalizePhone(c.ownerPhone) || normalizePhone(user.phone);
      const name = c.repName || user.name || phone;
      const key = phone || name;
      const prev = closeStats.get(key) || {
        qty: 0,
        ordQty: 0,
        count: 0,
        name,
        phone,
        clients: new Map<string, number>(),
      };
      prev.qty += Number(c.receivedQty || 0);
      prev.ordQty += Number(c.orderQty || 0);
      prev.count += 1;
      const client = String(c.client || '').trim();
      if (client) {
        prev.clients.set(client, (prev.clients.get(client) || 0) + 1);
      }
      closeStats.set(key, prev);
    });

    closeStats.forEach((stat, key) => {
      const existing = map.get(key);
      const topClients = Array.from(stat.clients.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([client, count]) => ({client, count}));

      if (existing) {
        map.set(key, {
          ...existing,
          closeDayCount: Math.max(Number(existing.closeDayCount || 0), stat.count),
          totalReceivedQty: Math.max(Number(existing.totalReceivedQty || 0), stat.qty),
          totalOrderQty: Math.max(Number(existing.totalOrderQty || 0), stat.ordQty),
          topClients: topClients.length > 0 ? topClients : existing.topClients,
        });
      } else {
        map.set(key, {
          month: summaryMonth,
          phone: stat.phone,
          name: stat.name,
          tripCount: 0,
          tripAllowance: 0,
          approvedExtraCount: 0,
          pendingExtraCount: 0,
          closeDayCount: stat.count,
          totalReceivedQty: stat.qty,
          totalOrderQty: stat.ordQty,
          topClients,
        });
      }
    });

    return Array.from(map.values()).filter((r) =>
      isAdmin ? true : normalizePhone(r.phone) === normalizePhone(user.phone)
    );
  }, [isAdmin, monthCloseDays, monthlySummary, summaryMonth, user.name, user.phone]);

  const monthTotalReceivedAll = useMemo(
    () => monthCloseDays.reduce((s, c) => s + Number(c.receivedQty || 0), 0),
    [monthCloseDays]
  );

  const combinedTrips = useMemo(() => {
    const all = [...queuedTrips, ...trips];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (t) =>
        (t.client || '').toLowerCase().includes(q) ||
        (t.place || '').toLowerCase().includes(q) ||
        (t.repName || '').toLowerCase().includes(q) ||
        (t.date || '').includes(q)
    );
  }, [queuedTrips, searchQuery, trips]);

  const combinedExtraDays = useMemo(() => {
    const all = [...queuedExtraDays, ...extraDays];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (e) =>
        (e.reason || '').toLowerCase().includes(q) ||
        (e.repName || '').toLowerCase().includes(q) ||
        (e.date || '').includes(q)
    );
  }, [extraDays, queuedExtraDays, searchQuery]);

  const closingModalItems = useMemo(() => {
    if (!closingModalRep) return [];
    const targetPhone = normalizePhone(closingModalRep.phone);
    return monthCloseDays.filter((c) =>
      targetPhone
        ? normalizePhone(c.ownerPhone) === targetPhone ||
          (!c.ownerPhone && c.repName === closingModalRep.name)
        : c.repName === closingModalRep.name
    );
  }, [closingModalRep, monthCloseDays]);

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header & Sync Toolbar */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              السجلات والتقارير
            </h2>
            <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
              آخر تحديث: {recordsLastUpdate || 'غير متزامن بعد'}
              {recordsSyncError ? ` · ${recordsSyncError}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {subView !== 'home' && (
              <button
                type="button"
                onClick={() => {
                  onChangeSubView('home');
                  setSearchQuery('');
                }}
                className="px-3 py-2 text-xs font-extrabold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl inline-flex items-center gap-1"
              >
                <ChevronRight className="w-3.5 h-3.5" />
                <span>الأقسام</span>
              </button>
            )}
            <button
              type="button"
              disabled={recordsSyncBusy}
              onClick={() => onSyncNow()}
              className="px-3.5 py-2 text-xs font-extrabold text-white bg-[#6b102e] hover:opacity-95 disabled:opacity-50 rounded-xl inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${recordsSyncBusy ? 'animate-spin' : ''}`} />
              <span>{recordsSyncBusy ? 'جاري المزامنة...' : 'مزامنة الآن'}</span>
            </button>
          </div>
        </div>

        {/* Sub-view tabs */}
        <div className="flex flex-wrap gap-2 pt-1">
          {[
            {id: 'home' as RecordsSubView, label: 'نظرة عامة'},
            {id: 'trips' as RecordsSubView, label: `بدل السفر (${tripCount})`},
            {
              id: 'extra' as RecordsSubView,
              label: `الإضافي (${extraCount})`,
              badge: isAdmin ? pendingExtraCount : 0,
            },
            {id: 'summary' as RecordsSubView, label: 'ملخص الشهر والتقفيل'},
            {id: 'closings' as RecordsSubView, label: `سجل التقفيل (${monthCloseDays.length})`},
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeSubView(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                subView === tab.id
                  ? 'bg-[#6b102e] text-white'
                  : 'bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] text-[#1E1A18] dark:text-[#F5F2F0]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge && tab.badge > 0 ? (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-red-600 text-white font-mono-tabular">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </section>

      {/* HOME SUBVIEW */}
      {subView === 'home' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onChangeSubView('trips')}
            className="p-5 rounded-[24px] bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] hover:border-[#0369A1] text-start space-y-2 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-2xl bg-[#0369A1] text-white flex items-center justify-center">
                <Route className="w-5 h-5" />
              </div>
              <ChevronLeft className="w-5 h-5 text-[#7E767A]" />
            </div>
            <h3 className="text-base font-extrabold">سجل رحلات بدل السفر</h3>
            <p className="text-xs font-bold text-[#0369A1] dark:text-sky-300 font-mono-tabular">
              {tripCount} رحلة · إجمالي البدل: {tripAllowanceTotal.toLocaleString('ar-EG')} جنيه
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeSubView('extra')}
            className="p-5 rounded-[24px] bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] hover:border-[#B45309] text-start space-y-2 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-2xl bg-[#B45309] text-white flex items-center justify-center">
                <CalendarPlus className="w-5 h-5" />
              </div>
              {isAdmin && pendingExtraCount > 0 ? (
                <span className="px-2.5 py-1 text-xs font-extrabold bg-red-600 text-white rounded-full">
                  {pendingExtraCount} بانتظار المراجعة
                </span>
              ) : (
                <ChevronLeft className="w-5 h-5 text-[#7E767A]" />
              )}
            </div>
            <h3 className="text-base font-extrabold">سجل الأيام الإضافية</h3>
            <p className="text-xs font-bold text-[#B45309] dark:text-amber-300 font-mono-tabular">
              {extraCount} يوم إضافي مسجل
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeSubView('summary')}
            className="p-5 rounded-[24px] bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] hover:border-[#6b102e] text-start space-y-2 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-2xl bg-[#6b102e] text-amber-300 flex items-center justify-center">
                <BarChart3 className="w-5 h-5" />
              </div>
              <ChevronLeft className="w-5 h-5 text-[#7E767A]" />
            </div>
            <h3 className="text-base font-extrabold">ملخص شهر المندوب</h3>
            <p className="text-xs font-bold text-[#6b102e] dark:text-amber-300 font-mono-tabular">
              من {monthBounds.start} إلى {monthBounds.end} ·{' '}
              {monthTotalReceivedAll.toLocaleString('ar-EG')} كجم
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeSubView('closings')}
            className="p-5 rounded-[24px] bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] hover:border-[#9E3D07] text-start space-y-2 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-2xl bg-[#9E3D07] text-white flex items-center justify-center">
                <ClipboardCheck className="w-5 h-5" />
              </div>
              <ChevronLeft className="w-5 h-5 text-[#7E767A]" />
            </div>
            <h3 className="text-base font-extrabold">سجل تقفيل اليوم الشهري</h3>
            <p className="text-xs font-bold text-[#9E3D07] dark:text-amber-300 font-mono-tabular">
              {monthCloseDays.length} عملية تقفيل في شهر {summaryMonth}
            </p>
          </button>
        </div>
      )}

      {/* TRIPS SUBVIEW */}
      {subView === 'trips' && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#7E767A] absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالعميل أو البلد أو المندوب..."
                className="w-full ps-9 pe-3 py-2 text-xs font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={exportFrom}
                onChange={(e) => setExportFrom(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
              />
              <input
                type="date"
                value={exportTo}
                onChange={(e) => setExportTo(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
              />
              <button
                type="button"
                onClick={() => onExportTripsExcel(exportFrom, exportTo)}
                className="px-3 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>تصدير Excel</span>
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {combinedTrips.length === 0 ? (
              <p className="text-center py-8 text-xs text-[#6B625C]">لا توجد رحلات مسجلة.</p>
            ) : (
              combinedTrips.map((trip) => {
                const qItem = trip.isLocalQueue
                  ? findQueuedRecord('add_trip', trip.id)
                  : null;
                const canDelete =
                  !trip.isLocalQueue &&
                  (isAdmin || normalizePhone(trip.ownerPhone) === normalizePhone(user.phone));
                return (
                  <div
                    key={trip.id}
                    className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm font-extrabold">{trip.client}</strong>
                        <span className="px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 font-bold">
                          {trip.place}
                        </span>
                        <span className="font-mono-tabular text-[#5E554F] dark:text-[#A89E96]">
                          {trip.date}
                        </span>
                      </div>
                      <p className="text-[#5E554F] dark:text-[#C5BBB4] font-bold">
                        {trip.repName || trip.repPhone} · بدل:{' '}
                        <span className="font-mono-tabular text-emerald-700 dark:text-emerald-300">
                          {trip.allowance} ج
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {qItem && (
                        <>
                          <button
                            type="button"
                            onClick={() => onRetryQueue(qItem.requestId)}
                            className="px-2.5 py-1.5 text-xs font-bold bg-amber-500 text-white rounded-xl"
                          >
                            إعادة
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveQueue(qItem.requestId)}
                            className="p-1.5 text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm('هل تريد حذف هذه الرحلة؟')) onDeleteTrip(trip.id);
                          }}
                          className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => onChangeTripPage(Math.max(1, currentPage - 1))}
              className="px-3 py-1.5 text-xs font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl disabled:opacity-40"
            >
              السابق
            </button>
            <span className="text-xs font-mono-tabular font-bold">صفحة {currentPage}</span>
            <button
              type="button"
              onClick={() => onChangeTripPage(currentPage + 1)}
              className="px-3 py-1.5 text-xs font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            >
              التالي
            </button>
          </div>
        </section>
      )}

      {/* EXTRA DAYS SUBVIEW */}
      {subView === 'extra' && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onBulkReviewExtra('approved')}
                  className="px-3.5 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>قبول الكل المعلّق ({pendingExtraCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => onBulkReviewExtra('rejected')}
                  className="px-3.5 py-2 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl inline-flex items-center gap-1"
                >
                  <XCircle className="w-4 h-4" />
                  <span>رفض الكل</span>
                </button>
                {hasFailedExtraReviews && (
                  <button
                    type="button"
                    onClick={() => onRetryFailedExtraReviews()}
                    className="px-3 py-2 text-xs font-extrabold bg-amber-500 text-white rounded-xl"
                  >
                    إعادة إرسال المراجعات المتعثرة
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => onExportExtraExcel(exportFrom, exportTo)}
              className="px-3 py-2 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5 ms-auto"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تصدير Excel</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {combinedExtraDays.length === 0 ? (
              <p className="text-center py-8 text-xs text-[#6B625C]">لا توجد أيام إضافية.</p>
            ) : (
              combinedExtraDays.map((item) => {
                const queuedRev = findQueuedReview('extra', item.id);
                const qLocal = item.isLocalQueue
                  ? findQueuedRecord('add_extra_day', item.id)
                  : null;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm font-extrabold">
                          {item.repName || item.repPhone || user.name}
                        </strong>
                        <span className="font-mono-tabular px-2 py-0.5 rounded-lg bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E]">
                          {item.date}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-extrabold inline-flex items-center gap-1 ${
                            item.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'rejected'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {item.status === 'approved' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : item.status === 'rejected' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>
                            {item.status === 'approved'
                              ? 'مقبول'
                              : item.status === 'rejected'
                                ? 'مرفوض'
                                : queuedRev
                                  ? 'جاري إرسال القرار...'
                                  : 'معلق'}
                          </span>
                        </span>
                      </div>
                      <p className="text-[#5E554F] dark:text-[#C5BBB4] font-semibold">
                        {item.reason}
                      </p>
                      {item.proofData && (
                        <button
                          type="button"
                          onClick={() => setPreviewProof(item.proofData || null)}
                          className="text-[11px] font-bold text-[#6b102e] dark:text-amber-300 underline"
                        >
                          عرض صورة الإثبات
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isAdmin &&
                        !item.isLocalQueue &&
                        item.status === 'pending' &&
                        !queuedRev && (
                          <>
                            <button
                              type="button"
                              onClick={() => onSingleReviewExtra(item.id, 'approved')}
                              className="px-3 py-1.5 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl"
                            >
                              موافقة
                            </button>
                            <button
                              type="button"
                              onClick={() => onSingleReviewExtra(item.id, 'rejected')}
                              className="px-3 py-1.5 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl"
                            >
                              رفض
                            </button>
                          </>
                        )}
                      {qLocal && (
                        <>
                          <button
                            type="button"
                            onClick={() => onRetryQueue(qLocal.requestId)}
                            className="px-2.5 py-1.5 text-xs font-bold bg-amber-500 text-white rounded-xl"
                          >
                            إعادة
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveQueue(qLocal.requestId)}
                            className="p-1.5 text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {!item.isLocalQueue &&
                        (isAdmin ||
                          normalizePhone(item.ownerPhone) === normalizePhone(user.phone)) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm('حذف سجل اليوم الإضافي؟')) onDeleteExtraDay(item.id);
                            }}
                            className="p-2 text-red-600 rounded-xl"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              disabled={extraCurrentPage <= 1}
              onClick={() => onChangeExtraPage(Math.max(1, extraCurrentPage - 1))}
              className="px-3 py-1.5 text-xs font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl disabled:opacity-40"
            >
              السابق
            </button>
            <span className="text-xs font-mono-tabular font-bold">
              صفحة {extraCurrentPage}
            </span>
            <button
              type="button"
              onClick={() => onChangeExtraPage(extraCurrentPage + 1)}
              className="px-3 py-1.5 text-xs font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            >
              التالي
            </button>
          </div>
        </section>
      )}

      {/* MONTHLY SUMMARY SUBVIEW */}
      {subView === 'summary' && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3.5">
            <div>
              <h3 className="text-base font-extrabold">ملخص شهر المندوب</h3>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96] font-mono-tabular">
                الفترة من {monthBounds.start} إلى {monthBounds.end}
              </p>
            </div>
            <input
              type="month"
              value={summaryMonth}
              onChange={(e) => onChangeSummaryMonth(e.target.value)}
              className="px-3.5 py-2 text-sm font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {computedSummaryRows.map((row) => (
              <div
                key={row.phone || row.name}
                className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {row.name}
                    </h4>
                    <span className="text-[11px] font-mono-tabular text-[#6B625C] dark:text-[#A89E96]">
                      {row.phone}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setClosingModalRep({name: row.name, phone: row.phone})}
                    className="px-3 py-1.5 text-xs font-extrabold text-white bg-[#9E3D07] hover:bg-[#7C2D05] rounded-xl"
                  >
                    تفاصيل التقفيل
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">
                    <span className="block text-[10px] text-[#6B625C]">الكمية المستلمة</span>
                    <strong className="text-sm font-extrabold font-mono-tabular text-[#9E3D07] dark:text-amber-300">
                      {Number(row.totalReceivedQty || 0).toLocaleString('ar-EG')} كجم
                    </strong>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">
                    <span className="block text-[10px] text-[#6B625C]">الرحلات / البدل</span>
                    <strong className="text-sm font-extrabold font-mono-tabular text-[#0369A1] dark:text-sky-300">
                      {row.tripCount || 0} ({Number(row.tripAllowance || 0)} ج)
                    </strong>
                  </div>
                  <div className="p-2 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">
                    <span className="block text-[10px] text-[#6B625C]">إضافي مقبول</span>
                    <strong className="text-sm font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-300">
                      {row.approvedExtraCount || 0}
                    </strong>
                  </div>
                </div>

                {row.topClients && row.topClients.length > 0 && (
                  <p className="text-[11px] font-semibold text-[#5E554F] dark:text-[#C5BBB4]">
                    أكثر العملاء زيارة:{' '}
                    {row.topClients.map((c) => `${c.client} (${c.count})`).join(' · ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* CLOSINGS SUBVIEW */}
      {subView === 'closings' && (
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold">
                سجلات تقفيل اليوم لشهر {summaryMonth}
              </h3>
              <p className="text-xs font-bold text-[#9E3D07] dark:text-amber-300 font-mono-tabular">
                إجمالي الكمية المستلمة ({monthBounds.start} ← {monthBounds.end}):{' '}
                {monthTotalReceivedAll.toLocaleString('ar-EG')} كجم
              </p>
            </div>
            <input
              type="month"
              value={summaryMonth}
              onChange={(e) => onChangeSummaryMonth(e.target.value)}
              className="px-3.5 py-2 text-sm font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            />
          </div>

          {monthCloseDays.length === 0 ? (
            <p className="text-center py-8 text-xs text-[#6B625C]">
              لا توجد عمليات تقفيل مسجلة في هذا الشهر.
            </p>
          ) : (
            <div className="space-y-2">
              {monthCloseDays.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <strong className="text-sm font-extrabold">{c.client}</strong>
                    <p className="text-[#5E554F] dark:text-[#A89E96]">
                      <span className="font-mono-tabular">{c.date}</span> · {c.repName || user.name} ·{' '}
                      {c.vehicle}
                    </p>
                  </div>
                  <div className="text-end font-mono-tabular">
                    <strong className="block text-sm font-extrabold text-[#9E3D07] dark:text-amber-300">
                      {Number(c.receivedQty || 0).toLocaleString('ar-EG')} كجم
                    </strong>
                    {c.orderQty > 0 && (
                      <span className="text-[11px] text-[#6B625C]">
                        أوردر: {Number(c.orderQty).toLocaleString('ar-EG')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Closing Details Modal */}
      {closingModalRep && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setClosingModalRep(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-3xl p-5 shadow-2xl space-y-4 max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3">
              <div>
                <h3 className="text-base font-extrabold">
                  تفاصيل التقفيل · {closingModalRep.name}
                </h3>
                <p className="text-xs font-mono-tabular text-[#6B625C]">
                  من {monthBounds.start} إلى {monthBounds.end} ({closingModalItems.length} عملية)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClosingModalRep(null)}
                className="p-2 rounded-xl border border-[#E5DDD5] dark:border-[#342A2E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-2 flex-1">
              {closingModalItems.length === 0 ? (
                <p className="text-center py-6 text-xs text-[#6B625C]">
                  لا توجد فواتير تقفيل مسجلة لهذا المندوب في هذا الشهر.
                </p>
              ) : (
                closingModalItems.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between text-xs"
                  >
                    <div>
                      <strong className="font-extrabold">{c.client}</strong>
                      <p className="font-mono-tabular text-[#5E554F] dark:text-[#A89E96]">
                        {c.date} · {c.vehicle}
                      </p>
                    </div>
                    <strong className="font-mono-tabular text-sm text-[#9E3D07] dark:text-amber-300">
                      {Number(c.receivedQty || 0).toLocaleString('ar-EG')} كجم
                    </strong>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Extra-Day Proof Lightbox */}
      {previewProof && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewProof(null)}
        >
          <div className="relative max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewProof(null)}
              className="absolute -top-3 -end-3 w-9 h-9 rounded-full bg-white text-[#1E1A18] flex items-center justify-center shadow-lg"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={previewProof}
              alt="إثبات اليوم الإضافي"
              className="w-full max-h-[80vh] object-contain rounded-2xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
