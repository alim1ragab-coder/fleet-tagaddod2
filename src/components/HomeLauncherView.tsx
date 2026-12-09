import {useState} from 'react';
import {
  ChevronLeft,
  CloudOff,
  LogIn,
  RefreshCw,
} from 'lucide-react';
import {Account, TabId} from '../types';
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
  online: boolean;
  onSyncQueueNow: () => void;
  onOpenTab: (tab: TabId) => void;
  onOpenLogin: () => void;
}

const HERO_TAGADDOD_IMG = '/src/assets/images/hero_fleet_tagaddod_1796758674081.jpg';
const BRAND_LOGO_URL = '/assets/aistudio/logo_a5e4a73f.PNG';

export function HomeLauncherView({
  user,
  isAdmin,
  pendingExtraCount,
  queuedPendingCount,
  queuedFailedCount,
  online,
  onSyncQueueNow,
  onOpenTab,
  onOpenLogin,
}: HomeLauncherViewProps) {
  const [heroError, setHeroError] = useState(false);
  const hasOfflineQueue = queuedPendingCount > 0 || queuedFailedCount > 0;

  return (
    <div className="space-y-6">
      {/* Seamless Integrated TAGADDOD Hero Canvas (No Framed Box / No Metric Strip) */}
      <section className="relative rounded-[28px] overflow-hidden bg-gradient-to-bl from-[#162146] via-[#3A112D] to-[#6b102e] text-white shadow-lg">
        {/* Seamless edge-faded TAGADDOD fleet artwork woven directly into the hero canvas */}
        {!heroError && (
          <div className="relative md:absolute md:inset-y-0 md:end-0 md:w-[54%] h-48 sm:h-56 md:h-full overflow-hidden pointer-events-none select-none">
            <img
              src={HERO_TAGADDOD_IMG}
              alt="TAGADDOD Fleet"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="w-full h-full object-cover object-center opacity-90"
              style={{
                maskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.95) 55%, rgba(0,0,0,0) 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.95) 55%, rgba(0,0,0,0) 100%)',
              }}
            />
            {/* Soft seamless fade blending photo edges into the burgundy/navy hero */}
            <div className="hidden md:block absolute inset-0 bg-gradient-to-r from-[#3A112D] via-[#3A112D]/45 to-transparent rtl:bg-gradient-to-l" />
            <div className="md:hidden absolute inset-0 bg-gradient-to-t from-[#3A112D] via-[#3A112D]/35 to-transparent" />
            <div
              dir="ltr"
              className="absolute bottom-3 end-4 text-xs sm:text-sm font-black tracking-[0.28em] text-white/85 drop-shadow"
            >
              TAGADDOD
            </div>
          </div>
        )}

        <div className="relative z-10 px-5 pb-6 pt-2 md:py-7 md:px-8 md:w-[58%] space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src={BRAND_LOGO_URL}
                alt="TAGADDOD"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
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
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug text-balance">
              {user ? `أهلاً بك، ${user.name}` : 'منظومة الحركة الميدانية'}
            </h1>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-xl">
              {user
                ? 'إدارة متكاملة لتحليل العينات، تقفيل اليوم، العهدة والبسكول، بدل السفر ومواقع العملاء.'
                : 'ابدأ فحص عينة الزيت مباشرة أو سجّل الدخول برقمك للوصول إلى كافة خدمات الأسطول.'}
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

      {/* Offline Queue Sync Alert (Shown only when pending offline records exist) */}
      {user && hasOfflineQueue && (
        <section aria-label="تنبيه المزامنة">
          <div className="p-4 rounded-2xl bg-[#FDF2F6] dark:bg-[#231018] border-2 border-[#7D0F2E]/35 dark:border-[#6b102e] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#6b102e] text-white flex items-center justify-center shrink-0">
                <CloudOff className="w-5 h-5" />
              </div>
              <div className="text-xs sm:text-sm space-y-0.5">
                <p className="font-extrabold text-[#6b102e] dark:text-rose-200">
                  لديك {queuedPendingCount + queuedFailedCount} عملية محفوظة على الجهاز
                </p>
                <p className="text-[#5E554F] dark:text-[#C4B5AE]">
                  {queuedFailedCount > 0
                    ? `منها ${queuedFailedCount} لم تكتمل — اضغط مزامنة لإعادة الإرسال.`
                    : online
                      ? 'الإنترنت متصل — يمكنك المزامنة الآن مع Google Sheets.'
                      : 'سيتم رفع العمليات تلقائياً فور توفر الإنترنت.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onSyncQueueNow}
                className="px-4 py-2.5 text-xs font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center gap-1.5 min-h-[42px]"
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

      {/* Centered Colorful Framed Icon Service Grid */}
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
          <CenteredIconServiceTile
            title="تحليل العينات"
            subtitle="حساب الجودة والخصم"
            icon={<OilBeakerIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#FFF4F6] via-[#FFFAFB] to-[#FCE2EA] border-[#E5A7BA] hover:border-[#7D0F2E] dark:from-[#28111A] dark:via-[#191114] dark:to-[#311420] dark:border-[#772641]"
            iconStyle="bg-[#7D0F2E] text-amber-300 shadow-sm"
            titleClass="text-[#690D28] dark:text-rose-100"
            onClick={() => onOpenTab('analysisTab')}
          />

          <CenteredIconServiceTile
            title="تقفيل اليوم"
            subtitle="الفاتورة والكمية"
            icon={<DailyClosingIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#FFF2F5] via-[#FFF9FA] to-[#FFE0E8] border-[#F0A4B8] hover:border-rose-600 dark:from-[#291017] dark:via-[#1A1013] dark:to-[#34141F] dark:border-rose-800/75"
            iconStyle="bg-rose-600 text-white shadow-sm"
            titleClass="text-rose-900 dark:text-rose-100"
            onClick={() => onOpenTab('dailyClosingTab')}
          />

          <CenteredIconServiceTile
            title="البسكول والكارتات"
            subtitle="الميزان وإيصالات الطريق"
            icon={<BasculeTollIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#FFFBEB] via-[#FFFDF4] to-[#FDE8B4] border-[#ECC15A] hover:border-amber-600 dark:from-[#251B0B] dark:via-[#19140E] dark:to-[#30230D] dark:border-amber-700/75"
            iconStyle="bg-amber-600 text-white shadow-sm"
            titleClass="text-amber-950 dark:text-amber-100"
            onClick={() => onOpenTab('basculeTollsTab')}
          />

          <CenteredIconServiceTile
            title="بدل السفر"
            subtitle="الرحلات والمحافظات"
            icon={<RouteAllowanceIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#F0F7FF] via-[#F7FBFF] to-[#DBEAFE] border-[#8EC0FA] hover:border-[#18529D] dark:from-[#0F1C2E] dark:via-[#111722] dark:to-[#132640] dark:border-sky-800/75"
            iconStyle="bg-[#18529D] text-white shadow-sm"
            titleClass="text-[#123D77] dark:text-sky-100"
            onClick={() => onOpenTab('newTripTab')}
          />

          <CenteredIconServiceTile
            title="مواقع العملاء"
            subtitle="دليل خرائط GPS"
            icon={<ClientGpsIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#EEFCF9] via-[#F6FEFC] to-[#CCFBF1] border-[#7ADBCF] hover:border-teal-600 dark:from-[#0D2321] dark:via-[#101818] dark:to-[#102E2A] dark:border-teal-800/75"
            iconStyle="bg-teal-600 text-white shadow-sm"
            titleClass="text-teal-950 dark:text-teal-100"
            onClick={() => onOpenTab('locationsTab')}
          />

          <CenteredIconServiceTile
            title="يوم عمل إضافي"
            subtitle="تسجيل ومراجعة"
            icon={<ExtraShiftIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#FFF7ED] via-[#FFFAF4] to-[#FFDFBE] border-[#F6B274] hover:border-orange-600 dark:from-[#27160B] dark:via-[#1A130E] dark:to-[#331C0D] dark:border-orange-800/75"
            iconStyle="bg-orange-600 text-white shadow-sm"
            titleClass="text-orange-950 dark:text-orange-100"
            onClick={() => onOpenTab('extraDayTab')}
          />

          <CenteredIconServiceTile
            title="السجلات"
            subtitle={
              isAdmin && pendingExtraCount > 0
                ? `${pendingExtraCount} بانتظار المراجعة`
                : 'سجل الرحلات الشهري'
            }
            icon={<RecordsLedgerIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#F3F4FF] via-[#F9FAFF] to-[#E0E7FF] border-[#A7B6FA] hover:border-indigo-600 dark:from-[#161930] dark:via-[#131521] dark:to-[#1D203E] dark:border-indigo-800/75"
            iconStyle="bg-indigo-600 text-white shadow-sm"
            titleClass="text-indigo-950 dark:text-indigo-100"
            badgeCount={isAdmin ? pendingExtraCount : 0}
            onClick={() => onOpenTab('recordsTab')}
          />

          <CenteredIconServiceTile
            title="تسوية العهدة"
            subtitle="المصروفات والإكراميات"
            icon={<SettlementWalletIcon className="w-7 h-7" />}
            cardStyle="bg-gradient-to-br from-[#ECFDF5] via-[#F5FEFA] to-[#D1FAE5] border-[#78DCB1] hover:border-emerald-600 dark:from-[#0C2419] dark:via-[#101915] dark:to-[#103021] dark:border-emerald-800/75"
            iconStyle="bg-emerald-600 text-white shadow-sm"
            titleClass="text-emerald-950 dark:text-emerald-100"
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

function CenteredIconServiceTile({
  title,
  subtitle,
  icon,
  cardStyle,
  iconStyle,
  titleClass,
  badgeCount = 0,
  onClick,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  cardStyle: string;
  iconStyle: string;
  titleClass: string;
  badgeCount?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative rounded-[22px] border-2 p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-2.5 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition-all min-h-[146px] ${cardStyle}`}
    >
      {badgeCount > 0 && (
        <span className="absolute top-2.5 end-2.5 px-1.5 min-w-[20px] h-5 text-[10px] font-extrabold font-mono-tabular bg-red-600 text-white rounded-full flex items-center justify-center shadow">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}

      <div
        className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${iconStyle}`}
      >
        {icon}
      </div>

      <div className="space-y-0.5 w-full">
        <h3
          className={`text-sm sm:text-base font-extrabold transition-colors leading-snug ${titleClass}`}
        >
          {title}
        </h3>
        <p className="text-[11px] font-bold text-[#5C534E] dark:text-[#BDB0B6] truncate">
          {subtitle}
        </p>
      </div>
    </button>
  );
}
