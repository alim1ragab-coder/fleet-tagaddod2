import {AlertCircle} from 'lucide-react';

/**
 * One Arabic message under a field, used by every validated form in the app so a
 * missing value always reads the same way instead of a browser bubble.
 */
export function FieldError({message}: {message?: string}) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-1 px-0.5 pt-0.5 text-[11px] sm:text-xs font-extrabold leading-snug text-red-700 dark:text-red-300"
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-[1px]" />
      <span>{message}</span>
    </p>
  );
}

/** Red outline for a field that still needs a value. */
export function invalidFieldClass(hasError: boolean): string {
  return hasError ? ' border-red-500 dark:border-red-400' : '';
}

/** Brings the first field that still needs a value into view after a blocked save. */
export function scrollToField(id: string | undefined): void {
  if (!id || typeof document === 'undefined') return;
  window.requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({block: 'center', behavior: 'smooth'});
    if (typeof (el as HTMLInputElement).focus === 'function') {
      (el as HTMLInputElement).focus({preventScroll: true});
    }
  });
}
