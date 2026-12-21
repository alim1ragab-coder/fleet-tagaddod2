import {useRef} from 'react';
import {Calendar} from 'lucide-react';
import {formatDateDMY} from '../utils/arabicNormalize';

interface DateInputDMYProps {
  id?: string;
  value: string;
  onChange: (nextIsoDate: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}

/**
 * Date input display layer that ALWAYS renders DD/MM/YYYY regardless of browser/device locale,
 * while keeping the underlying native date picker and stored/submitted value in YYYY-MM-DD
 * for full Google Sheets compatibility.
 */
export function DateInputDMY({
  id,
  value,
  onChange,
  required = false,
  disabled = false,
  placeholder = 'DD/MM/YYYY',
  className = '',
  ariaLabel,
}: DateInputDMYProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const formatted = value ? formatDateDMY(value) : '';

  const openPicker = () => {
    if (disabled) return;
    const el = inputRef.current;
    if (!el) return;
    try {
      if (typeof (el as HTMLInputElement & {showPicker?: () => void}).showPicker === 'function') {
        (el as HTMLInputElement & {showPicker?: () => void}).showPicker?.();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      el.focus();
    }
  };

  return (
    <div className="relative w-full min-w-0">
      <div
        onClick={openPicker}
        className={`flex items-center justify-between gap-1.5 cursor-pointer select-none ${className} ${
          disabled ? 'opacity-60 pointer-events-none' : ''
        }`}
        aria-hidden="true"
      >
        <span
          dir="ltr"
          className={`font-mono-tabular truncate ${
            formatted
              ? 'text-[#1E1A18] dark:text-[#F5F2F0]'
              : 'text-[#4F4742] dark:text-[#CBC3BC]'
          }`}
        >
          {formatted || placeholder}
        </span>
        <Calendar className="w-4 h-4 text-[#4A433E] dark:text-[#D0C7BF] shrink-0" />
      </div>

      <input
        ref={inputRef}
        id={id}
        type="date"
        lang="en-GB"
        required={required}
        disabled={disabled}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  );
}
