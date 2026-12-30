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
import {Camera, ChevronDown, ChevronUp, Plus, Sparkles, X} from 'lucide-react';
import {
  dismissFieldSuggestion,
  normalizeSuggestionTerm,
  RankedSuggestionItem,
  useRankedSuggestions,
} from '../utils/suggestionStore';
import {SuggestionRow} from './SuggestionRow';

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
      if (document.activeElement !== el) return;
      const vv = window.visualViewport;
      const viewportHeight = vv ? vv.height : window.innerHeight;
      const headerAllowance = 78;
      const barAllowance = 66;
      const targetBandTop = headerAllowance + 10;
      const targetBandBottom = Math.max(targetBandTop + 60, viewportHeight - barAllowance);
      const rect = el.getBoundingClientRect();

      if (rect.bottom > targetBandBottom || rect.top < targetBandTop) {
        const desiredTopInViewport =
          targetBandTop + Math.max(20, (targetBandBottom - targetBandTop) * 0.28);
        const deltaY = rect.top - desiredTopInViewport;
        if (Math.abs(deltaY) > 12) {
          window.scrollBy({top: deltaY, behavior: 'smooth'});
        }
      }
    } catch {
      try {
        el.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      } catch {
        // Ignore
      }
    }
  };

  window.setTimeout(runScroll, 150);
}

