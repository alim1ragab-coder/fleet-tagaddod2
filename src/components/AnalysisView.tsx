import {useRef, useState} from 'react';
import {AlertCircle, ArrowUp, MapPin, NotebookPen, Share2, Trash2, X} from 'lucide-react';
import {LabSampleResult} from '../types';
import {generateAndShareAnalysisImage} from '../utils/canvasShare';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

const SCALE_NOTES_STORAGE_KEY = 'tagaddod_analysis_scale_notes_v1';

interface ScaleNotesState {
  emptyWeight: string;
  beforeBoil: string;
  afterBoil: string;
  sedimentWeight: string;
}

const EMPTY_SCALE_NOTES: ScaleNotesState = {
  emptyWeight: '',
  beforeBoil: '',
  afterBoil: '',
  sedimentWeight: '',
};

const EASTERN_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

function toEnglishDecimalString(raw: unknown): string {
  const mapped = String(raw ?? '')
    .replace(/[٠-٩۰-۹]/g, (ch) => EASTERN_DIGIT_MAP[ch] || ch)
    .replace(/[٫،,]/g, '.')
    .replace(/[^\d.]/g, '');
  const firstDot = mapped.indexOf('.');
  if (firstDot === -1) return mapped;
  return `${mapped.slice(0, firstDot + 1)}${mapped.slice(firstDot + 1).replace(/\./g, '')}`;
}

function readSavedScaleNotes(): ScaleNotesState {
  try {
    const raw = localStorage.getItem(SCALE_NOTES_STORAGE_KEY);
    if (!raw) return EMPTY_SCALE_NOTES;
    const parsed = JSON.parse(raw);
    return {
      emptyWeight:
        typeof parsed?.emptyWeight === 'string'
          ? toEnglishDecimalString(parsed.emptyWeight)
          : '',
      beforeBoil:
        typeof parsed?.beforeBoil === 'string'
          ? toEnglishDecimalString(parsed.beforeBoil)
          : '',
      afterBoil:
        typeof parsed?.afterBoil === 'string'
          ? toEnglishDecimalString(parsed.afterBoil)
          : '',
      sedimentWeight:
        typeof parsed?.sedimentWeight === 'string'
          ? toEnglishDecimalString(parsed.sedimentWeight)
          : '',
    };
  } catch {
    return EMPTY_SCALE_NOTES;
  }
}

