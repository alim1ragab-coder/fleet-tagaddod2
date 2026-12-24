import {APP_CONFIG, apiPost, normalizePhone} from './sheetsApi';

/**
 * Shared PIN rate limiting.
 *
 * Two independent scopes:
 *  - 'login': wrong PINs on the sign-in screen.
 *  - 'admin': wrong PINs when an admin re-confirms a destructive action.
 *
 * Counters live in localStorage so closing the app does not reset them.
 * 5 wrong attempts block for 60 seconds; the next 5 wrong attempts block for
 * 15 minutes; after that every further 5 attempts block for 15 minutes again.
 * A successful sign-in (or a correct admin PIN) clears the scope.
 */
export type PinGuardScope = 'login' | 'admin';

export interface PinGuardState {
  fails: number;
  /** 0 = no block yet, 1 = the 60-second block was used, 2 = the 15-minute block was used. */
  level: number;
  /** Epoch milliseconds; 0 when the scope is not blocked. */
  lockedUntil: number;
}

export const PIN_FIRST_BLOCK_AFTER = 5;
export const PIN_FIRST_BLOCK_MS = 60 * 1000;
export const PIN_SECOND_BLOCK_MS = 15 * 60 * 1000;

const KEY_PREFIX = 'tagaddod_pin_guard_v2_';

const EMPTY_GUARD: PinGuardState = {fails: 0, level: 0, lockedUntil: 0};

function storageKey(scope: PinGuardScope): string {
  return `${KEY_PREFIX}${scope}`;
}

function writePinGuard(scope: PinGuardScope, state: PinGuardState): PinGuardState {
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors; the in-memory state still counts for this session.
  }
  return state;
}

export function readPinGuard(scope: PinGuardScope): PinGuardState {
  try {
    const raw = localStorage.getItem(storageKey(scope));
    if (!raw) return {...EMPTY_GUARD};
    const parsed = JSON.parse(raw);
    const state: PinGuardState = {
      fails: Math.max(0, Number(parsed?.fails) || 0),
      level: Math.max(0, Math.min(2, Number(parsed?.level) || 0)),
      lockedUntil: Math.max(0, Number(parsed?.lockedUntil) || 0),
    };
    if (state.lockedUntil && state.lockedUntil <= Date.now()) {
      // The block is over: clear the attempts but keep the level, so the next
      // block is the longer one.
      return writePinGuard(scope, {fails: 0, level: state.level, lockedUntil: 0});
    }
    return state;
  } catch {
    return {...EMPTY_GUARD};
  }
}

export function pinLockRemainingMs(scope: PinGuardScope): number {
  const state = readPinGuard(scope);
  return Math.max(0, state.lockedUntil - Date.now());
}

export function pinAttemptsLeft(scope: PinGuardScope): number {
  const state = readPinGuard(scope);
  if (state.lockedUntil > Date.now()) return 0;
  return Math.max(0, PIN_FIRST_BLOCK_AFTER - state.fails);
}

export function registerPinFailure(scope: PinGuardScope): PinGuardState {
  const state = readPinGuard(scope);
  const fails = state.fails + 1;
  if (fails >= PIN_FIRST_BLOCK_AFTER) {
    const blockMs = state.level >= 1 ? PIN_SECOND_BLOCK_MS : PIN_FIRST_BLOCK_MS;
    return writePinGuard(scope, {
      fails: 0,
      level: state.level >= 1 ? 2 : 1,
      lockedUntil: Date.now() + blockMs,
    });
  }
  return writePinGuard(scope, {...state, fails, lockedUntil: 0});
}

export function clearPinGuard(scope: PinGuardScope): void {
  try {
    localStorage.removeItem(storageKey(scope));
  } catch {
    // Ignore storage access errors.
  }
}

/** `45 ثانية` under a minute, `14:59` above it. */
export function formatPinCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  if (totalSeconds >= 60) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }
  return `${totalSeconds} ثانية`;
}

export type PinCheckResult =
  | {ok: true}
  | {
      ok: false;
      reason: 'locked' | 'wrong' | 'short' | 'offline' | 'error';
      message: string;
      remainingMs?: number;
      attemptsLeft?: number;
    };

/**
 * Confirms an admin's PIN at the moment of the action by asking the same
 * `login` action the sign-in screen uses. Nothing about PIN storage changes:
 * the server stays the only place that decides whether the PIN is right.
 */
export async function verifyAdminPin(phone: string, pin: string): Promise<PinCheckResult> {
  const lockedMs = pinLockRemainingMs('admin');
  if (lockedMs > 0) {
    return {
      ok: false,
      reason: 'locked',
      remainingMs: lockedMs,
      message: `محاولات غلط كتير. حاول تاني بعد ${formatPinCountdown(lockedMs)}.`,
    };
  }

  const cleanPhone = normalizePhone(phone);
  if (!cleanPhone) {
    return {
      ok: false,
      reason: 'error',
      message: 'مش عارفين رقم حساب المشرف. سجل خروج ودخول وحاول تاني.',
    };
  }

  const cleanPin = String(pin || '').replace(/[^0-9]/g, '');
  if (cleanPin.length < 4) {
    return {
      ok: false,
      reason: 'short',
      message: 'الرقم السري 4 أرقام على الأقل.',
      attemptsLeft: pinAttemptsLeft('admin'),
    };
  }

  if (!navigator.onLine) {
    return {
      ok: false,
      reason: 'offline',
      message: 'النت فاصل. تأكيد الرقم السري محتاج إنترنت.',
    };
  }

  try {
    const res = await apiPost<any>(
      'login',
      {phone: cleanPhone, password: cleanPin, newPassword: ''},
      ''
    );
    if (!res?.sessionToken) {
      throw Object.assign(new Error('لم يتم استلام رمز الجلسة من الخادم.'), {
        isBusinessError: true,
      });
    }
    try {
      localStorage.setItem(APP_CONFIG.sessionKey, res.sessionToken);
    } catch {
      // Ignore storage errors: the PIN was still confirmed by the server.
    }
    clearPinGuard('admin');
    return {ok: true};
  } catch (error: any) {
    if (error?.code === 'FIRST_LOGIN') {
      return {
        ok: false,
        reason: 'error',
        message: 'الحساب ده لسه محتاج إنشاء رقم سري قبل ما نكمل.',
      };
    }
    if (!error?.isBusinessError) {
      return {
        ok: false,
        reason: 'offline',
        message: error?.message || 'تعذر التحقق من الرقم السري. جرب تاني.',
      };
    }
    const guard = registerPinFailure('admin');
    const lockedUntilMs = Math.max(0, guard.lockedUntil - Date.now());
    if (lockedUntilMs > 0) {
      return {
        ok: false,
        reason: 'locked',
        remainingMs: lockedUntilMs,
        message: `الرقم السري غلط. اتوقفنا 5 محاولات، حاول تاني بعد ${formatPinCountdown(
          lockedUntilMs
        )}.`,
      };
    }
    return {
      ok: false,
      reason: 'wrong',
      attemptsLeft: Math.max(0, PIN_FIRST_BLOCK_AFTER - guard.fails),
      message: `الرقم السري غلط. فاضل ${Math.max(
        0,
        PIN_FIRST_BLOCK_AFTER - guard.fails
      )} محاولات قبل الإيقاف المؤقت.`,
    };
  }
}
