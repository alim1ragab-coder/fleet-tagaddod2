import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {Camera, Check, ChevronDown, ChevronUp, Image as ImageIcon, Plus, Sparkles, X} from 'lucide-react';
import {
  dismissFieldSuggestion,
  normalizeSuggestionTerm,
  RankedSuggestionItem,
  useRankedSuggestions,
} from '../utils/suggestionStore';

export interface ActiveSuggestionSession {
  id: string;
  fieldKey?: string;
  label: string;
  value: string;
  items: RankedSuggestionItem[];
  onSelect: (value: string) => void;
  onDismiss?: (label: string, historicalCount: number) => void;
}

interface FormAssistContextValue {
  activeSession: ActiveSuggestionSession | null;
  keyboardOpen: boolean;
  keyboardBottomOffset: number;
  registerFocus: (session: ActiveSuggestionSession) => void;
  updateSessionMeta: (
    id: string,
    patch: Partial<Pick<ActiveSuggestionSession, 'value' | 'items'>>
  ) => void;
  clearFocus: (id: string) => void;
  dismissKeyboardBar: () => void;
}

const FormAssistContext = createContext<FormAssistContextValue | null>(null);

export function scrollFieldAboveKeyboard(el: HTMLElement | null) {
  if (!el || typeof window === 'undefined') return;
  const runScroll = () => {
    try {
      const vv = window.visualViewport;
      const viewportHeight = vv ? vv.height : window.innerHeight;
      const headerAllowance = 78;
      const barAllowance = 66;
      const targetBandTop = headerAllowance + 12;
      const targetBandBottom = Math.max(targetBandTop + 60, viewportHeight - barAllowance);
      const rect = el.getBoundingClientRect();

      if (rect.bottom > targetBandBottom || rect.top < targetBandTop) {
        const desiredTopInViewport =
          targetBandTop + Math.max(24, (targetBandBottom - targetBandTop) * 0.32);
        const deltaY = rect.top - desiredTopInViewport;
        window.scrollBy({top: deltaY, behavior: 'smooth'});
      }
    } catch {
      try {
        el.scrollIntoView({behavior: 'smooth', block: 'center'});
      } catch {
        // Ignore
      }
    }
  };

  window.setTimeout(runScroll, 70);
  window.setTimeout(runScroll, 230);
}

/**
 * Prevents Enter/Next key on mobile keyboards or desktop from submitting forms accidentally.
 * Moves focus smoothly to the next editable field in the form (skipping submit buttons)
 * and scrolls the newly focused field clearly above the keyboard.
 */
export function handleFormEnterAsNext(e: React.KeyboardEvent<HTMLFormElement>) {
  if (e.key !== 'Enter') return;
  const target = e.target as HTMLElement | null;
  if (!target) return;

  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'BUTTON') return;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    if (type === 'submit' || type === 'button' || type === 'reset' || type === 'file') {
      return;
    }
  } else if (tag !== 'SELECT') {
    return;
  }

  e.preventDefault();

  const form = e.currentTarget;
  const focusable = Array.from(
    form.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]):not([type="file"]):not([type="submit"]):not([type="button"]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled])'
    )
  ).filter((node) => {
    const style = window.getComputedStyle(node);
    return style.display !== 'none' && style.visibility !== 'hidden' && node.offsetParent !== null;
  });

  const idx = focusable.indexOf(target);
  if (idx >= 0 && idx + 1 < focusable.length) {
    const nextField = focusable[idx + 1];
    try {
      nextField.focus({preventScroll: true});
    } catch {
      nextField.focus();
    }
    scrollFieldAboveKeyboard(nextField);
  } else {
    target.blur();
  }
}

export function handleFormFocusCapture(e: React.FocusEvent<HTMLElement>) {
  const target = e.target as HTMLElement | null;
  if (!target) return;
  const tag = target.tagName;
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    if (
      type === 'file' ||
      type === 'checkbox' ||
      type === 'radio' ||
      type === 'submit' ||
      type === 'button'
    ) {
      return;
    }
  }
  scrollFieldAboveKeyboard(target);
}

