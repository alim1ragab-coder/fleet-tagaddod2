import {useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  CloudOff,
  RefreshCw,
} from 'lucide-react';
import {Account, TabId} from '../types';
import {
  BasculeTollIcon,
  ClientGpsIcon,
  DailyClosingIcon,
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
  todayTripsCount: number;
  todayClosingsCount: number;
  basculeCurrentBalance?: number;
  savedLocationsCount: number;
  queuedPendingCount: number;
  queuedFailedCount: number;
  online: boolean;
  onSyncQueueNow: () => void;
  onOpenTab: (tab: TabId) => void;
  onOpenLogin: () => void;
}

const HERO_TANKER_IMG = '/src/assets/images/hero_fleet_tagaddod_1796758674081.jpg';
const BRAND_LOGO_URL = '/assets/aistudio/logo_a5e4a73f.PNG';

const SERVICE_IMAGES = {
  analysis: '/src/assets/images/lab_beaker_tagaddod_1796758674034.jpg',
  dailyClosing: '/src/assets/images/closing_invoice_shift_1796759440163.jpg',
  basculeTolls: '/src/assets/images/bascule_scale_booth_1796759441520.jpg',
  trips: '/src/assets/images/trip_delta_highway_1796759442206.jpg',
  extraDay: '/src/assets/images/extra_shift_overtime_1796759442898.jpg',
  locations: '/src/assets/images/client_gps_pin_1796759442003.jpg',
  settlement: '/src/assets/images/cash_custody_settlement_1796759443640.jpg',
  records: '/src/assets/images/settlement_fleet_tagaddod_1796758675651.jpg',
  admin: '/src/assets/images/hero_fleet_tagaddod_1796758674081.jpg',
};

