import {AlertTriangle, CloudOff, Compass, RefreshCw, X} from 'lucide-react';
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
  showTripReminder,
  todayDate,
  lastTripInfo,
  onDismissTripReminder,
  onOpenNewTrip,
}: FloatingAnnouncementStackProps) {
  if (!showOfflineAnnouncement && !showTripReminder) {
    return null;
  }

  return (
    <div
      className="sticky top-[102px] sm:top-[106px] lg:top-[76px] z-20 mb-2.5 sm:mb-3 pointer-events-none"
      role="region"
      aria-label="إشعارات وتنبيهات هامة"
    >
      <div className="max-w-2xl mx-auto space-y-2 pointer-events-auto">
        {/* Announcement 1: Compact Non-Blocking Offline / Unsynced Operations */}
        {showOfflineAnnouncement && offlineItems.length > 0 && (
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
              <div className="max-h-24 overflow-y-auto space-y-1">
                {offlineItems.map((item, idx) => (
                  <p
                    key={item.requestId}
                    className="text-[11px] font-bold text-[#2B2226] dark:text-[#EFE9EC] leading-snug break-words"
                  >
                    <span className="text-[#7D0F2E] dark:text-amber-300 font-extrabold">
                      {idx + 1}. {item.title}:
                    </span>{' '}
                    {item.detail}
                    {item.failed && item.error ? ` (${item.error})` : ''}
                  </p>
                ))}
              </div>
              <p className="text-[10.5px] font-extrabold text-amber-900 dark:text-amber-300">
                {online
                  ? 'اضغط على «مزامنة الآن» عشان يتسجل.'
                  : 'الإنترنت مفصول — افتح النت ثم اضغط «مزامنة الآن» عشان يتسجل.'}
              </p>
            </div>
          </section>
        )}

        {/* Announcement 2: Compact Non-Blocking Daily Travel Allowance Reminder */}
        {showTripReminder && (
          <section className="rounded-2xl bg-[#FFFBEB]/98 dark:bg-[#231B0E]/98 backdrop-blur-sm border-2 border-amber-500 dark:border-amber-400 shadow-lg px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-amber-400/25 border border-amber-500/35 flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4 text-[#881337] dark:text-amber-300" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-extrabold text-[#1E1A18] dark:text-amber-100 leading-snug">
                  تذكير: لم تسجل بدل سفر اليوم{' '}
                  <span className="font-mono-tabular text-[11px] font-bold text-[#6b102e] dark:text-amber-300">
                    ({todayDate})
                  </span>
                </p>
                <p className="text-[11px] font-bold text-[#5E4A25] dark:text-amber-200/90 leading-snug break-words">
                  {lastTripInfo
                    ? `آخر تسجيل كان يوم ${lastTripInfo.dayLabel} عند ${lastTripInfo.locationLabel}`
                    : 'لا يوجد تسجيل بدل سفر سابق مسجّل لك حتى الآن.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenNewTrip}
                className="px-2.5 py-1.5 text-[11px] font-extrabold text-white bg-gradient-to-l from-[#6b102e] to-[#881337] hover:opacity-95 rounded-xl inline-flex items-center gap-1 shadow-2xs whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>تسجيل</span>
              </button>
              <button
                type="button"
                onClick={onDismissTripReminder}
                aria-label="إغلاق تذكير بدل السفر"
                className="w-7 h-7 rounded-full bg-amber-500/20 hover:bg-amber-500/35 text-[#1E1A18] dark:text-amber-100 border border-amber-500/35 flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
