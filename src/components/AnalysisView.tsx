import {useEffect, useRef, useState} from 'react';
import {AlertCircle, MapPin, Plus, RotateCcw, Share2, X} from 'lucide-react';
import {LabSampleResult} from '../types';
import {normalizeArabicText} from '../utils/arabicNormalize';
import {generateAndShareAnalysisImage} from '../utils/canvasShare';
import {rankFieldSuggestions, recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

const ANALYSIS_DRAFT_STORAGE_KEY = 'tagaddod_analysis_draft_v1';

interface AnalysisDraftState {
  clientName: string;
  vehicleType: string;
  acids: string;
  emptyWeight: string;
  beforeBoil: string;
  afterBoil: string;
  sedimentWeight: string;
}

const EMPTY_ANALYSIS_DRAFT: AnalysisDraftState = {
  clientName: '',
  vehicleType: '',
  acids: '',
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

function normalizeNumericInput(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[٠-٩۰-۹]/g, (ch) => EASTERN_DIGIT_MAP[ch] || ch)
    .replace(/[٫،,]/g, '.')
    .replace(/−/g, '-');
}

const VALID_UNSIGNED_DECIMAL_RE = /^\d+(?:\.\d+)?$/;

function validateNumericText(
  raw: string,
  fieldLabel: string,
  required: boolean
): string {
  const trimmed = normalizeNumericInput(raw).trim();
  if (!trimmed) {
    return required ? `من فضلك أدخل «${fieldLabel}» أولًا.` : '';
  }
  if (trimmed.includes('-')) {
    return `الأرقام السالبة غير مسموح بها في «${fieldLabel}».`;
  }
  if (/[^0-9.]/.test(trimmed)) {
    return `يُرجى إدخال أرقام فقط في «${fieldLabel}» بدون حروف أو رموز.`;
  }
  if (!VALID_UNSIGNED_DECIMAL_RE.test(trimmed)) {
    return `صيغة الرقم غير صحيحة في «${fieldLabel}».`;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return `تأكد من القيمة المدخلة في «${fieldLabel}».`;
  }
  return '';
}

function readSavedAnalysisDraft(): AnalysisDraftState {
  try {
    const raw = localStorage.getItem(ANALYSIS_DRAFT_STORAGE_KEY);
    if (!raw) return EMPTY_ANALYSIS_DRAFT;
    const parsed = JSON.parse(raw);
    return {
      clientName: typeof parsed?.clientName === 'string' ? parsed.clientName : '',
      vehicleType: typeof parsed?.vehicleType === 'string' ? parsed.vehicleType : '',
      acids: typeof parsed?.acids === 'string' ? normalizeNumericInput(parsed.acids) : '',
      emptyWeight:
        typeof parsed?.emptyWeight === 'string'
          ? normalizeNumericInput(parsed.emptyWeight)
          : '',
      beforeBoil:
        typeof parsed?.beforeBoil === 'string'
          ? normalizeNumericInput(parsed.beforeBoil)
          : '',
      afterBoil:
        typeof parsed?.afterBoil === 'string'
          ? normalizeNumericInput(parsed.afterBoil)
          : '',
      sedimentWeight:
        typeof parsed?.sedimentWeight === 'string'
          ? normalizeNumericInput(parsed.sedimentWeight)
          : '',
    };
  } catch {
    return EMPTY_ANALYSIS_DRAFT;
  }
}

function persistAnalysisDraft(draft: AnalysisDraftState): void {
  try {
    localStorage.setItem(ANALYSIS_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage errors
  }
}

interface AnalysisViewProps {
  repName: string;
  savedClients?: string[];
  onAddClient?: (clientName: string) => void;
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
  savedClients = [],
  onAddClient,
  hasSavedClientLocation,
  onRegisterClientLocation,
  onToast,
}: AnalysisViewProps) {
  const [draft, setDraft] = useState<AnalysisDraftState>(readSavedAnalysisDraft);
  const {clientName, vehicleType, acids, emptyWeight, beforeBoil, afterBoil, sedimentWeight} =
    draft;

  const [calculatedResult, setCalculatedResult] = useState<LabSampleResult | null>(null);
  const [validationError, setValidationError] = useState('');
  const [shareBusy, setShareBusy] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [missingLocationClient, setMissingLocationClient] = useState('');
  const [addingNewClient, setAddingNewClient] = useState(false);
  const [newClientDraft, setNewClientDraft] = useState('');
  const bgRegisteringClientsRef = useRef<Set<string>>(new Set());

  const handleSaveNewClient = () => {
    const clean = newClientDraft.replace(/\s+/g, ' ').trim();
    if (!clean) {
      onToast('اكتب اسم العميل الجديد أولًا.', 'warning');
      return;
    }
    const norm = normalizeArabicText(clean);
    const localAnalysisClients = rankFieldSuggestions('analysis:client', savedClients).map(
      (item) => item.label
    );
    const existing = localAnalysisClients.find((c) => normalizeArabicText(c) === norm);
    const finalName = existing || clean;
    if (!existing) {
      recordFieldSuggestion('analysis:client', clean);
      onAddClient?.(clean);
      onToast(`تمت إضافة «${clean}» لقائمة عملاء التحليل.`, 'success');
    } else {
      onToast(`العميل «${existing}» موجود بالفعل، تم اختياره.`, 'info');
    }
    updateDraftField('clientName', finalName);
    setNewClientDraft('');
    setAddingNewClient(false);
  };

  useEffect(() => {
    if (!missingLocationClient) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [missingLocationClient]);

  const fieldErrors: Partial<Record<'acids' | 'emptyWeight' | 'beforeBoil' | 'afterBoil' | 'sedimentWeight', string>> = {
    acids: acids.trim() ? validateNumericText(acids, 'الأحماض (%)', true) : '',
    emptyWeight: emptyWeight.trim()
      ? validateNumericText(emptyWeight, 'وزن البيكر فارغ', true)
      : '',
    beforeBoil: beforeBoil.trim()
      ? validateNumericText(beforeBoil, 'وزن البيكر مليان', true)
      : '',
    afterBoil: afterBoil.trim()
      ? validateNumericText(afterBoil, 'وزن البيكر بعد الغليان', false)
      : '',
    sedimentWeight: sedimentWeight.trim()
      ? validateNumericText(sedimentWeight, 'وزن الرواسب في البيكر', false)
      : '',
  };
  const hasLiveFieldErrors = Object.values(fieldErrors).some(Boolean);

  const updateDraftField = (
    field: keyof AnalysisDraftState,
    rawValue: string,
    isNumeric = false
  ) => {
    const value = isNumeric ? normalizeNumericInput(rawValue) : rawValue;
    setDraft((prev) => {
      const next = {...prev, [field]: value};
      persistAnalysisDraft(next);
      return next;
    });
    setCalculatedResult(null);
    setValidationError('');
  };

  const toNum = (raw: string) => {
    const trimmed = normalizeNumericInput(raw).trim();
    if (!trimmed) return 0;
    if (!VALID_UNSIGNED_DECIMAL_RE.test(trimmed)) return NaN;
    const v = Number(trimmed);
    return Number.isFinite(v) ? v : NaN;
  };

  const validateLabInputs = (): string => {
    if (!vehicleType.trim()) {
      return 'من فضلك اختر أو اكتب نوع العربية أولًا (حقل إجباري).';
    }

    const acidsErr = validateNumericText(acids, 'الأحماض (%)', true);
    if (acidsErr) return acidsErr;

    const emptyErr = validateNumericText(emptyWeight, 'وزن البيكر فارغ', true);
    if (emptyErr) return emptyErr;

    const beforeErr = validateNumericText(beforeBoil, 'وزن البيكر مليان', true);
    if (beforeErr) return beforeErr;

    const afterErr = validateNumericText(afterBoil, 'وزن البيكر بعد الغليان', false);
    if (afterErr) return afterErr;

    const sedimentErr = validateNumericText(sedimentWeight, 'وزن الرواسب في البيكر', false);
    if (sedimentErr) return sedimentErr;

    const afterRaw = afterBoil.trim();
    const sedimentRaw = sedimentWeight.trim();

    const acidsVal = toNum(acids);
    const emptyVal = toNum(emptyWeight);
    const beforeVal = toNum(beforeBoil);
    const afterVal = afterRaw ? toNum(afterBoil) : 0;
    const sedimentVal = sedimentRaw ? toNum(sedimentWeight) : 0;

    if (
      [acidsVal, emptyVal, beforeVal, afterVal, sedimentVal].some(
        (v) => !Number.isFinite(v) || v < 0
      )
    ) {
      return 'تأكد من الأرقام المدخلة — لا يمكن إدخال قيم سالبة أو غير رقمية.';
    }
    if (acidsVal > 100) {
      return 'نسبة الأحماض غير منطقية (يجب أن تكون بين 0% و 100%). تأكد من الأرقام.';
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

  const validateComputedResult = (res: LabSampleResult): string => {
    if (
      !Number.isFinite(res.waterPct) ||
      res.waterPct < 0 ||
      res.waterPct > 100
    ) {
      return 'نسبة المياه المحسوبة غير منطقية (خارج 0% إلى 100%) — تأكد من الأوزان المدخلة.';
    }
    if (
      !Number.isFinite(res.sedimentPct) ||
      res.sedimentPct < 0 ||
      res.sedimentPct > 100
    ) {
      return 'نسبة الرواسب المحسوبة غير منطقية (خارج 0% إلى 100%) — تأكد من الأوزان المدخلة.';
    }
    if (cleanFloat(res.waterPct + res.sedimentPct) > 100) {
      return 'مجموع نسبة المياه والرواسب تعدّى 100% — تأكد من الأوزان المدخلة.';
    }
    if (!Number.isFinite(res.acidPct) || res.acidPct < 0 || res.acidPct > 100) {
      return 'نسبة الأحماض المحسوبة غير منطقية (خارج 0% إلى 100%) — تأكد من الأرقام المدخلة.';
    }
    if (
      !Number.isFinite(res.deductionPerTon) ||
      res.deductionPerTon < 0 ||
      res.deductionPerTon > 1000
    ) {
      return 'قيمة الخصم الناتجة غير منطقية (يجب أن تكون بين 0 و 1000 كجم/طن) — تأكد من الأرقام المدخلة.';
    }
    return '';
  };

  const computeAnalysis = (): LabSampleResult => {
    const resolvedClient = clientName.trim() || 'عميل بدون اسم';
    const acidsInput = toNum(acids);
    const emptyVal = toNum(emptyWeight);
    const beforeVal = toNum(beforeBoil);
    const afterVal = afterBoil.trim() ? toNum(afterBoil) : 0;
    const sedimentVal = sedimentWeight.trim() ? toNum(sedimentWeight) : 0;

    const sampleDenom = cleanFloat(beforeVal - emptyVal);
    const waterDiff = afterBoil.trim() ? cleanFloat(beforeVal - afterVal) : 0;
    const sedimentDiff = sedimentWeight.trim() ? cleanFloat(sedimentVal - emptyVal) : 0;

    const waterPct =
      sampleDenom > 0 ? cleanFloat((waterDiff / sampleDenom) * 100) : NaN;
    const sedimentPct =
      sampleDenom > 0 ? cleanFloat((sedimentDiff / sampleDenom) * 100) : NaN;
    const acidPct = cleanFloat(acidsInput);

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

  const result = calculatedResult && !validationError && !hasLiveFieldErrors ? calculatedResult : null;

  const handleCalculate = () => {
    const err = validateLabInputs();
    if (err) {
      setCalculatedResult(null);
      setValidationError(err);
      onToast(err, 'error', 5000);
      if (!vehicleType.trim()) {
        const el = document.getElementById('analysisVehicleInput');
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
        el?.focus();
      }
      return;
    }
    const nextResult = computeAnalysis();
    const boundsErr = validateComputedResult(nextResult);
    if (boundsErr) {
      setCalculatedResult(null);
      setValidationError(boundsErr);
      onToast(boundsErr, 'error', 6000);
      return;
    }
    recordFieldSuggestion('analysis:vehicleType', vehicleType.trim());
    const trimmedClient = clientName.trim();
    if (trimmedClient) {
      recordFieldSuggestion('analysis:client', trimmedClient);
    }
    setValidationError('');
    setCalculatedResult(nextResult);
    onToast('تم حساب نتائج التحليل.', 'success');

    if (
      trimmedClient &&
      !hasSavedClientLocation(trimmedClient) &&
      !bgRegisteringClientsRef.current.has(trimmedClient)
    ) {
      setMissingLocationClient(trimmedClient);
    } else {
      setMissingLocationClient('');
    }
  };

  const handleShare = async () => {
    const err = validateLabInputs();
    if (err) {
      setCalculatedResult(null);
      setValidationError(err);
      onToast(err, 'error', 5000);
      if (!vehicleType.trim()) {
        const el = document.getElementById('analysisVehicleInput');
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
        el?.focus();
      }
      return;
    }
    if (!calculatedResult) {
      onToast('اضغط «احسب التحليل» أولًا قبل المشاركة.', 'warning');
      return;
    }
    const boundsErr = validateComputedResult(calculatedResult);
    if (boundsErr) {
      setCalculatedResult(null);
      setValidationError(boundsErr);
      onToast(boundsErr, 'error', 6000);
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

  const handleRegisterLocationFromModal = () => {
    const targetClient = missingLocationClient.trim();
    // Close modal immediately so the rep continues without any delay or indicator
    setMissingLocationClient('');

    if (!targetClient || hasSavedClientLocation(targetClient)) {
      return;
    }

    if (bgRegisteringClientsRef.current.has(targetClient)) {
      return;
    }

    bgRegisteringClientsRef.current.add(targetClient);
    void (async () => {
      try {
        await onRegisterClientLocation(targetClient);
      } catch {
        // Silent background fallback: never interrupt the rep or throw errors to UI
      } finally {
        bgRegisteringClientsRef.current.delete(targetClient);
      }
    })();
  };

  const handleConfirmClear = () => {
    setDraft(EMPTY_ANALYSIS_DRAFT);
    persistAnalysisDraft(EMPTY_ANALYSIS_DRAFT);
    try {
      localStorage.removeItem('tagaddod_analysis_scale_notes_v1');
    } catch {
      // Ignore storage errors
    }
    setCalculatedResult(null);
    setValidationError('');
    setMissingLocationClient('');
    setConfirmClearOpen(false);
    onToast('تم تفريغ حقول التحليل.', 'success');
  };

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-y-0 right-0 w-[3px] bg-[#891336] dark:hidden pointer-events-none z-[36]"
      />
      <div
        aria-hidden="true"
        className="fixed inset-y-0 left-0 w-[3px] bg-[#891336] dark:hidden pointer-events-none z-[36]"
      />
      <section
        data-analysis-page="true"
        className="max-w-[560px] mx-auto bg-[#E6E7EB] dark:bg-[#132B2F] border-[1.5px] border-[#891336] dark:border-[#204349] rounded-[26px] p-5 sm:p-7 shadow-md space-y-4"
      >
        {/* Header Title + Subtle Divider */}
        <div className="text-center pb-1">
          <h2 className="text-2xl font-extrabold text-[#090F1B] dark:text-[#EEF1F6]">
            تحليل عينة
          </h2>
          <div className="mx-auto w-3/4 h-px bg-[#D1D4DB] dark:bg-[#204349] mt-2.5" />
        </div>

        {/* Clear Fields Button directly below heading and above client name */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs sm:text-sm font-extrabold text-[#891336] dark:text-[#A7EAE3] bg-[#FFFFFF] dark:bg-[#204349] hover:bg-[#F9FAFC] dark:hover:bg-[#1C3B40] border border-[#D1D4DB] dark:border-[#0C9488] rounded-xl shadow-xs transition-colors active:scale-[0.98]"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>تفريغ الحقول</span>
          </button>
        </div>

        {/* Stacked Top Fields: اسم العميل + نوع العربية + الأحماض (%) */}
        <div className="space-y-3">
          <div className="block space-y-1.5 text-xs sm:text-sm font-bold text-[#1D242E] dark:text-[#A7EAE3]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="analysisClientInput" className="block text-[#1D242E] dark:text-[#A7EAE3]">
                اسم العميل
              </label>
              <button
                type="button"
                onClick={() => {
                  const nextOpen = !addingNewClient;
                  setAddingNewClient(nextOpen);
                  if (nextOpen) {
                    const currentTrimmed = clientName.trim();
                    const localAnalysisClients = rankFieldSuggestions(
                      'analysis:client',
                      savedClients
                    ).map((item) => item.label);
                    const alreadyExists =
                      currentTrimmed &&
                      localAnalysisClients.some(
                        (c) => normalizeArabicText(c) === normalizeArabicText(currentTrimmed)
                      );
                    setNewClientDraft(alreadyExists ? '' : currentTrimmed);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-extrabold text-[#891336] dark:text-[#A7EAE3] bg-[#FFFFFF] dark:bg-[#204349] hover:bg-[#F9FAFC] dark:hover:bg-[#1C3B40] border border-[#D1D4DB] dark:border-[#0C9488] rounded-lg transition-colors"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>عميل جديد</span>
              </button>
            </div>
            <SmartSuggestionInput
              id="analysisClientInput"
              fieldKey="analysis:client"
              inlineDisplay="onFocus"
              value={clientName}
              onChangeValue={(v) => updateDraftField('clientName', v)}
              suggestions={savedClients}
              suggestionLabel="اسم العميل"
              placeholder="اختر عميلًا من القائمة أو ابحث بالاسم"
              className="w-full px-4 py-3 pe-10 text-sm font-semibold text-[#090F1B] dark:text-[#EEF1F6] placeholder:text-[#4A4346] dark:placeholder:text-[#A7EAE3]/70 bg-[#FFFFFF] dark:bg-[#1C3B40] border border-[#D1D4DB] dark:border-[#204349] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#891336]/25 dark:focus:ring-[#0C9488]"
            />
            {addingNewClient && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  autoComplete="off"
                  value={newClientDraft}
                  onChange={(e) => setNewClientDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveNewClient();
                    }
                  }}
                  placeholder="اكتب اسم العميل الجديد..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm font-semibold text-[#090F1B] dark:text-[#EEF1F6] bg-[#FFFFFF] dark:bg-[#1C3B40] border border-[#D1D4DB] dark:border-[#0C9488] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#891336]/25 dark:focus:ring-[#0C9488]"
                />
                <button
                  type="button"
                  data-instant-tap="true"
                  onClick={handleSaveNewClient}
                  className="px-3.5 py-2 text-xs font-extrabold text-white bg-[#891336] dark:bg-[#0E766D] hover:bg-[#6E0F2B] dark:hover:bg-[#0C9488] rounded-xl shrink-0"
                >
                  إضافة
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingNewClient(false);
                    setNewClientDraft('');
                  }}
                  className="px-2.5 py-2 text-xs font-bold text-[#1D242E] dark:text-[#A7EAE3] bg-[#FFFFFF] dark:bg-[#204349] border border-[#D1D4DB] dark:border-[#204349] rounded-xl shrink-0"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>

          <div className="block space-y-1.5 text-xs sm:text-sm font-bold text-[#1D242E] dark:text-[#A7EAE3]">
            <label htmlFor="analysisVehicleInput" className="block text-[#1D242E] dark:text-[#A7EAE3]">
              نوع العربية <span className="text-[#891336] dark:text-[#A7EAE3]">*</span>
            </label>
            <SmartSuggestionInput
              id="analysisVehicleInput"
              fieldKey="analysis:vehicleType"
              required
              inlineDisplay="onFocus"
              value={vehicleType}
              onChangeValue={(v) => updateDraftField('vehicleType', v)}
              suggestions={DEFAULT_VEHICLE_TYPES}
              suggestionLabel="نوع العربية"
              placeholder="اضغط لاختيار نوع العربية أو اكتب نوعًا جديدًا"
              className={`w-full px-4 py-3 pe-10 text-sm font-semibold text-[#090F1B] dark:text-[#EEF1F6] placeholder:text-[#4A4346] dark:placeholder:text-[#A7EAE3]/70 bg-[#FFFFFF] dark:bg-[#1C3B40] rounded-2xl focus:outline-none focus:ring-2 ${
                validationError && !vehicleType.trim()
                  ? 'border-2 border-[#891336] dark:border-[#7A3340] focus:ring-[#891336]/25'
                  : 'border border-[#D1D4DB] dark:border-[#204349] focus:ring-[#891336]/25 dark:focus:ring-[#0C9488]'
              }`}
            />
          </div>

          <label className="block space-y-1.5 text-xs sm:text-sm font-bold text-[#1D242E] dark:text-[#A7EAE3]">
            <span className="block text-[#1D242E] dark:text-[#A7EAE3]">
              الأحماض (%) <span className="text-[#891336] dark:text-[#A7EAE3]">*</span>
            </span>
            <input
              id="analysisAcidsInput"
              type="text"
              inputMode="decimal"
              lang="en"
              required
              dir="ltr"
              value={acids}
              onChange={(e) => updateDraftField('acids', e.target.value, true)}
              placeholder="0"
              aria-invalid={Boolean(fieldErrors.acids)}
              className={`w-full px-4 py-3 text-sm font-extrabold font-mono-tabular text-right text-[#090F1B] dark:text-[#EEF1F6] placeholder:text-[#090F1B]/50 dark:placeholder:text-[#A7EAE3]/70 bg-[#FFFFFF] dark:bg-[#1C3B40] rounded-2xl focus:outline-none focus:ring-2 ${
                fieldErrors.acids
                  ? 'border-2 border-[#891336] dark:border-[#7A3340] focus:ring-[#891336]/25'
                  : 'border border-[#D1D4DB] dark:border-[#204349] focus:ring-[#891336]/25 dark:focus:ring-[#0C9488]'
              }`}
            />
            {fieldErrors.acids && (
              <span className="block text-xs font-bold text-[#891336] dark:text-[#EEF1F6]">
                {fieldErrors.acids}
              </span>
            )}
          </label>
        </div>

        {/* 2x2 Beaker Weights Panel */}
        <div className="bg-[#D1D4DB]/55 dark:bg-[#132B2F] rounded-2xl p-3 sm:p-3.5">
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                {key: 'emptyWeight', label: 'وزن البيكر فارغ', val: emptyWeight},
                {key: 'beforeBoil', label: 'وزن البيكر مليان', val: beforeBoil},
                {key: 'afterBoil', label: 'وزن البيكر بعد الغليان', val: afterBoil},
                {key: 'sedimentWeight', label: 'وزن الرواسب في البيكر', val: sedimentWeight},
              ] as const
            ).map((field) => {
              const fErr = fieldErrors[field.key];
              return (
                <label
                  key={field.key}
                  className="bg-[#F9FAFC] dark:bg-[#204349] rounded-2xl p-3 sm:p-3.5 flex flex-col items-stretch justify-between gap-2 text-right border border-[#D1D4DB]/70 dark:border-[#204349]"
                >
                  <span className="text-xs sm:text-sm font-extrabold text-[#1D242E] dark:text-[#A7EAE3] leading-snug text-center">
                    {field.label}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    lang="en"
                    dir="ltr"
                    value={field.val}
                    onChange={(e) => updateDraftField(field.key, e.target.value, true)}
                    placeholder="0"
                    aria-invalid={Boolean(fErr)}
                    className={`w-full py-2 px-3 text-right text-sm sm:text-base font-extrabold font-mono-tabular text-[#090F1B] dark:text-[#EEF1F6] placeholder:text-[#090F1B]/50 dark:placeholder:text-[#A7EAE3]/70 bg-[#FFFFFF] dark:bg-[#1C3B40] rounded-xl focus:outline-none focus:ring-2 ${
                      fErr
                        ? 'border-2 border-[#891336] dark:border-[#7A3340] focus:ring-[#891336]/25'
                        : 'border border-[#D1D4DB] dark:border-[#204349] focus:ring-[#891336]/25 dark:focus:ring-[#0C9488]'
                    }`}
                  />
                  {fErr && (
                    <span className="text-[11px] leading-snug font-bold text-[#891336] dark:text-[#EEF1F6] text-center">
                      {fErr}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        {validationError && (
          <div
            role="alert"
            className="p-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#3E1D24] border border-[#891336]/50 dark:border-[#7A3340] text-xs font-bold text-[#891336] dark:text-[#EEF1F6] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Centered Calculate Button */}
        <div className="flex justify-center pt-0.5">
          <button
            type="button"
            data-instant-tap="true"
            onClick={handleCalculate}
            className="px-10 py-2.5 text-sm sm:text-base font-extrabold text-white bg-[#891336] dark:bg-[#0E766D] hover:bg-[#6E0F2B] dark:hover:bg-[#0C9488] rounded-2xl shadow-sm transition-colors"
          >
            احسب التحليل
          </button>
        </div>

        {result && (
          <>
            {/* 3-Column Results Panel */}
            <div className="bg-[#D1D4DB]/55 dark:bg-[#132B2F] rounded-2xl p-3 grid grid-cols-3 gap-2.5 text-center">
              <div className="bg-[#F9FAFC] dark:bg-[#204349] rounded-2xl py-3 px-2 border border-[#D1D4DB]/70 dark:border-[#204349]">
                <span className="block text-xs sm:text-xs font-bold text-[#1D242E] dark:text-[#A7EAE3] mb-1">
                  نسبة المياه
                </span>
                <b
                  dir="ltr"
                  lang="en"
                  className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#891336] dark:text-[#EEF1F6]"
                >
                  {`${result.waterPct.toFixed(2)}%`}
                </b>
              </div>
              <div className="bg-[#F9FAFC] dark:bg-[#204349] rounded-2xl py-3 px-2 border border-[#D1D4DB]/70 dark:border-[#204349]">
                <span className="block text-xs sm:text-xs font-bold text-[#1D242E] dark:text-[#A7EAE3] mb-1">
                  نسبة الرواسب
                </span>
                <b
                  dir="ltr"
                  lang="en"
                  className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#891336] dark:text-[#EEF1F6]"
                >
                  {`${result.sedimentPct.toFixed(2)}%`}
                </b>
              </div>
              <div className="bg-[#F9FAFC] dark:bg-[#204349] rounded-2xl py-3 px-2 border border-[#D1D4DB]/70 dark:border-[#204349]">
                <span className="block text-xs sm:text-xs font-bold text-[#1D242E] dark:text-[#A7EAE3] mb-1">
                  نسبة الأحماض
                </span>
                <b
                  dir="ltr"
                  lang="en"
                  className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#891336] dark:text-[#EEF1F6]"
                >
                  {`${result.acidPct.toFixed(2)}%`}
                </b>
              </div>
            </div>

            {/* Centered Deduction Card */}
            <div className="flex justify-center">
              <div
                data-deduction-card="true"
                className="bg-[#891336] dark:bg-[#3E1D24] border border-[#891336] dark:border-[#7A3340] text-white rounded-2xl px-8 py-3.5 min-w-[220px] text-center shadow-md space-y-1"
              >
                <span className="block text-xs font-bold text-white">
                  الخصم بالطن (كجم/طن)
                </span>
                <b
                  dir="ltr"
                  lang="en"
                  className="block text-2xl sm:text-3xl font-extrabold font-mono-tabular text-white"
                >
                  {result.deductionPerTon}
                </b>
              </div>
            </div>

            {/* Bottom Action Buttons Row */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={shareBusy}
                onClick={handleShare}
                className="px-7 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-[#891336] dark:bg-[#0E766D] hover:bg-[#6E0F2B] dark:hover:bg-[#0C9488] disabled:opacity-50 rounded-2xl inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>{shareBusy ? 'جاري تجهيز الصورة...' : 'مشاركة صورة التحليل'}</span>
              </button>
            </div>
          </>
        )}

        {/* Signature */}
        <p
          className="text-center text-xs font-bold text-[#1D242E] dark:text-[#A7EAE3]"
          dir="ltr"
        >
          Programmed by .Ali Ragab - TAGADDOD
        </p>

        {/* Footer Rule Note */}
        <p className="text-center text-xs text-[#1D242E] dark:text-[#A7EAE3] leading-relaxed pt-1">
          السماح للأحماض 3%، والسماح للمياه والرواسب معًا 2%. كل زيادة 1% تُحسب 10 كجم لكل طن.
        </p>
      </section>

      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirmClearAnalysisTitle"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[24px] bg-[#F9FAFC] dark:bg-[#132B2F] border-2 border-[#891336] dark:border-[#204349] p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h4
                id="confirmClearAnalysisTitle"
                className="text-base sm:text-lg font-extrabold text-[#090F1B] dark:text-[#EEF1F6]"
              >
                تأكيد تفريغ الحقول
              </h4>
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                aria-label="إغلاق"
                className="w-11 h-11 rounded-xl bg-[#FFFFFF] dark:bg-[#204349] text-[#090F1B] dark:text-[#EEF1F6] flex items-center justify-center border border-[#D1D4DB] dark:border-[#204349]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#E5DDD5] leading-relaxed">
              هل أنت متأكد من مسح جميع البيانات والأرقام المسجلة في حقول التحليل؟
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-4 py-2 text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] bg-[#F6F5F8] dark:bg-[#261F23] hover:bg-[#EAE8EE] dark:hover:bg-[#32292E] border border-[#DEDAE0] dark:border-[#3A3035] rounded-xl transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="px-4 py-2 text-xs sm:text-sm font-extrabold text-white bg-[#7D0F2E] hover:bg-[#640B24] rounded-xl shadow-xs transition-colors"
              >
                نعم، تفريغ الحقول
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Blocking Centered Modal for Unregistered Client Location */}
      {missingLocationClient && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="missingClientLocationTitle"
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm"
        >
          <section className="w-full max-w-md rounded-[28px] bg-white dark:bg-[#191417] border-2 border-emerald-600 dark:border-emerald-400 shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-l from-[#04452D] to-[#066945] text-white px-5 py-4 sm:px-6 flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <MapPin className="w-6 h-6 text-[#F4B400]" />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-emerald-100">
                  تسجيل موقع العميل مطلوب
                </span>
                <h3
                  id="missingClientLocationTitle"
                  className="text-lg sm:text-xl font-extrabold leading-tight"
                >
                  موقع العميل غير مسجل
                </h3>
              </div>
            </div>

            <div className="p-5 sm:p-7 space-y-5 text-center bg-[#FAF8F5] dark:bg-[#191417]">
              <p className="text-base sm:text-xl font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] leading-relaxed break-words">
                العميل «
                <span className="text-emerald-700 dark:text-emerald-400">
                  {missingLocationClient}
                </span>
                » مش متسجل موقع ليه
              </p>

              <p className="text-xs sm:text-sm font-bold text-[#3E3834] dark:text-[#DDD4CC]">
                اضغط على زر التسجيل الآن ليتم حفظ موقع العميل تلقائياً في الخلفية والمتابعة.
              </p>

              <button
                type="button"
                data-instant-tap="true"
                onClick={handleRegisterLocationFromModal}
                className="w-full py-3.5 sm:py-4 px-6 text-base sm:text-lg font-extrabold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-md inline-flex items-center justify-center gap-2.5 transition-colors"
              >
                <MapPin className="w-5 h-5 shrink-0" />
                <span>اضغط للتسجيل</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