export function HomeLauncherView({
  user,
  isAdmin,
  pendingExtraCount,
  todayTripsCount,
  todayClosingsCount,
  basculeCurrentBalance,
  savedLocationsCount,
  queuedPendingCount,
  queuedFailedCount,
  online,
  onSyncQueueNow,
  onOpenTab,
  onOpenLogin,
}: HomeLauncherViewProps) {
  const [heroError, setHeroError] = useState(false);

  const hasOfflineQueue = queuedPendingCount > 0 || queuedFailedCount > 0;
  const needsTripToday = Boolean(user) && todayTripsCount === 0;
  const needsClosingToday = Boolean(user) && todayClosingsCount === 0;

  return (
    <div className="space-y-6">
      {/* Executive Dark-Burgundy Fleet Command Hero */}
      <section className="relative bg-gradient-to-bl from-[#4E0B22] via-[#340817] to-[#19050B] text-white rounded-3xl overflow-hidden shadow-lg border border-[#6b102e]/50">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6 relative z-10">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-300">
                <TankerTruckIcon className="w-4 h-4" />
                <span>FLEET TAGADDOD</span>
                <span className="text-white/40" aria-hidden="true">·</span>
                <span className="text-white/90">مشغلي الحركة رجالة الدلتا</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug text-balance">
                {user
                  ? `أهلاً بك، ${user.name}`
                  : 'منظومة تشغيل مناديب جمع الزيوت — TAGADDOD'}
              </h1>
              <div className="pt-1 w-full">
                <div className="w-full bg-white rounded-2xl p-2.5 sm:p-3.5 shadow-md border border-white/50 flex items-center justify-center overflow-hidden">
                  <img
                    src={BRAND_LOGO_URL}
                    alt="مُشغّلي الحركة - الدّلتا | TAGADDOD - DELTA FLEET OPERATIONS"
                    className="w-full h-auto max-h-56 sm:max-h-64 object-contain"
                  />
                </div>
              </div>
              <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-xl">
                {user
                  ? 'حلل عينات الزيت بدقة، سجّل رحلاتك وبدل السفر، تابع تقفيل اليوم، وأدر العهدة ومواقع العملاء من مكان واحد.'
                  : 'يمكنك استخدام أداة تحليل عينات الزيت ومشاركتها الآن، أو تسجيل الدخول برقم المندوب للوصول إلى الرحلات والعهدة ومواقع العملاء.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenTab('analysisTab')}
                className="px-5 py-3 text-sm font-bold text-[#1E1A18] bg-gradient-to-l from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 rounded-xl transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-md"
              >
                <OilBeakerIcon className="w-4 h-4" />
                <span>بدء تحليل عينة زيت</span>
              </button>

              {!user ? (
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="px-5 py-3 text-sm font-bold border border-white/30 bg-white/10 hover:bg-white/20 text-white rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  تسجيل دخول المندوبين
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenTab('newTripTab')}
                  className="px-5 py-3 text-sm font-bold border border-white/30 bg-white/10 hover:bg-white/20 text-white rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <RouteAllowanceIcon className="w-4 h-4 text-amber-300" />
                  <span>تسجيل رحلة جديدة</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Media Column */}
          <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-[#1C070E]">
            {!heroError ? (
              <img
                src={HERO_TANKER_IMG}
                alt="سيارة فنطاس لنقل وجمع الزيت المستعمل TAGADDOD"
                referrerPolicy="no-referrer"
                onError={() => setHeroError(true)}
                className="w-full h-full object-cover lg:absolute lg:inset-0"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-white/80 gap-2">
                <TankerTruckIcon className="w-12 h-12 text-amber-400" />
                <span className="text-xs font-semibold">أسطول جمع الزيوت — TAGADDOD</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#19050B] via-[#19050B]/30 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#340817]/75 flex items-end p-5">
              <div className="w-full bg-black/50 backdrop-blur-xs border border-white/15 rounded-2xl p-3.5 text-white space-y-1">
                <p className="text-[11px] text-amber-300 font-bold">
                  حالة التشغيل الميداني
                </p>
                <p className="text-sm font-extrabold font-mono-tabular">
                  {user
                    ? `${todayTripsCount} رحلة اليوم · ${savedLocationsCount} موقع عميل`
                    : 'تحليل جودة الزيت وحساب الصافي والخصم بالطن'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature #4: Smart Daily Reminders & Offline Sync Alerts */}
      {user && (
        <section aria-label="تنبيهات التشغيل اليومية" className="space-y-2.5">
          {hasOfflineQueue && (
            <div className="p-4 rounded-2xl bg-[#FDF2F6] dark:bg-[#231018] border border-[#7D0F2E]/30 dark:border-[#6b102e] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#6b102e] text-white flex items-center justify-center shrink-0">
                  <CloudOff className="w-4 h-4" />
                </div>
                <div className="text-xs space-y-0.5">
                  <p className="font-extrabold text-[#6b102e] dark:text-rose-200">
                    تنبيه المزامنة: لديك {queuedPendingCount + queuedFailedCount} طلب محفوظ محلياً على الجهاز
                  </p>
                  <p className="text-[#5E554F] dark:text-[#C4B5AE]">
                    {queuedFailedCount > 0
                      ? `منها ${queuedFailedCount} طلب تعذر إرساله — افتح السجلات أو اضغط مزامنة الآن.`
                      : online
                        ? 'الاتصال متاح الآن — يمكنك مزامنة الطلبات فوراً مع Google Sheets.'
                        : 'سيتم رفع الطلبات تلقائياً فور عودة الإنترنت.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onSyncQueueNow}
                  className="px-3.5 py-2 text-xs font-bold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>مزامنة الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('recordsTab')}
                  className="px-3 py-2 text-xs font-bold border border-[#7D0F2E]/35 text-[#6b102e] dark:text-rose-200 rounded-xl"
                >
                  مراجعة السجل
                </button>
              </div>
            </div>
          )}

          {(needsTripToday || needsClosingToday) && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="text-xs space-y-0.5">
                  <p className="font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                    تذكير مهام اليوم
                  </p>
                  <p className="text-[#6B625C] dark:text-[#A89E96]">
                    {needsTripToday && needsClosingToday
                      ? 'لم يتم تسجيل بدل سفر أو تقفيل اليوم حتى الآن.'
                      : needsTripToday
                        ? 'لم تسجل رحلة بدل السفر لليوم بعد.'
                        : 'تم تسجيل رحلة اليوم — تذكر تسجيل «تقفيل اليوم» بعد التحميل.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {needsTripToday && (
                  <button
                    type="button"
                    onClick={() => onOpenTab('newTripTab')}
                    className="px-3.5 py-2 text-xs font-bold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                    <span>تسجيل رحلة اليوم</span>
                  </button>
                )}
                {needsClosingToday && (
                  <button
                    type="button"
                    onClick={() => onOpenTab('dailyClosingTab')}
                    className="px-3.5 py-2 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5"
                  >
                    <DailyClosingIcon className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                    <span>تقفيل اليوم</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {!hasOfflineQueue && !needsTripToday && !needsClosingToday && (
            <div className="px-4 py-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center gap-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تم تسجيل رحلة اليوم وتقفيل اليوم، وجميع الطلبات متزامنة مع Google Sheets.</span>
            </div>
          )}
        </section>
      )}

      {/* Main Modules Grid — Custom Image + Bespoke Logo Badge per Button */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            خدمات الحركة الميدانية
          </h2>
          <span className="text-xs font-medium text-[#6B625C] dark:text-[#A89E96]">
            اختر القسم للدخول المباشر
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <ServiceTile
            title="تحليل العينات"
            kicker="متاح للجميع · جودة الزيت"
            description="حساب نسب المياه والرواسب والأحماض والخصم بالطن ومشاركة صورة التحليل."
            imageUrl={SERVICE_IMAGES.analysis}
            imageAlt="تحليل عينة زيت نباتي"
            icon={<OilBeakerIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-[#6b102e] to-[#9b1640] text-amber-300 border-amber-300/40"
            onClick={() => onOpenTab('analysisTab')}
          />

          <ServiceTile
            title="تقفيل اليوم"
            kicker="إغلاق الوردية · مشاركة شاملة"
            description="تسجيل التاريخ والكمية وعربية مين وصورة الفاتورة وحفظها ومشاركتها عبر أي تطبيق مراسلة."
            imageUrl={SERVICE_IMAGES.dailyClosing}
            imageAlt="تقفيل اليوم وفاتورة الحمولة"
            icon={<DailyClosingIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-rose-700 to-amber-700 text-white border-amber-300/40"
            onClick={() => onOpenTab('dailyClosingTab')}
          />

          <ServiceTile
            title="مصاريف البسكول والكارتات"
            kicker={
              basculeCurrentBalance != null
                ? `الرصيد المتبقي: ${
                    Number.isInteger(basculeCurrentBalance)
                      ? basculeCurrentBalance
                      : basculeCurrentBalance.toFixed(2)
                  } جنيه`
                : 'عهدة ثابتة · بسكول وكارتات'
            }
            description="تثبيت العهدة وخصم البسكول والكارتات بصور الإثبات مع تذكر آخر رصيد متبقي والمشاركة لأي تطبيق."
            imageUrl={SERVICE_IMAGES.basculeTolls}
            imageAlt="بسكول وزن السيارة وكارتة الطريق"
            icon={<BasculeTollIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-orange-600 to-rose-700 text-white border-amber-300/40"
            onClick={() => onOpenTab('basculeTollsTab')}
          />

          <ServiceTile
            title="تسجيل بدل السفر"
            kicker="الرحلات وخطوط السير"
            description="إضافة رحلة يومية وتوثيق المنطقة والعميل وبدل السفر مع دعم الحفظ أوفلاين."
            imageUrl={SERVICE_IMAGES.trips}
            imageAlt="سيارة فنطاس في خط السير"
            icon={<RouteAllowanceIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-blue-700 to-blue-900 text-white border-blue-300/40"
            onClick={() => onOpenTab('newTripTab')}
          />

          <ServiceTile
            title="تسجيل يوم عمل إضافي"
            kicker="التكليفات الإضافية"
            description="توثيق أيام العمل الإضافية وسبب التكليف وإرفاق صورة الفاتورة أو الإثبات."
            imageUrl={SERVICE_IMAGES.extraDay}
            imageAlt="وردية عمل إضافي لأسطول الفناطيس"
            icon={<ExtraShiftIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-amber-600 to-amber-800 text-white border-amber-200/40"
            onClick={() => onOpenTab('extraDayTab')}
          />

          <ServiceTile
            title="مواقع العملاء"
            kicker="دليل GPS المشترك"
            description="حفظ ومشاركة مواقع المصانع والمطاعم عبر خرائط جوجل لتوجيه أي سائق فوراً."
            imageUrl={SERVICE_IMAGES.locations}
            imageAlt="فنطاس جمع زيت عند موقع العميل"
            icon={<ClientGpsIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-teal-600 to-teal-800 text-white border-teal-200/40"
            onClick={() => onOpenTab('locationsTab')}
          />

          <ServiceTile
            title="تسوية العهدة"
            kicker="المصروفات والإكراميات"
            description="حساب العهدة اليومية وبنود الصرف والمتبقي وتوليد بيان مصروفات TAGADDOD للمشاركة."
            imageUrl={SERVICE_IMAGES.settlement}
            imageAlt="تسوية العهدة والفواتير اليومية"
            icon={<SettlementWalletIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-emerald-600 to-emerald-800 text-white border-emerald-200/40"
            onClick={() => onOpenTab('settlementTab')}
          />

          <ServiceTile
            title="السجلات"
            kicker={
              isAdmin && pendingExtraCount > 0
                ? `${pendingExtraCount} طلب بانتظار المراجعة`
                : 'الرحلات والأيام الإضافية'
            }
            description="استعراض سجل بدل السفر والملخص الشهري ومراجعة طلبات الأيام الإضافية."
            imageUrl={SERVICE_IMAGES.records}
            imageAlt="دفتر وسجلات حركة الأسطول"
            icon={<RecordsLedgerIcon className="w-6 h-6" />}
            logoBg="bg-gradient-to-br from-violet-700 to-indigo-900 text-white border-violet-200/40"
            badgeCount={isAdmin ? pendingExtraCount : 0}
            onClick={() => onOpenTab('recordsTab')}
          />

          {isAdmin && (
            <ServiceTile
              title="إدارة النظام"
              kicker="لوحة المشرف"
              description="مؤشرات الأداء الشهرية، إدارة حسابات المناديب، وتحديد قيمة بدل السفر الافتراضي."
              imageUrl={SERVICE_IMAGES.admin}
              imageAlt="غرفة متابعة وإدارة أسطول الفناطيس"
              icon={<FleetAdminIcon className="w-6 h-6" />}
              logoBg="bg-gradient-to-br from-slate-700 to-slate-900 text-amber-300 border-slate-400/40"
              onClick={() => onOpenTab('adminTab')}
            />
          )}
        </div>
      </section>
    </div>
  );
}

function ServiceTile({
  title,
  kicker,
  description,
  imageUrl,
  imageAlt,
  icon,
  logoBg,
  badgeCount = 0,
  onClick,
}: {
  title: string;
  kicker: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  icon: React.ReactNode;
  logoBg: string;
  badgeCount?: number;
  onClick: () => void;
}) {
  const [imgErr, setImgErr] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-start bg-gradient-to-b from-[#F5EFF3] to-[#E9DFE5] dark:from-[#1D1318] dark:to-[#130C10] border border-[#D4C2CD] dark:border-[#3D2732] hover:border-[#6b102e]/75 dark:hover:border-amber-400/60 rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-lg shadow-xs relative"
    >
      <div>
        {/* Card Cover Image */}
        <div className="relative h-36 w-full bg-[#241319] overflow-hidden">
          {!imgErr ? (
            <img
              src={imageUrl}
              alt={imageAlt}
              referrerPolicy="no-referrer"
              onError={() => setImgErr(true)}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white/60">
              {icon}
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />

          {/* Pending Notification Badge */}
          {badgeCount > 0 && (
            <span className="absolute top-3 end-3 px-2.5 py-0.5 text-xs font-bold font-mono-tabular bg-red-600 text-white rounded-md shadow-md">
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </div>

        {/* Floating Bespoke Service Logo Emblem */}
        <div className="px-5 relative">
          <div
            className={`-mt-7 w-13 h-13 rounded-2xl border-2 shadow-md flex items-center justify-center relative z-10 ${logoBg}`}
          >
            {icon}
          </div>
        </div>

        {/* Title & Copy */}
        <div className="px-5 pt-3 pb-4 space-y-1">
          <p className="text-[11px] font-semibold text-[#6E5C65] dark:text-[#BBAAB2]">
            {kicker}
          </p>
          <h3 className="text-base font-extrabold text-[#2A0E18] dark:text-[#F5F2F0] group-hover:text-[#6b102e] dark:group-hover:text-amber-300 transition-colors">
            {title}
          </h3>
          <p className="text-xs text-[#4F434A] dark:text-[#BEB2B8] leading-relaxed">
            {description}
          </p>
        </div>
      </div>

      <div className="px-5 py-3 bg-[#E3D5DE]/65 dark:bg-[#24161D]/75 border-t border-[#D4C2CD]/70 dark:border-[#3D2732] flex items-center justify-between text-xs font-extrabold text-[#6b102e] dark:text-amber-300">
        <span>فتح القسم</span>
        <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
      </div>
    </button>
  );
}