export function FormAssistProvider({children}: {children: React.ReactNode}) {
  const [activeSession, setActiveSession] = useState<ActiveSuggestionSession | null>(null);
  const [focusedFieldActive, setFocusedFieldActive] = useState(false);
  const [keyboardBottomOffset, setKeyboardBottomOffset] = useState(0);
  const [keyboardShrunk, setKeyboardShrunk] = useState(false);
  const clearTimerRef = useRef<number | null>(null);
  const baselineHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 800
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateViewportMetrics = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setKeyboardBottomOffset(0);
        setKeyboardShrunk(false);
        return;
      }
      if (vv.height > baselineHeightRef.current) {
        baselineHeightRef.current = vv.height;
      }
      const offset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const shrunk = baselineHeightRef.current - vv.height > 120 || offset > 100;
      setKeyboardBottomOffset(offset);
      setKeyboardShrunk(shrunk);
    };

    const onFocusIn = (ev: FocusEvent) => {
      const el = ev.target as HTMLElement | null;
      if (!el) return;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        const type = tag === 'INPUT' ? (el as HTMLInputElement).type : '';
        if (!['file', 'checkbox', 'radio', 'submit', 'button'].includes(type)) {
          setFocusedFieldActive(true);
        }
      }
    };

    const onFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        const tag = active?.tagName || '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          setFocusedFieldActive(false);
        }
      }, 90);
    };

    updateViewportMetrics();
    window.visualViewport?.addEventListener('resize', updateViewportMetrics);
    window.visualViewport?.addEventListener('scroll', updateViewportMetrics);
    window.addEventListener('resize', updateViewportMetrics);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      window.visualViewport?.removeEventListener('resize', updateViewportMetrics);
      window.visualViewport?.removeEventListener('scroll', updateViewportMetrics);
      window.removeEventListener('resize', updateViewportMetrics);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  const registerFocus = useCallback((session: ActiveSuggestionSession) => {
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    setActiveSession(session);
  }, []);

  const updateSessionMeta = useCallback(
    (id: string, patch: Partial<Pick<ActiveSuggestionSession, 'value' | 'items'>>) => {
      setActiveSession((prev) => (prev && prev.id === id ? {...prev, ...patch} : prev));
    },
    []
  );

  const clearFocus = useCallback((id: string) => {
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
    }
    clearTimerRef.current = window.setTimeout(() => {
      setActiveSession((prev) => (prev?.id === id ? null : prev));
      clearTimerRef.current = null;
    }, 150);
  }, []);

  const dismissKeyboardBar = useCallback(() => {
    setActiveSession(null);
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') {
      active.blur();
    }
  }, []);

  const keyboardOpen = focusedFieldActive || keyboardShrunk;

  const value = useMemo(
    () => ({
      activeSession,
      keyboardOpen,
      keyboardBottomOffset,
      registerFocus,
      updateSessionMeta,
      clearFocus,
      dismissKeyboardBar,
    }),
    [
      activeSession,
      keyboardOpen,
      keyboardBottomOffset,
      registerFocus,
      updateSessionMeta,
      clearFocus,
      dismissKeyboardBar,
    ]
  );

  return <FormAssistContext.Provider value={value}>{children}</FormAssistContext.Provider>;
}

export function useFormAssist() {
  return useContext(FormAssistContext);
}

function filterRankedItems(
  items: RankedSuggestionItem[],
  query: string
): RankedSuggestionItem[] {
  const q = normalizeSuggestionTerm(query);
  if (!q) return items;

  const exactIdx = items.findIndex((item) => item.norm === q);
  if (exactIdx >= 0) {
    const selected = items[exactIdx];
    return [selected, ...items.filter((_, i) => i !== exactIdx)];
  }

  const startsWith: RankedSuggestionItem[] = [];
  const contains: RankedSuggestionItem[] = [];
  for (const item of items) {
    if (item.norm.startsWith(q)) startsWith.push(item);
    else if (item.norm.includes(q)) contains.push(item);
  }
  return startsWith.length || contains.length ? [...startsWith, ...contains] : items;
}

