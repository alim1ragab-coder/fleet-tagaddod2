import {useMemo, useState} from 'react';
import {
  Building2,
  Calendar,
  Camera,
  ClipboardList,
  Image as ImageIcon,
  Scale,
  Share2,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {Account, CloseDaySheetRecord, DailyClosingRecord, ProofPhotoItem} from '../types';
import {
  formatShareDate,
  formatTimestamp,
  getTodayDateString,
  readProofImage,
} from '../utils/sheetsApi';
import {
  ShareAttachment,
  SharePayload,
  triggerUniversalShare,
} from '../utils/shareHelper';
import {DailyClosingIcon} from './FleetIcons';
import {ShareAppModal} from './ShareAppModal';

interface DailyClosingViewProps {
  user: Account | null;
  isAdmin: boolean;
  accounts: Account[];
  savedClients: string[];
  records: DailyClosingRecord[];
  sheetCloseDays?: CloseDaySheetRecord[];
  onSaveRecord: (record: DailyClosingRecord) => void;
  onDeleteRecord: (id: string) => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

const CLOSING_BANNER_IMG =
  '/src/assets/images/closing_invoice_shift_1796759440163.jpg';
const SAVED_TRUCKS_KEY = 'tagaddod_saved_truck_owners_v1';

function loadSavedTruckOwners(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_TRUCKS_KEY) || '[]');
    if (Array.isArray(raw)) {
      return raw.map((x) => String(x || '').trim()).filter(Boolean);
    }
  } catch {
    // Ignore parse error
  }
  return [];
}

function buildOrderedShareText(
  date: string,
  clientName: string,
  quantity: string,
  truckOwner: string
): string {
  return [
    `اليوم: ${formatShareDate(date)}`,
    `اسم العميل : ${clientName}`,
    `الكمية المستلمة : ${quantity}`,
    `عربية : ${truckOwner}`,
  ].join('\n');
}

function getClosingPhotos(rec: {
  invoicePhotos?: ProofPhotoItem[];
  invoiceDataUrl?: string;
  invoiceName?: string;
}): ProofPhotoItem[] {
  if (Array.isArray(rec.invoicePhotos) && rec.invoicePhotos.length > 0) {
    return rec.invoicePhotos.filter((p) => Boolean(p?.dataUrl));
  }
  if (rec.invoiceDataUrl) {
    return [
      {
        id: 'legacy_invoice',
        dataUrl: rec.invoiceDataUrl,
        name: rec.invoiceName || 'invoice.jpg',
      },
    ];
  }
  return [];
}

