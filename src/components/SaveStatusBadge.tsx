import {AlertCircle, CheckCircle2, Clock, Loader2, RefreshCw} from 'lucide-react';

export type RecordSaveState = 'saving' | 'saved' | 'queued' | 'failed';

interface SaveStatusBadgeProps {
  status: RecordSaveState;
  savedAt?: string;
  error?: string;
  onRetry?: () => void;
  compact?: boolean;
}

function formatSavedTime(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} ${hh}:${min}`;
  }
  return '';
}

/**
 * Persistent per-record save status badge rendered directly alongside each record row/card.
 */
export function SaveStatusBadge({
  status,
  savedAt,
  error,
  onRetry,
  compact = false,
}: SaveStatusBadgeProps) {
  const timeLabel = formatSavedTime(savedAt);

  if (status === 'saving') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-lg bg-sky-100 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-800 font-bold whitespace-nowrap ${
          compact ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-0.5 text-xs'
        }`}
      >
        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
        <span>جاري الحفظ...</span>
      </span>
    );
  }

  if (status === 'queued') {
    return (
      <span
        title="في انتظار عودة الإنترنت وسيُرسل تلقائياً بالترتيب"
        className={`inline-flex items-center gap-1 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700 font-bold whitespace-nowrap ${
          compact ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-0.5 text-xs'
        }`}
      >
        <Clock className="w-3 h-3 shrink-0" />
        <span>في الانتظار</span>
      </span>
    );
  }

  if (status === 'failed') {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span
          title={error || 'فشل الإرسال إلى Google Sheets'}
          className={`inline-flex items-center gap-1.5 rounded-lg bg-red-100 dark:bg-red-950/50 text-red-800 dark:text-red-300 border border-red-300 dark:border-red-800 font-bold whitespace-nowrap ${
            compact ? 'px-2 py-1 text-xs' : 'px-2.5 py-1 text-xs'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>فشل الحفظ</span>
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span>إعادة المحاولة</span>
          </button>
        )}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 font-bold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-0.5 text-xs'
      }`}
    >
      <CheckCircle2 className="w-3 h-3 shrink-0" />
      <span>محفوظ{timeLabel ? ` · ${timeLabel}` : ''}</span>
    </span>
  );
}
