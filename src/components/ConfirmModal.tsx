import {useEffect, useRef, useState} from 'react';
import {AlertTriangle, Lock, X} from 'lucide-react';
import {formatPinCountdown, pinLockRemainingMs, verifyAdminPin} from '../utils/pinGuard';
import {useAdminPin} from './AdminPinGate';

export interface ConfirmModalConfig {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  /**
   * Destructive or sensitive admin action: ask for the admin PIN again at the
   * moment the action runs, instead of trusting the open session. Rep sessions
   * never see the extra step.
   */
  requireAdminPin?: boolean;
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
 * When the config sets requireAdminPin and an admin is signed in, the confirm button
 * opens a PIN step in the same sheet before the action runs.
 */
export function ConfirmModal({config, onClose, busy = false}: ConfirmModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const {phone, isAdmin} = useAdminPin();
  const pinRequired = Boolean(config?.requireAdminPin) && isAdmin && Boolean(phone);

  const [step, setStep] = useState<'confirm' | 'pin'>('confirm');
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [lockRemaining, setLockRemaining] = useState(0);

  const locked = lockRemaining > 0;
  const working = busy || verifying;

  useEffect(() => {
    if (!config) return;
    setStep('confirm');
    setPin('');
    setPinError('');
    setVerifying(false);
    setLockRemaining(pinRequired ? pinLockRemainingMs('admin') : 0);
  }, [config, pinRequired]);

  useEffect(() => {
    if (!locked) return;
    const timer = window.setInterval(() => {
      const left = pinLockRemainingMs('admin');
      setLockRemaining(left);
      if (left <= 0) {
        window.clearInterval(timer);
        setPinError('');
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [locked]);

  useEffect(() => {
    if (!config) return;
    const focusTimer = window.setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !working) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [config, working, onClose]);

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

  const showPinStep = pinRequired && step === 'pin';
  const modalTitle = showPinStep ? 'تأكيد بالرقم السري للمشرف' : config.title;
  const modalTitleClass = showPinStep
    ? 'text-[#6b102e] dark:text-amber-300'
    : titleClass;
  const modalBorderClass = showPinStep
    ? 'border-[#6b102e] dark:border-amber-400'
    : borderClass;

  const runConfirm = async () => {
    await config.onConfirm();
  };

  const submitPin = async () => {
    if (verifying || locked) return;
    setVerifying(true);
    setPinError('');
    try {
      const res = await verifyAdminPin(phone, pin);
      if (res.ok) {
        setPin('');
        await runConfirm();
        return;
      }
      setPinError(res.message);
      setLockRemaining(res.reason === 'locked' ? Math.max(0, res.remainingMs || 0) : 0);
      setPin('');
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmClick = async () => {
    if (working) return;
    if (pinRequired && step === 'confirm') {
      setLockRemaining(pinLockRemainingMs('admin'));
      setStep('pin');
      return;
    }
    if (pinRequired) {
      await submitPin();
      return;
    }
    await runConfirm();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="appConfirmModalTitle"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      onClick={() => {
        if (!working) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-[24px] bg-[#ECEAEF] dark:bg-[#191417] border-2 ${modalBorderClass} p-5 shadow-2xl space-y-4`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {showPinStep ? (
              <Lock className={`w-5 h-5 shrink-0 ${modalTitleClass}`} />
            ) : (
              <AlertTriangle className={`w-5 h-5 shrink-0 ${modalTitleClass}`} />
            )}
            <h4
              id="appConfirmModalTitle"
              className={`text-base sm:text-lg font-extrabold leading-snug ${modalTitleClass}`}
            >
              {modalTitle}
            </h4>
          </div>
          <button
            type="button"
            disabled={working}
            onClick={onClose}
            aria-label="إغلاق"
            className="w-11 h-11 rounded-xl bg-white/80 dark:bg-[#261F23] text-[#1E1A18] dark:text-[#F5F2F0] flex items-center justify-center border border-[#DEDAE0] dark:border-[#3A3035] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#E5DDD5] leading-relaxed whitespace-pre-line">
          {showPinStep
            ? 'الإجراء ده بيغيّر بيانات مشتركة أو بيانات مناديب تانية. اكتب رقمك السري كمشرف عشان نكمل.'
            : config.message}
        </p>

        {showPinStep && (
          <div className="space-y-2">
            <label className="block space-y-1.5">
              <span className="block text-xs font-extrabold text-[#3D3631] dark:text-[#D5CCC4]">
                الرقم السري للمشرف
              </span>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#4F4742] dark:text-[#C9C0B8] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  autoFocus
                  dir="ltr"
                  disabled={working || locked}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (pinError) setPinError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      submitPin();
                    }
                  }}
                  placeholder="••••"
                  className="w-full ps-10 pe-4 py-3 min-h-[46px] text-base text-center tracking-[0.3em] font-mono-tabular bg-white dark:bg-[#1E191B] border-2 border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e] dark:focus:border-amber-400 focus:ring-2 focus:ring-[#6b102e]/20 disabled:opacity-60"
                />
              </div>
            </label>
            {pinError && (
              <p className="text-xs font-extrabold text-red-700 dark:text-red-400 leading-relaxed">
                {pinError}
              </p>
            )}
            {locked && !pinError && (
              <p className="text-xs font-extrabold text-amber-800 dark:text-amber-300 leading-relaxed">
                محاولات غلط كتير. حاول تاني بعد {formatPinCountdown(lockRemaining)}.
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={working}
            onClick={onClose}
            className="px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] bg-[#F6F5F8] dark:bg-[#261F23] hover:bg-[#EAE8EE] dark:hover:bg-[#32292E] border-2 border-[#C7C1CB] dark:border-[#4A3F45] rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-[#6b102e]/40"
          >
            {config.cancelLabel || 'إلغاء'}
          </button>
          <button
            type="button"
            data-instant-tap="true"
            disabled={working || (showPinStep && locked)}
            onClick={handleConfirmClick}
            className={`px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-extrabold rounded-xl shadow-xs transition-colors disabled:opacity-60 ${confirmBtnClass}`}
          >
            {showPinStep && locked
              ? `حاول تاني بعد ${formatPinCountdown(lockRemaining)}`
              : showPinStep && verifying
                ? 'جاري التأكيد...'
                : showPinStep
                  ? 'تأكيد'
                  : config.confirmLabel || 'تأكيد الحذف'}
          </button>
        </div>
      </div>
    </div>
  );
}
