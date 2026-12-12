import React, {useState} from 'react';
import {
  ChevronLeft,
  CloudOff,
  LogIn,
  RefreshCw,
} from 'lucide-react';
import {Account, TabId} from '../types';
import {DescribedQueuedItem} from '../utils/queueDescribe';
import {
  BasculeTollIcon,
  ClientGpsIcon,
  DailyClosingIcon,
  DispatchSendIcon,
  ExtraShiftIcon,
  FleetAdminIcon,
  OilBeakerIcon,
  RecordsLedgerIcon,
  RouteAllowanceIcon,
  SettlementWalletIcon,
  TankerTruckIcon,
} from './FleetIcons';

interface HomeLauncherViewProps {
  user: Account | null;
  isAdmin: boolean;
  pendingExtraCount: number;
  todayTripsCount?: number;
  todayClosingsCount?: number;
  basculeCurrentBalance?: number;
  savedLocationsCount?: number;
  queuedPendingCount: number;
  queuedFailedCount: number;
  offlineItems?: DescribedQueuedItem[];
  online: boolean;
  onSyncQueueNow: () => void;
  onOpenTab: (tab: TabId) => void;
  onOpenLogin: () => void;
}

const HERO_TAGADDOD_IMG = '/assets/hero_tagaddod_tanker.jpg';

const TILE_IMAGES = {
  analysis: '/assets/tiles/tile_oil_analysis.jpg',
  dailyClosing: '/assets/tiles/tile_daily_closing.jpg',
  basculeTolls: '/assets/tiles/tile_bascule_tolls.jpg',
  travelTrips: '/assets/tiles/tile_travel_trips_v2.jpg',
  clientGps: '/assets/tiles/tile_client_gps.jpg',
  extraDay: '/assets/tiles/tile_extra_day.jpg',
  records: '/assets/tiles/tile_records.jpg',
  settlement: '/assets/tiles/tile_cash_settlement.jpg',
};

