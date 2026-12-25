import React from 'react';
import {ArrowRight, House, Loader2, LogIn} from 'lucide-react';
import {Account} from '../types';
import {
  HeaderMoonBadgeIcon,
  HeaderProfileBadgeIcon,
  HeaderSunBadgeIcon,
  HeaderUpdateBadgeIcon,
} from './FleetIcons';

/**
 * The app's top bar.
 *
 * One row of four named keys — home, refresh, theme, profile — that share the
 * full width of the phone, then a centred status capsule carrying the
 * connection state and the last sync time. The keys keep the raised treatment
 * (gradients + inset highlights + soft outer shadow, no blur, no animation)
 * and each one keeps its own colour so it stays recognisable at a glance.
 */
export interface TopBarProps {
  online: boolean;
  syncing: boolean;
  lastUpdate: string;
  themeMode: 'light' | 'dark';
  user: Account | null;
  /** 'app' | 'auth' | 'profile' — profile hides the home button's current state. */
  view: 'app' | 'auth' | 'profile';
  isHome: boolean;
  hidden: boolean;
  onHome: () => void;
  onRefresh: () => void;
  onToggleTheme: () => void;
  onProfile: () => void;
  onLogin: () => void;
}

type KeyTone = 'home' | 'emerald' | 'rose' | 'blue';

// Day / night faces. Every face is a gradient plus inset highlights: the same
// depth language the rest of the app uses, nothing that needs a GPU.
const TONE_CLASS: Record<KeyTone, string> = {
  home:
    'border-[#E3B872] bg-gradient-to-b from-[#8a1338] to-[#5d0e28] text-white ' +
    'shadow-[inset_0_1px_0_rgba(255,255,255,0.28),inset_0_-3px_0_rgba(0,0,0,0.28),0_3px_5px_rgba(64,34,24,0.24),0_10px_16px_-10px_rgba(64,34,24,0.45)] ' +
    'dark:border-[#0c9488] dark:from-[#12a79a] dark:to-[#0b655d] dark:text-[#eef1f6] ' +
    'dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.32),inset_0_-3px_0_rgba(0,0,0,0.45),0_3px_6px_rgba(0,0,0,0.5),0_10px_16px_-10px_rgba(12,148,136,0.5)]',
  emerald:
    'border-[#6EE7B7] bg-gradient-to-b from-[#F8FFFB] to-[#E1FAEE] text-[#065F46] ' +
    'shadow-[inset_0_1px_0_#FFFFFF,inset_0_-2px_0_rgba(5,150,105,0.18),0_2px_3px_rgba(5,150,105,0.16),0_8px_12px_-8px_rgba(5,150,105,0.38)] ' +
    'dark:border-[#1E6A4E] dark:from-[#12332B] dark:to-[#0B231D] dark:text-[#A7EAE3] ' +
    'dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),inset_0_-2px_0_rgba(0,0,0,0.55),0_2px_4px_rgba(0,0,0,0.5)]',
  rose:
    'border-[#F3B5C8] bg-gradient-to-b from-[#FFFAFB] to-[#FCE7EF] text-[#8A1338] ' +
    'shadow-[inset_0_1px_0_#FFFFFF,inset_0_-2px_0_rgba(125,15,46,0.16),0_2px_3px_rgba(125,15,46,0.14),0_8px_12px_-8px_rgba(125,15,46,0.34)] ' +
    'dark:border-[#7B2E52] dark:from-[#341726] dark:to-[#25101C] dark:text-[#F7C6D8] ' +
    'dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),inset_0_-2px_0_rgba(0,0,0,0.55),0_2px_4px_rgba(0,0,0,0.5)]',
  blue:
    'border-[#93C5FD] bg-gradient-to-b from-[#F8FCFF] to-[#E4F0FE] text-[#18529D] ' +
    'shadow-[inset_0_1px_0_#FFFFFF,inset_0_-2px_0_rgba(24,82,157,0.16),0_2px_3px_rgba(24,82,157,0.14),0_8px_12px_-8px_rgba(24,82,157,0.34)] ' +
    'dark:border-[#2F5B99] dark:from-[#17283F] dark:to-[#101C2C] dark:text-[#BFDBFE] ' +
    'dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),inset_0_-2px_0_rgba(0,0,0,0.55),0_2px_4px_rgba(0,0,0,0.5)]',
};

const KEY_BASE =
  'group relative flex flex-1 lg:flex-none min-w-0 h-[50px] lg:h-[46px] px-1 lg:px-3 rounded-[15px] border-2 ' +
  'flex flex-col lg:flex-row items-center justify-center gap-[2px] lg:gap-2 ' +
  'transition-[transform,box-shadow] duration-150 ease-out active:translate-y-[1px] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80';

const KEY_LABEL =
  'text-[11px] lg:text-[12px] font-extrabold leading-[1.25] whitespace-nowrap ' +
  'tracking-tight select-none pb-[1px]';

interface BarKeyProps {
  label: string;
  ariaLabel: string;
  tone: KeyTone;
  icon: React.ReactNode;
  current?: boolean;
  /** Shows the small amber back chip in the corner: the key takes you somewhere. */
  backChip?: boolean;
  onClick: () => void;
}

