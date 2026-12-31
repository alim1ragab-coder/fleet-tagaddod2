import {useEffect} from 'react';
import {ArrowLeftRight, Sparkles, Truck} from 'lucide-react';
import {normalizePhone} from '../utils/sheetsApi';

const MOVEMENT_UPDATE_SEEN_PREFIX = 'tagaddod_movement_report_update_seen_v1:';

function getMovementUpdateStorageKey(phone?: string, fallbackId?: string): string {
  const idPart = normalizePhone(phone) || String(fallbackId || '').trim();
  if (!idPart) return '';
  return `${MOVEMENT_UPDATE_SEEN_PREFIX}${idPart}`;
}

export function hasSeenMovementUpdate(phone?: string, fallbackId?: string): boolean {
  const key = getMovementUpdateStorageKey(phone, fallbackId);
  if (!key) return true;
  try {
    return Boolean(localStorage.getItem(key));
  } catch {
    return false;
  }
}

export function markMovementUpdateSeen(phone?: string, fallbackId?: string): void {
  const key = getMovementUpdateStorageKey(phone, fallbackId);
  if (!key) return;
  try {
    localStorage.setItem(key, new Date().toISOString());
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface MovementUpdateModalProps {
  open: boolean;
  onTryNow: () => void;
}

export function MovementUpdateModal({open, onTryNow}: MovementUpdateModalProps) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="movementUpdateModalTitle"
      className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
    >
      <div className="w-full max-w-md rounded-[28px] overflow-hidden bg-white dark:bg-[#161214] border-2 border-[#6b102e]/30 dark:border-amber-400/40 shadow-2xl">
        {/* Visual Header */}
        <div className="relative bg-gradient-to-bl from-[#162146] via-[#3A112D] to-[#6b102e] px-6 py-9 sm:py-11 flex items-center justify-center">
          <div className="relative flex items-center justify-center w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-white/15 border border-white/25 text-white shadow-xl backdrop-blur-xs">
            <Truck className="w-14 h-14 sm:w-16 sm:h-16 text-amber-300" strokeWidth={2.1} />
            <span className="absolute -top-3 -start-3 w-11 h-11 rounded-2xl bg-amber-400 text-[#1E171A] flex items-center justify-center shadow-lg">
              <Sparkles className="w-6 h-6" strokeWidth={2.3} />
            </span>
            <span className="absolute -bottom-3 -end-3 w-11 h-11 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-lg">
              <ArrowLeftRight className="w-6 h-6" strokeWidth={2.4} />
            </span>
          </div>
        </div>

        {/* Content */}
        <div className="px-6 py-6 sm:px-8 sm:py-7 text-center space-y-5">
          <div className="space-y-2.5">
            <h2
              id="movementUpdateModalTitle"
              className="text-2xl sm:text-3xl font-black text-[#6b102e] dark:text-amber-300 leading-tight"
            >
              فيه تحديث جديد
            </h2>
            <p className="text-sm sm:text-base font-semibold text-[#4A433E] dark:text-[#E5DDD5] leading-relaxed">
              بقى فيه إبلاغ التحركات والعودة من على الويب. سجّل خروج العربية والأوراق والرخصة قبل ما تمشي، وأول ما ترجع سجّل العودة والمشاكل اللي قابلتك.
            </p>
          </div>

          <button
            type="button"
            onClick={onTryNow}
            className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-gradient-to-l from-[#6b102e] to-[#8f183d] hover:from-[#5a0d27] hover:to-[#7a1333] text-white text-base sm:text-lg font-extrabold shadow-lg active:scale-[0.98] transition-all"
          >
            جرب الآن
          </button>
        </div>
      </div>
    </div>
  );
}