/**
 * Enter on a form field moves focus to the next editable field (skipping submit buttons)
 * and scrolls the newly focused field clearly above the keyboard. On the last field it
 * submits the form exactly like tapping its save button, so Enter never ends in a silent
 * blur with no message.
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
    // Last field: Enter means "save", the same as tapping the submit button.
    // A disabled submit button means a save is already running, so stay put.
    const submitter = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (!submitter || submitter.disabled) {
      target.blur();
      return;
    }
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(submitter);
    } else {
      submitter.click();
    }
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

const INSTANT_TAP_SELECTOR = 'button[type="submit"], button[data-instant-tap="true"]';
const NON_TEXT_INPUT_TYPES = new Set(['file', 'checkbox', 'radio', 'submit', 'button', 'reset', 'hidden']);

function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || '').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

interface PendingInstantTap {
  button: HTMLButtonElement;
  pointerId: number;
  startX: number;
  startY: number;
  startedAt: number;
  hadFocusedInput: boolean;
  moved: boolean;
}

export function FormAssistProvider({children}: {children: React.ReactNode}) {
  const [activeSession, setActiveSession] = useState<ActiveSuggestionSession | null>(null);
  const [focusedFieldActive, setFocusedFieldActive] = useState(false);
  const [keyboardBottomOffset, setKeyboardBottomOffset] = useState(0);
  const [keyboardShrunk, setKeyboardShrunk] = useState(false);
  const clearTimerRef = useRef<number | null>(null);
  const focusOutTimerRef = useRef<number | null>(null);
  const settleViewportTimerRef = useRef<number | null>(null);
  const pointerDownUntilRef = useRef<number>(0);
  const pointerActiveRef = useRef(false);
  const pendingTapRef = useRef<PendingInstantTap | null>(null);
  const suppressClickRef = useRef<{button: HTMLButtonElement; until: number} | null>(null);
  const syntheticClickRef = useRef(false);
  const confirmTimersRef = useRef<WeakMap<HTMLElement, number>>(new WeakMap());
  const focusedRef = useRef(false);
  const baselineHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 800
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const triggerTapConfirmation = (btn: HTMLButtonElement) => {
      const prevTimer = confirmTimersRef.current.get(btn);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
      }
      btn.removeAttribute('data-tap-confirmed');
      // Force reflow so rapid re-taps replay the confirmation pulse
      void btn.offsetWidth;
      btn.setAttribute('data-tap-confirmed', 'true');
      const timer = window.setTimeout(() => {
        btn.removeAttribute('data-tap-confirmed');
        confirmTimersRef.current.delete(btn);
      }, 360);
      confirmTimersRef.current.set(btn, timer);
    };

    const applyViewportMetrics = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setKeyboardBottomOffset(0);
        setKeyboardShrunk(false);
        return;
      }
      const offset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const notZoomed = !vv.scale || vv.scale <= 1.05;
      const innerMatchesVv = Math.abs(window.innerHeight - vv.height) <= 24 && offset <= 24;

      if (vv.height > baselineHeightRef.current || (!focusedRef.current && innerMatchesVv)) {
        baselineHeightRef.current = vv.height;
      }

      const shrunk =
        notZoomed &&
        (offset > 100 || (focusedRef.current && baselineHeightRef.current - vv.height > 120));
      setKeyboardBottomOffset(notZoomed ? offset : 0);
      setKeyboardShrunk(shrunk);
    };

    const updateViewportMetrics = () => {
      const holdRemaining = pointerDownUntilRef.current - Date.now();
      if (pointerActiveRef.current && holdRemaining < -1000) {
        pointerActiveRef.current = false;
      }
      if (pointerActiveRef.current || holdRemaining > 0) {
        if (settleViewportTimerRef.current !== null) {
          window.clearTimeout(settleViewportTimerRef.current);
        }
        settleViewportTimerRef.current = window.setTimeout(
          () => {
            settleViewportTimerRef.current = null;
            if (!pointerActiveRef.current || Date.now() >= pointerDownUntilRef.current) {
              pointerActiveRef.current = false;
              applyViewportMetrics();
            }
          },
          Math.max(120, holdRemaining + 40)
        );
        return;
      }
      applyViewportMetrics();
    };

    const scheduleViewportSettle = (delayMs = 160) => {
      if (settleViewportTimerRef.current !== null) {
        window.clearTimeout(settleViewportTimerRef.current);
      }
      settleViewportTimerRef.current = window.setTimeout(() => {
        settleViewportTimerRef.current = null;
        if (!pointerActiveRef.current) {
          applyViewportMetrics();
        }
      }, delayMs);
    };

    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;

      const interactive = target.closest('button, a, label, input, select, textarea, [role="button"]');
      if (interactive) {
        // Hold off blur-driven layout/nav shifts briefly so touch tap/click completes cleanly
        pointerDownUntilRef.current = Date.now() + 460;
        pointerActiveRef.current = true;
      }

      const btn = target.closest<HTMLButtonElement>(INSTANT_TAP_SELECTOR);
      if (
        btn &&
        !btn.disabled &&
        btn.getAttribute('aria-disabled') !== 'true' &&
        (ev.pointerType !== 'mouse' || ev.button === 0)
      ) {
        const hadFocusedInput = isEditableElement(document.activeElement);
        btn.setAttribute('data-tap-pressing', 'true');
        pendingTapRef.current = {
          button: btn,
          pointerId: ev.pointerId,
          startX: ev.clientX,
          startY: ev.clientY,
          startedAt: Date.now(),
          hadFocusedInput,
          moved: false,
        };
        if (hadFocusedInput) {
          // Prevent premature input blur that triggers keyboard collapse & swallows first tap
          ev.preventDefault();
        }
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      const pending = pendingTapRef.current;
      if (!pending || ev.pointerId !== pending.pointerId || pending.moved) return;
      const dist = Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY);
      if (dist > 16) {
        pending.moved = true;
        pending.button.removeAttribute('data-tap-pressing');
      }
    };

    const finishPointer = (ev: PointerEvent, cancelled: boolean) => {
      pointerActiveRef.current = false;
      const pending = pendingTapRef.current;
      if (!pending || ev.pointerId !== pending.pointerId) {
        scheduleViewportSettle(180);
        return;
      }

      pending.button.removeAttribute('data-tap-pressing');
      pendingTapRef.current = null;

      if (!cancelled) {
        const elapsed = Date.now() - pending.startedAt;
        const dist = Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY);
        const isValidTap =
          !pending.moved &&
          dist <= 16 &&
          elapsed < 1500 &&
          pending.button.isConnected &&
          !pending.button.disabled &&
          pending.button.getAttribute('aria-disabled') !== 'true';

        if (isValidTap) {
          const formInvalid =
            pending.button.type === 'submit' &&
            pending.button.form !== null &&
            !pending.button.form.checkValidity();

          if (!formInvalid) {
            triggerTapConfirmation(pending.button);
          }

          if (pending.hadFocusedInput) {
            const prevActive = document.activeElement as HTMLElement | null;
            suppressClickRef.current = {
              button: pending.button,
              until: Date.now() + 350,
            };
            syntheticClickRef.current = true;
            try {
              pending.button.click();
            } finally {
              syntheticClickRef.current = false;
            }
            // Hide the mobile keyboard immediately in the same gesture unless validation
            // kept focus on an invalid field or moved focus to another input.
            if (
              !formInvalid &&
              prevActive &&
              isEditableElement(prevActive) &&
              document.activeElement === prevActive
            ) {
              prevActive.blur();
            }
          }
        }
      }

      scheduleViewportSettle(Math.max(140, pointerDownUntilRef.current - Date.now() + 40));
    };

    const onPointerUp = (ev: PointerEvent) => finishPointer(ev, false);
    const onPointerCancel = (ev: PointerEvent) => finishPointer(ev, true);

    const onMouseDown = (ev: MouseEvent) => {
      if (ev.button !== 0) return;
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>(INSTANT_TAP_SELECTOR);
      if (
        btn &&
        !btn.disabled &&
        btn.getAttribute('aria-disabled') !== 'true' &&
        isEditableElement(document.activeElement)
      ) {
        // Fallback guard for browsers (e.g. older iOS WebViews) that still blur on mousedown
        ev.preventDefault();
      }
    };

    const onClickCapture = (ev: MouseEvent) => {
      if (syntheticClickRef.current) return;
      const sup = suppressClickRef.current;
      if (!sup) return;
      if (Date.now() > sup.until) {
        suppressClickRef.current = null;
        return;
      }
      const target = ev.target as HTMLElement | null;
      // The synthetic tap above already ran this button's action, and that action may
      // have opened a dialog right under the finger. The browser's own click is the
      // tail of the same tap, so it is swallowed whatever it now lands on — otherwise
      // it would press a button in the dialog nobody meant to press.
      void target;
      ev.preventDefault();
      ev.stopPropagation();
      suppressClickRef.current = null;
    };

    const onFocusIn = (ev: FocusEvent) => {
      const el = ev.target as HTMLElement | null;
      if (!isEditableElement(el)) return;
      if (focusOutTimerRef.current !== null) {
        window.clearTimeout(focusOutTimerRef.current);
        focusOutTimerRef.current = null;
      }
      focusedRef.current = true;
      setFocusedFieldActive(true);
      applyViewportMetrics();
    };

    const onFocusOut = () => {
      if (focusOutTimerRef.current !== null) {
        window.clearTimeout(focusOutTimerRef.current);
      }
      const settleCheck = () => {
        const active = document.activeElement as HTMLElement | null;
        if (isEditableElement(active)) {
          focusOutTimerRef.current = null;
          return;
        }
        const remainingPointerHold = pointerDownUntilRef.current - Date.now();
        if (pointerActiveRef.current || remainingPointerHold > 0) {
          focusOutTimerRef.current = window.setTimeout(
            settleCheck,
            Math.max(60, remainingPointerHold + 20)
          );
          return;
        }
        focusedRef.current = false;
        setFocusedFieldActive(false);
        applyViewportMetrics();
        focusOutTimerRef.current = null;
      };
      focusOutTimerRef.current = window.setTimeout(settleCheck, 220);
    };

    applyViewportMetrics();
    window.visualViewport?.addEventListener('resize', updateViewportMetrics);
    window.visualViewport?.addEventListener('scroll', updateViewportMetrics);
    window.addEventListener('resize', updateViewportMetrics);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerCancel, true);
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      if (focusOutTimerRef.current !== null) {
        window.clearTimeout(focusOutTimerRef.current);
      }
      if (settleViewportTimerRef.current !== null) {
        window.clearTimeout(settleViewportTimerRef.current);
      }
      if (pendingTapRef.current) {
        pendingTapRef.current.button.removeAttribute('data-tap-pressing');
        pendingTapRef.current = null;
      }
      window.visualViewport?.removeEventListener('resize', updateViewportMetrics);
      window.visualViewport?.removeEventListener('scroll', updateViewportMetrics);
      window.removeEventListener('resize', updateViewportMetrics);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('click', onClickCapture, true);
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
    const runClear = () => {
      const remainingPointerHold = pointerDownUntilRef.current - Date.now();
      if (remainingPointerHold > 0) {
        clearTimerRef.current = window.setTimeout(runClear, remainingPointerHold + 20);
        return;
      }
      setActiveSession((prev) => (prev?.id === id ? null : prev));
      clearTimerRef.current = null;
    };
    clearTimerRef.current = window.setTimeout(runClear, 220);
  }, []);

  const dismissKeyboardBar = useCallback(() => {
    setActiveSession(null);
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') {
      active.blur();
    }
  }, []);

  const isTouchPointer =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const keyboardOpen = keyboardShrunk || (focusedFieldActive && isTouchPointer);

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
  // One confirm at a time: while a chip is armed the strip shows only that question.
  const [armedLabel, setArmedLabel] = useState<string | null>(null);
  if (!ctx?.activeSession) return null;

  const {activeSession, keyboardBottomOffset, keyboardOpen, dismissKeyboardBar} = ctx;
  const filtered = filterRankedItems(activeSession.items, activeSession.value);
  if (filtered.length === 0) return null;
  const armedItem = armedLabel
    ? filtered.find((item) => item.label === armedLabel)
    : undefined;

  // On desktop (keyboardOpen === false), sit just above the bottom nav if needed;
  // on mobile with keyboard open, pin smoothly right above the virtual keyboard without jumping mid-blur.
  const isTouchDevice =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const bottomPx =
    keyboardBottomOffset > 0
      ? keyboardBottomOffset
      : keyboardOpen || isTouchDevice
        ? 0
        : 64;

  return (
    <div
      style={{bottom: `${bottomPx}px`}}
      className="fixed left-0 right-0 z-50 bg-[#1B1328]/97 dark:bg-[#140F1C]/98 backdrop-blur-sm border-t-2 border-amber-400/80 shadow-[0_-6px_22px_rgba(0,0,0,0.34)] px-2.5 py-2 transition-[bottom] duration-150"
    >
      <div className="max-w-5xl mx-auto flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300 shrink-0 ps-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{activeSession.label}:</span>
        </span>

        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {armedItem && activeSession.onDismiss ? (
            <SuggestionRow
              label={armedItem.label}
              armed
              onArmedChange={(next) => {
                if (!next) setArmedLabel(null);
              }}
              onSelect={() => activeSession.onSelect(armedItem.label)}
              onRemove={() => {
                activeSession.onDismiss?.(armedItem.label, armedItem.historicalCount);
                setArmedLabel(null);
              }}
              className="w-full"
              labelClassName="hidden"
              confirmClassName="w-full"
            />
          ) : (
            filtered.map((item) => {
              const isSelected = activeSession.value.trim() === item.label;
              return (
                <SuggestionRow
                  key={`${item.norm}|${activeSession.value}`}
                  label={item.label}
                  selected={isSelected}
                  showCheck
                  onSelect={() => activeSession.onSelect(item.label)}
                  removeMode="delegate"
                  onRemove={
                    activeSession.onDismiss
                      ? () => setArmedLabel(item.label)
                      : undefined
                  }
                  className={`inline-flex items-center rounded-xl border shrink-0 overflow-hidden transition-colors ${
                    isSelected
                      ? 'bg-amber-400 text-[#1E1A18] border-amber-300'
                      : 'bg-white/12 text-white border-white/20'
                  }`}
                  labelClassName="px-2.5 py-1.5 min-h-[36px] text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1 hover:bg-black/10"
                  labelTextClassName=""
                  removeClassName={`px-2 py-1.5 min-h-[36px] flex items-center justify-center border-s transition-colors ${
                    isSelected
                      ? 'border-black/15 hover:bg-black/10 text-[#1E1A18]/80'
                      : 'border-white/15 hover:bg-red-500/40 text-white/75 hover:text-white'
                  }`}
                  confirmClassName="w-full shrink-0"
                />
              );
            })
          )}
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={dismissKeyboardBar}
          aria-label="إغلاق شريط الاقتراحات"
          className="w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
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
  /**
   * 'chips' (default): the chip row described above.
   * 'menu': nothing is shown until something is typed; matching names then drop down
   * as a list under the field (standard autocomplete). Ignores inlineDisplay.
   */
  variant?: 'chips' | 'menu';
  maxInlineChips?: number;
  compactChips?: boolean;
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
  variant = 'chips',
  maxInlineChips = 4,
  compactChips = false,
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

  const typedQuery = normalizeSuggestionTerm(value);
  const menuItems = useMemo(() => {
    if (variant !== 'menu' || !typedQuery) return [];
    const starts: RankedSuggestionItem[] = [];
    const contains: RankedSuggestionItem[] = [];
    for (const item of rankedItems) {
      if (item.norm.startsWith(typedQuery)) starts.push(item);
      else if (item.norm.includes(typedQuery)) contains.push(item);
    }
    return [...starts, ...contains].slice(0, 4);
  }, [variant, rankedItems, typedQuery]);
  const menuOpen = menuItems.length > 0 && focused && typedQuery.length > 0;
  const opensOnFocus = inlineDisplay === 'onFocus' || variant === 'menu';

  const hasMore = visibleItems.length > maxInlineChips;
  const displayedChips = expandedAll ? visibleItems : visibleItems.slice(0, maxInlineChips);
  const showInline =
    variant === 'chips' && rankedItems.length > 0 && (inlineDisplay === 'always' || focused);

  return (
    <div className="space-y-2">
      <div className="relative">
        <input
          {...rest}
          value={value}
          autoComplete="off"
          onChange={(e) => {
            if (opensOnFocus) setFocused(true);
            onChangeValue(e.target.value);
          }}
          onClick={() => {
            if (opensOnFocus) setFocused(true);
          }}
          onFocus={(e) => {
            setFocused(true);
            if (variant === 'chips') {
              ctx?.registerFocus({
                id,
                fieldKey,
                label: suggestionLabel,
                value: e.currentTarget.value,
                items: rankedItems,
                onSelect: (chosen) => {
                  onChangeValue(chosen);
                  if (inlineDisplay === 'onFocus') setFocused(false);
                },
                onDismiss: fieldKey ? handleDismissChip : undefined,
              });
            }
            onFocus?.(e);
          }}
          onBlur={(e) => {
            const currentTarget = e.currentTarget;
            window.setTimeout(() => {
              if (document.activeElement !== currentTarget) {
                setFocused(false);
              }
            }, 220);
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
            className="absolute top-1/2 -translate-y-1/2 end-1 w-11 h-11 rounded-xl text-[#4F4742] hover:text-[#6b102e] dark:text-[#D0C7BF] dark:hover:text-amber-300 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {menuOpen && (
        <ul
          role="listbox"
          aria-label={suggestionLabel}
          className="w-full rounded-2xl border border-[#D1D4DB] dark:border-[#204349] bg-white dark:bg-[#14262A] shadow-[0_10px_24px_rgba(17,24,39,0.12)] overflow-hidden divide-y divide-[#EFE7EA] dark:divide-[#204349]"
        >
          {menuItems.map((item) => {
            const selected = normalizeSuggestionTerm(value) === item.norm;
            return (
              <li key={`${item.norm}|${value}`}>
                <SuggestionRow
                  asOption
                  label={item.label}
                  selected={selected}
                  showCheck
                  onSelect={() => {
                    onChangeValue(item.label);
                    setFocused(false);
                    ctx?.clearFocus(id);
                  }}
                  onRemove={
                    fieldKey
                      ? () => handleDismissChip(item.label, item.historicalCount)
                      : undefined
                  }
                  className="w-full flex items-stretch"
                  labelClassName={`w-full flex items-center justify-between gap-2 px-4 py-3 min-h-[44px] text-start text-sm font-extrabold transition-colors ${
                    selected
                      ? 'bg-[#F6EFF1] dark:bg-[#204349]/60 text-[#6b102e] dark:text-[#A7EAE3]'
                      : 'text-[#1D242E] dark:text-[#EEF1F6] hover:bg-[#F6F1F3] dark:hover:bg-[#204349]/40'
                  } ${fieldKey ? 'flex-1 min-w-0' : ''}`}
                  labelTextClassName="min-w-0 flex-1 whitespace-normal break-words leading-snug"
                  removeClassName="w-10 shrink-0 flex items-center justify-center border-s border-[#EFE7EA] dark:border-[#204349] text-[#8E8287] dark:text-[#D2C8CC] hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/35 transition-colors"
                />
              </li>
            );
          })}
        </ul>
      )}

      {showInline && (
        <div
          className={`grid ${
            compactChips
              ? 'grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap'
              : 'grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap'
          } items-stretch gap-1.5 pt-0.5`}
        >
          {displayedChips.map((item) => {
            const selected =
              normalizeSuggestionTerm(value) === item.norm && item.norm.length > 0;
            const displayLabel = renderChipLabel ? renderChipLabel(item.label) : item.label;
            return (
              <SuggestionRow
                key={`${item.norm}|${value}`}
                label={displayLabel}
                selected={selected}
                onSelect={() => {
                  onChangeValue(item.label);
                  if (inlineDisplay === 'onFocus') {
                    setFocused(false);
                    ctx?.clearFocus(id);
                  }
                }}
                onRemove={
                  fieldKey
                    ? () => handleDismissChip(item.label, item.historicalCount)
                    : undefined
                }
                className={`flex items-center justify-between rounded-xl border overflow-hidden transition-colors min-w-0 w-full lg:w-auto lg:max-w-full ${
                  selected
                    ? 'bg-[#6b102e] text-white border-[#6b102e] shadow-2xs'
                    : 'bg-white dark:bg-[#191518] text-[#2F282B] dark:text-[#EFE9EC] border-[#DDD4DA] dark:border-[#3A3035] hover:border-[#6b102e]/60'
                }`}
                labelClassName="flex-1 min-w-0 px-1.5 sm:px-2.5 py-1.5 min-h-[36px] text-[11.5px] sm:text-xs font-extrabold leading-snug whitespace-normal break-words text-start"
                removeClassName={`px-1 sm:px-1.5 py-1.5 min-h-[36px] flex items-center justify-center border-s transition-colors shrink-0 ${
                  selected
                    ? 'border-white/20 text-white/85 hover:bg-black/15 hover:text-white'
                    : 'border-[#EAE2E6] dark:border-[#31282C] text-[#8E8287] hover:text-red-600 hover:bg-red-50 dark:text-[#D2C8CC] dark:hover:text-red-400 dark:hover:bg-red-950/35'
                }`}
                confirmClassName={
                  compactChips ? 'col-span-1 sm:col-span-2' : 'col-span-2 sm:col-span-3'
                }
              />
            );
          })}

          {hasMore && (
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setExpandedAll((prev) => !prev)}
              className={`${
                compactChips ? 'col-span-1 sm:col-span-2' : 'col-span-2 sm:col-span-3'
              } lg:col-auto btn-ghost-app justify-center`}
            >
              {expandedAll ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>عرض أقل</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>عرض المزيد ({visibleItems.length})</span>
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
  compact?: boolean;
}

/**
 * Compact single-button photo attachment trigger.
 * Single direct image attachment trigger: lets user capture with camera or pick from gallery
 * in one tap without a redundant second camera button.
 */
export function CompactPhotoPicker({
  label,
  photos,
  onFilesSelected,
  onRemovePhoto,
  onPreviewPhoto,
  accent = 'burgundy',
  compact = false,
}: CompactPhotoPickerProps) {
  const btnStyle =
    accent === 'amber'
      ? 'bg-amber-400 hover:bg-amber-300 text-[#1E1A18] border-amber-500/40'
      : 'bg-[#6b102e] hover:bg-[#881337] text-white border-[#6b102e]';

  const hasRequiredStar = label.trim().endsWith('*');
  const cleanLabel = label.replace(/\s*\*$/, '').trim();
  const actionLabel =
    photos.length > 0
      ? compact
        ? `إضافة صورة (${photos.length})`
        : `التقاط أو اختيار صورة أخرى (${photos.length})`
      : compact
        ? `التقاط / اختيار${hasRequiredStar ? ' *' : ''}`
        : `التقاط أو اختيار ${cleanLabel}${hasRequiredStar ? ' *' : ''}`;

  return (
    <div className="space-y-2">
      <div className={compact ? 'space-y-2' : 'flex flex-wrap items-center justify-between gap-2'}>
        <label
          className={`cursor-pointer font-extrabold rounded-xl border inline-flex items-center shadow-2xs transition-colors active:scale-[0.98] ${
            compact
              ? 'w-full justify-center px-2.5 sm:px-3.5 py-2.5 sm:py-3 min-h-[44px] sm:min-h-[48px] text-xs sm:text-sm gap-1.5 text-center'
              : 'px-3.5 py-2.5 min-h-[44px] text-xs sm:text-sm gap-2'
          } ${btnStyle}`}
        >
          {photos.length > 0 ? (
            <Plus className="w-4 h-4 shrink-0" />
          ) : (
            <Camera className="w-4 h-4 shrink-0" />
          )}
          <span className="truncate">{actionLabel}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            onChange={async (e) => {
              const files = e.target.files;
              await onFilesSelected(files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>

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
    </div>
  );
}
