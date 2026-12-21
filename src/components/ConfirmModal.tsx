import {useEffect, useRef} from 'react';
import {AlertTriangle, X} from 'lucide-react';

export interface ConfirmModalConfig {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => void | Promise<void>;
}

interface ConfirmModalProps {
  config: ConfirmModalConfig | null;
  onClose: () => void;
  busy?: boolean;
}

/**
 * Shared in-app confirmation modal matching the existing AnalysisView dialog style.
 * Destructive confirm button, Cancel focused by default, never uses native window.confirm().
 */
export function ConfirmModal({config, onClose, busy = false}: ConfirmModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!config) return;
    const focusTimer = window.setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [config, busy, onClose]);

  if (!config) return null;

  const isWarning = config.tone === 'warning';
  const borderClass = isWarning
    ? 'border-amber-600 dark:border-amber-400'
    : 'border-red-600 dark:border-red-500';
  const titleClass = isWarning
    ? 'text-amber-800 dark:text-amber-300'
    : 'text-red-700 dark:text-red-400';
  const confirmBtnClass = isWarning
    ? 'bg-amber-600 hover:bg-amber-700 text-white'
    : 'bg-red-600 hover:bg-red-700 text-white';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="appConfirmModalTitle"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-[24px] bg-[#ECEAEF] dark:bg-[#191417] border-2 ${borderClass} p-5 shadow-2xl space-y-4`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className={`w-5 h-5 shrink-0 ${titleClass}`} />
            <h4
              id="appConfirmModalTitle"
              className={`text-base sm:text-lg font-extrabold leading-snug ${titleClass}`}
            >
              {config.title}
            </h4>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 rounded-xl bg-white/80 dark:bg-[#261F23] text-[#1E1A18] dark:text-[#F5F2F0] flex items-center justify-center border border-[#DEDAE0] dark:border-[#3A3035] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#E5DDD5] leading-relaxed whitespace-pre-line">
          {config.message}
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] bg-[#F6F5F8] dark:bg-[#261F23] hover:bg-[#EAE8EE] dark:hover:bg-[#32292E] border-2 border-[#C7C1CB] dark:border-[#4A3F45] rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-[#6b102e]/40"
          >
            {config.cancelLabel || 'إلغاء'}
          </button>
          <button
            type="button"
            data-instant-tap="true"
            disabled={busy}
            onClick={async () => {
              await config.onConfirm();
            }}
            className={`px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-extrabold rounded-xl shadow-xs transition-colors disabled:opacity-60 ${confirmBtnClass}`}
          >
            {config.confirmLabel || 'تأكيد الحذف'}
          </button>
        </div>
      </div>
    </div>
  );
}