export function HomeLauncherView({
  user,
  isAdmin,
  pendingExtraCount,
  queuedPendingCount,
  queuedFailedCount,
  offlineItems = [],
  online,
  onSyncQueueNow,
  onOpenTab,
  onOpenLogin,
}: HomeLauncherViewProps) {
  const [heroError, setHeroError] = useState(false);
  const hasOfflineQueue = queuedPendingCount > 0 || queuedFailedCount > 0;

  return (
    <div className="space-y-6">
      {/* Seamless Integrated TAGADDOD Hero Canvas */}
      <section className="relative rounded-[28px] overflow-hidden bg-gradient-to-bl from-[#162146] via-[#3A112D] to-[#6b102e] text-white shadow-lg">
        {!heroError && (
          <div className="relative md:absolute md:inset-y-0 md:end-0 md:w-[56%] h-48 sm:h-56 md:h-full overflow-hidden pointer-events-none select-none">
            <img
              src={HERO_TAGADDOD_IMG}
              alt="TAGADDOD Fleet Tanker"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="w-full h-full object-cover object-center opacity-95"
              style={{
                maskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.98) 64%, rgba(0,0,0,0) 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.98) 64%, rgba(0,0,0,0) 100%)',
              }}
            />
            <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-[#3A112D] via-[#3A112D]/25 to-transparent rtl:bg-gradient-to-l" />
            <div className="md:hidden absolute inset-0 bg-gradient-to-t from-[#3A112D] via-[#3A112D]/20 to-transparent" />
          </div>
        )}

        <div className="relative z-10 px-5 pb-6 pt-3 md:py-7 md:px-8 md:w-[58%] space-y-4">
          <div className="min-w-0 space-y-0.5">
            <span
              dir="ltr"
              className="inline-block text-[11px] font-black tracking-[0.18em] text-amber-300"
            >
              TAGADDOD · DELTA FLEET
            </span>
            <span className="block text-xs font-bold text-white/85 truncate">
              بوابة مشغلي الحركة والمناديب
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug text-balance">
              {user ? `أهلاً بك، ${user.name}` : 'منظومة الحركة الميدانية'}
            </h1>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-xl">
              {user
                ? 'إدارة متكاملة لتحليل العينات، تقفيل اليوم، العهدة والبسكول، بدل السفر ومواقع العملاء.'
                : 'سجّل الدخول برقمك للوصول إلى تحليل العينات وكافة خدمات الأسطول.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {!user ? (
              <button
                type="button"
                onClick={onOpenLogin}
                className="px-5 py-3 min-h-[46px] text-sm font-extrabold text-[#1E171A] bg-amber-400 hover:bg-amber-300 rounded-2xl inline-flex items-center gap-2 whitespace-nowrap shadow-sm active:scale-[0.98] transition-all"
              >
                <LogIn className="w-4 h-4 text-[#6b102e]" />
                <span>تسجيل الدخول</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenTab('analysisTab')}
                  className="px-5 py-3 min-h-[46px] text-sm font-extrabold text-[#1E171A] bg-amber-400 hover:bg-amber-300 rounded-2xl inline-flex items-center gap-2 whitespace-nowrap shadow-sm active:scale-[0.98] transition-all"
                >
                  <OilBeakerIcon className="w-4 h-4 text-[#6b102e]" />
                  <span>تحليل عينة زيت</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('dailyClosingTab')}
                  className="px-5 py-3 min-h-[46px] text-sm font-extrabold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-2xl inline-flex items-center gap-2 whitespace-nowrap active:scale-[0.98] transition-all"
                >
                  <DailyClosingIcon className="w-4 h-4 text-amber-300" />
                  <span>تقفيل اليوم</span>
                </button>
              </>
            )}
          </div>
        </div>

        {heroError && (
          <div className="hidden md:flex items-center justify-center absolute inset-y-0 end-8 text-amber-300/30 pointer-events-none">
            <TankerTruckIcon className="w-28 h-28" />
          </div>
        )}
      </section>

      {/* Offline Queue Sync Alert (Shown only when pending offline records exist) */}
      {user && hasOfflineQueue && (
        <section aria-label="تنبيه المزامنة">
          <div className="p-4 rounded-2xl bg-[#FDF2F6] dark:bg-[#231018] border-2 border-[#7D0F2E]/40 dark:border-[#6b102e] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#6b102e] text-white flex items-center justify-center shrink-0">
                  <CloudOff className="w-5 h-5" />
                </div>
                <div className="text-xs sm:text-sm space-y-0.5">
                  <p className="font-extrabold text-[#6b102e] dark:text-rose-200">
                    لديك {queuedPendingCount + queuedFailedCount} عملية لم تُرفع للسيرفر بعد
                  </p>
                  <p className="font-bold text-amber-800 dark:text-amber-300">
                    اضغط على «مزامنة الآن» عشان يتسجل
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onSyncQueueNow}
                  className="px-4 py-2.5 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5 min-h-[42px] shadow-2xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>مزامنة الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('recordsTab')}
                  className="px-3.5 py-2.5 text-xs font-extrabold border border-[#7D0F2E]/35 text-[#6b102e] dark:text-rose-200 rounded-xl min-h-[42px]"
                >
                  السجلات
                </button>
              </div>
            </div>

            {offlineItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#7D0F2E]/15 dark:border-[#6b102e]/40">
                {offlineItems.map((item) => (
                  <div
                    key={item.requestId}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#3A3035] text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-extrabold text-[#6b102e] dark:text-amber-300">
                        {item.title}:{' '}
                      </span>
                      <span className="font-semibold text-[#1E1A18] dark:text-[#F5F2F0] break-words">
                        {item.detail}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                        item.failed
                          ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      }`}
                    >
                      {item.failed ? 'لم يكتمل' : 'معلق'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Admin-Only Command Strip */}
      {isAdmin && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-base sm:text-lg font-extrabold text-[#1E171A] dark:text-[#F7F3F5]">
              أدوات المشرف
            </h2>
            <span className="text-xs font-bold text-[#6B625C] dark:text-[#A89E96]">
              تحكم ومتابعة فورية
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <WideCommandTile
              title="تحرك السيارات (جروب الواتساب)"
              subtitle="تجهيز، حفظ ومنع تكرار خطوط سير السيارات والسائقين"
              icon={<DispatchSendIcon className="w-6 h-6" />}
              cardStyle="bg-gradient-to-br from-[#ECFDF5] via-[#F7FEFA] to-[#D1FAE5] border-[#7BD8AF] hover:border-emerald-600 dark:from-[#0E241A] dark:via-[#111B16] dark:to-[#132E21] dark:border-emerald-700/70"
              iconTone="bg-emerald-600 text-white shadow-xs"
              onClick={() => onOpenTab('dispatchTab')}
            />
            <WideCommandTile
              title="إدارة النظام"
              subtitle="مؤشرات الأداء، الحسابات، البدل والنسخ الاحتياطي"
              icon={<FleetAdminIcon className="w-6 h-6" />}
              cardStyle="bg-gradient-to-br from-[#FDF2F6] via-[#FFF9FB] to-[#FADCE8] border-[#DF9BB3] hover:border-[#6b102e] dark:from-[#261119] dark:via-[#1A1014] dark:to-[#2E131F] dark:border-[#7A2742]"
              iconTone="bg-[#6b102e] text-amber-300 shadow-xs"
              onClick={() => onOpenTab('adminTab')}
            />
          </div>
        </section>
      )}

      {/* Full-Bleed Bright Minimalist Illustrated Service Grid */}
      <section className="space-y-3.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-base sm:text-lg font-extrabold text-[#1E171A] dark:text-[#F5F2F0]">
            خدماتنا
          </h2>
          <span className="text-xs font-bold text-[#6B625C] dark:text-[#A89E96]">
            اختر الخدمة المطلوبة
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          <IllustratedServiceTile
            title="تحليل العينات"
            subtitle="حساب الجودة والخصم"
            imageSrc={TILE_IMAGES.analysis}
            imageAlt="تحليل عينات الزيت"
            imageScale="scale-[1.09] group-hover:scale-[1.13]"
            cornerIcon={<OilBeakerIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#0F2942] text-white"
            borderStyle="border-[#CBD5E1] hover:border-[#0F2942] dark:border-[#334155]"
            titleClass="text-[#0F2942] dark:text-sky-100"
            fallbackBg="bg-gradient-to-b from-[#F0F9FF] to-[#E0F2FE]"
            fallbackIcon={<OilBeakerIcon className="w-12 h-12 text-[#0F2942]" />}
            onClick={() => onOpenTab('analysisTab')}
          />

          <IllustratedServiceTile
            title="تقفيل اليوم"
            subtitle="الفاتورة والكمية"
            imageSrc={TILE_IMAGES.dailyClosing}
            imageAlt="تقفيل اليوم والفاتورة"
            cornerIcon={<DailyClosingIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#9E3D07] text-white"
            borderStyle="border-[#E2D4C0] hover:border-[#9E3D07] dark:border-[#5C3A21]"
            titleClass="text-[#0F2942] dark:text-amber-100"
            fallbackBg="bg-gradient-to-b from-[#FFF8EB] to-[#FDEBD0]"
            fallbackIcon={<DailyClosingIcon className="w-12 h-12 text-[#9E3D07]" />}
            onClick={() => onOpenTab('dailyClosingTab')}
          />

          <IllustratedServiceTile
            title="البسكول والكارتات"
            subtitle="الميزان وإيصالات الطريق"
            imageSrc={TILE_IMAGES.basculeTolls}
            imageAlt="ميزان البسكول والكارتات"
            cornerIcon={<BasculeTollIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#047857] text-white"
            borderStyle="border-[#BCE8D6] hover:border-[#047857] dark:border-emerald-800/75"
            titleClass="text-[#0F2942] dark:text-emerald-100"
            fallbackBg="bg-gradient-to-b from-[#ECFDF5] to-[#D1FAE5]"
            fallbackIcon={<BasculeTollIcon className="w-12 h-12 text-[#047857]" />}
            onClick={() => onOpenTab('basculeTollsTab')}
          />

          <IllustratedServiceTile
            title="بدل السفر"
            subtitle="الرحلات والمحافظات"
            imageSrc={TILE_IMAGES.travelTrips}
            imageAlt="رحلات بدل السفر"
            cornerIcon={<RouteAllowanceIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#0369A1] text-white"
            borderStyle="border-[#BAE6FD] hover:border-[#0369A1] dark:border-sky-800/75"
            titleClass="text-[#0F2942] dark:text-sky-100"
            fallbackBg="bg-gradient-to-b from-[#F0F9FF] to-[#E0F2FE]"
            fallbackIcon={<RouteAllowanceIcon className="w-12 h-12 text-[#0369A1]" />}
            onClick={() => onOpenTab('newTripTab')}
          />

          <IllustratedServiceTile
            title="مواقع العملاء"
            subtitle="دليل خرائط GPS"
            imageSrc={TILE_IMAGES.clientGps}
            imageAlt="خريطة مواقع العملاء GPS"
            cornerIcon={<ClientGpsIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#0D9488] text-white"
            borderStyle="border-[#99F6E4] hover:border-[#0D9488] dark:border-teal-800/75"
            titleClass="text-[#0F2942] dark:text-teal-100"
            fallbackBg="bg-gradient-to-b from-[#F0FDFA] to-[#CCFBF1]"
            fallbackIcon={<ClientGpsIcon className="w-12 h-12 text-[#0D9488]" />}
            onClick={() => onOpenTab('locationsTab')}
          />

          <IllustratedServiceTile
            title="يوم عمل إضافي"
            subtitle="تسجيل ومراجعة"
            imageSrc={TILE_IMAGES.extraDay}
            imageAlt="يوم عمل إضافي"
            cornerIcon={<ExtraShiftIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#B45309] text-white"
            borderStyle="border-[#FDE68A] hover:border-[#B45309] dark:border-amber-800/75"
            titleClass="text-[#0F2942] dark:text-amber-100"
            customArtwork={<ExtraDayLightIllustration />}
            onClick={() => onOpenTab('extraDayTab')}
          />

          <IllustratedServiceTile
            title="السجلات"
            subtitle={
              isAdmin && pendingExtraCount > 0
                ? `${pendingExtraCount} بانتظار المراجعة`
                : 'سجل الرحلات الشهري'
            }
            imageSrc={TILE_IMAGES.records}
            imageAlt="السجلات والتقارير"
            cornerIcon={<RecordsLedgerIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#3730A3] text-white"
            borderStyle="border-[#C7D2FE] hover:border-[#3730A3] dark:border-indigo-800/75"
            titleClass="text-[#0F2942] dark:text-indigo-100"
            badgeCount={isAdmin ? pendingExtraCount : 0}
            customArtwork={<RecordsLightIllustration />}
            onClick={() => onOpenTab('recordsTab')}
          />

          <IllustratedServiceTile
            title="تسوية العهدة"
            subtitle="المصروفات والإكراميات"
            imageSrc={TILE_IMAGES.settlement}
            imageAlt="تسوية العهدة والمصروفات"
            cornerIcon={<SettlementWalletIcon className="w-4 h-4" />}
            cornerBadgeClass="bg-[#047857] text-white"
            borderStyle="border-[#A7F3D0] hover:border-[#047857] dark:border-emerald-800/75"
            titleClass="text-[#0F2942] dark:text-emerald-100"
            fallbackBg="bg-gradient-to-b from-[#ECFDF5] to-[#D1FAE5]"
            fallbackIcon={<SettlementWalletIcon className="w-12 h-12 text-[#047857]" />}
            onClick={() => onOpenTab('settlementTab')}
          />
        </div>
      </section>
    </div>
  );
}

function WideCommandTile({
  title,
  subtitle,
  icon,
  cardStyle,
  iconTone,
  onClick,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  cardStyle: string;
  iconTone: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group w-full text-start p-4 rounded-2xl border-2 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 active:scale-[0.99] ${cardStyle}`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${iconTone}`}
        >
          {icon}
        </div>
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-sm sm:text-base font-extrabold text-[#1E171A] dark:text-[#F7F3F5] group-hover:text-[#6b102e] dark:group-hover:text-amber-300 transition-colors truncate">
            {title}
          </h3>
          <p className="text-xs text-[#5B524C] dark:text-[#C0B2B8] line-clamp-1">
            {subtitle}
          </p>
        </div>
      </div>
      <ChevronLeft className="w-5 h-5 text-[#6E6066] group-hover:text-[#6b102e] dark:text-white/60 dark:group-hover:text-amber-300 group-hover:-translate-x-1 transition-all shrink-0" />
    </button>
  );
}

function IllustratedServiceTile({
  title,
  subtitle,
  imageSrc,
  imageAlt,
  imagePos = 'object-center',
  imageScale = 'scale-[1.02] group-hover:scale-[1.06]',
  cornerIcon,
  cornerBadgeClass = 'bg-[#0F2942] text-white',
  borderStyle,
  titleClass,
  fallbackBg = 'bg-slate-50',
  fallbackIcon,
  customArtwork,
  badgeCount = 0,
  onClick,
}: {
  title: string;
  subtitle: string;
  imageSrc?: string;
  imageAlt?: string;
  imagePos?: string;
  imageScale?: string;
  cornerIcon?: React.ReactNode;
  cornerBadgeClass?: string;
  borderStyle: string;
  titleClass: string;
  fallbackBg?: string;
  fallbackIcon?: React.ReactNode;
  customArtwork?: React.ReactNode;
  badgeCount?: number;
  onClick: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative rounded-[22px] border-2 overflow-hidden flex flex-col text-center shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition-all bg-white dark:bg-[#161214] ${borderStyle}`}
    >
      {/* 4:3 Vector Illustration Frame */}
      <div className="relative w-full aspect-[4/3] pointer-events-none select-none overflow-hidden bg-white dark:bg-[#1E191B]">
        {imageSrc && !imgFailed ? (
          <img
            src={imageSrc}
            alt={imageAlt || title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full h-full object-cover ${imagePos} ${imageScale} transition-transform duration-300 dark:brightness-95`}
          />
        ) : customArtwork ? (
          <div className="w-full h-full transition-transform duration-300 group-hover:scale-105 dark:brightness-95">
            {customArtwork}
          </div>
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center ${fallbackBg}`}
          >
            {fallbackIcon}
          </div>
        )}

        {/* Top Corner Domain Icon Badge */}
        {cornerIcon && (
          <span
            className={`absolute top-2.5 end-2.5 z-10 w-8 h-8 rounded-xl flex items-center justify-center shadow-sm ring-1 ring-white/40 ${cornerBadgeClass}`}
            aria-hidden="true"
          >
            {cornerIcon}
          </span>
        )}

        {/* Badge for unread admin items */}
        {badgeCount > 0 && (
          <span className="absolute top-2.5 start-2.5 z-20 px-1.5 min-w-[22px] h-5 text-[10px] font-extrabold font-mono-tabular bg-red-600 text-white rounded-full flex items-center justify-center shadow ring-2 ring-white dark:ring-[#171315]">
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        )}
      </div>

      {/* Crisp Footer Title & Subtitle */}
      <div className="w-full px-2.5 py-2.5 bg-white dark:bg-[#161214] border-t border-[#EFEAE3] dark:border-[#2A2226] flex-1 flex flex-col justify-center">
        <h3 className={`text-sm sm:text-base font-extrabold leading-snug ${titleClass}`}>
          {title}
        </h3>
        <p className="text-[11px] font-bold text-[#5E554F] dark:text-[#C9BFC4] truncate mt-0.5">
          {subtitle}
        </p>
      </div>
    </button>
  );
}

/** Matching crisp flat-vector editorial illustration for "يوم عمل إضافي" */
function ExtraDayLightIllustration() {
  return (
    <svg
      viewBox="0 0 400 300"
      className="w-full h-full"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Two-tone flat backdrop */}
      <rect width="400" height="150" fill="#DCE8F2" />
      <rect y="150" width="400" height="150" fill="#FFF7E8" />
      <circle cx="86" cy="84" r="46" fill="#E9F2FA" />
      <path d="M280 54 A34 34 0 0 1 314 88 L280 88 Z" fill="#FDE68A" opacity="0.65" />

      {/* Ground baseline & subtle geometric accents */}
      <line x1="60" y1="242" x2="340" y2="242" stroke="#0F2942" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="84" cy="256" r="4" fill="#047857" />
      <circle cx="98" cy="256" r="4" fill="#0F2942" />
      <circle cx="112" cy="256" r="4" fill="#D97706" />
      <path d="M294 252 Q304 264 314 252" fill="none" stroke="#047857" strokeWidth="3.5" strokeLinecap="round" />

      {/* Desk calendar with crisp navy outline */}
      <rect x="86" y="64" width="186" height="178" rx="16" fill="#FFFFFF" stroke="#0F2942" strokeWidth="4.5" />
      <path d="M86 80 C86 71 93 64 102 64 L256 64 C265 64 272 71 272 80 L272 104 L86 104 Z" fill="#047857" stroke="#0F2942" strokeWidth="4.5" />
      <rect x="122" y="48" width="14" height="28" rx="7" fill="#F59E0B" stroke="#0F2942" strokeWidth="4" />
      <rect x="222" y="48" width="14" height="28" rx="7" fill="#F59E0B" stroke="#0F2942" strokeWidth="4" />

      {/* Calendar grid cells */}
      <rect x="108" y="122" width="38" height="28" rx="6" fill="#EFF6FF" stroke="#0F2942" strokeWidth="2.5" />
      <rect x="160" y="122" width="38" height="28" rx="6" fill="#EFF6FF" stroke="#0F2942" strokeWidth="2.5" />
      <rect x="212" y="122" width="38" height="28" rx="6" fill="#FEF3C7" stroke="#0F2942" strokeWidth="2.5" />
      <rect x="108" y="162" width="38" height="28" rx="6" fill="#EFF6FF" stroke="#0F2942" strokeWidth="2.5" />
      <rect x="160" y="162" width="38" height="28" rx="6" fill="#D1FAE5" stroke="#0F2942" strokeWidth="2.5" />
      <path d="M171 176 L177 182 L188 170" fill="none" stroke="#047857" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="212" y="162" width="38" height="28" rx="6" fill="#EFF6FF" stroke="#0F2942" strokeWidth="2.5" />
      <rect x="108" y="202" width="142" height="22" rx="6" fill="#FFFBEB" stroke="#0F2942" strokeWidth="2.5" />

      {/* Extra shift clock + plus badge */}
      <circle cx="282" cy="186" r="46" fill="#F59E0B" stroke="#0F2942" strokeWidth="4.5" />
      <circle cx="282" cy="186" r="34" fill="#FFFFFF" stroke="#0F2942" strokeWidth="3.5" />
      <path d="M282 168 V186 L296 194" fill="none" stroke="#0F2942" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="316" cy="144" r="18" fill="#047857" stroke="#0F2942" strokeWidth="3.5" />
      <path d="M316 136 V152 M308 144 H324" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

/** Matching crisp flat-vector editorial illustration for "السجلات" */
function RecordsLightIllustration() {
  return (
    <svg
      viewBox="0 0 400 300"
      className="w-full h-full"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {/* Two-tone flat backdrop */}
      <rect width="400" height="146" fill="#D5E3EE" />
      <rect y="146" width="400" height="154" fill="#F7F3E3" />
      <circle cx="318" cy="78" r="42" fill="#E5EFF7" />

      {/* Ground baseline & minimal geometric accents */}
      <line x1="56" y1="242" x2="344" y2="242" stroke="#0F2942" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="78" cy="256" r="4" fill="#047857" />
      <circle cx="94" cy="256" r="4" fill="#0F2942" />
      <circle cx="110" cy="256" r="4" fill="#F59E0B" />
      <path d="M286 254 H322" stroke="#0F2942" strokeWidth="3" strokeLinecap="round" />

      {/* Color-coded upright binder folders */}
      <rect x="74" y="84" width="42" height="158" rx="8" fill="#0F2942" stroke="#0F2942" strokeWidth="4" />
      <rect x="84" y="102" width="22" height="14" rx="4" fill="#F59E0B" />
      <rect x="118" y="72" width="42" height="170" rx="8" fill="#047857" stroke="#0F2942" strokeWidth="4" />
      <rect x="128" y="92" width="22" height="14" rx="4" fill="#FFFFFF" />
      <rect x="162" y="92" width="42" height="150" rx="8" fill="#EAB308" stroke="#0F2942" strokeWidth="4" />
      <rect x="172" y="110" width="22" height="14" rx="4" fill="#0F2942" />

      {/* Structured ledger card */}
      <rect x="196" y="76" width="132" height="166" rx="14" fill="#FFFFFF" stroke="#0F2942" strokeWidth="4.5" />
      <rect x="214" y="96" width="64" height="10" rx="5" fill="#0F2942" />
      <rect x="214" y="120" width="96" height="22" rx="6" fill="#EFF6FF" stroke="#0F2942" strokeWidth="2.5" />
      <circle cx="228" cy="131" r="5" fill="#047857" />
      <rect x="240" y="128" width="56" height="6" rx="3" fill="#64748B" />
      <rect x="214" y="152" width="96" height="22" rx="6" fill="#EFF6FF" stroke="#0F2942" strokeWidth="2.5" />
      <circle cx="228" cy="163" r="5" fill="#F59E0B" />
      <rect x="240" y="160" width="56" height="6" rx="3" fill="#64748B" />
      <rect x="214" y="184" width="96" height="22" rx="6" fill="#ECFDF5" stroke="#0F2942" strokeWidth="2.5" />
      <circle cx="228" cy="195" r="5" fill="#047857" />
      <rect x="240" y="192" width="48" height="6" rx="3" fill="#047857" />

      {/* Verified seal */}
      <circle cx="318" cy="214" r="26" fill="#FFFFFF" stroke="#0F2942" strokeWidth="4" />
      <circle cx="318" cy="214" r="18" fill="#047857" />
      <path d="M310 214 L316 220 L327 208" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
