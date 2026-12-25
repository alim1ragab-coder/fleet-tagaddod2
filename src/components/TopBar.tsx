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
 * One continuous raised strip carrying the four named keys — home, refresh,
 * theme, profile — divided into equal cells, with the status capsule hanging
 * under the middle of the strip like a tab. Each cell keeps its own colour
 * wash and icon colour so a key stays recognisable at a glance, and the strip
 * keeps the raised treatment the rest of the app uses (gradient + inset
 * highlights + soft outer shadow, no blur, no animation).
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

// Per-key wash: a light tint in day mode, a deeper one at night. Kept faint so
// the strip still reads as one surface rather than four separate cards.
const WASH: Record<KeyTone, string> = {
  home: 'bg-[#8a1338]/[0.08] dark:bg-[#12a79a]/[0.09]',
  emerald: 'bg-[#0F766E]/[0.08] dark:bg-[#0F766E]/[0.16]',
  rose: 'bg-[#BE123C]/[0.08] dark:bg-[#7B2E52]/[0.26]',
  blue: 'bg-[#1D4ED8]/[0.08] dark:bg-[#2F5B99]/[0.22]',
};

const ICON_TONE: Record<KeyTone, string> = {
  home: 'text-[#8a1338] dark:text-[#F3C079]',
  emerald: 'text-[#0F766E] dark:text-[#6EE7B7]',
  rose: 'text-[#BE123C] dark:text-[#F7A8C0]',
  blue: 'text-[#1D4ED8] dark:text-[#93C5FD]',
};

const KEY_LABEL =
  'text-[10px] font-extrabold leading-none tracking-tight whitespace-nowrap select-none ' +
  'text-[#3E3834] dark:text-[#D7E3E4]';

interface BarKeyProps {
  label: string;
  ariaLabel: string;
  tone: KeyTone;
  icon: React.ReactNode;
  current?: boolean;
  /** Shows the small amber back chip in the corner: the key takes you somewhere. */
  backChip?: boolean;
  /** The first cell in the strip carries no divider. */
  first?: boolean;
  onClick: () => void;
}

function BarKey({label, ariaLabel, tone, icon, current, backChip, first, onClick}: BarKeyProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={current ? 'page' : undefined}
      title={ariaLabel}
      className={`relative flex-1 min-w-0 flex flex-col items-center justify-center gap-[2px] pt-[2px] pb-[10px] ${WASH[tone]} ${
        first ? '' : 'border-s border-[#E5D3BC]/80 dark:border-[#255057]'
      } transition-colors duration-150 active:bg-black/[0.03] dark:active:bg-white/[0.04] ${
        current ? 'shadow-[inset_0_3px_7px_rgba(64,34,24,0.20)] dark:shadow-[inset_0_3px_7px_rgba(0,0,0,0.55)]' : ''
      } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/80`}
    >
      <span className={`shrink-0 flex items-center justify-center ${ICON_TONE[tone]}`}>{icon}</span>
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
      <div className="px-2 sm:px-4 pt-[6px] pb-[7px] lg:max-w-3xl lg:mx-auto">
        {/* The strip: one raised surface, four equal cells. */}
        <div className="overflow-hidden rounded-[18px] border-2 border-[#E5D3BC] dark:border-[#255057] bg-gradient-to-b from-[#FFFDF9] to-[#F1E4D3] dark:from-[#123136] dark:to-[#0A2126] shadow-[inset_0_1px_0_#FFFFFF,inset_0_-3px_0_rgba(120,90,70,0.10),0_2px_4px_rgba(64,34,24,0.10),0_10px_18px_-12px_rgba(64,34,24,0.45)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-3px_0_rgba(0,0,0,0.5),0_2px_6px_rgba(0,0,0,0.5)]">
          <div className="flex items-stretch h-[54px]">
            <BarKey
              first
              label="الرئيسية"
              ariaLabel="الرجوع للصفحة الرئيسية"
              tone="home"
              current={view === 'app' && isHome}
              backChip={!(view === 'app' && isHome)}
              onClick={onHome}
              icon={<House className="w-[21px] h-[21px] shrink-0" strokeWidth={2.6} />}
            />

            <BarKey
              label="تحديث"
              ariaLabel="تحديث البيانات"
              tone="emerald"
              onClick={onRefresh}
              icon={<HeaderUpdateBadgeIcon className="w-[21px] h-[21px] shrink-0" />}
            />

            <BarKey
              label={themeLabel}
              ariaLabel={themeAction}
              tone="rose"
              onClick={onToggleTheme}
              icon={
                themeMode === 'dark' ? (
                  <HeaderSunBadgeIcon className="w-[21px] h-[21px] shrink-0" />
                ) : (
                  <HeaderMoonBadgeIcon className="w-[21px] h-[21px] shrink-0" />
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
                icon={<HeaderProfileBadgeIcon className="w-[21px] h-[21px] shrink-0" />}
              />
            ) : (
              <BarKey
                label="دخول"
                ariaLabel="تسجيل الدخول"
                tone="blue"
                current={view === 'auth'}
                onClick={onLogin}
                icon={<LogIn className="w-[20px] h-[20px] shrink-0" strokeWidth={2.4} />}
              />
            )}
          </div>
        </div>

        {/* Status tab: connection + last sync, hanging under the middle of the
            strip so the whole header reads as one unit. */}
        <div className="relative -mt-[9px] flex justify-center">
          <span
            data-topbar-status="true"
            className="inline-flex items-center gap-1.5 h-[20px] px-2.5 rounded-full border border-[#E8DFD5] bg-gradient-to-b from-[#FFFDF9] to-[#F2E8DC] text-[11px] font-bold leading-none text-[#3E3834] whitespace-nowrap shadow-[inset_0_1px_0_#FFFFFF,inset_0_-1px_0_rgba(120,90,70,0.12),0_1px_2px_rgba(64,34,24,0.14)] dark:border-[#204349] dark:from-[#0B2026] dark:to-[#0E2A2F] dark:text-[#A7EAE3] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),inset_0_-1px_0_rgba(0,0,0,0.45),0_1px_2px_rgba(0,0,0,0.45)]"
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
