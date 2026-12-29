import {useState} from 'react';
import type {ReactNode} from 'react';
import {LayoutGrid} from 'lucide-react';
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
} from './FleetIcons';

/**
 * The screen header banner.
 *
 * One banner for every screen: the same photo strip, the same gradient, the
 * same icon tile, the same title and one-line description. تقفيل اليوم set the
 * look; everything else follows it so the app reads as one system.
 *
 * Artwork is the app's own photography from src/assets/images, never a stock
 * photo. `focus` moves the crop when the interesting part of the picture is not
 * in the middle of the strip. Under 384px wide the strip is shorter (96px), so
 * the form below keeps its first action above the fold on a 360x800 phone.
 */
export interface ScreenBannerSpec {
  title: string;
  description: string;
  image: string;
  icon: ReactNode;
  focus?: string;
}

const IMG = '/src/assets/images';

export const SCREEN_BANNERS: Record<string, ScreenBannerSpec> = {
  analysis: {
    title: 'تحليل العينات',
    description: 'سجل اسم العميل ونوع العربية وأوزان البيكر والأحماض واعرف الخصم',
    image: `${IMG}/lab_beaker_tagaddod_1796758674034.jpg`,
    icon: <OilBeakerIcon className="w-6 h-6" />,
    focus: 'center 40%',
  },
  analysisResult: {
    title: 'نتيجة التحليل',
    description: 'نسب المياه والرواسب والأحماض والخصم بالطن جاهزة للمشاركة',
    image: `${IMG}/lab_beaker_tagaddod_1796758674034.jpg`,
    icon: <OilBeakerIcon className="w-6 h-6" />,
    focus: 'center 40%',
  },
  dailyClosing: {
    title: 'تقفيل اليوم',
    description: 'سجل التاريخ واسم العميل والكمية المستلمة وعربية مين وصورة الفاتورة',
    image: `${IMG}/telecom_closing_card_1796847735212.webp`,
    icon: <DailyClosingIcon className="w-6 h-6" />,
    focus: 'center 55%',
  },
  records: {
    title: 'السجلات',
    description: 'راجع رحلاتك وأيامك الإضافية وتقفيلاتك وملخص الشهر في مكان واحد',
    image: `${IMG}/settlement_fleet_tagaddod_1796758675651.jpg`,
    icon: <RecordsLedgerIcon className="w-6 h-6" />,
    focus: 'center 35%',
  },
  trips: {
    title: 'بدل السفر',
    description: 'سجل تاريخ الرحلة والمنطقة والعميل والمسافة واعرف البدل المستحق',
    image: `${IMG}/trip_delta_highway_1796759442206.jpg`,
    icon: <RouteAllowanceIcon className="w-6 h-6" />,
    focus: 'center 45%',
  },
  bascule: {
    title: 'البسكول والكارتات',
    description: 'تابع رصيد عهدة البسكول والكارتات وسجل كل خصم بصورة الإثبات',
    image: `${IMG}/telecom_bascule_card_1796847735290.jpg`,
    icon: <BasculeTollIcon className="w-6 h-6" />,
    focus: 'center 45%',
  },
  extraDay: {
    title: 'يوم عمل إضافي',
    description: 'حدد التاريخ وسبب التكليف وأرفق صورة الإثبات أو الفاتورة',
    image: `${IMG}/extra_shift_overtime_1796759442898.jpg`,
    icon: <ExtraShiftIcon className="w-6 h-6" />,
    focus: 'center 40%',
  },
  locations: {
    title: 'مواقع العملاء',
    description: 'احفظ موقع كل عميل مرة واحدة وارجع له في أي وقت',
    image: `${IMG}/client_gps_pin_1796759442003.jpg`,
    icon: <ClientGpsIcon className="w-6 h-6" />,
    focus: '35% 50%',
  },
  settlement: {
    title: 'تسوية العهدة',
    description: 'سجل النقدية المستلمة والمصروفات واعرف المتبقي معاك',
    image: `${IMG}/cash_custody_settlement_1796759443640.jpg`,
    icon: <SettlementWalletIcon className="w-6 h-6" />,
    focus: 'center 40%',
  },
  dispatch: {
    title: 'تحرك سيارة',
    description: 'جهز تحرك العربية وسجل بيانات العميل والكمية والوجهة وشاركها',
    image: `${IMG}/telecom_dispatch_card_1796847735836.jpg`,
    icon: <DispatchSendIcon className="w-6 h-6" />,
    focus: 'center 45%',
  },
  repExitDetails: {
    title: 'تفاصيل خروج المناديب',
    description: 'سجل حركة المندوب بالصوت وتابع جدول خروج وعودة المناديب لكل يوم',
    image: `${IMG}/telecom_dispatch_card_1796847735836.jpg`,
    icon: <DispatchSendIcon className="w-6 h-6" />,
    focus: 'center 45%',
  },
  admin: {
    title: 'إدارة النظام',
    description: 'الحسابات والبدل والملخص الشهري والنسخ الاحتياطي',
    image: `${IMG}/hero_fleet_superapp_1796847734728.jpg`,
    icon: <FleetAdminIcon className="w-6 h-6" />,
    focus: 'center 55%',
  },
  repAnalyses: {
    title: 'تحليلات المناديب',
    description: 'كل تحليل عمله المندوب، مشارك أو مش مشارك، خلال فترة تختارها',
    image: `${IMG}/lab_beaker_tagaddod_1796758674034.jpg`,
    icon: <OilBeakerIcon className="w-6 h-6" />,
    focus: 'center 40%',
  },
  more: {
    title: 'المزيد',
    description: 'الأقسام اللي مش في الشريط السفلي كلها هنا',
    image: `${IMG}/hero_tagaddod_modern_2x.webp`,
    icon: <LayoutGrid className="w-6 h-6" />,
    focus: 'center 55%',
  },
};

interface ScreenBannerProps {
  spec: ScreenBannerSpec;
  /** Drop the card frame where the banner sits inside a surface that has its own. */
  bare?: boolean;
}

export function ScreenBanner({spec, bare = false}: ScreenBannerProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <section
      data-screen-banner="true"
      className={
        bare
          ? 'overflow-hidden'
          : 'bg-white dark:bg-[#161214] border-2 border-[#6b102e]/80 dark:border-[#881337] rounded-3xl overflow-hidden shadow-md'
      }
    >
      <div className="relative h-24 min-[384px]:h-32 sm:h-36 bg-[#241319] overflow-hidden">
        {!imageFailed && (
          <img
            src={spec.image}
            alt={spec.title}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            style={spec.focus ? {objectPosition: spec.focus} : undefined}
            className="w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#12060B]/96 via-[#1E0810]/82 to-[#1E0810]/35 flex items-end p-5 sm:p-6">
          <div className="flex items-center gap-3 text-white">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#6b102e] to-[#9b1640] border border-amber-300/40 flex items-center justify-center text-amber-300 shrink-0 shadow-md">
              {spec.icon}
            </div>
            <div className="min-w-0">
              <h2 className="text-xl font-extrabold text-white leading-tight">{spec.title}</h2>
              <p className="text-xs text-white/85 leading-snug">{spec.description}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