function BarKey({label, ariaLabel, tone, icon, current, backChip, onClick}: BarKeyProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={current ? 'page' : undefined}
      title={ariaLabel}
      className={`${KEY_BASE} ${TONE_CLASS[tone]} ${
        current
          ? 'border-amber-300 dark:border-[#A7EAE3] shadow-[inset_0_3px_7px_rgba(0,0,0,0.45)] dark:shadow-[inset_0_3px_7px_rgba(0,0,0,0.6)]'
          : 'hover:-translate-y-[1px]'
      }`}
    >
      <span className="shrink-0 flex items-center justify-center">{icon}</span>
      <span className={KEY_LABEL}>{label}</span>
      {backChip ? (
        <span
          aria-hidden="true"
          className="absolute top-[4px] end-[4px] w-[15px] h-[15px] rounded-full bg-amber-400 text-[#5d0e28] flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
        >
          <ArrowRight className="w-[10px] h-[10px]" strokeWidth={3.4} />
        </span>
      ) : null}
    </button>
  );
}

export function TopBar({
  online,
  syncing,
  lastUpdate,
  themeMode,
  user,
  view,
  isHome,
  hidden,
  onHome,
  onRefresh,
  onToggleTheme,
  onProfile,
  onLogin,
}: TopBarProps) {
  const themeLabel = themeMode === 'dark' ? 'نهاري' : 'ليلي';
  const themeAction = themeMode === 'dark' ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي';

  return (
    <header
      dir="rtl"
      data-top-bar="true"
      className={`sticky top-0 z-[35] pt-safe bg-[#FFFDF9]/95 dark:bg-[#132B2F] backdrop-blur-xs border-b border-[#E8DFD5] dark:border-[#204349] transition-transform duration-200 ease-out will-change-transform ${
        hidden ? '-translate-y-full pointer-events-none' : 'translate-y-0'
      }`}
    >
      <div className="px-2 sm:px-5 pt-[4px] pb-[4px] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-[3px] lg:gap-3">
        <div className="flex items-stretch gap-1.5 sm:gap-2 lg:flex-none">
          <BarKey
            label="الرئيسية"
            ariaLabel="الرجوع للصفحة الرئيسية"
            tone="home"
            current={view === 'app' && isHome}
            backChip={!(view === 'app' && isHome)}
            onClick={onHome}
            icon={<House className="w-[23px] h-[23px] shrink-0 text-amber-300 dark:text-amber-300" strokeWidth={2.5} />}
          />

          <BarKey
            label="تحديث"
            ariaLabel="تحديث البيانات"
            tone="emerald"
            onClick={onRefresh}
            icon={<HeaderUpdateBadgeIcon className="w-[22px] h-[22px] shrink-0" />}
          />

          <BarKey
            label={themeLabel}
            ariaLabel={themeAction}
            tone="rose"
            onClick={onToggleTheme}
            icon={
              themeMode === 'dark' ? (
                <HeaderSunBadgeIcon className="w-[22px] h-[22px] shrink-0" />
              ) : (
                <HeaderMoonBadgeIcon className="w-[22px] h-[22px] shrink-0" />
              )
            }
          />

          {user ? (
            <BarKey
              label="حسابي"
              ariaLabel="حسابي"
              tone="blue"
              current={view === 'profile'}
              onClick={onProfile}
              icon={<HeaderProfileBadgeIcon className="w-[22px] h-[22px] shrink-0" />}
            />
          ) : (
            <BarKey
              label="دخول"
              ariaLabel="تسجيل الدخول"
              tone="blue"
              current={view === 'auth'}
              onClick={onLogin}
              icon={<LogIn className="w-[21px] h-[21px] shrink-0" strokeWidth={2.4} />}
            />
          )}
        </div>

        {/* Status capsule: connection + last sync, centred under the keys so it
            reads as one deliberate strip instead of two labels at the edges. */}
        <div className="flex justify-center lg:justify-start lg:flex-none">
          <span
            data-topbar-status="true"
            className="inline-flex items-center gap-1.5 h-[19px] px-2.5 rounded-full border border-[#E8DFD5] bg-gradient-to-b from-[#FFFDF9] to-[#F2E8DC] text-[11px] font-bold leading-none text-[#3E3834] whitespace-nowrap shadow-[inset_0_1px_0_#FFFFFF,inset_0_-1px_0_rgba(120,90,70,0.12),0_1px_2px_rgba(64,34,24,0.14)] dark:border-[#204349] dark:from-[#0B2026] dark:to-[#0E2A2F] dark:text-[#A7EAE3] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-1px_0_rgba(0,0,0,0.45),0_1px_2px_rgba(0,0,0,0.45)]"
          >
            <span
              aria-hidden="true"
              className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                online ? 'bg-emerald-500 dark:bg-[#A7EAE3]' : 'bg-[#B45309] dark:bg-[#F0A24A]'
              }`}
            />
            <span
              className={
                online
                  ? 'text-emerald-800 dark:text-[#A7EAE3]'
                  : 'text-[#B45309] dark:text-[#F0A24A]'
              }
            >
              {online ? 'متصل' : 'غير متصل'}
            </span>
            <span aria-hidden="true" className="opacity-35">
              ·
            </span>
            {syncing ? (
              <span
                role="status"
                aria-live="polite"
                aria-label="جاري التحديث"
                className="inline-flex items-center shrink-0"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6b102e] dark:text-[#A7EAE3]" />
              </span>
            ) : (
              <span className="font-mono-tabular whitespace-nowrap">
                آخر تحديث: {lastUpdate || 'لم يتزامن بعد'}
              </span>
            )}
          </span>
        </div>
      </div>
    </header>
  );
}