export function DailyClosingView({
  user,
  isAdmin,
  accounts,
  savedClients,
  records,
  sheetCloseDays = [],
  onSaveRecord,
  onDeleteRecord,
  onToast,
}: DailyClosingViewProps) {
  const [date, setDate] = useState(getTodayDateString);
  const [clientName, setClientName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [orderedQuantity, setOrderedQuantity] = useState('');
  const [truckOwner, setTruckOwner] = useState('');
  const [savedTruckOwners, setSavedTruckOwners] = useState<string[]>(loadSavedTruckOwners);
  const [invoicePhotos, setInvoicePhotos] = useState<ProofPhotoItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [bannerErr, setBannerErr] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [shareModalPayload, setShareModalPayload] =
    useState<SharePayload | null>(null);

  const [adminSelectedDate, setAdminSelectedDate] = useState(getTodayDateString);

  const mergedAdminRecords = useMemo(() => {
    const byId = new Set<string>();
    const bySignature = new Set<string>();
    const combined: (DailyClosingRecord & {syncedInSheet?: boolean})[] = [];

    for (const s of sheetCloseDays) {
      const id = String(s.id || '');
      if (id) byId.add(id);
      bySignature.add(`${s.date}|${s.client}|${s.receivedQty}|${s.vehicle}`);
      combined.push({
        id: id || `sheet_${s.date}_${s.client}_${s.receivedQty}`,
        date: s.date,
        clientName: s.client,
        quantity: String(s.receivedQty),
        orderedQuantity: String(s.orderQty),
        truckOwner: s.vehicle,
        repName: s.repName,
        repPhone: s.ownerPhone,
        invoiceDataUrl: '',
        invoiceName: '',
        invoicePhotos: [],
        createdAt: s.createdAt || s.timestamp || s.date,
        syncedInSheet: true,
      });
    }

    for (const r of records) {
      const sig = `${r.date}|${r.clientName || ''}|${Number(r.quantity) || 0}|${r.truckOwner || ''}`;
      if ((r.id && byId.has(r.id)) || bySignature.has(sig)) continue;
      combined.push({...r, syncedInSheet: false});
    }

    return combined.sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  }, [sheetCloseDays, records]);

  const truckSuggestions = useMemo(() => {
    const repNames = new Set(
      accounts.map((a) => a.name.trim()).filter(Boolean)
    );
    const saved = savedTruckOwners.map((t) => t.trim()).filter(Boolean);
    const fromRecords = mergedAdminRecords
      .map((r) => (r.truckOwner || '').trim())
      .filter((name) => Boolean(name) && !repNames.has(name));

    return Array.from(new Set([...saved, ...fromRecords]));
  }, [savedTruckOwners, mergedAdminRecords, accounts]);

  const clientSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...savedClients.map((c) => c.trim()),
          ...mergedAdminRecords.map((r) => (r.clientName || '').trim()),
        ])
      )
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'ar')),
    [savedClients, mergedAdminRecords]
  );

  const adminDayRecords = useMemo(() => {
    if (!isAdmin) return [];
    if (!adminSelectedDate) return mergedAdminRecords;
    return mergedAdminRecords.filter((r) => r.date === adminSelectedDate);
  }, [isAdmin, mergedAdminRecords, adminSelectedDate]);

  const adminDayTotalQuantity = useMemo(
    () =>
      adminDayRecords.reduce(
        (sum, r) => sum + (Number(r.quantity) || 0),
        0
      ),
    [adminDayRecords]
  );

  const handleFilesAppend = async (fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const added: ProofPhotoItem[] = [];
    for (const file of files) {
      try {
        const processed = await readProofImage(file);
        added.push({
          id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          dataUrl: processed.dataUrl,
          name: processed.name || file.name || 'invoice.jpg',
        });
      } catch (error: any) {
        onToast(
          error?.message || `تعذر قراءة الصورة: ${file.name}`,
          'error'
        );
      }
    }
    if (added.length > 0) {
      setInvoicePhotos((prev) => [...prev, ...added]);
    }
  };

  const removePhoto = (photoId: string) => {
    setInvoicePhotos((prev) => prev.filter((p) => p.id !== photoId));
  };

  const validateCurrentForm = (): boolean => {
    if (!date) {
      onToast('اختر التاريخ أولاً.', 'warning');
      return false;
    }
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل أولاً.', 'warning');
      return false;
    }
    if (!quantity.trim() || !Number.isInteger(Number(quantity)) || Number(quantity) <= 0) {
      onToast('أدخل الكمية المستلمة كرقم صحيح أكبر من صفر.', 'warning');
      return false;
    }
    if (!truckOwner.trim()) {
      onToast('اكتب اسم صاحب العربية (عربية مين).', 'warning');
      return false;
    }
    if (
      !orderedQuantity.trim() ||
      !Number.isInteger(Number(orderedQuantity)) ||
      Number(orderedQuantity) <= 0
    ) {
      onToast(
        'أدخل الكمية اللي نازلة في الأوردر كرقم صحيح أكبر من صفر (حقل إجباري للمشرف).',
        'warning',
        4500
      );
      return false;
    }
    if (invoicePhotos.length === 0) {
      onToast('يجب رفع صورة واحدة على الأقل للفاتورة قبل الحفظ والمشاركة.', 'warning', 4500);
      return false;
    }
    return true;
  };

  const shareRecordToAnyApp = async (rec: DailyClosingRecord) => {
    const text = buildOrderedShareText(
      rec.date,
      rec.clientName?.trim() || '-',
      rec.quantity,
      rec.truckOwner
    );

    const photos = getClosingPhotos(rec);
    const attachments: ShareAttachment[] = photos.map((p, idx) => ({
      dataUrl: p.dataUrl,
      filename: `تقفيل_${rec.date}_${rec.clientName?.trim() || rec.truckOwner}_${idx + 1}.jpg`,
    }));

    const payload: SharePayload = {
      title: 'تقفيل اليوم',
      text,
      attachments,
    };

    const outcome = await triggerUniversalShare(payload);
    if (outcome === 'shared') {
      onToast('تم حفظ ومشاركة تقفيل اليوم بنجاح.', 'success');
    } else if (outcome === 'fallback') {
      setShareModalPayload(payload);
    }
  };

  const handleShareAndAutoSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCurrentForm()) return;
    setBusy(true);
    try {
      const record: DailyClosingRecord = {
        id: `close_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date,
        clientName: clientName.trim(),
        quantity: quantity.trim(),
        orderedQuantity: orderedQuantity.trim(),
        truckOwner: truckOwner.trim(),
        repName: user?.name?.trim() || truckOwner.trim(),
        repPhone: user?.phone || '',
        invoiceDataUrl: invoicePhotos[0]?.dataUrl || '',
        invoiceName: invoicePhotos[0]?.name || 'invoice.jpg',
        invoicePhotos,
        createdAt: new Date().toISOString(),
      };
      onSaveRecord(record);
      const cleanTruck = truckOwner.trim();
      if (cleanTruck) {
        setSavedTruckOwners((prev) => {
          const next = [cleanTruck, ...prev.filter((t) => t !== cleanTruck)].slice(0, 25);
          try {
            localStorage.setItem(SAVED_TRUCKS_KEY, JSON.stringify(next));
          } catch {
            // Ignore quota
          }
          return next;
        });
      }
      onToast('تم حفظ تقفيل اليوم تلقائياً وجاري تجهيز المشاركة.', 'success');
      setClientName('');
      setQuantity('');
      setOrderedQuantity('');
      setTruckOwner('');
      setInvoicePhotos([]);
      await shareRecordToAnyApp(record);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <section className="bg-white dark:bg-[#161214] border-2 border-[#6b102e] dark:border-[#881337] rounded-3xl overflow-hidden shadow-md">
        {/* Visual Header Banner */}
        <div className="relative h-36 sm:h-40 bg-[#241319] overflow-hidden">
          {!bannerErr && (
            <img
              src={CLOSING_BANNER_IMG}
              alt="تقفيل اليوم ومراجعة فاتورة الحمولة"
              referrerPolicy="no-referrer"
              onError={() => setBannerErr(true)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1E0810] via-[#1E0810]/65 to-transparent flex items-end p-5 sm:p-6">
            <div className="flex items-center gap-3 text-white">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#6b102e] to-[#9b1640] border border-amber-300/40 flex items-center justify-center text-amber-300 shrink-0 shadow-md">
                <DailyClosingIcon className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold text-white">
                  تقفيل اليوم
                </h2>
                <p className="text-xs text-white/80">
                  التاريخ · اسم العميل · الكمية المستلمة · عربية مين · صور الفاتورة (إجباري)
                </p>
              </div>
            </div>
          </div>
        </div>

        <form onSubmit={handleShareAndAutoSave} className="p-5 sm:p-7 space-y-5">
          {/* 1. التاريخ + 2. اسم العميل + 3. الكمية المستلمة + 4. عربية مين */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                <span>1. اليوم / التاريخ</span>
              </span>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </label>

            <label className="space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                <span>2. اسم العميل</span>
              </span>
              <input
                type="text"
                required
                list="closingClientsList"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="مثال: محمد سعيد"
                className="w-full px-3.5 py-2.5 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
              <datalist id="closingClientsList">
                {clientSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>

            <label className="space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <span className="inline-flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                <span>3. الكمية المستلمة</span>
              </span>
              <input
                type="number"
                required
                min="1"
                step="1"
                dir="ltr"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="مثال: 6530"
                className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </label>

            <div className="space-y-1.5 text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
              <label htmlFor="dailyClosingTruckOwner" className="inline-flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                <span>4. عربية مين</span>
              </label>
              <input
                id="dailyClosingTruckOwner"
                type="text"
                required
                list="closingTruckOwnersList"
                value={truckOwner}
                onChange={(e) => setTruckOwner(e.target.value)}
                placeholder={
                  truckSuggestions.length > 0
                    ? 'اكتب اسم العربية أو اختر من الترشيحات'
                    : 'مثال: فنطاس محمود'
                }
                className="w-full px-3.5 py-2.5 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
              <datalist id="closingTruckOwnersList">
                {truckSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              {truckSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {truckSuggestions.slice(0, 12).map((name) => {
                    const selected = truckOwner.trim() === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setTruckOwner(name)}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-colors ${
                          selected
                            ? 'bg-[#6b102e] text-white border-[#6b102e]'
                            : 'bg-[#FAF8F5] dark:bg-[#1E191B] text-[#3D3631] dark:text-[#D5CCC4] border-[#DDD4CA] dark:border-[#3A3035] hover:border-[#6b102e]/50'
                        }`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 5. الكمية اللي نازلة في الأوردر (إجباري على جميع المناديب — يظهر للمشرف فقط) */}
          <div className="p-4 rounded-2xl bg-[#F7F6F8] dark:bg-[#1E191B] border-2 border-[#7D0F2E]/35 dark:border-[#881337]/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="dailyClosingOrderedQty"
                className="flex items-center gap-2 text-xs font-extrabold text-[#6b102e] dark:text-amber-200"
              >
                <ClipboardList className="w-4 h-4 text-[#6b102e] dark:text-amber-300 shrink-0" />
                <span>5. الكمية اللي نازلة في الأوردر *</span>
              </label>
              <span className="text-[11px] font-extrabold text-[#6b102e] dark:text-amber-300">
                إجباري · يظهر للمشرف فقط
              </span>
            </div>

            <div className="space-y-1.5">
              <input
                id="dailyClosingOrderedQty"
                type="number"
                required
                min="1"
                step="1"
                dir="ltr"
                value={orderedQuantity}
                onChange={(e) => setOrderedQuantity(e.target.value)}
                placeholder="أدخل كمية الأوردر الأصلية (مثال: 7000)"
                className="w-full px-3.5 py-2.5 text-sm font-bold font-mono-tabular bg-white dark:bg-[#141012] border border-[#D8CED6] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
            </div>
          </div>

          {/* 6. صور الفاتورة (إجباري، متعدد) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4] inline-flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#6b102e] dark:text-amber-400" />
                <span>6. صور الفاتورة / الإثبات *</span>
              </span>
              <span className="text-[11px] font-extrabold text-[#6b102e] dark:text-amber-400">
                إجباري قبل المشاركة
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-dashed border-[#CFC4B8] dark:border-[#3E3338] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate">
                      {invoicePhotos.length > 0
                        ? `إضافة صور أخرى (${invoicePhotos.length} صورة مرفقة)`
                        : 'اختر طريقة إرفاق صور الفاتورة'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="cursor-pointer px-3 py-2 text-xs font-extrabold bg-[#6b102e] hover:bg-[#881337] text-white rounded-xl inline-flex items-center gap-1.5 shadow-xs min-h-[38px]">
                    <Camera className="w-3.5 h-3.5" />
                    <span>التقاط صورة</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={async (e) => {
                        const files = e.target.files;
                        await handleFilesAppend(files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  <label className="cursor-pointer px-3 py-2 text-xs font-extrabold bg-[#FDF2F6] dark:bg-[#2C141E] hover:bg-[#F5E1E9] dark:hover:bg-[#3A1C28] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/25 dark:border-[#881337] rounded-xl inline-flex items-center gap-1.5 min-h-[38px]">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>من المعرض</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={async (e) => {
                        const files = e.target.files;
                        await handleFilesAppend(files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {invoicePhotos.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {invoicePhotos.map((photo, idx) => (
                    <div key={photo.id} className="relative shrink-0">
                      <img
                        src={photo.dataUrl}
                        alt={`صورة الفاتورة ${idx + 1}`}
                        onClick={() => setLightboxImg(photo.dataUrl)}
                        className="w-20 h-20 rounded-xl object-cover border border-[#DDD4CA] cursor-zoom-in"
                      />
                      <button
                        type="button"
                        onClick={() => removePhoto(photo.id)}
                        aria-label="إزالة الصورة"
                        className="absolute -top-2 -end-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Single Action Button: حفظ ومشاركة */}
          <div className="pt-1">
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3.5 px-5 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-sm min-h-[48px]"
            >
              <Share2 className="w-4 h-4" />
              <span>حفظ ومشاركة</span>
            </button>
          </div>
        </form>
      </section>

      {/* Admin Daily Closings Review by Selected Date */}
      {isAdmin && (
        <section className="bg-white dark:bg-[#161214] border-2 border-[#7D0F2E]/40 dark:border-[#881337] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EFEAE3] dark:border-[#261F23]">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#7D0F2E]/25 dark:border-[#6b102e] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                  متابعة المشرف للأوردرات المقفلة
                </h3>
                <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
                  اختر يوماً معيناً لعرض المندوب، عربية مين، الكمية المستلمة، وكمية الأوردر النازلة
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={adminSelectedDate}
                onChange={(e) => setAdminSelectedDate(e.target.value)}
                className="px-3 py-2 text-xs font-bold font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:border-[#6b102e]"
              />
              {adminSelectedDate !== getTodayDateString() && (
                <button
                  type="button"
                  onClick={() => setAdminSelectedDate(getTodayDateString())}
                  className="px-3 py-2 text-xs font-bold bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 rounded-xl whitespace-nowrap"
                >
                  اليوم
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428]">
              <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#A89E96]">
                عدد الأوردرات في اليوم المختار
              </span>
              <strong className="block text-lg font-extrabold font-mono-tabular text-[#6b102e] dark:text-amber-400 mt-0.5">
                {adminDayRecords.length}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428]">
              <span className="block text-[11px] font-bold text-[#6B625C] dark:text-[#A89E96]">
                إجمالي الكمية المستلمة
              </span>
              <strong className="block text-lg font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-0.5">
                {Number.isInteger(adminDayTotalQuantity)
                  ? adminDayTotalQuantity
                  : adminDayTotalQuantity.toFixed(2)}
              </strong>
            </div>
          </div>

          {adminDayRecords.length === 0 ? (
            <p className="text-xs text-[#6B625C] dark:text-[#A89E96] py-5 text-center">
              لا توجد عمليات تقفيل مسجلة في تاريخ {formatShareDate(adminSelectedDate)}.
            </p>
          ) : (
            <>
              {/* Mobile Vertical Cards */}
              <div className="block md:hidden space-y-3">
                {adminDayRecords.map((rec) => (
                  <div
                    key={`adm_mob_${rec.id}`}
                    className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm text-[#1E1A18] dark:text-[#F5F2F0]">
                        {rec.repName || rec.truckOwner || 'غير محدد'}
                      </span>
                      <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                        {formatShareDate(rec.date)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                      <div>
                        <span className="text-[#6B625C] dark:text-[#A89E96]">عربية: </span>
                        <strong className="text-[#1E1A18] dark:text-[#F5F2F0]">
                          {rec.truckOwner}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#6B625C] dark:text-[#A89E96]">العميل: </span>
                        <strong className="text-[#1E1A18] dark:text-[#F5F2F0]">
                          {rec.clientName || '-'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#6B625C] dark:text-[#A89E96]">الكمية المستلمة: </span>
                        <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                          {rec.quantity}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#6B625C] dark:text-[#A89E96]">نازل بالأوردر: </span>
                        <strong className="font-mono-tabular text-amber-700 dark:text-amber-300">
                          {rec.orderedQuantity || '—'}
                        </strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto border border-[#E5DDD5] dark:border-[#2C2428] rounded-xl">
                <table className="w-full text-start border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#FAF8F5] dark:bg-[#1E191B] border-b border-[#E5DDD5] dark:border-[#2C2428] text-[11px] font-bold">
                      <th className="py-2.5 px-3 text-start">التاريخ</th>
                      <th className="py-2.5 px-3 text-start">اسم المندوب</th>
                      <th className="py-2.5 px-3 text-start">اتحرك بعربية مين</th>
                      <th className="py-2.5 px-3 text-start">اسم العميل</th>
                      <th className="py-2.5 px-3 text-start">كمية الأوردر النازلة</th>
                      <th className="py-2.5 px-3 text-start">الكمية المستلمة (جاب كام)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
                    {adminDayRecords.map((rec) => (
                      <tr
                        key={`adm_${rec.id}`}
                        className="hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B]/60"
                      >
                        <td className="py-2.5 px-3 font-mono-tabular whitespace-nowrap">
                          {formatShareDate(rec.date)}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[#1E1A18] dark:text-[#F5F2F0] whitespace-nowrap">
                          {rec.repName || rec.truckOwner || 'غير محدد'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                          {rec.truckOwner}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#3D3631] dark:text-[#D5CCC4] whitespace-nowrap">
                          {rec.clientName || '-'}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular font-bold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                          {rec.orderedQuantity || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {rec.quantity}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* Saved Daily Closings History */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            سجل تقفيل اليوم المحفوظ ({records.length})
          </h3>
          <span className="text-xs text-[#6B625C] dark:text-[#A89E96]">
            مرتبة من الأحدث للأقدم
          </span>
        </div>

        {records.length === 0 ? (
          <p className="text-xs text-[#6B625C] dark:text-[#A89E96] py-6 text-center">
            لا توجد سجلات تقفيل محفوظة بعد. املأ البيانات بالأعلى واضغط حفظ ومشاركة.
          </p>
        ) : (
          <div className="divide-y divide-[#EFEAE3] dark:divide-[#261F23]">
            {records.map((rec) => {
              const photos = getClosingPhotos(rec);
              return (
                <div
                  key={rec.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 max-w-[130px]">
                      {photos.length > 0 ? (
                        photos.map((photo, idx) => (
                          <button
                            key={`${rec.id}_img_${idx}`}
                            type="button"
                            onClick={() => setLightboxImg(photo.dataUrl)}
                            className="w-12 h-12 rounded-xl overflow-hidden border border-[#DDD4CA] shrink-0"
                            title={`صورة ${idx + 1}`}
                          >
                            <img
                              src={photo.dataUrl}
                              alt={`صورة الفاتورة ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-center text-[#857A72] shrink-0">
                          <DailyClosingIcon className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-tabular font-bold text-[#6b102e] dark:text-amber-400">
                          {formatShareDate(rec.date)}
                        </span>
                        {rec.clientName && (
                          <>
                            <span className="text-[#857A72]">·</span>
                            <span className="font-bold text-[#1E1A18] dark:text-[#F5F2F0]">
                              {rec.clientName}
                            </span>
                          </>
                        )}
                        <span className="text-[#857A72]">·</span>
                        <span className="font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400">
                          {rec.quantity}
                        </span>
                        <span className="text-[#857A72]">·</span>
                        <span className="font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                          عربية {rec.truckOwner}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#7A6F67] dark:text-[#A89E96] font-mono-tabular">
                        {rec.repName ? `المندوب: ${rec.repName} · ` : ''}
                        {rec.orderedQuantity ? `نازل: ${rec.orderedQuantity} · ` : ''}
                        {photos.length > 0 ? `${photos.length} صور · ` : ''}
                        حُفظ في {formatTimestamp(rec.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => shareRecordToAnyApp(rec)}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>مشاركة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      aria-label="حذف"
                      className="p-2 text-xs text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Invoice Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
          onClick={() => setLightboxImg(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-[#161214] rounded-2xl p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImg}
              alt="الفاتورة"
              className="w-full max-h-[78vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}

      {/* Multi-App Share Modal */}
      <ShareAppModal
        payload={shareModalPayload}
        onClose={() => setShareModalPayload(null)}
        onToast={onToast}
      />
    </div>
  );
}
