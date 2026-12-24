import {useEffect, useState} from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Lock,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {Account} from '../types';
import {normalizePhone, readCompressedAvatar} from '../utils/sheetsApi';
import {formatPinCountdown, pinLockRemainingMs} from '../utils/pinGuard';
import {ClientGpsIcon, OilBeakerIcon, TankerTruckIcon} from './FleetIcons';

// Shown at 376x396 on a phone and 373x504 on desktop, behind a 25% opacity
// luminosity blend, so 2x of the phone box is already more than it can show.
const HERO_TANKER_IMG = '/src/assets/images/hero_fleet_tagaddod_2x.webp';
const BRAND_LOGO_URL = '/assets/aistudio/logo_a5e4a73f.PNG';

interface LoginViewProps {
  accounts: Account[];
  loginBusy: boolean;
  firstLoginMode: boolean;
  /** Phone the server just told us needs a first PIN; locked and shown read-only. */
  lockedPhone: string;
  onLogin: (payload: {
    phone: string;
    password: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<void>;
  onCancel: () => void;
  onOpenAnalysis?: () => void;
  onResetFirstLogin: () => void;
}

export function LoginView({
  accounts,
  loginBusy,
  firstLoginMode,
  lockedPhone,
  onLogin,
  onCancel,
  onOpenAnalysis,
  onResetFirstLogin,
}: LoginViewProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [imgError, setImgError] = useState(false);
  const [lockRemaining, setLockRemaining] = useState(0);
  const [phoneError, setPhoneError] = useState('');
  const locked = lockRemaining > 0;

  const normalized = normalizePhone(phoneInput);
  const matchedAccount = accounts.find((a) => normalizePhone(a.phone) === normalized);
  const accountNeedsSetup = Boolean(matchedAccount && matchedAccount.firstLogin);

  // Re-read the stored counter whenever an attempt finishes, so closing and
  // reopening the app still shows the remaining block.
  useEffect(() => {
    setLockRemaining(pinLockRemainingMs('login'));
  }, [loginBusy, firstLoginMode]);

  useEffect(() => {
    if (!locked) return;
    const timer = window.setInterval(() => {
      setLockRemaining(pinLockRemainingMs('login'));
    }, 500);
    return () => window.clearInterval(timer);
  }, [locked]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (locked) return;
    if (firstLoginMode) {
      const lockedNormalized = normalizePhone(lockedPhone);
      if (!lockedNormalized || normalizePhone(phoneInput) !== lockedNormalized) {
        setPhoneError('رقم التليفون مربوط بالحساب ومينفعش يتغير. ارجع للرئيسية وسجل من جديد.');
        return;
      }
    }
    setPhoneError('');
    onLogin({
      // The locked number is the only one this screen may save a PIN for. A
      // tampered field is caught above and never reaches the server.
      phone:
        firstLoginMode && !String(phoneInput).trim() ? lockedPhone : phoneInput,
      password,
      newPassword,
      confirmPassword,
    });
  };

  return (
    <section className="max-w-4xl mx-auto my-4 sm:my-8 bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-3xl overflow-hidden shadow-lg grid grid-cols-1 lg:grid-cols-12">
      {/* Visual Brand Showcase Side */}
      <div className="lg:col-span-5 relative bg-gradient-to-br from-[#4D0B22] via-[#340817] to-[#1A050C] text-white p-6 sm:p-8 flex flex-col justify-between gap-6 overflow-hidden">
        {!imgError && (
          <img
            src={HERO_TANKER_IMG}
            alt="أسطول فناطيس جمع الزيت — TAGADDOD"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity pointer-events-none"
          />
        )}
        <div className="relative z-10 space-y-5">
          <div className="flex items-center gap-3">
            <img
              src={BRAND_LOGO_URL}
              alt="مُشغّلي الحركة - الدّلتا | TAGADDOD"
              referrerPolicy="no-referrer"
              className="w-16 h-12 rounded-2xl object-contain bg-white dark:bg-[#132B2F] p-1 border border-amber-400/40 dark:border-[#204349] shadow-md"
            />
            <div>
              <span className="block text-base font-extrabold tracking-tight text-white">
                TAGADDOD
              </span>
              <span className="block text-xs font-semibold text-amber-300">
                منظومة أسطول الفناطيس وجمع الزيوت
              </span>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <h1 className="text-xl sm:text-2xl font-extrabold leading-snug text-white">
              بوابة مشغلي الحركة والمناديب
            </h1>
            <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
              توثيق فوري لرحلات جمع الزيت، فحص العينات، مواقع المصانع والمطاعم، وتسوية العهدة اليومية.
            </p>
          </div>

          <ul className="space-y-2.5 text-xs text-white/90 pt-1">
            <li className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                <TankerTruckIcon className="w-4 h-4" />
              </span>
              <span>متابعة حمولة الفنطاس وخطوط السير</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                <OilBeakerIcon className="w-4 h-4" />
              </span>
              <span>تحليل نسب المياه والرواسب والأحماض بدقة</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                <ClientGpsIcon className="w-4 h-4" />
              </span>
              <span>دليل GPS مشترك لمواقع العملاء والمنشآت</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-white/70 inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            مزامنة مشفرة مع Google Sheets
          </span>
          {onOpenAnalysis && (
            <button
              type="button"
              onClick={onOpenAnalysis}
              className="text-xs font-bold text-amber-300 hover:text-amber-200 underline underline-offset-4"
            >
              فتح محلل العينات مجاناً
            </button>
          )}
        </div>
      </div>

      {/* Form Column */}
      <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#EFEAE3] dark:border-[#2C2428]">
          <div>
            <h2 className="text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
              {firstLoginMode
                ? 'إنشاء الرقم السري للحساب'
                : accountNeedsSetup
                  ? 'تفعيل الحساب لأول مرة'
                  : 'تسجيل دخول المندوب'}
            </h2>
            <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF] mt-0.5">
              {firstLoginMode
                ? 'أنشئ رقمًا سريًا من أرقام فقط، 4 أرقام على الأقل.'
                : accountNeedsSetup
                  ? 'اكتب أي رقم سري للمتابعة، وبعدها أنشئ رقمك السري الخاص.'
                  : 'أدخل رقم التليفون والرقم السري المسجل لدى الإدارة.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] rounded-xl shrink-0"
          >
            الرئيسية
          </button>
        </div>

        {loginBusy && (
          <div className="p-3.5 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#F3D3DF] dark:border-[#4D1E2F] text-xs font-bold text-[#6b102e] dark:text-amber-300 flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#6b102e] dark:bg-amber-400 animate-pulse shrink-0" />
            <span>جاري التحقق من الحساب ومزامنة السجلات...</span>
          </div>
        )}

        {locked && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 rounded-xl bg-[#FEF6E7] dark:bg-[#2C210F] border border-amber-500/50 text-xs font-bold text-amber-900 dark:text-amber-300 flex items-start gap-2.5"
          >
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              تم إيقاف المحاولات مؤقتًا بعد محاولات دخول غلط متكررة. حاول تاني بعد{' '}
              {formatPinCountdown(lockRemaining)}.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {firstLoginMode ? (
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                رقم التليفون
              </span>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#4F4742] dark:text-[#C9C0B8] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  type="tel"
                  readOnly
                  aria-readonly="true"
                  aria-describedby="firstLoginPhoneLockNote"
                  tabIndex={-1}
                  value={lockedPhone || phoneInput}
                  className="w-full ps-10 pe-11 py-3 text-sm font-mono-tabular bg-[#F1ECE6] dark:bg-[#241E21] text-[#3D3631] dark:text-[#E7DFD8] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl cursor-not-allowed select-none focus:outline-none"
                />
                <Lock className="w-4 h-4 text-[#6b102e] dark:text-amber-300 absolute top-1/2 -translate-y-1/2 end-3.5 pointer-events-none" />
              </div>
              <p
                id="firstLoginPhoneLockNote"
                className="flex items-start gap-1.5 text-[11px] font-semibold leading-relaxed text-[#4A433E] dark:text-[#D0C7BF]"
              >
                <Lock className="w-3 h-3 mt-0.5 shrink-0 text-[#6b102e] dark:text-amber-300" />
                <span>الرقم ده مربوط بالحساب ومينفعش يتغير من هنا.</span>
              </p>
              {phoneError && (
                <p className="text-[11px] font-extrabold leading-relaxed text-red-700 dark:text-red-400">
                  {phoneError}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setPhoneError('');
                  onResetFirstLogin();
                }}
                className="text-[11px] font-bold text-[#6b102e] dark:text-amber-300 underline underline-offset-4"
              >
                مش رقمك؟ ارجع للرئيسية وسجل برقم تاني
              </button>
            </div>
          ) : (
            <label className="block space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <span>رقم التليفون</span>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#4F4742] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="username"
                  required
                  disabled={loginBusy}
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="w-full ps-10 pe-4 py-3 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e] focus:ring-2 focus:ring-[#6b102e]/15"
                />
              </div>
            </label>
          )}

          {!firstLoginMode ? (
            <label className="block space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <span>الرقم السري</span>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#4F4742] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={loginBusy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    accountNeedsSetup ? 'اكتب أي رقم للمتابعة' : 'أدخل الرقم السري'
                  }
                  className="w-full ps-10 pe-10 py-3 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e] focus:ring-2 focus:ring-[#6b102e]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'إخفاء الرقم السري' : 'إظهار الرقم السري'}
                  className="absolute top-1/2 -translate-y-1/2 end-3 text-[#4F4742] hover:text-[#1E1A18] dark:hover:text-white p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1.5 text-xs font-bold">
                <span>رقم سري جديد</span>
                <input
                  type="password"
                  minLength={4}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="new-password"
                  disabled={loginBusy}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-3 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                />
              </label>
              <label className="block space-y-1.5 text-xs font-bold">
                <span>تأكيد الرقم السري</span>
                <input
                  type="password"
                  minLength={4}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="new-password"
                  disabled={loginBusy}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-3 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
                />
              </label>
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={loginBusy || locked}
              className="btn-primary-app flex-1"
            >
              {locked
                ? `حاول تاني بعد ${formatPinCountdown(lockRemaining)}`
                : loginBusy
                  ? 'جاري تسجيل الدخول...'
                  : firstLoginMode
                    ? 'حفظ الرقم السري والدخول'
                    : accountNeedsSetup
                      ? 'متابعة التفعيل'
                      : 'تسجيل الدخول'}
            </button>
            <button
              type="button"
              disabled={loginBusy}
              onClick={onCancel}
              className="btn-secondary-app px-5"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

interface ProfileViewProps {
  user: Account;
  onSaveProfile: (payload: {
    phone: string;
    currentPassword: string;
    newPassword: string;
    avatar: string;
  }) => Promise<boolean>;
  onClose: () => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function ProfileView({
  user,
  onSaveProfile,
  onClose,
  onToast,
}: ProfileViewProps) {
  const [phone, setPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!navigator.onLine) {
      onToast('النت فاصل. افتح النت الأول وبعد كده احفظ التعديلات.', 'error', 6000);
      return;
    }
    setBusy(true);
    try {
      const avatar = await readCompressedAvatar(avatarFile);
      const normalized = normalizePhone(phone);
      if (!normalized && !newPassword && !avatar) {
        onToast('أدخل تعديلًا واحدًا على الأقل.', 'warning');
        return;
      }
      if (newPassword && newPassword.length < 4) {
        onToast('كلمة السر الجديدة يجب أن تكون 4 خانات على الأقل.', 'warning');
        return;
      }
      const ok = await onSaveProfile({
        phone: normalized,
        currentPassword,
        newPassword,
        avatar,
      });
      if (ok) onClose();
    } catch (error: any) {
      onToast(error?.message || 'تعذر تجهيز التعديلات.', 'error', 6000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="max-w-lg mx-auto my-3 sm:my-6 bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#881337] dark:border-amber-400 rounded-2xl p-2.5 sm:p-5 space-y-3.5 shadow-sm">
      <div className="bg-white dark:bg-[#161214] border-2 border-[#881337]/70 dark:border-[#881337] rounded-2xl p-3 sm:p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[#6b102e] dark:text-amber-400">
            تعديل بيانات الحساب
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary-app px-3.5"
          >
            إغلاق
          </button>
        </div>
        <p className="text-xs text-[#4A433E] dark:text-[#D0C7BF]">
          اترك الحقول التي لا تريد تغييرها فارغة. تغيير كلمة السر يتطلب كلمة السر الحالية.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <label className="block bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-2xl p-3.5 space-y-2 text-sm font-extrabold">
          <span className="text-[#6b102e] dark:text-[#EEF0E8]">رقم تليفون جديد</span>
          <input
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={user.phone || 'اتركه فارغًا دون تغيير'}
            className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
        </label>

        <label className="block bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-2xl p-3.5 space-y-2 text-sm font-extrabold">
          <span className="text-[#6b102e] dark:text-[#EEF0E8]">كلمة السر الحالية</span>
          <input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
        </label>

        <label className="block bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-2xl p-3.5 space-y-2 text-sm font-extrabold">
          <span className="text-[#6b102e] dark:text-[#EEF0E8]">كلمة السر الجديدة</span>
          <input
            type="password"
            minLength={4}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl"
          />
        </label>

        <div className="block bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-2xl p-3.5 space-y-2 text-sm font-extrabold">
          <span className="block text-[#6b102e] dark:text-[#EEF0E8]">الصورة الشخصية</span>
          <input
            id="profileAvatarInput"
            type="file"
            accept="image/*"
            onChange={(e) => setAvatarFile(e.target.files?.[0])}
            className="sr-only"
          />
          <label
            htmlFor="profileAvatarInput"
            className="btn-secondary-app w-full cursor-pointer"
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>{avatarFile ? 'تغيير الصورة المختارة' : 'اختيار صورة من الجهاز'}</span>
          </label>
          {avatarFile && (
            <p className="text-xs font-bold text-[#4A433E] dark:text-[#BAC2B2] truncate">
              تم اختيار: {avatarFile.name}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={busy}
          className="btn-primary-app w-full"
        >
          {busy ? 'جاري حفظ التعديلات...' : 'حفظ التعديلات'}
        </button>
      </form>
    </section>
  );
}

export type InAppUpdateStage = 'prompt' | 'installing' | 'completed';

export interface InAppUpdateState {
  version: string;
  currentVersion?: string;
  notes?: string;
  apkUrl?: string;
  stage: InAppUpdateStage;
  progress: number;
}

export function UpdateDownloadModal({
  updateState,
  onStartInstall,
  onDownloadApkFallback,
  onClose,
}: {
  updateState: InAppUpdateState | null;
  onStartInstall: () => void;
  onDownloadApkFallback: () => void;
  onClose: () => void;
}) {
  if (!updateState) return null;
  const {version, currentVersion, notes, apkUrl, stage, progress} = updateState;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white dark:bg-[#161214] border-2 border-[#6b102e]/30 dark:border-[#881337] rounded-3xl p-6 text-center space-y-4 shadow-2xl">
        {stage !== 'installing' && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-neutral-600 hover:text-neutral-600 rounded-lg"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {stage === 'prompt' && (
          <>
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/20 flex items-center justify-center shadow-xs">
              <Sparkles className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-[#6b102e] dark:text-amber-300">
                يوجد تحديث جديد للبرنامج
              </h2>
              <p className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF] font-mono-tabular">
                الإصدار الجديد: v{version}
                {currentVersion ? ` · الحالي: v${currentVersion}` : ''}
              </p>
            </div>
            {notes && (
              <div className="text-start text-xs font-semibold leading-relaxed bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-3.5 whitespace-pre-line text-[#3D3631] dark:text-[#D5CCC4]">
                {notes}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={onStartInstall}
                className="btn-primary-app flex-1"
              >
                <RefreshCw className="w-4 h-4" />
                <span>حدّث الآن</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary-app px-5"
              >
                لاحقاً
              </button>
            </div>
            {apkUrl && (
              <button
                type="button"
                onClick={onDownloadApkFallback}
                className="btn-secondary-app w-full mt-1"
              >
                <Download className="w-4 h-4" />
                <span>تنزيل ملف APK مباشرة</span>
              </button>
            )}
          </>
        )}

        {stage === 'installing' && (
          <>
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 flex items-center justify-center">
              <RefreshCw className="w-8 h-8 animate-spin" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                جاري تنزيل وتثبيت التحديث
              </h2>
              <p className="text-xs font-bold text-[#4A433E] dark:text-[#D0C7BF]">
                الإصدار v{version} — لا تغلق التطبيق حتى يكتمل التثبيت
              </p>
            </div>
            <div className="space-y-2 pt-1">
              <div className="w-full h-3 rounded-full bg-[#EFEAE3] dark:bg-[#2A2226] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-[#6b102e] to-emerald-600 transition-all duration-300 rounded-full"
                  style={{width: `${Math.min(100, Math.max(8, progress))}%`}}
                />
              </div>
              <p className="text-xs font-extrabold font-mono-tabular text-[#6b102e] dark:text-amber-300">
                {Math.min(100, Math.round(progress))}%
              </p>
            </div>
          </>
        )}

        {stage === 'completed' && (
          <>
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shadow-xs">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-extrabold text-emerald-800 dark:text-emerald-300">
                تم تثبيت التحديث بنجاح
              </h2>
              <p className="text-xs font-bold text-[#3E3834] dark:text-[#DBD2CA]">
                أنت تستخدم الآن أحدث نسخة من التطبيق (الإصدار v{version})
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 px-4 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl shadow-sm min-h-[46px]"
            >
              متابعة العمل
            </button>
          </>
        )}
      </div>
    </div>
  );
}