/**
 * Horizontal quick-pick strip pinned right above the mobile virtual keyboard
 * whenever a suggestion-enabled field has focus. Ranked most-used first with 1-tap remove.
 */
export function KeyboardSuggestionDock() {
  const ctx = useFormAssist();
  if (!ctx?.activeSession) return null;

  const {activeSession, keyboardBottomOffset, keyboardOpen, dismissKeyboardBar} = ctx;
  const filtered = filterRankedItems(activeSession.items, activeSession.value);
  if (filtered.length === 0) return null;

  const bottomPx =
    keyboardBottomOffset > 0 ? keyboardBottomOffset : keyboardOpen ? 0 : 64;

  return (
    <div
      style={{bottom: `${bottomPx}px`}}
      className="fixed left-0 right-0 z-50 bg-[#1B1328]/97 dark:bg-[#140F1C]/98 backdrop-blur-sm border-t-2 border-amber-400/80 shadow-[0_-6px_22px_rgba(0,0,0,0.34)] px-2.5 py-2 transition-[bottom] duration-150"
    >
      <div className="max-w-5xl mx-auto flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-300 shrink-0 ps-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{activeSession.label}:</span>
        </span>

        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {filtered.map((item) => {
            const isSelected = activeSession.value.trim() === item.label;
            return (
              <div
                key={item.norm}
                className={`inline-flex items-center rounded-xl border shrink-0 overflow-hidden transition-colors ${
                  isSelected
                    ? 'bg-amber-400 text-[#1E1A18] border-amber-300'
                    : 'bg-white/12 text-white border-white/20'
                }`}
              >
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => activeSession.onSelect(item.label)}
                  className="px-2.5 py-1.5 min-h-[36px] text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1 hover:bg-black/10"
                >
                  {isSelected && <Check className="w-3 h-3 shrink-0" />}
                  <span>{item.label}</span>
                </button>
                {activeSession.onDismiss && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => activeSession.onDismiss?.(item.label, item.historicalCount)}
                    aria-label={`حذف ${item.label}`}
                    className={`px-2 py-1.5 min-h-[36px] flex items-center justify-center border-s transition-colors ${
                      isSelected
                        ? 'border-black/15 hover:bg-black/10 text-[#1E1A18]/80'
                        : 'border-white/15 hover:bg-red-500/40 text-white/75 hover:text-white'
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={dismissKeyboardBar}
          aria-label="إغلاق شريط الاقتراحات"
          className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

interface SmartSuggestionInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string;
  onChangeValue: (val: string) => void;
  /**
   * Field identifier (e.g., 'closing:client', 'analysis:client') isolating suggestion
   * dismissal, frequency sorting, and re-addition strictly to this field.
   */
  fieldKey?: string;
  /**
   * Candidate values (repeat occurrences preserved so frequency ranking reflects actual usage).
   */
  suggestions: string[];
  suggestionLabel: string;
  /**
   * 'always' (default): clean chip row directly under the input across the entire site.
   * 'onFocus': chips expand only while focused.
   */
  inlineDisplay?: 'always' | 'onFocus';
  maxInlineChips?: number;
  renderChipLabel?: (item: string) => string;
  onDismissSuggestion?: (label: string) => void;
}

export function SmartSuggestionInput({
  value,
  onChangeValue,
  fieldKey,
  suggestions,
  suggestionLabel,
  inlineDisplay = 'always',
  maxInlineChips = 6,
  renderChipLabel,
  onDismissSuggestion,
  className = '',
  onFocus,
  onBlur,
  ...rest
}: SmartSuggestionInputProps) {
  const id = useId();
  const ctx = useFormAssist();
  const [focused, setFocused] = useState(false);
  const [expandedAll, setExpandedAll] = useState(false);

  const rankedItems = useRankedSuggestions(fieldKey, suggestions);

  const visibleItems = useMemo(() => {
    return focused ? filterRankedItems(rankedItems, value) : rankedItems;
  }, [rankedItems, value, focused]);

  const handleDismissChip = useCallback(
    (label: string, historicalCount: number) => {
      if (fieldKey) {
        dismissFieldSuggestion(fieldKey, label, historicalCount);
      }
      onDismissSuggestion?.(label);
      if (normalizeSuggestionTerm(value) === normalizeSuggestionTerm(label)) {
        onChangeValue('');
      }
    },
    [fieldKey, onDismissSuggestion, onChangeValue, value]
  );

  useEffect(() => {
    if (focused && ctx) {
      ctx.updateSessionMeta(id, {value, items: rankedItems});
    }
  }, [focused, value, rankedItems, id, ctx]);

  const hasMore = visibleItems.length > maxInlineChips;
  const displayedChips = expandedAll ? visibleItems : visibleItems.slice(0, maxInlineChips);
  const showInline = rankedItems.length > 0 && (inlineDisplay === 'always' || focused);

  return (
    <div className="space-y-2">
      <div className="relative">
        <input
          {...rest}
          value={value}
          autoComplete="off"
          onChange={(e) => onChangeValue(e.target.value)}
          onFocus={(e) => {
            setFocused(true);
            ctx?.registerFocus({
              id,
              fieldKey,
              label: suggestionLabel,
              value: e.currentTarget.value,
              items: rankedItems,
              onSelect: (chosen) => onChangeValue(chosen),
              onDismiss: fieldKey ? handleDismissChip : undefined,
            });
            onFocus?.(e);
          }}
          onBlur={(e) => {
            const currentTarget = e.currentTarget;
            window.setTimeout(() => {
              if (document.activeElement !== currentTarget) {
                setFocused(false);
              }
            }, 140);
            ctx?.clearFocus(id);
            onBlur?.(e);
          }}
          className={className}
        />
        {value.trim().length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onChangeValue('')}
            aria-label="مسح النص"
            className="absolute top-1/2 -translate-y-1/2 end-2.5 w-7 h-7 rounded-lg text-[#857A72] hover:text-[#6b102e] dark:text-[#A89E96] dark:hover:text-amber-300 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showInline && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap items-stretch gap-1.5 pt-0.5">
          {displayedChips.map((item) => {
            const selected =
              normalizeSuggestionTerm(value) === item.norm && item.norm.length > 0;
            const displayLabel = renderChipLabel ? renderChipLabel(item.label) : item.label;
            return (
              <div
                key={item.norm}
                className={`flex items-center justify-between rounded-xl border overflow-hidden transition-colors min-w-0 w-full lg:w-auto lg:max-w-full ${
                  selected
                    ? 'bg-[#6b102e] text-white border-[#6b102e] shadow-2xs'
                    : 'bg-white dark:bg-[#191518] text-[#2F282B] dark:text-[#EFE9EC] border-[#DDD4DA] dark:border-[#3A3035] hover:border-[#6b102e]/60'
                }`}
              >
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => onChangeValue(item.label)}
                  className="flex-1 min-w-0 px-2 sm:px-2.5 py-1.5 min-h-[34px] text-[11px] sm:text-xs font-extrabold truncate text-start"
                >
                  {displayLabel}
                </button>
                {fieldKey && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => handleDismissChip(item.label, item.historicalCount)}
                    aria-label={`إزالة ${item.label} من الاقتراحات`}
                    title="حذف من الاقتراحات"
                    className={`px-1.5 sm:px-2 py-1.5 min-h-[34px] flex items-center justify-center border-s transition-colors shrink-0 ${
                      selected
                        ? 'border-white/20 text-white/85 hover:bg-black/15 hover:text-white'
                        : 'border-[#EAE2E6] dark:border-[#31282C] text-[#8E8287] hover:text-red-600 hover:bg-red-50 dark:text-[#9F9398] dark:hover:text-red-400 dark:hover:bg-red-950/35'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          {hasMore && (
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setExpandedAll((prev) => !prev)}
              className="col-span-2 sm:col-span-3 lg:col-auto px-3 py-1.5 min-h-[34px] text-xs font-extrabold rounded-xl border border-[#C98EA2] dark:border-[#6A283F] bg-[#FDF2F6] dark:bg-[#2A141D] text-[#6b102e] dark:text-amber-300 hover:bg-[#FCE7EE] dark:hover:bg-[#3A1B28] inline-flex items-center justify-center gap-1"
            >
              {expandedAll ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>عرض أقل</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>عرض الكل ({visibleItems.length})</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface CompactPhotoItem {
  id: string;
  dataUrl: string;
}

interface CompactPhotoPickerProps {
  label: string;
  photos: CompactPhotoItem[];
  onFilesSelected: (files: FileList | null) => Promise<void> | void;
  onRemovePhoto: (photoId: string) => void;
  onPreviewPhoto?: (dataUrl: string) => void;
  accent?: 'burgundy' | 'amber';
}

/**
 * Compact single-button photo attachment trigger.
 * Tapping the button opens Camera / Gallery choices cleanly without inflating row height.
 */
export function CompactPhotoPicker({
  label,
  photos,
  onFilesSelected,
  onRemovePhoto,
  onPreviewPhoto,
  accent = 'burgundy',
}: CompactPhotoPickerProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const btnStyle =
    accent === 'amber'
      ? 'bg-amber-400 hover:bg-amber-300 text-[#1E1A18] border-amber-500/40'
      : 'bg-[#6b102e] hover:bg-[#881337] text-white border-[#6b102e]';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className={`px-3.5 py-2 min-h-[42px] text-xs sm:text-sm font-extrabold rounded-xl border inline-flex items-center gap-2 shadow-2xs transition-colors ${btnStyle}`}
        >
          {photos.length > 0 ? (
            <Plus className="w-4 h-4 shrink-0" />
          ) : (
            <Camera className="w-4 h-4 shrink-0" />
          )}
          <span>{photos.length > 0 ? `${label} (${photos.length})` : label}</span>
        </button>

        {photos.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {photos.map((photo, idx) => (
              <div key={photo.id} className="relative shrink-0">
                <img
                  src={photo.dataUrl}
                  alt={`مرفق ${idx + 1}`}
                  onClick={() => onPreviewPhoto?.(photo.dataUrl)}
                  className="w-11 h-11 rounded-xl object-cover border border-[#DDD4CA] dark:border-[#3A3035] cursor-zoom-in"
                />
                <button
                  type="button"
                  onClick={() => onRemovePhoto(photo.id)}
                  aria-label="إزالة الصورة"
                  className="absolute -top-1.5 -end-1.5 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shadow"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {menuOpen && (
        <div className="p-2 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] flex flex-wrap items-center gap-2 shadow-xs">
          <label className="flex-1 min-w-[130px] cursor-pointer px-3 py-2.5 min-h-[42px] text-xs font-extrabold bg-[#6b102e] hover:bg-[#881337] text-white rounded-lg inline-flex items-center justify-center gap-1.5">
            <Camera className="w-4 h-4 shrink-0" />
            <span>التقاط بالكاميرا</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={async (e) => {
                const files = e.target.files;
                setMenuOpen(false);
                await onFilesSelected(files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>

          <label className="flex-1 min-w-[130px] cursor-pointer px-3 py-2.5 min-h-[42px] text-xs font-extrabold bg-white dark:bg-[#141012] text-[#1E1A18] dark:text-[#F5F2F0] border border-[#DDD4CA] dark:border-[#3A3035] hover:border-[#6b102e]/60 rounded-lg inline-flex items-center justify-center gap-1.5">
            <ImageIcon className="w-4 h-4 shrink-0" />
            <span>اختيار من المعرض</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={async (e) => {
                const files = e.target.files;
                setMenuOpen(false);
                await onFilesSelected(files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            aria-label="إغلاق"
            className="p-2 text-[#6B625C] hover:text-[#1E1A18] dark:text-[#A89E96] dark:hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
