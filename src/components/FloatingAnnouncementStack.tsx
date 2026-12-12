import React from 'react';
import {AlertTriangle, CloudOff, PlusCircle, RefreshCw, Route, X} from 'lucide-react';
import {DescribedQueuedItem} from '../utils/queueDescribe';

interface FloatingAnnouncementStackProps {
  showOfflineAnnouncement: boolean;
  offlineItems: DescribedQueuedItem[];
  online: boolean;
  onDismissOffline: () => void;
  onSyncNow: () => void;
  showTripReminder: boolean;
  todayDate: string;
  lastTripInfo: {dayLabel: string; locationLabel: string} | null;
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
  if (!showOfflineAnnouncement && !showTripReminder) return null;

  return (
    <div className="space-y-2.5 mb-4">
      {showOfflineAnnouncement && (
        <div
          role="region"
          aria-label="تنبيه العمليات المحفوظة للمزامنة"
          className="p-3.5 sm:p-4 rounded-2xl bg-[#FDF2F6] dark:bg-[#231018] border border-[#7D0F2E]/35 dark:border-[#881337] shadow-xs space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#7D0F2E] text-amber-300 flex items-center justify-center shrink-0">
                <CloudOff className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-[#6b102e] dark:text-amber-200">
                  يوجد {offlineItems.length} طلب محفوظ محليًا بانتظار المزامنة
                </p>
                <p className="text-[11px] font-semibold text-[#5E554F] dark:text-[#C5BBB4] truncate">
                  {online
                    ? 'الاتصال متاح الآن — اضغط مزامنة لإرسالها إلى Google Sheets.'
                    : 'ستُرسل الطلبات تلقائيًا فور عودة الإنترنت.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onSyncNow}
                className="px-3 py-1.5 min-h-[36px] text-[11px] font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>مزامنة</span>
              </button>
              <button
                type="button"
                onClick={onDismissOffline}
                aria-label="إخفاء التنبيه"
                className="p-1.5 rounded-lg text-[#6B625C] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {offlineItems.slice(0, 4).map((item) => (
              <span
                key={item.requestId}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                  item.failed
                    ? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900'
                    : 'bg-white text-[#1E1A18] border-[#E5DDD5] dark:bg-[#161214] dark:text-[#F5F2F0] dark:border-[#342A2E]'
                }`}
              >
                {item.failed && <AlertTriangle className="w-3 h-3 text-red-600 shrink-0" />}
                <span>
                  {item.title}: {item.detail}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {showTripReminder && (
        <div
          role="region"
          aria-label="تذكير تسجيل بدل السفر اليومي"
          className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-l from-[#FFF8EB] to-[#FEF3C7] dark:from-[#261D0D] dark:to-[#1F170A] border border-amber-400/60 dark:border-amber-700/60 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Route className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs sm:text-sm font-extrabold text-[#451A03] dark:text-amber-200">
                لم تسجّل رحلة بدل سفر لليوم ({todayDate}) بعد
              </p>
              {lastTripInfo && (
                <p className="text-[11px] font-bold text-[#78350F] dark:text-amber-300/85 truncate">
                  آخر رحلة مسجلة: {lastTripInfo.dayLabel} — {lastTripInfo.locationLabel}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              onClick={onOpenNewTrip}
              className="px-3.5 py-2 min-h-[38px] text-xs font-extrabold text-white bg-[#7D0F2E] hover:bg-[#640B24] rounded-xl inline-flex items-center gap-1.5 shadow-2xs"
            >
              <PlusCircle className="w-3.5 h-3.5 text-amber-300" />
              <span>سجّل رحلة اليوم</span>
            </button>
            <button
              type="button"
              onClick={onDismissTripReminder}
              aria-label="تأجيل التذكير"
              className="p-2 rounded-xl text-[#78350F] dark:text-amber-300 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
