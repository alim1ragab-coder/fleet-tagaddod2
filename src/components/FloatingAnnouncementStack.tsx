import {useEffect} from 'react';
import {AlertTriangle, CloudOff, Compass, RefreshCw, Trash2, X} from 'lucide-react';
import {DescribedQueuedItem} from '../utils/queueDescribe';

export interface LastTripInfo {
  dayLabel: string;
  locationLabel: string;
}

interface FloatingAnnouncementStackProps {
  showOfflineAnnouncement: boolean;
  offlineItems: DescribedQueuedItem[];
  online: boolean;
  onDismissOffline: () => void;
  onSyncNow: () => void;
  onRetryItem?: (requestId: string) => void;
  onRemoveItem?: (requestId: string) => void;
  showTripReminder: boolean;
  todayDate: string;
  lastTripInfo: LastTripInfo | null;
  onDismissTripReminder: () => void;
  onOpenNewTrip: () => void;
}

export function FloatingAnnouncementStack({
  showOfflineAnnouncement,
  offlineItems,
  online,
  onDismissOffline,
  onSyncNow,
  onRetryItem,
  onRemoveItem,
  showTripReminder,
  todayDate,
  lastTripInfo,
  onDismissTripReminder,
  onOpenNewTrip,
}: FloatingAnnouncementStackProps) {
  useEffect(() => {
    if (!showTripReminder) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showTripReminder]);

  const hasOfflineBanner = showOfflineAnnouncement && offlineItems.length > 0;
  if (!hasOfflineBanner && !showTripReminder) {
    return null;
  }

  return (
    <>
      {hasOfflineBanner && (
        <div
          className="sticky top-[102px] sm:top-[106px] lg:top-[76px] z-20 mb-2.5 sm:mb-3 pointer-events-none"
          role="region"
          aria-label="إشعارات المزامنة"
        >
          <div className="max-w-2xl mx-auto space-y-2 pointer-events-auto">
            <section className="rounded-2xl bg-white/98 dark:bg-[#161214]/98 backdrop-blur-sm border-2 border-[#7D0F2E] dark:border-rose-500 shadow-lg overflow-hidden">
              <div className="bg-gradient-to-l from-[#6b102e] to-[#881337] text-white px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CloudOff className="w-4 h-4 text-amber-300 shrink-0" />
                  <p className="text-xs sm:text-sm font-extrabold truncate">
                    عمليات لم تُسجَّل بعد ({offlineItems.length})
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onSyncNow}
                    className="px-2.5 py-1 text-[11px] font-extrabold text-[#1E1A18] bg-amber-300 hover:bg-amber-200 rounded-lg inline-flex items-center gap-1 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3 shrink-0" />
                    <span>مزامنة الآن</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDismissOffline}
                    aria-label="إغلاق إشعار المزامنة"
                    className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white border border-white/35 flex items-center justify-center shrink-0 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="px-3 py-2 space-y-1 bg-[#FFF9FA] dark:bg-[#1A1316]">
                <div className="max-h-28 overflow-y-auto space-y-1.5">
                  {offlineItems.map((item, idx) => (
                    <div
                      key={item.requestId}
                      className="flex items-center justify-between gap-2"
                    >
                      <p className="text-[11px] font-bold text-[#2B2226] dark:text-[#EFE9EC] leading-snug break-words min-w-0 flex-1">
                        <span className="text-[#7D0F2E] dark:text-amber-300 font-extrabold">
                          {idx + 1}. {item.title}:
                        </span>{' '}
                        {item.detail}
                        {item.failed && item.error ? ` (${item.error})` : ''}
                      </p>
                      <div className="flex items-center gap-1 shrink-0">
                        {onRetryItem && item.failed && (
                          <button
                            type="button"
                            onClick={() => onRetryItem(item.requestId)}
                            title="إعادة إرسال العملية"
                            aria-label="إعادة إرسال العملية"
                            className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                          </button>
                        )}
                        {onRemoveItem && (
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.requestId)}
                            title="حذف من قائمة المزامنة"
                            aria-label="حذف من قائمة المزامنة"
                            className="w-7 h-7 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800 flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[10.5px] font-extrabold text-amber-900 dark:text-amber-300">
                  {online
                    ? 'اضغط على «مزامنة الآن» عشان يتسجل.'
                    : 'الإنترنت مفصول — افتح النت ثم اضغط «مزامنة الآن» عشان يتسجل.'}
                </p>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Announcement 2: Large Centered Blocking Daily Travel Allowance Announcement */}
      {showTripReminder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dailyTripReminderTitle"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm"
        >
          <section className="w-full max-w-lg rounded-[30px] bg-white dark:bg-[#191417] border-2 border-[#7D0F2E] dark:border-amber-400 shadow-2xl overflow-hidden">
            {/* Header Banner */}
            <div className="bg-gradient-to-l from-[#6b102e] via-[#7D0F2E] to-[#991b42] text-white px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-amber-400/20 border-2 border-amber-300/60 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-7 h-7 sm:w-8 sm:h-8 text-amber-300" />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs sm:text-sm font-bold text-amber-200">
                    تنبيه يومي هام
                  </span>
                  <h2
                    id="dailyTripReminderTitle"
                    className="text-lg sm:text-2xl font-extrabold leading-tight"
                  >
                    لم تسجل بدل سفر اليوم!
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onDismissTripReminder}
                aria-label="إغلاق إعلان بدل السفر"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/30 flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-7 space-y-5 text-center bg-[#FAF8F5] dark:bg-[#191417]">
              <div className="inline-flex items-center justify-center px-4 py-1.5 rounded-full bg-[#7D0F2E]/10 dark:bg-amber-400/15 border border-[#7D0F2E]/25 dark:border-amber-400/35">
                <span className="text-xs sm:text-sm font-extrabold font-mono-tabular text-[#7D0F2E] dark:text-amber-300">
                  تاريخ اليوم: {todayDate}
                </span>
              </div>

              <p className="text-base sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-relaxed">
                أنت لم تقم بتسجيل بدل السفر الخاص بك لليوم حتى الآن.
              </p>

              <div className="rounded-2xl bg-[#FFFBEB] dark:bg-[#251C0F] border-2 border-amber-400/75 dark:border-amber-500/50 p-4">
                <p className="text-xs sm:text-sm font-extrabold text-[#5E4A25] dark:text-amber-200 leading-relaxed break-words">
                  {lastTripInfo
                    ? `آخر تسجيل بدل سفر كان يوم ${lastTripInfo.dayLabel} عند ${lastTripInfo.locationLabel}`
                    : 'لا يوجد تسجيل بدل سفر سابق مسجّل لك حتى الآن.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenNewTrip}
                  className="sm:flex-1 py-3.5 sm:py-4 px-5 text-base sm:text-lg font-extrabold text-white bg-gradient-to-l from-[#6b102e] to-[#881337] hover:opacity-95 rounded-2xl shadow-md inline-flex items-center justify-center gap-2.5 transition-opacity"
                >
                  <Compass className="w-5 h-5 text-amber-300 shrink-0" />
                  <span>تسجيل بدل سفر</span>
                </button>

                <button
                  type="button"
                  onClick={onDismissTripReminder}
                  className="py-3.5 sm:py-4 px-6 text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] bg-[#EFEAE3] dark:bg-[#261F23] hover:bg-[#E4DDD4] dark:hover:bg-[#32292E] border border-[#D8CEC2] dark:border-[#3A3035] rounded-2xl inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <X className="w-4 h-4 shrink-0" />
                  <span>إغلاق</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
