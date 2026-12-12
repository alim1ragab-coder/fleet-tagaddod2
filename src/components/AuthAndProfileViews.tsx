import React, {useState} from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import {Account} from '../types';
import {readCompressedAvatar} from '../utils/sheetsApi';

export interface InAppUpdateState {
  version: string;
  currentVersion?: string;
  notes?: string;
  apkUrl?: string;
  stage: 'prompt' | 'installing' | 'completed';
  progress: number;
}

const BRAND_LOGO_URL = '/assets/logo_tagaddod.jpg';

interface LoginViewProps {
  accounts: Account[];
  loginBusy: boolean;
  firstLoginMode: boolean;
  onLogin: (payload: {
    phone: string;
    password: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<void>;
  onCancel: () => void;
  onResetFirstLogin: () => void;
}

export function LoginView({
  loginBusy,
  firstLoginMode,
  onLogin,
  onCancel,
  onResetFirstLogin,
}: LoginViewProps) {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [logoError, setLogoError] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onLogin({phone, password, newPassword, confirmPassword});
  };

  return (
    <section className="max-w-md mx-auto my-4 bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[28px] overflow-hidden shadow-lg">
      <div className="bg-gradient-to-l from-[#6b102e] to-[#3A112D] text-white px-6 py-6 text-center space-y-2">
        {!logoError ? (
          <img
            src={BRAND_LOGO_URL}
            alt="TAGADDOD"
            referrerPolicy="no-referrer"
            onError={() => setLogoError(true)}
            className="w-16 h-12 mx-auto object-contain bg-white rounded-xl p-1 border border-amber-400/50 shadow-sm"
          />
        ) : (
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400 text-[#1E1A18] flex items-center justify-center shadow-sm">
            <Truck className="w-7 h-7" />
          </div>
        )}
        <h2 className="text-xl font-extrabold">دخول مشغلي الحركة</h2>
        <p className="text-xs text-amber-200/95 font-semibold">
          {firstLoginMode
            ? 'أول دخول للحساب — أنشئ رقمك السري الجديد للمتابعة'
            : 'سجّل الدخول برقم الهاتف للوصول إلى جميع الخدمات'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <label className="block space-y-1.5 text-xs font-bold text-[#1E1A18] dark:text-[#E5DDD5]">
          <span>رقم التليفون</span>
          <input
            type="tel"
            inputMode="tel"
            dir="ltr"
            required
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              if (firstLoginMode) onResetFirstLogin();
            }}
            placeholder="01xxxxxxxxx"
            className="w-full px-4 py-3 text-sm font-bold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30"
          />
        </label>

        {!firstLoginMode ? (
          <label className="block space-y-1.5 text-xs font-bold text-[#1E1A18] dark:text-[#E5DDD5]">
            <span>الرقم السري</span>
            <input
              type="password"
              dir="ltr"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••"
              className="w-full px-4 py-3 text-sm font-bold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30"
            />
          </label>
        ) : (
          <div className="space-y-3 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800">
            <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>تعيين الرقم السري لأول مرة (4 أرقام فأكثر)</span>
            </p>
            <input
              type="password"
              dir="ltr"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="الرقم السري الجديد"
              className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular text-left bg-white dark:bg-[#161214] border border-amber-300 dark:border-amber-800 rounded-xl"
            />
            <input
              type="password"
              dir="ltr"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="تأكيد الرقم السري"
              className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular text-left bg-white dark:bg-[#161214] border border-amber-300 dark:border-amber-800 rounded-xl"
            />
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-2">
          <button
            type="submit"
            disabled={loginBusy}
            className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-gradient-to-l from-[#6b102e] to-[#881337] hover:opacity-95 disabled:opacity-60 rounded-2xl inline-flex items-center justify-center gap-2 shadow-sm"
          >
            {loginBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري تسجيل الدخول...</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4 text-amber-300" />
                <span>{firstLoginMode ? 'حفظ الرقم السري والدخول' : 'تسجيل الدخول'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2.5 text-xs font-bold text-[#6B625C] dark:text-[#A89E96] hover:text-[#1E1A18] dark:hover:text-white"
          >
            العودة للقائمة الرئيسية
          </button>
        </div>
      </form>
    </section>
  );
}

interface ProfileViewProps {
  user: Account;
  onSaveProfile: (payload: {
    name: string;
    avatar: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<boolean>;
  onClose: () => void;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function ProfileView({user, onSaveProfile, onClose, onToast}: ProfileViewProps) {
  const [name, setName] = useState(user.name || '');
  const [avatar, setAvatar] = useState(user.avatar || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await readCompressedAvatar(file);
      setAvatar(compressed);
      onToast('تم تجهيز الصورة. اضغط «حفظ التعديلات» لتأكيدها.', 'info');
    } catch (err: any) {
      onToast(err?.message || 'تعذر قراءة الصورة.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onToast('اكتب اسمك أولًا.', 'warning');
      return;
    }
    if (newPassword && !/^[0-9]{4,}$/.test(newPassword)) {
      onToast('الرقم السري الجديد يجب أن يكون 4 أرقام على الأقل.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const ok = await onSaveProfile({
        name: name.trim(),
        avatar,
        currentPassword: currentPassword.trim() || undefined,
        newPassword: newPassword.trim() || undefined,
      });
      if (ok) {
        setCurrentPassword('');
        setNewPassword('');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="max-w-lg mx-auto bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[28px] p-5 sm:p-7 shadow-sm space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-4">
        <div className="flex items-center gap-3">
          <div className="relative">
            {avatar ? (
              <img
                src={avatar}
                alt={user.name}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-amber-400"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-[#6b102e] text-amber-300 font-extrabold text-lg flex items-center justify-center">
                {user.name.slice(0, 2)}
              </div>
            )}
            <label
              htmlFor="avatarUploadInput"
              className="absolute -bottom-1.5 -end-1.5 w-7 h-7 rounded-full bg-amber-400 text-[#1E1A18] flex items-center justify-center shadow cursor-pointer"
              aria-label="تغيير الصورة الشخصية"
            >
              <Camera className="w-3.5 h-3.5" />
            </label>
            <input
              id="avatarUploadInput"
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="hidden"
            />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] flex items-center gap-1.5">
              <span>{user.name}</span>
              <UserCheck className="w-4 h-4 text-emerald-600" />
            </h2>
            <p className="text-xs font-mono-tabular text-[#6B625C] dark:text-[#A89E96]">
              {user.phone} · {user.role === 'admin' ? 'مشرف النظام' : 'مندوب حركة'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl border border-[#E5DDD5] dark:border-[#342A2E]"
          aria-label="إغلاق"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5 text-xs font-bold">
          <span>الاسم</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-3 text-sm font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
          />
        </label>

        <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] space-y-3">
          <p className="text-xs font-extrabold text-[#6b102e] dark:text-amber-300 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>تغيير الرقم السري (اختياري)</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="password"
              dir="ltr"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="الرقم السري الحالي"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular text-left bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            />
            <input
              type="password"
              dir="ltr"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="الرقم السري الجديد"
              className="w-full px-3.5 py-2.5 text-sm font-mono-tabular text-left bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-gradient-to-l from-[#6b102e] to-[#881337] hover:opacity-95 disabled:opacity-50 rounded-2xl"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
        </button>
      </form>
    </section>
  );
}

interface UpdateDownloadModalProps {
  updateState: InAppUpdateState | null;
  onStartInstall: () => void;
  onDownloadApkFallback: () => void;
  onClose: () => void;
}

export function UpdateDownloadModal({
  updateState,
  onStartInstall,
  onDownloadApkFallback,
  onClose,
}: UpdateDownloadModalProps) {
  if (!updateState) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={updateState.stage === 'installing' ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-3xl p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              {updateState.stage === 'completed' ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <RefreshCw
                  className={`w-5 h-5 ${
                    updateState.stage === 'installing' ? 'animate-spin' : ''
                  }`}
                />
              )}
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                {updateState.stage === 'completed'
                  ? `تم التحديث إلى v${updateState.version}`
                  : `تحديث جديد متاح (v${updateState.version})`}
              </h3>
              {updateState.currentVersion && updateState.stage === 'prompt' && (
                <p className="text-xs font-mono-tabular text-[#6B625C] dark:text-[#A89E96]">
                  الإصدار الحالي: v{updateState.currentVersion}
                </p>
              )}
            </div>
          </div>
          {updateState.stage !== 'installing' && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl border border-[#E5DDD5] dark:border-[#342A2E]"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {updateState.notes && (
          <div className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] text-xs font-semibold text-[#1E1A18] dark:text-[#E5DDD5] leading-relaxed whitespace-pre-line">
            {updateState.notes}
          </div>
        )}

        {updateState.stage === 'installing' && (
          <div className="space-y-2">
            <div className="w-full h-3 bg-[#E5DDD5] dark:bg-[#2C2428] rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{width: `${updateState.progress}%`}}
              />
            </div>
            <p className="text-center text-xs font-bold font-mono-tabular text-emerald-700 dark:text-emerald-300">
              جاري تطبيق التحديث... {updateState.progress}%
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {updateState.stage === 'prompt' && (
            <>
              {updateState.apkUrl && (
                <button
                  type="button"
                  onClick={onDownloadApkFallback}
                  className="px-4 py-2.5 text-xs font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تنزيل APK</span>
                </button>
              )}
              <button
                type="button"
                onClick={onStartInstall}
                className="px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                <span>تحديث التطبيق الآن</span>
              </button>
            </>
          )}

          {updateState.stage === 'completed' && (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-xs font-extrabold text-white bg-[#6b102e] rounded-xl"
            >
              حسنًا
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
