import React, {useState} from 'react';
import {
  ChevronLeft,
  CloudOff,
  LogIn,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {Account, TabId} from '../types';
import {DescribedQueuedItem} from '../utils/queueDescribe';
import {
  BasculeTollIcon,
  ClientGpsIcon,
  DailyClosingIcon,
  DispatchSendIcon,
  FleetAdminIcon,
  OilBeakerIcon,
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
  onRetryQueueItem?: (requestId: string) => void;
  onRemoveQueueItem?: (requestId: string) => void;
  onOpenTab: (tab: TabId) => void;
  onOpenLogin: () => void;
  lastUpdate?: string;
}

const HERO_TAGADDOD_IMG = '/src/assets/images/hero_tagaddod_modern_1796929705765.jpg';

const TILE_IMAGES = {
  analysis: '/assets/tiles/tile_oil_analysis.jpg',
  dailyClosing: '/assets/tiles/tile_daily_closing.jpg',
  basculeTolls: '/assets/tiles/tile_bascule_tolls.jpg',
  travelTrips: '/assets/tiles/tile_travel_trips.jpg',
  clientGps: '/assets/tiles/tile_client_gps.jpg',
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
  onRetryQueueItem,
  onRemoveQueueItem,
  onOpenTab,
  onOpenLogin,
  lastUpdate,
}: HomeLauncherViewProps) {
  const [heroError, setHeroError] = useState(false);
  const hasOfflineQueue = queuedPendingCount > 0 || queuedFailedCount > 0;

  return (
    <div className="space-y-6">
      {/* Seamless Integrated TAGADDOD Hero Canvas */}
      <section className="relative rounded-[28px] overflow-hidden bg-gradient-to-bl from-[#162146] via-[#3A112D] to-[#6b102e] text-white shadow-lg">
        {!heroError && (
          <div className="relative md:absolute md:inset-y-0 md:end-0 md:w-[54%] h-48 sm:h-56 md:h-full overflow-hidden pointer-events-none select-none">
            <img
              src={HERO_TAGADDOD_IMG}
              alt="TAGADDOD Fleet"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="w-full h-full object-cover object-center scale-[1.04] opacity-95"
              style={{
                maskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.96) 58%, rgba(0,0,0,0) 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.96) 58%, rgba(0,0,0,0) 100%)',
              }}
            />
            <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-[#3A112D] via-[#3A112D]/40 to-transparent rtl:bg-gradient-to-l" />
            <div className="md:hidden absolute inset-0 bg-gradient-to-t from-[#3A112D] via-[#3A112D]/30 to-transparent" />
          </div>
        )}

        <div className="relative z-10 px-5 pb-6 pt-3 md:py-7 md:px-8 md:w-[58%] space-y-4">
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
              {user ? `أهلاً بك، ${user.name}` : 'منظومة الحركة الميدانية'}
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

      <div className="px-1 -mt-3 flex items-center justify-end">
        <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF] font-mono-tabular">
          آخر تحديث: {lastUpdate || 'لم يتزامن بعد'}
        </span>
      </div>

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
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onSyncQueueNow}
                  className="px-4 py-2.5 text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5 min-h-[44px] shadow-2xs"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>مزامنة الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('recordsTab')}
                  className="px-4 py-2.5 text-xs font-extrabold border border-[#7D0F2E]/35 text-[#6b102e] dark:text-rose-200 rounded-xl min-h-[44px]"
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
                    className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#3A3035] text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div>
                        <span className="font-extrabold text-[#6b102e] dark:text-amber-300">
                          {item.title}:{' '}
                        </span>
                        <span className="font-semibold text-[#1E1A18] dark:text-[#F5F2F0] break-words">
                          {item.detail}
                        </span>
                      </div>
                      {item.failed && item.error && (
                        <p className="mt-0.5 text-xs font-bold text-red-600 dark:text-red-300 break-words">
                          {item.error}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                          item.failed
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                            : 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                        }`}
                      >
                        {item.failed ? 'لم يكتمل' : 'معلق'}
                      </span>
                      {onRetryQueueItem && (
                        <button
                          type="button"
                          onClick={() => onRetryQueueItem(item.requestId)}
                          title="إعادة إرسال العملية"
                          aria-label="إعادة إرسال العملية"
                          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center transition-colors"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      )}
                      {onRemoveQueueItem && (
                        <button
                          type="button"
                          onClick={() => onRemoveQueueItem(item.requestId)}
                          title="حذف من قائمة المزامنة"
                          aria-label="حذف من قائمة المزامنة"
                          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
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
            <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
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
          <span className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
            اختر الخدمة المطلوبة
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          <IllustratedServiceTile
            title="تحليل العينات"
            subtitle="حساب الجودة والخصم"
            imageSrc={TILE_IMAGES.analysis}
            imageAlt="تحليل عينات الزيت"
            artBg="bg-white dark:bg-[#1D1719]"
            imageFit="cover"
            borderStyle="border-[#E5A7BA] hover:border-[#7D0F2E] dark:border-[#772641]"
            titleClass="text-[#690D28] dark:text-rose-100"
            fallbackBg="bg-gradient-to-b from-[#FFF3EC] to-[#FCE4EA]"
            fallbackIcon={<OilBeakerIcon className="w-12 h-12 text-[#7D0F2E]" />}
            onClick={() => onOpenTab('analysisTab')}
          />

          <IllustratedServiceTile
            title="تقفيل اليوم"
            subtitle="الفاتورة والكمية"
            imageSrc={TILE_IMAGES.dailyClosing}
            imageAlt="تقفيل اليوم والفاتورة"
            artBg="bg-[#FCF0F3] dark:bg-[#1D1518]"
            imageFit="cover"
            borderStyle="border-[#F0A4B8] hover:border-rose-600 dark:border-rose-800/75"
            titleClass="text-rose-900 dark:text-rose-100"
            fallbackBg="bg-gradient-to-b from-[#FFF2F5] to-[#FFE1E9]"
            fallbackIcon={<DailyClosingIcon className="w-12 h-12 text-rose-600" />}
            onClick={() => onOpenTab('dailyClosingTab')}
          />

          <IllustratedServiceTile
            title="البسكول والكارتات"
            subtitle="الميزان وإيصالات الطريق"
            imageSrc={TILE_IMAGES.basculeTolls}
            imageAlt="ميزان البسكول والكارتات"
            artBg="bg-[#FEF4DC] dark:bg-[#1E1912]"
            imageFit="cover"
            borderStyle="border-[#ECC15A] hover:border-amber-600 dark:border-amber-700/75"
            titleClass="text-amber-950 dark:text-amber-100"
            fallbackBg="bg-gradient-to-b from-[#FFF9E6] to-[#FDE8B4]"
            fallbackIcon={<BasculeTollIcon className="w-12 h-12 text-amber-600" />}
            onClick={() => onOpenTab('basculeTollsTab')}
          />

          <IllustratedServiceTile
            title="بدل السفر"
            subtitle="الرحلات والمحافظات"
            imageSrc={TILE_IMAGES.travelTrips}
            imageAlt="رحلات بدل السفر"
            artBg="bg-white dark:bg-[#151A22]"
            imageFit="cover"
            borderStyle="border-[#8EC0FA] hover:border-[#18529D] dark:border-sky-800/75"
            titleClass="text-[#123D77] dark:text-sky-100"
            fallbackBg="bg-gradient-to-b from-[#EFF7FF] to-[#DBEAFE]"
            fallbackIcon={<RouteAllowanceIcon className="w-12 h-12 text-[#18529D]" />}
            onClick={() => onOpenTab('newTripTab')}
          />

          <IllustratedServiceTile
            title="مواقع العملاء"
            subtitle="دليل خرائط GPS"
            imageSrc={TILE_IMAGES.clientGps}
            imageAlt="خريطة مواقع العملاء GPS"
            artBg="bg-[#DCF9F4] dark:bg-[#121D1B]"
            imageFit="cover"
            borderStyle="border-[#7ADBCF] hover:border-teal-600 dark:border-teal-800/75"
            titleClass="text-teal-950 dark:text-teal-100"
            fallbackBg="bg-gradient-to-b from-[#E6FBF6] to-[#CCFBF1]"
            fallbackIcon={<ClientGpsIcon className="w-12 h-12 text-teal-600" />}
            onClick={() => onOpenTab('locationsTab')}
          />

          <IllustratedServiceTile
            title="يوم عمل إضافي"
            subtitle="تسجيل ومراجعة"
            artBg="bg-gradient-to-b from-[#FFF7EE] to-[#FFE4C7] dark:from-[#1E1712] dark:to-[#171315]"
            borderStyle="border-[#F6B274] hover:border-orange-600 dark:border-orange-800/75"
            titleClass="text-orange-950 dark:text-orange-100"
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
            artBg="bg-gradient-to-b from-[#F4F6FF] to-[#DDE5FF] dark:from-[#151722] dark:to-[#171315]"
            borderStyle="border-[#A7B6FA] hover:border-indigo-600 dark:border-indigo-800/75"
            titleClass="text-indigo-950 dark:text-indigo-100"
            badgeCount={isAdmin ? pendingExtraCount : 0}
            customArtwork={<RecordsLightIllustration />}
            onClick={() => onOpenTab('recordsTab')}
          />

          <IllustratedServiceTile
            title="تسوية العهدة"
            subtitle="المصروفات والإكراميات"
            imageSrc={TILE_IMAGES.settlement}
            imageAlt="تسوية العهدة والمصروفات"
            artBg="bg-[#DDF9ED] dark:bg-[#121D18]"
            imageFit="cover"
            borderStyle="border-[#78DCB1] hover:border-emerald-600 dark:border-emerald-800/75"
            titleClass="text-emerald-950 dark:text-emerald-100"
            fallbackBg="bg-gradient-to-b from-[#E8FCF3] to-[#D1FAE5]"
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
          <p className="text-xs text-[#5B524C] dark:text-[#C0B2B8] line-clamp-1">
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

/** Matching light pastel 3D-style SVG artwork for "يوم عمل إضافي" */
function ExtraDayLightIllustration() {
  return (
    <svg
      viewBox="54 36 292 224"
      className="w-full h-full"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="calHeader" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FB923C" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
        <linearGradient id="plusBadge" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <filter id="softShadowOrange" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="12" stdDeviation="10" floodColor="#C2410C" floodOpacity="0.14" />
        </filter>
      </defs>

      <ellipse cx="200" cy="248" rx="115" ry="16" fill="#FDBA74" opacity="0.28" />

      <g filter="url(#softShadowOrange)">
        <rect x="108" y="64" width="168" height="170" rx="26" fill="#FFFFFF" />
        <path
          d="M108 90 C108 75.6 119.6 64 134 64 L250 64 C264.4 64 276 75.6 276 90 L276 112 L108 112 Z"
          fill="url(#calHeader)"
        />
        <rect x="144" y="48" width="14" height="30" rx="7" fill="#FED7AA" />
        <rect x="226" y="48" width="14" height="30" rx="7" fill="#FED7AA" />
        <rect x="130" y="132" width="32" height="24" rx="7" fill="#FFF1E6" />
        <rect x="176" y="132" width="32" height="24" rx="7" fill="#FFF1E6" />
        <rect x="222" y="132" width="32" height="24" rx="7" fill="#FFEDD5" />
        <rect x="130" y="168" width="32" height="24" rx="7" fill="#FFF1E6" />
        <rect x="176" y="168" width="32" height="24" rx="7" fill="#FDBA74" opacity="0.45" />
        <rect x="222" y="168" width="32" height="24" rx="7" fill="#FFF1E6" />
      </g>

      <g filter="url(#softShadowOrange)">
        <circle cx="272" cy="196" r="46" fill="#FFFFFF" />
        <circle cx="272" cy="196" r="38" fill="url(#plusBadge)" />
        <path
          d="M272 178 V214 M254 196 H290"
          stroke="#FFFFFF"
          strokeWidth="8"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

/** Matching light pastel 3D-style SVG artwork for "السجلات" */
function RecordsLightIllustration() {
  return (
    <svg
      viewBox="56 50 288 214"
      className="w-full h-full"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="folderBack" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id="folderFront" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#4338CA" />
        </linearGradient>
        <filter id="softShadowIndigo" x="-15%" y="-15%" width="130%" height="140%">
          <feDropShadow dx="0" dy="12" stdDeviation="10" floodColor="#3730A3" floodOpacity="0.16" />
        </filter>
      </defs>

      <ellipse cx="200" cy="252" rx="122" ry="16" fill="#818CF8" opacity="0.24" />

      <g filter="url(#softShadowIndigo)">
        <path
          d="M96 86 C96 74 106 64 118 64 L168 64 C178 64 185 70 190 80 L282 80 C294 80 304 90 304 102 L304 224 C304 236 294 246 282 246 L118 246 C106 246 96 236 96 224 Z"
          fill="url(#folderBack)"
        />
        <rect x="122" y="88" width="156" height="120" rx="14" fill="#FFFFFF" />
        <rect x="140" y="108" width="76" height="10" rx="5" fill="#C7D2FE" />
        <rect x="140" y="128" width="116" height="8" rx="4" fill="#E0E7FF" />
        <rect x="140" y="146" width="96" height="8" rx="4" fill="#E0E7FF" />
        <rect x="96" y="142" width="208" height="104" rx="22" fill="url(#folderFront)" />
        <rect x="128" y="176" width="84" height="10" rx="5" fill="#FFFFFF" opacity="0.35" />
        <rect x="128" y="196" width="54" height="10" rx="5" fill="#FFFFFF" opacity="0.22" />
        <circle cx="258" cy="194" r="24" fill="#FFFFFF" />
        <circle cx="258" cy="194" r="18" fill="#10B981" />
        <path
          d="M250 194 L256 200 L267 188"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
