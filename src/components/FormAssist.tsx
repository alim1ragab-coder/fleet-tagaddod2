import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {ChevronDown, Sparkles, X} from 'lucide-react';
import {
  dismissFieldSuggestion,
  getRankedFieldSuggestions,
  recordFieldSuggestion,
} from '../utils/suggestionStore';

interface ActiveAssistField {
  fieldKey: string;
  value: string;
  suggestions: string[];
  label: string;
  onSelect: (val: string) => void;
}

interface FormAssistContextValue {
  keyboardOpen: boolean;
  activeField: ActiveAssistField | null;
  setActiveField: (field: ActiveAssistField | null) => void;
  updateActiveValue: (fieldKey: string, val: string) => void;
  bumpVersion: () => void;
  storeVersion: number;
}

const FormAssistContext = createContext<FormAssistContextValue | null>(null);

export function useFormAssist() {
  return useContext(FormAssistContext);
}

export function FormAssistProvider({children}: {children: React.ReactNode}) {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [activeField, setActiveField] = useState<ActiveAssistField | null>(null);
  const [storeVersion, setStoreVersion] = useState(0);

  const bumpVersion = useCallback(() => setStoreVersion((v) => v + 1), []);

  const updateActiveValue = useCallback((fieldKey: string, val: string) => {
    setActiveField((prev) =>
      prev && prev.fieldKey === fieldKey ? {...prev, value: val} : prev
    );
  }, []);

  useEffect(() => {
    const checkInputFocus = () => {
      const el = document.activeElement as HTMLElement | null;
      const isTextInput =
        Boolean(el) &&
        (el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA') &&
        !['checkbox', 'radio', 'file', 'date', 'button', 'submit'].includes(
          (el as HTMLInputElement).type || ''
        );

      let viewportShrunk = false;
      if (window.visualViewport) {
        viewportShrunk = window.innerHeight - window.visualViewport.height > 120;
      }
      setKeyboardOpen(Boolean(isTextInput || viewportShrunk));
    };

    const onFocusOut = () => {
      window.setTimeout(checkInputFocus, 120);
    };

    document.addEventListener('focusin', checkInputFocus);
    document.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', checkInputFocus);
    return () => {
      document.removeEventListener('focusin', checkInputFocus);
      document.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', checkInputFocus);
    };
  }, []);

  const value = useMemo(
    () => ({
      keyboardOpen,
      activeField,
      setActiveField,
      updateActiveValue,
      bumpVersion,
      storeVersion,
    }),
    [activeField, bumpVersion, keyboardOpen, storeVersion, updateActiveValue]
  );

  return <FormAssistContext.Provider value={value}>{children}</FormAssistContext.Provider>;
}

export function KeyboardSuggestionDock() {
  const ctx = useFormAssist();
  const ranked = useMemo(() => {
    if (!ctx?.activeField) return [];
    const all = getRankedFieldSuggestions(
      ctx.activeField.fieldKey,
      ctx.activeField.suggestions
    );
    const q = ctx.activeField.value.trim().toLowerCase();
    return (q ? all.filter((s) => s.toLowerCase().includes(q)) : all).slice(0, 10);
  }, [ctx?.activeField, ctx?.storeVersion]);

  if (!ctx?.keyboardOpen || !ctx.activeField || ranked.length === 0) {
    return null;
  }

  return (
    <div className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 dark:bg-[#191417]/95 backdrop-blur-md border-t border-[#E5DDD5] dark:border-[#342A2E] px-2.5 py-2 shadow-[0_-6px_20px_rgba(0,0,0,0.12)]">
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#7D0F2E] dark:text-amber-300 shrink-0 px-1.5">
          <Sparkles className="w-3 h-3" />
          <span>{ctx.activeField.label || 'اقتراحات'}:</span>
        </span>
        {ranked.map((item) => (
          <button
            key={item}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              recordFieldSuggestion(ctx.activeField!.fieldKey, item);
              ctx.activeField!.onSelect(item);
              ctx.bumpVersion();
            }}
            className="px-3 py-1.5 rounded-xl bg-[#F4EEF2] dark:bg-[#261D22] hover:bg-[#7D0F2E] hover:text-white text-xs font-bold text-[#1E1A18] dark:text-[#F5F2F0] whitespace-nowrap shrink-0 border border-[#DFC7CF] dark:border-[#3D252D] transition-colors"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

interface SmartSuggestionInputProps {
  id?: string;
  fieldKey: string;
  value: string;
  onChangeValue: (val: string) => void;
  suggestions?: string[];
  suggestionLabel?: string;
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
}

export function SmartSuggestionInput({
  id,
  fieldKey,
  value,
  onChangeValue,
  suggestions = [],
  suggestionLabel = 'اختيارات محفوظة',
  placeholder,
  className,
  required,
  disabled,
}: SmartSuggestionInputProps) {
  const ctx = useFormAssist();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const ranked = useMemo(() => {
    const list = getRankedFieldSuggestions(fieldKey, suggestions);
    const q = value.trim().toLowerCase();
    if (!q) return list.slice(0, 12);
    const filtered = list.filter((s) => s.toLowerCase().includes(q));
    return filtered.slice(0, 12);
  }, [fieldKey, suggestions, value, ctx?.storeVersion]);

  useEffect(() => {
    ctx?.updateActiveValue(fieldKey, value);
  }, [ctx, fieldKey, value]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const handleSelect = (item: string) => {
    recordFieldSuggestion(fieldKey, item);
    onChangeValue(item);
    ctx?.bumpVersion();
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <input
        id={id}
        type="text"
        autoComplete="off"
        required={required}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true);
          ctx?.setActiveField({
            fieldKey,
            value,
            suggestions,
            label: suggestionLabel,
            onSelect: onChangeValue,
          });
        }}
        onBlur={() => {
          window.setTimeout(() => {
            if (
              containerRef.current &&
              !containerRef.current.contains(document.activeElement)
            ) {
              setOpen(false);
            }
            ctx?.setActiveField(null);
          }, 160);
        }}
        onChange={(e) => {
          onChangeValue(e.target.value);
          setOpen(true);
        }}
        className={
          className ||
          'w-full px-4 py-3 pe-10 text-sm font-semibold text-[#1E1A18] dark:text-[#F5F2F0] placeholder:text-[#7E767A] bg-white dark:bg-[#110D0F] border border-[#E5E1E6] dark:border-[#30262A] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#7D0F2E]/25'
        }
      />

      {suggestions.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setOpen((p) => !p)}
          aria-label={`عرض ${suggestionLabel}`}
          className="absolute inset-y-0 end-2 px-1.5 flex items-center justify-center text-[#7E767A] hover:text-[#7D0F2E] dark:hover:text-amber-300"
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      )}

      {open && ranked.length > 0 && (
        <div className="absolute z-40 mt-1.5 w-full bg-white dark:bg-[#1A1417] border border-[#DFC7CF] dark:border-[#3D252D] rounded-2xl shadow-xl max-h-56 overflow-y-auto py-1">
          <div className="px-3 py-1.5 text-[10px] font-extrabold text-[#7D0F2E] dark:text-amber-300 border-b border-[#EFEAE3] dark:border-[#2C2428] flex items-center justify-between">
            <span>{suggestionLabel}</span>
            <span>{ranked.length}</span>
          </div>
          {ranked.map((item) => (
            <div
              key={item}
              className="flex items-center justify-between gap-1 px-2 py-0.5 hover:bg-[#FAF5F7] dark:hover:bg-[#261B20]"
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(item)}
                className="flex-1 text-start px-2 py-2 text-xs sm:text-sm font-bold text-[#1E1A18] dark:text-[#F5F2F0] truncate"
              >
                {item}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  dismissFieldSuggestion(fieldKey, item);
                  ctx?.bumpVersion();
                }}
                aria-label="إخفاء الاقتراح"
                className="p-1.5 text-[#8E8387] hover:text-red-600 rounded-lg shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
