import React, {useEffect, useRef, useState} from 'react';
import {ChevronLeft, FlaskConical, LogIn, Truck} from 'lucide-react';
import {Account, TabId} from '../types';
import {getDisplayRepName} from '../utils/arabicNormalize';
import {DescribedQueuedItem} from '../utils/queueDescribe';
import {
  BasculeTollIcon,
  ClientGpsIcon,
  DailyClosingIcon,
  DispatchSendIcon,
  ExtraShiftIcon,
  OilBeakerIcon,
  RecordsLedgerIcon,
  RouteAllowanceIcon,
  SettlementWalletIcon,
  TankerTruckIcon,
} from './FleetIcons';

interface HomeLauncherViewProps {
  user: Account | null;
  isAdmin: boolean;
  isSupervisor?: boolean;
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
  onRetryQueueItem?: (requestId: string) => void;
  onRemoveQueueItem?: (requestId: string) => void;
  onOpenTab: (tab: TabId) => void;
  onOpenLogin: () => void;
  lastUpdate?: string;
}

// The hero photo is only ever shown at 378x208 on a phone and 566x293 on desktop,
// so it ships as WebP at 2x and 3x of that box instead of one 712 KB 1376x768 JPEG.
const HERO_TAGADDOD_IMG_2X = '/src/assets/images/hero_tagaddod_modern_2x.webp';
const HERO_TAGADDOD_IMG_3X = '/src/assets/images/hero_tagaddod_modern_3x.webp';

const TILE_IMAGES = {
  analysis: '/assets/tiles/tile_oil_analysis.webp',
  dailyClosing: '/assets/tiles/tile_daily_closing.webp',
  basculeTolls: '/assets/tiles/tile_bascule_tolls.webp',
  travelTrips: '/assets/tiles/tile_travel_trips.webp',
  clientGps: '/assets/tiles/tile_client_gps.webp',
  settlement: '/assets/tiles/tile_cash_settlement.webp',
  extraDay: '/assets/tiles/tile_extra_day.webp',
  records: '/assets/tiles/tile_records.webp',
};