function persistScaleNotes(notes: ScaleNotesState): void {
  try {
    localStorage.setItem(SCALE_NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage errors
  }
}

interface AnalysisViewProps {
  repName: string;
  savedClients?: string[];
  hasSavedClientLocation: (clientName: string) => boolean;
  onRegisterClientLocation: (clientName: string) => Promise<boolean>;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

const DEFAULT_VEHICLE_TYPES = [
  'فنطاس 7 طن',
  'فنطاس 20 طن',
  'فنطاس 35 طن',
  'فنطاس 50 طن',
  'جامبو 6 مكعبات',
  'جامبو',
  'دبابه',
];

const cleanFloat = (v: number) => Math.round((Number(v || 0) + Number.EPSILON) * 1e9) / 1e9;

export function AnalysisView({
  repName,
  hasSavedClientLocation,
  onRegisterClientLocation,
  onToast,
}: AnalysisViewProps) {
  const [clientName, setClientName] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [acidInputMode, setAcidInputMode] = useState<'syringe' | 'percent'>('syringe');
  const [acids, setAcids] = useState('');
  const [emptyWeight, setEmptyWeight] = useState('');
  const [beforeBoil, setBeforeBoil] = useState('');
  const [afterBoil, setAfterBoil] = useState('');
  const [sedimentWeight, setSedimentWeight] = useState('');

  const [calculatedResult, setCalculatedResult] = useState<LabSampleResult | null>(null);
  const [validationError, setValidationError] = useState('');
  const [shareBusy, setShareBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [gpsWarning, setGpsWarning] = useState('');

  const [scaleNotes, setScaleNotes] = useState<ScaleNotesState>(readSavedScaleNotes);
  const [confirmClearNotesOpen, setConfirmClearNotesOpen] = useState(false);
  const weightsPanelRef = useRef<HTMLDivElement | null>(null);

  const updateScaleNote = (field: keyof ScaleNotesState, value: string) => {
    const normalized = toEnglishDecimalString(value);
    setScaleNotes((prev) => {
      const next = {...prev, [field]: normalized};
      persistScaleNotes(next);
      return next;
    });
  };

  const hasAnyScaleNote =
    scaleNotes.emptyWeight.trim() !== '' ||
    scaleNotes.beforeBoil.trim() !== '' ||
    scaleNotes.afterBoil.trim() !== '' ||
    scaleNotes.sedimentWeight.trim() !== '';

  const handleTransferNotesToAnalysis = () => {
    if (!hasAnyScaleNote) {
      onToast('النوتة فارغة، أدخل أرقام الميزان أولًا.', 'warning');
      return;
    }
    setEmptyWeight(toEnglishDecimalString(scaleNotes.emptyWeight));
    setBeforeBoil(toEnglishDecimalString(scaleNotes.beforeBoil));
    setAfterBoil(toEnglishDecimalString(scaleNotes.afterBoil));
    setSedimentWeight(toEnglishDecimalString(scaleNotes.sedimentWeight));
    setCalculatedResult(null);
    setValidationError('');
    onToast('تم نقل الأرقام إلى خانات التحليل فقط دون حساب.', 'success');
    weightsPanelRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
  };

  const handleConfirmClearScaleNotes = () => {
    setScaleNotes(EMPTY_SCALE_NOTES);
    persistScaleNotes(EMPTY_SCALE_NOTES);
    setConfirmClearNotesOpen(false);
    onToast('تم تفريغ حقول نوتة الميزان.', 'success');
  };

  const toNum = (raw: string) => {
    const v = Number(toEnglishDecimalString(raw));
    return Number.isFinite(v) ? v : 0;
  };

  const validateLabInputs = (): string => {
    if (!vehicleType.trim()) {
      return 'من فضلك اختر أو اكتب نوع العربية أولًا (حقل إجباري).';
    }
    const acidsRaw = acids.trim();
    const emptyRaw = emptyWeight.trim();
    const beforeRaw = beforeBoil.trim();
    const afterRaw = afterBoil.trim();
    const sedimentRaw = sedimentWeight.trim();

    if (!acidsRaw) {
      return acidInputMode === 'syringe'
        ? 'من فضلك أدخل قراءة الأحماض بالسرنجة أولًا (حقل إجباري).'
        : 'من فضلك أدخل نسبة الأحماض أولًا (حقل إجباري).';
    }
    if (!Number.isFinite(Number(acidsRaw))) {
      return 'من فضلك أدخل رقمًا صحيحًا في خانة الأحماض.';
    }

    const acidsVal = toNum(acids);
    const effectiveAcidPct = acidInputMode === 'syringe' ? cleanFloat(acidsVal / 2) : acidsVal;
    const emptyVal = toNum(emptyWeight);
    const beforeVal = toNum(beforeBoil);
    const afterVal = toNum(afterBoil);
    const sedimentVal = toNum(sedimentWeight);

    if ([acidsVal, emptyVal, beforeVal, afterVal, sedimentVal].some((v) => v < 0)) {
      return 'لا يمكن إدخال قيم سالبة في الأوزان أو الأحماض.';
    }
    if (effectiveAcidPct > 100) {
      return 'نسبة الأحماض غير منطقية (يجب أن تكون بين 0% و 100%).';
    }
    if (!emptyRaw || !beforeRaw) {
      return 'من فضلك أدخل وزن البيكر فارغ ووزن البيكر مليان أولًا.';
    }
    if (beforeVal <= emptyVal) {
      return 'خطأ في الأوزان: وزن البيكر مليان يجب أن يكون أكبر من وزن البيكر فارغ.';
    }
    if (afterRaw && afterVal > beforeVal) {
      return 'خطأ في الأوزان: وزن البيكر بعد الغليان لا يمكن أن يكون أكبر من وزنه قبل الغليان.';
    }
    if (afterRaw && afterVal < emptyVal) {
      return 'خطأ في الأوزان: وزن البيكر بعد الغليان أقل من وزن البيكر فارغ.';
    }
    if (sedimentRaw && sedimentVal < emptyVal) {
      return 'خطأ في الأوزان: وزن الرواسب في البيكر أقل من وزن البيكر فارغ.';
    }
    if (sedimentRaw && sedimentVal > beforeVal) {
      return 'خطأ في الأوزان: وزن الرواسب في البيكر أكبر من وزن البيكر مليان.';
    }
    if (sedimentRaw && afterRaw && sedimentVal > afterVal) {
      return 'خطأ في الأوزان: وزن الرواسب في البيكر أكبر من وزن البيكر بعد الغليان.';
    }
    return '';
  };

  const computeAnalysis = (): LabSampleResult => {
    const resolvedClient = clientName.trim() || 'عميل بدون اسم';
    const acidsInput = toNum(acids);
    const emptyVal = toNum(emptyWeight);
    const beforeVal = toNum(beforeBoil);
    const afterVal = toNum(afterBoil);
    const sedimentVal = toNum(sedimentWeight);

    const sampleDenom = cleanFloat(beforeVal - emptyVal);
    const waterDiff = cleanFloat(beforeVal - afterVal);
    const sedimentDiff = cleanFloat(sedimentVal - emptyVal);

    const waterPct =
      sampleDenom !== 0 ? Math.max(0, cleanFloat((waterDiff / sampleDenom) * 100)) : 0;
    const sedimentPct =
      sampleDenom !== 0 ? Math.max(0, cleanFloat((sedimentDiff / sampleDenom) * 100)) : 0;
    const acidPct =
      acidInputMode === 'syringe'
        ? Math.max(0, cleanFloat(acidsInput / 2))
        : Math.max(0, cleanFloat(acidsInput));

    const acidPenalty = acidPct > 3 ? cleanFloat((acidPct - 3) * 10) : 0;
    const wsSum = cleanFloat(waterPct + sedimentPct);
    const wsPenalty = wsSum > 2 ? cleanFloat((wsSum - 2) * 10) : 0;
    const deductionPerTon = Math.round(cleanFloat(acidPenalty + wsPenalty));

    return {
      clientName: resolvedClient,
      vehicleType: vehicleType.trim(),
      emptyWeight: emptyVal,
      beforeBoil: beforeVal,
      afterBoil: afterVal,
      sedimentWeight: sedimentVal,
      waterPct,
      sedimentPct,
      acidPct,
      deductionPerTon,
    };
  };

  const result = calculatedResult;

  const handleCalculate = () => {
    const err = validateLabInputs();
    if (err) {
      setCalculatedResult(null);
      setValidationError(err);
      onToast(err, 'error', 5000);
      return;
    }
    recordFieldSuggestion('analysis:vehicleType', vehicleType.trim());
    setValidationError('');
    setCalculatedResult(computeAnalysis());
    onToast('تم حساب نتائج التحليل.', 'success');
  };

  const handleShare = async () => {
    const err = validateLabInputs();
    if (err) {
      setCalculatedResult(null);
      setValidationError(err);
      onToast(err, 'error', 5000);
      return;
    }
    if (!calculatedResult) {
      onToast('اضغط «احسب التحليل» أولًا قبل المشاركة.', 'warning');
      return;
    }
    setShareBusy(true);
    try {
      const outcome = await generateAndShareAnalysisImage(
        calculatedResult,
        clientName.trim().length > 0,
        repName
      );
      onToast(
        outcome === 'shared'
          ? 'تمت مشاركة صورة التحليل بنجاح.'
          : 'تم حفظ صورة التحليل على الجهاز.',
        'success'
      );
    } catch (error: any) {
      onToast(error?.message || 'تعذر تجهيز صورة التحليل.', 'error', 6000);
    } finally {
      setShareBusy(false);
    }
  };

  const handleSaveClientLocation = async () => {
    const trimmed = clientName.trim();
    if (!calculatedResult) {
      onToast('احسب التحليل أولًا.', 'warning');
      return;
    }
    if (!trimmed) {
      onToast('اكتب اسم العميل أولًا.', 'warning');
      return;
    }
    if (hasSavedClientLocation(trimmed)) {
      onToast('هذا العميل مسجل بالفعل في دليل المواقع.', 'warning');
      return;
    }
    setLocBusy(true);
    setGpsWarning('');
    try {
      await onRegisterClientLocation(trimmed);
    } catch (error: any) {
      const msg =
        error?.message ||
        'افتح إعدادات الموقع الجغرافي (GPS) من شريط الإشعارات أو فعّل أذونات الموقع للتطبيق.';
      setGpsWarning(msg);
      onToast(msg, 'warning', 7000);
    } finally {
      setLocBusy(false);
    }
  };

  const handleClear = () => {
    setClientName('');
    setVehicleType('');
    setAcidInputMode('syringe');
    setAcids('');
    setEmptyWeight('');
    setBeforeBoil('');
    setAfterBoil('');
    setSedimentWeight('');
    setCalculatedResult(null);
    setValidationError('');
    onToast('تم تفريغ حقول التحليل.', 'success');
  };

  const showSaveLocationPrompt =
    Boolean(calculatedResult) &&
    Boolean(clientName.trim()) &&
    !hasSavedClientLocation(clientName.trim());

  return (
    <div className="max-w-[560px] mx-auto space-y-5">
      <section className="bg-[#ECEAEF] dark:bg-[#191417] border-[1.5px] border-[#7D0F2E] dark:border-[#9B1D42] rounded-[26px] p-5 sm:p-7 shadow-md space-y-4">
      {/* Header Title + Subtle Divider */}
      <div className="text-center pb-1">
        <h2 className="text-2xl font-extrabold text-[#7D0F2E] dark:text-amber-400">
          تحليل عينة
        </h2>
        <div className="mx-auto w-3/4 h-px bg-[#DFC7CF] dark:bg-[#3D252D] mt-2.5" />
      </div>

      {/* Stacked Top Fields: اسم العميل + الأحماض (%) */}
      <div className="space-y-3">
        <div className="block space-y-1.5 text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#E5DDD5]">
          <label htmlFor="analysisClientInput" className="block">
            اسم العميل
          </label>
          <input
            id="analysisClientInput"
            type="text"
            autoComplete="off"
            value={clientName}
            onChange={(e) => {
              setClientName(e.target.value);
              setCalculatedResult(null);
            }}
            placeholder="اسم العميل"
            className="w-full px-4 py-3 text-sm font-semibold text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#7E767A] bg-white dark:bg-[#110D0F] border border-[#E5E1E6] dark:border-[#30262A] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#7D0F2E]/25"
          />
        </div>

        <div className="block space-y-1.5 text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#E5DDD5]">
          <label htmlFor="analysisVehicleInput" className="block">
            نوع العربية <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <SmartSuggestionInput
            id="analysisVehicleInput"
            fieldKey="analysis:vehicleType"
            value={vehicleType}
            onChangeValue={(v) => {
              setVehicleType(v);
              setCalculatedResult(null);
              setValidationError('');
            }}
            suggestions={DEFAULT_VEHICLE_TYPES}
            suggestionLabel="نوع العربية"
            placeholder="اختر نوع العربية أو اكتب نوعًا جديدًا"
            className="w-full px-4 py-3 pe-10 text-sm font-semibold text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#7E767A] bg-white dark:bg-[#110D0F] border border-[#E5E1E6] dark:border-[#30262A] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#7D0F2E]/25"
          />
        </div>

        <div className="block space-y-1.5 text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#E5DDD5]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="analysisAcidsInput" className="block">
              الأحماض ({acidInputMode === 'syringe' ? 'بالسرنجة' : 'نسبة مئوية %'}){' '}
              <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <div
              role="group"
              aria-label="طريقة إدخال الأحماض"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#E2D9DE] dark:bg-[#231B1F] border border-[#D4C5CD] dark:border-[#3A2B32]"
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setAcidInputMode('syringe');
                  setCalculatedResult(null);
                  setValidationError('');
                }}
                className={`px-3 py-1 rounded-lg text-[11px] sm:text-xs font-extrabold transition-colors ${
                  acidInputMode === 'syringe'
                    ? 'bg-[#7D0F2E] text-white shadow-xs'
                    : 'text-[#3D3631] dark:text-[#C5BBB4] hover:text-[#1E1A18] dark:hover:text-white'
                }`}
              >
                بالسرنجة
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setAcidInputMode('percent');
                  setCalculatedResult(null);
                  setValidationError('');
                }}
                className={`px-3 py-1 rounded-lg text-[11px] sm:text-xs font-extrabold transition-colors ${
                  acidInputMode === 'percent'
                    ? 'bg-[#7D0F2E] text-white shadow-xs'
                    : 'text-[#3D3631] dark:text-[#C5BBB4] hover:text-[#1E1A18] dark:hover:text-white'
                }`}
              >
                نسبة مئوية %
              </button>
            </div>
          </div>
          <input
            id="analysisAcidsInput"
            type="text"
            inputMode="decimal"
            lang="en"
            required
            dir="ltr"
            value={acids}
            onChange={(e) => {
              setAcids(toEnglishDecimalString(e.target.value));
              setCalculatedResult(null);
              setValidationError('');
            }}
            placeholder={acidInputMode === 'syringe' ? 'مثال: 5 سم على السرنجة' : 'مثال: 5'}
            className="w-full px-4 py-3 text-sm font-extrabold font-mono-tabular text-left text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#7E767A] dark:placeholder:text-[#8E8387] bg-white dark:bg-[#110D0F] border border-[#E5E1E6] dark:border-[#30262A] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#7D0F2E]/25"
          />
          <p className="text-[11px] sm:text-xs font-bold text-[#5E554F] dark:text-[#B9ADA6]">
            {acids.trim() !== '' && Number.isFinite(Number(acids)) && Number(acids) >= 0 ? (
              <>
                نتيجة الأحماض المحسوبة:{' '}
                <span
                  dir="ltr"
                  lang="en"
                  className="font-mono-tabular text-[#7D0F2E] dark:text-amber-400"
                >
                  {(acidInputMode === 'syringe' ? toNum(acids) / 2 : toNum(acids)).toFixed(2)}%
                </span>
                {acidInputMode === 'syringe' ? ' (قراءة السرنجة ÷ 2)' : ''}
              </>
            ) : acidInputMode === 'syringe' ? (
              'تُحسب نسبة الأحماض بقسمة رقم السرنجة على 2 (مثال: 5 سم على السرنجة ← 2.50%).'
            ) : (
              'أدخل النسبة المئوية للأحماض مباشرة (مثال: 5 ← 5.00%).'
            )}
          </p>
        </div>
      </div>

      {/* 2x2 Beaker Weights Panel */}
      <div
        ref={weightsPanelRef}
        className="bg-[#E2D9DE] dark:bg-[#231B1F] rounded-2xl p-3 sm:p-3.5"
      >
        <div className="grid grid-cols-2 gap-3">
          {[
            {label: 'وزن البيكر فارغ', val: emptyWeight, setter: setEmptyWeight},
            {label: 'وزن البيكر مليان', val: beforeBoil, setter: setBeforeBoil},
            {label: 'وزن البيكر بعد الغليان', val: afterBoil, setter: setAfterBoil},
            {label: 'وزن الرواسب في البيكر', val: sedimentWeight, setter: setSedimentWeight},
          ].map((field) => (
            <label
              key={field.label}
              className="bg-[#F7F6F8] dark:bg-[#161214] rounded-2xl p-3 sm:p-3.5 flex flex-col items-center justify-between gap-2.5 text-center"
            >
              <span className="text-xs sm:text-[13px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug">
                {field.label}
              </span>
              <input
                type="text"
                inputMode="decimal"
                lang="en"
                dir="ltr"
                value={field.val}
                onChange={(e) => {
                  field.setter(toEnglishDecimalString(e.target.value));
                  setCalculatedResult(null);
                  setValidationError('');
                }}
                placeholder="0"
                className="w-full py-2 px-3 text-center text-sm sm:text-base font-extrabold font-mono-tabular text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#2D272A] dark:placeholder:text-[#8E8387] bg-white dark:bg-[#1E191B] border border-[#DED9DF] dark:border-[#342A2E] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#7D0F2E]/25"
              />
            </label>
          ))}
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="p-3 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Centered Calculate Button */}
      <div className="flex justify-center pt-0.5">
        <button
          type="button"
          onClick={handleCalculate}
          className="px-10 py-2.5 text-sm sm:text-base font-extrabold text-white bg-[#7D0F2E] hover:bg-[#640B24] rounded-2xl shadow-sm transition-colors"
        >
          احسب التحليل
        </button>
      </div>

      {/* 3-Column Results Panel */}
      <div className="bg-[#E2D9DE] dark:bg-[#231B1F] rounded-2xl p-3 grid grid-cols-3 gap-2.5 text-center">
        <div className="bg-[#F7F6F8] dark:bg-[#161214] rounded-2xl py-3 px-2">
          <span className="block text-[11px] sm:text-xs font-bold text-[#3D3631] dark:text-[#C5BBB4] mb-1">
            نسبة المياه
          </span>
          <b
            dir="ltr"
            lang="en"
            className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#7D0F2E] dark:text-amber-400"
          >
            {result ? `${result.waterPct.toFixed(2)}%` : '0.00%'}
          </b>
        </div>
        <div className="bg-[#F7F6F8] dark:bg-[#161214] rounded-2xl py-3 px-2">
          <span className="block text-[11px] sm:text-xs font-bold text-[#3D3631] dark:text-[#C5BBB4] mb-1">
            نسبة الرواسب
          </span>
          <b
            dir="ltr"
            lang="en"
            className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#7D0F2E] dark:text-amber-400"
          >
            {result ? `${result.sedimentPct.toFixed(2)}%` : '0.00%'}
          </b>
        </div>
        <div className="bg-[#F7F6F8] dark:bg-[#161214] rounded-2xl py-3 px-2">
          <span className="block text-[11px] sm:text-xs font-bold text-[#3D3631] dark:text-[#C5BBB4] mb-1">
            نسبة الأحماض
          </span>
          <b
            dir="ltr"
            lang="en"
            className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#7D0F2E] dark:text-amber-400"
          >
            {result ? `${result.acidPct.toFixed(2)}%` : '0.00%'}
          </b>
        </div>
      </div>

      {/* Centered Burgundy Deduction Card */}
      <div className="flex justify-center">
        <div className="bg-[#7D0F2E] text-white rounded-2xl px-8 py-3.5 min-w-[220px] text-center shadow-md space-y-1">
          <span className="block text-xs font-bold text-white/95">
            الخصم بالطن (كجم/طن)
          </span>
          <b
            dir="ltr"
            lang="en"
            className="block text-2xl sm:text-3xl font-extrabold font-mono-tabular"
          >
            {result ? result.deductionPerTon : 0}
          </b>
        </div>
      </div>

      {/* Save Client Location Prompt (Green Centered Button) */}
      {showSaveLocationPrompt && (
        <div className="p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-700/70 space-y-3 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <span className="text-xs sm:text-sm font-extrabold text-emerald-950 dark:text-emerald-200 inline-flex items-center justify-center gap-1.5">
              <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>العميل غير مسجل في دليل المواقع. سجّل موقعه الآن؟</span>
            </span>
            <button
              type="button"
              disabled={locBusy}
              onClick={handleSaveClientLocation}
              className="px-6 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-2xl shadow-xs inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{locBusy ? 'جاري الحفظ...' : 'تسجيل موقع العميل'}</span>
            </button>
          </div>
          {gpsWarning && (
            <p className="text-[11px] font-bold text-[#7D0F2E] dark:text-amber-300 bg-white/80 dark:bg-[#191417] px-3 py-2 rounded-xl border border-[#7D0F2E]/30">
              {gpsWarning}
            </p>
          )}
        </div>
      )}

      {/* Signature */}
      <p
        className="text-center text-[11px] font-bold text-[#4A433E] dark:text-[#A89E96]"
        dir="ltr"
      >
        Programmed by .Ali Ragab - TAGADDOD
      </p>

      {/* Bottom Action Buttons Row */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          disabled={shareBusy}
          onClick={handleShare}
          className="px-7 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-[#7D0F2E] hover:bg-[#640B24] disabled:opacity-50 rounded-2xl inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
        >
          <Share2 className="w-4 h-4" />
          <span>{shareBusy ? 'جاري تجهيز الصورة...' : 'مشاركة صورة التحليل'}</span>
        </button>

        <button
          type="button"
          onClick={handleClear}
          className="px-6 py-2.5 text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] bg-[#F6F5F8] dark:bg-[#261F23] hover:bg-[#EAE8EE] dark:hover:bg-[#32292E] border border-[#DEDAE0] dark:border-[#3A3035] rounded-2xl transition-colors"
        >
          تفريغ الحقول
        </button>
      </div>

      {/* Footer Rule Note */}
      <p className="text-center text-[11px] text-[#5E554F] dark:text-[#A89E96] leading-relaxed pt-1">
        السماح للأحماض 3%، والسماح للمياه والرواسب معًا 2%. كل زيادة 1% تُحسب 10 كجم لكل طن.
      </p>
      </section>

      {/* Scale Weights Scratchpad Note (Auto-saved in localStorage) */}
      <section className="bg-[#ECEAEF] dark:bg-[#191417] border-[1.5px] border-[#7D0F2E] dark:border-[#9B1D42] rounded-[26px] p-5 sm:p-7 shadow-md space-y-4">
        <div className="text-center space-y-1">
          <h3 className="text-lg sm:text-xl font-extrabold text-[#7D0F2E] dark:text-amber-400 inline-flex items-center justify-center gap-2">
            <NotebookPen className="w-5 h-5 shrink-0" />
            <span>نوتة وزنات الميزان</span>
          </h3>
          <p className="text-[11px] sm:text-xs font-bold text-[#5E554F] dark:text-[#B9ADA6]">
            تُحفظ الأرقام تلقائياً لحظة كتابتها حتى بعد إغلاق التطبيق أو تحديث الصفحة.
          </p>
          <div className="mx-auto w-3/4 h-px bg-[#DFC7CF] dark:bg-[#3D252D] mt-2" />
        </div>

        <div className="bg-[#E2D9DE] dark:bg-[#231B1F] rounded-2xl p-3 sm:p-3.5">
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                {key: 'emptyWeight', label: 'الوزن فارغ'},
                {key: 'beforeBoil', label: 'الوزن مليان'},
                {key: 'afterBoil', label: 'الوزن بعد الغليان'},
                {key: 'sedimentWeight', label: 'وزن الرواسب'},
              ] as const
            ).map((field) => (
              <label
                key={field.key}
                className="bg-[#F7F6F8] dark:bg-[#161214] rounded-2xl p-3 sm:p-3.5 flex flex-col items-center justify-between gap-2.5 text-center"
              >
                <span className="text-xs sm:text-[13px] font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-snug">
                  {field.label}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  lang="en"
                  dir="ltr"
                  value={scaleNotes[field.key]}
                  onChange={(e) => updateScaleNote(field.key, e.target.value)}
                  placeholder="0"
                  className="w-full py-2 px-3 text-center text-sm sm:text-base font-extrabold font-mono-tabular text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#2D272A] dark:placeholder:text-[#8E8387] bg-white dark:bg-[#1E191B] border border-[#DED9DF] dark:border-[#342A2E] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#7D0F2E]/25"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleTransferNotesToAnalysis}
            className="px-6 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-[#7D0F2E] hover:bg-[#640B24] rounded-2xl inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
          >
            <ArrowUp className="w-4 h-4 shrink-0" />
            <span>نقل إلى خانات التحليل</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmClearNotesOpen(true)}
            className="px-6 py-2.5 text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] bg-[#F6F5F8] dark:bg-[#261F23] hover:bg-[#EAE8EE] dark:hover:bg-[#32292E] border border-[#DEDAE0] dark:border-[#3A3035] rounded-2xl inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4 text-[#7D0F2E] dark:text-amber-400 shrink-0" />
            <span>تفريغ الحقول</span>
          </button>
        </div>
      </section>

      {confirmClearNotesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clearScaleNotesTitle"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setConfirmClearNotesOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[24px] bg-[#ECEAEF] dark:bg-[#191417] border-2 border-[#7D0F2E] dark:border-[#9B1D42] p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h4
                id="clearScaleNotesTitle"
                className="text-base sm:text-lg font-extrabold text-[#7D0F2E] dark:text-amber-400"
              >
                تأكيد تفريغ الحقول
              </h4>
              <button
                type="button"
                onClick={() => setConfirmClearNotesOpen(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-xl bg-white/80 dark:bg-[#261F23] text-[#1E1A18] dark:text-[#F5F2F0] flex items-center justify-center border border-[#DEDAE0] dark:border-[#3A3035]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#E5DDD5] leading-relaxed">
              هل أنت متأكد من مسح جميع الأرقام المسجلة في نوتة وزنات الميزان؟
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmClearNotesOpen(false)}
                className="px-4 py-2 text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] bg-[#F6F5F8] dark:bg-[#261F23] hover:bg-[#EAE8EE] dark:hover:bg-[#32292E] border border-[#DEDAE0] dark:border-[#3A3035] rounded-xl transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmClearScaleNotes}
                className="px-4 py-2 text-xs sm:text-sm font-extrabold text-white bg-[#7D0F2E] hover:bg-[#640B24] rounded-xl shadow-xs transition-colors"
              >
                نعم، تفريغ الحقول
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
