import {ChevronLeft, ChevronRight} from 'lucide-react';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export function formatMonthAR(ym?: string): string {
  const match = String(ym || '').trim().match(/^(\d{4})-(\d{1,2})$/);
  if (!match) return ym || '';
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return ym || '';
  return `${ARABIC_MONTHS[monthIdx]} ${year}`;
}

interface MonthInputARProps {
  value: string;
  onChange: (nextYm: string) => void;
  ariaLabel?: string;
  className?: string;
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const now = new Date();
  const match = String(ym || '').trim().match(/^(\d{4})-(\d{1,2})$/);
  let year = match ? Number(match[1]) : now.getFullYear();
  let month = match ? Number(match[2]) - 1 : now.getMonth();
  month += deltaMonths;
  while (month < 0) {
    month += 12;
    year -= 1;
  }
  while (month > 11) {
    month -= 12;
    year += 1;
  }
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

/**
 * Fully Arabic RTL month selector (replaces native English <input type="month">).
 * Accepts and emits YYYY-MM strings.
 */
export function MonthInputAR({
  value,
  onChange,
  ariaLabel = 'اختر الشهر',
  className = '',
}: MonthInputARProps) {
  const now = new Date();
  const match = String(value || '').trim().match(/^(\d{4})-(\d{1,2})$/);
  const year = match ? Number(match[1]) : now.getFullYear();
  const monthIndex = match ? Math.min(11, Math.max(0, Number(match[2]) - 1)) : now.getMonth();
  const years = [year - 2, year - 1, year, year + 1];

  const emit = (nextYear: number, nextMonthIdx: number) => {
    onChange(`${nextYear}-${String(nextMonthIdx + 1).padStart(2, '0')}`);
  };

  return (
    <div
      dir="rtl"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 rounded-xl border border-[#DDD4CA] dark:border-[#3D4A3A] bg-[#FAF8F5] dark:bg-[#2B3429] px-1.5 py-1 ${className}`}
    >
      <button
        type="button"
        onClick={() => onChange(shiftYearMonth(value, -1))}
        aria-label="الشهر السابق"
        title="الشهر السابق"
        className="w-8 h-8 min-h-[34px] rounded-lg flex items-center justify-center text-[#6b102e] dark:text-[#DFC484] hover:bg-[#FDF2F6] dark:hover:bg-[#384435] shrink-0"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      <select
        aria-label="الشهر"
        value={monthIndex}
        onChange={(e) => emit(year, Number(e.target.value))}
        className="bg-transparent border-0 text-xs sm:text-sm font-extrabold text-[#1E1A18] dark:text-[#EEF0E8] focus:outline-none py-1 px-1 cursor-pointer"
      >
        {ARABIC_MONTHS.map((name, idx) => (
          <option key={name} value={idx} className="bg-white text-[#1E1A18] dark:bg-[#262E25] dark:text-[#EEF0E8]">
            {name}
          </option>
        ))}
      </select>

      <select
        aria-label="السنة"
        value={year}
        onChange={(e) => emit(Number(e.target.value), monthIndex)}
        className="bg-transparent border-0 text-xs sm:text-sm font-extrabold font-mono-tabular text-[#1E1A18] dark:text-[#EEF0E8] focus:outline-none py-1 px-1 cursor-pointer"
      >
        {years.map((y) => (
          <option key={y} value={y} className="bg-white text-[#1E1A18] dark:bg-[#262E25] dark:text-[#EEF0E8]">
            {y}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => onChange(shiftYearMonth(value, 1))}
        aria-label="الشهر التالي"
        title="الشهر التالي"
        className="w-8 h-8 min-h-[34px] rounded-lg flex items-center justify-center text-[#6b102e] dark:text-[#DFC484] hover:bg-[#FDF2F6] dark:hover:bg-[#384435] shrink-0"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
    </div>
  );
}
