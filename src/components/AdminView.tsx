import React, {useState} from 'react';
import {
  Database,
  Download,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  Account,
  AdminKpis,
  ClientLocation,
  ExtraDay,
  MonthlySummaryRow,
  Trip,
} from '../types';
import {AnyBackupPayload, SafeMergeDiff} from '../utils/backupRestore';
import {normalizePhone} from '../utils/sheetsApi';

interface AdminViewProps {
  user: Account;
  accounts: Account[];
  allowance: number;
  adminKpis: AdminKpis | null;
  monthlySummary: MonthlySummaryRow[];
  summaryMonth: string;
  trips: Trip[];
  extraDays: ExtraDay[];
  queuedTrips: Trip[];
  queuedLocations: ClientLocation[];
  clientLocationsCount: number;
  pendingExtraCount: number;
  syncStatusMessage: string;
  onChangeSummaryMonth: (month: string) => Promise<void>;
  onSaveAllowance: (val: number) => Promise<boolean>;
  onAddAccount: (payload: {name: string; phone: string; role: 'admin' | 'rep'}) => Promise<boolean>;
  onResetPassword: (phone: string) => Promise<boolean>;
  onDeleteAccount: (phone: string) => Promise<boolean>;
  onSyncNow: () => Promise<boolean>;
  onOpenPendingExtraReview: () => void;
  onExportBackup: () => Promise<void>;
  onPrepareRestoreBackup: (
    file: File
  ) => Promise<{backup: AnyBackupPayload; diff: SafeMergeDiff}>;
  onExecuteRestoreBackup: (
    backup: AnyBackupPayload,
    diff: SafeMergeDiff,
    onProgress: (done: number, total: number, label: string) => void
  ) => Promise<{addedCount: number; skippedCount: number; failedCount: number}>;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function AdminView({
  user,
  accounts,
  allowance,
  adminKpis,
  clientLocationsCount,
  pendingExtraCount,
  syncStatusMessage,
  onSaveAllowance,
  onAddAccount,
  onResetPassword,
  onDeleteAccount,
  onSyncNow,
  onOpenPendingExtraReview,
  onExportBackup,
  onPrepareRestoreBackup,
  onExecuteRestoreBackup,
  onToast,
}: AdminViewProps) {
  const [allowanceVal, setAllowanceVal] = useState(String(allowance));
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<'rep' | 'admin'>('rep');

  const [pendingRestore, setPendingRestore] = useState<{
    backup: AnyBackupPayload;
    diff: SafeMergeDiff;
  } | null>(null);
  const [restoreProgress, setRestoreProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizePhone(newPhone);
    if (!newName.trim() || cleanPhone.length < 10) {
      onToast('أدخل الاسم ورقم الهاتف الصحيح.', 'warning');
      return;
    }
    const ok = await onAddAccount({
      name: newName.trim(),
      phone: cleanPhone,
      role: newRole,
    });
    if (ok) {
      setNewName('');
      setNewPhone('');
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const prepared = await onPrepareRestoreBackup(file);
      setPendingRestore(prepared);
    } catch (err: any) {
      onToast(err?.message || 'تعذر قراءة ملف النسخة الاحتياطية.', 'error', 6000);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoreProgress({done: 0, total: 1, label: 'جاري البدء...'});
    try {
      await onExecuteRestoreBackup(
        pendingRestore.backup,
        pendingRestore.diff,
        (done, total, label) => setRestoreProgress({done, total, label})
      );
      setPendingRestore(null);
    } catch (err: any) {
      onToast(err?.message || 'حدث خطأ أثناء الاسترجاع.', 'error', 6000);
    } finally {
      setRestoreProgress(null);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* KPI Summary */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#6b102e] text-amber-300 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold">إدارة النظام</h2>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">{syncStatusMessage}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pendingExtraCount > 0 && (
              <button
                type="button"
                onClick={onOpenPendingExtraReview}
                className="px-3.5 py-2 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl"
              >
                مراجعة {pendingExtraCount} يوم إضافي معلّق
              </button>
            )}
            <button
              type="button"
              onClick={() => onSyncNow()}
              className="px-3.5 py-2 text-xs font-extrabold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E]">
            <span className="block text-[11px] text-[#6B625C]">الحسابات</span>
            <strong className="text-lg font-extrabold font-mono-tabular">
              {adminKpis?.totalAccounts ?? accounts.length}
            </strong>
          </div>
          <div className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E]">
            <span className="block text-[11px] text-[#6B625C]">رحلات الشهر</span>
            <strong className="text-lg font-extrabold font-mono-tabular text-[#0369A1] dark:text-sky-300">
              {adminKpis?.monthTrips ?? 0}
            </strong>
          </div>
          <div className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E]">
            <span className="block text-[11px] text-[#6B625C]">استلام الشهر</span>
            <strong className="text-lg font-extrabold font-mono-tabular text-[#9E3D07] dark:text-amber-300">
              {Number(adminKpis?.monthReceivedQtyTotal ?? 0).toLocaleString('ar-EG')} كجم
            </strong>
          </div>
          <div className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E]">
            <span className="block text-[11px] text-[#6B625C]">مواقع العملاء</span>
            <strong className="text-lg font-extrabold font-mono-tabular text-[#0D9488] dark:text-teal-300">
              {adminKpis?.totalLocations ?? clientLocationsCount}
            </strong>
          </div>
        </div>
      </section>

      {/* Default Allowance + Add Account */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3 shadow-xs">
          <h3 className="text-sm font-extrabold">قيمة بدل السفر الافتراضية</h3>
          <div className="flex gap-2">
            <input
              type="number"
              inputMode="numeric"
              min="0"
              dir="ltr"
              value={allowanceVal}
              onChange={(e) => setAllowanceVal(e.target.value)}
              className="flex-1 px-3.5 py-2.5 text-sm font-extrabold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            />
            <button
              type="button"
              onClick={() => onSaveAllowance(Number(allowanceVal) || 50)}
              className="px-4 py-2.5 text-xs font-extrabold text-white bg-[#6b102e] rounded-xl"
            >
              حفظ البدل
            </button>
          </div>
        </section>

        <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3 shadow-xs">
          <h3 className="text-sm font-extrabold flex items-center gap-1.5">
            <UserPlus className="w-4 h-4 text-[#6b102e]" />
            <span>إضافة حساب جديد</span>
          </h3>
          <form onSubmit={handleCreateAccount} className="space-y-2.5">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="الاسم الكامل"
              className="w-full px-3.5 py-2.5 text-xs font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            />
            <div className="flex gap-2">
              <input
                type="tel"
                dir="ltr"
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="flex-1 px-3.5 py-2.5 text-xs font-bold font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'rep' | 'admin')}
                className="px-3 py-2.5 text-xs font-bold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
              >
                <option value="rep">مندوب</option>
                <option value="admin">مشرف</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-xs font-extrabold text-white bg-[#047857] hover:bg-[#065F46] rounded-xl"
            >
              إضافة الحساب
            </button>
          </form>
        </section>
      </div>

      {/* Accounts Table */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3 shadow-xs">
        <h3 className="text-sm font-extrabold">الحسابات المسجلة ({accounts.length})</h3>
        <div className="space-y-2">
          {accounts.map((acc) => (
            <div
              key={acc.phone}
              className="p-3 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <strong className="font-extrabold">{acc.name}</strong>{' '}
                <span className="font-mono-tabular text-[#6B625C]">({acc.phone})</span>
                <span className="ms-2 px-2 py-0.5 rounded-lg bg-[#6b102e]/10 text-[#6b102e] dark:text-amber-300 font-bold">
                  {acc.role === 'admin' ? 'مشرف' : 'مندوب'}
                </span>
              </div>
              {normalizePhone(acc.phone) !== normalizePhone(user.phone) && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`إعادة تعيين كلمة السر لحساب ${acc.name}؟`)) {
                        onResetPassword(acc.phone);
                      }
                    }}
                    className="px-2.5 py-1.5 font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl inline-flex items-center gap-1"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>تصفير الباسورد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`حذف حساب ${acc.name} نهائياً؟`)) {
                        onDeleteAccount(acc.phone);
                      }
                    }}
                    className="p-2 text-red-600 rounded-xl"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Full Backup & Safe-Merge Restore */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3.5 shadow-xs">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-[#6b102e]" />
          <h3 className="text-sm sm:text-base font-extrabold">
            النسخ الاحتياطي والدمج الآمن (JSON)
          </h3>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onExportBackup()}
            className="px-4 py-2.5 text-xs font-extrabold text-white bg-[#0F2942] hover:opacity-95 rounded-xl inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>تصدير نسخة احتياطية كاملة</span>
          </button>

          <label className="px-4 py-2.5 text-xs font-extrabold border border-[#DFC7CF] dark:border-[#4D1E2F] text-[#6b102e] dark:text-amber-300 rounded-xl inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>استرجاع / دمج ملف نسخة احتياطية</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleSelectRestoreFile}
              className="hidden"
            />
          </label>
        </div>

        {pendingRestore && (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-800 space-y-3 text-xs">
            <p className="font-extrabold text-amber-900 dark:text-amber-200">
              معاينة الدمج الآمن:
            </p>
            <p className="font-semibold">
              سجلات جديدة ستُضاف: {pendingRestore.diff.newAccounts.length} حساب،{' '}
              {pendingRestore.diff.newTrips.length} رحلة،{' '}
              {pendingRestore.diff.newExtraDays.length} يوم إضافي،{' '}
              {pendingRestore.diff.newLocations.length} موقع،{' '}
              {pendingRestore.diff.newDailyClosings.length} تقفيل محلي.
            </p>
            {restoreProgress && (
              <p className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                {restoreProgress.label} ({restoreProgress.done}/{restoreProgress.total})
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={Boolean(restoreProgress)}
                onClick={handleConfirmRestore}
                className="px-4 py-2 font-extrabold text-white bg-emerald-600 rounded-xl"
              >
                تنفيذ الدمج الآمن
              </button>
              <button
                type="button"
                disabled={Boolean(restoreProgress)}
                onClick={() => setPendingRestore(null)}
                className="px-4 py-2 font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
