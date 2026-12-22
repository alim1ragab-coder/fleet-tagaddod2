import {AlertCircle, CalendarDays, Clock, Loader2, RefreshCw, X} from 'lucide-react';

export type QueueLineStatus = 'queued' | 'saving' | 'failed' | 'pending';

export interface QueueDetailLine {
  id: string;
  /** queue = waiting on this phone, extraReview = waiting for the supervisor */
  source: 'queue' | 'extraReview';
  title: string;
  owner: string;
  when: string;
  status: QueueLineStatus;
  error?: string;
}

interface QueueDetailsPanelProps {
  lines: QueueDetailLine[];
  onClose: () => void;
  onRetry: (requestId: string) => void;
  onDismiss: (requestId: string) => void;
  onReviewExtra: () => void;
}

function statusChip(status: QueueLineStatus, error?: string) {
  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg bg-sky-100 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-800 px-2 py-0.5 text-xs font-bold whitespace-nowrap">
        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
        <span>بيتبعت</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span
        title={error || 'اتأكد من النت وحاول تاني'}
        className="inline-flex items-center gap-1 rounded-lg bg-red-50 dark:bg-[#3E1D24] text-red-700 dark:text-[#EEF1F6] border border-red-200 dark:border-[#7A3340] px-2 py-0.5 text-xs font-bold whitespace-nowrap"
      >
        <AlertCircle className="w-3 h-3 shrink-0" />
        <span>مش راضي يتسجل</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 dark:bg-[#204349] text-amber-800 dark:text-[#A7EAE3] border border-amber-200/80 dark:border-[#204349] px-2 py-0.5 text-xs font-bold whitespace-nowrap">
      <Clock className="w-3 h-3 shrink-0" />
      <span>{status === 'pending' ? 'للمراجعة' : 'بانتظار الإرسال'}</span>
    </span>
  );
}

export function QueueDetailsPanel({
  lines,
  onClose,
  onRetry,
  onDismiss,
  onReviewExtra,
}: QueueDetailsPanelProps) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center">
      <button
        type="button"
        aria-label="إغلاق"
        onClick={onClose}
        className="absolute inset-0 bg-black/45"
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full sm:max-w-md max-h-[78vh] overflow-y-auto bg-white dark:bg-[#161214] rounded-t-3xl sm:rounded-3xl border-2 border-[#6b102e]/70 dark:border-[#881337] shadow-xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            اللي مستني في السجلات ({lines.length})
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-10 h-10 rounded-full bg-[#F3EDE7] dark:bg-[#241B1E] text-[#6b102e] dark:text-amber-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {lines.length === 0 ? (
          <p className="text-sm font-bold text-[#4A433E] dark:text-[#D0C7BF] text-center py-6">
            مفيش حاجة مستنية. كل حاجة اتسجلت.
          </p>
        ) : (
          <ul className="space-y-2">
            {lines.map((line) => (
              <li
                key={line.id}
                className="rounded-2xl border border-[#E5DDD5] dark:border-[#2C2428] bg-[#FAF8F5] dark:bg-[#1E191B] p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      {line.title}
                    </p>
                    <p className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF] break-words">
                      {line.owner || 'بدون اسم'}
                    </p>
                    <p className="text-xs font-mono-tabular text-[#6E645C] dark:text-[#A79C94]">
                      {line.when}
                    </p>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1.5">
                    {statusChip(line.status, line.error)}
                    <div className="flex items-center gap-1.5">
                      {line.source === 'extraReview' ? (
                        <button
                          type="button"
                          onClick={onReviewExtra}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#6b102e] text-white text-xs font-extrabold"
                        >
                          <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                          <span>راجع</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRetry(line.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#6b102e]/40 text-[#6b102e] dark:text-amber-300 dark:border-amber-300/40 text-xs font-extrabold"
                        >
                          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                          <span>حاول تاني</span>
                        </button>
                      )}
                      {line.source === 'queue' && line.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => onDismiss(line.id)}
                          aria-label="شيل السجل"
                          className="w-8 h-8 rounded-lg border border-[#C9BFB6] dark:border-[#3A3035] text-[#6E645C] dark:text-[#D0C7BF] flex items-center justify-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
