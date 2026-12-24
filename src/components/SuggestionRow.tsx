import {useState} from 'react';
import {Check, X} from 'lucide-react';

/**
 * One suggestion, rendered the same way in every list in the app: the full name
 * (never cut with an ellipsis), an optional subtitle, and — when the field can
 * forget a suggestion — a discreet remove control that asks for a second, explicit
 * tap before the row disappears.
 *
 * The caller owns the look of the row (wrapper, label, remove button) so each list
 * keeps its established style; the remove interaction itself lives here only, so it
 * behaves identically in the destination list, the customer list, the chips and the
 * keyboard strip.
 */
export interface SuggestionRowProps {
  label: string;
  subtitle?: string;
  selected?: boolean;
  onSelect: () => void;
  /**
   * Hides this value from the field's suggestion list. Local only: the caller wires
   * it to the device suggestion store, never to a record or a shared sheet row.
   */
  onRemove?: () => void;
  /** Renders the select control as a listbox option (dropdown menus). */
  asOption?: boolean;
  /** Shows a check mark next to the label when selected (keyboard strip chips). */
  showCheck?: boolean;
  /**
   * Controlled armed state. The keyboard strip uses it so the whole strip shows one
   * confirm at a time instead of squeezing it next to the other chips.
   */
  armed?: boolean;
  onArmedChange?: (armed: boolean) => void;
  /**
   * 'inline' (default): the row shows its own confirm.
   * 'delegate': the X only reports the intent through onRemove and the parent shows the
   * confirm — used by the keyboard strip so one confirm replaces the whole strip.
   */
  removeMode?: 'inline' | 'delegate';
  className?: string;
  labelClassName?: string;
  labelTextClassName?: string;
  subtitleClassName?: string;
  removeClassName?: string;
  /** Grid span / width the confirm block takes in the place of the row. */
  confirmClassName?: string;
  removeAriaLabel?: string;
}

export function SuggestionRow({
  label,
  subtitle,
  selected = false,
  onSelect,
  onRemove,
  asOption = false,
  showCheck = false,
  armed,
  onArmedChange,
  removeMode = 'inline',
  className = '',
  labelClassName = '',
  labelTextClassName = '',
  subtitleClassName = '',
  removeClassName = '',
  confirmClassName = '',
  removeAriaLabel,
}: SuggestionRowProps) {
  const [internalArmed, setInternalArmed] = useState(false);
  const isArmed = armed ?? internalArmed;
  const setArmed = (next: boolean) => {
    if (onArmedChange) onArmedChange(next);
    else setInternalArmed(next);
  };

  if (isArmed && onRemove) {
    return (
      <div
        className={`w-full px-2.5 py-2 rounded-xl border border-red-300/80 dark:border-red-400/45 bg-red-50 dark:bg-red-950/45 flex flex-col gap-1.5 ${confirmClassName}`}
      >
        <span className="text-[11px] font-extrabold leading-snug text-red-800 dark:text-red-200 whitespace-normal break-words">
          إزالة «{label}» من الاقتراحات؟
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              setArmed(false);
              onRemove();
            }}
            className="flex-1 min-h-[32px] rounded-lg bg-red-600 text-white text-[11px] font-extrabold px-2 hover:bg-red-700 transition-colors"
          >
            إزالة
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => setArmed(false)}
            className="flex-1 min-h-[32px] rounded-lg border border-[#D1D4DB] dark:border-[#3A3035] bg-white dark:bg-[#1A1417] text-[11px] font-extrabold px-2 text-[#4A433E] dark:text-[#D0C7BF] hover:bg-[#F6F1F3] dark:hover:bg-[#241C20] transition-colors"
          >
            إلغاء
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={className}>
      <button
        type="button"
        role={asOption ? 'option' : undefined}
        aria-selected={asOption ? selected : undefined}
        onPointerDown={(e) => e.preventDefault()}
        onClick={onSelect}
        className={labelClassName}
      >
        {showCheck && selected && <Check className="w-3 h-3 shrink-0" />}
        <span className={labelTextClassName}>{label}</span>
        {subtitle && <span className={subtitleClassName}>{subtitle}</span>}
      </button>
      {onRemove && (
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            if (removeMode === 'delegate') onRemove();
            else setArmed(true);
          }}
          aria-label={removeAriaLabel || `إزالة ${label} من الاقتراحات`}
          title="إزالة من الاقتراحات"
          className={removeClassName}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