export function HomeLauncherView({
  user,
  isAdmin,
  isSupervisor,
  pendingExtraCount,
  onOpenTab,
  onOpenLogin,
}: HomeLauncherViewProps) {
  const [heroError, setHeroError] = useState(false);
  const [heroLoaded, setHeroLoaded] = useState(false);
  const heroImgRef = useRef<HTMLImageElement | null>(null);

  // A cached photo can finish before React attaches onLoad, so check once on mount too.
  useEffect(() => {
    if (heroImgRef.current?.complete) {
      setHeroLoaded(true);
    }
  }, []);

  return (
    <div className="space-y-6">
      {/* Seamless Integrated TAGADDOD Hero Canvas */}
      <section data-hero-canvas="true" className="relative rounded-[28px] overflow-hidden bg-gradient-to-bl from-[#162146] via-[#3A112D] to-[#6b102e] text-white shadow-lg">
        {!heroError && (
          <div className="relative md:absolute md:inset-y-0 md:end-0 md:w-[60%] h-52 sm:h-60 md:h-full overflow-hidden pointer-events-none select-none">
            {!heroLoaded && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-[#EDE6DC] via-[#F6F1EA] to-[#E2D8CB] dark:from-[#241F23] dark:via-[#2F282C] dark:to-[#1D191C]"
              />
            )}
            <img
              ref={heroImgRef}
              src={HERO_TAGADDOD_IMG_3X}
              srcSet={`${HERO_TAGADDOD_IMG_2X} 2x, ${HERO_TAGADDOD_IMG_3X} 3x`}
              alt="TAGADDOD Fleet"
              referrerPolicy="no-referrer"
              decoding="async"
              onLoad={() => setHeroLoaded(true)}
              onError={() => setHeroError(true)}
              className={`w-full h-full object-cover object-center transition-opacity duration-300 ${
                heroLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {heroLoaded && (
              <>
                <div className="hidden md:block absolute inset-y-0 start-0 w-1/2 bg-gradient-to-r from-transparent via-[#3A112D]/55 to-[#3A112D]" />
                <div className="md:hidden absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#3A112D] via-[#3A112D]/80 to-transparent" />
              </>
            )}
          </div>
        )}

        <div className="relative z-10 px-5 pb-6 pt-4 md:py-7 md:px-8 md:w-[56%] space-y-4 bg-gradient-to-t from-[#3A112D]/95 via-[#3A112D]/90 to-[#3A112D]/70 md:bg-none">
          <div className="min-w-0 space-y-0.5">
            <span
              dir="ltr"
              className="inline-block text-xs font-black tracking-[0.18em] text-amber-300"
            >
              TAGADDOD · DELTA FLEET
            </span>
            <span className="block text-xs font-bold text-white/85 truncate">
              بوابة مشغلي الحركة والمناديب
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug text-balance">
              {(() => {
                if (!user) return 'منظومة الحركة الميدانية';
                const displayName = getDisplayRepName(user.name);
                return displayName ? `أهلاً بك، ${displayName}` : 'أهلاً بك';
              })()}
            </h1>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-xl">
              {user
                ? 'إدارة متكاملة لتحليل العينات، تقفيل اليوم، العهدة والبسكول، بدل السفر ومواقع العملاء.'
                : 'سجّل الدخول برقمك للوصول إلى تحليل العينات وكافة خدمات الأسطول.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onOpenTab('analysisTab')}
              data-hero-cta="true"
              className="px-5 py-3 min-h-[46px] text-sm font-extrabold text-[#1E171A] bg-amber-400 hover:bg-amber-300 rounded-2xl inline-flex items-center gap-2 whitespace-nowrap shadow-sm active:scale-[0.98] transition-all"
            >
              <OilBeakerIcon className="w-4 h-4 text-[#6b102e]" />
              <span>تحليل عينة زيت</span>
            </button>

            {!user ? (
              <button
                type="button"
                onClick={onOpenLogin}
                className="px-5 py-3 min-h-[46px] text-sm font-extrabold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-2xl inline-flex items-center gap-2 whitespace-nowrap active:scale-[0.98] transition-all"
              >
                <LogIn className="w-4 h-4" />
                <span>تسجيل الدخول</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenTab('dailyClosingTab')}
                className="px-5 py-3 min-h-[46px] text-sm font-extrabold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-2xl inline-flex items-center gap-2 whitespace-nowrap active:scale-[0.98] transition-all"
              >
                <DailyClosingIcon className="w-4 h-4 text-amber-300" />
                <span>تقفيل اليوم</span>
              </button>
            )}
          </div>
        </div>

        {heroError && (
          <div className="hidden md:flex items-center justify-center absolute inset-y-0 end-8 text-amber-300/30 pointer-events-none">
            <TankerTruckIcon className="w-28 h-28" />
          </div>
        )}
      </section>

      {/* Admin-Only Command Strip */}
      {isAdmin && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-base sm:text-lg font-extrabold text-[#1E171A] dark:text-[#F7F3F5]">
              أدوات المشرف
            </h2>
            <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
              تحكم ومتابعة فورية
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            <WideCommandTile
              title="تحرك السيارات (جروب الواتساب)"
              subtitle="تجهيز، حفظ ومنع تكرار خطوط سير السيارات والسائقين"
              icon={<DispatchSendIcon className="w-6 h-6" />}
              cardStyle="bg-gradient-to-br from-[#ECFDF5] via-[#F7FEFA] to-[#D1FAE5] border-[#7BD8AF] hover:border-emerald-600 dark:from-[#0E241A] dark:via-[#111B16] dark:to-[#132E21] dark:border-emerald-700/70"
              iconTone="bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-600 dark:text-white dark:border-transparent shadow-xs"
              onClick={() => onOpenTab('dispatchTab')}
            />
            {isSupervisor && (
              <WideCommandTile
                title="تحليلات المناديب"
                subtitle="كل تحليل عمله المندوب، مشارك أو مش مشارك، خلال فترة تختارها"
                icon={<FlaskConical className="w-6 h-6" />}
                cardStyle="bg-gradient-to-br from-[#FDF2F6] via-[#FFF9FB] to-[#FBE4EC] border-[#E7A9BE] hover:border-[#6b102e] dark:from-[#2C141E] dark:via-[#1B1417] dark:to-[#331722] dark:border-[#881337]"
                iconTone="bg-[#FDF2F6] text-[#6b102e] border border-[#E7A9BE] dark:bg-[#881337] dark:text-white dark:border-transparent shadow-xs"
                onClick={() => onOpenTab('analysesTab')}
              />
            )}
          </div>
        </section>
      )}

      {/* Full-Bleed Bright Minimalist Illustrated Service Grid */}
      <section className="space-y-3.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-base sm:text-lg font-extrabold text-[#1E171A] dark:text-[#F5F2F0]">
            خدماتنا
          </h2>
          <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
            اختر الخدمة المطلوبة
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="col-span-full">
            <WideCommandTile
              title="تحرك المناديب"
              subtitle="إبلاغ التحرك والعودة ومتابعة البلاغات"
              icon={<Truck className="w-6 h-6" />}
              cardStyle="bg-gradient-to-br from-[#FDF2F6] via-[#FFF9FB] to-[#FBE4EC] border-[#E7A9BE] hover:border-[#6b102e] dark:from-[#2C141E] dark:via-[#1B1417] dark:to-[#331722] dark:border-[#881337]"
              iconTone="bg-[#FDF2F6] text-[#6b102e] border border-[#E7A9BE] dark:bg-[#881337] dark:text-white dark:border-transparent shadow-xs"
              onClick={() => onOpenTab('movementReportTab')}
            />
          </div>

          <IllustratedServiceTile
            title="تحليل العينات"
            subtitle="حساب الجودة والخصم"
            imageSrc={TILE_IMAGES.analysis}
            imageAlt="تحليل عينات الزيت"
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            imageFit="cover"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<OilBeakerIcon className="w-12 h-12 text-[#7D0F2E]" />}
            onClick={() => onOpenTab('analysisTab')}
          />

          <IllustratedServiceTile
            title="تقفيل اليوم"
            subtitle="الفاتورة والكمية"
            imageSrc={TILE_IMAGES.dailyClosing}
            imageAlt="تقفيل اليوم والفاتورة"
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            imageFit="cover"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<DailyClosingIcon className="w-12 h-12 text-rose-600" />}
            onClick={() => onOpenTab('dailyClosingTab')}
          />

          <IllustratedServiceTile
            title="البسكول والكارتات"
            subtitle="الميزان وإيصالات الطريق"
            imageSrc={TILE_IMAGES.basculeTolls}
            imageAlt="ميزان البسكول والكارتات"
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            imageFit="cover"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<BasculeTollIcon className="w-12 h-12 text-amber-600" />}
            onClick={() => onOpenTab('basculeTollsTab')}
          />

          <IllustratedServiceTile
            title="بدل السفر"
            subtitle="الرحلات والمحافظات"
            imageSrc={TILE_IMAGES.travelTrips}
            imageAlt="رحلات بدل السفر"
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            imageFit="cover"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<RouteAllowanceIcon className="w-12 h-12 text-[#18529D]" />}
            onClick={() => onOpenTab('newTripTab')}
          />

          <IllustratedServiceTile
            title="مواقع العملاء"
            subtitle="دليل خرائط GPS"
            imageSrc={TILE_IMAGES.clientGps}
            imageAlt="خريطة مواقع العملاء GPS"
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            imageFit="cover"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<ClientGpsIcon className="w-12 h-12 text-teal-600" />}
            onClick={() => onOpenTab('locationsTab')}
          />

          <IllustratedServiceTile
            title="يوم عمل إضافي"
            subtitle="تسجيل ومراجعة"
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            imageSrc={TILE_IMAGES.extraDay}
            imageAlt="يوم عمل إضافي"
            imageFit="cover"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<ExtraShiftIcon className="w-12 h-12 text-amber-600" />}
            onClick={() => onOpenTab('extraDayTab')}
          />

          <IllustratedServiceTile
            title="السجلات"
            subtitle={
              isAdmin && pendingExtraCount > 0
                ? `${pendingExtraCount} بانتظار المراجعة`
                : 'سجل الرحلات الشهري'
            }
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            badgeCount={isAdmin ? pendingExtraCount : 0}
            imageSrc={TILE_IMAGES.records}
            imageAlt="سجل الرحلات الشهري"
            imageFit="cover"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<RecordsLedgerIcon className="w-12 h-12 text-indigo-600" />}
            onClick={() => onOpenTab('recordsTab')}
          />

          <IllustratedServiceTile
            title="تسوية العهدة"
            subtitle="المصروفات والإكراميات"
            imageSrc={TILE_IMAGES.settlement}
            imageAlt="تسوية العهدة والمصروفات"
            artBg="bg-[#FBF8F4] dark:bg-[#204349]"
            imageFit="cover"
            borderStyle="border-[#E2D8CD] hover:border-[#6b102e]/55 dark:border-[#204349]"
            titleClass="text-[#6b102e] dark:text-[#EEF1F6]"
            fallbackBg="bg-[#FBF8F4]"
            fallbackIcon={<SettlementWalletIcon className="w-12 h-12 text-emerald-600" />}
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
          <p className="text-xs text-[#4A423C] dark:text-[#C0B2B8] line-clamp-1">
            {subtitle}
          </p>
        </div>
      </div>
      <ChevronLeft className="w-5 h-5 text-[#4A4346] group-hover:text-[#6b102e] dark:text-white/85 dark:group-hover:text-amber-300 group-hover:-translate-x-1 transition-all shrink-0" />
    </button>
  );
}

function IllustratedServiceTile({
  title,
  subtitle,
  imageSrc,
  imageAlt,
  artBg = 'bg-white dark:bg-[#171315]',
  imageFit = 'cover',
  imagePos = 'object-center',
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
  artBg?: string;
  imageFit?: 'cover' | 'contain';
  imagePos?: string;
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
      className={`group relative rounded-[22px] border-2 overflow-hidden flex flex-col text-center shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition-all bg-white dark:bg-[#171315] ${borderStyle}`}
    >
      {/* Full-Size Upper Artwork Area */}
      <div
        className={`relative w-full aspect-[4/3] flex items-center justify-center overflow-hidden pointer-events-none select-none ${artBg}`}
      >
        {imageSrc && !imgFailed ? (
          <img
            src={imageSrc}
            alt={imageAlt || title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full h-full ${
              imageFit === 'contain'
                ? 'object-contain p-1.5'
                : `object-cover ${imagePos}`
            } transition-transform duration-300 group-hover:scale-105 dark:brightness-95 dark:contrast-105`}
          />
        ) : customArtwork ? (
          <div className="w-full h-full flex items-center justify-center transition-transform duration-300 group-hover:scale-105 dark:brightness-95">
            {customArtwork}
          </div>
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center ${fallbackBg}`}
          >
            {fallbackIcon}
          </div>
        )}
      </div>

      {/* Badge for unread admin items */}
      {badgeCount > 0 && (
        <span className="absolute top-2.5 end-2.5 z-20 px-1.5 min-w-[22px] h-5 text-xs font-extrabold font-mono-tabular bg-red-600 text-white rounded-full flex items-center justify-center shadow ring-2 ring-white dark:ring-[#171315]">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}

      {/* Text Bar Strictly Below Image */}
      <div className="relative z-10 w-full px-2.5 py-2.5 bg-white dark:bg-[#171315] border-t border-black/[0.06] dark:border-white/10 shrink-0">
        <h3
          className={`text-sm sm:text-base font-extrabold leading-snug ${titleClass}`}
        >
          {title}
        </h3>
        <p className="text-xs font-bold text-[#4A433F] dark:text-[#C9BFC4] truncate mt-0.5">
          {subtitle}
        </p>
      </div>
    </button>
  );
}

